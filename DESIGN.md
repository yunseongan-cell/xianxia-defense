# 선협 오행 진법 디펜스 — 설계 문서 (v0.5.2)

> 로컬 `index.html` 더블클릭(`file://`) 실행 보장 (ES Module 미사용, 외부 에셋 0건, 단방향 모듈 분리 구조 유지 · 단일 헌법 [`RULES.md`](RULES.md))

---

## 1. 아키텍처 (6개 JS 모듈 분리 · 단방향 흐름)
- **`data.js` (`window.GAME_DATA`)**: `version: '0.5.2'`, `CONFIG`(`maxLives=20`, `mythicAwakenCost=120`, `towerMoveCost=25`, `relicFreeRerollsPerRun=1`, `relicPaidRerollCost=40`, `mythicRefineBaseCost=140`, `mythicRefineStepCost=60`, `mythicMaxRefineLevel=5`, `maxVulnBonusPct=1.0`), `REALMS`(Lv.1~5 + `DAESEUNG_CONFIG` `dmgMultPerStack=1.12`), `MAPS` 2종(`windingValley` `enemySpeedMult=1.0` / `taijiSpiral` `enemySpeedMult=1.07`), `SPIRIT_VEINS` 5속성, `MYTHIC_AWAKENINGS` 4신화×2분기(8종), `GLOBAL_SYNERGIES` 3단계(`2/4/6 극의`) + 주속성 5종 `harmony`, `RELICS` 14종, `UNEXPECTED_EVENTS` 9종(`spirit_herb` 추가), `BOSS_AFFIXES` 5종, `TRIBULATION_CURSES` 4종, 19종 진법, 15파 3막.
- **`engine.js` (`window.GameEngine`)**: DOM·Audio 무의존 순수 시뮬레이션 (`schemaVersion: 3`).
  - 신화 2택1 각성(`getMythicAwakeningOptions`, `awakenTower`), 준비 단계 진법 이전(`getMoveTowerCost`, `canMoveTower`, `moveTower`), 무한 신화 제련(`getMythicRefineInfo`, `refineMythicTower`).
  - `getFusionOptions`에서 현재 공명 중인 영맥의 주속성과 융합 결과의 `primaryElement`가 달라지는 경우 `breaksResonance: true` · `brokenVeinName`을 SSOT 산출.
  - `stepSimulation` 시작 시 모듈 로컬 O(1) 시너지 캐시 갱신(상태 비오염), `applyDamage` 단일 취약 합연산 버킷(`vulnPct <= 1.0`, 최대 `×2.0`, `bossDamagePct` 별도 승산), `actual` 정수 반올림 정규화(`combatStats`·`tower.totalDamage` IEEE-754 소수점 드리프트 0건), `metal` 6극의 40% 방어 관통(`rawEffArmor` 산출 후 적용), `sword_slayer` 보호막 구간 한정 `×1.6`, `onEnemyKilled` `if (depth >= 1) return;` 하부 연쇄 재귀 차단, 처치 골드 플로팅 텍스트 `+N` 단일화(보너스 시 청옥 `#2dd4bf` 컬러 구분) 및 치명타 `N!` 축약.
  - 판당 무료 유물 리롤 1회(`relicFreeRerollsRemaining`) + `40g` 유료 리롤, `lives <= 5` 저체력 이벤트 자동 필터링, `spirit_herb` 최대 생명 `20` 상한.
- **`render.js` (`window.GameRender`)**: `state` 읽기 전용 DPR 캔버스 렌더러(`Math.random()` 0건). 신화 각성 분기 오라, 제련 별 표식(`★1~★5`), 진법 이전(`uiState.movingTowerId`) 호버 프리뷰, `awaken`/`refine`/`move` 로컬 타격감 피드백, 로컬 타워 발사 반동(3.5px 킥백 → 0.11초 복귀), 로컬 적 피격 백색 플래시(0.065초 · DoT 미세틱 필터링), 캔버스 배지 다이어트(비선택 공명 `✦` · 위압 `▼`).
- **`ui.js` (`window.GameUI`)**: 비파괴 라이브 패치, `.canvas-frame` 내부 상단 반투명 오버레이 `#boss-bar`(레이아웃 점프 0px), 선협 4색(먹·옥·금·주홍 인장) 리스킨, 3단 볼륨 인라인 SVG 버튼(`#btn-audio`: `loud`/`soft`/`muted`), `1x/2x/3x` 배속(`aria-pressed`), 시너지 6극의(`.syn-pill.is-tier-6`) 및 `오행(주)` 간결 표기, PC `1280×860` 1화면 수납 컴팩트 인스펙터(`.awaken-panel`/`.awaken-grid`/`.awaken-badge`, `.refine-section`/`.refine-btn`, `.fusion-btn.is-vein-break`/`.fusion-btn-warn`, `.move-btn`), 계약 칩 3분기, 보스 생존 중 `#boss-preview-bar` 라이브 숨김.
- **`audio.js` (`window.GameAudio`)**: 외부 파일 0건의 순수 Web Audio 절차적 동양풍 오음계(`C-D-E-G-A`) 신시사이저 20종(기존 17종 펀치업 + `awaken`/`refine`/`move`). 3단 볼륨 모드(`loud: 0.64`, `soft: 0.34`, `muted: 0`), `localStorage('xianxia_td_audio_mode')` 저장 및 구버전 `xianxia_td_muted === '1'` 자동 마이그레이션, `M` 키 음소거/직전 비음소거 모드 복원, `DynamicsCompressorNode(threshold -15, ratio 6)`, 전용 LCG PRNG, `MAX_VOICES = 8` + 고중요 효과음(`bossKill`/`bossSpawn`/`awaken`/`mythicFuse`/`victory`/`defeat`/`realmUp`/`refine`) 선점 회수(15ms 페이드아웃).
- **`main.js`**: 단일 `state`, RAF 1회 등록(`dt <= 0.05s`, `1x/2x/3x` 서브스텝 1/2/3회), `uiState.movingTowerId` 관리(모든 상태 전이·자기 칸·우클릭·ESC 해제, 단축키 `V`), `#btn-audio` 3단 순환 vs `M` 키 음소거 토글 분리, `fxEvents` 분배.

---

## 2. v0.5.2 핵심 시스템 규칙 (SSOT)

### 2.1 신화 4종 2택1 Transformative 분기 각성 (`MYTHIC_AWAKENINGS`, `120g`)
- `phase === 'ready' || phase === 'wave'` 및 `!state.codexOpen`에서 미각성 Tier 3 신화당 1회 영구 선택, 비용 `120g`은 `tower.investedGold`에 합산되어 판매 환급 연동.
1. **만검귀종 (`earth+metal+wood`)**:
   - **A · 참마검선 (`sword_slayer`)**: 처형 잃은 체력 `3.5% → 5.5%`, 처형 상한 `×2.0`, `opts.shieldDamageMult = 1.6` (보호막 차감 구간에만 적용, 파괴 초과분은 비증폭 피해만 HP 전달).
   - **B · 만검강림 (`sword_rain`)**: 착탄 `5타`마다 사거리 내 최대 `6기`에게 `공격력 ×1.10` 비검 소나기 + `armorShred(10 + mods.armorShredFlat + earthVeinShredBonus, 4.0s)` (재귀 치명·시너지 없음).
2. **태극빙뢰 (`metal+water+wood`)**:
   - **A · 구천뢰옥 (`thunder_prison`)**: `chainLightning` 대상 `6기` · 반경 `175` · 피해 `95%` 확장 (기존 맹독·둔화 전염 유지, 이중 호출 금지).
   - **B · 절대영도 (`absolute_zero`)**: `slow 50%`, 착탄 `4타`마다 주 대상 반경 `85px` 강제 빙결(`1.0s`, 보스 `0.5s`, CC 면역 준수) + 방무 쇄빙 피해 `(140 + currentWave * 18) * (1 + realm.synergyBonus)` (보스 CC 면역 중에도 정상 적용).
3. **삼매진화 (`fire+metal+wood`)**:
   - **A · 홍련업화 (`crimson_lotus`)**: `splash` 반경 `120`, `enemy.statuses.poison`에 독립 플래그 `crimsonLotus`/`crimsonLotusTowerId` OR 보존, 사망 시(`depth < 1`) 반경 `110px`에 `min(450 + currentWave * 35, round(maxHp * (isBoss||isMidBoss ? 0.02 : 0.08)))` 2차 폭발 + 화독 전염(`depth: depth + 1`).
   - **B · 단화연성 (`alchemy_flame`)**: 기본 치명타 `48%`, 치명 배율 `2.8배` 오버라이드(시너지·유물 가산 전), 화독 사망 추가 영석 `+9g` 대체(합산 금지).
4. **혼원지옥 (`earth+fire+water`)**:
   - **A · 팔문금쇄 (`eight_gates`)**: 장판 반경 `108`, 지속 `5.5s`, 방깎 `-18`, 장판 틱마다 `enemy.statuses.vulnerable = { pct: 0.18, remaining: 1.5 }` 부여.
   - **B · 천지개벽 (`heaven_quake`)**: `heaven_quake` 보유 타워가 장판을 `stacks >= 3`으로 갱신 시(장판 쿨다운 `2.5s`) 반경 `130px` 대지진(`공격력 ×3.2` + `0.7s` 기절, 보스 `0.35s`).

### 2.2 전역 시너지 3단계 (`2 / 4 / 6 극의`) + 주속성 5종 `오행조화`
- **`metal` (6 · 만검극의)**: 치명타 `+18%`, 검기 연쇄 `3명` (`120%`), 치명타 시 `rawEffArmor` `40%` 관통.
- **`wood` (6 · 만독극의)**: 독 틱 `+65%`, 독 폭발 `140px` (`{ base: 36, perWave: 7 }`), 독 표식 적 취약 `+12%`.
- **`water` (6 · 빙하극의)**: `2타`마다 빙결 `1.3s`, 쇄빙 `{ base: 64, perWave: 11 }`, 둔화·빙결 적 취약 `+10%`.
- **`fire` (6 · 업화극의)**: 광역 반경 `+45%`, 화상 `{ base: 11, perWave: 2.2 }`, 사망 폭발 `90px` (`{ base: 28, perWave: 6 }`) + 화상 재전염(`depth: depth + 1`).
- **`earth` (6 · 후토극의)**: `2타`마다 `140px` 대지진(방깎 `-12`, 기절 `0.75s`, 피해 비율 `1.15`).
- **`harmony` (`오행(주)` 5/5)**: 전장 타워의 `primaryElement` 5종(`金·木·水·火·土`) 모두 배치 시 착탄 `22%` 확률 `85px` 방무 오행 낙뢰(`{ base: 35, perWave: 11 }`).
- **단일 취약 합연산 버킷 (`applyDamage`)**: `eight_gates(+18%)` · `wood6(+12%)` · `water6(+10%)` · `relic_plague_lord(+12%)` · `relic_frost_heart(+22%)` · `relic_earth_shatter(0방어 +15%)` 합산 상한 `1.0` (최대 `×2.0`), `bossDamagePct`는 별도 승산.

### 2.3 기연 유물 14종 · 준비 단계 진법 이전 · 무한 신화 제련
- **유물 14종 & 리롤 절제**: 기존 8종 + `검심통명`(`relic_crit_master`), `만독불침`(`relic_plague_lord`), `빙심결`(`relic_frost_heart`), `화염핵`(`relic_inferno_core`), `파갑진`(`relic_earth_shatter`), `지맥통달`(`relic_vein_master`, 획득 즉시 `freeMovesRemaining += 1` + 공명 `×1.18`). 판당 무료 리롤 `1회`(`state.relicFreeRerollsRemaining`), 소진 후 `40g` 유료 리롤.
- **진법 이전 (`moveTower`, 단축키 `V`)**: `phase === 'ready' && !codexOpen` 전용. 웨이브당 무료 `1회`(`지맥통달` 보유 시 `2회`), 추가 `25g`(`investedGold` 미합산), 자기 칸 클릭 시 비용 0 취소.
- **무한 신화 제련 (`refineMythicTower`, `endlessUnlocked`)**: 최대 `★5`, 비용 `140 + level × 60g`, 소속 3속성 중 2속성으로 구성된 Tier 2 1기 흡수(우선순위: 영맥 밖 → 비공명 → 공명 → 공용 T2 → 전용 T2 → 낮은 `investedGold` → 최근 ID). 단계당 최종딜 `×1.16` + 공속 `+5%`, `investedGold`/`totalDamage`/`kills` 승계. `대승`은 `dmgMultPerStack = 1.12`로 보조화.

### 2.4 이벤트 필터링 · 맵 균형 · 3단 배속 · 사운드 펀치업
- **저체력 필터링 & `천년 영약 채취` (`spirit_herb`)**: `lives <= 5`일 때 `blood_pact`/`qi_deviation` 랜덤 풀 제외. `spirit_herb`는 다음 파 적 체력 `×1.25` 도전 → 클리어 시 생명 `+3`(최대 `20`) + `80g`.
- **맵 균형**: `windingValley.enemySpeedMult = 1.0`, `taijiSpiral.enemySpeedMult = 1.07` (`getEffectiveEnemyStats(..., mapId)` 반영).
- **3단 배속**: `1x → 2x → 3x → 1x`, `frameLoop` 고정 `dt` 서브스텝 `1/2/3`회.
- **사운드 3단 모드**: `#btn-audio` 클릭 `loud(0.64) → soft(0.34) → muted(0)` 순환, `M` 키 음소거/직전 비음소거 모드 복원.
