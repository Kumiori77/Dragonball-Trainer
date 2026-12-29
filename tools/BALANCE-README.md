# 밸런스 자동 대전 도구 v1.0

## 설치

ZIP을 풀어 나온 `tools` 폴더를 기존 시뮬레이터의 루트(즉 `index.html`, `js`, `package.json`이 있는 폴더)에 넣습니다.
기존 파일을 삭제하거나 덮어쓸 필요가 없습니다. Node.js 22 이상을 권장합니다. npm install, Live Server, Python HTTP 서버는 필요하지 않습니다.

```text
프로젝트/
├── index.html
├── package.json
├── js/
├── tools/
│   ├── balance-test.mjs
│   ├── balance-test.test.mjs
│   └── BALANCE-README.md
```

v0.6.0의 모듈 구조를 기준으로 작성했습니다. 이후 사용자가 수정한 버전도 같은 모듈/함수 구조라면 사용할 수 있지만 직접 검증한 것은 작업 공간의 v0.6.0입니다.
히든 캐릭터의 본 게임 등록은 하지 않습니다. 프로그램 실행 프로세스에서만 실험용 데이터를 추가하므로 브라우저 게임, 도감, 큰 선두 등의 전투 규칙은 바뀌지 않습니다. 이미 실제 히든 캐릭터가 `hidden:true`로 등록된 데이터에서는 혼동 방지를 위해 실행을 중단합니다.

## 1. 빠른 실행

프로젝트 루트에서 터미널을 열고 다음을 실행합니다.

```bash
node tools/balance-test.mjs --help
node tools/balance-test.mjs --mode fixed --variants E --opponents "베지트 블루" --games 2 --level easy
```

실전용 Ver4.0 / 어려움 AI로 실행 예시:

```bash
node tools/balance-test.mjs --mode cap --variants E,D --caps 90000 --opponents "베지트 블루" --games 10 --csv balance-90000.csv
```

아무 옵션 없이 실행하면 cap 모드, 후보 E·D, 90,000 HP, 기존 BOSS 3명, 각 조건 10경기, Ver4.0 어려움입니다. 즉 총 60경기입니다. 어려움 모델은 탐색 비용이 크므로 몇 분 이상 걸릴 수 있습니다. 진행률을 터미널에서 확인할 수 있습니다. Ctrl+C로 중단하면 마지막 CSV는 저장되지 않습니다.

## 2. 후보 수치

`balance-test.mjs` 파일 위쪽 VARIANTS 객체를 직접 수정할 수 있습니다. 배열은 [HP, 약공격, 중공격, 강공격, 반동] 순입니다.

| 후보 | HP | 약공 | 중공 | 강공 | 반동 |
|---|---:|---:|---:|---:|---:|
| A | 50,000 | 12,000 | 19,000 | 29,000 | 4,000 |
| B | 50,000 | 12,000 | 19,500 | 31,000 | 4,500 |
| C | 50,000 | 12,000 | 20,000 | 32,000 | 4,500 |
| D (폭발형) | 50,000 | 11,000 | 18,000 | 33,000 | 5,000 |
| E (균형형) | 50,000 | 12,000 | 20,000 | 30,000 | 4,000 |

후보는 확정된 게임 캐릭터가 아니라 실험 데이터입니다. 각성은 없고 기존 BOSS 규칙을 따릅니다. 반동은 기존 엔진대로 강공격에서만 적용됩니다.

## 3. 검증 방식 세 가지

**fixed — 주력 비교:** 양 팀에 동일한 일반 캐릭터 두 명을 배치하고 양쪽 주력만 다르게 설정합니다. 양쪽 주력이 선봉이고 팀 HP 상한은 공통이지만 실제 총 HP가 같을 필요는 없습니다.

```bash
node tools/balance-test.mjs --mode fixed --variants E --opponents hidden:D --games 20 --level normal --csv hidden-duel.csv
```

**cap — 팀 밸런스:** 공통 팀 HP 제한 안에서 주력 캐릭터를 하나씩 강제 편성하고, 양 팀의 나머지 일반 캐릭터 두 명을 각각 독립적으로 구성합니다. 선봉은 공통 평가 방식으로 선정합니다. 실제 총 HP는 서로 다를 수 있어 CSV에서 두 팀의 평균 총 HP를 함께 확인합니다. 제한 때문에 불가능한 편성은 0경기로 보고합니다.

```bash
node tools/balance-test.mjs --mode cap --variants A,B,C,D,E --caps 70000,76000,80000,90000,100000 --games 20 --level normal --csv candidate-sweep.csv
```

**draw — 실전 추첨:** 두 히든 후보가 들어간 전체 후보군에서 실제 `drawPool`로 양 팀 각각 S 15 / A 5 / B 5 / C 5를 추첨합니다. BOSS 5% 및 최대 3장 규칙은 기존 코드 설정 그대로입니다. 각 후보의 등장률/선택률/출전률 및 히든 미편성 상대에 대한 조건부 승률을 출력합니다. 두 후보가 같은 경기에서 서로 상대하거나 양 팀이 모두 히든을 편성한 경우 해당 조건부 승률에는 제외합니다.

```bash
node tools/balance-test.mjs --mode draw --variants E,D --caps 90000 --games 100 --level easy --csv draw-screening.csv
```

draw/all은 정확히 두 후보가 필요합니다. 등장률이 낮고 평균 능력치로만 판단하기 때문에 한 번도 선택되지 않을 수 있습니다. 그 경우 승률은 공란입니다. `팀 A 참고` 전체 행은 히든 여부 무관한 한쪽 팀 집계이고, 개별 히든 밸런스를 의미하지 않습니다.

## 4. 편성 정책과 실제 전투

- 편성 단계에서는 모든 실험용 히든에 대해 기존 BOSS 평균 HP/약·중·강공/반동을 공통 대리 점수로 사용합니다. 실제 HP는 HP 제한 검사, 전투 시작 및 결과 집계에만 사용합니다.
- 일반 캐릭터 편성 점수는 기존 teamScore4를 사용하며, 히든 포함 팀은 동일 수식에 대리 점수를 대입합니다. 빠른 검사와 정보 비공개를 위해 실전 autoTeam4의 장시간 롤아웃과 BOSS 우대 분기를 사용하지 않고 난이도별 상위 후보에서 동일한 방식으로 선정합니다. 실제 브라우저 AI의 편성 결과와 완전히 같지는 않습니다.
- 실제 전투는 기존 makeGame, chooseAI, resolve, deploy, learnPublic을 사용합니다. 난이도, 모델, 전투 스타일이 양 팀에 동일하게 적용됩니다. 상대 미출전 정보는 기존 AI의 관측 모델을 따릅니다. 실험용 히든이 실제 게임 UI에서 어떻게 공개될지는 이 도구의 범위가 아닙니다.
- 매 두 경기마다 동일 편성을 좌우 배치만 바꿔 반복하고 시드로 난수를 제어합니다. 동HP 선봉일 때만 선공 쪽이 서로 교대됩니다. HP가 다를 때는 기존 엔진대로 작은 HP 선봉이 선공입니다.
- 강제 편성 비교에서는 테스트 대상 히든만 등록하여 다른 실험용 후보가 AI의 추정 후보에 섞이지 않도록 합니다. 히든 대 히든은 해당 두 후보 모두 등록됩니다.
- 애니메이션/실제 타이머/사람의 행동 미확정은 시뮬레이션하지 않습니다.
- 100턴 안에 끝나지 않으면 미종료로 별도 집계합니다. 승률은 종료 경기만 분모로 사용합니다. 홀수 경기 수는 허용하지 않습니다.

## 5. 결과 CSV

`--csv 결과.csv`를 지정하면 한 경기씩의 로그가 아니라 조건별 집계만 UTF-8 BOM CSV로 저장합니다. Excel에서 열 수 있습니다. 기존 파일은 덮어쓰지 않습니다.

| 주요 컬럼 | 의미 |
|---|---|
| games / wins / losses / unfinished | 경기 수, 승, 패, 미종료 |
| winPct | 종료 경기 기준 승률 (%) |
| firstGames / secondGames | 최초 선공/후공으로 종료된 경기 수 |
| firstWinPct / secondWinPct | 최초 선공/후공 조건 승률 |
| avgInitialHP / avgEnemyInitialHP | 양 팀 시작 HP 합계 평균 |
| avgWinnerHP / avgWinnerAlive | 승리한 경기에서의 잔존 HP / 생존 수 |
| avgDamage / avgEnemyDamage | 경기당 실제 가한 피해 및 상대 피해 |
| avgRecoil / avgKills / avgSwaps | 경기당 반동, 처치, 교체 |
| avgDodgedAttacks | 상대의 회피로 막힌 우리 공격 횟수 평균 |
| avgBigHeal / avgSmallHeal | 경기당 큰/작은 선두 총 실제 회복량 평균 |
| avgItem_big / small / kai / tele / room / dbl | 아이템별 경기당 사용 횟수 평균 |
| avgHiddenDamage / avgHiddenKills | 해당 측 히든 캐릭터들의 합산 경기당 피해·처치 |
| drawSides / appearancePct | 후보 추첨을 집계한 팀 수 / 히든 등장률 |
| selectionPct / selectionGivenAppearancePct | 전체 팀 중 선택률 / 등장 시 선택률 |
| deploymentGivenSelectionPct | 해당 후보 선택 후 출전한 비율 |

draw 모드에서는 각 경기의 양 팀 후보를 집계합니다. 같은 편성으로 좌우를 교대하므로 두 번 집계되는 표본은 독립적이지 않습니다. 작은 표본에서 100% 승률이나 0% 선택률이 나와도 밸런스를 확정할 근거가 아닙니다.

## 6. 테스트 및 추천 작업 순서

```bash
node --test tools/balance-test.test.mjs
```

1. easy 또는 normal, 조건당 2~20경기로 코드 및 후보 예비 검사.
2. 승률과 실제 HP 차이를 보고 후보를 2~3개로 좁히기.
3. hard, 동일한 시드와 여러 시드로 100~500경기 이상 반복. 먼저 한 상대/한 HP 조건에서 걸리는 시간을 측정하세요.
4. 최종 후보를 draw 모드에서 검증. 희귀한 히든 편성의 유효 표본을 충분히 모을 때까지 반복.

기존 프로젝트와 완전히 동일한 전투 엔진에 대한 실행 검증이 목표입니다. 실제 사람 대 AI 경기와 동일한 승률을 보장하지 않습니다. 능력치 확정은 충분한 표본과 실전 플레이 결과를 함께 보고 결정하는 것이 좋습니다.
