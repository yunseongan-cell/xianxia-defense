# 선협 오행 진법 디펜스 — 설계 문서 (v0.6.0)

> 로컬 `index.html` 더블클릭(`file://`) 실행 보장 (ES Module 미사용, 외부 에셋 0건, 단방향 모듈 분리 구조 유지 · 단일 헌법 [`RULES.md`](RULES.md))

---

## 1. 아키텍처 (6개 JS 모듈 분리 · 단방향 흐름)
- **`data.js` (`window.GAME_DATA`)**: `version: '0.6.0'`, `CONFIG`(`maxLives=20`, `maxEnemySpeedNormal=108`, `maxEnemySpeedBoss=85`, `mythicAwakenCost=120`, `towerMoveCost=25`, `relicFreeRerollsPerRun=1`, `relicPaidRerollCost=40`, `mythicRefineBaseCost=140`, `mythicRefineStepCost=60`, `mythicMaxRefineLevel=5`, `maxVulnBonusPct=1.0`), `REALMS`(Lv.1~5 + `DAESEUNG_CONFIG` `dmgMultPerStack=1.12`), `MAPS` 2종(`windingValley` `enemySpeedMult=1.0` / `taijiSpiral` `enemySpeedMult=1.07`), `SPIRIT_VEINS` 5속성, `MYTHIC_COMBOS` 5종(오행 5속성 각 3회 출현 완전 대칭 · 2성 10쌍 100% 신화 도달 · 최대 분기 2개), `MYTHIC_AWAKENINGS` 5신화×2분기(10종), `GLOBAL_SYNERGIES` 3단계(`2/4/6 극의`) + 주속성 5종 `harmony`, `RELICS` 14종, `UNEXPECTED_EVENTS` 9종(`spirit_herb` 추가), `BOSS_AFFIXES` 5종, `TRIBULATION_CURSES` 4종, 20종 진법, 15파 3막.
- **`engine.js` (`window.GameEngine`)**: DOM·Audio 무의존 순수 시뮬레이션 (`schemaVersion: 3`).
  - 신화 2택1 각성(`getMythicAwakeningOptions`, `awakenTower`), 준비 단계 진법 이전(`getMoveTowerCost`, `canMoveTower`, `moveTower`), 무한 신화 제련(`getMythicRefineInfo`, `refineMythicTower`).
  - `getEffectiveEnemyStats`에서 최종 이속 상한(`maxEnemySpeedNormal=108`, `maxEnemySpeedBoss=85`) 클램프 적용(질풍 보스 돌진 기믹만 일시적 예외).
  - `getFusionOptions`에서 현재 공명 중인 영맥의 주속성과 융합 결과의 `primaryElement`가 달라지는 경우 `breaksResonance: true` · `brokenVeinName`을 SSOT 산출.
  - `stepSimulation` 시작 시 모듈 로컬 O(1) 시너지 캐시 갱신(상태 비오염), `applyDamage` 단일 취약 합연산 버킷(`vulnPct <= 1.0`, 최대 `×2.0`, `bossDamagePct` 별도 승산), `actual` 정수 반올림 정규화(`combatStats`·`tower.totalDamage` 소수점 드리프트 0건), `applyStatusList`에 `vulnerable` 포함, `poison.regenReduction`·`poison.plagueBloom` 독립 OR/최댓값 보존, `metal` 6극의 40% 방어 관통(`rawEffArmor` 산출 후 적용), `sword_slayer` 보호막 구간 한정 `×1.6`, `onEnemyKilled` `if (depth >= 1) return;` 하부 연쇄 재귀 차단.
  - `spawnOrRefreshHazard` 갱신 반경 개선(일반 `0.85r`, `heaven_quake` `1.25r` + 중심 `65%` 추적)으로 직선 보스전 3스택 대지진 정상 발동.
  - 판당 무료 유물 리롤 1회(`relicFreeRerollsRemaining`) + `40g` 유료 리롤, `lives <= 5` 저체력 이벤트 자동 필터링, `spirit_herb` 최대 생명 `20` 상한.
- **`render.js` (`window.GameRender`)**: `state` 읽기 전용 DPR 캔버스 렌더러(`Math.random()` 0건). 5신화 고유 2D 아트워크(`fire+water+wood` 만독청림 청옥 8엽 독림 만다라 및 `plague_bloom`/`venom_corrode` 분기 오라 포함), 제련 별 표식(`★1~★5`), 진법 이전(`uiState.movingTowerId`) 호버 프리뷰, 로컬 타워 발사 반동(`lastTargetX/Y` 조준각 정확 추적), 로컬 적 피격 백색 플래시(상한 `45` 임계치 + `hit`/`crit` 좌표 직접 매칭으로 보스전 100% 발동 · DoT 틱 스트로브 0건), 캔버스 배지 다이어트(비선택 공명 `✦` · 위압 `▼`).
- **`ui.js` (`window.GameUI`)**: 비파괴 라이브 패치, `.canvas-frame` 내부 상단 반투명 오버레이 `#boss-bar`(레이아웃 점프 0px), 선협 4색(먹·옥·금·주홍 인장) 리스킨(잔존 남색 완전 제거), 3단 볼륨 인라인 SVG 버튼(`#btn-audio`), `1x/2x/3x` 배속, 동적 신화 도감(`DATA.mythicIds.length`종), PC `1280×860` 1화면 수납 컴팩트 인스펙터, 계약 칩 3분기, 보스 생존 중 `#boss-preview-bar` 라이브 숨김.
- **`audio.js` (`window.GameAudio`)**: 외부 파일 0건의 순수 Web Audio 절차적 동양풍 오음계(`C-D-E-G-A`) 신시사이저 20종. 3단 볼륨 모드(`loud`/`soft`/`muted`), `M` 키 음소거/복원, `DynamicsCompressorNode`, 전용 LCG PRNG, `MAX_VOICES = 8` + 고중요 효과음 선점 회수(15ms 페이드아웃).
- **`main.js`**: 단일 `state`, RAF 1회 등록(`dt <= 0.05s`, `1x/2x/3x` 서브스텝 1/2/3회), `uiState.movingTowerId` 관리(단축키 `V`), `#btn-audio` 3단 순환 vs `M` 키 음소거 토글 분리, `fxEvents` 분배.

---

## 2. v0.6.0 핵심 시스템 규칙 (SSOT)

### 2.1 오행 5신화 완전 대칭(방안 A) & 2택1 Transformative 분기 각성 10종 (`120g`)
- **오행 대칭 레시피 (5속성 각 3회 출현 · 2성 10쌍 100% 신화 도달 · 최대 분기 2개):**
  - 화(`삼매진화`): `fire+metal+wood` · 수(`태극빙뢰`): `earth+metal+water` · 토(`혼원지옥`): `earth+fire+water` · 금(`만검귀종`): `earth+metal+wood` · 목(`만독청림`): `fire+water+wood`
- `phase === 'ready' || phase === 'wave'` 및 `!state.codexOpen`에서 미각성 Tier 3 신화당 1회 영구 선택, 비용 `120g`은 `tower.investedGold`에 합산되어 판매 환급 연동.
1. **만검귀종 (`earth+metal+wood`, 주속성 금 · 맹독 제거)**:
   - 기본: 초고속 연사 + 방깎 `-10(4s)` + 치명 `35%(2.5배)` + 잃은 체력 `3.5%` 처형(기본 최대 `+160`, 경지 비례).
   - **A · 참마검선 (`sword_slayer`)**: 처형 잃은 체력 `3.5% → 5.5%`, 처형 상한 `×2.0`, `opts.shieldDamageMult = 1.6` (보호막 구간 한정).
   - **B · 만검강림 (`sword_rain`)**: 착탄 `5타`마다 사거리 내 최대 `6기`에게 `공격력 ×1.10` 비검 소나기 + `armorShred(10 + mods.armorShredFlat + earthVeinShredBonus, 4.0s)`.
2. **태극빙뢰 (`earth+metal+water`, 주속성 수 · 레시피 개편)**:
   - 기본: `46%` 둔화 + 방깎 `-10(4s)` + 치명 `30%(2.15배)` + 주변 `3명` 연쇄 빙뢰(`75%`, 기둔화 적 `+50%`, 둔화·방깎 전염).
   - **A · 구천뢰옥 (`thunder_prison`)**: `chainLightning` 대상 `6기` · 반경 `175` · 피해 `95%` 확장 + 연쇄 피격 적 전원 `vulnerable(+12%, 2.5s)` 추가 부여(툴팁·실효과 100% 일치).
   - **B · 절대영도 (`absolute_zero`)**: `slow 50%`, 착탄 `4타`마다 주 대상 반경 `85px` 강제 빙결(`1.0s`, 보스 `0.5s`) + 방무 쇄빙 피해 `(140 + currentWave * 18) * (1 + realm.synergyBonus)`.
3. **삼매진화 (`fire+metal+wood`, 주속성 화)**:
   - **A · 홍련업화 (`crimson_lotus`)**: `splash` 반경 `120`, `enemy.statuses.poison`에 `crimsonLotus`/`crimsonLotusTowerId` OR 보존, 사망 시(`depth < 1`) 반경 `110px`에 `min(450 + currentWave * 35, round(maxHp * (isBoss||isMidBoss ? 0.02 : 0.08)))` 2차 폭발 + 화독 전염(`woodVeinKillBonus: false`, `depth: depth + 1`).
   - **B · 단화연성 (`alchemy_flame`)**: 기본 치명타 `48%`, 치명 배율 `2.8배`, 화독 사망 추가 영석 `+9g` 대체.
4. **혼원지옥 (`earth+fire+water`, 주속성 토)**:
   - **A · 팔문금쇄 (`eight_gates`)**: 장판 반경 `108`, 지속 `5.5s`, 방깎 `-18`, 장판 틱마다 `vulnerable(+18%, 1.5s)` 부여.
   - **B · 천지개벽 (`heaven_quake`)**: 장판 갱신 반경 `1.25배` 확장 + 갱신 시 장판 중심 `65%` 추적 이동. `stacks >= 3` 갱신 시(쿨다운 `2.5s`) 반경 `130px` 대지진(`공격력 ×3.2` + `0.7s` 기절, 보스 `0.35s`).
5. **만독청림 (`fire+water+wood`, 주속성 목 · 신규)**:
   - 기본: 반경 `78` 광역 확산(`35%`, 상태이상 전염) + 방무 맹독(`24/0.5s`, `4.2s`, 재생 `60%` 억제, 사망 영석 `+4g`) + `32%` 둔화 + `vulnerable(+12%, 2.8s)`.
   - **A · 역병만연 (`plague_bloom`)**: 확산 반경 `112`, 취약 `+20%`, 중독 적 사망 시(`depth < 1`) 반경 `120px` 방무 독폭발 `(120 + currentWave * 14) * (1 + realm.synergyBonus)` + 맹독(`woodVeinKillBonus: false`)·취약(`+20%`) 전염(`depth: depth + 1`).
   - **B · 고독침식 (`venom_corrode`)**: 맹독 재생 억제 `60% → 85%` 강화 + 방깎 `-14(4.0s)` 추가(토맥/파갑진 가산 호환) + 취약 `+22%(3.2s)`.

### 2.2 전역 시너지 3단계 (`2 / 4 / 6 극의`) + 주속성 5종 `오행조화`
- **`metal` (6 · 만검극의)**: 치명타 `+18%`, 검기 연쇄 `3명` (`120%`), 치명타 시 `rawEffArmor` `40%` 관통.
- **`wood` (6 · 만독극의)**: 독 틱 `+65%`, 독 폭발 `140px` (`{ base: 36, perWave: 7 }`), 독 표식 적 취약 `+12%`.
- **`water` (6 · 빙하극의)**: `2타`마다 빙결 `1.3s`, 쇄빙 `{ base: 64, perWave: 11 }`, 둔화·빙결 적 취약 `+10%`.
- **`fire` (6 · 업화극의)**: 광역 반경 `+45%`, 화상 `{ base: 11, perWave: 2.2 }`, 사망 폭발 `90px` (`{ base: 28, perWave: 6 }`) + 화상 재전염(`depth: depth + 1`).
- **`earth` (6 · 후토극의)**: `2타`마다 `140px` 대지진(방깎 `-12`, 기절 `0.75s`, 피해 비율 `1.15`).
- **`harmony` (`오행(주)` 5/5)**: 전장 타워의 `primaryElement` 5종(`金·木·水·火·土`) 모두 배치 시 착탄 `22%` 확률 `85px` 방무 오행 낙뢰(`{ base: 35, perWave: 11 }`).
- **단일 취약 합연산 버킷 (`applyDamage`)**: `vulnerable` 상태(`eight_gates`/`thunder_prison`/`만독청림` 최댓값) · `wood6(+12%)` · `water6(+10%)` · `relic_plague_lord(+12%)` · `relic_frost_heart(+22%)` · `relic_earth_shatter(0방어 +15%)` 합산 상한 `1.0` (최대 `×2.0`), `bossDamagePct`는 별도 승산.

### 2.3 기연 유물 14종 · 준비 단계 진법 이전 · 무한 신화 제련
- **유물 14종 & 리롤 절제**: 판당 무료 리롤 `1회`(`state.relicFreeRerollsRemaining`), 소진 후 `40g` 유료 리롤.
- **진법 이전 (`moveTower`, 단축키 `V`)**: `phase === 'ready' && !codexOpen` 전용. 웨이브당 무료 `1회`(`지맥통달` 보유 시 `2회`), 추가 `25g`(`investedGold` 미합산).
- **무한 신화 제련 (`refineMythicTower`, `endlessUnlocked`)**: 최대 `★5`, 비용 `140 + level × 60g`, 소속 3속성 중 2속성 Tier 2 1기 흡수. 단계당 최종딜 `×1.16` + 공속 `+5%`. `대승`은 `dmgMultPerStack = 1.12`로 보조화.

### 2.4 이벤트 필터링 · 맵 균형 · 이속 상한 · 3단 배속 · 사운드
- **저체력 필터링 & `천년 영약 채취` (`spirit_herb`)**: `lives <= 5`일 때 `blood_pact`/`qi_deviation` 랜덤 풀 제외. `spirit_herb`는 다음 파 적 체력 `×1.25` 도전 → 클리어 시 생명 `+3`(최대 `20`) + `80g`.
- **맵 균형 & 이속 상한**: `windingValley.enemySpeedMult = 1.0`, `taijiSpiral.enemySpeedMult = 1.07`. 천겁·질풍·태극 회오리 중첩 시 최종 이속은 `일반 108px/s · 보스/중보스 85px/s` 상한으로 클램프(질풍 돌진 기믹만 일시적 예외).
- **3단 배속 & 사운드**: `1x → 2x → 3x → 1x`, `#btn-audio` `loud(0.64) → soft(0.34) → muted(0)` 순환, `M` 키 음소거/직전 모드 복원.
