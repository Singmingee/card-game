/* 라이어 게임 — AI 대전(3~6인) · 온라인(3~8인 공용 엔진) */
(function () {
  'use strict';
  var CG = window.CG;
  var GK = window.GK;

  /* ══════════════ 제시어 사전 ══════════════ */
  var TOPICS = {
    '음식': [
      { w: '김치찌개', h: ['매콤한 국물 요리예요', '밥이랑 같이 먹어요', '돼지고기가 들어가요'] },
      { w: '떡볶이', h: ['분식집 대표 메뉴예요', '매콤달콤해요', '길쭉한 게 들어가요'] },
      { w: '삼겹살', h: ['불판에 구워 먹어요', '상추에 싸 먹어요', '회식 단골이에요'] },
      { w: '짜장면', h: ['검은 소스가 올라가요', '중국집에서 시켜요', '후루룩 먹어요'] },
      { w: '치킨', h: ['시켜 먹는 게 국룰이에요', '바삭해요', '야식 대표예요'] },
      { w: '김밥', h: ['한 줄로 말아요', '소풍 갈 때 싸 가요', '단무지가 들어가요'] }
    ],
    '동물': [
      { w: '코끼리', h: ['덩치가 아주 커요', '코가 길어요', '아프리카에 살아요'] },
      { w: '펭귄', h: ['남극에 살아요', '걸음이 뒤뚱뒤뚱해요', '헤엄을 잘 쳐요'] },
      { w: '고양이', h: ['집에서 많이 키워요', '야옹 하고 울어요', '혀가 까끌까끌해요'] },
      { w: '독수리', h: ['하늘 높이 날아요', '눈이 아주 매서워요', '발톱이 날카로워요'] },
      { w: '돌고래', h: ['물에서 살아요', '똑똑한 편이에요', '점프하는 걸 좋아해요'] },
      { w: '다람쥐', h: ['도토리를 모아요', '나무를 잘 타요', '꼬리가 풍성해요'] }
    ],
    '직업': [
      { w: '소방관', h: ['불을 끄러 가요', '빨간 차를 타고 가요', '위험한 일이 많아요'] },
      { w: '요리사', h: ['앞치마를 두르고 일해요', '칼을 자주 써요', '맛으로 평가받아요'] },
      { w: '교사', h: ['많은 사람 앞에서 이야기해요', '칠판을 써요', '시험지를 냅니다'] },
      { w: '의사', h: ['흰 옷을 입어요', '사람을 살려요', '오래 공부해야 해요'] },
      { w: '탐정', h: ['단서를 찾아다녀요', '비밀을 캐내요', '눈치가 빨라야 해요'] },
      { w: '가수', h: ['마이크를 잡아요', '무대에 올라요', '목소리로 승부해요'] }
    ],
    '장소': [
      { w: '놀이공원', h: ['사람이 아주 많아요', '줄을 오래 서요', '소리를 지르게 돼요'] },
      { w: '도서관', h: ['조용해야 해요', '책이 가득해요', '공부하는 사람이 많아요'] },
      { w: '해수욕장', h: ['여름에 붐벼요', '모래가 있어요', '선크림이 필요해요'] },
      { w: '공항', h: ['가방을 많이 봐요', '기다림이 길어요', '여권이 필요해요'] },
      { w: '시장', h: ['흥정을 하기도 해요', '먹을 게 많아요', '아침부터 붐벼요'] },
      { w: '찜질방', h: ['가운을 입어요', '땀이 나요', '식혜가 생각나요'] }
    ],
    '영화': [
      { w: '겨울왕국', h: ['노래가 유명해요', '아이들이 좋아해요', '얼음이 나와요'] },
      { w: '기생충', h: ['계단이 자주 나와요', '반전이 있어요', '상을 받았어요'] },
      { w: '타이타닉', h: ['배가 배경이에요', '슬픈 결말이에요', '아주 유명한 장면이 있어요'] },
      { w: '해리포터', h: ['마법이 나와요', '학교가 배경이에요', '시리즈가 길어요'] },
      { w: '어벤져스', h: ['여럿이 모여요', '싸움이 많아요', '히어로가 나와요'] },
      { w: '오징어 게임', h: ['규칙이 무서워요', '초록 옷이 나와요', '탈을 쓴 사람이 있어요'] }
    ],
    '스포츠': [
      { w: '축구', h: ['발로 해요', '골대가 있어요', '11명이 한 팀이에요'] },
      { w: '야구', h: ['공이 작고 단단해요', '9회까지 해요', '방망이를 써요'] },
      { w: '농구', h: ['손으로 해요', '골대가 높아요', '키가 크면 유리해요'] },
      { w: '수영', h: ['물에서 해요', '숨을 참아요', '팔을 크게 저어요'] },
      { w: '골프', h: ['작은 공을 쳐요', '필드가 넓어요', '클럽을 써요'] },
      { w: '배드민턴', h: ['라켓을 써요', '셔틀이 날아다녀요', '실내에서도 해요'] }
    ]
  };
  var TOPIC_NAMES = Object.keys(TOPICS);
  var VAGUE = [
    '다들 아실 만한 거예요', '좀 애매하네요', '자주 접하는 편이에요',
    '설명하기 어렵네요', '느낌은 아는데요', '그럭저럭 익숙해요',
    '한 번쯤 겪어봤을 거예요', '딱 떠오르진 않네요'
  ];

  function pickTopic() { return CG.rand(TOPIC_NAMES); }
  function entryOf(topic, word) {
    var list = TOPICS[topic] || [];
    for (var i = 0; i < list.length; i++) if (list[i].w === word) return list[i];
    return null;
  }
  function shuffleIdx(n) {
    var a = [];
    for (var i = 0; i < n; i++) a.push(i);
    return CG.shuffle(a);
  }
  function shuffleArr(a) { return CG.shuffle(a.slice()); }

  var foolMode = false;

  /* ══════════════ 새 게임 ══════════════ */
  function newGame(players) {
    var topic = pickTopic();
    var pool = TOPICS[topic];
    var entry = CG.rand(pool);
    var n = players.length;
    var order = shuffleIdx(n);
    var liarIdx = order[0];
    var foolIdx = (foolMode && n >= 4) ? order[1] : -1;
    var decoy = null;
    if (foolIdx >= 0) {
      var others = pool.filter(function (x) { return x.w !== entry.w; });
      decoy = CG.rand(others);
    }
    var ps = players.map(function (p, i) {
      return {
        name: p.name, isAI: !!p.isAI, char: p.char || null,
        role: i === liarIdx ? 'liar' : (i === foolIdx ? 'fool' : 'citizen'),
        checked: false
      };
    });
    var start = Math.floor(Math.random() * n);
    var hintOrder = [];
    for (var k = 0; k < n; k++) hintOrder.push((start + k) % n);

    return {
      players: ps,
      topic: topic,
      word: entry.w,
      decoy: decoy ? decoy.w : null,
      phase: 'reveal',
      revealOrder: shuffleIdx(n).slice(),
      revealIdx: 0,
      order: hintOrder,
      hintTurn: 0,
      hints: [],
      voteOrder: shuffleIdx(n),
      voteTurn: 0,
      ballots: [],
      tally: null,
      guess: null,
      liarIdx: liarIdx,
      foolIdx: foolIdx,
      winner: null,
      myWin: null,
      log: []
    };
  }

  function alivePlayers(s) { return s.players; }
  function nameOf(s, i) { return s.players[i].name; }

  function toGuessOptions(s) {
    var pool = TOPICS[s.topic] || [];
    var others = pool.filter(function (x) { return x.w !== s.word; });
    shuffleArr(others);
    var opts = [s.word].concat(others.slice(0, 3).map(function (x) { return x.w; }));
    return shuffleArr(opts);
  }

  /* ══════════════ 진행 ══════════════ */
  function advance(s) {
    while (true) {
      if (s.phase === 'reveal') {
        while (s.revealIdx < s.players.length && s.players[s.revealOrder[s.revealIdx]].checked) {
          s.revealIdx++;
        }
        if (s.revealIdx >= s.players.length) { s.phase = 'hint'; continue; }
        var rp = s.revealOrder[s.revealIdx];
        if (s.players[rp].isAI) return { wait: 'ai', who: rp, delay: 640 };
        return { wait: 'human', who: rp };
      }
      if (s.phase === 'hint') {
        if (s.hintTurn >= s.order.length) { s.phase = 'vote'; continue; }
        var hp = s.order[s.hintTurn];
        if (s.players[hp].isAI) return { wait: 'ai', who: hp, delay: 1150 };
        return { wait: 'human', who: hp };
      }
      if (s.phase === 'vote') {
        if (s.voteTurn >= s.voteOrder.length) { s.phase = 'tally'; continue; }
        var vp = s.voteOrder[s.voteTurn];
        if (s.players[vp].isAI) return { wait: 'ai', who: vp, delay: 900 };
        return { wait: 'human', who: vp };
      }
      if (s.phase === 'tally') {
        var count = {};
        s.ballots.forEach(function (b) { count[b.target] = (count[b.target] || 0) + 1; });
        var max = 0, top = [];
        Object.keys(count).forEach(function (k) {
          var v = count[k];
          if (v > max) { max = v; top = [Number(k)]; }
          else if (v === max) top.push(Number(k));
        });
        s.tally = { count: count, max: max, top: top };
        var caught = max > 0 && top.length === 1 && top[0] === s.liarIdx;
        s.log.push('득표 결과 · ' + top.map(function (i) { return nameOf(s, i); }).join(', ') + ' (' + max + '표)');
        if (caught) {
          s.log.push('라이어가 지목됐습니다! 마지막 역전 찬스.');
          s.guess = { options: toGuessOptions(s), pick: null };
          s.phase = 'guess';
          continue;
        }
        s.log.push('라이어를 지목하지 못했습니다.');
        finish(s, 'citizen');
        return { wait: 'end' };
      }
      if (s.phase === 'guess') {
        if (s.guess.pick != null) { finish(s, s.guess.pick === s.word ? 'liar' : 'citizen'); return { wait: 'end' }; }
        if (s.players[s.liarIdx].isAI) return { wait: 'ai', who: s.liarIdx, delay: 2100 };
        return { wait: 'human', who: s.liarIdx };
      }
      return { wait: 'end' };
    }
  }

  function finish(s, winner) {
    s.winner = winner;
    s.phase = 'over';
    var me = s.players[0];
    var myWin = (me.role === 'liar') ? winner === 'liar' : winner === 'citizen';
    if (me.role === 'fool') myWin = winner === 'citizen';
    s.myWin = myWin;
    s.log.push(winner === 'liar' ? '라이어 승리!' : '시민 승리!');
    var d = CG.store.read().liar;
    d.games = (d.games || 0) + 1;
    if (myWin) d.wins = (d.wins || 0) + 1;
    else d.losses = (d.losses || 0) + 1;
    if (me.role === 'liar') {
      if (winner === 'liar') d.liarWins = (d.liarWins || 0) + 1;
      else d.liarLoss = (d.liarLoss || 0) + 1;
    }
    CG.store.write();
    if (typeof CG.onStatsChange === 'function') CG.onStatsChange();
  }

  /* ══════════════ 액션 ══════════════ */
  function canAct(s, pi, a) {
    if (!a || !a.t) return false;
    if (s.phase === 'over') return false;
    if (a.t === 'reveal') return s.phase === 'reveal' && s.revealOrder[s.revealIdx] === pi;
    if (a.t === 'hint') return s.phase === 'hint' && s.order[s.hintTurn] === pi;
    if (a.t === 'vote') return s.phase === 'vote' && s.voteOrder[s.voteTurn] === pi;
    if (a.t === 'guess') return s.phase === 'guess' && s.liarIdx === pi;
    return false;
  }

  function apply(s, pi, a) {
    if (a.t === 'reveal') {
      s.players[pi].checked = true;
      while (s.revealIdx < s.players.length && s.players[s.revealOrder[s.revealIdx]].checked) s.revealIdx++;
      return;
    }
    if (a.t === 'hint') {
      var text = String(a.text || '').trim().slice(0, 40);
      if (!text) return;
      s.hints.push({ pi: pi, text: text });
      s.log.push(nameOf(s, pi) + ': ' + text);
      s.hintTurn++;
      return;
    }
    if (a.t === 'vote') {
      var target = Number(a.target);
      if (isNaN(target) || target === pi || !s.players[target]) return;
      var dup = s.ballots.some(function (b) { return b.voter === pi; });
      if (dup) return;
      s.ballots.push({ voter: pi, target: target });
      s.voteTurn++;
      return;
    }
    if (a.t === 'guess') {
      if (s.guess) s.guess.pick = String(a.word || '');
      return;
    }
  }

  /* ══════════════ AI ══════════════ */
  function aiAction(s, pi) {
    if (s.phase === 'reveal') return { t: 'reveal' };
    if (s.phase === 'hint') {
      var p = s.players[pi];
      var text;
      if (p.role === 'liar') {
        text = CG.rand(VAGUE);
        if (Math.random() < 0.35) text = s.topic + ' 쪽인 것 같아요';
      } else if (p.role === 'fool') {
        var fe = entryOf(s.topic, s.decoy);
        text = fe ? fe.h[Math.floor(Math.random() * fe.h.length)] : CG.rand(VAGUE);
      } else {
        var e = entryOf(s.topic, s.word);
        text = e ? e.h[(pi + s.hintTurn) % e.h.length] : CG.rand(VAGUE);
        var variants = ['음, ', '그건요, ', '제 생각엔 ', ''];
        text = CG.rand(variants) + text;
      }
      return { t: 'hint', text: text.slice(0, 40) };
    }
    if (s.phase === 'vote') {
      var cand = [];
      for (var i = 0; i < s.players.length; i++) if (i !== pi) cand.push(i);
      var target;
      if (Math.random() < 0.42) {
        target = s.liarIdx !== pi ? s.liarIdx : CG.rand(cand);
      } else {
        target = CG.rand(cand);
      }
      return { t: 'vote', target: target };
    }
    if (s.phase === 'guess') {
      var right = Math.random() < 0.35;
      var opts = s.guess.options;
      return { t: 'guess', word: right ? s.word : opts.filter(function (w) { return w !== s.word; })[0] };
    }
    return null;
  }

  /* ══════════════ 공개/비밀 ══════════════ */
  function pub(s) {
    var showRoles = s.phase === 'over';
    return {
      players: s.players.map(function (p, i) {
        return {
          name: p.name, isAI: p.isAI, checked: p.checked,
          role: showRoles ? p.role : null,
          char: p.char ? { initial: p.char.initial, name: p.char.name, hue: p.char.hue } : null
        };
      }),
      topic: s.topic,
      phase: s.phase,
      revealIdx: s.revealIdx,
      revealOrder: s.revealOrder,
      hintTurn: s.hintTurn,
      order: s.order,
      hints: s.hints,
      voteTurn: s.voteTurn,
      voteOrder: s.voteOrder,
      ballots: (s.phase === 'tally' || s.phase === 'guess' || s.phase === 'over') ? s.ballots : [],
      votedBy: s.ballots.map(function (b) { return b.voter; }),
      tally: s.tally,
      guess: s.guess ? { options: s.guess.options, pick: s.guess.pick } : null,
      liarIdx: (s.phase === 'over') ? s.liarIdx : -1,
      word: (s.phase === 'over' || s.phase === 'guess') ? s.word : null,
      winner: s.winner,
      myWin: s.myWin,
      stats: (function () { var d = CG.store.read().liar; return { wins: d.wins || 0, losses: d.losses || 0, games: d.games || 0 }; })()
    };
  }

  function priv(s, pi) {
    var p = s.players[pi];
    if (!p) return null;
    return {
      role: p.role,
      word: p.role === 'liar' ? null : (p.role === 'fool' ? s.decoy : s.word),
      isLiar: p.role === 'liar'
    };
  }

  /* ══════════════ 화면 ══════════════ */
  function roleWord(priv) {
    if (!priv) return '';
    if (priv.role === 'liar') return '라이어';
    if (priv.role === 'fool') return '바보';
    return '시민';
  }

  function view(p, my, me) {
    if (!p) return '';
    var mine = p.players[me] || p.players[0];
    var phase = p.phase;
    var html = '<div class="lr-view">';

    html += '<div class="lr-head">' +
      '<span class="lr-topic">주제 · <b>' + CG.esc(p.topic) + '</b></span>' +
      '<span class="lr-phase">' + phaseLabel(phase) + '</span>' +
      '<span class="lr-stat">' + p.stats.wins + '승 ' + p.stats.losses + '패</span>' +
      '</div>';

    html += '<div class="lr-players">' + p.players.map(function (pl, i) {
      var cls = 'lr-pl';
      if (i === me) cls += ' is-me';
      if (phase === 'hint' && p.order[p.hintTurn] === i) cls += ' is-turn';
      if (phase === 'vote' && p.voteOrder[p.voteTurn] === i) cls += ' is-turn';
      var tag = '';
      if (p.votedBy.indexOf(i) >= 0) tag = '<span class="lr-tag ok">투표함</span>';
      else if (phase === 'reveal' && !pl.checked) tag = '<span class="lr-tag">대기</span>';
      else if (pl.checked) tag = '<span class="lr-tag ok">확인</span>';
      var role = pl.role ? '<span class="lr-role ' + pl.role + '">' + ({ liar: '라이어', fool: '바보', citizen: '시민' })[pl.role] + '</span>' : '';
      return '<div class="' + cls + '">' + GK.avatar(pl.name, pl.char ? { initial: pl.char.initial, hue: pl.char.hue } : null) +
        '<span class="lr-nm">' + CG.esc(i === me ? pl.name + ' (나)' : pl.name) + '</span>' + tag + role + '</div>';
    }).join('') + '</div>';

    /* 단계별 본문 */
    if (phase === 'reveal') {
      var myTurn = p.revealOrder[p.revealIdx] === me;
      var flipped = mine.checked;
      html += '<div class="lr-stage">' +
        '<div class="lr-card-wrap">' +
          '<div class="lr-card' + (flipped ? ' is-flipped' : '') + '"' + (myTurn && !flipped ? ' data-act=\'{"t":"reveal"}\'' : '') + '>' +
            '<div class="lr-face back"><span class="lr-card-mark">?</span><small>탭해서 확인</small></div>' +
            '<div class="lr-face front ' + (my ? my.role : 'citizen') + '">' +
              '<small>당신의 역할</small>' +
              '<b>' + (my ? roleWord(my) : '시민') + '</b>' +
              (my && my.role === 'liar'
                ? '<em>당신은 라이어입니다</em><span class="lr-hint-word">제시어를 모릅니다 · 남의 말을 잘 들어보세요</span>'
                : '<em>' + CG.esc(my ? my.word : '') + '</em><span class="lr-hint-word">이 단어를 들키지 않게 설명하세요</span>') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<p class="lr-tip">' + (myTurn && !flipped ? '내 역할 카드를 눌러 확인하세요.' : '다른 참가자가 카드를 확인하는 중…') + '</p>' +
        '</div>';
    } else if (phase === 'hint') {
      var turnPi = p.order[p.hintTurn];
      var turnName = p.players[turnPi] ? p.players[turnPi].name : '';
      var said = {};
      p.hints.forEach(function (h) { said[h.pi] = h.text; });
      html += '<div class="lr-stage lr-hints-stage">' +
        '<div class="lr-hints-title">한 줄 힌트 · ' + CG.esc(turnPi === me ? '내 차례' : turnName + '님 차례') + '</div>' +
        '<div class="lr-hints">' + p.order.map(function (pi, k) {
          var pl = p.players[pi] || {};
          var done = said[pi] != null;
          var now = pi === turnPi;
          return '<div class="lr-hint' + (pi === me ? ' me' : '') + (now ? ' now' : '') + (done ? '' : ' pending') + '">' +
            '<span class="lr-hn">' + (k + 1) + '. ' + CG.esc(pi === me ? '나' : pl.name) + '</span>' +
            '<span class="lr-ht">' + (done ? CG.esc(said[pi]) : (now ? '<em class="lr-thinking-in">말하는 중…</em>' : '<em class="lr-wait">…</em>')) + '</span></div>';
        }).join('') + '</div>' +
        (turnPi === me
          ? '<form class="lr-form" id="lrForm"><input type="text" id="lrInput" maxlength="40" placeholder="제시어를 직접 말하지 말고 한 줄로 설명하세요" autocomplete="off" />' +
            '<button class="btn btn-gold" type="submit">말하기</button></form>'
          : '<div class="gk-turnbar mine"><b>' + CG.esc(turnName) + '</b>님이 힌트를 말하는 중…</div>') +
        '</div>';
    } else if (phase === 'vote') {
      var voter = p.voteOrder[p.voteTurn];
      var myTurnVote = voter === me;
      html += '<div class="lr-stage">' +
        '<div class="gk-turnbar' + (myTurnVote ? ' mine' : '') + '">' +
          (myTurnVote ? '라이어라고 생각하는 사람을 지목하세요' : '<b>' + CG.esc(p.players[voter] ? p.players[voter].name : '') + '</b>님이 지목하는 중…') +
        '</div>' +
        '<div class="lr-vote-grid">' + p.players.map(function (pl, i) {
          if (i === me) return '';
          var done = p.votedBy.indexOf(voter) >= 0;
          var dis = myTurnVote ? '' : ' disabled';
          return '<button class="lr-vote-btn' + dis + '" data-act=\'{"t":"vote","target":' + i + '}\'' + dis + '>' +
            GK.avatar(pl.name, pl.char ? { initial: pl.char.initial, hue: pl.char.hue } : null) +
            '<span>' + CG.esc(pl.name) + '</span></button>';
        }).join('') + '</div>' +
        '<div class="lr-hints small">' + p.hints.map(function (h) {
          return '<div class="lr-hint"><span class="lr-hn">' + CG.esc(p.players[h.pi] ? p.players[h.pi].name : '') + '</span>' +
            '<span class="lr-ht">' + CG.esc(h.text) + '</span></div>';
        }).join('') + '</div>' +
        '</div>';
    } else if (phase === 'tally') {
      html += '<div class="lr-stage"><div class="lr-tally">' + tallyHTML(p) + '</div></div>';
    } else if (phase === 'guess') {
      var liarName = p.players[p.liarIdx >= 0 ? p.liarIdx : 0] ? '' : '';
      var myTurnGuess = false;
      if (p.guess) myTurnGuess = false;
      html += '<div class="lr-stage"><div class="gk-turnbar mine">라이어가 지목됐습니다! 마지막 역전 찬스 — 제시어 맞히기</div>' +
        '<div class="lr-tally">' + tallyHTML(p) + '</div>' +
        '<div class="lr-guess">';
      if (p.guess && p.guess.pick == null && my && my.role === 'liar') {
        html += '<p class="lr-tip">당신이 라이어입니다. 진짜 제시어를 고르세요.</p>' +
          '<div class="lr-guess-grid">' + p.guess.options.map(function (w) {
            return '<button class="lr-guess-btn" data-act=\'{"t":"guess","word":' + JSON.stringify(w) + '}\'>' + CG.esc(w) + '</button>';
          }).join('') + '</div>';
      } else if (p.guess && p.guess.pick != null) {
        html += '<p class="lr-tip">라이어의 선택: <b>' + CG.esc(p.guess.pick) + '</b></p>';
      } else {
        html += '<p class="lr-tip">라이어가 제시어를 고르는 중…</p><div class="lr-thinking"><i></i><i></i><i></i></div>';
      }
      html += '</div></div>';
    } else if (phase === 'over') {
      var win = p.myWin;
      var rows = p.players.map(function (pl, i) {
        return '<div class="gk-r-row' + (i === me ? ' me' : '') + '">' +
          '<span class="k">' + CG.esc(pl.name) + '</span>' +
          '<span class="v">' + ({ liar: '라이어', fool: '바보', citizen: '시민' })[pl.role] + '</span></div>';
      }).join('');
      var actions = '<button class="btn btn-gold" data-restart="1">다시 하기</button>' +
        '<button class="btn" data-view="lobby">로비로</button>';
      html += '<div class="lr-stage">' +
        GK.resultOverlay(win, win ? '승리!' : '패배',
          '제시어는 “' + CG.esc(p.word) + '” · ' + (p.winner === 'liar' ? '라이어 승리' : '시민 승리'),
          rows, actions) +
        '</div>';
    }

    if (p.phase === 'over') {
      html += '<div class="lr-log">' + (p.hints.length ? p.hints.map(function (h) {
        return '<span>' + CG.esc(p.players[h.pi] ? p.players[h.pi].name : '') + ': ' + CG.esc(h.text) + '</span>';
      }).join('') : '') + '</div>';
    }
    html += '</div>';
    return html;
  }

  function tallyHTML(p) {
    if (!p.tally) return '';
    var rows = p.players.map(function (pl, i) {
      var c = p.tally.count[i] || 0;
      var pct = p.tally.max ? Math.round(c / p.tally.max * 100) : 0;
      return '<div class="lr-tally-row' + (c && c === p.tally.max ? ' top' : '') + '">' +
        '<span class="n">' + CG.esc(pl.name) + '</span>' +
        '<span class="bar"><i style="width:' + pct + '%"></i></span>' +
        '<span class="c">' + c + '표</span></div>';
    }).join('');
    return rows;
  }

  function phaseLabel(ph) {
    return ({
      reveal: '역할 카드 확인', hint: '한 줄 힌트', vote: '라이어 지목 투표',
      tally: '득표 집계', guess: '라이어 역전 찬스', over: '결과'
    })[ph] || '';
  }

  function afterRender(root, api) {
    var form = root.querySelector('#lrForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var inp = root.querySelector('#lrInput');
        var v = inp ? inp.value.trim() : '';
        if (!v) return;
        api.act({ t: 'hint', text: v });
      });
      var inp = root.querySelector('#lrInput');
      if (inp) setTimeout(function () { try { inp.focus({ preventScroll: true }); } catch (e) {} }, 30);
    }
  }

  window.Liar = {
    id: 'liar',
    title: '라이어 게임',
    players: { min: 3, max: 8, def: 4 },
    newGame: newGame,
    advance: advance,
    apply: apply,
    canAct: canAct,
    aiAction: aiAction,
    pub: pub,
    priv: priv,
    view: view,
    afterRender: afterRender,
    setFoolMode: function (v) { foolMode = !!v; },
    foolMode: function () { return foolMode; }
  };
})();
