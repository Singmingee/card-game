/* 원카드 — 가상 AI 플레이어 대전 (캐릭터 성격 · 난이도 · 리액션 · 랭킹) */
(function () {
  'use strict';
  var CG = window.CG;

  /* ── DOM ── */
  var el = {
    view: document.getElementById('view-onecard'),
    felt: document.getElementById('ocFelt'),
    opponents: document.getElementById('ocOpponents'),
    deck: document.getElementById('ocDeck'),
    deckCount: document.getElementById('ocDeckCount'),
    discard: document.getElementById('ocDiscard'),
    suitHint: document.getElementById('ocSuitHint'),
    attack: document.getElementById('ocAttack'),
    dir: document.getElementById('ocDir'),
    hand: document.getElementById('ocHand'),
    myCount: document.getElementById('ocMyCount'),
    meHead: document.querySelector('.oc-me .me-head'),
    status: document.getElementById('ocStatus'),
    take: document.getElementById('ocTake'),
    shout: document.getElementById('ocShout'),
    stats: document.getElementById('ocStats'),
    players: document.getElementById('ocPlayers'),
    diff: document.getElementById('ocDiff'),
    hintBtn: document.getElementById('ocHintBtn'),
    hint: document.getElementById('ocHint'),
    hintText: document.getElementById('ocHintText'),
    newBtn: document.getElementById('ocNew'),
    rosterBtn: document.getElementById('ocRoster')
  };
  if (!el.view) return;

  var HAND_LIMIT = 15;
  var DECLARE_ALLOWED_AT = 2;

  /* 난이도별 실력 파라미터 */
  var LEVEL = {
    easy: { random: 0.55, declare: 0.55, defend: 0.6, scout: 0.15, label: '쉬움' },
    normal: { random: 0.16, declare: 0.85, defend: 0.95, scout: 0.6, label: '보통' },
    hard: { random: 0.0, declare: 1.0, defend: 1.0, scout: 1.0, label: '어려움' }
  };

  var playerCount = 2;
  var level = 'normal';
  var hintOn = true;
  var rosterIds = ['minsu'];

  var S = null;
  var timer = null;
  var seen = { hand: 0, top: null, pending: 0 };

  /* ══════════════ 새 게임 ══════════════ */
  function rosterFor(count) {
    var need = count - 1;
    var ids = rosterIds.slice();
    while (ids.length < need) {
      var cand = null;
      for (var i = 0; i < CG.CHARACTERS.length; i++) {
        if (ids.indexOf(CG.CHARACTERS[i].id) < 0) { cand = CG.CHARACTERS[i].id; break; }
      }
      if (!cand) break;
      ids.push(cand);
    }
    return ids.slice(0, need);
  }

  function newGame(n) {
    clearTimeout(timer);
    playerCount = n || playerCount || 2;

    var deck = CG.shuffle(CG.makeDeck(true));
    seen = { hand: 0, top: null, pending: 0 };
    var ids = rosterFor(playerCount);
    rosterIds = ids.slice();
    var players = [{ name: '나', human: true, hand: [], out: false, declared: false, char: null, say: null }];
    ids.forEach(function (id) {
      var c = CG.characterById(id);
      players.push({ name: c.name, human: false, hand: [], out: false, declared: false, char: c, style: c.style, say: null });
    });

    for (var r = 0; r < 7; r++) {
      for (var p = 0; p < players.length; p++) players[p].hand.push(deck.pop());
    }

    var top = null;
    for (var g = 0; g < deck.length; g++) {
      var c = deck.pop();
      if (c && ['3', '4', '5', '6', '8', '9', '10'].indexOf(c.rank) >= 0) { top = c; break; }
      deck.unshift(c);
    }
    if (!top) top = deck.pop();

    S = {
      players: players,
      deck: deck,
      discard: [top],
      turn: 0,
      dir: 1,
      activeSuit: top.suit,
      pending: 0,
      status: 'playing',
      lastPlayed: top,
      await: null,
      result: null,
      round: (CG.store.read().onecard.games || 0) + 1
    };

    render();
    beginTurn();
  }
  function nameOf(i) { return S.players[i].human ? '나' : S.players[i].name; }
  function activeCount() { return S.players.filter(function (p) { return !p.out; }).length; }
  function lvl() { return LEVEL[level] || LEVEL.normal; }

  /* ══════════════ 규칙 ══════════════ */
  function needsSuit(card) {
    return card.rank === '7' || card.suit === 'BJ' || card.suit === 'CJ';
  }

  function attackValue(card) {
    if (card.suit === 'BJ') return 5;
    if (card.suit === 'CJ') return 7;
    if (card.rank === '2') return 2;
    if (card.rank === 'A') return card.suit === 'S' ? 5 : 3;
    if (card.rank === 'K') return 1;
    return 0;
  }

  function isPlayable(card) {
    if (!S) return false;
    if (card.suit === 'BJ' || card.suit === 'CJ') return true;
    if (card.suit === S.activeSuit) return true;
    var top = S.discard[S.discard.length - 1];
    if (top && top.rank !== 'JK' && card.rank === top.rank) return true;
    return false;
  }

  function stepIdx(from, steps) {
    var i = from;
    var total = S.players.length;
    for (var s = 0; s < steps; s++) {
      for (var guard = 0; guard < total; guard++) {
        i = (i + S.dir + total) % total;
        if (!S.players[i].out) break;
      }
    }
    return i;
  }

  function neighbor(pi, forward) {
    var dir = forward ? S.dir : -S.dir;
    var total = S.players.length;
    var i = pi;
    for (var g = 0; g < total; g++) {
      i = (i + dir + total) % total;
      if (!S.players[i].out) return S.players[i];
    }
    return S.players[pi];
  }

  function suitCount(pi, suit) {
    if (!suit || suit === 'BJ' || suit === 'CJ') return 0;
    var n = 0;
    S.players[pi].hand.forEach(function (c) { if (c.suit === suit) n++; });
    return n;
  }

  function majoritySuit(pi) {
    var best = 'S', max = -1;
    ['S', 'H', 'D', 'C'].forEach(function (s) {
      var n = suitCount(pi, s);
      if (n > max) { max = n; best = s; }
    });
    return best;
  }

  /* ══════════════ 리액션 ══════════════ */
  function say(pi, kind, n) {
    var p = S.players[pi];
    if (!p || p.human || !p.char) return;
    var text = CG.line(p.char, kind, n);
    if (!text) return;
    p.say = text;
    clearTimeout(p.sayTimer);
    p.sayTimer = setTimeout(function () {
      p.say = null;
      if (S && S.status !== 'over') renderOpponents();
    }, 2800);
    renderOpponents();
  }

  /* ══════════════ 카드 이동 ══════════════ */
  function reshuffle() {
    if (S.discard.length <= 1) return false;
    var top = S.discard.pop();
    var rest = S.discard.splice(0, S.discard.length);
    S.deck = CG.shuffle(S.deck.concat(rest));
    S.discard = [top];
    CG.toast('덱이 떨어져 버린 카드를 다시 섞었어요');
    return true;
  }

  function drawCards(pi, n) {
    var p = S.players[pi];
    var got = [];
    for (var i = 0; i < n; i++) {
      if (!S.deck.length && !reshuffle()) break;
      var c = S.deck.pop();
      if (!c) break;
      p.hand.push(c);
      got.push(c);
    }
    if (p.hand.length > 1) p.declared = false;
    return got;
  }

  function bust(pi) {
    var p = S.players[pi];
    if (p.hand.length >= HAND_LIMIT && !p.out) {
      p.out = true;
      CG.toast((p.human ? '나' : p.name) + ' 파산! (' + HAND_LIMIT + '장 이상)', 'warn');
      return true;
    }
    return false;
  }

  function afterBust(pi) {
    var act = S.players.filter(function (p) { return !p.out; });
    if (S.players[pi].human) { endGame('lose', null, '카드가 15장을 넘어 파산했어요.'); return; }
    if (act.length <= 1) {
      var winner = act[0] ? S.players.indexOf(act[0]) : 0;
      endGame(winner === 0 ? 'win' : 'lose', winner, '상대가 모두 파산했어요.');
      return;
    }
    S.turn = stepIdx(pi, 1);
    beginTurn();
  }

  /* ══════════════ 턴 진행 ══════════════ */
  function beginTurn() {
    clearTimeout(timer);
    if (!S || S.status !== 'playing') return;
    var guard = 0;
    while (S.players[S.turn].out && guard++ < 8) S.turn = stepIdx(S.turn, 1);
    var p = S.players[S.turn];
    render();
    if (p.human) return;
    timer = setTimeout(aiTurn, 640 + Math.random() * 200);
  }

  function finishTurn(pi, card) {
    var step = 1;
    if (card.rank === 'J') {
      step = 2;
      say(pi, 'skip');
    }
    if (card.rank === 'Q') {
      S.dir *= -1;
      if (activeCount() === 2) step = 0;
      say(pi, 'reverse');
    }
    S.turn = step === 0 ? pi : stepIdx(pi, step);
    beginTurn();
  }

  /* ══════════════ 카드 내기 ══════════════ */
  function doPlay(pi, card, suit) {
    var p = S.players[pi];
    var idx = -1;
    for (var i = 0; i < p.hand.length; i++) if (p.hand[i].id === card.id) { idx = i; break; }
    if (idx < 0) return;

    if (!isPlayable(card)) {
      S.illegal = (S.illegal || []).concat([{ who: nameOf(pi), card: CG.cardName(card), top: CG.cardName(S.discard[S.discard.length - 1]), suit: S.activeSuit }]);
    }

    p.hand.splice(idx, 1);
    S.discard.push(card);
    S.lastPlayed = card;

    var atk = attackValue(card);
    if (atk > 0) S.pending += atk;
    S.activeSuit = needsSuit(card) ? (suit || majoritySuit(pi)) : card.suit;

    if (!p.human && !needsSuit(card)) {
      if (Math.random() < 0.45) say(pi, 'play');
    }

    if (p.hand.length === 0) {
      render();
      endGame(p.human ? 'win' : 'lose', pi, p.human ? '카드를 모두 내서 승리했어요!' : p.name + '가 카드를 모두 냈어요.');
      return;
    }

    if (p.hand.length === 1 && !p.declared) {
      if (p.human) {
        S.status = 'awaitDeclare';
        S.await = { pi: pi, card: card };
        render();
        return;
      }
      if (Math.random() < lvl().declare) {
        p.declared = true;
        say(pi, 'onecard');
      } else {
        CG.toast(p.name + '가 원카드를 외치지 않아 2장을 받습니다', 'warn');
        drawCards(pi, 2);
        if (bust(pi)) { render(); afterBust(pi); return; }
      }
    }
    finishTurn(pi, card);
  }

  /* ══════════════ AI ══════════════ */
  function pickDefense(pi, defs) {
    var p = S.players[pi];
    var L = lvl();
    if (Math.random() < L.random) return CG.rand(defs);
    var sorted = defs.slice().sort(function (a, b) { return attackValue(a) - attackValue(b); });
    var nextN = neighbor(pi, true).hand.length;
    if (p.style === 'aggressive') return sorted[sorted.length - 1];
    if (p.style === 'sharp') return (nextN <= 3 && L.scout > 0.5) ? sorted[sorted.length - 1] : sorted[0];
    return sorted[0];
  }

  function pickPlay(pi, plays) {
    var p = S.players[pi];
    var L = lvl();
    if (Math.random() < L.random) return CG.rand(plays);

    var next = neighbor(pi, true);
    var prev = neighbor(pi, false);
    var nextN = next.hand.length;
    var prevN = prev.hand.length;
    var threat = nextN <= 3;
    var urgent = nextN <= 2;
    var scout = L.scout * (p.style === 'sharp' ? 1.25 : (p.style === 'cautious' ? 0.8 : 1));

    var best = null, bestScore = -1e9;
    plays.forEach(function (c) {
      var sc = Math.random() * 5;
      var atk = attackValue(c);

      if (atk > 0) {
        var base = 16 + atk * 2;
        if (p.style === 'aggressive') base += 22 + atk * 3;
        else if (p.style === 'cautious') base -= 12;
        if (urgent) base += 70 * scout;
        else if (threat) base += 38 * scout;
        sc += base;
      }

      if (c.rank === 'J') sc += urgent ? 62 * scout : (threat ? 24 * scout : 5);
      if (c.rank === 'Q') sc += (prevN < nextN && prevN <= 2) ? 48 * scout : 4;
      if (c.rank === '7') sc += 9 + (p.style === 'sharp' ? 6 : 0);
      if (c.suit === 'BJ' || c.suit === 'CJ') sc += (urgent || threat) ? -6 : -26;

      /* 손패 유지: 많은 무늬는 남기고 적은 무늬부터 정리 */
      sc += (4 - suitCount(pi, c.suit)) * 1.3;

      if (sc > bestScore) { bestScore = sc; best = c; }
    });
    return best;
  }

  function aiTurn() {
    if (!S || S.status !== 'playing') return;
    var pi = S.turn;
    var p = S.players[pi];
    if (!p || p.human || p.out) return;

    var plays = p.hand.filter(isPlayable);

    /* ① 공격을 받은 상황 */
    if (S.pending > 0) {
      var defs = plays.filter(function (c) { return attackValue(c) > 0; });
      if (defs.length && Math.random() < lvl().defend) {
        var card = pickDefense(pi, defs);
        if (attackValue(card) > 0) say(pi, 'defend');
        doPlay(pi, card, majoritySuit(pi));
        return;
      }
      var n = S.pending;
      S.pending = 0;
      drawCards(pi, n);
      say(pi, 'hit');
      if (bust(pi)) { render(); afterBust(pi); return; }
      S.turn = stepIdx(pi, 1);
      beginTurn();
      return;
    }

    /* ② 낼 카드가 없음 → 1장 받고 턴 넘김 */
    if (!plays.length) {
      var got = drawCards(pi, 1);
      if (bust(pi)) { render(); afterBust(pi); return; }
      if (got.length === 0) { S.turn = stepIdx(pi, 1); beginTurn(); return; }
      S.turn = stepIdx(pi, 1);
      beginTurn();
      return;
    }

    /* ③ 카드 내기 */
    var choice = pickPlay(pi, plays);
    if (needsSuit(choice)) {
      var suit = level === 'easy' ? CG.rand(['S', 'H', 'D', 'C']) : majoritySuit(pi);
      doPlay(pi, choice, suit);
    } else {
      if (attackValue(choice) > 0) say(pi, 'attack', attackValue(choice));
      doPlay(pi, choice);
    }
  }

  /* ══════════════ 사람 입력 ══════════════ */
  function humanCanAct() {
    return S && S.status === 'playing' && S.players[S.turn].human;
  }

  function askSuit(card, cb) {
    var names = { S: '스페이드', H: '하트', D: '다이아', C: '클럽' };
    var cls = { S: '', H: 'red', D: 'red', C: '' };
    var mine = { S: 0, H: 0, D: 0, C: 0 };
    S.players[0].hand.forEach(function (c) { if (mine[c.suit] != null) mine[c.suit]++; });
    var html = '<p style="margin-bottom:10px;color:#9bb3a7">' +
      (card.rank === '7' ? '7을 냈습니다.' : '조커를 냈습니다.') +
      ' 이어갈 무늬를 고르세요.</p><div class="suit-grid">';
    ['S', 'H', 'D', 'C'].forEach(function (s) {
      html += '<button class="suit-btn ' + cls[s] + '" data-suit="' + s + '">' +
        CG.SUITS[s].sym + '<small>' + names[s] + (mine[s] ? ' · ' + mine[s] + '장' : '') + '</small></button>';
    });
    html += '</div>';

    CG.openModal({
      title: '무늬 선택',
      body: html,
      dismissible: false,
      onOpen: function (root) {
        var btns = root.querySelectorAll('.suit-btn');
        for (var i = 0; i < btns.length; i++) {
          btns[i].addEventListener('click', function () {
            var suit = this.getAttribute('data-suit');
            CG.closeModal();
            cb(suit);
          });
        }
      }
    });
  }

  function onCardClick(card) {
    if (!humanCanAct()) return;
    if (S.pending > 0) {
      if (attackValue(card) === 0) {
        CG.toast('공격 중에는 공격 카드로 막거나 받아야 해요', 'warn');
        return;
      }
      if (!isPlayable(card)) {
        CG.toast('무늬나 숫자가 맞지 않아 막을 수 없어요', 'warn');
        return;
      }
    } else if (!isPlayable(card)) {
      CG.toast('이 카드는 지금 낼 수 없어요', 'warn');
      return;
    }
    if (needsSuit(card)) {
      askSuit(card, function (suit) { doPlay(0, card, suit); });
    } else {
      doPlay(0, card);
    }
  }

  function declareShout() {
    if (!S) return;
    var me = S.players[0];
    if (S.status === 'awaitDeclare' && S.await) {
      var pi = S.await.pi;
      S.players[pi].declared = true;
      S.status = 'playing';
      CG.toast('원카드!', 'good');
      var card = S.await.card;
      S.await = null;
      finishTurn(pi, card);
      return;
    }
    if (S.status === 'playing' && S.turn === 0 && me.hand.length > 0 && me.hand.length <= DECLARE_ALLOWED_AT) {
      me.declared = true;
      CG.toast('원카드를 외쳤습니다', 'good');
      render();
    }
  }

  function giveUpDeclare() {
    if (!S || S.status !== 'awaitDeclare' || !S.await) return;
    var pi = S.await.pi;
    var card = S.await.card;
    S.await = null;
    S.status = 'playing';
    drawCards(pi, 2);
    CG.toast('원카드를 외치지 못해 2장을 받았습니다', 'warn');
    render();
    finishTurn(pi, card);
  }

  function takeCards() {
    if (!S) return;
    if (S.status === 'awaitDeclare') { giveUpDeclare(); return; }
    if (!humanCanAct()) return;
    var n = S.pending > 0 ? S.pending : 1;
    S.pending = 0;
    drawCards(0, n);
    CG.toast(n > 1 ? '공격 ' + n + '장을 받았습니다' : '카드 1장을 받았습니다');
    if (bust(0)) { render(); afterBust(0); return; }
    render();
    S.turn = stepIdx(0, 1);
    beginTurn();
  }

  /* ══════════════ 종료 · 랭킹 ══════════════ */
  function ranking() {
    return S.players.map(function (p, i) { return { p: p, i: i }; }).sort(function (a, b) {
      if (a.p.out !== b.p.out) return a.p.out ? 1 : -1;
      return a.p.hand.length - b.p.hand.length;
    });
  }

  function endGame(outcome, winnerIdx, sub) {
    S.status = 'over';
    clearTimeout(timer);
    S.result = { outcome: outcome, winner: winnerIdx, sub: sub || '', rank: ranking() };

    var d = CG.store.read();
    var stats = d.onecard;
    stats.games += 1;
    if (outcome === 'win') stats.wins += 1; else stats.losses += 1;

    S.players.forEach(function (p, i) {
      if (i === 0 || !p.char) return;
      var r = stats.records[p.char.id] || (stats.records[p.char.id] = { w: 0, l: 0 });
      if (outcome === 'win') r.w += 1; else r.l += 1;
    });

    CG.store.write();
    if (winnerIdx != null) say(winnerIdx, 'win');
    var loser = ranking()[ranking().length - 1];
    if (loser && loser.i !== winnerIdx) say(loser.i, 'lose');

    render();
    if (typeof window.CG.onStatsChange === 'function') window.CG.onStatsChange();
  }

  /* ══════════════ 렌더 ══════════════ */
  function render() {
    if (!S) return;
    renderOpponents();
    renderCenter();
    renderHand();
    renderStatus();
    renderHint();
    updateStats();
    renderResult();
  }

  function renderOpponents() {
    el.opponents.innerHTML = '';
    for (var i = 1; i < S.players.length; i++) {
      var p = S.players[i];
      var node = document.createElement('div');
      node.className = 'opp';
      if (S.turn === i && S.status !== 'over') node.classList.add('is-turn');
      if (p.out) node.classList.add('is-out');

      var minis = '';
      var shown = Math.min(p.hand.length, 5);
      for (var m = 0; m < shown; m++) minis += '<span class="mini"></span>';

      node.innerHTML =
        (p.say ? '<div class="opp-bubble">' + CG.esc(p.say) + '</div>' : '') +
        '<div class="opp-top">' + CG.avatarHTML(p.char) +
        '<span class="opp-id"><span class="opp-name">' + p.name + '</span>' +
        '<span class="opp-style">' + (p.char ? p.char.tag : '') + '</span></span></div>' +
        '<div class="opp-cards">' + minis + '<span class="opp-count">' + p.hand.length + '</span></div>' +
        (p.out ? '<div class="opp-tag">파산</div>' :
          (p.hand.length === 1 && p.declared ? '<div class="opp-tag is-shout">원카드</div>' : ''));
      el.opponents.appendChild(node);
    }
  }

  function renderCenter() {
    el.deckCount.textContent = S.deck.length;
    el.discard.innerHTML = '';
    var top = S.discard[S.discard.length - 1];
    if (top) {
      var isNew = seen.top !== null && seen.top !== top.id;
      el.discard.appendChild(CG.cardEl(top, { cls: isNew ? 'slam' : '' }));
      seen.top = top.id;
    }
    el.deck.classList.toggle('is-hint',
      S.status === 'playing' && S.turn === 0 && S.pending === 0 && S.players[0].hand.filter(isPlayable).length === 0);

    if (top && needsSuit(top)) {
      var info = CG.SUITS[S.activeSuit];
      el.suitHint.hidden = false;
      el.suitHint.className = 'suit-hint ' + (info.cls.indexOf('red') >= 0 ? 'red' : 'black');
      el.suitHint.innerHTML = info.sym + '<small>선택</small>';
    } else {
      el.suitHint.hidden = true;
    }

    if (S.pending > 0) {
      el.attack.hidden = false;
      el.attack.innerHTML = '공격 <b>+' + S.pending + '</b>';
      if (S.pending > seen.pending) {
        el.attack.classList.remove('is-hot');
        void el.attack.offsetWidth;
        el.attack.classList.add('is-hot');
        el.felt.classList.remove('is-shake');
        void el.felt.offsetWidth;
        el.felt.classList.add('is-shake');
      }
    } else {
      el.attack.hidden = true;
    }
    seen.pending = S.pending;

    el.dir.textContent = S.dir === 1 ? '↻ 시계방향' : '↺ 반시계방향';
  }

  function renderHand() {
    var me = S.players[0];
    var hint = hintOn ? computeHint() : null;
    el.hand.innerHTML = '';
    var canAct = S.status === 'playing' && S.turn === 0;
    var prevCount = seen.hand;
    me.hand.forEach(function (c, ci) {
      var playable = canAct && (S.pending > 0 ? (attackValue(c) > 0 && isPlayable(c)) : isPlayable(c));
      var node = CG.cardEl(c, {
        playable: playable,
        dead: canAct && !playable,
        hint: hint && hint.cardId === c.id,
        cls: ci >= prevCount ? 'deal-in' : ''
      });
      node.addEventListener('click', function () { onCardClick(c); });
      el.hand.appendChild(node);
    });
    seen.hand = me.hand.length;
    el.myCount.textContent = me.hand.length + '장';
    el.meHead.classList.toggle('is-turn', S.turn === 0 && S.status !== 'over');
    CG.fitHand(el.hand);
  }

  function renderStatus() {
    var me = S.players[0];
    el.take.hidden = true;
    el.take.className = 'btn btn-ghost';

    if (S.status === 'over') {
      el.shout.disabled = true;
      el.status.innerHTML = S.result && S.result.outcome === 'win'
        ? '<b class="hl">승리!</b> 한 판 더 도전해 보세요.'
        : '<b class="warn">패배</b> 한 판 더 도전해 보세요.';
      return;
    }

    if (S.status === 'awaitDeclare') {
      el.take.hidden = false;
      el.take.className = 'btn btn-danger';
      el.take.textContent = '포기 (+2장)';
      el.shout.disabled = false;
      el.shout.textContent = '원카드!';
      el.status.innerHTML = '<span class="warn">원카드!</span> 를 외치세요. 외치지 않으면 <b>2장</b>을 받습니다.';
      return;
    }

    if (S.turn !== 0) {
      var cur = S.players[S.turn];
      el.shout.disabled = true;
      var html = '<b>' + cur.name + '</b> 차례예요';
      if (S.pending > 0) html += ' · <span class="warn">공격 ' + S.pending + '장 처리 중</span>';
      el.status.innerHTML = html;
      return;
    }

    var playable = me.hand.filter(isPlayable);
    if (S.pending > 0) {
      var defs = playable.filter(function (c) { return attackValue(c) > 0; });
      el.take.hidden = false;
      el.take.className = 'btn btn-danger';
      el.take.textContent = S.pending + '장 받기';
      el.status.innerHTML = defs.length
        ? '<span class="warn">공격 +' + S.pending + '</span> · 공격 카드로 막거나 <b>' + S.pending + '장</b>을 받으세요.'
        : '<span class="warn">공격 +' + S.pending + '</span> · 막을 카드가 없어요. <b>' + S.pending + '장</b>을 받아야 합니다.';
    } else if (!playable.length) {
      el.take.hidden = false;
      el.take.textContent = '1장 받기';
      el.status.innerHTML = '낼 카드가 없어요. 덱에서 <b>1장</b> 받으세요.';
    } else {
      el.status.innerHTML = '낼 카드를 고르세요 · 덱을 누르면 <b>1장</b> 받고 턴을 넘깁니다.';
    }
    el.shout.disabled = !(me.hand.length > 0 && me.hand.length <= DECLARE_ALLOWED_AT);
    el.shout.textContent = me.hand.length === DECLARE_ALLOWED_AT ? '원카드! (미리)' : '원카드!';
  }

  /* ══════════════ 연습 힌트 ══════════════ */
  function computeHint() {
    if (!S) return null;
    if (S.status === 'awaitDeclare') {
      return { html: '손에 <b>1장</b>이 남았습니다. <b>원카드!</b>를 외치세요. 외치지 않으면 2장을 받습니다.' };
    }
    if (S.status !== 'playing') return null;

    if (S.turn !== 0) {
      var cur = S.players[S.turn];
      return { html: '<b>' + cur.name + '</b> 차례를 기다리는 중' + (S.pending > 0 ? ' · 공격 <b>' + S.pending + '장</b>이 쌓여 있어요' : '') };
    }

    var me = S.players[0];
    var plays = me.hand.filter(isPlayable);
    var next = neighbor(0, true);
    var nextN = next.hand.length;

    if (S.pending > 0) {
      var defs = plays.filter(function (c) { return attackValue(c) > 0; });
      if (defs.length) {
        var best = defs.slice().sort(function (a, b) { return attackValue(a) - attackValue(b); })[0];
        return {
          cardId: best.id,
          html: '추천: <b>' + CG.cardName(best) + '</b> 카드로 방어하세요 → ' + next.name + '에게 <b>' + (S.pending + attackValue(best)) + '장</b>이 넘어갑니다.'
        };
      }
      return { html: '막을 공격 카드가 없습니다. <b>' + S.pending + '장 받기</b>가 최선이에요.' };
    }

    if (!plays.length) return { html: '낼 카드가 없습니다. 덱에서 <b>1장</b> 받고 턴을 넘기세요.' };

    var attacks = plays.filter(function (c) { return attackValue(c) > 0; });
    var js = plays.filter(function (c) { return c.rank === 'J'; });
    var sevens = plays.filter(function (c) { return c.rank === '7'; });

    if (nextN <= 2 && js.length) {
      return { cardId: js[0].id, html: '<b>' + next.name + '</b>가 ' + nextN + '장! <b>J</b>로 점프해 승리를 막으세요.' };
    }
    if (nextN <= 3 && attacks.length) {
      var big = attacks.slice().sort(function (a, b) { return attackValue(b) - attackValue(a); })[0];
      return { cardId: big.id, html: '<b>' + next.name + '</b>가 ' + nextN + '장이라 위험해요. 추천 카드는 <b>' + CG.cardName(big) + '</b> (+' + attackValue(big) + ' 공격).' };
    }
    if (sevens.length) {
      var suit = majoritySuit(0);
      return { cardId: sevens[0].id, html: '<b>7</b>을 내고 <b>' + CG.SUITS[suit].sym + ' ' + CG.SUITS[suit].name + '</b>를 지정하면 가장 많은 무늬로 몰 수 있어요.' };
    }

    var safe = plays.filter(function (c) { return attackValue(c) === 0 && !needsSuit(c); });
    var plain = plays.filter(function (c) { return !needsSuit(c); });
    var pool = safe.length ? safe : (plain.length ? plain : plays);
    var pick = pool.slice().sort(function (a, b) {
      var av = attackValue(a), bv = attackValue(b);
      if (av !== bv) return av - bv;
      return suitCount(0, a.suit) - suitCount(0, b.suit);
    })[0];
    var leavesOne = me.hand.length === 2 && pick;
    var msg;
    if (leavesOne) {
      msg = '추천 카드는 <b>' + CG.cardName(pick) + '</b> — 내면 1장이 남습니다. 누르기 전에 <b>원카드!</b>를 먼저 외치세요.';
    } else if (attackValue(pick) > 0) {
      msg = '추천 카드는 <b>' + CG.cardName(pick) + '</b> (+' + attackValue(pick) + ' 공격) — 지금 낼 수 있는 카드 중 부담이 가장 적어요.';
    } else if (needsSuit(pick)) {
      msg = '추천 카드는 <b>' + CG.cardName(pick) + '</b> — 무늬를 바꿔 흐름을 가져올 수 있어요.';
    } else {
      msg = '추천 카드는 <b>' + CG.cardName(pick) + '</b> — 무늬를 유지하기 좋아요. 공격 카드는 아껴 두세요.';
    }
    return { cardId: pick.id, html: msg };
  }

  function renderHint() {
    if (!S) return;
    var show = hintOn;
    el.hint.hidden = !show;
    el.hintBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
    if (!show) return;
    var h = computeHint();
    if (!h) { el.hint.hidden = true; return; }
    el.hintText.innerHTML = h.html;
  }

  function updateStats() {
    var s = CG.store.read().onecard;
    el.stats.textContent = s.wins + '승 ' + s.losses + '패';
  }

  function renderResult() {
    var old = el.felt.querySelector('.result-overlay');
    if (old) old.remove();
    if (S.status !== 'over' || !S.result) return;

    var win = S.result.outcome === 'win';
    var d = CG.store.read().onecard;
    var rows = '';
    var med = ['1', '2', '3', '4'];
    S.result.rank.forEach(function (r, idx) {
      var p = r.p;
      rows += '<div class="ro-rank-row' + (r.i === 0 ? ' me' : '') + (p.out ? ' out' : '') + '">' +
        '<span class="n">' + med[idx] + '</span>' +
        '<span>' + (r.i === 0 ? '나' : p.name) + (p.out ? ' (파산)' : '') + '</span>' +
        '<span class="v">' + p.hand.length + '장</span></div>';
    });

    var recLine = '';
    S.players.forEach(function (p, i) {
      if (i === 0 || !p.char) return;
      var r = d.records[p.char.id];
      if (!r) return;
      recLine += (recLine ? ' · ' : '') + 'vs ' + p.name + ' ' + r.w + '승 ' + r.l + '패';
    });

    var wrap = document.createElement('div');
    wrap.className = 'result-overlay ' + (win ? 'win' : 'lose');
    wrap.innerHTML =
      '<div class="ro-title">' + (win ? '승리!' : '패배') + '</div>' +
      '<div class="ro-sub">' + CG.esc(S.result.sub || '') + '</div>' +
      '<div class="ro-rank">' + rows + '</div>' +
      (recLine ? '<div class="ro-sub" style="font-size:11px">' + recLine + '</div>' : '') +
      '<div class="rule-actions" style="width:100%;max-width:300px;margin-top:2px">' +
      '<button class="btn btn-gold" data-act="again">바로 재도전</button>' +
      '<button class="btn" data-act="lobby">로비로</button>' +
      '</div>';
    el.felt.appendChild(wrap);
    wrap.querySelector('[data-act="again"]').addEventListener('click', function () { newGame(playerCount); });
    wrap.querySelector('[data-act="lobby"]').addEventListener('click', function () {
      var b = document.querySelector('.tab[data-view="lobby"]');
      if (b) b.click();
    });
  }

  /* ══════════════ 상대 선택 모달 ══════════════ */
  function openRoster() {
    var need = playerCount - 1;
    var sel = rosterFor(playerCount);

    function build() {
      var html = '<p class="roster-tip">이번 판에 함께 앉을 가상 플레이어를 고르세요. <b>' + need + '명</b>이 참가합니다.</p><div class="roster-list">';
      CG.CHARACTERS.forEach(function (c) {
        var on = sel.indexOf(c.id) >= 0;
        html += '<button class="roster-item' + (on ? ' is-on' : '') + '" data-c="' + c.id + '">' +
          CG.avatarHTML(c) +
          '<span class="ri-body"><b>' + c.name + '</b><em>' + c.tag + ' · ' + c.blurb + '</em></span>' +
          '<span class="ri-check">' + (on ? '선택' : '') + '</span></button>';
      });
      html += '</div><div class="rule-actions"><button class="btn btn-gold" id="rosterApply">이 상대로 시작</button>' +
        '<button class="btn" id="rosterClose">닫기</button></div>';
      return html;
    }

    CG.openModal({
      title: 'AI 상대 선택',
      body: build(),
      onOpen: function (root) {
        function wire() {
          root.innerHTML = build();
          var items = root.querySelectorAll('.roster-item');
          for (var i = 0; i < items.length; i++) {
            items[i].addEventListener('click', function () {
              var id = this.getAttribute('data-c');
              var at = sel.indexOf(id);
              if (at >= 0) {
                if (sel.length > 1) sel.splice(at, 1);
              } else {
                sel.push(id);
                while (sel.length > need) sel.shift();
              }
              wire();
            });
          }
          root.querySelector('#rosterApply').addEventListener('click', function () {
            while (sel.length < need) {
              var cand = null;
              for (var k = 0; k < CG.CHARACTERS.length; k++) {
                if (sel.indexOf(CG.CHARACTERS[k].id) < 0) { cand = CG.CHARACTERS[k].id; break; }
              }
              if (!cand) break;
              sel.push(cand);
            }
            rosterIds = sel.slice();
            CG.closeModal();
            newGame(playerCount);
          });
          root.querySelector('#rosterClose').addEventListener('click', CG.closeModal);
        }
        wire();
      }
    });
  }

  /* ══════════════ 이벤트 ══════════════ */
  el.deck.addEventListener('click', function () {
    if (!humanCanAct() && S.status !== 'awaitDeclare') return;
    takeCards();
  });
  el.take.addEventListener('click', takeCards);
  el.shout.addEventListener('click', declareShout);
  el.newBtn.addEventListener('click', function () { newGame(playerCount); });
  if (el.rosterBtn) el.rosterBtn.addEventListener('click', openRoster);
  el.hintBtn.addEventListener('click', function () {
    hintOn = !hintOn;
    renderHint();
  });

  el.players.addEventListener('click', function (e) {
    var btn = e.target.closest('.seg-btn');
    if (!btn) return;
    var n = parseInt(btn.getAttribute('data-n'), 10);
    if (n === playerCount && S && S.status !== 'over') return;
    playerCount = n;
    syncSeg();
    newGame(n);
  });

  el.diff.addEventListener('click', function (e) {
    var btn = e.target.closest('.seg-btn');
    if (!btn) return;
    var d = btn.getAttribute('data-d');
    if (!LEVEL[d]) return;
    level = d;
    syncSeg();
    render();
  });

  function syncSeg() {
    var pb = el.players.querySelectorAll('.seg-btn');
    for (var i = 0; i < pb.length; i++) {
      pb[i].classList.toggle('is-active', parseInt(pb[i].getAttribute('data-n'), 10) === playerCount);
    }
    var db = el.diff.querySelectorAll('.seg-btn');
    for (var j = 0; j < db.length; j++) {
      db[j].classList.toggle('is-active', db[j].getAttribute('data-d') === level);
    }
  }

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (S) CG.fitHand(el.hand); }, 120);
  });

  /* ══════════════ 공개 API ══════════════ */
  window.OneCard = {
    onShow: function () {
      if (!S) { syncSeg(); newGame(playerCount); }
      else { render(); CG.fitHand(el.hand); }
    },
    reset: function () { newGame(playerCount); },
    restartStats: function () { updateStats(); },
    debug: function () { return S; }
  };

  syncSeg();
})();
