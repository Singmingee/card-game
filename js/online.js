/* 온라인 친구 대전 — PeerJS(WebRTC) + 방장 권위(Host-authoritative) 게임 엔진
   · 방 만들기/들어가기, 초대 링크, 대기실
   · 원카드 2~8인(5명 이상 2덱), 블랙잭 2~8인 턴제
*/
(function () {
  'use strict';
  var CG = window.CG;
  var root = document.getElementById('onRoot');
  if (!root) return;

  var ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
      // 릴레이(TURN) — 회사·학교·모바일망처럼 P2P 직접 연결이 막히는 환경 대비
      {
        urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443'],
        username: 'openrelayproject',
        credential: 'openrelayproject'
      }
    ],
    iceCandidatePoolSize: 4
  };

  var net = {
    mode: 'idle',        // idle | host | guest
    peer: null,
    conns: {},
    hostConn: null,
    code: '',
    codeInput: '',
    game: 'onecard',
    max: 4,
    myName: '',
    myId: '',
    myIndex: 0,
    players: [],
    room: null,
    status: 'entry',     // entry | connecting | room | playing
    state: null,
    hand: [],
    priv: null,
    note: '',
    publish: true,
    geo: null,
    nearby: [],
    nearbyState: 'idle',
    nearbyMsg: ''
  };

  var G = null;          // 방장 권위 게임 상태
  var GX = null;         // 신규 게임 세션(라이어·부루마블·마피아)
  var GAMES = [
    { id: 'onecard', name: '원카드', emoji: '🃏', min: 2, maxes: [2, 4, 6, 8] },
    { id: 'blackjack', name: '블랙잭', emoji: '🎰', min: 2, maxes: [2, 4, 6, 8] },
    { id: 'liar', name: '라이어', emoji: '🕵️', min: 3, maxes: [3, 5, 6, 8] },
    { id: 'bluemarble', name: '부루마블', emoji: '🎲', min: 2, maxes: [2, 3, 4] },
    { id: 'mafia', name: '마피아', emoji: '🐺', min: 4, maxes: [5, 6, 8] }
  ];
  function metaOf(id) {
    for (var i = 0; i < GAMES.length; i++) if (GAMES[i].id === id) return GAMES[i];
    return GAMES[0];
  }
  function modOf(id) {
    if (id === 'liar') return window.Liar;
    if (id === 'bluemarble') return window.BlueMarble;
    if (id === 'mafia') return window.Mafia;
    return null;
  }
  var timers = [];
  var gameSeq = 0;       // 게임 식별자
  var appliedGid = 0;    // 계정에 이미 반영한 게임
  var events = [];       // 연결 진단 로그
  var keepAlive = null;
  var roomBeat = null;
  var hostPeers = {};    // gid -> { pc, ch, cands, seen }
  var signalPoll = null; // 호스트: 손님 offer 감시
  var guestPoll = null;  // 손님: answer/candidate 감시
  var guestLink = null;  // 손님 측 연결
  function ev(t) {
    events.push(new Date().toISOString().slice(11, 23) + ' ' + t);
    if (events.length > 60) events.shift();
  }

  /* ══════════════ 유틸 ══════════════ */
  function esc(s) { return CG.esc(s); }
  function later(fn, ms) { var t = setTimeout(fn, ms); timers.push(t); return t; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function idxOf(id) {
    for (var i = 0; i < net.players.length; i++) if (net.players[i].id === id) return i;
    return -1;
  }
  function sendTo(gid, msg) {
    var st = hostPeers[gid];
    if (st && st.ch && st.ch.readyState === 'open') {
      try { st.ch.send(JSON.stringify(msg)); } catch (e) {}
    }
  }
  function broadcast(msg) {
    net.players.forEach(function (p, i) { if (i > 0) sendTo(p.id, msg); });
  }
  function send(msg) {
    if (net.mode === 'host') { if (msg && msg.t === 'act') handleAct(0, msg); return; }
    if (guestLink && guestLink.ch && guestLink.ch.readyState === 'open') {
      try { guestLink.ch.send(JSON.stringify(msg)); } catch (e) {}
    }
  }

  function myNameSafe() {
    var n = (net.myName || '').trim().slice(0, 10);
    return n || '플레이어';
  }
  function inviteLink(code) {
    return location.origin + location.pathname + '?room=' + code;
  }
  function makeCode() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var s = '';
    for (var i = 0; i < 4; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
    return s;
  }
  function parseCode(v) {
    var s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (s.indexOf('CG') === 0 && s.length > 4) s = s.slice(2);
    return s.length === 4 ? s : '';
  }
  function errText(err) {
    var t = err && err.type;
    if (t === 'peer-unavailable') return '그 코드의 방을 찾을 수 없어요. 코드를 다시 확인하거나 방장이 방을 닫았는지 확인해 주세요.';
    if (t === 'network' || t === 'server-error') return '시그널링 서버에 연결하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
    if (t === 'unavailable-id') return '방 코드가 이미 사용 중이에요. 다시 시도해 주세요.';
    if (t === 'browser-incompatible') return '이 브라우저에서는 WebRTC를 사용할 수 없어요.';
    if (t === 'webrtc') return 'WebRTC 연결이 끊겼어요. 방화벽이나 네트워크 환경에서 P2P가 막혀 있을 수 있어요.';
    return '연결 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
  }
  function failModal(title, body) {
    CG.openModal({
      title: title,
      body: '<p style="line-height:1.7;color:#d3e0d8">' + esc(body) + '</p>' +
        '<div class="rule-note">같은 방 코드를 다시 확인하고, 두 기기가 모두 인터넷에 연결되어 있는지 확인해 주세요. ' +
        '회사·학교 네트워크는 P2P 연결을 막는 경우가 있어요.</div>' +
        '<div class="rule-actions"><button class="btn" id="onFailOk">확인</button></div>',
      onOpen: function (r) {
        var b = r.querySelector('#onFailOk');
        if (b) b.addEventListener('click', CG.closeModal);
      }
    });
  }

  /* ══════════════ 렌더 ══════════════ */
  function render() {
    if (net.status === 'entry' || net.status === 'connecting') root.innerHTML = entryHTML();
    else if (net.status === 'room') root.innerHTML = roomHTML();
    else root.innerHTML = gameHTML();
    wire();
    if (net.status === 'playing' && net.state && net.state.game === 'onecard') {
      var hand = root.querySelector('#onMyHand');
      if (hand) CG.fitHand(hand);
    }
  }

  function entryHTML() {
    var busy = net.status === 'connecting';
    var meta = metaOf(net.game);
    if (meta.maxes.indexOf(net.max) < 0) net.max = meta.maxes[meta.maxes.length - 1];
    return '<div class="on-panel">' +
      '<div class="on-card">' +
        '<h3>닉네임</h3>' +
        '<input class="on-input" id="onName" maxlength="10" placeholder="친구들에게 보일 이름" value="' + esc(net.myName) + '" />' +
      '</div>' +
      nearbyHTML() +
      '<div class="on-card">' +
        '<h3>방 만들기</h3>' +
        '<div class="on-field"><label>게임</label><div class="seg seg-wrap" id="onGameSeg">' +
          GAMES.map(function (g) {
            return '<button class="seg-btn' + (net.game === g.id ? ' is-active' : '') + '" data-g="' + g.id + '">' + g.emoji + ' ' + g.name + '</button>';
          }).join('') +
        '</div></div>' +
        '<div class="on-field"><label>최대 인원</label><div class="seg" id="onMaxSeg">' +
          meta.maxes.map(function (m) {
            return '<button class="seg-btn' + (net.max === m ? ' is-active' : '') + '" data-m="' + m + '">' + m + '명</button>';
          }).join('') +
        '</div></div>' +
        '<label class="on-check"><input type="checkbox" id="onPublish"' + (net.publish ? ' checked' : '') + ' />' +
        '<span>내 주변 5km에 방 공개</span></label>' +
        '<button class="btn btn-gold" id="onCreate"' + (busy ? ' disabled' : '') + '>방 만들기</button>' +
      '</div>' +
      '<div class="on-card">' +
        '<h3>방 들어가기</h3>' +
        '<input class="on-input code" id="onCode" maxlength="7" placeholder="CG-XXXX" value="' + esc(net.codeInput) + '" />' +
        '<button class="btn" id="onJoin"' + (busy ? ' disabled' : '') + '>입장하기</button>' +
      '</div>' +
      (busy ? '<div class="on-badge">연결 중…</div>' : '') +
      '<p class="on-note">같은 방 코드를 가진 친구끼리 원카드·블랙잭·라이어·부루마블·마피아를 함께 플레이합니다. 게임 상태는 서버를 거쳐 동기화됩니다.</p>' +
    '</div>';
  }

  function nearbyHTML() {
    var body = '';
    if (net.nearbyState === 'loading') {
      body = '<p class="on-note">주변 방을 찾는 중…</p>';
    } else if (net.nearbyState === 'error') {
      body = '<p class="on-note">' + esc(net.nearbyMsg || '방 목록을 불러오지 못했어요.') + '</p>' +
        '<button class="btn" id="onNearbyBtn">다시 찾기</button>';
    } else if (net.nearbyState === 'done') {
      if (!net.nearby.length) {
        body = '<p class="on-note">지금 5km 안에 열린 방이 없어요. 방을 만들거나 초대 링크로 들어가세요.</p>';
      } else {
        body = net.nearby.map(function (r) {
          var gm = metaOf(r.game);
          return '<button class="near-item" data-room="' + esc(r.code) + '">' +
            '<span class="near-game">' + gm.emoji + '</span>' +
            '<span class="near-body"><b>' + esc(r.hostName) + '의 방</b>' +
            '<em>' + gm.name + ' · ' + r.playerCount + '/' + r.maxPlayers + '명</em></span>' +
            '<span class="near-dist">' + (r.dist != null ? FB.fmtDist(r.dist) : '거리 정보 없음') + '</span>' +
          '</button>';
        }).join('');
      }
      body += '<p class="on-note">' + (net.geo ? '내 위치 기준 5km 이내 · 최근 60초 내 갱신된 방' : '위치를 사용할 수 없어 거리 없이 표시합니다') + '</p>' +
        '<button class="btn" id="onNearbyBtn">새로고침</button>';
    } else {
      body = '<button class="btn" id="onNearbyBtn">📍 내 위치로 방 찾기</button>' +
        '<p class="on-note">위치 권한을 허용하면 5km 안에서 대기 중인 친구의 방을 보여 줍니다.</p>';
    }
    return '<div class="on-card"><h3>📍 주변 5km 열린 방</h3>' + body + '</div>';
  }

  function roomHTML() {
    var players = net.players;
    var seats = '';
    for (var i = 0; i < net.max; i++) {
      var p = players[i];
      seats += '<div class="seat ' + (p ? 'filled' : 'empty') + (p && p.host ? ' host' : '') + (p && i === net.myIndex ? ' me' : '') + '">' +
        (p
          ? '<span class="seat-name">' + esc(p.name) + '</span><span class="seat-sub">' + (p.host ? '방장' : '참가자') + '</span>'
          : '<span class="seat-name">빈 자리</span><span class="seat-sub">' + (i + 1) + '번</span>') +
      '</div>';
    }
    var isHost = net.mode === 'host';
    var link = inviteLink(net.code);
    var need = metaOf(net.game).min || 2;
    var ready = players.length >= need;
    return '<div class="on-panel">' +
      '<div class="on-card">' +
        '<div class="room-head">' +
          '<div class="room-code"><span>방 코드</span><b id="roomCode">' + net.code + '</b></div>' +
          '<button class="ghost-btn" id="onCopy">초대 링크 복사</button>' +
        '</div>' +
        '<div class="room-link" id="roomLink">' + esc(link) + '</div>' +
        '<div class="on-badge">' + (function () { var gm = metaOf(net.game); return gm.emoji + ' ' + gm.name; })() + ' · ' + players.length + '/' + net.max + '명</div>' +
      '</div>' +
      '<div class="on-card">' +
        '<h3>대기실</h3>' +
        '<div class="seat-grid">' + seats + '</div>' +
      '</div>' +
      (isHost
        ? '<button class="btn btn-gold" id="onStart"' + (ready ? '' : ' disabled') + '>게임 시작' + (ready ? '' : ' (' + need + '명부터)') + '</button>'
        : '<p class="on-note">방장이 게임을 시작하면 자동으로 입장합니다.</p>') +
      '<button class="btn" id="onLeaveRoom">방 나가기</button>' +
    '</div>';
  }

  function gameHTML() {
    var s = net.state;
    if (!s) return '<div class="on-panel"><p class="on-note">게임을 준비하는 중…</p></div>';
    var mod = modOf(s.game);
    if (mod) {
      return '<div class="on-game"><div class="gk-stage on-gk-stage" id="onGkStage">' +
        mod.view(s, net.priv, net.myIndex) + '</div></div>';
    }
    return '<div class="on-game">' +
      '<div class="on-table" id="onTable">' +
        (s.game === 'onecard' ? ocTableHTML(s) : bjTableHTML(s)) +
      '</div>' +
      '<div class="on-console">' + (s.game === 'onecard' ? ocConsoleHTML(s) : bjConsoleHTML(s)) + '</div>' +
    '</div>';
  }

  /* ── 원카드 테이블 ── */
  function ocTableHTML(s) {
    var opps = '';
    s.players.forEach(function (p, i) {
      if (i === net.myIndex) return;
      opps += '<div class="oopp' + (s.status === 'playing' && s.turn === i ? ' is-turn' : '') + (p.out ? ' is-out' : '') + '">' +
        '<span class="n">' + esc(p.name) + '</span>' +
        '<span class="c">' + p.count + '장</span>' +
        (p.out ? '<span class="t">파산</span>' : (p.count === 1 && p.declared ? '<span class="t shout">원카드</span>' : '')) +
      '</div>';
    });
    var suitInfo = s.activeSuit ? CG.SUITS[s.activeSuit] : null;
    var log = (s.log || []).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    var me = s.players[net.myIndex];

    return '<div class="oopps">' + opps + '</div>' +
      '<div class="on-center">' +
        '<div class="oc-pile">' +
          '<div class="deck" style="cursor:default"><span class="deck-face"></span><span class="deck-count">' + s.deckCount + '</span></div>' +
          '<div class="discard-slot">' +
            '<div class="discard">' + (s.top ? CG.cardEl(s.top, {}).outerHTML : '') + '</div>' +
            (s.top && (s.top.rank === '7' || s.top.suit === 'BJ' || s.top.suit === 'CJ')
              ? '<div class="suit-hint ' + (suitInfo && suitInfo.cls.indexOf('red') >= 0 ? 'red' : 'black') + '">' + (suitInfo ? suitInfo.sym : '') + '<small>선택</small></div>'
              : '') +
          '</div>' +
        '</div>' +
        '<div class="oc-badges">' +
          (s.pending > 0 ? '<div class="badge badge-attack">공격 <b>+' + s.pending + '</b></div>' : '') +
          '<div class="badge badge-dir">' + (s.dir === 1 ? '↻ 시계방향' : '↺ 반시계방향') + '</div>' +
        '</div>' +
        '<div class="on-log">' + log + '</div>' +
      '</div>' +
      '<div class="oc-me">' +
        '<div class="me-head"><span class="me-name">' + esc(me ? me.name : '나') + '</span><span class="me-count">' + (net.hand.length) + '장</span></div>' +
        '<div class="hand" id="onMyHand"></div>' +
      '</div>' +
      (s.status === 'over' ? ocResultHTML(s) : '');
  }

  function ocResultHTML(s) {
    var rows = (s.ranking || []).map(function (r, i) {
      return '<div' + (i === net.myIndex ? ' class="me"' : '') + '><span class="rk">' + (i + 1) + '</span><span>' + esc(r.name) + (r.out ? ' (파산)' : '') + '</span>' +
        '<span class="rv">' + r.count + '장</span></div>';
    }).join('');
    var win = s.winner === net.myIndex;
    return '<div class="on-result">' +
      '<h3>' + (win ? '승리!' : '게임 종료') + '</h3>' +
      '<div class="on-rank">' + rows + '</div>' +
      (net.mode === 'host'
        ? '<button class="btn btn-gold" id="onRestart">같은 멤버로 다시' + '</button>'
        : '<p class="on-note">방장이 다음 판을 시작할 수 있어요.</p>') +
      '<button class="btn" id="onBackRoom">대기실로</button>' +
    '</div>';
  }

  function ocConsoleHTML(s) {
    var mine = s.status === 'playing' && s.turn === net.myIndex;
    var cur = s.players[s.turn];
    var txt;
    if (s.status === 'over') txt = '게임이 끝났어요';
    else if (!mine) txt = '<b>' + esc(cur ? cur.name : '') + '</b>님 차례' + (s.pending > 0 ? ' · 공격 ' + s.pending + '장 처리 중' : '');
    else if (s.pending > 0) txt = '<b>공격 +' + s.pending + '</b> · 공격 카드로 막거나 ' + s.pending + '장을 받으세요';
    else txt = '<b>내 차례</b> · 낼 카드를 고르거나 1장 받으세요';

    var btns = '';
    if (s.status === 'playing' && mine) {
      if (s.pending > 0) btns += '<button class="btn btn-danger" id="onTake">' + s.pending + '장 받기</button>';
      else btns += '<button class="btn btn-ghost" id="onDrawOne">1장 받기</button>';
    }
    var canShout = s.status === 'playing' && mine && net.hand.length > 0 && net.hand.length <= 2;
    btns += '<button class="btn btn-shout" id="onShout"' + (canShout ? '' : ' disabled') + '>원카드!</button>';

    return '<div class="on-turnbar' + (mine ? ' mine' : '') + '">' + txt + '</div>' +
      '<div class="oc-actions">' + btns + '</div>';
  }

  /* ── 블랙잭 테이블 ── */
  function bjTableHTML(s) {
    var dealer = s.dealer.map(function (c, i) {
      return CG.cardEl(c, s.dealerHidden && i === 1 ? { back: true } : {}).outerHTML;
    }).join('');
    var strip = s.seats.map(function (seat, i) {
      var hand = seat.hands[0];
      var cards = hand ? hand.cards.map(function (c) { return CG.cardEl(c, {}).outerHTML; }).join('') : '';
      var val = hand ? hand.value : 0;
      var res = hand && hand.result
        ? '<span class="sr ' + (hand.result === 'blackjack' ? 'bj' : hand.result) + '">' +
          ({ win: '승', lose: '패', push: '무', blackjack: 'BJ' })[hand.result] + '</span>'
        : '';
      return '<div class="bj-sseat' + (seat.active ? ' is-turn' : '') + (i === net.myIndex ? ' isme' : '') + '">' +
        '<span class="sn">' + esc(seat.name) + '</span>' +
        '<span class="sc">' + CG.fmt(seat.chips) + '</span>' +
        '<div class="sd">' + cards + '</div>' +
        '<span class="sv">' + (hand ? val : '–') + (hand && hand.bet ? ' · ' + CG.fmt(hand.bet) : '') + '</span>' +
        res +
      '</div>';
    }).join('');

    var me = s.seats[net.myIndex];
    var myHand = me && me.hands[s.activeHand != null && s.activeHand >= 0 ? s.activeHand : 0];
    var myCards = myHand ? myHand.cards.map(function (c) { return CG.cardEl(c, {}).outerHTML; }).join('') : '';

    return '<div class="bj-side">' +
        '<div class="side-head"><span class="side-name">딜러</span>' +
        '<span class="score-tag' + (s.dealerValue > 21 ? ' bust' : '') + '">' + (s.dealer.length ? (s.dealerHidden ? s.dealerValue + ' + ?' : s.dealerValue + (s.dealerValue > 21 ? ' 버스트' : '')) : '–') + '</span></div>' +
        '<div class="bj-cards">' + dealer + '</div>' +
      '</div>' +
      '<div class="bj-strip">' + strip + '</div>' +
      '<div class="on-center"><div class="bj-message">' + esc(s.message || '') + '</div></div>' +
      '<div class="bj-player-side">' +
        '<div class="bj-hands"><div class="bj-hand is-active"><div class="bj-hand-cards">' + myCards + '</div>' +
        '<span class="score-tag">' + (myHand ? myHand.value : '–') + '</span></div></div>' +
        '<div class="side-head"><span class="side-name">' + esc(me ? me.name : '나') + '</span>' +
        (myHand ? '<span class="bet-tag">베팅 ' + CG.fmt(myHand.bet) + '</span>' : '') + '</div>' +
      '</div>' +
      (s.phase === 'over' ? bjResultHTML(s) : '');
  }

  function bjResultHTML(s) {
    var meName = s.seats[net.myIndex] ? s.seats[net.myIndex].name : '';
    var rows = (s.ranking || []).map(function (r, i) {
      return '<div' + (r.name === meName ? ' class="me"' : '') + '><span class="rk">' + (i + 1) + '</span><span>' + esc(r.name) + '</span>' +
        '<span class="rv">' + CG.fmt(r.chips) + '</span></div>';
    }).join('');
    return '<div class="on-result">' +
      '<h3>' + esc(s.message || '라운드 종료') + '</h3>' +
      '<div class="on-rank">' + rows + '</div>' +
      (net.mode === 'host' ? '<button class="btn btn-gold" id="onNextRound">다음 라운드</button>' : '<p class="on-note">방장이 다음 라운드를 시작합니다.</p>') +
      '<button class="btn" id="onBackRoom">대기실로</button>' +
    '</div>';
  }

  function bjConsoleHTML(s) {
    var me = s.seats[net.myIndex];
    var mine = s.phase === 'play' && s.turnSeat === net.myIndex;
    var txt;
    if (s.phase === 'bet') txt = '베팅을 선택하세요' + (me && me.bet >= 10 ? ' · 준비 완료' : '');
    else if (s.phase === 'play') txt = mine ? '<b>내 차례</b> · 히트 또는 스탠드' : '<b>' + esc(s.seats[s.turnSeat] ? s.seats[s.turnSeat].name : '') + '</b>님 차례를 기다리는 중';
    else if (s.phase === 'dealer') txt = '딜러가 카드를 받습니다…';
    else txt = esc(s.message || '라운드 종료');

    var body = '';
    if (s.phase === 'bet') {
      body += '<div class="bet-row" id="onBetRow">' +
        [10, 50, 100, 500].map(function (v) {
          return '<button class="chip" data-bet="' + v + '"><span>' + v + '</span></button>';
        }).join('') +
        '<button class="chip chip-clear" id="onBetClear">지우기</button></div>';
      body += '<div class="bet-summary"><div class="bet-amount' + (me && me.bet ? '' : ' zero') + '">' +
        '<span class="bet-label">내 베팅</span><b>' + CG.fmt(me ? me.bet : 0) + '</b></div>' +
        (net.mode === 'host' ? '<button class="btn btn-gold" id="onDeal">딜</button>' : '') + '</div>';
    } else if (mine) {
      var ah = me.hands[s.activeHand >= 0 ? s.activeHand : 0];
      var canDouble = !!(ah && ah.cards.length === 2 && me.chips >= ah.bet);
      body += '<div class="action-row">' +
        '<button class="btn" id="onHit">히트</button>' +
        '<button class="btn" id="onStand">스탠드</button>' +
        '<button class="btn" id="onDouble"' + (canDouble ? '' : ' disabled') + '>더블</button>' +
        '</div>';
    }
    return '<div class="on-turnbar' + (mine || s.phase === 'bet' ? ' mine' : '') + '">' + txt + '</div>' + body;
  }

  /* ══════════════ 렌더 후 이벤트 연결 ══════════════ */
  function wire() {
    var q = function (sel) { return root.querySelector(sel); };

    if (net.status === 'entry' || net.status === 'connecting') {
      var nameEl = q('#onName'), codeEl = q('#onCode');
      if (nameEl) nameEl.addEventListener('input', function () { net.myName = this.value; });
      if (codeEl) codeEl.addEventListener('input', function () { net.codeInput = this.value; });
      var gs = q('#onGameSeg');
      if (gs) gs.addEventListener('click', function (e) {
        var b = e.target.closest('[data-g]');
        if (!b) return;
        net.game = b.getAttribute('data-g');
        var meta = metaOf(net.game);
        if (meta.maxes.indexOf(net.max) < 0) net.max = meta.maxes[meta.maxes.length - 1];
        render();
      });
      var ms = q('#onMaxSeg');
      if (ms) ms.addEventListener('click', function (e) {
        var b = e.target.closest('[data-m]');
        if (!b) return;
        net.max = parseInt(b.getAttribute('data-m'), 10);
        render();
      });
      var pub = q('#onPublish');
      if (pub) pub.addEventListener('change', function () { net.publish = this.checked; });
      var near = q('#onNearbyBtn');
      if (near) near.addEventListener('click', findNearby);
      var items = root.querySelectorAll('[data-room]');
      for (var ri = 0; ri < items.length; ri++) {
        items[ri].addEventListener('click', function () {
          var code = this.getAttribute('data-room');
          net.codeInput = code;
          if (!net.myName || !net.myName.trim()) {
            CG.toast('닉네임을 먼저 입력해 주세요', 'warn');
            render();
            var el2 = root.querySelector('#onName');
            if (el2) el2.focus();
            return;
          }
          guestJoin();
        });
      }
      var create = q('#onCreate');
      if (create) create.addEventListener('click', hostCreate);
      var join = q('#onJoin');
      if (join) join.addEventListener('click', guestJoin);
      return;
    }

    if (net.status === 'room') {
      var copy = q('#onCopy');
      if (copy) copy.addEventListener('click', function () { copyLink(inviteLink(net.code)); });
      var start = q('#onStart');
      if (start) start.addEventListener('click', hostStart);
      var leave = q('#onLeaveRoom');
      if (leave) leave.addEventListener('click', leaveRoom);
      return;
    }

    /* 게임 화면 */
    var s = net.state;
    if (!s) return;

    var mod = modOf(s.game);
    if (mod) {
      var mount = root.querySelector('#onGkStage');
      if (mount) {
        mount.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act]');
          if (!b || b.disabled) return;
          var a = null;
          try { a = JSON.parse(b.getAttribute('data-act') || 'null'); } catch (err) { a = null; }
          if (a) actMod(a);
        });
        if (mod.afterRender) mod.afterRender(mount, { act: actMod, state: s, pi: net.myIndex, mode: 'online' });
      }
      return;
    }

    if (s.game === 'onecard') {
      var handEl = q('#onMyHand');
      if (handEl) {
        var mine = s.status === 'playing' && s.turn === net.myIndex;
        net.hand.forEach(function (c) {
          var playable = mine && (s.pending > 0 ? (ocAtk(c) > 0 && ocClientPlayable(c, s)) : ocClientPlayable(c, s));
          var node = CG.cardEl(c, { playable: playable, dead: mine && !playable });
          node.addEventListener('click', function () {
            if (!mine) return;
            if (s.pending > 0 && ocAtk(c) === 0) { CG.toast('공격 중에는 공격 카드로만 막을 수 있어요', 'warn'); return; }
            if (!ocClientPlayable(c, s)) { CG.toast('지금 낼 수 없는 카드예요', 'warn'); return; }
            if (c.rank === '7' || c.suit === 'BJ' || c.suit === 'CJ') {
              askSuit(c, function (suit) { send({ t: 'act', type: 'play', cardId: c.id, suit: suit }); });
            } else {
              send({ t: 'act', type: 'play', cardId: c.id });
            }
          });
          handEl.appendChild(node);
        });
        CG.fitHand(handEl);
      }
      var take = q('#onTake');
      if (take) take.addEventListener('click', function () { send({ t: 'act', type: 'take' }); });
      var drawOne = q('#onDrawOne');
      if (drawOne) drawOne.addEventListener('click', function () { send({ t: 'act', type: 'draw' }); });
      var shout = q('#onShout');
      if (shout) shout.addEventListener('click', function () { send({ t: 'act', type: 'declare' }); });
      var restart = q('#onRestart');
      if (restart) restart.addEventListener('click', function () { hostStart(); });
      var backRoom = q('#onBackRoom');
      if (backRoom) backRoom.addEventListener('click', backToRoom);
      return;
    }

    /* 블랙잭 */
    var betRow = q('#onBetRow');
    if (betRow) betRow.addEventListener('click', function (e) {
      var b = e.target.closest('[data-bet]');
      if (!b) return;
      var me = net.state.seats[net.myIndex];
      var next = (me ? me.bet : 0) + parseInt(b.getAttribute('data-bet'), 10);
      send({ t: 'act', type: 'bet', amount: next });
    });
    var clear = q('#onBetClear');
    if (clear) clear.addEventListener('click', function () { send({ t: 'act', type: 'bet', amount: 0 }); });
    var deal = q('#onDeal');
    if (deal) deal.addEventListener('click', function () { send({ t: 'act', type: 'deal' }); });
    var nextRound = q('#onNextRound');
    if (nextRound) nextRound.addEventListener('click', function () { send({ t: 'act', type: 'next' }); });
    if (backRoom) backRoom.addEventListener('click', backToRoom);
    var br = q('#onBackRoom');
    if (br) br.addEventListener('click', backToRoom);
    ['hit', 'stand', 'double', 'split'].forEach(function (a) {
      var el = q('#on' + a.charAt(0).toUpperCase() + a.slice(1));
      if (el) el.addEventListener('click', function () { send({ t: 'act', type: 'bj', a: a }); });
    });
  }

  function copyLink(link) {
    var done = function () { CG.toast('초대 링크를 복사했어요', 'good'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(done, function () { fallbackCopy(link, done); });
    } else fallbackCopy(link, done);
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { CG.toast('링크: ' + text); }
    document.body.removeChild(ta);
  }

  function askSuit(card, cb) {
    var names = { S: '스페이드', H: '하트', D: '다이아', C: '클럽' };
    var cls = { S: '', H: 'red', D: 'red', C: '' };
    var html = '<p style="margin-bottom:10px;color:#9bb3a7">무늬를 고르면 바로 상대에게 넘어갑니다.</p><div class="suit-grid">';
    ['S', 'H', 'D', 'C'].forEach(function (s) {
      html += '<button class="suit-btn ' + cls[s] + '" data-suit="' + s + '">' + CG.SUITS[s].sym + '<small>' + names[s] + '</small></button>';
    });
    html += '</div>';
    CG.openModal({
      title: '무늬 선택',
      body: html,
      dismissible: false,
      onOpen: function (r) {
        var btns = r.querySelectorAll('.suit-btn');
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

  /* ══════════════ 주변 방(5km) ══════════════ */
  function findNearby() {
    if (!window.FB) { net.nearbyState = 'error'; net.nearbyMsg = '서버 연결을 사용할 수 없어요.'; render(); return; }
    net.nearbyState = 'loading';
    render();
    var done = function (lat, lng) {
      window.FB.nearby(lat, lng).then(function (list) {
        net.nearby = list;
        net.nearbyState = 'done';
        render();
      }).catch(function () {
        net.nearbyState = 'error';
        net.nearbyMsg = '서버에서 방 목록을 불러오지 못했어요.';
        render();
      });
    };
    if (net.geo) { done(net.geo.lat, net.geo.lng); return; }
    if (!navigator.geolocation) { done(null, null); return; }
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        net.geo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        done(net.geo.lat, net.geo.lng);
      },
      function () { done(null, null); },
      { timeout: 8000, maximumAge: 600000, enableHighAccuracy: false }
    );
  }

  function publishRoomInfo() {
    if (!window.FB || net.mode !== 'host' || !net.code) return;
    window.FB.publishRoom({
      code: net.code,
      peerId: net.myId,
      hostName: net.myName,
      game: net.game,
      maxPlayers: net.max,
      playerCount: net.players.length,
      status: net.status === 'playing' ? 'playing' : 'room',
      lat: net.geo ? net.geo.lat : null,
      lng: net.geo ? net.geo.lng : null,
      updatedAt: Date.now()
    }).catch(function () {});
    if (roomBeat) clearInterval(roomBeat);
    roomBeat = setInterval(roomBeatFn, 15000);
  }

  function roomBeatFn() {
    if (!window.FB || net.mode !== 'host' || !net.code) return;
    window.FB.beatRoom(net.code, {
      updatedAt: Date.now(),
      playerCount: net.players.length,
      status: net.status === 'playing' ? 'playing' : 'room'
    }).catch(function () {});
  }

  function startPublish() {
    if (!net.publish) return;
    if (net.geo) { publishRoomInfo(); return; }
    if (!navigator.geolocation) { publishRoomInfo(); return; }
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        net.geo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        publishRoomInfo();
      },
      function () { publishRoomInfo(); },
      { timeout: 8000, maximumAge: 600000, enableHighAccuracy: false }
    );
  }

  function unpublishRoom() {
    if (roomBeat) { clearInterval(roomBeat); roomBeat = null; }
    if (window.FB && net.code) window.FB.removeRoom(net.code);
  }

  /* ══════════════ 방장: 방 생성 (Firebase 시그널링) ══════════════ */
  function signalPath(suffix) { return '/signals/' + net.code + (suffix || ''); }

  function hostCreate() {
    net.myName = (net.myName || '').trim().slice(0, 10);
    if (!net.myName) { CG.toast('닉네임을 먼저 입력해 주세요', 'warn'); return; }
    if (!window.FB) { failModal('서버에 연결할 수 없어요', 'Firebase 연결을 사용할 수 없습니다. 인터넷 연결을 확인해 주세요.'); return; }
    if (!window.RTCPeerConnection) { failModal('온라인을 사용할 수 없어요', '이 브라우저에서는 WebRTC를 사용할 수 없습니다.'); return; }

    net.mode = 'host';
    net.code = makeCode();
    net.myId = net.code;
    net.players = [{ id: 'host', name: net.myName, host: true, chips: 1000 }];
    net.myIndex = 0;
    net.status = 'room';
    net.state = null;
    net.hand = [];
    hostPeers = {};
    G = null;
    ev('host room ' + net.code);

    window.FB.del(signalPath()).catch(function () {});
    startPublish();
    if (signalPoll) clearInterval(signalPoll);
    signalPoll = setInterval(hostSignalPoll, 900);
    render();
  }

  function hostSignalPoll() {
    if (net.mode !== 'host' || !net.code) return;
    window.FB.get(signalPath()).then(function (all) {
      if (!all) return;
      Object.keys(all).forEach(function (gid) {
        var e = all[gid];
        if (!e || !e.offer) return;
        if (hostPeers[gid] && hostPeers[gid].answered) return;
        if (e.ts && Date.now() - e.ts > 180000) return;
        hostAcceptGuest(gid, e);
      });
    }).catch(function () {});
  }

  function hostAcceptGuest(gid, e) {
    var st = hostPeers[gid];
    if (st && st.answered) return;
    if (!st) {
      st = { pc: new RTCPeerConnection(ICE), cands: [], seen: 0, ch: null, answered: false, gid: gid };
      hostPeers[gid] = st;
      st.pc.onicecandidate = function (evt) {
        if (!evt.candidate) return;
        st.cands.push(evt.candidate.toJSON());
        if (st.candTimer) return;
        st.candTimer = setTimeout(function () {
          st.candTimer = null;
          window.FB.patch(signalPath('/' + gid), { hostCand: st.cands }).catch(function () {});
        }, 250);
      };
      st.pc.ondatachannel = function (evt) { bindHostChannel(gid, evt.channel); };
      st.pc.onconnectionstatechange = function () {
        if (st.pc.connectionState === 'failed' || st.pc.connectionState === 'closed') {
          dropGuest(gid);
        }
      };
    }
    st.pc.setRemoteDescription(new RTCSessionDescription(e.offer)).then(function () {
      return st.pc.createAnswer();
    }).then(function (ans) {
      return st.pc.setLocalDescription(ans);
    }).then(function () {
      st.answered = true;
      ev('host answer ' + gid);
      return window.FB.patch(signalPath('/' + gid), {
        answer: { type: 'answer', sdp: st.pc.localDescription.sdp },
        answeredAt: Date.now()
      });
    }).catch(function () { ev('host answer fail ' + gid); });
  }

  function bindHostChannel(gid, ch) {
    var st = hostPeers[gid] || (hostPeers[gid] = { cands: [], seen: 0 });
    st.ch = ch;
    ch.onopen = function () { ev('host channel open ' + gid); };
    ch.onmessage = function (m) {
      var msg = null;
      try { msg = JSON.parse(m.data); } catch (e) { return; }
      onGuestData(gid, msg);
    };
    ch.onclose = function () { dropGuest(gid); };
  }

  function dropGuest(gid) {
    var pi = idxOf(gid);
    delete hostPeers[gid];
    if (pi <= 0) { render(); return; }
    var nm = net.players[pi] ? net.players[pi].name : '친구';
    net.players.splice(pi, 1);
    window.FB.del(signalPath('/' + gid)).catch(function () {});
    if (net.status === 'room') { broadcastRoom(); render(); return; }
    endGameByLeave(nm);
  }

  function onGuestData(gid, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'join') {
      var name = String(msg.name || '').slice(0, 10) || '친구';
      if (idxOf(gid) >= 0) return;
      if (net.players.length >= net.max) { sendTo(gid, { t: 'kick', msg: '방이 가득 찼어요 (' + net.max + '명)' }); return; }
      if (net.status !== 'room') { sendTo(gid, { t: 'kick', msg: '이미 게임이 진행 중이에요. 끝난 뒤에 다시 들어와 주세요.' }); return; }
      net.players.push({ id: gid, name: name, host: false, chips: 1000 });
      sendTo(gid, { t: 'welcome', code: net.code });
      broadcastRoom();
      render();
      return;
    }
    var pi = idxOf(gid);
    if (pi > 0) handleAct(pi, msg);
  }

  /* ══════════════ 손님: 방 입장 (Firebase 시그널링) ══════════════ */
  function guestJoin() {
    net.myName = (net.myName || '').trim().slice(0, 10);
    if (!net.myName) { CG.toast('닉네임을 먼저 입력해 주세요', 'warn'); return; }
    var code = parseCode(net.codeInput);
    if (!code) { CG.toast('방 코드 4자리를 입력해 주세요 (예: CG-7K2P)', 'warn'); return; }
    if (!window.FB) { failModal('서버에 연결할 수 없어요', 'Firebase 연결을 사용할 수 없습니다.'); return; }
    if (!window.RTCPeerConnection) { failModal('온라인을 사용할 수 없어요', '이 브라우저에서는 WebRTC를 사용할 수 없습니다.'); return; }

    net.status = 'connecting';
    render();

    var gid = 'g' + Math.random().toString(36).slice(2, 10);
    net.myId = gid;
    var pc = new RTCPeerConnection(ICE);
    var ch = pc.createDataChannel('game', { ordered: true });
    var st = { pc: pc, ch: ch, gid: gid, code: code, cands: [], seen: 0, open: false, answered: false };
    guestLink = st;
    var finished = false;

    var guard = setTimeout(function () {
      if (st.open || finished) return;
      finished = true;
      cleanupGuest();
      net.status = 'entry';
      render();
      failModal('방에 들어가지 못했어요',
        '방장이 응답하지 않아요. 방 코드를 확인하고, 방장이 대기실에 있는지 확인해 주세요.');
    }, 45000);

    function cleanupGuest() {
      clearTimeout(guard);
      if (guestPoll) { clearInterval(guestPoll); guestPoll = null; }
      try { pc.close(); } catch (e) {}
      window.FB.del('/signals/' + code + '/' + gid).catch(function () {});
    }

    pc.onicecandidate = function (evt) {
      if (!evt.candidate) return;
      st.cands.push(evt.candidate.toJSON());
      if (st.candTimer) return;
      st.candTimer = setTimeout(function () {
        st.candTimer = null;
        window.FB.patch('/signals/' + code + '/' + gid, { guestCand: st.cands }).catch(function () {});
      }, 250);
    };

    ch.onopen = function () {
      if (finished) return;
      st.open = true;
      clearTimeout(guard);
      net.mode = 'guest';
      net.code = code;
      ev('guest channel open');
      try { ch.send(JSON.stringify({ t: 'join', name: net.myName })); } catch (e) {}
    };
    ch.onmessage = function (m) {
      var msg = null;
      try { msg = JSON.parse(m.data); } catch (e) { return; }
      onHostData(msg);
    };
    pc.onconnectionstatechange = function () {
      if (finished || st.open) return;
      if (pc.connectionState === 'failed') {
        finished = true;
        cleanupGuest();
        net.status = 'entry';
        render();
        failModal('연결이 막혔어요',
          'P2P 연결에 실패했어요. 회사·학교 네트워크나 VPN에서 차단된 경우가 많습니다. 다른 네트워크(휴대폰 핫스팟 등)로 시도해 주세요.');
      }
    };
    ch.onclose = function () {
      if (net.status === 'room' || net.status === 'playing') {
        net.status = 'entry';
        net.state = null;
        render();
        failModal('연결이 끊겼어요', '방장이 방을 닫았거나 연결이 끊겼습니다.');
      }
    };

    pc.createOffer().then(function (offer) {
      return pc.setLocalDescription(offer);
    }).then(function () {
      return window.FB.put('/signals/' + code + '/' + gid, {
        offer: { type: 'offer', sdp: pc.localDescription.sdp },
        name: net.myName,
        ts: Date.now()
      });
    }).then(function () {
      ev('guest offer sent ' + code);
      if (guestPoll) clearInterval(guestPoll);
      guestPoll = setInterval(function () {
        if (st.open || finished) return;
        window.FB.get('/signals/' + code + '/' + gid).then(function (e) {
          if (!e) return;
          if (e.answer && !st.answered) {
            st.answered = true;
            pc.setRemoteDescription(new RTCSessionDescription(e.answer)).catch(function () {});
          }
          if (e.hostCand && e.hostCand.length > st.seen) {
            for (var i = st.seen; i < e.hostCand.length; i++) {
              pc.addIceCandidate(e.hostCand[i]).catch(function () {});
            }
            st.seen = e.hostCand.length;
          }
        }).catch(function () {});
      }, 1000);
    }).catch(function () {
      finished = true;
      cleanupGuest();
      net.status = 'entry';
      render();
      failModal('방에 들어가지 못했어요', '연결을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.');
    });
  }

  function onHostData(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'welcome') { net.code = msg.code || net.code; return; }
    if (msg.t === 'kick') {
      net.status = 'entry';
      render();
      failModal('들어갈 수 없어요', msg.msg || '방장이 입장을 거절했습니다.');
      if (guestLink) {
        try { guestLink.pc.close(); } catch (e) {}
        window.FB.del('/signals/' + guestLink.code + '/' + guestLink.gid).catch(function () {});
        guestLink = null;
      }
      if (guestPoll) { clearInterval(guestPoll); guestPoll = null; }
      return;
    }
    if (msg.t === 'room') {
      net.room = msg.room;
      net.players = msg.room.players.slice();
      net.myIndex = idxOf(net.myId);
      if (net.myIndex < 0) net.myIndex = 0;
      net.game = msg.room.game;
      net.max = msg.room.max;
      net.code = msg.room.code;
      if (net.status !== 'playing') net.status = 'room';
      render();
      return;
    }
    if (msg.t === 'roomback') {
      net.status = 'room';
      net.state = null;
      render();
      if (msg.msg) CG.toast(msg.msg, 'warn');
      return;
    }
    if (msg.t === 'state') {
      net.status = 'playing';
      net.state = msg;
      applyAccountResult(msg);
      render();
      return;
    }
    if (msg.t === 'priv') {
      net.priv = msg.data;
      if (msg.over && msg.gid && appliedGid !== msg.gid) {
        appliedGid = msg.gid;
        if (window.Account && window.Account.isLoggedIn && window.Account.isLoggedIn()) {
          var key = net.state ? net.state.game : 'liar';
          var d = CG.store.read();
          if (!d[key]) d[key] = { wins: 0, losses: 0, games: 0 };
          d[key].games = (d[key].games || 0) + 1;
          if (msg.win) d[key].wins = (d[key].wins || 0) + 1;
          else d[key].losses = (d[key].losses || 0) + 1;
          CG.store.write();
          if (typeof CG.onStatsChange === 'function') CG.onStatsChange();
        }
      }
      if (net.state) render();
      return;
    }
    if (msg.t === 'gostart') {
      net.status = 'playing';
      net.state = null;
      net.priv = null;
      return;
    }
    if (msg.t === 'hand') {
      net.hand = msg.cards || [];
      if (net.state) render();
      return;
    }
  }

  /* ══════════════ 계정 반영(온라인 결과) ══════════════ */
  function applyAccountResult(s) {
    if (!s || !s.gid || appliedGid === s.gid) return;
    if (!window.Account || !window.Account.isLoggedIn || !window.Account.isLoggedIn()) return;
    var d = CG.store.read();
    if (s.game === 'onecard' && s.status === 'over') {
      appliedGid = s.gid;
      d.onecard.games = (d.onecard.games || 0) + 1;
      if (s.winner === net.myIndex) d.onecard.wins += 1; else d.onecard.losses += 1;
      CG.store.write();
      if (typeof CG.onStatsChange === 'function') CG.onStatsChange();
      CG.toast(s.winner === net.myIndex ? '온라인 승리! 계정 전적에 반영했어요' : '온라인 패배 · 계정 전적에 반영했어요', s.winner === net.myIndex ? 'good' : '');
    } else if (s.game === 'blackjack' && s.phase === 'over') {
      appliedGid = s.gid;
      var me = s.seats[net.myIndex];
      if (!me) return;
      var delta = 0, w = 0, l = 0, p = 0;
      me.hands.forEach(function (h) {
        var r = h.result;
        var pay = r === 'win' ? h.bet * 2 : (r === 'blackjack' ? Math.round(h.bet * 2.5) : (r === 'push' ? h.bet : 0));
        delta += pay - h.bet;
        if (r === 'win' || r === 'blackjack') w++;
        else if (r === 'push') p++;
        else if (r === 'lose') l++;
      });
      d.blackjack.chips = Math.max(0, d.blackjack.chips + delta);
      if (d.blackjack.chips > (d.blackjack.best || 0)) d.blackjack.best = d.blackjack.chips;
      d.blackjack.wins += w;
      d.blackjack.losses += l;
      d.blackjack.pushes += p;
      d.blackjack.rounds = (d.blackjack.rounds || 0) + 1;
      CG.store.write();
      if (typeof CG.onStatsChange === 'function') CG.onStatsChange();
    }
  }

  /* ══════════════ 공통 액션 라우팅(방장) ══════════════ */
  function handleAct(pi, msg) {
    if (GX) {
      if (msg && msg.t === 'act' && msg.a) GX.act(pi, msg.a);
      return;
    }
    if (!G) return;
    if (G.game === 'onecard') ocHandle(pi, msg);
    else bjHandle(pi, msg);
  }

  /* ══════════════ 신규 게임(라이어·부루마블·마피아) 방장 엔진 ══════════════ */
  function actMod(a) {
    send({ t: 'act', a: a });
  }

  function winFor(key, st, i) {
    var p = st.players && st.players[i];
    if (!p) return false;
    if (key === 'bluemarble') return st.winner === i;
    if (key === 'liar') return p.role === 'liar' ? st.winner === 'liar' : st.winner === 'citizen';
    if (key === 'mafia') return p.role === 'mafia' ? st.winner === 'mafia' : st.winner === 'citizen';
    return false;
  }

  function startMod(key) {
    var mod = modOf(key);
    if (!mod || !window.GK) { CG.toast('게임 모듈을 불러오지 못했어요', 'warn'); return; }
    var players = net.players.map(function (p) { return { name: p.name, isAI: false }; });
    var state = mod.newGame(players);
    var gid = ++gameSeq;
    net.status = 'playing';
    net.game = key;
    broadcast({ t: 'gostart', game: key });
    net.state = null;
    GX = new window.GK.Session(mod, state, {
      onUpdate: function (st) { publishMod(gid, key, mod, st); }
    });
    GX.step();
  }

  function publishMod(gid, key, mod, st) {
    var pub = mod.pub(st);
    pub.t = 'state';
    pub.gid = gid;
    pub.game = key;
    var over = st.phase === 'over';
    net.state = pub;
    net.priv = mod.priv ? mod.priv(st, 0) : null;
    net.players.forEach(function (p, i) {
      if (i === 0) return;
      sendTo(p.id, pub);
      sendTo(p.id, {
        t: 'priv', data: mod.priv ? mod.priv(st, i) : null,
        over: over, win: over ? winFor(key, st, i) : null, gid: gid
      });
    });
    render();
  }

  /* ══════════════ 원카드 엔진(방장) ══════════════ */
  function ocCardName(c) { return CG.cardName(c); }
  function ocAtk(c) {
    if (c.suit === 'BJ') return 5;
    if (c.suit === 'CJ') return 7;
    if (c.rank === '2') return 2;
    if (c.rank === 'A') return c.suit === 'S' ? 5 : 3;
    if (c.rank === 'K') return 1;
    return 0;
  }
  function ocNeedsSuit(c) { return c.rank === '7' || c.suit === 'BJ' || c.suit === 'CJ'; }
  function ocAlive() {
    var a = [];
    for (var i = 0; i < net.players.length; i++) if (!G.out[i]) a.push(i);
    return a;
  }
  function ocLog(t) {
    G.log.push(t);
    if (G.log.length > 40) G.log.shift();
  }
  function ocClientPlayable(c, s) {
    if (c.suit === 'BJ' || c.suit === 'CJ') return true;
    if (c.suit === s.activeSuit) return true;
    if (s.top && s.top.rank !== 'JK' && c.rank === s.top.rank) return true;
    return false;
  }
  function ocHostPlayable(c) {
    if (c.suit === 'BJ' || c.suit === 'CJ') return true;
    if (c.suit === G.activeSuit) return true;
    var top = G.discard[G.discard.length - 1];
    if (top && top.rank !== 'JK' && c.rank === top.rank) return true;
    return false;
  }

  function ocBegin() {
    clearTimers();
    var n = net.players.length;
    var packs = n >= 5 ? 2 : 1;
    var deck = [];
    for (var p = 0; p < packs; p++) deck = deck.concat(CG.makeDeck(true));
    CG.shuffle(deck);
    var hands = [];
    for (var i = 0; i < n; i++) hands.push([]);
    for (var r = 0; r < 7; r++) {
      for (var k = 0; k < n; k++) hands[k].push(deck.pop());
    }
    var top = null;
    for (var g = 0; g < deck.length; g++) {
      var c = deck.pop();
      if (['3', '4', '5', '6', '8', '9', '10'].indexOf(c.rank) >= 0) { top = c; break; }
      deck.unshift(c);
    }
    if (!top) top = deck.pop();

    G = {
      gid: ++gameSeq,
      game: 'onecard', packs: packs,
      deck: deck, discard: [top],
      hands: hands,
      out: hands.map(function () { return false; }),
      declared: hands.map(function () { return false; }),
      turn: 0, dir: 1, activeSuit: top.suit, pending: 0,
      status: 'playing', winner: null, log: []
    };
    ocLog('게임 시작 · ' + n + '명 · ' + (packs * 54) + '장 덱 · ' + ocCardName(top) + '부터');
    net.status = 'playing';
    broadcast({ t: 'gostart', game: 'onecard' });
    ocBroadcast();
  }

  function ocPublic() {
    return {
      t: 'state', gid: G.gid, game: 'onecard', status: G.status,
      turn: G.turn, dir: G.dir,
      top: G.discard[G.discard.length - 1],
      activeSuit: G.activeSuit, pending: G.pending,
      deckCount: G.deck.length,
      players: net.players.map(function (p, i) {
        return { name: p.name, count: G.hands[i].length, declared: G.declared[i], out: G.out[i] };
      }),
      winner: G.winner,
      ranking: ocRanking(),
      log: G.log.slice(-3)
    };
  }

  function ocRanking() {
    var rows = net.players.map(function (p, i) {
      return { name: p.name, count: G.hands[i].length, out: G.out[i] };
    });
    return rows;
  }

  function ocBroadcast() {
    var pub = ocPublic();
    net.state = pub;
    applyAccountResult(pub);
    net.hand = G.hands[0];
    net.players.forEach(function (p, i) {
      if (i === 0) return;
      sendTo(p.id, pub);
      sendTo(p.id, { t: 'hand', cards: G.hands[i] });
    });
    render();
  }

  function ocDraw(pi, n) {
    var got = 0;
    for (var i = 0; i < n; i++) {
      if (!G.deck.length && !ocReshuffle()) break;
      var c = G.deck.pop();
      if (!c) break;
      G.hands[pi].push(c);
      got++;
    }
    if (G.hands[pi].length > 1) G.declared[pi] = false;
    return got;
  }
  function ocReshuffle() {
    if (G.discard.length <= 1) return false;
    var top = G.discard.pop();
    var rest = G.discard.splice(0, G.discard.length);
    G.deck = CG.shuffle(G.deck.concat(rest));
    G.discard = [top];
    ocLog('덱을 다시 섞었습니다');
    return true;
  }
  function ocBust(pi) {
    if (G.hands[pi].length < 15 || G.out[pi]) return false;
    G.out[pi] = true;
    ocLog(net.players[pi].name + ' 파산 (15장)');
    var alive = ocAlive();
    if (alive.length <= 1) {
      ocEnd(alive.length === 1 ? alive[0] : null);
      return true;
    }
    return false;
  }
  function ocEnd(winner) {
    G.status = 'over';
    G.winner = winner;
    if (winner != null) ocLog(net.players[winner].name + ' 승리!');
    else ocLog('게임 종료');
  }
  function ocAdvance(from, steps) {
    var total = net.players.length, i = from;
    for (var s = 0; s < steps; s++) {
      for (var g = 0; g < total; g++) {
        i = (i + G.dir + total) % total;
        if (!G.out[i]) break;
      }
    }
    G.turn = i;
  }

  function ocHandle(pi, msg) {
    if (!G || G.status !== 'playing') return;
    if (msg.type === 'declare') {
      if (G.hands[pi].length >= 1 && G.hands[pi].length <= 2) {
        G.declared[pi] = true;
        ocLog(net.players[pi].name + ': 원카드!');
        ocBroadcast();
      }
      return;
    }
    if (G.turn !== pi) return;

    if (msg.type === 'draw') {
      if (G.pending > 0) return;
      ocDraw(pi, 1);
      ocLog(net.players[pi].name + ': 카드 1장 받음');
      if (ocBust(pi)) { ocBroadcast(); return; }
      ocAdvance(pi, 1);
      ocBroadcast();
      return;
    }
    if (msg.type === 'take') {
      if (G.pending <= 0) return;
      var n = G.pending;
      G.pending = 0;
      ocDraw(pi, n);
      ocLog(net.players[pi].name + ': ' + n + '장 받음');
      if (ocBust(pi)) { ocBroadcast(); return; }
      ocAdvance(pi, 1);
      ocBroadcast();
      return;
    }
    if (msg.type === 'play') {
      var hand = G.hands[pi], card = null;
      for (var i = 0; i < hand.length; i++) if (hand[i].id === msg.cardId) card = hand[i];
      if (!card) return;
      if (!ocHostPlayable(card)) return;
      if (G.pending > 0 && ocAtk(card) === 0) return;
      var needs = ocNeedsSuit(card);
      if (needs && ['S', 'H', 'D', 'C'].indexOf(msg.suit) < 0) return;
      hand.splice(hand.indexOf(card), 1);
      G.discard.push(card);
      var atk = ocAtk(card);
      if (atk > 0) G.pending += atk;
      G.activeSuit = needs ? msg.suit : card.suit;
      ocLog(net.players[pi].name + ' → ' + ocCardName(card) +
        (needs ? ' (' + CG.SUITS[msg.suit].name + ')' : '') + (atk ? ' · 공격 +' + atk : ''));

      if (hand.length === 0) { ocEnd(pi); ocBroadcast(); return; }

      if (hand.length === 1 && !G.declared[pi]) {
        ocLog(net.players[pi].name + ': 원카드 미선언 → 2장');
        ocDraw(pi, 2);
        if (ocBust(pi)) { ocBroadcast(); return; }
      }
      var step = 1;
      if (card.rank === 'J') step = 2;
      if (card.rank === 'Q') {
        G.dir *= -1;
        if (ocAlive().length === 2) step = 0;
      }
      if (step === 0) G.turn = pi;
      else ocAdvance(pi, step);
      ocBroadcast();
    }
  }

  /* ══════════════ 블랙잭 엔진(방장) ══════════════ */
  function bjCardValue(c) {
    if (c.rank === 'A') return 11;
    if (c.rank === 'J' || c.rank === 'Q' || c.rank === 'K') return 10;
    return parseInt(c.rank, 10);
  }
  function bjValue(cards) {
    var total = 0, aces = 0;
    for (var i = 0; i < cards.length; i++) {
      total += bjCardValue(cards[i]);
      if (cards[i].rank === 'A') aces++;
    }
    while (total > 21 && aces > 0) { total -= 10; aces--; }
    return { total: total, soft: aces > 0 };
  }
  function bjNatural(cards) { return cards.length === 2 && bjValue(cards).total === 21; }
  function bjShoe() {
    var cards = [];
    for (var d = 0; d < 6; d++) cards = cards.concat(CG.makeDeck(false));
    return CG.shuffle(cards);
  }
  function bjDraw() {
    if (!G.shoe || G.shoe.length < 15) G.shoe = bjShoe();
    return G.shoe.pop();
  }

  function bjBegin() {
    clearTimers();
    G = {
      gid: ++gameSeq,
      game: 'blackjack', phase: 'bet', shoe: bjShoe(),
      dealer: [], holeHidden: true,
      seats: net.players.map(function (p) {
        if (typeof p.chips !== 'number') p.chips = 1000;
        return { name: p.name, chips: p.chips, bet: 0, hands: [], completed: false };
      }),
      order: [], ptr: 0, round: 1, message: '베팅을 선택하세요'
    };
    net.status = 'playing';
    broadcast({ t: 'gostart', game: 'blackjack' });
    bjBroadcast();
  }

  function bjPublic() {
    var active = (G.phase === 'play' && G.order[G.ptr]) ? G.order[G.ptr] : null;
    return {
      t: 'state', gid: G.gid, game: 'blackjack', phase: G.phase, round: G.round,
      dealer: G.holeHidden ? G.dealer.slice(0, 1) : G.dealer,
      dealerHidden: G.holeHidden,
      dealerValue: G.dealer.length ? (G.holeHidden ? bjValue([G.dealer[0]]).total : bjValue(G.dealer).total) : 0,
      seats: G.seats.map(function (s2, si) {
        return {
          name: s2.name,
          chips: s2.chips,
          bet: s2.bet,
          hands: s2.hands.map(function (h) {
            return { cards: h.cards, value: bjValue(h.cards).total, bet: h.bet, done: h.done, result: h.result, bj: h.bj };
          }),
          active: !!(active && active.s === si)
        };
      }),
      turnSeat: active ? active.s : -1,
      activeHand: active ? active.h : -1,
      message: G.message,
      ranking: G.seats.map(function (s2) {
        return { name: s2.name, chips: s2.chips };
      }).sort(function (a, b) { return b.chips - a.chips; })
    };
  }

  function bjBroadcast() {
    var pub = bjPublic();
    net.state = pub;
    applyAccountResult(pub);
    net.players.forEach(function (p, i) { if (i > 0) sendTo(p.id, pub); });
    render();
  }

  function bjHandle(pi, msg) {
    if (!G) return;
    if (msg.type === 'bet') {
      if (G.phase !== 'bet') return;
      var seat = G.seats[pi];
      var amt = Math.max(0, Math.min(seat.chips, Math.round(msg.amount || 0)));
      seat.bet = amt;
      bjBroadcast();
      return;
    }
    if (msg.type === 'deal') {
      if (pi !== 0 || G.phase !== 'bet') return;
      bjDeal();
      return;
    }
    if (msg.type === 'next') {
      if (pi !== 0 || G.phase !== 'over') return;
      bjNext();
      return;
    }
    if (msg.type === 'bj') {
      bjAct(pi, msg.a);
    }
  }

  function bjDeal() {
    var i;
    for (i = 0; i < G.seats.length; i++) {
      if (G.seats[i].bet < 10) { CG.toast('모든 플레이어가 10칩 이상 베팅해야 시작할 수 있어요', 'warn'); return; }
    }
    G.seats.forEach(function (s2) {
      s2.chips -= s2.bet;
      s2.hands = [{ cards: [], bet: s2.bet, done: false, doubled: false, result: null, bj: false }];
      s2.completed = false;
    });
    G.dealer = [];
    for (var pass = 0; pass < 2; pass++) {
      G.seats.forEach(function (s2) { s2.hands[0].cards.push(bjDraw()); });
      G.dealer.push(bjDraw());
    }
    G.order = [];
    G.seats.forEach(function (s2, si) {
      s2.hands.forEach(function (h, hi) { G.order.push({ s: si, h: hi }); });
    });
    G.ptr = 0;
    G.holeHidden = true;
    G.order.forEach(function (o) {
      var h = G.seats[o.s].hands[o.h];
      h.bj = bjNatural(h.cards);
      if (h.bj) h.done = true;
    });
    if (bjNatural(G.dealer)) {
      G.holeHidden = false;
      G.phase = 'dealer';
      G.message = '딜러 블랙잭';
      bjBroadcast();
      later(bjSettle, 900);
      return;
    }
    G.phase = 'play';
    G.message = G.seats[0].name + '님 차례';
    bjAdvance();
  }

  function bjAdvance() {
    while (G.ptr < G.order.length) {
      var o = G.order[G.ptr];
      var h = G.seats[o.s].hands[o.h];
      if (h && !h.done) break;
      G.ptr++;
    }
    if (G.ptr >= G.order.length) { bjDealer(); return; }
    var cur = G.order[G.ptr];
    G.phase = 'play';
    G.message = G.seats[cur.s].name + '님 차례';
    bjBroadcast();
  }

  function bjDealer() {
    G.phase = 'dealer';
    G.holeHidden = false;
    G.message = '딜러 차례';
    bjBroadcast();
    var step = function () {
      if (!G || G.game !== 'blackjack') return;
      if (bjValue(G.dealer).total < 17) {
        G.dealer.push(bjDraw());
        bjBroadcast();
        later(step, 700);
      } else {
        bjSettle();
      }
    };
    later(step, 700);
  }

  function bjSettle() {
    var dv = bjValue(G.dealer).total;
    var dealerBJ = bjNatural(G.dealer);
    G.seats.forEach(function (s2) {
      var net2 = 0;
      s2.hands.forEach(function (h) {
        var pv = bjValue(h.cards).total;
        var r;
        if (pv > 21) r = 'lose';
        else if (h.bj && dealerBJ) r = 'push';
        else if (h.bj) r = 'blackjack';
        else if (dealerBJ) r = 'lose';
        else if (dv > 21) r = 'win';
        else if (pv > dv) r = 'win';
        else if (pv === dv) r = 'push';
        else r = 'lose';
        h.result = r;
        var pay = 0;
        if (r === 'win') pay = h.bet * 2;
        else if (r === 'blackjack') pay = Math.round(h.bet * 2.5);
        else if (r === 'push') pay = h.bet;
        s2.chips += pay;
        net2 += pay - h.bet;
      });
      s2.net = net2;
    });
    G.phase = 'over';
    G.message = '딜러 ' + dv + (dv > 21 ? ' 버스트' : '') + ' · 라운드 종료';
    // 칩을 플레이어 객체에 반영
    G.seats.forEach(function (s2, i) { if (net.players[i]) net.players[i].chips = s2.chips; });
    bjBroadcast();
  }

  function bjNext() {
    G.round += 1;
    G.phase = 'bet';
    G.dealer = [];
    G.holeHidden = true;
    G.order = [];
    G.ptr = 0;
    G.message = '베팅을 선택하세요';
    G.seats.forEach(function (s2) { s2.bet = 0; s2.hands = []; s2.net = 0; });
    bjBroadcast();
  }

  function bjAct(pi, a) {
    if (G.phase !== 'play') return;
    var o = G.order[G.ptr];
    if (!o || o.s !== pi) return;
    var seat = G.seats[pi], h = seat.hands[o.h];
    if (!h || h.done) return;

    if (a === 'hit') {
      h.cards.push(bjDraw());
      var v = bjValue(h.cards).total;
      if (v >= 21) h.done = true;
      if (h.done) { bjAdvance(); return; }
      bjBroadcast();
      return;
    }
    if (a === 'stand') { h.done = true; bjAdvance(); return; }
    if (a === 'double') {
      if (h.cards.length !== 2 || seat.chips < h.bet) return;
      seat.chips -= h.bet;
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(bjDraw());
      h.done = true;
      bjAdvance();
      return;
    }
    if (a === 'split') {
      if (h.cards.length !== 2) return;
      if (bjCardValue(h.cards[0]) !== bjCardValue(h.cards[1])) return;
      if (seat.hands.length >= 4 || seat.chips < h.bet) return;
      seat.chips -= h.bet;
      var a1 = h.cards[0], b1 = h.cards[1];
      h.cards = [a1, bjDraw()];
      h.bj = false;
      var second = { cards: [b1, bjDraw()], bet: h.bet, done: false, doubled: false, result: null, bj: false };
      seat.hands.push(second);
      G.order.splice(G.ptr + 1, 0, { s: pi, h: seat.hands.length - 1 });
      if (a1.rank === 'A') { h.done = true; second.done = true; bjAdvance(); return; }
      if (bjValue(h.cards).total >= 21) { h.done = true; bjAdvance(); return; }
      bjBroadcast();
      return;
    }
  }

  /* ══════════════ 방장: 시작 / 방 이동 ══════════════ */
  function hostStart() {
    if (net.mode !== 'host') return;
    var meta = metaOf(net.game);
    var need = meta.min || 2;
    if (net.players.length < need) { CG.toast(need + '명 이상이어야 시작할 수 있어요', 'warn'); return; }
    clearTimers();
    net.state = null;
    net.hand = [];
    net.priv = null;
    if (net.game === 'onecard') ocBegin();
    else if (net.game === 'blackjack') bjBegin();
    else startMod(net.game);
    roomBeatFn();
  }

  function backToRoom() {
    if (net.mode === 'host') {
      clearTimers();
      if (GX) { GX.stop(); GX = null; }
      G = null;
      net.state = null;
      net.hand = [];
      net.priv = null;
      net.status = 'room';
      broadcast({ t: 'roomback', msg: '방장이 대기실로 돌아왔어요' });
      broadcastRoom();
      render();
    } else {
      CG.toast('방장이 대기실로 돌아오면 함께 이동합니다', 'warn');
    }
  }

  function leaveRoom() {
    clearTimers();
    unpublishRoom();
    if (keepAlive) { clearInterval(keepAlive); keepAlive = null; }
    ev('leave');
    if (GX) { GX.stop(); GX = null; }
    G = null;
    net.state = null;
    net.hand = [];
    net.priv = null;
    if (net.mode === 'host') {
      try { broadcast({ t: 'roomback', msg: '방장이 방을 닫았어요' }); } catch (e) {}
      window.FB.del('/signals/' + net.code).catch(function () {});
      Object.keys(hostPeers).forEach(function (g) {
        try { if (hostPeers[g].pc) hostPeers[g].pc.close(); } catch (e) {}
      });
      hostPeers = {};
      if (signalPoll) { clearInterval(signalPoll); signalPoll = null; }
    } else if (guestLink) {
      try { if (guestLink.pc) guestLink.pc.close(); } catch (e) {}
      window.FB.del('/signals/' + guestLink.code + '/' + guestLink.gid).catch(function () {});
      guestLink = null;
      if (guestPoll) { clearInterval(guestPoll); guestPoll = null; }
    }
    net.conns = {};
    net.hostConn = null;
    net.mode = 'idle';
    net.players = [];
    net.room = null;
    net.myIndex = 0;
    net.status = 'entry';
    render();
  }

  /* ══════════════ 초기화 ══════════════ */
  function init() {
    var m = /[?&]room=([^&]+)/.exec(location.search);
    if (m) {
      var code = parseCode(decodeURIComponent(m[1]));
      if (code) net.codeInput = code;
    }
    try {
      if (!net.myName) {
        var saved = window.localStorage.getItem('cardlounge.nick');
        if (saved) net.myName = saved;
      }
    } catch (e) {}
    render();
  }

  root.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'onName') {
      net.myName = e.target.value;
      try { window.localStorage.setItem('cardlounge.nick', net.myName); } catch (err) {}
    }
  });

  window.addEventListener('pagehide', function () {
    if (net.mode === 'host' && net.code) {
      unpublishRoom();
      window.FB.del('/signals/' + net.code).catch(function () {});
    } else if (guestLink) {
      window.FB.del('/signals/' + guestLink.code + '/' + guestLink.gid).catch(function () {});
    }
  });

  window.Online = {
    onShow: function () { render(); },
    joinFromLink: function () {
      var m = /[?&]room=([^&]+)/.exec(location.search);
      return m ? parseCode(decodeURIComponent(m[1])) : '';
    },
    status: function () { return { mode: net.mode, code: net.code, players: net.players.length, state: net.status }; },
    _dbg: function () {
      return {
        mode: net.mode, status: net.status, code: net.code,
        players: net.players.length,
        hostPeers: Object.keys(hostPeers),
        guestOpen: guestLink ? !!guestLink.open : null,
        guestAnswered: guestLink ? !!guestLink.answered : null,
        events: events.slice(-25)
      };
    },
    applyIdentity: function (acc) {
      if (acc && acc.nick && (net.status === 'entry' || net.status === 'connecting')) {
        net.myName = acc.nick;
        if (net.status === 'entry') render();
      }
    }
  };

  init();
})();
