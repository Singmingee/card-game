/* 카드 라운지 — 공통 유틸 (저장소 · 캐릭터 · 토스트 · 모달 · 카드 렌더링) */
(function () {
  'use strict';

  var KEY = 'cardlounge.v1';

  var DEFAULTS = {
    onecard: { wins: 0, losses: 0, games: 0, records: {} },
    blackjack: { chips: 1000, wins: 0, losses: 0, pushes: 0, bj: 0, rounds: 0, best: 1000, table: {} },
    liar: { wins: 0, losses: 0, games: 0, liarWins: 0, liarLoss: 0 },
    bluemarble: { wins: 0, losses: 0, games: 0 },
    mafia: { wins: 0, losses: 0, games: 0 }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  var store = {
    data: null,
    key: KEY,
    read: function () {
      if (this.data) return this.data;
      var raw = null;
      try { raw = window.localStorage.getItem(this.key || KEY); } catch (e) { raw = null; }
      var parsed = {};
      if (raw) { try { parsed = JSON.parse(raw) || {}; } catch (e) { parsed = {}; } }
      var data = clone(DEFAULTS);
      if (parsed && typeof parsed === 'object') {
        ['onecard', 'blackjack', 'liar', 'bluemarble', 'mafia'].forEach(function (key) {
          var src = parsed[key];
          if (!src || typeof src !== 'object') return;
          for (var k in data[key]) {
            if (typeof data[key][k] === 'number' && typeof src[k] === 'number') data[key][k] = src[k];
          }
          if (key === 'onecard' && src.records && typeof src.records === 'object') data.onecard.records = src.records;
          if (key === 'blackjack' && src.table && typeof src.table === 'object') data.blackjack.table = src.table;
        });
      }
      this.data = data;
      return this.data;
    },
    write: function () {
      try { window.localStorage.setItem(this.key || KEY, JSON.stringify(this.read())); } catch (e) { /* 저장 불가 환경 무시 */ }
    },
    setProfile: function (key) {
      this.key = key || KEY;
      this.data = null;
      return this.read();
    },
    profileKey: function () { return this.key || KEY; },
    resetOnecard: function () {
      var d = this.read();
      d.onecard = { wins: 0, losses: 0, games: 0, records: {} };
      this.write();
    },
    resetBlackjack: function () {
      var d = this.read();
      d.blackjack = { chips: 1000, wins: 0, losses: 0, pushes: 0, bj: 0, rounds: 0, best: 1000, table: {} };
      this.write();
    },
    resetGame: function (key) {
      var d = this.read();
      if (!d[key]) return;
      if (key === 'onecard') d.onecard = { wins: 0, losses: 0, games: 0, records: {} };
      else if (key === 'blackjack') d.blackjack = { chips: 1000, wins: 0, losses: 0, pushes: 0, bj: 0, rounds: 0, best: 1000, table: {} };
      else if (key === 'liar') d.liar = { wins: 0, losses: 0, games: 0, liarWins: 0, liarLoss: 0 };
      else d[key] = { wins: 0, losses: 0, games: 0 };
      this.write();
    }
  };

  /* ── 숫자 포맷 / 이스케이프 ── */
  function fmt(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function rand(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /* ── 토스트 ── */
  var toastRoot = document.getElementById('toastRoot');

  function toast(msg, kind) {
    if (!toastRoot) return;
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    toastRoot.appendChild(el);
    while (toastRoot.children.length > 3) toastRoot.removeChild(toastRoot.firstElementChild);
    setTimeout(function () {
      el.classList.add('leaving');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, kind === 'warn' ? 2600 : 2100);
  }

  /* ── 모달 ── */
  var modalRoot = document.getElementById('modalRoot');
  var modalTitle = document.getElementById('modalTitle');
  var modalBody = document.getElementById('modalBody');
  var modalClose = document.getElementById('modalClose');
  var modalBackdrop = document.getElementById('modalBackdrop');
  var modalStack = [];

  function openModal(opts) {
    if (!modalRoot) return;
    modalTitle.textContent = opts.title || '';
    modalBody.innerHTML = opts.body || '';
    modalRoot.hidden = false;
    document.body.style.overflow = 'hidden';
    modalStack.push(opts);
    modalBody.scrollTop = 0;
    if (typeof opts.onOpen === 'function') opts.onOpen(modalBody);
    requestAnimationFrame(function () {
      var focusable = modalBody.querySelector('button');
      if (focusable) focusable.focus({ preventScroll: true });
    });
  }

  function closeModal() {
    if (!modalRoot || modalRoot.hidden) return;
    var top = modalStack.pop();
    modalRoot.hidden = true;
    document.body.style.overflow = '';
    if (top && typeof top.onClose === 'function') top.onClose();
  }

  if (modalClose) modalClose.addEventListener('click', closeModal);
  if (modalBackdrop) modalBackdrop.addEventListener('click', function () {
    var top = modalStack[modalStack.length - 1];
    if (!top || top.dismissible !== false) closeModal();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalRoot && !modalRoot.hidden) {
      var top = modalStack[modalStack.length - 1];
      if (!top || top.dismissible !== false) closeModal();
    }
  });

  /* ══════════════════ 가상 플레이어 캐릭터 ══════════════════ */
  var CHARACTERS = [
    {
      id: 'minsu', name: '민수', initial: '민', tag: '공격형', style: 'aggressive', hue: 6,
      blurb: '큰 공격을 아끼지 않는 승부사',
      lines: {
        play: ['간다!', '이걸로 가자', '한 장 갈게'],
        attack: ['{n}장 받아가!', '공격이다!', '이건 좀 아플걸?'],
        defend: ['막아보지!', '안 받아!'],
        hit: ['크윽…', '받지 뭐', '좋아, 받아주지'],
        onecard: ['원카드!', '한 장 남았다!'],
        win: ['이겼다!', '오늘은 내가 이긴다'],
        lose: ['다음엔 안 봐준다', '한 판 더!'],
        skip: ['점프!', '건너뛰고'],
        reverse: ['방향 바꾼다!'],
        double: ['두 배로 간다!', '크게 간다'],
        stand: ['여기서 멈춘다', '버틴다'],
        bust: ['아, 넘었네', '크윽 버스트'],
        blackjack: ['블랙잭!', '21이다!']
      }
    },
    {
      id: 'jieun', name: '지은', initial: '지', tag: '신중형', style: 'cautious', hue: 156,
      blurb: '카드를 아끼며 차분하게',
      lines: {
        play: ['음… 이걸로', '차분히 갈게요', '이 카드요'],
        attack: ['죄송해요, {n}장이요', '{n}장 드릴게요'],
        defend: ['이걸로 막을게요', '아직 여유 있어요'],
        hit: ['아이코…', '많이 아프네요'],
        onecard: ['원카드요', '한 장 남았어요'],
        win: ['감사합니다', '차분하게 이겼네요'],
        lose: ['다음엔 더 차분히', '아쉬워요'],
        skip: ['한 분 쉬세요'],
        reverse: ['방향 바꿀게요'],
        double: ['여기서만 두 배요', '조심스럽게 두 배'],
        stand: ['여기서 멈출게요', '충분한 것 같아요'],
        bust: ['어머, 넘었네요', '아… 아쉬워요'],
        blackjack: ['블랙잭이에요!', '21이요']
      }
    },
    {
      id: 'doyun', name: '도윤', initial: '도', tag: '눈치형', style: 'sharp', hue: 205,
      blurb: '상대 손패를 읽는 타입',
      lines: {
        play: ['읽혔네요', '이쪽이겠죠', '한 수'],
        attack: ['{n}장 드릴게요', '계산된 공격이에요'],
        defend: ['예상했어요', '막을 수 있어요'],
        hit: ['계산 밖이네…', '받겠습니다'],
        onecard: ['원카드!', '한 장 남았습니다'],
        win: ['읽었습니다', '예상대로네요'],
        lose: ['한 수 배웠어요', '이번엔 넘어가죠'],
        skip: ['먼저 가세요'],
        reverse: ['방향을 바꿉니다'],
        double: ['두 배로 확인하지요', '계산 끝났습니다'],
        stand: ['여기까지입니다', '충분합니다'],
        bust: ['계산이 틀렸네요', '이건 실수'],
        blackjack: ['블랙잭입니다', '정확히 21']
      }
    }
  ];

  function characterById(id) {
    for (var i = 0; i < CHARACTERS.length; i++) if (CHARACTERS[i].id === id) return CHARACTERS[i];
    return CHARACTERS[0];
  }

  function avatarHTML(char) {
    var hue = char && typeof char.hue === 'number' ? char.hue : 200;
    var initial = char ? char.initial : '?';
    return '<span class="avatar" style="--h:' + hue + '">' + initial + '</span>';
  }

  function line(char, kind, n) {
    if (!char || !char.lines) return '';
    var arr = char.lines[kind];
    if (!arr || !arr.length) return '';
    return rand(arr).replace('{n}', n == null ? '' : n);
  }

  /* ── 카드 데이터 ── */
  var SUITS = {
    S: { sym: '♠', cls: 'black', name: '스페이드' },
    H: { sym: '♥', cls: 'red', name: '하트' },
    D: { sym: '♦', cls: 'red', name: '다이아' },
    C: { sym: '♣', cls: 'black', name: '클럽' },
    BJ: { sym: '★', cls: 'joker joker-black', name: '흑백 조커' },
    CJ: { sym: '★', cls: 'joker joker-color', name: '컬러 조커' }
  };
  var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  var uid = 0;
  function makeDeck(withJokers) {
    var deck = [];
    ['S', 'H', 'D', 'C'].forEach(function (s) {
      RANKS.forEach(function (r) {
        deck.push({ id: 'c' + (uid++), suit: s, rank: r });
      });
    });
    if (withJokers) {
      deck.push({ id: 'c' + (uid++), suit: 'BJ', rank: 'JK' });
      deck.push({ id: 'c' + (uid++), suit: 'CJ', rank: 'JK' });
    }
    return deck;
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function cardName(card) {
    if (card.suit === 'BJ') return '흑백 조커';
    if (card.suit === 'CJ') return '컬러 조커';
    return SUITS[card.suit].name + ' ' + card.rank;
  }

  /* ── 카드 엘리먼트 ── */
  function cardEl(card, opts) {
    opts = opts || {};
    var el = document.createElement('div');
    if (opts.back) {
      el.className = 'card back';
      if (opts.cls) el.classList.add(opts.cls);
      return el;
    }
    var s = SUITS[card.suit];
    el.className = 'card ' + s.cls;
    if (opts.cls) el.classList.add(opts.cls);
    if (opts.playable) el.classList.add('is-playable');
    if (opts.dead) el.classList.add('is-dead');
    if (opts.hint) el.classList.add('is-hint');
    el.dataset.id = card.id;
    if (card.suit === 'BJ' || card.suit === 'CJ') {
      el.innerHTML =
        '<span class="jtag">JOKER</span>' +
        '<span class="center"><span class="jk">★</span><span class="jval">' +
        (card.suit === 'BJ' ? '+5' : '+7') + '</span></span>';
    } else {
      el.innerHTML =
        '<span class="corner tl"><b>' + card.rank + '</b><i>' + s.sym + '</i></span>' +
        '<span class="center"><span class="pip">' + s.sym + '</span></span>' +
        '<span class="corner br"><b>' + card.rank + '</b><i>' + s.sym + '</i></span>';
    }
    return el;
  }

  /* ── 손패 겹침 계산 ── */
  function fitHand(el) {
    if (!el) return;
    var cards = el.querySelectorAll('.card');
    var n = cards.length;
    if (!n) { el.style.removeProperty('--overlap'); return; }
    var cw = cards[0].offsetWidth || 56;
    var avail = (el.clientWidth || 360) - 8;
    var overlap = 0;
    if (n > 1) {
      var step = (avail - cw) / (n - 1);
      if (step < cw) overlap = Math.min(cw - 16, cw - step);
    }
    el.style.setProperty('--overlap', Math.max(0, Math.round(overlap)) + 'px');
  }

  window.CG = {
    store: store,
    fmt: fmt,
    esc: esc,
    rand: rand,
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    CHARACTERS: CHARACTERS,
    characterById: characterById,
    avatarHTML: avatarHTML,
    line: line,
    SUITS: SUITS,
    RANKS: RANKS,
    makeDeck: makeDeck,
    shuffle: shuffle,
    cardName: cardName,
    cardEl: cardEl,
    fitHand: fitHand
  };
})();
