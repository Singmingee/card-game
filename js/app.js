/* 카드 라운지 — 라우팅 · 규칙 모달 · 로비 요약 */
(function () {
  'use strict';
  var CG = window.CG;

  var tabs = document.querySelectorAll('[data-view]');
  var views = {
    lobby: document.getElementById('view-lobby'),
    onecard: document.getElementById('view-onecard'),
    blackjack: document.getElementById('view-blackjack'),
    online: document.getElementById('view-online')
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
    window.scrollTo(0, 0);
    if (name === 'onecard' && window.OneCard) window.OneCard.onShow();
    if (name === 'blackjack' && window.Blackjack) window.Blackjack.onShow();
    if (name === 'online' && window.Online) window.Online.onShow();
    if (name === 'lobby') updateLobby();
  }

  tabs.forEach(function (t) {
    t.addEventListener('click', function () {
      var name = t.getAttribute('data-view');
      if (name) show(name);
    });
  });

  function updateLobby() {
    var d = CG.store.read();
    var oc = document.getElementById('lobbyOnecardStat');
    var bj = document.getElementById('lobbyBlackjackStat');
    if (oc) {
      oc.textContent = d.onecard.games === 0
        ? '아직 기록 없음'
        : d.onecard.wins + '승 ' + d.onecard.losses + '패';
    }
    if (bj) bj.textContent = '보유 칩 ' + CG.fmt(d.blackjack.chips);
  }
  window.CG.onStatsChange = updateLobby;

  /* ══════════════ 규칙 ══════════════ */
  var RULES = {
    onecard: {
      title: '원카드 · AI 캐릭터 대전',
      body:
        '<h3>가상 플레이어</h3><ul>' +
        '<li><b>민수</b> · 공격형 — 큰 공격 카드를 아끼지 않고 밀어붙입니다.</li>' +
        '<li><b>지은</b> · 신중형 — 카드를 아끼며 최소한의 카드로 막습니다.</li>' +
        '<li><b>도윤</b> · 눈치형 — 손패가 적은 상대를 노리고 점프·반전을 계산해서 씁니다.</li>' +
        '<li>상단 <b>상대 선택</b>에서 누구와 앉을지, <b>쉬움 / 보통 / 어려움</b>으로 AI 실력을 고릅니다.</li>' +
        '</ul>' +
        '<h3>기본 규칙</h3><ul>' +
        '<li>54장(52장 + 흑백·컬러 조커)으로 <b>7장</b>씩 나눠 갖고 시작합니다.</li>' +
        '<li>바닥 카드와 <b>무늬</b> 또는 <b>숫자</b>가 같은 카드를 냅니다. 조커는 어디에나 낼 수 있고 무늬를 정합니다.</li>' +
        '<li>낼 카드가 없으면 덱에서 <b>1장 받고 턴을 넘깁니다</b>. 덱이 비면 버린 더미를 다시 섞습니다.</li>' +
        '</ul>' +
        '<h3>공격 카드 (누적)</h3><ul>' +
        '<li><span class="kbd">2</span> +2 · <span class="kbd">A</span> +3 · <span class="kbd">♠A</span> +5 · ' +
        '<span class="kbd">흑백 조커</span> +5 · <span class="kbd">컬러 조커</span> +7 · <span class="kbd">K</span> +1</li>' +
        '<li>공격 카드로 막으면 다음 사람에게 <b>누적</b>되고, 못 막으면 쌓인 장수만큼 받습니다.</li>' +
        '</ul>' +
        '<h3>특수 카드</h3><ul>' +
        '<li><span class="kbd">7</span> 무늬 선택 · <span class="kbd">J</span> 점프 · ' +
        '<span class="kbd">Q</span> 방향 반전(2인은 한 턴 더) · <span class="kbd">K</span> 한 장 더</li>' +
        '</ul>' +
        '<h3>원카드! · 승패</h3><ul>' +
        '<li>손에 <b>1장</b>이 남으면 <b>원카드!</b>를 외쳐야 합니다. 외치지 않으면 <b>2장</b>을 받습니다.</li>' +
        '<li><b>0장</b>이 되면 승리, <b>15장 이상</b>이면 파산입니다. 판이 끝나면 <b>순위</b>가 표시됩니다.</li>' +
        '</ul>' +
        '<div class="rule-note">연습 힌트를 켜 두면 지금 낼 카드와 주의점을 알려 줍니다. 전적은 이 브라우저에 저장됩니다.</div>' +
        '<div class="rule-actions"><button class="btn" id="ruleResetOnecard">전적 초기화</button></div>'
    },
    blackjack: {
      title: '블랙잭 · AI 테이블 대전',
      body:
        '<h3>가상 플레이어와 한 테이블</h3><ul>' +
        '<li><b>AI 플레이어 없음 / 2명 / 3명</b> 중에서 고릅니다. AI들도 각자 칩을 걸고 히트·스탠드·더블로 겨룹니다.</li>' +
        '<li>매 라운드 <b>테이블 순위</b>가 표시됩니다. 칩이 가장 많은 사람이 1위, 칩이 0에 가까워지면 자동으로 충전합니다.</li>' +
        '<li>성격이 달라 베팅과 플레이가 조금씩 다릅니다 — 민수는 크게 걸고, 지은은 조심스럽고, 도윤은 정석대로 둡니다.</li>' +
        '</ul>' +
        '<h3>목표와 지급</h3><ul>' +
        '<li>합계를 <b>21에 가깝게</b>, 딜러보다 높으면 승리. 21 초과는 <b>버스트</b>로 패배합니다.</li>' +
        '<li><span class="kbd">A</span>는 1 또는 11로 <b>자동 계산</b>, 그림 카드는 10입니다.</li>' +
        '<li><b>내추럴 블랙잭</b>(첫 두 장 21)은 베팅의 <b>1.5배</b> 지급, 무승부는 <b>푸시</b>로 돌려받습니다.</li>' +
        '</ul>' +
        '<h3>액션</h3><ul>' +
        '<li><b>히트</b> · <b>스탠드</b> · <b>더블</b>(첫 두 장에서 베팅 2배, 한 장 더) · ' +
        '<b>스플릿</b>(같은 값 두 장을 두 패로, 에이스는 한 장씩)</li>' +
        '<li>딜러는 <b>17 이상</b>이 될 때까지 받고 <b>17에서 멈춥니다</b>.</li>' +
        '</ul>' +
        '<h3>연습 지원</h3><ul>' +
        '<li><b>연습 힌트</b>를 켜면 내 패와 딜러 오픈 카드로 <b>정석(히트/스탠드/더블/스플릿)</b>을 알려 줍니다.</li>' +
        '<li><b>칩 +1,000</b>으로 부담 없이 계속 연습할 수 있습니다.</li>' +
        '</ul>' +
        '<div class="rule-note">기록과 칩은 이 브라우저에 저장됩니다. 로그인한 계정에는 칩과 전적이 계정별로 저장됩니다.</div>' +
        '<div class="rule-actions"><button class="btn" id="ruleResetBj">기록 초기화</button></div>'
    }
  };

  RULES.online = {
    title: '온라인 친구 대전',
    body:
      '<h3>주변에서 찾기</h3><ul>' +
      '<li>위치 권한을 허용하면 <b>5km 안에서 대기 중인 방</b>이 거리와 함께 표시됩니다. 방을 누르면 바로 입장합니다.</li>' +
      '<li>방을 만들 때 <b>내 주변 5km에 방 공개</b>(기본 켜짐)를 두면 친구가 코드 없이도 찾아올 수 있습니다.</li>' +
      '</ul>' +
      '<h3>방 만들기</h3><ul>' +
      '<li>닉네임을 적고 <b>게임(원카드 / 블랙잭)</b>과 <b>최대 인원(2·4·6·8명)</b>을 고른 뒤 <b>방 만들기</b>를 누릅니다.</li>' +
      '<li>만들어지면 <b>방 코드</b>(예: CG-7K2P)와 <b>초대 링크</b>가 나옵니다. 링크를 복사해 친구에게 보내면 한 번에 들어옵니다.</li>' +
      '<li>친구는 링크를 열거나, 방 코드와 닉네임을 입력해 입장합니다.</li>' +
      '</ul>' +
      '<h3>대기실</h3><ul>' +
      '<li>접속한 친구와 빈 자리가 표시됩니다. 방장이 <b>게임 시작</b>을 누르면 모두 함께 시작합니다.</li>' +
      '<li>방장이 나가면 방이 닫히고, 게임 중에 한 명이 나가면 그 판은 종료되어 대기실로 돌아옵니다.</li>' +
      '</ul>' +
      '<h3>원카드 온라인</h3><ul>' +
      '<li>2~8명이 같은 규칙으로 겨룹니다. 5명 이상이면 자동으로 <b>2덱(108장)</b>으로 진행합니다.</li>' +
      '<li>공격 누적·7 무늬 선택·J 점프·Q 반전·원카드! 선언까지 모두 방장이 판정하고, 내 손패는 나에게만 보입니다.</li>' +
      '</ul>' +
      '<h3>블랙잭 온라인</h3><ul>' +
      '<li>모두 각자 칩을 베팅하고, 방장이 딜을 시작합니다. 순서대로 히트·스탠드·더블·스플릿을 진행하고 딜러가 마지막에 카드를 받습니다.</li>' +
      '<li>라운드가 끝나면 칩 순위와 승패가 표시됩니다. 다음 라운드는 방장이 시작합니다.</li>' +
      '</ul>' +
      '<div class="rule-note">방을 찾는 신호는 서버(Firebase)로 주고받고, 실제 게임은 WebRTC 데이터 채널로 연결됩니다. ' +
      '카드 정보는 방장이 판정해 각자에게 나눠 주며, 로그인 상태면 온라인 결과도 내 계정 칩·전적에 반영됩니다.</div>'
  };

  function lobbyRulesBody() {
    return '<h3>가상 AI 플레이어와 대전</h3><ul>' +
      '<li><b>원카드</b> — 민수(공격형) · 지은(신중형) · 도윤(눈치형)과 1:1, 3인, 4인으로 겨룹니다.</li>' +
      '<li><b>블랙잭</b> — AI 2~3명이 같은 테이블에 앉아 각자 칩을 걸고 순위를 겨룹니다.</li>' +
      '</ul>' +
      '<h3>온라인 친구 대전</h3><ul><li>방 코드나 초대 링크로 친구를 불러 2~8명이 함께 플레이합니다.</li></ul>' +
      '<h3>이동</h3><ul><li>상단 탭에서 언제든 게임을 바꿀 수 있고, 로고를 누르면 로비로 돌아옵니다.</li></ul>' +
      '<div class="rule-actions"><button class="btn" id="ruleGoOnecard">원카드 규칙</button>' +
      '<button class="btn" id="ruleGoBj">블랙잭 규칙</button><button class="btn" id="ruleGoOnline">온라인 규칙</button></div>';
  }

  function wireRules(root) {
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
      CG.store.resetBlackjack();
      CG.closeModal();
      updateLobby();
      if (window.Blackjack) window.Blackjack.resetStats();
      CG.toast('블랙잭 기록을 초기화했습니다');
    });
    var goOc = root.querySelector('#ruleGoOnecard');
    if (goOc) goOc.addEventListener('click', function () { CG.closeModal(); openRules('onecard'); });
    var goBj = root.querySelector('#ruleGoBj');
    if (goBj) goBj.addEventListener('click', function () { CG.closeModal(); openRules('blackjack'); });
    var goOn = root.querySelector('#ruleGoOnline');
    if (goOn) goOn.addEventListener('click', function () { CG.closeModal(); openRules('online'); });
  }

  function openRules(key) {
    if (!RULES[key]) {
      CG.openModal({ title: '게임 안내', body: lobbyRulesBody(), onOpen: wireRules });
      return;
    }
    CG.openModal({ title: RULES[key].title, body: RULES[key].body, onOpen: wireRules });
  }

  var helpBtn = document.getElementById('helpBtn');
  if (helpBtn) helpBtn.addEventListener('click', function () { openRules(current); });

  CG.openRules = openRules;
  updateLobby();
  var inviteRoom = /[?&]room=/.test(location.search);
  show(inviteRoom ? 'online' : 'lobby');

  if (window.Online && window.Online.applyIdentity && window.Account) {
    window.Online.applyIdentity(window.Account.current());
  }
})();
