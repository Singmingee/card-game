/* 부루마블 — 한국형 세계도시 보드 (AI 2~4인 · 온라인 2~4인 공용 엔진) */
(function () {
  'use strict';
  var CG = window.CG;
  var GK = window.GK;

  var SALARY = 20;
  var START_MONEY = 100;
  var MAX_ROUND = 14;
  var ISLAND_FEE = 15;

  var CELLS = [
    { t: 'start', name: '출발', short: '출발' },
    { t: 'city', name: '서울', price: 20, grp: 'asia' },
    { t: 'city', name: '도쿄', price: 26, grp: 'asia' },
    { t: 'chance', name: '황금열쇠' },
    { t: 'city', name: '방콕', price: 15, grp: 'asia' },
    { t: 'city', name: '제주', price: 18, grp: 'asia' },
    { t: 'island', name: '무인도' },
    { t: 'city', name: '베이징', price: 21, grp: 'asia' },
    { t: 'city', name: '타이베이', price: 16, grp: 'asia' },
    { t: 'chance', name: '황금열쇠' },
    { t: 'city', name: '하노이', price: 13, grp: 'asia' },
    { t: 'city', name: '마닐라', price: 14, grp: 'asia' },
    { t: 'fund', name: '사회복지기금' },
    { t: 'city', name: '자카르타', price: 15, grp: 'asia' },
    { t: 'city', name: '두바이', price: 30, grp: 'euro' },
    { t: 'chance', name: '황금열쇠' },
    { t: 'city', name: '이스탄불', price: 22, grp: 'euro' },
    { t: 'city', name: '로마', price: 27, grp: 'euro' },
    { t: 'travel', name: '우주여행' },
    { t: 'city', name: '파리', price: 31, grp: 'euro' },
    { t: 'city', name: '런던', price: 33, grp: 'euro' },
    { t: 'chance', name: '황금열쇠' },
    { t: 'city', name: '뉴욕', price: 38, grp: 'us' },
    { t: 'city', name: '시드니', price: 25, grp: 'us' }
  ];

  var COLORS = ['#e8c67c', '#6fb6e8', '#4ed3a4', '#e2604f'];
  var BUILD_NAME = ['', '별장', '빌딩', '호텔'];
  var BUILD_COST = [0, 0.5, 0.7, 1.0];
  var BUILD_MULT = [1, 2, 4, 7];

  function tollOf(idx, level) {
    var c = CELLS[idx];
    if (!c || c.t !== 'city') return 0;
    var base = Math.max(2, Math.round(c.price * 0.2));
    return Math.round(base * BUILD_MULT[level || 0]);
  }
  function buildCost(idx, level) {
    var c = CELLS[idx];
    return Math.round(c.price * BUILD_COST[level]);
  }

  function cellPos(i) {
    if (i <= 6) return [7, 7 - i];
    if (i <= 11) return [7 - (i - 6), 1];
    if (i === 12) return [1, 1];
    if (i <= 17) return [1, 1 + (i - 12)];
    if (i === 18) return [1, 7];
    return [1 + (i - 18), 7];
  }

  /* ══════════════ 새 게임 ══════════════ */
  function newGame(players) {
    var ps = players.map(function (p, i) {
      return {
        name: p.name, isAI: !!p.isAI, char: p.char || null, color: COLORS[i % COLORS.length],
        money: START_MONEY, pos: 0, props: {}, island: 0, out: false, laps: 0
      };
    });
    return {
      players: ps, turn: 0, phase: 'ready', dice: [1, 1], steps: 0,
      pending: null, fund: 0, round: 1, log: ['게임 시작 · 모두 100만으로 출발합니다'],
      winner: null, hop: -1, rolledDone: false, lastRoll: null, extra: false, stats: null
    };
  }

  function ownerOf(s, idx) {
    for (var i = 0; i < s.players.length; i++) {
      if (s.players[i].props && s.players[i].props[idx]) return i;
    }
    return -1;
  }
  function propCount(p) { return Object.keys(p.props || {}).length; }
  function alive(s) { return s.players.filter(function (p) { return !p.out; }); }
  function totalAsset(p) {
    var sum = p.money;
    Object.keys(p.props || {}).forEach(function (k) { sum += CELLS[Number(k)].price || 0; });
    return sum;
  }

  function log(s, t) {
    s.log.push(t);
    if (s.log.length > 26) s.log.shift();
  }

  /* ══════════════ 진행 ══════════════ */
  function advance(s) {
    var guard = 0;
    while (guard++ < 400) {
      if (s.phase === 'over') return { wait: 'end' };
      var pi = s.turn;
      var p = s.players[pi];
      if (!p) return { wait: 'end' };
      if (p.out) { nextTurn(s); continue; }

      if (s.phase === 'ready') {
        if (p.island > 0) { s.phase = 'island'; continue; }
        if (p.isAI) return { wait: 'ai', who: pi, delay: 900 };
        return { wait: 'human', who: pi };
      }

      if (s.phase === 'rolling') {
        if (!s.rolledDone) { s.rolledDone = true; return { wait: 'time', delay: 620 }; }
        s.rolledDone = false;
        s.phase = 'moving';
        s.hop = pi;
        continue;
      }

      if (s.phase === 'moving') {
        if (s.steps > 0) {
          p.pos = (p.pos + 1) % CELLS.length;
          s.steps--;
          if (p.pos === 0) {
            p.money += SALARY;
            p.laps++;
            log(s, p.name + ' 출발점 통과 · 월급 +' + SALARY + '만');
          }
          s.hop = pi;
          return { wait: 'time', delay: 240 };
        }
        s.phase = 'land';
        continue;
      }

      if (s.phase === 'land') {
        var cell = CELLS[p.pos];
        if (cell.t === 'start') {
          p.money += SALARY;
          log(s, p.name + ' 출발점 · 월급 +' + SALARY + '만');
          s.phase = 'end';
          continue;
        }
        if (cell.t === 'city') {
          var own = ownerOf(s, p.pos);
          if (own < 0) { s.pending = { type: 'buy', cell: p.pos }; s.phase = 'buy'; continue; }
          if (own === pi) {
            var lv = p.props[p.pos] || 0;
            if (lv < 3) { s.pending = { type: 'build', cell: p.pos }; s.phase = 'build'; continue; }
            log(s, p.name + ' · ' + cell.name + ' 내 땅 (호텔)');
            s.phase = 'end';
            continue;
          }
          /* 통행료 */
          var toll = tollOf(p.pos, s.players[own].props[p.pos] || 0);
          pay(s, p, toll, s.players[own]);
          log(s, p.name + ' → ' + cell.name + ' 통행료 ' + toll + '만 (' + s.players[own].name + ')');
          s.phase = 'end';
          continue;
        }
        if (cell.t === 'chance') {
          var ev = CG.rand([
            { txt: '축제 상금 +15만', fn: function () { p.money += 15; } },
            { txt: '세금 -10만 (기금으로)', fn: function () { pay(s, p, 10, null); s.fund += 10; } },
            { txt: '무인도로 이동!', fn: function () { p.pos = 6; p.island = 3; } },
            { txt: '출발점으로 이동 (+20만)', fn: function () { p.pos = 0; p.money += SALARY; } },
            { txt: '주사위 한 번 더', fn: function () { s.extra = true; } },
            { txt: '사회복지기금 수령 +12만', fn: function () { p.money += 12; } },
            { txt: '병원비 -8만', fn: function () { pay(s, p, 8, null); } },
            { txt: '월급날 +10만', fn: function () { p.money += 10; } }
          ]);
          log(s, p.name + ' 황금열쇠 · ' + ev.txt);
          ev.fn();
          s.phase = 'end';
          continue;
        }
        if (cell.t === 'island') {
          p.pos = 6;
          p.island = 3;
          log(s, p.name + ' 무인도에 갇혔습니다 (3턴)');
          s.phase = 'island';
          continue;
        }
        if (cell.t === 'fund') {
          var got = 10 + s.fund;
          p.money += got;
          s.fund = 0;
          log(s, p.name + ' 사회복지기금 +' + got + '만');
          s.phase = 'end';
          continue;
        }
        if (cell.t === 'travel') {
          p.pos = 0;
          p.money += SALARY;
          log(s, p.name + ' 우주여행 · 출발점으로 (+' + SALARY + '만)');
          s.phase = 'end';
          continue;
        }
        s.phase = 'end';
        continue;
      }

      if (s.phase === 'buy') {
        if (p.isAI) return { wait: 'ai', who: pi, delay: 800 };
        return { wait: 'human', who: pi };
      }
      if (s.phase === 'build') {
        if (p.isAI) return { wait: 'ai', who: pi, delay: 800 };
        return { wait: 'human', who: pi };
      }
      if (s.phase === 'island') {
        if (p.isAI) return { wait: 'ai', who: pi, delay: 800 };
        return { wait: 'human', who: pi };
      }

      if (s.phase === 'end') {
        if (s.extra && !p.out) {
          s.extra = false;
          s.phase = 'ready';
          var aiAgain = p.isAI ? { wait: 'ai', who: pi, delay: 900 } : { wait: 'human', who: pi };
          log(s, p.name + ' 주사위 한 번 더');
          return aiAgain;
        }
        s.extra = false;
        nextTurn(s);
        continue;
      }
      return { wait: 'end' };
    }
    return { wait: 'end' };
  }

  function pay(s, p, amount, to) {
    var real = Math.min(p.money, amount);
    p.money -= real;
    if (to) to.money += real;
    if (p.money <= 0) bankrupt(s, p);
    return real;
  }

  function bankrupt(s, p) {
    if (p.out) return;
    p.out = true;
    p.money = 0;
    Object.keys(p.props || {}).forEach(function (k) { delete p.props[k]; });
    log(s, p.name + ' 파산했습니다');
    var aliveLeft = alive(s);
    if (aliveLeft.length <= 1) {
      s.phase = 'over';
      s.winner = aliveLeft.length ? s.players.indexOf(aliveLeft[0]) : -1;
      log(s, (s.winner >= 0 ? s.players[s.winner].name : '아무도') + ' 최종 승리!');
      finish(s);
    }
  }

  function nextTurn(s) {
    s.pending = null;
    s.hop = -1;
    var guard = 0;
    do {
      s.turn = (s.turn + 1) % s.players.length;
      if (s.turn === 0) s.round++;
      guard++;
    } while (s.players[s.turn].out && guard < 40);
    if (s.round > MAX_ROUND) {
      s.phase = 'over';
      var best = -1, bestVal = -1;
      s.players.forEach(function (p, i) {
        if (p.out) return;
        var v = totalAsset(p);
        if (v > bestVal) { bestVal = v; best = i; }
      });
      s.winner = best;
      log(s, MAX_ROUND + '라운드 종료 · 자산 1위 ' + (best >= 0 ? s.players[best].name : '-'));
      finish(s);
      return;
    }
    s.phase = 'ready';
  }

  function finish(s) {
    var me = s.players[0];
    var win = s.winner === 0;
    s.myWin = win;
    var d = CG.store.read().bluemarble;
    d.games = (d.games || 0) + 1;
    if (win) d.wins = (d.wins || 0) + 1; else d.losses = (d.losses || 0) + 1;
    s.stats = { wins: d.wins, losses: d.losses, games: d.games };
    CG.store.write();
    if (typeof CG.onStatsChange === 'function') CG.onStatsChange();
  }

  /* ══════════════ 액션 ══════════════ */
  function canAct(s, pi, a) {
    if (s.phase === 'over' || !a) return false;
    if (s.turn !== pi) return false;
    if (a.t === 'roll') return s.phase === 'ready' && s.players[pi].island === 0;
    if (a.t === 'buy') return s.phase === 'buy';
    if (a.t === 'build') return s.phase === 'build';
    if (a.t === 'island') return s.phase === 'island';
    return false;
  }

  function apply(s, pi, a) {
    var p = s.players[pi];
    if (!p) return;
    if (a.t === 'roll') {
      var d1 = 1 + Math.floor(Math.random() * 6);
      var d2 = 1 + Math.floor(Math.random() * 6);
      s.dice = [d1, d2];
      s.steps = d1 + d2;
      s.lastRoll = { pi: pi, dice: [d1, d2] };
      s.phase = 'rolling';
      log(s, p.name + ' 주사위 ' + d1 + '+' + d2 + ' = ' + (d1 + d2));
      return;
    }
    if (a.t === 'buy') {
      var idx = s.pending ? s.pending.cell : -1;
      if (idx < 0) return;
      var price = CELLS[idx].price;
      if (a.ok && p.money >= price) {
        p.money -= price;
        p.props[idx] = 0;
        log(s, p.name + ' ' + CELLS[idx].name + ' 구매 (' + price + '만)');
      } else {
        log(s, p.name + ' ' + CELLS[idx].name + ' 구매 포기');
      }
      s.pending = null;
      s.phase = 'end';
      return;
    }
    if (a.t === 'build') {
      var bi = s.pending ? s.pending.cell : -1;
      if (bi < 0) return;
      var level = Number(a.level) || 0;
      if (level > 0) {
        var cost = buildCost(bi, level);
        if (p.money >= cost && (p.props[bi] || 0) === level - 1) {
          p.money -= cost;
          p.props[bi] = level;
          log(s, p.name + ' ' + CELLS[bi].name + ' → ' + BUILD_NAME[level] + ' (' + cost + '만)');
        }
      } else {
        log(s, p.name + ' ' + CELLS[bi].name + ' 건설 보류');
      }
      s.pending = null;
      s.phase = 'end';
      return;
    }
    if (a.t === 'island') {
      if (a.pay && p.money >= ISLAND_FEE) {
        p.money -= ISLAND_FEE;
        p.island = 0;
        s.fund += ISLAND_FEE;
        log(s, p.name + ' ' + ISLAND_FEE + '만 내고 무인도 탈출');
        s.phase = 'ready';
        return;
      }
      p.island = Math.max(0, p.island - 1);
      log(s, p.name + ' 무인도 대기 (남은 ' + p.island + '턴)');
      s.phase = 'end';
      return;
    }
  }

  /* ══════════════ AI ══════════════ */
  function aiAction(s, pi) {
    var p = s.players[pi];
    if (s.phase === 'ready') return { t: 'roll' };
    if (s.phase === 'buy') {
      var price = CELLS[s.pending.cell].price;
      var want = p.money - price >= 22 || (p.money >= price && Math.random() < 0.55);
      return { t: 'buy', ok: want };
    }
    if (s.phase === 'build') {
      var ci = s.pending.cell;
      var lv = (p.props[ci] || 0) + 1;
      var cost = buildCost(ci, lv);
      if (lv <= 3 && p.money - cost >= 25) return { t: 'build', level: lv };
      return { t: 'build', level: 0 };
    }
    if (s.phase === 'island') {
      if (p.money >= 45) return { t: 'island', pay: true };
      return { t: 'island', pay: false };
    }
    return null;
  }

  /* ══════════════ 공개/비밀 ══════════════ */
  function pub(s) {
    return {
      players: s.players.map(function (p, i) {
        return {
          name: p.name, isAI: p.isAI, money: p.money, pos: p.pos, island: p.island,
          out: p.out, color: p.color, props: p.props,
          char: p.char ? { initial: p.char.initial, hue: p.char.hue } : null
        };
      }),
      turn: s.turn, phase: s.phase, dice: s.dice, steps: s.steps,
      pending: s.pending, fund: s.fund, round: s.round, maxRound: MAX_ROUND,
      log: s.log, winner: s.winner, hop: s.hop, myWin: s.myWin, lastRoll: s.lastRoll,
      stats: (function () { var d = CG.store.read().bluemarble; return { wins: d.wins || 0, losses: d.losses || 0 }; })(),
      cells: CELLS.map(function (c, i) {
        var own = ownerOf(s, i);
        return { i: i, t: c.t, name: c.name, price: c.price || 0, grp: c.grp || '', owner: own, level: own >= 0 ? (s.players[own].props[i] || 0) : 0, toll: c.t === 'city' ? tollOf(i, own >= 0 ? (s.players[own].props[i] || 0) : 0) : 0 };
      })
    };
  }
  function priv(s, pi) { return { me: pi }; }

  /* ══════════════ 화면 ══════════════ */
  function view(p, my, me) {
    if (!p) return '';
    var cur = p.players[p.turn] || p.players[0];
    var html = '<div class="bm-view">';

    html += '<div class="lr-head">' +
      '<span class="lr-topic">라운드 <b>' + p.round + '</b>/' + p.maxRound + '</span>' +
      '<span class="lr-phase">' + phaseLabel(p.phase) + '</span>' +
      '<span class="lr-stat">' + p.stats.wins + '승 ' + p.stats.losses + '패</span></div>';

    html += '<div class="bm-players">' + p.players.map(function (pl, i) {
      return '<div class="bm-pl' + (i === p.turn ? ' is-turn' : '') + (pl.out ? ' is-out' : '') + (i === me ? ' is-me' : '') + '">' +
        '<span class="bm-dot" style="background:' + pl.color + '"></span>' +
        '<span class="bm-nm">' + CG.esc(pl.name) + (i === me ? ' (나)' : '') + '</span>' +
        '<b class="bm-money">' + CG.fmt(pl.money) + '만</b>' +
        '<span class="bm-prop">' + propCount(pl) + '곳</span>' +
        (pl.island ? '<span class="bm-island">무인도 ' + pl.island + '</span>' : '') +
        (pl.out ? '<span class="bm-out">파산</span>' : '') +
        '</div>';
    }).join('') + '</div>';

    /* 보드 */
    html += '<div class="bm-board-wrap"><div class="bm-board">';
    p.cells.forEach(function (c) {
      var pos = cellPos(c.i);
      var cls = 'bm-cell bm-' + c.t + (c.grp ? ' grp-' + c.grp : '');
      if (c.t === 'city' && c.owner >= 0) cls += ' owned';
      var style = 'grid-row:' + pos[0] + ';grid-column:' + pos[1] + ';';
      if (c.t === 'city' && c.owner >= 0) style += '--oc:' + p.players[c.owner].color + ';';
      var tokens = '';
      p.players.forEach(function (pl, i) {
        if (pl.pos === c.i && !pl.out) {
          tokens += '<i class="bm-token' + (p.hop === i && p.phase === 'moving' ? ' pop' : '') + '" style="background:' + pl.color + '"></i>';
        }
      });
      html += '<div class="' + cls + '" style="' + style + '">' +
        '<span class="bm-cn">' + CG.esc(c.name) + '</span>' +
        (c.t === 'city'
          ? '<span class="bm-cp">' + (c.owner >= 0 ? (c.level ? BUILD_NAME[c.level] + ' ' : '') + c.toll + '만' : c.price + '만') + '</span>'
          : '') +
        (c.t === 'chance' ? '<span class="bm-ce">🔑</span>' : '') +
        (c.t === 'island' ? '<span class="bm-ce">🏝️</span>' : '') +
        (c.t === 'fund' ? '<span class="bm-ce">🏦</span>' : '') +
        (c.t === 'travel' ? '<span class="bm-ce">🚀</span>' : '') +
        (c.t === 'start' ? '<span class="bm-ce">🚩</span>' : '') +
        '<span class="bm-tokens">' + tokens + '</span>' +
        '</div>';
    });
    html += '<div class="bm-center">' +
      '<div class="bm-dice">' +
        '<span class="bm-die' + (p.phase === 'rolling' ? ' rolling' : '') + '">' + diceFace(p.dice[0]) + '</span>' +
        '<span class="bm-die' + (p.phase === 'rolling' ? ' rolling' : '') + '">' + diceFace(p.dice[1]) + '</span>' +
      '</div>' +
      '<div class="bm-turnbar">' + (p.turn === me ? '<b>내 차례</b>' : '<b>' + CG.esc(cur.name) + '</b>님 차례') + '</div>' +
      '<div class="bm-fund">사회복지기금 ' + CG.fmt(p.fund) + '만</div>' +
      '</div>';
    html += '</div></div>';

    /* 결정 패널 */
    html += '<div class="bm-console">';
    if (p.phase === 'over') {
      var rows = p.players.map(function (pl) {
        return '<div class="gk-r-row' + (p.players.indexOf(pl) === me ? ' me' : '') + '">' +
          '<span class="k">' + CG.esc(pl.name) + (pl.out ? ' (파산)' : '') + '</span>' +
          '<span class="v">' + CG.fmt(totalAssetOf(pl)) + '만</span></div>';
      }).join('');
      html += GK.resultOverlay(p.myWin, p.myWin ? '승리!' : '패배',
        '최종 자산 1위 · ' + (p.winner >= 0 ? CG.esc(p.players[p.winner].name) : '없음'),
        rows,
        '<button class="btn btn-gold" data-restart="1">다시 하기</button><button class="btn" data-view="lobby">로비로</button>');
    } else if (p.turn !== me) {
      html += GK.turnBar('<b>' + CG.esc(cur.name) + '</b>님이 주사위를 굴리는 중…', false);
    } else if (p.phase === 'ready') {
      html += '<button class="btn btn-gold bm-roll" data-act=\'{"t":"roll"}\'>🎲 주사위 굴리기</button>';
      if (!p.lastRoll || p.lastRoll.pi !== me) html += '<span class="bm-note">두 개의 주사위로 이동합니다</span>';
    } else if (p.phase === 'rolling' || p.phase === 'moving') {
      html += GK.turnBar('이동 중… ' + (p.dice[0] + p.dice[1]) + '칸', true);
    } else if (p.phase === 'buy') {
      var bc = CELLS[p.pending.cell];
      var afford = p.players[me].money >= bc.price;
      html += '<div class="bm-decision"><b>' + CG.esc(bc.name) + '</b> <span>' + bc.price + '만 · 통행료 ' + tollOf(p.pending.cell, 0) + '만</span>' +
        '<div class="bm-dec-btns">' +
        '<button class="btn btn-gold" data-act=\'{"t":"buy","ok":true}\'' + (afford ? '' : ' disabled') + '>구매 (' + bc.price + '만)</button>' +
        '<button class="btn" data-act=\'{"t":"buy","ok":false}\'>건너뛰기</button></div></div>';
    } else if (p.phase === 'build') {
      var bcl = CELLS[p.pending.cell];
      var lv = (p.players[me].props[p.pending.cell] || 0);
      var nextLv = lv + 1;
      var cost = buildCost(p.pending.cell, nextLv);
      html += '<div class="bm-decision"><b>' + CG.esc(bcl.name) + '</b> <span>내 땅 · ' + (BUILD_NAME[lv] || '땅') + '</span>' +
        '<div class="bm-dec-btns">' +
        '<button class="btn btn-gold" data-act=\'{"t":"build","level":' + nextLv + '}\'' + (p.players[me].money >= cost ? '' : ' disabled') + '>' +
        BUILD_NAME[nextLv] + ' 건설 (' + cost + '만)</button>' +
        '<button class="btn" data-act=\'{"t":"build","level":0}\'>그만</button></div></div>';
    } else if (p.phase === 'island') {
      html += '<div class="bm-decision"><b>무인도</b> <span>남은 ' + p.players[me].island + '턴</span>' +
        '<div class="bm-dec-btns">' +
        '<button class="btn btn-gold" data-act=\'{"t":"island","pay":true}\'' + (p.players[me].money >= ISLAND_FEE ? '' : ' disabled') + '>' + ISLAND_FEE + '만 내고 탈출</button>' +
        '<button class="btn" data-act=\'{"t":"island","pay":false}\'>기다리기</button></div></div>';
    }
    html += '</div>';

    html += '<div class="bm-log">' + (p.log || []).slice(-4).map(function (t) { return '<span>' + CG.esc(t) + '</span>'; }).join('') + '</div>';
    html += '</div>';
    return html;
  }

  function totalAssetOf(pl) {
    var sum = pl.money;
    Object.keys(pl.props || {}).forEach(function (k) { sum += CELLS[Number(k)].price || 0; });
    return sum;
  }

  function diceFace(n) {
    var map = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
    var on = map[n] || [];
    var out = '';
    for (var i = 0; i < 9; i++) out += '<i' + (on.indexOf(i) >= 0 ? ' class="on"' : '') + '></i>';
    return out;
  }

  function phaseLabel(ph) {
    return ({
      ready: '주사위 대기', rolling: '주사위 굴리는 중', moving: '이동 중',
      land: '도착', buy: '땅 구매', build: '건설', island: '무인도', end: '턴 종료', over: '결과'
    })[ph] || '';
  }

  window.BlueMarble = {
    id: 'bluemarble',
    title: '부루마블',
    players: { min: 2, max: 4, def: 3 },
    newGame: newGame,
    advance: advance,
    apply: apply,
    canAct: canAct,
    aiAction: aiAction,
    pub: pub,
    priv: priv,
    view: view,
    CELLS: CELLS
  };
})();
