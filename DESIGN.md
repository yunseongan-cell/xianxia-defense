# 선협 오행 진법 디펜스 — 설계 문서 (v0.4.2)

> 로컬 `index.html` 더블클릭(`file://`) 실행 보장 (ES Module 미사용, 외부 에셋 0건, 단방향 모듈 분리 구조 유지)

---

## 1. 아키텍처 (6개 JS 모듈 분리 · 단방향 흐름)
- **`data.js` (`window.GAME_DATA`)**: `version: '0.4.2'`, `CONFIG`, `REALMS`(Lv.1~5 + `DAESEUNG_CONFIG` Lv.6+ 무한), `MAPS` 2종(`windingValley` 33칸 / `taijiSpiral` 35칸) 외곽 영맥 좌표 + `SPIRIT_VEINS` 5속성(주속성 공명 전용), `BOSS_AFFIXES` 5종, `TRIBULATION_CURSES` 4종, `UNEXPECTED_EVENTS` 8종, 웨이브 비례 6종 전역 시너지(`{ base, perWave }`), 19종 전 진법 명시적 `primaryElement` (Tier 1 5종 · Tier 2 10종, 상점가=재료원가 100% 일치 · Tier 3 신화 4종, `+160g`), 기연 유물 8종, 15파 3막. *(v0.4.1 대비 밸런스 수치 0% 변경)*
- **`engine.js` (`window.GameEngine`)**: DOM·Audio 무의존 순수 시뮬레이션 (`schemaVersion: 3`). `getPathData(mapId)`/`isPathCell(col, row, mapId)` 동적 경로, `canBreakthroughRealm(state)`/`breakthroughRealm(state)` 경지 돌파 SSOT(15파 격파 후 대승 해금), `isTowerResonantWithVein(towerDef, vein)` 주속성 공명 전용 5영맥, 무한모드 신화 상한(최대 4기) 및 배치 상한(최대 20기) 단계 해방, 5종 보스 칭호 런타임, 8종 돌발 기연·심마(`phase: 'event'`) & 계약 정산, 천겁 재앙 4종, 전투 결산 `combatStats`(상호 배타 피해 집계 + `lastLeak`), 순수 이벤트 큐 `state.fxEvents`(FIFO 상한 32) 및 `Engine.drainFxEvents(state)`, FIFO 상한(`maxVfx=80`/`maxFloatingTexts=40`/`maxHazards=12`).
- **`render.js` (`window.GameRender`)**: `state` 읽기 전용 DPR 캔버스 렌더러. 동적 맵 경로, 외곽 오행 영맥 공명/미공명 시각 분리, 보스 칭호 5종 시각 피드백, Tier 3 신화 오라, 6종 시너지 VFX, 및 `pushFeelEvents(events)`/`resetFeel()` 로컬 타격감(고임팩트 셰이크 캡 `<= 7px`, 히트 플래시, 비네트).
- **`ui.js` (`window.GameUI`)**: 비파괴 라이브 패치(`data-locked="1"` 이중 가드), 0파 `[맵 선택]`/`[입문·천겁]`/`[.curse-badge]`, 음소거 토글 `#btn-audio` (`syncAudioButton()`), 인라인 `[.boss-preview-bar]`(예고/칭호 분기), `[.realm-btn]`(단축키 `L`), `[.event-modal]`, 주속성 영맥 공명/미공명 인스펙터, `[조합표]` 모달, 승리/패배 전투 결산 리포트(`#result-report.battle-report`).
- **`audio.js` (`window.GameAudio`)**: 외부 파일 0건의 순수 Web Audio 절차적 동양풍(오음계 `C-D-E-G-A`) 신시사이저. 전용 LCG PRNG(`Math.random()` 호출 0건), `DynamicsCompressorNode -> MasterGain(0.32) -> destination`, `MAX_VOICES = 8`(저우선순위 `>= 6` 선제 드롭, 이중 보이스 회수), 카테고리별 쿨다운, Autoplay `unlock()`, `localStorage('xianxia_td_muted')` 안전 가드.
- **`main.js`**: 단일 `state`, RAF 1회 등록(`dt <= 0.05s`, 2배속 서브스텝 2회), 매 프레임 및 유저 클릭/단축키 액션 직후 `Engine.drainFxEvents(state)` → `GameAudio.handleEvents` + `GameRender.pushFeelEvents` 분배, 최초 `pointerdown`/`keydown` 오디오 `unlock()`, 모달 무관 전역 `M` 음소거 토글(한글 IME 대응), `[재시작]` 시 직전 난이도·맵 유지 + `GameRender.resetFeel()`.

---

## 2. v0.4.2 핵심 시스템 규칙 (SSOT)

### 2.1 롤체식 [영석 경지 돌파] (`REALMS` & `DAESEUNG_CONFIG`)
| Lv | 경지명 | 비용 (입문) | 기본 배치 상한 | 기본 신화 상한 (입문/천겁) | 상점 2성 | 전역 패시브 (단일 대체값) |
|---:|---|---:|---:|:---:|---:|---|
| 1 | 연기 | 시작 | 6 | 0 / 0 | 0% | 기본 |
| 2 | 축기 | 80g | 9 | 0 / 0 | 12% | 공격력 +5% |
| 3 | 금단 | 180g | 12 | 2 / 2 | 22% | **신화 융합 해금**, 공격력 +10% |
| 4 | 원영 | 320g | 14 | 3 / 2 | 35% | 공격력 +10%, 최종딜 ×1.12 (천겁 ×1.18) |
| 5 | 화신 | 480g | 16 | 3 / 2 | 45% | 공격력 +10%, 최종딜 ×1.22 (천겁 ×1.32), 시너지·처형 상한 +25% |
| 6+ (`k=lv-5`) | 대승 `k`중 | `360 + (k-1)×120g` | `16+보너스` | `최대 4기` | 50% | **15파 격파 후 해금**, Lv.5 기준 최종딜 `×1.18^k`, 시너지·처형 상한 `+(25+20k)%` |

- **`대승(Lv.6+)` 해금 가드 (`canBreakthroughRealm` / `breakthroughRealm`)**: `state.realmLevel >= 5 && !state.endlessUnlocked`이면 차단 (`'15파 격파(무한모드) 후 대승 해금'`).
- **무한모드 신화·배치 상한 해방 (`checkWaveComplete`)**:
  - `getMaxMythics(state)`: `realmLevel < 3 ? 0 : Math.min(4, realm.maxMythics[diff] + endlessMythicBonus)`
  - `getMaxTowers(state)`: `realm.maxTowers + endlessMaxTowersBonus`
  - **15파 격파(승리 직전)**: `endlessUnlocked = true`, `endlessMythicBonus += 1` (입문 `3→4기`, 천겁 `2→3기`).
  - **무한 보스(18/21/24파...) 격파(`openRelicModal` 직전)**: `getMaxMythics(state) < 4`이면 `endlessMythicBonus += 1`(천겁 18파 `3→4기`), 이미 4기 도달 시 `endlessMaxTowersBonus = Math.min(4, endlessMaxTowersBonus + 1)` (배치 상한 `16 → 17 → ... → 20기`).
- **3조건 신화 가드 (`fuseTower` & `getFusionOptions`)**: ① `realmLevel < 3` 잠금, ② 동일 신화 고유 1기, ③ 전장 신화 총 보유 상한(`getMaxMythics(state)`).

### 2.2 2종 맵 + 외곽 오행 영맥 & 19종 주속성(`primaryElement`) 공명
- **`windingValley` (구곡 계곡, 33칸)** 외곽 영맥 후보 9칸: `(3,0), (2,0), (3,5), (5,3), (8,3), (10,5), (12,5), (6,8), (14,4)`.
- **`taijiSpiral` (태극 회오리, 35칸)** 외곽 영맥 후보 9칸: `(5,0), (11,0), (3,4), (3,6), (6,8), (11,8), (14,3), (14,5), (11,4)`.
- **19종 전 진법 명시적 `primaryElement`** (`color === BASE_TOWERS[primaryElement].color`, 공용 2성 `color !== secondaryColor` 보장):
  - **금(`metal`, `#fef08a`)**: `metal`, `metal+water`, `earth+metal`, `earth+metal+wood`(만검귀종)
  - **목(`wood`, `#2dd4bf`)**: `wood`, `metal+wood`, `earth+wood`
  - **수(`water`, `#60a5fa`)**: `water`, `water+wood`(빙독), `fire+water`, `metal+water+wood`(태극빙뢰)
  - **화(`fire`, `#ff5a36`)**: `fire`, `fire+metal`(검화), `fire+wood`, `fire+metal+wood`(삼매진화)
  - **토(`earth`, `#c26d1f`)**: `earth`, `earth+fire`(용암), `earth+water`, `earth+fire+water`(혼원지옥)
- **주속성 전용 공명 (`Engine.isTowerResonantWithVein(towerDef, vein)`)**:
  - `towerDef.primaryElement === vein.element`일 때만 발동 (`mult = 1`). 불일치 시 **보너스 0% (`mult = 0`)**.
  - `금맥`: 공속 `+25%` + 치명타 확률 `+15%` (기존 `crit` 미보유 시 `{ type: 'crit', chance: 0.15, multiplier: 2.0 }` 생성 후 표준 `metalCritBonus` 상한 `0.85`·`critMultAdd` 일관 합산).
  - `목맥`: 독·장판 틱 피해 `×1.35` (곱연산) + 직타/독 표식 처치 시 적 1기당 최대 단 1회 `+2g` (목 시너지 전염 독에는 `woodVeinKillBonus: false`, 천겁 `goldMult` 미감산).
  - `수맥`: 사거리 `+60` (`maxRange: 340` 상한 준수).
  - `화맥`: 최종 피해 `×1.25` (곱연산, 독·장판 상속) + `splash`/`hazard` 반경 `+20%`.
  - `토맥`: `armorShred +4` (미보유 시 `{ amount: 4, duration: 3.5 }` 신규 생성, 기존 `hazard.armorShredAmount`·토 지진 `shredAmount`에도 `+4`) + `splash`/`hazard`/토 지진 반경 `+25%`.
- `findIngredientTower` 흡수 우선순위: 영맥 밖 → 비공명 영맥 → 공명 영맥.

### 2.3 15파 3막 + 무한모드(`16파~`) + 보스 칭호 5종
- **스토리 15파 Tightening**:
  - `midboss2` (10파 천년 요수왕): `18,000 HP`, `armor 13`, `regen 24/s`.
  - `boss` (15파 태고 마존 & 무한 보스 원형): `38,000 HP`, `armor 15`, `regen 24/s`.
  - `11~14파 scale`: `11: (1.40, 1.05, +1)`, `12: (1.65, 1.08, +2)`, `13: (1.95, 1.10, +3)`, `14: (2.30, 1.12, +4)`.
- **무한모드(`16파~`, `k = waveNumber - 15`)**:
  - 일반 파: `hpMult = 2.30 × 1.18^k`, `spdMult = min(1.42, 1.12 + 0.022k)`, `armorAdd = 4 + floor(k/2)`.
  - 무한 보스(매 3파: 18, 21, 24...): `bossHpMult = 1.16^k`, `spdMult = min(1.42, 1 + 0.022k)`, `armorAdd = floor(k/2)` + 칭호 2종 + 유물/강화 3택1 + 신화/배치 상한 해방.
- **보스 칭호 5종 (`BOSS_AFFIXES`)**: `[철갑]`, `[분열]`, `[위압]`, `[질풍]`, `[재생]` (기존 v0.4 규칙 동일 유지).

### 2.4 전투 결산 리포트 (`state.combatStats`) & 돌발 기연·천겁 재앙
- `state.combatStats = { totalDamage: 0, byTowerType: {}, bySynergy: {}, lastLeak: null }`.
- `applyDamage`에서 실제 차감 피해 `actual = shieldDmg + hpDmg`를 `sourceSynergyId`(`metal`/`wood`/`water`/`fire`/`earth`/`harmony`) vs `sourceTowerTypeId`에 상호 배타 기록 → `totalDamage === sum(byTowerType) + sum(bySynergy)` 0% 오차 보장.
- 유출 시 `lastLeak = { wave, enemyId, enemyName, affixes, curseId, livesLost, instantDefeat }` 기록 (최종보스 유출 시 `state.lives = 0` 직전 `livesLost` 캡처).
- `#result-overlay` 내부 `#result-report.battle-report`에 MVP TOP 3 진법, 전역 시너지 총 기여, 패배 돌파 원인(`.report-cause.is-defeat`) / 승리 해방 안내(`.report-cause.is-victory`) 표시.
- 돌발 기연·심마 8종 및 천겁 재앙 4종(`철갑겁`, `질풍겁`, `혈재생겁`, `금령겁`) v0.4 규칙 100% 보존.

### 2.5 동양풍 절차적 사운드 & 타격감 이벤트 파이프라인 (`v0.4.2`)
- **순수 이벤트 큐 (`state.fxEvents`, FIFO 상한 `32`, `Engine.drainFxEvents(state)`):**
  - 시뮬레이션 엔진은 `{ id, type, x, y, intensity, color, element }` 순수 데이터 객체만 적재하며 DOM·Audio·전역 RNG에 일절 의존하지 않음.
  - 상한 `32` 초과 시 저우선순위(`hit`/`kill`)를 우선 제거(없으면 `shift()`).
  - **발행 15종:** `hit`/`crit`(투사체 착탄 1회당 1회·상호배타), `kill`/`bossKill`(`isBoss || isMidBoss` 판별·상호배타), `bossSpawn`(`isBoss || isMidBoss`), `freeze`, `lightning`(태극빙뢰 연쇄 + 오행 낙뢰), `quake`, `leak`, `build`, `fuse`/`mythicFuse`(상호배타), `breakthrough`, `victory`, `defeat`(중복 차단). UI 보조 2종(`uiClick`, `error`)은 `main.js`에서 직접 재생.
- **절차적 동양풍 Web Audio (`window.GameAudio`, `audio.js`):**
  - 오음계(`C-D-E-G-A`) 기반 17종 합성 (`hit` 극저볼륨 `0.06` 낮은 목탁/죽간 35ms로 연사 귀 피로 차단).
  - 전용 LCG PRNG로 `±5%` 피치 변주 및 1회 캐시 노이즈 버퍼 생성 (`Math.random()` 0건).
  - `DynamicsCompressorNode → MasterGain(0.32) → destination`, `MAX_VOICES = 8`(저우선순위 `>= 6` 드롭), `onended` + `setTimeout` 이중 보이스 회수, 카테고리 쿨다운(`hit 80ms`, `kill 70ms`, `crit 95ms`, `freeze/lightning 110ms`, `quake 130ms`, `leak 160ms`, `uiClick 45ms`).
  - 음소거 버튼 `#btn-audio` 및 모달 무관 전역 단축키 `M`(`e.code === 'KeyM' || e.key === 'm' || e.key === 'M'`), `localStorage('xianxia_td_muted')` 안전 저장.
