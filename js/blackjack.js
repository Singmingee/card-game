/* 블랙잭 — 가상 AI 플레이어와 같은 테이블에서 칩 승부 (정석 힌트 · 리액션 · 순위) */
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
    aiSeats: document.getElementById('bjAiSeats'),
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
    rechargeBtn: document.getElementById('bjRechargeBtn'),
    seats: document.getElementById('bjSeats'),
    refill: document.getElementById('bjRefill'),
    rankBar: document.getElementById('bjRankBar'),
    rank: document.getElementById('bjRank'),
    hint: document.getElementById('bjHint'),
    hintText: document.getElementById('bjHintText'),
    hintBtn: document.getElementById('bjHintBtn')
  };
  if (!el.view) return;

  var MIN_BET = 10;
  var RECHARGE = 1000;
  var MAX_SPLITS = 3;

  var state = {
    chips: 1000,
    bet: 0,
    shoe: [],
    dealer: [],
    seats: [],
    order: [],
    ptr: 0,
    aiCount: 2,
    phase: 'betting',
    holeHidden: true,
    message: '',
    hintOn: true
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
      total += cardValue(cards[i]);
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
    if (state.shoe.length < 15) newShoe();
    return state.shoe.pop();
  }

  /* ══════════════ 저장 ══════════════ */
  function aiTable() {
    var d = CG.store.read().blackjack;
    if (!d.table || typeof d.table !== 'object') d.table = {};
    CG.CHARACTERS.forEach(function (c) {
      if (!d.table[c.id]) d.table[c.id] = { chips: 1000, w: 0, l: 0 };
    });
    return d.table;
  }

  function persist() {
    var bj = CG.store.read().blackjack;
    bj.chips = state.chips;
    if (state.chips > bj.best) bj.best = state.chips;
    state.seats.forEach(function (s) {
      if (!s.human && s.table) bj.table[s.id] = s.table;
    });
    CG.store.write();
    if (typeof window.CG.onStatsChange === 'function') window.CG.onStatsChange();
  }

  function loadState() {
    var bj = CG.store.read().blackjack;
    state.chips = bj.chips > 0 ? bj.chips : 0;
    state.bet = 0;
    state.dealer = [];
    state.seats = [];
    state.order = [];
    state.ptr = 0;
    state.phase = 'betting';
    state.holeHidden = true;
    state.message = '';
    newShoe();
    aiTable();
  }

  /* ══════════════ 베팅 ══════════════ */
  function setBet(next) {
    if (state.phase !== 'betting') return;
    state.bet = Math.max(0, Math.min(state.chips, Math.round(next)));
    render();
  }

  function addBet(amount) {
    if (state.phase !== 'betting') return;
    if (state.chips < MIN_BET) { CG.toast('칩이 부족해요. 충전해 주세요.', 'warn'); return; }
    setBet(state.bet + amount);
  }

  function aiBetFraction(style) {
    if (style === 'aggressive') return 0.10;
    if (style === 'cautious') return 0.04;
    return 0.06;
  }

  /* ══════════════ 딜 ══════════════ */
  function newHand(bet) {
    return { cards: [], bet: bet, done: false, doubled: false, split: false, bj: false, result: null };
  }

  function deal() {
    if (state.phase !== 'betting') return;
    if (state.bet < MIN_BET) { CG.toast('최소 ' + MIN_BET + '칩부터 베팅할 수 있어요', 'warn'); return; }
    if (state.bet > state.chips) state.bet = state.chips;

    state.chips -= state.bet;
    var table = aiTable();

    state.seats = [{
      id: 'me', name: '나', human: true, chips: state.chips,
      hands: [], bet: state.bet, char: null, say: null, table: null
    }];

    CG.CHARACTERS.slice(0, state.aiCount).forEach(function (c) {
      var t = table[c.id];
      if (!t.chips || t.chips < MIN_BET) t.chips = (t.chips || 0) + RECHARGE;
      var bet = Math.round(t.chips * aiBetFraction(c.style) / 10) * 10;
      bet = Math.max(MIN_BET, Math.min(t.chips, bet));
      t.chips -= bet;
      state.seats.push({
        id: c.id, name: c.name, human: false, char: c, say: null,
        hands: [], bet: bet, table: t
      });
    });

    state.seats.forEach(function (s) { s.hands = [newHand(s.bet)]; });

    state.dealer = [];
    for (var pass = 0; pass < 2; pass++) {
      state.seats.forEach(function (s) { s.hands[0].cards.push(draw()); });
      state.dealer.push(draw());
    }

    if (/(^|[?&])testpair/.test(location.search)) {
      state.seats[0].hands[0].cards = [
        { id: 'tp1', suit: 'S', rank: '8' },
        { id: 'tp2', suit: 'H', rank: '8' }
      ];
    }

    state.order = [];
    state.seats.forEach(function (s, si) {
      s.hands.forEach(function (h, hi) { state.order.push({ seat: si, hi: hi }); });
    });
    state.ptr = 0;
    state.phase = 'player';
    state.holeHidden = true;
    state.message = '';

    state.order.forEach(function (o) {
      var h = state.seats[o.seat].hands[o.hi];
      h.bj = isBlackjack(h.cards);
      if (h.bj) h.done = true;
    });

    var dealerBJ = isBlackjack(state.dealer);
    persist();

    if (dealerBJ) {
      state.holeHidden = false;
      state.phase = 'dealer';
      render();
      setTimeout(settle, 760);
      return;
    }
    render();
    advance();
  }

  /* ══════════════ 턴 진행 ══════════════ */
  function activeRef() {
    return state.order[state.ptr] || null;
  }
  function handAt(ref) {
    if (!ref) return null;
    var seat = state.seats[ref.seat];
    return seat ? seat.hands[ref.hi] : null;
  }
  function currentSeat() {
    var r = activeRef();
    return r ? state.seats[r.seat] : null;
  }
  function currentHand() {
    return handAt(activeRef());
  }

  function advance() {
    while (state.ptr < state.order.length) {
      var h = handAt(state.order[state.ptr]);
      if (h && !h.done) break;
      state.ptr++;
    }
    if (state.ptr >= state.order.length) { dealerTurn(); return; }
    var seat = currentSeat();
    if (seat.human) {
      state.phase = 'player';
      render();
    } else {
      state.phase = 'aiplay';
      render();
      setTimeout(aiAct, 760);
    }
  }

  /* ══════════════ 정석 전략 ══════════════ */
  function basicAction(cards, dealerUp, canDouble, canSplit) {
    var up = cardValue(dealerUp);
    var v = handValue(cards);
    var total = v.total;

    if (canSplit && cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1])) {
      var pv = cardValue(cards[0]);
      if (pv === 11 || pv === 8) return 'split';
      if (pv === 9 && up !== 7 && up !== 10 && up !== 11) return 'split';
      if ((pv === 2 || pv === 3 || pv === 7) && up <= 7) return 'split';
      if (pv === 6 && up <= 6) return 'split';
      if (pv === 4 && (up === 5 || up === 6)) return 'split';
    }

    if (v.soft) {
      if (total >= 19) return 'stand';
      if (total === 18) {
        if (up >= 9) return 'hit';
        if (up >= 3 && up <= 6) return canDouble ? 'double' : 'stand';
        return 'stand';
      }
      if (total === 17) return (up >= 3 && up <= 6) ? (canDouble ? 'double' : 'hit') : 'hit';
      if (total === 15 || total === 16) return (up >= 4 && up <= 6) ? (canDouble ? 'double' : 'hit') : 'hit';
      return (up >= 5 && up <= 6) ? (canDouble ? 'double' : 'hit') : 'hit';
    }

    if (total >= 17) return 'stand';
    if (total >= 13) return up <= 6 ? 'stand' : 'hit';
    if (total === 12) return (up >= 4 && up <= 6) ? 'stand' : 'hit';
    if (total === 11) return canDouble ? 'double' : 'hit';
    if (total === 10) return (canDouble && up <= 9) ? 'double' : 'hit';
    if (total === 9) return (canDouble && up >= 3 && up <= 6) ? 'double' : 'hit';
    return 'hit';
  }

  function whyFor(action, v, up) {
    if (action === 'split') return '같은 값 두 장은 나눠서 각각 노리는 편이 유리해요';
    if (action === 'double') return '이 패는 한 장만 더 받아 베팅을 키우는 게 정석이에요';
    if (action === 'stand') {
      return up <= 6
        ? '딜러 오픈 카드가 2~6으로 약해, 버티면 딜러가 버스트할 확률이 높아요'
        : '17 이상은 무리하지 않고 버티는 게 정석이에요';
    }
    return up >= 7
      ? '딜러가 강한 카드라 한 장 더 받아 17 이상을 노려야 해요'
      : '아직 합계가 낮아 한 장 더 받아도 안전해요';
  }

  /* ══════════════ AI 플레이 ══════════════ */
  function saySeat(seat, kind, n) {
    if (!seat || seat.human || !seat.char) return;
    var text = CG.line(seat.char, kind, n);
    if (!text) return;
    seat.say = text;
    clearTimeout(seat.sayTimer);
    seat.sayTimer = setTimeout(function () {
      seat.say = null;
      if (state.seats.length) renderSeats();
    }, 2600);
    renderSeats();
  }

  function personalityAction(seat, action, hand) {
    var v = handValue(hand.cards);
    if (((seat.char && seat.char.style) || '') === 'aggressive') {
      if (action === 'stand' && v.total === 16 && Math.random() < 0.35) return 'hit';
      if (action === 'hit' && v.total === 9 && state.dealer[0] && cardValue(state.dealer[0]) === 2 && Math.random() < 0.5) return 'double';
    } else if (((seat.char && seat.char.style) || '') === 'cautious') {
      if (action === 'hit' && v.total === 16 && Math.random() < 0.3) return 'stand';
    }
    return action;
  }

  function aiAct() {
    if (state.phase !== 'aiplay') return;
    var ref = activeRef();
    var seat = currentSeat();
    var hand = currentHand();
    if (!ref || !seat || !hand || hand.done) { advance(); return; }

    var canDouble = hand.cards.length === 2 && seat.table && seat.table.chips >= hand.bet;
    var action = basicAction(hand.cards, state.dealer[0], canDouble, false);
    action = personalityAction(seat, action, hand);
    if (action === 'double' && !canDouble) action = 'hit';

    if (action === 'double') {
      seat.table.chips -= hand.bet;
      hand.bet *= 2;
      hand.doubled = true;
      hand.cards.push(draw());
      hand.done = true;
      saySeat(seat, 'double');
      var vd = handValue(hand.cards).total;
      if (vd > 21) saySeat(seat, 'bust');
      persist();
      render();
      setTimeout(advance, 620);
      return;
    }

    if (action === 'stand') {
      hand.done = true;
      saySeat(seat, 'stand');
      render();
      setTimeout(advance, 560);
      return;
    }

    /* hit */
    hand.cards.push(draw());
    var v = handValue(hand.cards);
    if (v.total > 21) {
      hand.done = true;
      saySeat(seat, 'bust');
      render();
      setTimeout(advance, 620);
      return;
    }
    if (v.total === 21) {
      hand.done = true;
      render();
      setTimeout(advance, 520);
      return;
    }
    render();
    setTimeout(aiAct, 620);
  }

  /* ══════════════ 플레이어 액션 ══════════════ */
  function canSplitNow(hand) {
    if (state.phase !== 'player' || !hand) return false;
    if (hand.cards.length !== 2) return false;
    var seat = currentSeat();
    if (!seat || seat.hands.length > MAX_SPLITS) return false;
    if (cardValue(hand.cards[0]) !== cardValue(hand.cards[1])) return false;
    return state.chips >= hand.bet;
  }

  function hit() {
    if (state.phase !== 'player') return;
    var hand = currentHand();
    if (!hand || hand.done) return;
    hand.cards.push(draw());
    var v = handValue(hand.cards);
    if (v.total >= 21) { hand.done = true; advance(); return; }
    render();
  }

  function stand() {
    if (state.phase !== 'player') return;
    var hand = currentHand();
    if (!hand || hand.done) return;
    hand.done = true;
    advance();
  }

  function doubleDown() {
    if (state.phase !== 'player') return;
    var hand = currentHand();
    if (!hand || hand.done || hand.cards.length !== 2) return;
    if (state.chips < hand.bet) { CG.toast('더블에 필요한 칩이 부족해요', 'warn'); return; }
    state.chips -= hand.bet;
    hand.bet *= 2;
    hand.doubled = true;
    hand.cards.push(draw());
    hand.done = true;
    persist();
    advance();
  }

  function splitHand() {
    if (state.phase !== 'player') return;
    var ref = activeRef();
    var seat = currentSeat();
    var hand = currentHand();
    if (!canSplitNow(hand)) return;

    state.chips -= hand.bet;
    var a = hand.cards[0], b = hand.cards[1];
    hand.cards = [a, draw()];
    hand.split = true;
    hand.bj = false;

    var second = newHand(hand.bet);
    second.split = true;
    second.cards = [b, draw()];
    seat.hands.push(second);
    state.order.splice(state.ptr + 1, 0, { seat: ref.seat, hi: seat.hands.length - 1 });

    if (a.rank === 'A') {
      hand.done = true;
      second.done = true;
      persist();
      render();
      setTimeout(advance, 400);
      return;
    }
    if (handValue(hand.cards).total >= 21) { hand.done = true; persist(); advance(); return; }
    persist();
    render();
  }

  /* ══════════════ 딜러 ══════════════ */
  function dealerTurn() {
    state.phase = 'dealer';
    state.holeHidden = false;
    render();
    setTimeout(dealerStep, 560);
  }

  function dealerStep() {
    if (!state.seats.length) return;
    var v = handValue(state.dealer);
    if (v.total < 17) {
      state.dealer.push(draw());
      render();
      setTimeout(dealerStep, 520);
      return;
    }
    settle();
  }

  /* ══════════════ 정산 ══════════════ */
  function settle() {
    var dv = handValue(state.dealer).total;
    var dealerBJ = isBlackjack(state.dealer);
    var gain = 0, wins = 0, losses = 0, pushes = 0, bjCount = 0;

    state.seats.forEach(function (seat) {
      var net = 0;
      seat.hands.forEach(function (h) {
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

        var pay = 0;
        if (r === 'win') pay = h.bet * 2;
        else if (r === 'blackjack') pay = Math.round(h.bet * 2.5);
        else if (r === 'push') pay = h.bet;

        if (seat.human) {
          state.chips += pay;
          net += pay - h.bet;
          if (r === 'win' || r === 'blackjack') wins++;
          else if (r === 'push') pushes++;
          else losses++;
          if (r === 'blackjack') bjCount++;
        } else if (seat.table) {
          seat.table.chips += pay;
          net += pay - h.bet;
          if (r === 'win' || r === 'blackjack') seat.table.w = (seat.table.w || 0) + 1;
          else if (r === 'lose') seat.table.l = (seat.table.l || 0) + 1;
        }
      });

      if (seat.human) {
        gain += net;
      } else {
        if (net > 0) saySeat(seat, 'win');
        else if (net < 0) saySeat(seat, 'lose');
        else if (seat.hands.some(function (h) { return h.result === 'blackjack'; })) saySeat(seat, 'blackjack');
      }
      if (!seat.human && seat.hands.some(function (h) { return h.result === 'blackjack'; })) saySeat(seat, 'blackjack');
    });

    var bj = CG.store.read().blackjack;
    bj.wins += wins;
    bj.losses += losses;
    bj.pushes += pushes;
    bj.bj += bjCount;
    bj.rounds += 1;

    state.phase = 'settled';
    state.bet = 0;

    var parts = gain > 0 ? '+' + CG.fmt(gain) + '칩' : (gain < 0 ? CG.fmt(gain) + '칩' : '본전');
    if (pushes > 0 && wins === 0 && losses === 0) state.message = '푸시 · 베팅한 칩을 돌려받았어요';
    else if (bjCount > 0) state.message = '블랙잭! ' + parts;
    else if (wins > 0 && losses === 0) state.message = '승리! ' + parts;
    else if (losses > 0 && wins === 0) state.message = '패배 ' + parts;
    else state.message = '승리 ' + wins + ' · 패배 ' + losses + (pushes ? ' · 푸시 ' + pushes : '') + ' (' + parts + ')';
    if (dealerBJ) state.message = '딜러 블랙잭 · ' + state.message;

    state.phase = 'betting';
    persist();
    render();
  }

  /* ══════════════ 렌더 ══════════════ */
  function render() {
    renderChips();
    renderDealer();
    renderSeats();
    renderHands();
    renderRank();
    renderMessage();
    renderControls();
    renderStats();
    renderHint();
  }

  function renderChips() {
    el.chips.textContent = CG.fmt(state.chips);
    el.bet.textContent = CG.fmt(state.bet);
    if (el.betAmount) el.betAmount.classList.toggle('zero', state.bet === 0);
    if (state.seats.length > 1 && state.seats[0].hands.length) {
      var total = 0;
      state.seats[0].hands.forEach(function (h) { total += h.bet; });
      el.betTag.hidden = false;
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
      for (var k = 0; k < 2; k++) el.dealerCards.appendChild(CG.cardEl(null, { back: true, cls: 'is-ghost' }));
      return;
    }
    state.dealer.forEach(function (c, i) {
      var hidden = state.holeHidden && i === 1;
      el.dealerCards.appendChild(CG.cardEl(c, hidden ? { back: true } : {}));
    });
    if (state.holeHidden) {
      el.dealerScore.textContent = handValue([state.dealer[0]]).total + ' + ?';
      el.dealerScore.className = 'score-tag';
    } else {
      var val = handValue(state.dealer);
      el.dealerScore.textContent = val.total > 21 ? val.total + ' 버스트' : String(val.total);
      el.dealerScore.className = 'score-tag' + (val.total > 21 ? ' bust' : (isBlackjack(state.dealer) ? ' bj' : ''));
    }
  }

  /* AI 좌석 */
  function renderSeats() {
    el.aiSeats.innerHTML = '';
    if (!state.aiCount) { el.aiSeats.style.display = 'none'; return; }
    el.aiSeats.style.display = '';

    var table = aiTable();
    var seats = state.seats.slice(1);

    if (!seats.length) {
      CG.CHARACTERS.slice(0, state.aiCount).forEach(function (c) {
        var t = table[c.id];
        var node = document.createElement('div');
        node.className = 'bj-seat';
        node.innerHTML =
          '<div class="seat-top">' + CG.avatarHTML(c) +
          '<span class="seat-name">' + c.name + '</span></div>' +
          '<div class="seat-cards"><span class="seat-chips">' + CG.fmt(t.chips) + '</span></div>' +
          '<span class="score-tag">대기</span>';
        el.aiSeats.appendChild(node);
      });
      return;
    }

    var activeSeat = currentSeat();
    seats.forEach(function (seat) {
      var node = document.createElement('div');
      node.className = 'bj-seat';
      if (activeSeat === seat && state.phase === 'aiplay') node.classList.add('is-turn');
      if (seat.hands.every(function (h) { return h.done || h.result; })) node.classList.add('is-done');

      var cards = '';
      var hand = seat.hands[0];
      hand.cards.forEach(function (c) {
        cards += CG.cardEl(c, {}).outerHTML;
      });
      var val = handValue(hand.cards);
      var tag = val.total > 21 ? val.total + ' 버스트' : (hand.bj ? 'BJ' : String(val.total));
      var tagCls = val.total > 21 ? ' bust' : (hand.bj ? ' bj' : '');
      var res = hand.result
        ? '<span class="result-chip ' + (hand.result === 'blackjack' ? 'win' : hand.result) + '">' +
          ({ win: '승', lose: '패', push: '무', blackjack: 'BJ' })[hand.result] + '</span>'
        : '<span class="bet-tag">' + CG.fmt(hand.bet) + '</span>';

      node.innerHTML =
        (seat.say ? '<div class="opp-bubble">' + CG.esc(seat.say) + '</div>' : '') +
        '<div class="seat-top">' + CG.avatarHTML(seat.char) +
        '<span class="seat-name">' + seat.name + '</span></div>' +
        '<div class="seat-cards">' + cards + '</div>' +
        '<div class="seat-top"><span class="score-tag' + tagCls + '">' + tag + '</span>' + res + '</div>' +
        '<span class="seat-chips">' + CG.fmt(seat.table ? seat.table.chips : 0) + '</span>';
      el.aiSeats.appendChild(node);
    });
  }

  function renderHands() {
    el.hands.innerHTML = '';
    var mySeat = state.seats[0];
    if (!mySeat || !mySeat.hands.length) {
      var ph = document.createElement('div');
      ph.className = 'bj-hand';
      var ghost = document.createElement('div');
      ghost.className = 'bj-hand-cards';
      for (var g = 0; g < 2; g++) ghost.appendChild(CG.cardEl(null, { back: true, cls: 'is-ghost' }));
      ph.appendChild(ghost);
      var gt = document.createElement('span');
      gt.className = 'score-tag';
      gt.textContent = '–';
      ph.appendChild(gt);
      el.hands.appendChild(ph);
      return;
    }
    var active = state.phase === 'player' ? currentHand() : null;

    mySeat.hands.forEach(function (h) {
      var wrap = document.createElement('div');
      wrap.className = 'bj-hand' + (active === h ? ' is-active' : '');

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

  function tableRows() {
    var table = aiTable();
    var rows = [{ name: '나', chips: state.chips, human: true }];
    CG.CHARACTERS.slice(0, state.aiCount).forEach(function (c) {
      rows.push({ name: c.name, chips: table[c.id].chips, human: false, initial: c.initial, hue: c.hue });
    });
    return rows.sort(function (a, b) { return b.chips - a.chips; });
  }

  function renderRank() {
    var show = state.aiCount > 0;
    el.rankBar.hidden = !show;
    if (!show) return;
    var rows = tableRows();
    el.rank.innerHTML = rows.map(function (r, i) {
      return '<span class="rank-pill' + (r.human ? ' me' : '') + '">' +
        '<span class="rk">' + (i + 1) + '</span>' +
        '<span class="who">' + r.name + '</span>' +
        '<span class="val">' + CG.fmt(r.chips) + '</span></span>';
    }).join('');
  }

  function renderMessage() {
    el.message.className = 'bj-message';
    var msg = state.message;
    if (!msg) {
      if (state.phase === 'player') msg = '히트 또는 스탠드를 선택하세요';
      else if (state.phase === 'aiplay') msg = (currentSeat() ? currentSeat().name : 'AI') + '가 카드를 고르는 중…';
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
    el.view.classList.toggle('is-playing', !betting);
    var chipsBtns = el.betRow.querySelectorAll('.chip');
    for (var i = 0; i < chipsBtns.length; i++) chipsBtns[i].disabled = !betting || state.chips <= 0;
    el.deal.disabled = !betting || state.chips < MIN_BET;
    el.betRow.style.opacity = betting ? '1' : '.45';
    el.betRow.style.pointerEvents = betting ? 'auto' : 'none';

    var playing = state.phase === 'player';
    el.actions.hidden = !playing;
    if (playing) {
      var hand = currentHand();
      var canDouble = hand && hand.cards.length === 2 && state.chips >= hand.bet;
      var canSplit = canSplitNow(hand);
      el.dbl.disabled = !canDouble;
      el.split.disabled = !canSplit;
      el.split.style.display = (hand && hand.cards.length === 2 && cardValue(hand.cards[0]) === cardValue(hand.cards[1])) ? '' : 'none';
    }

    el.recharge.hidden = !(state.chips < MIN_BET && betting);
  }

  function renderStats() {
    var bj = CG.store.read().blackjack;
    el.stats.textContent = bj.wins + '승 ' + bj.losses + '패';
  }

  function renderHint() {
    var show = state.hintOn;
    el.hintBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
    if (!show || state.phase !== 'player') { el.hint.hidden = true; return; }

    var hand = currentHand();
    if (!hand || !state.dealer.length) { el.hint.hidden = true; return; }

    var canDouble = hand.cards.length === 2 && state.chips >= hand.bet;
    var canSplit = canSplitNow(hand);
    var action = basicAction(hand.cards, state.dealer[0], canDouble, canSplit);
    var label = { hit: '히트', stand: '스탠드', double: '더블 다운', split: '스플릿' }[action] || action;
    var v = handValue(hand.cards);
    var up = cardValue(state.dealer[0]);

    el.hint.hidden = false;
    el.hintText.innerHTML = '정석: <b>' + label + '</b> · 내 ' + v.total +
      (v.soft ? ' (소프트)' : '') + ' vs 딜러 ' + (up === 11 ? 'A' : up) +
      '<br>· ' + whyFor(action, v, up);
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

  el.refill.addEventListener('click', function () {
    if (state.phase !== 'betting') return;
    state.chips += RECHARGE;
    persist();
    CG.toast('+' + CG.fmt(RECHARGE) + '칩 · 연습용 리필', 'good');
    render();
  });

  el.hintBtn.addEventListener('click', function () {
    state.hintOn = !state.hintOn;
    renderHint();
  });

  el.seats.addEventListener('click', function (e) {
    var btn = e.target.closest('.seg-btn');
    if (!btn) return;
    var n = parseInt(btn.getAttribute('data-ai'), 10);
    if (isNaN(n)) return;
    if (state.phase !== 'betting') { CG.toast('이번 판이 끝나면 바꿀 수 있어요', 'warn'); return; }
    state.aiCount = n;
    state.seats = [];
    state.dealer = [];
    state.order = [];
    syncSeg();
    render();
  });

  el.reset.addEventListener('click', function () {
    CG.openModal({
      title: '기록 · 칩 초기화',
      body: '<p>내 칩과 AI 플레이어들의 칩, 전적을 모두 처음 상태(각 1,000칩)로 되돌립니다.</p>' +
        '<div class="rule-actions"><button class="btn btn-danger" id="bjResetYes">초기화</button>' +
        '<button class="btn" id="bjResetNo">취소</button></div>',
      onOpen: function (root) {
        root.querySelector('#bjResetYes').addEventListener('click', function () {
          var d = CG.store.read();
          d.blackjack = { chips: 1000, wins: 0, losses: 0, pushes: 0, bj: 0, rounds: 0, best: 1000, table: {} };
          CG.store.write();
          CG.closeModal();
          loadState();
          render();
          if (typeof window.CG.onStatsChange === 'function') window.CG.onStatsChange();
          CG.toast('칩과 전적을 초기화했습니다');
        });
        root.querySelector('#bjResetNo').addEventListener('click', CG.closeModal);
      }
    });
  });

  function syncSeg() {
    var btns = el.seats.querySelectorAll('.seg-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-active', parseInt(btns[i].getAttribute('data-ai'), 10) === state.aiCount);
    }
  }

  document.addEventListener('keydown', function (e) {
    if (!el.view.classList.contains('is-active')) return;
    if (!document.getElementById('modalRoot').hidden) return;
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    var k = e.key.toLowerCase();
    if (k === 'h') hit();
    else if (k === 's') stand();
    else if (k === 'd') doubleDown();
    else if (k === ' ') { e.preventDefault(); if (state.phase === 'betting') deal(); }
  });

  /* ══════════════ 공개 API ══════════════ */
  window.Blackjack = {
    onShow: function () {
      if (!state.shoe.length) loadState();
      syncSeg();
      render();
    },
    resetStats: function () {
      var d = CG.store.read();
      d.blackjack = { chips: 1000, wins: 0, losses: 0, pushes: 0, bj: 0, rounds: 0, best: 1000, table: {} };
      CG.store.write();
      loadState();
      syncSeg();
      render();
    },
    refresh: function () {
      if (state.phase === 'betting' && !state.seats.length) {
        state.chips = CG.store.read().blackjack.chips;
        render();
      } else {
        renderStats();
      }
    }
  };

  loadState();
  syncSeg();
  render();
})();
