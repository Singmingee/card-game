/* 카드 라운지 — 라우팅 · 규칙 모달 · 로비 요약 */
(function () {
  'use strict';
  var CG = window.CG;

  var tabs = document.querySelectorAll('[data-view]');
  var views = {
    lobby: document.getElementById('view-lobby'),
    onecard: document.getElementById('view-onecard'),
    blackjack: document.getElementById('view-blackjack')
  };
  var current = 'lobby';

  function show(name) {
    if (!views[name]) name = 'lobby';
    current = name;

    for (var key in views) {
      if (views[key]) views[key].classList.toggle('is-active', key === name);
    }
    var tabEls = document.querySelectorAll('.tab');
    for (var i = 0; i < tabEls.length; i++) {
      tabEls[i].classList.toggle('is-active', tabEls[i].getAttribute('data-view') === name);
    }
    window.scrollTo({ top: 0, behavior: 'instant' in document.documentElement.style ? 'instant' : 'auto' });

    if (name === 'onecard' && window.OneCard) window.OneCard.onShow();
    if (name === 'blackjack' && window.Blackjack) window.Blackjack.onShow();
    if (name === 'lobby') updateLobby();
  }

  tabs.forEach(function (el) {
    el.addEventListener('click', function () {
      var name = el.getAttribute('data-view');
      if (name) show(name);
    });
  });

  function updateLobby() {
    var d = CG.store.read();
    var oc = document.getElementById('lobbyOnecardStat');
    var bj = document.getElementById('lobbyBlackjackStat');
    if (oc) oc.textContent = oc.games === 0 ? '아직 기록 없음' : d.onecard.wins + '승 ' + d.onecard.losses + '패';
    if (bj) bj.textContent = '보유 칩 ' + CG.fmt(d.blackjack.chips);
  }
  window.CG.onStatsChange = function () {
    updateLobby();
  };

  /* ══════════════ 규칙 모달 ══════════════ */
  var RULES = {
    onecard: {
      title: '🃏 원카드 규칙',
      body:
        '<h3>기본</h3><ul>' +
        '<li>54장(52장 + <b>흑백 조커</b> · <b>컬러 조커</b>)으로 7장씩 나눠 갖고 시작합니다.</li>' +
        '<li>바닥 카드와 <b>무늬</b> 또는 <b>숫자</b>가 같은 카드를 냅니다.</li>' +
        '<li>조커는 어떤 카드로도 낼 수 있고, 낸 뒤 이어갈 <b>무늬를 고릅니다</b>.</li>' +
        '<li>낼 카드가 없으면 덱에서 <b>1장 받고 턴을 넘깁니다</b>. 덱이 비면 버린 더미를 다시 섞습니다.</li>' +
        '</ul>' +
        '<h3>공격 카드 (누적)</h3><ul>' +
        '<li><span class="kbd">2</span> +2 · <span class="kbd">A</span> +3 · <span class="kbd">♠A</span> +5 · ' +
        '<span class="kbd">흑백 조커</span> +5 · <span class="kbd">컬러 조커</span> +7 · <span class="kbd">K</span> +1</li>' +
        '<li>공격은 <b>누적</b>됩니다. 공격 카드로 막으면 다음 사람에게 넘어가고, ' +
        '못 막으면 쌓인 장수만큼 받고 턴이 넘어갑니다.</li>' +
        '<li>공격을 받는 중에는 <b>공격 카드로만</b> 막을 수 있고, 무늬·숫자는 평소처럼 맞아야 합니다.</li>' +
        '</ul>' +
        '<h3>특수 카드</h3><ul>' +
        '<li><span class="kbd">7</span> <b>무늬 선택</b> — 다음 사람은 지정한 무늬(또는 7)를 내야 합니다.</li>' +
        '<li><span class="kbd">J</span> <b>점프</b> — 다음 사람을 건너뜁니다.</li>' +
        '<li><span class="kbd">Q</span> <b>방향 반전</b> — 2인일 때는 상대를 건너뛰어 한 턴 더 갖습니다.</li>' +
        '<li><span class="kbd">K</span> <b>한 장 더</b> — 다음 사람이 1장 받습니다.</li>' +
        '</ul>' +
        '<h3>원카드! · 승패</h3><ul>' +
        '<li>손에 <b>1장</b>이 남으면 <b>🃏 원카드!</b> 를 외쳐야 합니다. 외치지 않으면 <b>2장</b>을 받습니다.</li>' +
        '<li><b>0장</b>이 되면 승리, <b>15장 이상</b>이 되면 파산으로 패배합니다.</li>' +
        '</ul>' +
        '<div class="rule-note">전적은 이 브라우저에 저장됩니다.</div>' +
        '<div class="rule-actions"><button class="btn" id="ruleResetOnecard">전적 초기화</button></div>'
    },
    blackjack: {
      title: '🎰 블랙잭 규칙',
      body:
        '<h3>목표</h3><ul>' +
        '<li>카드 합계를 <b>21에 가깝게</b> 만들되 넘지 않게, 딜러보다 높으면 이깁니다.</li>' +
        '<li>21을 넘으면 <b>버스트</b>로 즉시 패배합니다.</li>' +
        '<li><span class="kbd">A</span>는 1 또는 11로 <b>자동 계산</b>되고, 그림 카드는 10입니다.</li>' +
        '</ul>' +
        '<h3>베팅과 지급</h3><ul>' +
        '<li>시작 <b>1,000칩</b>. 10 / 50 / 100 / 500 · 올인으로 베팅합니다.</li>' +
        '<li><b>내추럴 블랙잭</b>(첫 두 장 21)은 베팅의 <b>1.5배</b>를 더 받습니다.</li>' +
        '<li>무승부는 <b>푸시</b>로 베팅한 칩을 돌려받습니다.</li>' +
        '<li>칩이 10 미만이 되면 <b>무료 충전</b>으로 1,000칩을 받을 수 있습니다.</li>' +
        '</ul>' +
        '<h3>액션</h3><ul>' +
        '<li><b>히트</b> — 카드를 한 장 더 받습니다.</li>' +
        '<li><b>스탠드</b> — 카드를 그만 받습니다.</li>' +
        '<li><b>더블</b> — 첫 두 장에서만, 베팅을 2배로 올리고 <b>한 장만</b> 더 받습니다.</li>' +
        '<li><b>스플릿</b> — 같은 값 두 장을 두 패로 나눠 각각 베팅합니다. (에이스는 한 장씩 받고 종료)</li>' +
        '</ul>' +
        '<h3>딜러</h3><ul>' +
        '<li>딜러는 <b>17 이상</b>이 될 때까지 받고 <b>17에서 멈춥니다</b>.</li>' +
        '</ul>' +
        '<div class="rule-note">전적과 칩은 이 브라우저에 저장됩니다. 데스크톱에서는 <span class="kbd">H</span> 히트 · ' +
        '<span class="kbd">S</span> 스탠드 · <span class="kbd">D</span> 더블 · <span class="kbd">Space</span> 딜.</div>' +
        '<div class="rule-actions"><button class="btn" id="ruleResetBj">기록 초기화</button></div>'
    },
    lobby: null
  };

  function lobbyRulesBody() {
    return '<h3>두 가지 게임</h3><ul>' +
      '<li><b>🃏 원카드</b> — AI 1~3명과 겨루는 한국식 원카드. 공격 누적과 원카드 선언이 핵심입니다.</li>' +
      '<li><b>🎰 블랙잭</b> — 칩을 걸고 딜러와 21을 겨루는 클래식 게임. 더블·스플릿까지 지원합니다.</li>' +
      '</ul>' +
      '<h3>이동</h3><ul><li>상단 탭에서 언제든 게임을 바꿀 수 있고, 로고를 누르면 로비로 돌아옵니다.</li></ul>' +
      '<div class="rule-actions"><button class="btn" id="ruleGoOnecard">원카드 규칙</button>' +
      '<button class="btn" id="ruleGoBj">블랙잭 규칙</button></div>';
  }

  function wireRules(root, key) {
    var ocReset = root.querySelector('#ruleResetOnecard');
    if (ocReset) ocReset.addEventListener('click', function () {
      CG.store.resetOnecard();
      CG.closeModal();
      updateLobby();
      if (window.OneCard) window.OneCard.restartStats();
      CG.toast('원카드 전적을 초기화했습니다');
    });
    var bjReset = root.querySelector('#ruleResetBj');
    if (bjReset) bjReset.addEventListener('click', function () {
      CG.store.resetBlackjack(false);
      CG.closeModal();
      updateLobby();
      if (window.Blackjack) window.Blackjack.resetStats();
      CG.toast('블랙잭 기록을 초기화했습니다');
    });
    var goOc = root.querySelector('#ruleGoOnecard');
    if (goOc) goOc.addEventListener('click', function () { CG.closeModal(); openRules('onecard'); });
    var goBj = root.querySelector('#ruleGoBj');
    if (goBj) goBj.addEventListener('click', function () { CG.closeModal(); openRules('blackjack'); });
  }

  function openRules(key) {
    if (key === 'lobby' || !RULES[key]) {
      CG.openModal({ title: '게임 안내', body: lobbyRulesBody(), onOpen: function (r) { wireRules(r, 'lobby'); } });
      return;
    }
    CG.openModal({ title: RULES[key].title, body: RULES[key].body, onOpen: function (r) { wireRules(r, key); } });
  }

  var helpBtn = document.getElementById('helpBtn');
  if (helpBtn) helpBtn.addEventListener('click', function () { openRules(current); });

  /* 시작 */
  updateLobby();
  show('lobby');

  if (typeof window.CG === 'object') window.CG.openRules = openRules;
})();
