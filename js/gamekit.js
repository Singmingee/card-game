/* 게임 공통 엔진 — AI 대전과 온라인 방장이 같은 엔진을 돌린다
   · 모듈 규약: newGame(players) / advance(state) / apply(state,pi,action) / aiAction(state,pi)
                pub(state) / priv(state,pi) / view(pub,priv,myIndex) / afterRender(root,api)
   · advance 반환값: { wait:'human', who } | { wait:'ai', who, delay } | { wait:'time', delay } | { wait:'end' }
*/
(function () {
  'use strict';
  var CG = window.CG;

  function Session(mod, state, hooks) {
    this.mod = mod;
    this.state = state;
    this.hooks = hooks || {};
    this.timer = null;
    this.alive = true;
  }

  Session.prototype.update = function () {
    if (this.hooks.onUpdate) this.hooks.onUpdate(this.state);
  };

  Session.prototype.step = function () {
    if (!this.alive) return;
    clearTimeout(this.timer);
    var w = (this.mod.advance && this.mod.advance(this.state)) || { wait: 'end' };
    this.update();
    var self = this;
    if (w.wait === 'ai') {
      this.timer = setTimeout(function () {
        if (!self.alive) return;
        var a = self.mod.aiAction(self.state, w.who);
        if (a) {
          try { self.mod.apply(self.state, w.who, a); } catch (e) { /* 무시 */ }
        }
        self.step();
      }, w.delay == null ? 900 : w.delay);
    } else if (w.wait === 'time') {
      this.timer = setTimeout(function () { self.step(); }, w.delay == null ? 800 : w.delay);
    }
  };

  Session.prototype.act = function (pi, action) {
    if (!this.alive) return false;
    if (this.mod.canAct && !this.mod.canAct(this.state, pi, action)) return false;
    this.mod.apply(this.state, pi, action);
    this.step();
    return true;
  };

  Session.prototype.stop = function () {
    this.alive = false;
    clearTimeout(this.timer);
  };

  /* ── 바깥 상태(공개) + 내 비밀 정보 ── */
  function snapshot(mod, state, myIndex) {
    return {
      pub: mod.pub(state),
      priv: mod.priv ? mod.priv(state, myIndex) : null,
      me: myIndex
    };
  }

  /* ── 화면 문자열 ── */
  function paint(mod, mount, snap) {
    if (!mount) return;
    mount.innerHTML = mod.view(snap.pub, snap.priv, snap.me);
  }

  /* data-act 클릭 위임 */
  function bind(root, getSession, pi, mod) {
    if (!root || root.__gkBound) return;
    root.__gkBound = true;
    root.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var btn = t.closest('[data-act]');
      if (!btn || btn.disabled) return;
      var raw = btn.getAttribute('data-act');
      var act = null;
      try { act = raw ? JSON.parse(raw) : null; } catch (err) { act = null; }
      if (!act) return;
      var s = getSession();
      if (!s) return;
      e.preventDefault();
      s.act(pi, act);
    });
  }

  /* ── AI 대전용 뷰 컨트롤러 ── */
  function localGame(mod, opts) {
    var mount = opts.mount;
    var ctl = {
      session: null,
      ui: opts.ui || null,
      playerCount: opts.playerCount || mod.players.def
    };

    function draw(state) {
      var snap = snapshot(mod, state, 0);
      paint(mod, mount, snap);
      if (mod.afterRender) mod.afterRender(mount, {
        act: function (a) { if (ctl.session) ctl.session.act(0, a); },
        state: state,
        pi: 0,
        mode: 'local'
      });
      if (opts.afterDraw) opts.afterDraw(mount, state);
    }

    ctl.start = function (players) {
      if (ctl.session) ctl.session.stop();
      var names = players || ctl.buildPlayers();
      var st = mod.newGame(names);
      ctl.session = new Session(mod, st, { onUpdate: draw });
      ctl.session.step();
      return st;
    };

    ctl.buildPlayers = function () {
      var n = ctl.playerCount;
      var out = [{ name: '나', isAI: false, char: null }];
      var pool = GK.NAMES.slice();
      for (var i = 0; i < n - 1; i++) {
        var c = pool[i % pool.length];
        out.push({ name: c.name, isAI: true, char: c });
      }
      return out;
    };

    ctl.stop = function () { if (ctl.session) ctl.session.stop(); };

    bind(mount, function () { return ctl.session; }, 0, mod);

    /* 다시 하기 · 로비로 (세션 밖의 화면 조작) */
    mount.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var again = t.closest('[data-restart]');
      if (again) { e.preventDefault(); ctl.start(); return; }
      var nav = t.closest('[data-view]');
      if (nav) {
        e.preventDefault();
        var tab = document.querySelector('.tab[data-view="' + nav.getAttribute('data-view') + '"]');
        if (tab) { ctl.stop(); tab.click(); }
      }
    });
    return ctl;
  }

  /* ── 공통 UI 조각 ── */
  function avatar(name, char) {
    if (char) return CG.avatarHTML(char);
    var initial = (name || '?').slice(0, 1);
    var hue = (String(name).charCodeAt(0) * 37) % 360;
    return '<span class="avatar" style="--h:' + hue + '">' + CG.esc(initial) + '</span>';
  }

  function turnBar(html, mine) {
    return '<div class="gk-turnbar' + (mine ? ' mine' : '') + '">' + html + '</div>';
  }

  function resultOverlay(win, title, sub, rows, actions) {
    return '<div class="gk-result ' + (win ? 'win' : 'lose') + '">' +
      '<div class="gk-r-title">' + title + '</div>' +
      (sub ? '<div class="gk-r-sub">' + sub + '</div>' : '') +
      (rows ? '<div class="gk-r-rows">' + rows + '</div>' : '') +
      (actions ? '<div class="gk-r-actions">' + actions + '</div>' : '') +
      '</div>';
  }

  /* ── AI 상대 이름 풀 (최대 8인까지 중복 없이) ── */
  var NAMES = (function () {
    var base = CG.CHARACTERS.map(function (c) { return { name: c.name, initial: c.initial, hue: c.hue }; });
    var extra = [
      { name: '수아', initial: '수', hue: 320 },
      { name: '하준', initial: '하', hue: 24 },
      { name: '예린', initial: '예', hue: 282 },
      { name: '지호', initial: '지', hue: 192 },
      { name: '서윤', initial: '서', hue: 340 },
      { name: '태윤', initial: '태', hue: 104 },
      { name: '유나', initial: '유', hue: 52 }
    ];
    return base.concat(extra);
  })();

  window.GK = {
    NAMES: NAMES,
    Session: Session,
    localGame: localGame,
    bind: bind,
    snapshot: snapshot,
    paint: paint,
    avatar: avatar,
    turnBar: turnBar,
    resultOverlay: resultOverlay
  };
})();
