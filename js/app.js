/* 카드 라운지 — 라우팅 · 규칙 모달 · 로비 요약 */
(function () {
  'use strict';
  var CG = window.CG;

  var tabs = document.querySelectorAll('[data-view]');
  var views = {
    lobby: document.getElementById('view-lobby'),
    onecard: document.getElementById('view-onecard'),
    blackjack: document.getElementById('view-blackjack'),
    liar: document.getElementById('view-liar'),
    bluemarble: document.getElementById('view-bluemarble'),
    mafia: document.getElementById('view-mafia'),
    online: document.getElementById('view-online')
  };
  var current = 'lobby';

  /* ══════════════ 신규 게임 컨트롤러 ══════════════ */
  var ctls = {};

  function ctlFor(key) {
    if (ctls[key]) return ctls[key];
    var mod = key === 'liar' ? window.Liar : (key === 'bluemarble' ? window.BlueMarble : window.Mafia);
    if (!mod || !window.GK) return null;
    var mount = document.getElementById(key === 'liar' ? 'liarStage' : (key === 'bluemarble' ? 'bmStage' : 'mafiaStage'));
    if (!mount) return null;
    ctls[key] = window.GK.localGame(mod, { mount: mount, playerCount: mod.players.def });
    return ctls[key];
  }

  function seatSeg(key, mountId) {
    var box = document.getElementById(mountId);
    if (!box) return;
    var ctl = ctlFor(key);
    if (!ctl) return;
    var mod = key === 'liar' ? window.Liar : (key === 'bluemarble' ? window.BlueMarble : window.Mafia);
    var btns = box.querySelectorAll('.seg-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-active', parseInt(btns[i].getAttribute('data-n'), 10) === ctl.playerCount);
    }
  }

  function wireGameControls() {
    ['liar', 'bluemarble', 'mafia'].forEach(function (key) {
      var segId = key === 'liar' ? 'lrSeats' : (key === 'bluemarble' ? 'bmSeats' : 'mfSeats');
      var newId = key === 'liar' ? 'lrNew' : (key === 'bluemarble' ? 'bmNew' : 'mfNew');
      var ruleId = key === 'liar' ? 'lrRules' : (key === 'bluemarble' ? 'bmRules' : 'mfRules');
      var seg = document.getElementById(segId);
      if (seg) seg.addEventListener('click', function (e) {
        var b = e.target.closest('.seg-btn');
        if (!b) return;
        var n = parseInt(b.getAttribute('data-n'), 10);
        if (!n) return;
        var ctl = ctlFor(key);
        if (!ctl) return;
        ctl.playerCount = n;
        seatSeg(key, segId);
        ctl.start();
      });
      var nb = document.getElementById(newId);
      if (nb) nb.addEventListener('click', function () {
        var ctl = ctlFor(key);
        if (ctl) ctl.start();
      });
      var rb = document.getElementById(ruleId);
      if (rb) rb.addEventListener('click', function () { openRules(key); });
      seatSeg(key, segId);
    });

    var fool = document.getElementById('lrFool');
    if (fool && window.Liar) {
      fool.addEventListener('click', function () {
        var on = !window.Liar.foolMode();
        window.Liar.setFoolMode(on);
        fool.setAttribute('aria-pressed', on ? 'true' : 'false');
        CG.toast(on ? '바보 모드 · 한 명이 다른 제시어를 받습니다' : '바보 모드 꺼짐', 'good');
        var ctl = ctlFor('liar');
        if (ctl) ctl.start();
      });
    }
  }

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
    if (name === 'liar' || name === 'bluemarble' || name === 'mafia') {
      var ctl = ctlFor(name);
      var segId = name === 'liar' ? 'lrSeats' : (name === 'bluemarble' ? 'bmSeats' : 'mfSeats');
      seatSeg(name, segId);
      if (ctl && !ctl.session) ctl.start();
    }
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
    var pairs = [['lobbyLiarStat', d.liar], ['lobbyBlueStat', d.bluemarble], ['lobbyMafiaStat', d.mafia]];
    pairs.forEach(function (p) {
      var el2 = document.getElementById(p[0]);
      if (!el2) return;
      var s = p[1] || { games: 0, wins: 0, losses: 0 };
      el2.textContent = s.games ? s.wins + '승 ' + s.losses + '패' : '아직 기록 없음';
    });
  }
  window.CG.onStatsChange = updateLobby;

  /* ══════════════ 규칙 ══════════════ */
  var RULES = {};

  RULES.onecard = {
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
      '<div class="rule-note">연습 힌트를 켜 두면 지금 낼 카드와 주의점을 알려 줍니다. 카드를 내면 3D 플립과 슬라이드, 공격 카드 펄스 애니메이션이 재생됩니다. 전적은 이 브라우저에 저장됩니다.</div>' +
      '<div class="rule-actions"><button class="btn" id="ruleResetOnecard">전적 초기화</button></div>'
  };

  RULES.blackjack = {
    title: '블랙잭 · AI 테이블 대전',
    body:
      '<h3>목표</h3><ul>' +
      '<li>카드 합계를 <b>21에 가깝게, 넘지 않게</b> 만들면 됩니다. 딜러보다 높으면 승리, 21을 넘으면 <b>버스트</b>로 즉시 패배합니다.</li>' +
      '<li>딜러는 <b>17 이상이면 반드시 멈추고(스탠드)</b>, 16 이하면 계속 받습니다. 에이스는 1 또는 11로 <b>자동 계산</b>, J·Q·K는 10, 나머지는 숫자 그대로입니다.</li>' +
      '<li>예: 7+9=16, A+9=<b>소프트 20</b>(A를 1로 바꾸면 10), A+A+9=21.</li>' +
      '</ul>' +
      '<h3>지급 규칙</h3><ul>' +
      '<li><b>블랙잭</b> — 첫 두 장으로 21이면 베팅의 <b>1.5배</b>를 받습니다 (베팅 100 → +150).</li>' +
      '<li><b>승리</b> — 딜러보다 높으면 베팅의 <b>1배</b>를 받습니다 (베팅 100 → +100).</li>' +
      '<li><b>푸시(무승부)</b> — 합계가 같으면 베팅한 칩을 <b>그대로 돌려받습니다</b> (손익 0).</li>' +
      '<li><b>패배</b> — 딜러보다 낮거나 21을 넘으면 베팅한 칩을 잃습니다 (-베팅).</li>' +
      '</ul>' +
      '<h3>내가 할 수 있는 행동</h3><ul>' +
      '<li><b>히트 (1장 더)</b> — 카드를 한 장 더 받습니다. 21을 넘으면 버스트. 합계가 낮을 때 씁니다.</li>' +
      '<li><b>스탠드 (멈춤)</b> — 더 받지 않고 딜러와 승부합니다. 17 이상이면 보통 여기서 멈춥니다.</li>' +
      '<li><b>더블 (베팅 2배 · 1장)</b> — 첫 두 장일 때만, 베팅을 두 배로 올리고 <b>카드 한 장만</b> 받은 뒤 자동으로 멈춥니다. 9·10·11처럼 한 장으로 강해질 때 씁니다.</li>' +
      '<li><b>스플릿 (두 패로)</b> — 같은 값 두 장(예: 8·8)을 두 개의 패로 나눠 각각 베팅합니다. 에이스를 나누면 각 패에 한 장씩만 받습니다.</li>' +
      '</ul>' +
      '<h3>진행과 결과</h3><ul>' +
      '<li>위쪽 <b>진행 배너</b>가 지금 단계를 알려 줍니다 — “카드 나누는 중…”, “민수 고민 중…”, “민수 히트! (18)”, “딜러 카드 공개 중…”.</li>' +
      '<li>AI와 딜러는 <b>0.7~0.9초 간격</b>으로 한 단계씩 움직여 결과를 눈으로 따라갈 수 있습니다.</li>' +
      '<li>라운드가 끝나면 화면 중앙과 내 손패 아래에 <b>승리 / 블랙잭 / 무승부 / 패배 카드</b>와 <b>획득·손실 칩(+200칩, -100칩)</b>이 표시되고, <b>다음 라운드</b>를 누를 때까지 결과가 유지됩니다.</li>' +
      '</ul>' +
      '<h3>AI 플레이어 · 연습 지원</h3><ul>' +
      '<li><b>AI 없음 / 2명 / 3명</b> 중에서 고릅니다. 각자 칩을 걸고 히트·스탠드·더블로 겨루며, 매 라운드 <b>테이블 순위</b>가 갱신됩니다.</li>' +
      '<li><b>연습 힌트</b>를 켜면 내 패와 딜러 오픈 카드로 <b>정석(히트/스탠드/더블/스플릿)</b>과 그 이유를 알려 줍니다.</li>' +
      '<li>키보드: <span class="kbd">H</span> 히트 · <span class="kbd">S</span> 스탠드 · <span class="kbd">D</span> 더블 · <span class="kbd">Space</span> 딜 / 다음 라운드</li>' +
      '</ul>' +
      '<div class="rule-note">기록과 칩은 이 브라우저에 저장됩니다. 로그인한 계정에는 칩과 전적이 계정별로 저장됩니다.</div>' +
      '<div class="rule-actions"><button class="btn" id="ruleResetBj">기록 초기화</button></div>'
  };

  RULES.liar = {
    title: '라이어 게임 · 추리 대전',
    body:
      '<h3>한 줄 요약</h3><ul><li>모두 같은 <b>제시어</b>를 받지만 <b>한 명(라이어)만 단어를 모릅니다</b>. 힌트를 주고받으며 라이어를 찾아내세요.</li></ul>' +
      '<h3>진행 순서</h3><ul>' +
      '<li><b>1. 역할 카드 확인</b> — 카드를 눌러 뒤집으면 시민은 제시어가, 라이어는 “당신은 라이어입니다”가 나옵니다.</li>' +
      '<li><b>2. 한 줄 힌트</b> — 돌아가며 제시어를 직접 말하지 않고 한 줄로 설명합니다. 너무 노골적이면 라이어가 눈치채고, 너무 모호하면 시민에게 의심받습니다.</li>' +
      '<li><b>3. 라이어 지목 투표</b> — 모두 한 명을 지목하고 득표가 막대로 표시됩니다.</li>' +
      '<li><b>4. 역전 찬스</b> — 라이어가 최다 득표(단독)라면 마지막으로 <b>제시어 4개 중 정답을 고릅니다</b>. 맞히면 라이어 승리!</li>' +
      '<li><b>5. 결과</b> — 정체가 공개되고 점수가 기록됩니다.</li>' +
      '</ul>' +
      '<h3>모드</h3><ul>' +
      '<li><b>AI 대전</b> — 3~6인. 인원과 <b>바보 모드</b>를 고를 수 있습니다.</li>' +
      '<li><b>온라인</b> — 3~8인 친구 대전(방 코드 / 초대 링크 / 주변 5km 방).</li>' +
      '<li><b>바보 모드</b> — 한 명이 제시어 대신 <b>살짝 다른 단어</b>를 받습니다. 본인은 바보인 줄 모르고 설명하다가 지목당합니다.</li>' +
      '</ul>' +
      '<h3>주제</h3><ul><li>음식 · 동물 · 직업 · 장소 · 영화 · 스포츠 6가지에서 매 판 무작위로 뽑습니다.</li></ul>' +
      '<div class="rule-note">승패는 내가 속한 팀 기준으로 기록됩니다.</div>' +
      '<div class="rule-actions"><button class="btn" id="ruleResetLiar">전적 초기화</button></div>'
  };

  RULES.bluemarble = {
    title: '부루마블 · 세계도시 보드',
    body:
      '<h3>목표</h3><ul><li>주사위를 굴려 도시를 사고 건물을 지어 <b>통행료 수익</b>을 쌓으세요. 상대를 모두 파산시키거나, <b>14라운드</b> 뒤 <b>자산 1위</b>가 승리합니다.</li></ul>' +
      '<h3>보드</h3><ul>' +
      '<li><b>출발</b>을 지날 때마다 월급 <b>+20만</b>.</li>' +
      '<li><b>도시 17곳</b> — 서울·도쿄·제주·방콕·베이징·타이베이·하노이·마닐라·자카르타·두바이·이스탄불·로마·파리·런던·뉴욕·시드니 (13만~38만).</li>' +
      '<li><b>황금열쇠</b> — 상금·세금·무인도·주사위 한 번 더 등 무작위 이벤트.</li>' +
      '<li><b>무인도</b> — 3턴 동안 갇힙니다. 15만을 내면 즉시 탈출.</li>' +
      '<li><b>사회복지기금</b> — 쌓인 기금을 받습니다. <b>우주여행</b> — 출발점으로 이동(+20만).</li>' +
      '</ul>' +
      '<h3>구매와 건설</h3><ul>' +
      '<li>남의 도시에 도착하면 <b>통행료</b>를 냅니다. 내 도시에 도착하면 <b>별장 → 빌딩 → 호텔</b>로 올릴 수 있습니다.</li>' +
      '<li>건설할수록 통행료가 <b>1배 → 2배 → 4배 → 7배</b>로 올라갑니다.</li>' +
      '<li>돈이 0이 되면 <b>파산</b>해 보유 도시를 모두 잃습니다.</li>' +
      '</ul>' +
      '<h3>모드</h3><ul><li><b>AI 대전</b> 2~4인 · <b>온라인</b> 2~4인. 말이 한 칸씩 이동하고 주사위가 굴러가는 애니메이션이 재생됩니다.</li></ul>' +
      '<div class="rule-actions"><button class="btn" id="ruleResetBlue">전적 초기화</button></div>'
  };

  RULES.mafia = {
    title: '마피아 · 밤과 낮의 추리',
    body:
      '<h3>목표</h3><ul>' +
      '<li><b>시민팀</b>은 마피아를 모두 검거하면 승리, <b>마피아</b>는 살아있는 마피아 수가 시민 수 이상이 되면 승리합니다.</li>' +
      '</ul>' +
      '<h3>역할 (인원에 맞춰 자동 배정)</h3><ul>' +
      '<li><b>마피아</b> — 5인 이하 1명, 6~7인 2명, 8인 3명. 밤마다 한 명을 제거합니다.</li>' +
      '<li><b>경찰</b> — 밤마다 한 명을 조사해 마피아인지 알아냅니다(본인만 확인).</li>' +
      '<li><b>의사</b> — 밤마다 한 명을 치료해 마피아의 공격을 막습니다(5인 이상).</li>' +
      '<li><b>시민</b> — 낮에 대화와 투표로 마피아를 찾아냅니다.</li>' +
      '</ul>' +
      '<h3>밤 → 아침 → 낮</h3><ul>' +
      '<li><b>밤</b> — 마피아 암살 지목 → 경찰 조사 → 의사 치료 순서로 진행되고, 화면이 어두워집니다.</li>' +
      '<li><b>아침</b> — 사망자 또는 <b>의사 방어 성공</b>이 발표됩니다.</li>' +
      '<li><b>낮 토론</b> — AI들이 서로를 의심하며 대화합니다. 채팅으로 변호하거나 추리하세요. 준비되면 <b>지목 투표 시작</b>.</li>' +
      '<li><b>투표</b> — 최다 득표자가 나오면 <b>처형 찬반 투표</b>를 하고, 찬성이 많으면 처형됩니다(동표면 처형 없음).</li>' +
      '</ul>' +
      '<h3>모드</h3><ul><li><b>AI 대전</b> 5~8인 · <b>온라인</b> 4~8인. 사망 후에는 관전할 수 있습니다.</li></ul>' +
      '<div class="rule-actions"><button class="btn" id="ruleResetMafia">전적 초기화</button></div>'
  };

  RULES.online = {
    title: '온라인 친구 대전',
    body:
      '<h3>주변에서 찾기</h3><ul>' +
      '<li>위치 권한을 허용하면 <b>5km 안에서 대기 중인 방</b>이 거리와 함께 표시됩니다. 방을 누르면 바로 입장합니다.</li>' +
      '<li>방을 만들 때 <b>내 주변 5km에 방 공개</b>(기본 켜짐)를 두면 친구가 코드 없이도 찾아올 수 있습니다.</li>' +
      '</ul>' +
      '<h3>방 만들기</h3><ul>' +
      '<li>닉네임을 적고 <b>게임(원카드 / 블랙잭 / 라이어 / 부루마블 / 마피아)</b>과 <b>최대 인원</b>을 고른 뒤 <b>방 만들기</b>를 누릅니다.</li>' +
      '<li>만들어지면 <b>방 코드</b>(예: CG-7K2P)와 <b>초대 링크</b>가 나옵니다. 링크를 복사해 친구에게 보내면 한 번에 들어옵니다.</li>' +
      '<li>게임별 인원: 원카드·블랙잭 2~8명 · 라이어 3~8명 · 부루마블 2~4명 · 마피아 4~8명.</li>' +
      '</ul>' +
      '<h3>대기실</h3><ul>' +
      '<li>접속한 친구와 빈 자리가 표시됩니다. 방장이 <b>게임 시작</b>을 누르면 모두 함께 시작합니다.</li>' +
      '<li>방장이 나가면 방이 닫히고, 게임 중에 한 명이 나가면 그 판은 종료되어 대기실로 돌아옵니다.</li>' +
      '</ul>' +
      '<h3>게임별 온라인 규칙</h3><ul>' +
      '<li><b>원카드</b> — 2~8명, 5명 이상이면 자동으로 2덱(108장). 내 손패는 나에게만 보입니다.</li>' +
      '<li><b>블랙잭</b> — 각자 베팅 후 방장이 딜. 순서대로 히트·스탠드·더블·스플릿.</li>' +
      '<li><b>라이어</b> — 역할은 각자에게만, 힌트·투표·득표는 모두에게 공개됩니다.</li>' +
      '<li><b>부루마블</b> — 2~4명, 모든 구매·건설 결정이 차례대로 공개됩니다.</li>' +
      '<li><b>마피아</b> — 밤 행동은 각자에게만, 낮 채팅과 투표는 모두에게 공개됩니다.</li>' +
      '</ul>' +
      '<div class="rule-note">방을 찾는 신호와 게임 상태는 서버(Firebase Realtime Database)로 주고받습니다. ' +
      '게임 판정은 방장이 하고, 비밀 정보(손패·역할)는 해당 플레이어에게만 전송됩니다. 로그인 상태면 온라인 결과도 내 계정 전적에 반영됩니다.</div>'
  };

  function lobbyRulesBody() {
    return '<h3>다섯 가지 게임</h3><ul>' +
      '<li><b>원카드</b> — 민수(공격형) · 지은(신중형) · 도윤(눈치형)과 1:1, 3인, 4인.</li>' +
      '<li><b>블랙잭</b> — AI 2~3명이 같은 테이블에서 칩 순위를 겨룹니다.</li>' +
      '<li><b>라이어 게임</b> — 3~6인이 한 줄 힌트로 라이어를 찾아냅니다.</li>' +
      '<li><b>부루마블</b> — 2~4인이 세계도시를 사고 건물을 지어 자산을 겨룹니다.</li>' +
      '<li><b>마피아</b> — 5~8인이 밤과 낮을 오가며 정체를 숨기고 찾아냅니다.</li>' +
      '</ul>' +
      '<h3>온라인 친구 대전</h3><ul><li>방 코드·초대 링크·주변 5km 방 목록으로 다섯 게임 모두 친구와 함께 플레이합니다.</li></ul>' +
      '<h3>이동</h3><ul><li>상단 탭에서 언제든 게임을 바꿀 수 있고, 로고를 누르면 로비로 돌아옵니다.</li></ul>' +
      '<div class="rule-actions"><button class="btn" id="ruleGoOnecard">원카드</button>' +
      '<button class="btn" id="ruleGoBj">블랙잭</button><button class="btn" id="ruleGoLiar">라이어</button>' +
      '<button class="btn" id="ruleGoBlue">부루마블</button><button class="btn" id="ruleGoMafia">마피아</button>' +
      '<button class="btn" id="ruleGoOnline">온라인</button></div>';
  }

  function wireRules(root) {
    var bindReset = function (id, key, msg, cb) {
      var b = root.querySelector(id);
      if (!b) return;
      b.addEventListener('click', function () {
        CG.store.resetGame(key);
        CG.closeModal();
        updateLobby();
        if (cb) cb();
        CG.toast(msg);
      });
    };
    bindReset('#ruleResetOnecard', 'onecard', '원카드 전적을 초기화했습니다', function () {
      if (window.OneCard) window.OneCard.restartStats();
    });
    bindReset('#ruleResetBj', 'blackjack', '블랙잭 기록을 초기화했습니다', function () {
      if (window.Blackjack) window.Blackjack.resetStats();
    });
    bindReset('#ruleResetLiar', 'liar', '라이어 전적을 초기화했습니다', function () {
      var c = ctls.liar; if (c) c.start();
    });
    bindReset('#ruleResetBlue', 'bluemarble', '부루마블 전적을 초기화했습니다', function () {
      var c = ctls.bluemarble; if (c) c.start();
    });
    bindReset('#ruleResetMafia', 'mafia', '마피아 전적을 초기화했습니다', function () {
      var c = ctls.mafia; if (c) c.start();
    });

    var go = function (id, key) {
      var b = root.querySelector(id);
      if (b) b.addEventListener('click', function () { CG.closeModal(); openRules(key); });
    };
    go('#ruleGoOnecard', 'onecard');
    go('#ruleGoBj', 'blackjack');
    go('#ruleGoLiar', 'liar');
    go('#ruleGoBlue', 'bluemarble');
    go('#ruleGoMafia', 'mafia');
    go('#ruleGoOnline', 'online');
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
  wireGameControls();
  updateLobby();
  var inviteRoom = /[?&]room=/.test(location.search);
  var hashView = (location.hash || '').replace('#', '');
  show(inviteRoom ? 'online' : (views[hashView] ? hashView : 'lobby'));
  window.addEventListener('hashchange', function () {
    var v = (location.hash || '').replace('#', '');
    if (views[v]) show(v);
  });

  if (window.Online && window.Online.applyIdentity && window.Account) {
    window.Online.applyIdentity(window.Account.current());
  }
})();
