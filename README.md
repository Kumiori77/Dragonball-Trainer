# Dragon Ball Battle Trainer v0.6.0

첨부된 최신 index.html을 기준으로 분리한 유지보수용 Vanilla JavaScript 프로젝트입니다.
실행 시 외부 API, CDN, 프레임워크, npm 설치를 요구하지 않습니다.

## 실행 (macOS / Windows / Linux)

압축을 풀고 터미널에서 index.html이 있는 폴더로 이동한 뒤:

```bash
python3 -m http.server 8000
```

브라우저에서 http://localhost:8000 을 열어 주세요.
Node.js와 Python이 있다면 `npm start`도 동일하게 실행됩니다.
템플릿을 fetch하고 ES 모듈을 사용하는 관계로 **index.html을 file://로 직접 열면 실행되지 않을 수 있습니다.** VS Code Live Server 또는 Netlify 등 정적 호스팅에서도 실행할 수 있습니다. 빌드 과정은 없습니다. Netlify에 배포할 경우 index.html, css, js, templates, img가 같은 최상위 폴더에 놓이도록 합니다.

## 이미지 추가

- `img/character/`: 캐릭터 이미지 67개
- `img/item/`: 아이템 이미지 6개

두 디렉터리는 요청대로 비워 두었습니다. 기존 이미지 파일을 그대로 복사하세요.
`image-manifest.json`에 필요한 정확한 상대 폴더별 이미지 파일명이 있습니다.
한글 파일명의 유니코드 정규화(NFC/NFD)가 호스팅 환경에서 다를 수 있으니 파일명이 정확히 맞는지 확인하세요.

## 파일 구조 / 수정 위치

```
index.html               # 공통 헤더·본문 컨테이너·푸터
css/style.css            # 전체 스타일 (반응형 포함)
templates/               # 화면별 HTML 구조
  home.html
  practice.html
  ranked.html
  battle.html
  animation.html
  deployment.html
  result.html
  encyclopedia.html
js/
  main.js                # 초기화
  router.js              # 템플릿 사전 로드/캐시, 홈/화면 전환
  state.js               # 설정·선택·경기·타이머 상태
  data/
    characters.js        # ID, HP, 티어, 기술, 반동, 각성, 이미지
    items.js             # 아이템명, 설명
    tournament.js        # 기존 AI 학습 통계
  core/
    battle.js            # 실제 전투 처리, 출전, 아이템 적용
    rules.js             # 행동 검증, 아이템 충돌, 선택 변경
    roster.js            # 후보 추첨, HP 제한, AI 팀 편성
    session.js           # 게임 시작/종료, 턴/타이머/행동 확정
  ai/
    index.js             # 모델 분기
    common.js            # 공통 평가, 시뮬레이션 및 학습
    legacy.js            # 기존 경량 AI
    model-data.js        # 전투 기록 기반 사전확률
    v2.js
    v31.js
    v4.js
  screens/
    home.js
    practice.js
    ranked.js
    setup.js             # 두 준비 화면 공통 기능과 캐릭터 선택 팝업
    battle.js
    animation.js
    deployment.js
    result.js
    encyclopedia.js
  components/
    dom.js               # DOM/숫자/HTML 이스케이프 등 공통 유틸
    character.js         # 캐릭터 이미지, 카드, 교체 슬롯
    item.js              # 아이템 이미지
    modal.js             # 팝업, 대전 기록
tests/                   # 회귀 테스트
image-manifest.json       # 필요한 이미지 파일명
```

화면을 수정할 때는 먼저 해당 templates HTML을 수정하고,
동적 렌더링·이벤트는 대응하는 js/screens 파일에서 수정하면 됩니다.
HTML 안의 이중 중괄호 변수는 renderTemplate()에 의해 채워집니다. 입력값과 외부 문자열은 HTML 이스케이프를 거쳐 넣으세요. 템플릿은 최초 실행 시 8개를 모두 로드하고, 이후 메모리에서 동기 렌더링되므로 턴 진행 중 별도의 fetch가 발생하지 않습니다.

### 자주 수정하는 항목

| 항목 | 파일 / 심볼 |
|---|---|
| 캐릭터 정보 | js/data/characters.js — CHARACTERS |
| BOSS 출현 확률 (양 팀 공통) | js/core/roster.js — BOSS_DRAW_CHANCE (0.05) |
| 실전 후보 그룹 수 | js/core/roster.js — REAL_TIER_QUOTAS |
| 최대 BOSS 후보 3명 | js/core/roster.js — BOSS_DRAW_MAX |
| HP 프리셋 | js/screens/setup.js — HP_PRESETS |
| 연습 턴 시간 선택지 | js/screens/practice.js — times |
| 기본 AI 모델/시간 | js/state.js — fresh; 실전 고정값은 js/core/session.js — start |
| 작은 선두 회복/공격 반동 | js/core/battle.js — applyItem, resolve |
| 행동 충돌/선택 취소 | js/core/rules.js — validate, nextSelection |
| 전투 UI 배치 | templates/battle.html / css/style.css |
| 교체 카드 | js/components/character.js — slots, fighter |
| 전투 애니메이션 속도 | js/screens/animation.js — EVENT_INTERVAL |
| 종전 미출전 캐릭터 공개 | js/screens/result.js — resultSlot |
| 도감 정렬 | js/screens/encyclopedia.js — renderDex |

## 검증

Node 18 이상에서 (Node 22 이상 권장):

```bash
npm test
```

테스트는 Node 내장 모듈만 사용합니다. 실제 엔진, AI, 추첨, 캐릭터, 이벤트 스냅샷, 화면 렌더링/클릭 핸들러(간이 DOM), HTTP 응답을 검사합니다. 세부 결과는 TEST-REPORT.md 참고.

주의: 코드 의존성은 ES 모듈로 명시했으나 화면 전환/경기 흐름의 기존 상호 호출은 유지하므로 일부 순환 import가 있습니다. 실행 시에는 초기화 전 모듈의 값을 참조하지 않도록 구성하고 검증했습니다. 새 기능을 추가할 때는 모듈 최상위에서 화면 전환을 호출하지 말고 main.js 초기화 이후 실행하세요.
