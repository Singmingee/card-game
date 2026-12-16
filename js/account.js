/* 계정 — 아이디/비밀번호(SHA-256) · 계정별 칩·전적 저장 · 백업 코드
   정적 호스팅 환경이므로 모든 데이터는 이 브라우저(localStorage)에 저장됩니다.
*/
(function () {
  'use strict';
  var CG = window.CG;
  var AUTH_KEY = 'cardlounge.auth.v1';
  var GUEST_KEY = 'cardlounge.v1';

  var auth = { users: {}, session: null };
  var current = null;

  function esc(s) { return CG.esc(s); }
  function clean(s, max) { return String(s == null ? '' : s).trim().slice(0, max); }
  function normId(v) { return clean(v, 16).toLowerCase(); }
  function validId(id) { return /^[a-z0-9_]{3,16}$/.test(id); }
  function profileKey(id) { return id ? 'cardlounge.v1.acct.' + id : GUEST_KEY; }

  function loadAuth() {
    try {
      var raw = window.localStorage.getItem(AUTH_KEY);
      var p = raw ? JSON.parse(raw) : null;
      if (p && p.users) auth = { users: p.users, session: p.session || null };
    } catch (e) {}
    if (!auth.users) auth.users = {};
    if (auth.session && !auth.users[auth.session]) auth.session = null;
  }
  function saveAuth() {
    try { window.localStorage.setItem(AUTH_KEY, JSON.stringify(auth)); } catch (e) {}
  }

  /* ── SHA-256 (secure context) ── */
  function hashPw(pw, salt) {
    var str = salt + '|' + pw;
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      var data = new TextEncoder().encode(str);
      return window.crypto.subtle.digest('SHA-256', data).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) {
          return ('0' + b.toString(16)).slice(-2);
        }).join('');
      });
    }
    // http 등 보안 컨텍스트가 아닐 때의 대체 해시(안전하지 않음)
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return Promise.resolve('fnv1a-' + (h >>> 0).toString(16));
  }
  function newSalt() {
    var a = new Uint8Array(12);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
    else for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  /* ── 서버(Firebase) 동기화 ── */
  var pushTimer = null;
  function remotePush() {
    if (!current || !window.FB) return;
    window.FB.patchUser(current.id, {
      id: current.id,
      nick: current.nick,
      updatedAt: Date.now(),
      data: CG.store.read()
    }).catch(function () {});
  }
  function schedulePush() {
    if (!current || !window.FB) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(remotePush, 1200);
  }

  /* ── 세션 ── */
  function applySession(id) {
    auth.session = id || null;
    saveAuth();
    current = id && auth.users[id] ? { id: id, nick: auth.users[id].nick } : null;
    CG.store.setProfile(profileKey(current ? current.id : ''));
    if (window.Blackjack && window.Blackjack.reloadProfile) window.Blackjack.reloadProfile();
    if (window.OneCard && window.OneCard.restartStats) window.OneCard.restartStats();
    if (typeof CG.onStatsChange === 'function') CG.onStatsChange();
    if (window.Online && window.Online.applyIdentity) window.Online.applyIdentity(current);
    renderHeader();
    schedulePush();
  }

  /* ── 헤더 버튼 ── */
  function renderHeader() {
    var btn = document.getElementById('accountBtn');
    if (!btn) return;
    var d = CG.store.read();
    if (current) {
      btn.className = 'account-btn is-on';
      btn.innerHTML = '<span class="acc-avatar">' + esc(current.nick.slice(0, 1) || '?') + '</span>' +
        '<span class="acc-txt">@' + esc(current.id) + '</span>' +
        '<span class="acc-chips">' + CG.fmt(d.blackjack.chips) + '</span>';
      btn.title = '@' + current.id + ' · ' + current.nick + ' · ' + CG.fmt(d.blackjack.chips) + '칩';
    } else {
      btn.className = 'account-btn';
      btn.innerHTML = '<span class="acc-avatar guest">?</span><span class="acc-txt">로그인</span>';
      btn.title = '로그인 / 회원가입';
    }
  }

  /* ── 계정 동작 ── */
  function signup(idRaw, pw, nickRaw) {
    var id = normId(idRaw);
    var nick = clean(nickRaw, 10);
    if (!validId(id)) return Promise.reject('아이디는 영문 소문자·숫자·밑줄 3~16자로 만들어 주세요.');
    if (auth.users[id]) return Promise.reject('이미 있는 아이디예요. 로그인하거나 다른 아이디를 써 주세요.');
    if (String(pw || '').length < 4) return Promise.reject('비밀번호는 4자 이상으로 해 주세요.');
    if (!nick) nick = id;
    var salt = newSalt();
    return hashPw(pw, salt).then(function (hash) {
      var dupCheck = window.FB
        ? window.FB.loadUser(id).then(function (remote) {
            if (remote && remote.hash) throw '이미 사용 중인 아이디예요. 다른 아이디를 쓰거나 로그인해 주세요.';
          }).catch(function (err) {
            if (typeof err === 'string') throw err;
          })
        : Promise.resolve();
      return dupCheck.then(function () {
        auth.users[id] = { nick: nick, salt: salt, hash: hash, created: Date.now() };
        saveAuth();
        applySession(id);
        if (window.FB) {
          window.FB.saveUser(id, {
            id: id, nick: nick, salt: salt, hash: hash,
            created: auth.users[id].created, updatedAt: Date.now(), data: CG.store.read()
          }).catch(function () {});
        }
        return { id: id, nick: nick };
      });
    });
  }

  function login(idRaw, pw) {
    var id = normId(idRaw);
    var local = auth.users[id];
    var remoteP = window.FB
      ? window.FB.loadUser(id).catch(function () { return null; })
      : Promise.resolve(null);
    return remoteP.then(function (remote) {
      var src = (remote && remote.hash) ? remote : local;
      if (!src) return Promise.reject('그 아이디를 찾을 수 없어요. 아이디를 확인하거나 회원가입해 주세요.');
      return hashPw(pw, src.salt).then(function (hash) {
        if (hash !== src.hash) throw '비밀번호가 맞지 않아요.';
        auth.users[id] = { nick: src.nick || id, salt: src.salt, hash: src.hash, created: src.created || Date.now() };
        saveAuth();
        if (remote && remote.data) {
          try { window.localStorage.setItem(profileKey(id), JSON.stringify(remote.data)); } catch (e) {}
        }
        applySession(id);
        if (window.FB && (!remote || !remote.data)) remotePush();
        return { id: id, nick: auth.users[id].nick };
      });
    });
  }

  function logout() { applySession(null); }

  function removeAccount(idRaw) {
    var id = normId(idRaw);
    if (!auth.users[id]) return;
    delete auth.users[id];
    try { window.localStorage.removeItem(profileKey(id)); } catch (e) {}
    if (auth.session === id) applySession(null);
    else saveAuth();
    renderHeader();
  }

  /* ── 백업 코드 ── */
  function b64encode(str) {
    return btoa(unescape(encodeURIComponent(str))).replace(/=+$/, '');
  }
  function b64decode(str) {
    return decodeURIComponent(escape(atob(str)));
  }
  function exportCode() {
    if (!current) return '';
    var u = auth.users[current.id];
    var data = null;
    try { data = JSON.parse(window.localStorage.getItem(profileKey(current.id)) || 'null'); } catch (e) {}
    var payload = {
      v: 1,
      id: current.id,
      nick: u.nick,
      salt: u.salt,
      hash: u.hash,
      created: u.created,
      data: data
    };
    return b64encode(JSON.stringify(payload));
  }
  function importCode(code) {
    var payload;
    try {
      payload = JSON.parse(b64decode(String(code || '').trim()));
    } catch (e) {
      return Promise.reject('백업 코드를 읽을 수 없어요. 복사한 코드를 다시 확인해 주세요.');
    }
    if (!payload || payload.v !== 1 || !payload.id || !payload.hash) {
      return Promise.reject('이 사이트의 백업 코드가 아니에요.');
    }
    var id = normId(payload.id);
    if (!validId(id)) return Promise.reject('백업 코드의 아이디가 올바르지 않아요.');
    auth.users[id] = { nick: clean(payload.nick, 10) || id, salt: payload.salt, hash: payload.hash, created: payload.created || Date.now() };
    saveAuth();
    if (payload.data) {
      try { window.localStorage.setItem(profileKey(id), JSON.stringify(payload.data)); } catch (e) {}
    }
    applySession(id);
    return Promise.resolve({ id: id });
  }

  /* ── 모달 ── */
  function statLine() {
    var d = CG.store.read();
    return '원카드 ' + d.onecard.wins + '승 ' + d.onecard.losses + '패 · 블랙잭 ' + d.blackjack.wins + '승 ' + d.blackjack.losses + '패';
  }

  function userListHTML(exclude) {
    var ids = Object.keys(auth.users);
    if (!ids.length) return '<p class="on-note">이 기기에 저장된 계정이 없어요.</p>';
    return '<div class="acc-list">' + ids.map(function (id) {
      var u = auth.users[id];
      var on = current && current.id === id;
      return '<button class="acc-item' + (on ? ' is-on' : '') + '" data-switch="' + esc(id) + '"' + (id === exclude ? ' disabled' : '') + '>' +
        '<span class="acc-avatar">' + esc((u.nick || id).slice(0, 1)) + '</span>' +
        '<span class="acc-item-body"><b>' + esc(u.nick) + '</b><em>@' + esc(id) + '</em></span>' +
        '<span class="ri-check">' + (on ? '사용 중' : '전환') + '</span>' +
      '</button>';
    }).join('') + '</div>';
  }

  function openAccountModal(tab) {
    var mode = tab || (current ? 'profile' : 'login');
    var body;

    if (mode === 'profile' && current) {
      body =
        '<div class="acc-hero">' +
          '<span class="acc-avatar big">' + esc(current.nick.slice(0, 1)) + '</span>' +
          '<div><b>@' + esc(current.id) + '</b><em>' + esc(current.nick) + '</em></div>' +
        '</div>' +
        '<div class="acc-stats"><div><span>보유 칩</span><b>' + CG.fmt(CG.store.read().blackjack.chips) + '</b></div>' +
        '<div><span>전적</span><b style="font-size:12px">' + statLine() + '</b></div></div>' +
        '<h3>이 기기의 계정</h3>' + userListHTML(current.id) +
        '<div class="rule-actions"><button class="btn" id="accLogout">로그아웃</button>' +
        '<button class="btn" id="accSwitch">다른 계정 로그인</button></div>' +
        '<h3>백업</h3>' +
        '<p class="on-note" style="text-align:left">계정의 칩·전적은 <b>서버(Firebase)</b>에 저장되어 다른 기기에서도 이어서 할 수 있어요. 이 브라우저에도 사본이 남습니다. 백업 코드는 서버를 쓸 수 없을 때를 위한 보조 수단이며, 공유하지 마세요.</p>' +
        '<div class="rule-actions"><button class="btn" id="accExport">백업 코드 내보내기</button>' +
        '<button class="btn" id="accImport">백업 코드 불러오기</button></div>' +
        '<textarea class="on-input acc-code" id="accCodeBox" rows="3" placeholder="백업 코드를 붙여넣고 [가져오기]를 누르세요"></textarea>' +
        '<div class="rule-actions"><button class="btn btn-gold" id="accCodeApply">가져오기</button>' +
        '<button class="btn" id="accCodeCopy">복사</button></div>';
    } else if (mode === 'signup') {
      body =
        '<h3>회원가입</h3>' +
        '<div class="on-field"><label>아이디</label><input class="on-input" id="accId" maxlength="16" placeholder="영문 소문자·숫자·밑줄 3~16자" /></div>' +
        '<div class="on-field"><label>비밀번호</label><input class="on-input" id="accPw" type="password" maxlength="40" placeholder="4자 이상" /></div>' +
        '<div class="on-field"><label>비밀번호 확인</label><input class="on-input" id="accPw2" type="password" maxlength="40" /></div>' +
        '<div class="on-field"><label>표시 닉네임 (AI 대전·온라인에서 사용)</label><input class="on-input" id="accNick" maxlength="10" placeholder="예: 승민" /></div>' +
        '<button class="btn btn-gold" id="accSignup">계정 만들기</button>' +
        '<p class="on-note">비밀번호는 SHA-256 해시로만 저장되고 평문은 저장되지 않아요. 칩·전적은 서버에 저장되어 다른 기기에서도 이어집니다.</p>' +
        '<div class="rule-actions"><button class="btn" id="accToLogin">이미 계정이 있어요</button></div>';
    } else {
      body =
        '<h3>로그인</h3>' +
        '<div class="on-field"><label>아이디</label><input class="on-input" id="accId" maxlength="16" placeholder="아이디" /></div>' +
        '<div class="on-field"><label>비밀번호</label><input class="on-input" id="accPw" type="password" maxlength="40" placeholder="비밀번호" /></div>' +
        '<button class="btn btn-gold" id="accLoginBtn">로그인</button>' +
        '<div class="rule-actions"><button class="btn" id="accToSignup">회원가입</button></div>' +
        (Object.keys(auth.users).length ? '<h3>이 기기의 계정</h3>' + userListHTML(null) : '') +
        '<h3>백업 코드</h3>' +
        '<textarea class="on-input acc-code" id="accCodeBox" rows="3" placeholder="다른 기기에서 내보낸 백업 코드를 붙여넣으세요"></textarea>' +
        '<button class="btn" id="accCodeApply">백업 코드로 로그인</button>' +
        '<p class="on-note">서버에 저장된 계정이라 다른 기기에서도 같은 아이디로 이어서 할 수 있어요.</p>';
    }

    CG.openModal({
      title: current ? '내 계정' : '로그인 / 회원가입',
      body: body,
      onOpen: function (r) { wireModal(r, mode); }
    });
  }

  function msg(text, kind) { CG.toast(text, kind); }

  function wireModal(r, mode) {
    var q = function (s) { return r.querySelector(s); };
    var go = function (m) { CG.closeModal(); openAccountModal(m); };

    var toLogin = q('#accToLogin'); if (toLogin) toLogin.addEventListener('click', function () { go('login'); });
    var toSignup = q('#accToSignup'); if (toSignup) toSignup.addEventListener('click', function () { go('signup'); });
    var sw = q('#accSwitch'); if (sw) sw.addEventListener('click', function () { go('login'); });
    var lo = q('#accLogout'); if (lo) lo.addEventListener('click', function () {
      logout();
      CG.closeModal();
      msg('로그아웃했습니다', 'good');
    });

    var su = q('#accSignup');
    if (su) su.addEventListener('click', function () {
      var id = q('#accId').value, pw = q('#accPw').value, pw2 = q('#accPw2').value, nick = q('#accNick').value;
      if (pw !== pw2) { msg('비밀번호가 서로 달라요', 'warn'); return; }
      su.disabled = true;
      signup(id, pw, nick).then(function (u) {
        CG.closeModal();
        msg('@' + u.id + ' 계정으로 시작합니다', 'good');
      }, function (err) {
        su.disabled = false;
        msg(err, 'warn');
      });
    });

    var lb = q('#accLoginBtn');
    if (lb) lb.addEventListener('click', function () {
      var id = q('#accId').value, pw = q('#accPw').value;
      lb.disabled = true;
      login(id, pw).then(function (u) {
        CG.closeModal();
        msg('@' + u.id + ' 로그인 완료', 'good');
      }, function (err) {
        lb.disabled = false;
        msg(err, 'warn');
      });
    });

    var items = r.querySelectorAll('[data-switch]');
    for (var i = 0; i < items.length; i++) {
      items[i].addEventListener('click', function () {
        var id = this.getAttribute('data-switch');
        CG.closeModal();
        openAccountModalWithPrefill(id);
      });
    }

    var ex = q('#accExport');
    if (ex) ex.addEventListener('click', function () {
      var code = exportCode();
      var box = q('#accCodeBox');
      if (box) {
        box.value = code;
        box.focus();
        box.select();
      }
      copyText(code, '백업 코드를 복사했어요');
    });

    var imp = q('#accImport');
    if (imp) imp.addEventListener('click', function () {
      var box = q('#accCodeBox');
      if (box) { box.focus(); box.select(); }
      msg('아래 칸에 백업 코드를 붙여넣고 [가져오기]를 눌러 주세요');
    });

    var apply = q('#accCodeApply');
    if (apply) apply.addEventListener('click', function () {
      var box = q('#accCodeBox');
      apply.disabled = true;
      importCode(box ? box.value : '').then(function (u) {
        CG.closeModal();
        msg('@' + u.id + ' 계정을 불러왔습니다', 'good');
      }, function (err) {
        apply.disabled = false;
        msg(err, 'warn');
      });
    });

    var cp = q('#accCodeCopy');
    if (cp) cp.addEventListener('click', function () {
      var box = q('#accCodeBox');
      copyText(box ? box.value : '', '백업 코드를 복사했어요');
    });
  }

  function openAccountModalWithPrefill(id) {
    CG.openModal({
      title: '계정 전환',
      body: '<h3>@' + esc(id) + ' 로그인</h3>' +
        '<div class="on-field"><label>비밀번호</label><input class="on-input" id="accPw" type="password" maxlength="40" /></div>' +
        '<button class="btn btn-gold" id="accLoginBtn">로그인</button>',
      onOpen: function (r) {
        var btn = r.querySelector('#accLoginBtn');
        var pw = r.querySelector('#accPw');
        if (pw) pw.focus();
        btn.addEventListener('click', function () {
          btn.disabled = true;
          login(id, pw.value).then(function (u) {
            CG.closeModal();
            msg('@' + u.id + '로 전환했습니다', 'good');
          }, function (err) {
            btn.disabled = false;
            msg(err, 'warn');
          });
        });
      }
    });
  }

  function copyText(text, okMsg) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { if (okMsg) msg(okMsg, 'good'); }, function () {});
    }
  }

  /* ── 초기화 ── */
  function init() {
    loadAuth();
    var id = auth.session && auth.users[auth.session] ? auth.session : null;
    current = id ? { id: id, nick: auth.users[id].nick } : null;
    CG.store.setProfile(profileKey(id || ''));
    renderHeader();

    var btn = document.getElementById('accountBtn');
    if (btn) btn.addEventListener('click', function () { openAccountModal(); });

    // 로그아웃/로그인 시 헤더·게임 갱신을 위해 저장소 변경 훅
    var origWrite = CG.store.write;
    CG.store.write = function () {
      origWrite.call(CG.store);
      renderHeader();
      schedulePush();
    };
  }

  window.Account = {
    init: init,
    current: function () { return current; },
    nick: function () { return current ? current.nick : ''; },
    open: openAccountModal,
    logout: logout,
    isLoggedIn: function () { return !!current; },
    applyNick: function () { return current ? current.nick : ''; }
  };

  init();
})();
