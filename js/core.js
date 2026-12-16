/* 카드 라운지 — 공통 유틸 (저장소 · 토스트 · 모달 · 카드 렌더링) */
(function () {
  'use strict';

  var KEY = 'cardlounge.v1';

  var DEFAULTS = {
    onecard: { wins: 0, losses: 0, games: 0 },
    blackjack: { chips: 1000, wins: 0, losses: 0, pushes: 0, bj: 0, rounds: 0, best: 1000 }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  var store = {
    data: null,
    read: function () {
      if (this.data) return this.data;
      var raw = null;
      try { raw = window.localStorage.getItem(KEY); } catch (e) { raw = null; }
      var parsed = {};
      if (raw) { try { parsed = JSON.parse(raw) || {}; } catch (e) { parsed = {}; } }
      var data = clone(DEFAULTS);
      if (parsed && typeof parsed === 'object') {
        if (parsed.onecard) for (var k in data.onecard) if (typeof parsed.onecard[k] === 'number') data.onecard[k] = parsed.onecard[k];
        if (parsed.blackjack) for (var j in data.blackjack) if (typeof parsed.blackjack[j] === 'number') data.blackjack[j] = parsed.blackjack[j];
      }
      this.data = data;
      return this.data;
    },
    write: function () {
      try { window.localStorage.setItem(KEY, JSON.stringify(this.read())); } catch (e) { /* 저장 불가 환경 무시 */ }
    },
    resetOnecard: function () {
      var d = this.read();
      d.onecard = clone(DEFAULTS.onecard);
      this.write();
    },
    resetBlackjack: function (keepChips) {
      var d = this.read();
      var chips = keepChips ? d.blackjack.chips : DEFAULTS.blackjack.chips;
      d.blackjack = clone(DEFAULTS.blackjack);
      d.blackjack.chips = chips;
      this.write();
    }
  };

  /* ── 숫자 포맷 ── */
  function fmt(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* ── 이스케이프 ── */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* ── 토스트 ── */
  var toastRoot = document.getElementById('toastRoot');
  var toastTimer = {};

  function toast(msg, kind) {
    if (!toastRoot) return;
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    toastRoot.appendChild(el);
    while (toastRoot.children.length > 3) toastRoot.removeChild(toastRoot.firstElementChild);
    var t = setTimeout(function () {
      el.classList.add('leaving');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, kind === 'warn' ? 2600 : 2100);
    toastTimer[msg] = t;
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

  /* ── 카드 데이터 ── */
  var SUITS = {
    S: { sym: '♠', cls: 'black', name: '스페이드' },
    H: { sym: '♥', cls: 'red', name: '하트' },
    D: { sym: '♦', cls: 'red', name: '다이아' },
    C: { sym: '♣', cls: 'black', name: '클럽' },
    BJ: { sym: '🃏', cls: 'joker joker-black', name: '흑백 조커' },
    CJ: { sym: '🃏', cls: 'joker joker-color', name: '컬러 조커' }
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
    el.dataset.id = card.id;
    if (card.suit === 'BJ' || card.suit === 'CJ') {
      el.innerHTML =
        '<span class="jtag">JOKER</span>' +
        '<span class="center"><span class="jk">🃏</span><span class="jval">' +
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
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    SUITS: SUITS,
    RANKS: RANKS,
    makeDeck: makeDeck,
    shuffle: shuffle,
    cardName: cardName,
    cardEl: cardEl,
    fitHand: fitHand
  };
})();
