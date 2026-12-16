/* 블랙잭 — 칩 베팅 · 히트/스탠드/더블/스플릿 · 딜러 17 스탠드 */
(function () {
  'use strict';
  var CG = window.CG;

  var el = {
    view: document.getElementById('view-blackjack'),
    chips: document.getElementById('bjChips'),
    stats: document.getElementById('bjStats'),
    reset: document.getElementById('bjReset'),
    dealerCards: document.getElementById('bjDealerCards'),
    dealerScore: document.getElementById('bjDealerScore'),
    message: document.getElementById('bjMessage'),
    hands: document.getElementById('bjHands'),
    betTag: document.getElementById('bjBetTag'),
    betRow: document.getElementById('betRow'),
    allIn: document.getElementById('bjAllIn'),
    clearBet: document.getElementById('bjClearBet'),
    bet: document.getElementById('bjBet'),
    betAmount: document.querySelector('.bet-amount'),
    deal: document.getElementById('bjDeal'),
    actions: document.getElementById('bjActions'),
    hit: document.getElementById('bjHit'),
    stand: document.getElementById('bjStand'),
    dbl: document.getElementById('bjDouble'),
    split: document.getElementById('bjSplit'),
    recharge: document.getElementById('bjRecharge'),
    rechargeBtn: document.getElementById('bjRechargeBtn')
  };
  if (!el.view) return;

  var MIN_BET = 10;
  var RECHARGE = 1000;

  var state = {
    chips: 1000,
    bet: 0,
    shoe: [],
    dealer: [],
    hands: [],
    active: 0,
    phase: 'betting',   // betting | player | dealer | settled
    holeHidden: true,
    message: ''
  };

  /* ══════════════ 카드 ══════════════ */
  function cardValue(c) {
    if (c.rank === 'A') return 11;
    if (c.rank === 'J' || c.rank === 'Q' || c.rank === 'K') return 10;
    return parseInt(c.rank, 10);
  }

  function handValue(cards) {
    var total = 0, aces = 0;
    for (var i = 0; i < cards.length; i++) {
      var v = cardValue(cards[i]);
      total += v;
      if (cards[i].rank === 'A') aces++;
    }
    while (total > 21 && aces > 0) { total -= 10; aces--; }
    return { total: total, soft: aces > 0 };
  }

  function isBlackjack(cards) {
    return cards.length === 2 && handValue(cards).total === 21;
  }

  function newShoe() {
    var cards = [];
    for (var d = 0; d < 6; d++) cards = cards.concat(CG.makeDeck(false));
    state.shoe = CG.shuffle(cards);
  }

  function draw() {
    if (state.shoe.length < 15) { newShoe(); }
    return state.shoe.pop();
  }

  /* ══════════════ 저장 ══════════════ */
  function persist() {
    var bj = CG.store.read().blackjack;
    bj.chips = state.chips;
    if (state.chips > bj.best) bj.best = state.chips;
    CG.store.write();
    if (typeof window.CG.onStatsChange === 'function') window.CG.onStatsChange();
  }

  function loadState() {
    var bj = CG.store.read().blackjack;
    state.chips = bj.chips > 0 ? bj.chips : 0;
    state.bet = 0;
    state.dealer = [];
    state.hands = [];
    state.active = 0;
    state.phase = 'betting';
    state.holeHidden = true;
    state.message = '';
    newShoe();
  }

  /* ══════════════ 베팅 ══════════════ */
  function setBet(next) {
    if (state.phase !== 'betting') return;
    var max = state.chips;
    next = Math.max(0, Math.min(max, Math.round(next)));
    state.bet = next;
    render();
  }

  function addBet(amount) {
    if (state.phase !== 'betting') return;
    if (state.chips <= 0) { CG.toast('보유 칩이 없어요. 충전해 주세요.', 'warn'); return; }
    setBet(state.bet + amount);
  }

  /* ══════════════ 딜 ══════════════ */
  function deal() {
    if (state.phase !== 'betting') return;
    if (state.bet < MIN_BET) { CG.toast('최소 ' + MIN_BET + '칩부터 베팅할 수 있어요', 'warn'); return; }
    if (state.bet > state.chips) state.bet = state.chips;

    state.chips -= state.bet;
    state.dealer = [draw(), draw()];
    state.hands = [{
      cards: [draw(), draw()],
      bet: state.bet,
      done: false,
      doubled: false,
      split: false,
      bj: false,
      result: null
    }];
    state.hands[0].bj = isBlackjack(state.hands[0].cards);
    state.active = 0;
    state.phase = 'player';
    state.holeHidden = true;
    state.message = '';

    var dealerBJ = isBlackjack(state.dealer);
    if (state.hands[0].bj || dealerBJ) {
      state.holeHidden = false;
      state.phase = 'dealer';
      persist();
      render();
      setTimeout(settle, 520);
      return;
    }
    persist();
    render();
  }

  /* ══════════════ 플레이어 액션 ══════════════ */
  function currentHand() {
    return state.hands[state.active] || null;
  }

  function hit() {
    if (state.phase !== 'player') return;
    var h = currentHand();
    if (!h || h.done) return;
    h.cards.push(draw());
    var v = handValue(h.cards);
    if (v.total >= 21) { h.done = true; nextHand(); return; }
    render();
  }

  function stand() {
    if (state.phase !== 'player') return;
    var h = currentHand();
    if (!h || h.done) return;
    h.done = true;
    nextHand();
  }

  function doubleDown() {
    if (state.phase !== 'player') return;
    var h = currentHand();
    if (!h || h.done || h.cards.length !== 2) return;
    if (state.chips < h.bet) { CG.toast('더블에 필요한 칩이 부족해요', 'warn'); return; }
    state.chips -= h.bet;
    h.bet *= 2;
    h.doubled = true;
    h.cards.push(draw());
    h.done = true;
    persist();
    nextHand();
  }

  function canSplit() {
    if (state.phase !== 'player') return false;
    var h = currentHand();
    if (!h || h.cards.length !== 2) return false;
    if (state.hands.length >= 2) return false;
    if (cardValue(h.cards[0]) !== cardValue(h.cards[1])) return false;
    return state.chips >= h.bet;
  }

  function splitHand() {
    if (!canSplit()) return;
    var h = currentHand();
    state.chips -= h.bet;
    var a = h.cards[0], b = h.cards[1];
    h.cards = [a, draw()];
    h.split = true;
    h.bj = false;
    var second = {
      cards: [b, draw()],
      bet: h.bet,
      done: false,
      doubled: false,
      split: true,
      bj: false,
      result: null
    };
    state.hands.push(second);

    // 스플릿 에이스는 한 장씩 받고 바로 종료
    if (a.rank === 'A') {
      h.done = true;
      second.done = true;
      persist();
      nextHand();
      return;
    }
    if (handValue(h.cards).total >= 21) { h.done = true; nextHand(); return; }
    persist();
    render();
  }

  function nextHand() {
    render();
    for (var i = 0; i < state.hands.length; i++) {
      if (!state.hands[i].done) { state.active = i; render(); return; }
    }
    dealerTurn();
  }

  /* ══════════════ 딜러 ══════════════ */
  function dealerTurn() {
    state.phase = 'dealer';
    state.holeHidden = false;
    state.active = -1;
    render();
    setTimeout(dealerStep, 500);
  }

  function dealerStep() {
    if (!state || !state.hands.length) return;
    var v = handValue(state.dealer);
    if (v.total < 17) {
      state.dealer.push(draw());
      render();
      setTimeout(dealerStep, 480);
      return;
    }
    settle();
  }

  /* ══════════════ 정산 ══════════════ */
  function settle() {
    var dv = handValue(state.dealer).total;
    var dealerBJ = isBlackjack(state.dealer);
    var wins = 0, losses = 0, pushes = 0, gained = 0;
    var totalBet = 0;

    state.hands.forEach(function (h) {
      totalBet += h.bet;
      var pv = handValue(h.cards).total;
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

      if (r === 'win') { state.chips += h.bet * 2; wins++; gained += h.bet; }
      else if (r === 'blackjack') { var pay = Math.round(h.bet * 2.5); state.chips += pay; wins++; gained += pay - h.bet; }
      else if (r === 'push') { state.chips += h.bet; pushes++; }
      else { losses++; gained -= h.bet; }
    });

    var bj = CG.store.read().blackjack;
    bj.wins += wins;
    bj.losses += losses;
    bj.pushes += pushes;
    bj.bj += state.hands.filter(function (h) { return h.result === 'blackjack'; }).length;
    bj.rounds += 1;

    state.phase = 'settled';
    state.bet = 0;

    var parts = [];
    if (gained > 0) parts.push('+' + CG.fmt(gained) + '칩');
    else if (gained < 0) parts.push(CG.fmt(gained) + '칩');
    else parts.push('본전');

    if (pushes === state.hands.length) state.message = '푸시 · 베팅한 칩을 돌려받았어요';
    else if (wins > 0 && losses === 0) state.message = '승리! ' + parts[0];
    else if (losses > 0 && wins === 0) state.message = (dealerBJ ? '딜러 블랙잭 · ' : '') + '패배 ' + parts[0];
    else state.message = '승리 ' + wins + ' · 패배 ' + losses + (pushes ? ' · 푸시 ' + pushes : '') + ' (' + parts[0] + ')';

    state.phase = 'betting';
    persist();
    render();
  }

  /* ══════════════ 렌더 ══════════════ */
  function render() {
    renderChips();
    renderDealer();
    renderHands();
    renderMessage();
    renderControls();
    renderStats();
  }

  function renderChips() {
    el.chips.textContent = CG.fmt(state.chips);
    el.bet.textContent = CG.fmt(state.bet);
    if (el.betAmount) el.betAmount.classList.toggle('zero', state.bet === 0);
    el.betTag.hidden = !(state.hands.length && state.bet === 0);
    if (state.hands.length) {
      el.betTag.hidden = false;
      var total = state.hands.reduce(function (a, h) { return a + h.bet; }, 0);
      el.betTag.textContent = '베팅 ' + CG.fmt(total);
    } else {
      el.betTag.hidden = true;
    }
  }

  function renderDealer() {
    el.dealerCards.innerHTML = '';
    if (!state.dealer.length) {
      el.dealerScore.textContent = '–';
      el.dealerScore.className = 'score-tag';
      return;
    }
    state.dealer.forEach(function (c, i) {
      var hidden = state.holeHidden && i === 1;
      el.dealerCards.appendChild(CG.cardEl(c, hidden ? { back: true } : {}));
    });
    if (state.holeHidden) {
      var v = handValue([state.dealer[0]]).total;
      el.dealerScore.textContent = v + ' + ?';
      el.dealerScore.className = 'score-tag';
    } else {
      var val = handValue(state.dealer);
      el.dealerScore.textContent = val.total > 21 ? val.total + ' 버스트' : String(val.total);
      el.dealerScore.className = 'score-tag' + (val.total > 21 ? ' bust' : (isBlackjack(state.dealer) ? ' bj' : ''));
    }
  }

  function renderHands() {
    el.hands.innerHTML = '';
    if (!state.hands.length) {
      var ph = document.createElement('div');
      ph.className = 'bj-hand';
      ph.innerHTML = '<div class="bj-hand-cards"></div>' +
        '<span class="score-tag">–</span>';
      el.hands.appendChild(ph);
      return;
    }
    state.hands.forEach(function (h, i) {
      var wrap = document.createElement('div');
      wrap.className = 'bj-hand' + (state.phase === 'player' && i === state.active ? ' is-active' : '');

      var cardsWrap = document.createElement('div');
      cardsWrap.className = 'bj-hand-cards';
      h.cards.forEach(function (c) { cardsWrap.appendChild(CG.cardEl(c, {})); });
      wrap.appendChild(cardsWrap);

      var val = handValue(h.cards);
      var tag = document.createElement('span');
      tag.className = 'score-tag' + (val.total > 21 ? ' bust' : (h.bj ? ' bj' : ''));
      tag.textContent = val.total > 21 ? val.total + ' 버스트' : String(val.total);
      wrap.appendChild(tag);

      if (h.result) {
        var chip = document.createElement('span');
        var label = { win: '승리', lose: '패배', push: '푸시', blackjack: '블랙잭' }[h.result] || '';
        chip.className = 'result-chip ' + (h.result === 'blackjack' ? 'win' : h.result);
        chip.textContent = label;
        wrap.appendChild(chip);
      } else if (h.doubled) {
        var d = document.createElement('span');
        d.className = 'bet-tag';
        d.textContent = '더블';
        wrap.appendChild(d);
      }
      el.hands.appendChild(wrap);
    });
  }

  function renderMessage() {
    el.message.className = 'bj-message';
    var msg = state.message;
    if (!msg) {
      if (state.phase === 'player') msg = '히트 또는 스탠드를 선택하세요';
      else if (state.phase === 'dealer') msg = '딜러가 카드를 받습니다…';
      else msg = '베팅을 선택하고 딜을 누르세요';
    }
    if (/승리/.test(msg)) el.message.classList.add('win');
    if (/패배/.test(msg) && !/승리/.test(msg)) el.message.classList.add('lose');
    if (/푸시/.test(msg) && !/승리/.test(msg) && !/패배/.test(msg)) el.message.classList.add('push');
    el.message.textContent = msg;
  }

  function renderControls() {
    var betting = state.phase === 'betting';
    var chipsBtns = el.betRow.querySelectorAll('.chip');
    for (var i = 0; i < chipsBtns.length; i++) chipsBtns[i].disabled = !betting || state.chips <= 0;
    el.deal.disabled = !betting || state.chips < MIN_BET;
    el.betRow.style.opacity = betting ? '1' : '.45';
    el.betRow.style.pointerEvents = betting ? 'auto' : 'none';

    var playing = state.phase === 'player';
    el.actions.hidden = !playing;
    if (playing) {
      var h = currentHand();
      var canDouble = h && h.cards.length === 2 && state.chips >= h.bet;
      var canSplitNow = canSplit();
      el.dbl.disabled = !canDouble;
      el.split.disabled = !canSplitNow;
      el.split.style.display = canSplitNow || (h && h.split) ? '' : 'none';
      if (h && h.cards.length === 2 && cardValue(h.cards[0]) === cardValue(h.cards[1]) && !canSplitNow) {
        el.split.style.display = '';
      }
    }

    var broke = state.chips < MIN_BET;
    el.recharge.hidden = !broke || !betting;
  }

  function renderStats() {
    var bj = CG.store.read().blackjack;
    el.stats.textContent = bj.wins + '승 ' + bj.losses + '패';
  }

  /* ══════════════ 이벤트 ══════════════ */
  el.betRow.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-chip]');
    if (!btn) return;
    addBet(parseInt(btn.getAttribute('data-chip'), 10));
  });
  el.allIn.addEventListener('click', function () {
    if (state.phase !== 'betting') return;
    setBet(state.chips);
  });
  el.clearBet.addEventListener('click', function () { setBet(0); });
  el.deal.addEventListener('click', deal);
  el.hit.addEventListener('click', hit);
  el.stand.addEventListener('click', stand);
  el.dbl.addEventListener('click', doubleDown);
  el.split.addEventListener('click', splitHand);
  el.rechargeBtn.addEventListener('click', function () {
    if (state.chips >= MIN_BET) return;
    state.chips += RECHARGE;
    persist();
    CG.toast('+' + CG.fmt(RECHARGE) + '칩 충전 완료', 'good');
    render();
  });

  el.reset.addEventListener('click', function () {
    CG.openModal({
      title: '블랙잭 기록 초기화',
      body: '<p>전적과 보유 칩을 처음 상태(1,000칩)로 되돌립니다. 저장된 기록이 사라져요.</p>' +
        '<div class="rule-actions"><button class="btn btn-danger" id="bjResetYes">초기화</button>' +
        '<button class="btn" id="bjResetNo">취소</button></div>',
      onOpen: function (root) {
        root.querySelector('#bjResetYes').addEventListener('click', function () {
          CG.store.resetBlackjack(false);
          CG.closeModal();
          loadState();
          render();
          if (typeof window.CG.onStatsChange === 'function') window.CG.onStatsChange();
          CG.toast('블랙잭 기록을 초기화했습니다');
        });
        root.querySelector('#bjResetNo').addEventListener('click', CG.closeModal);
      }
    });
  });

  /* ⌨️ 단축키 (데스크톱) */
  document.addEventListener('keydown', function (e) {
    if (!el.view.classList.contains('is-active')) return;
    if (!document.getElementById('modalRoot').hidden) return;
    var k = e.key.toLowerCase();
    if (k === 'h') { hit(); }
    else if (k === 's') { stand(); }
    else if (k === 'd') { doubleDown(); }
    else if (k === ' ' && state.phase === 'betting') { e.preventDefault(); deal(); }
  });

  /* ══════════════ 공개 API ══════════════ */
  window.Blackjack = {
    onShow: function () {
      if (!state.shoe.length) loadState();
      render();
    },
    resetStats: function () {
      CG.store.resetBlackjack(false);
      loadState();
      render();
    },
    refresh: function () {
      // 다른 탭에서 칩이 바뀌었을 수 있으니 저장값 반영
      if (state.phase === 'betting' && !state.hands.length) {
        state.chips = CG.store.read().blackjack.chips;
        render();
      } else {
        renderStats();
      }
    }
  };

  loadState();
  render();
})();
