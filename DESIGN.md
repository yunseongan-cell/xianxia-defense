# 선협 오행 진법 디펜스 — 설계 문서 (v0.4)

> 로컬 `index.html` 더블클릭(`file://`) 실행 보장 (ES Module 미사용, 5파일 분리 단방향 구조 유지)

---

## 1. 아키텍처 (5파일 분리 · 단방향 흐름)
- **`data.js` (`window.GAME_DATA`)**: `CONFIG`, `REALMS`(Lv.1~5 + `DAESEUNG_CONFIG` Lv.6+ 무한), `MAPS` 2종(`windingValley` 33칸 / `taijiSpiral` 35칸) + `SPIRIT_VEINS` 5속성, `BOSS_AFFIXES` 5종, `TRIBULATION_CURSES` 4종, `UNEXPECTED_EVENTS` 8종, 웨이브 비례 6종 전역 시너지(`{ base, perWave }`), Tier 1(5) · Tier 2(10, 상점가=재료원가 100% 일치) · Tier 3 신화(4, `+160g`), 기연 유물 8종(`상단 영맥` 포함), 15파 3막.
- **`engine.js` (`window.GameEngine`)**: DOM 무의존 순수 시뮬레이션 (`schemaVersion: 3`). `getPathData(mapId)`/`isPathCell(col, row, mapId)` 동적 경로, `breakthroughRealm(state)` 경지 돌파 SSOT, 3조건 신화 가드, 오행 영맥 2배 공명, 5종 보스 칭호 런타임, 8종 돌발 기연·심마(`phase: 'event'`) & 계약 정산, 천겁 재앙 4종, 무한모드(`16파~`) 연속 스케일링, FIFO 상한(`maxVfx=80`/`maxFloatingTexts=40`/`maxHazards=12`).
- **`render.js` (`window.GameRender`)**: `state` 읽기 전용 DPR 캔버스 렌더러. 동적 맵 경로, 오행 영맥 타일 3칸, 보스 칭호 5종 시각 피드백, Tier 3 신화 오라, 6종 시너지 VFX.
- **`ui.js` (`window.GameUI`)**: 비파괴 라이브 패치(`data-locked="1"` 이중 가드), 0파 `[맵 선택]`/`[입문·천겁]`/`[.curse-badge]`, 인라인 `[.boss-preview-bar]`, `[.realm-btn]`(단축키 `L`), `[.event-modal]`, 영맥·위압 오라 인스펙터, 6단 정밀 `[조합표]` 모달.
- **`main.js`**: 단일 `state`, RAF 1회 등록(`dt <= 0.05s`, 2배속 서브스텝 2회), `[재시작]` 시 직전 난이도와 맵 모두 유지, `choice`/`event`/`codex`/`victory`/`gameover` 전역 입력 차단.

---

## 2. v0.4 핵심 시스템 규칙 (SSOT)

### 2.1 롤체식 [영석 경지 돌파] (`REALMS`)
| Lv | 경지명 | 비용 (입문) | 배치 상한 | 신화 상한 (입문/천겁) | 상점 2성 | 전역 패시브 (단일 대체값) |
|---:|---|---:|---:|:---:|---:|---|
| 1 | 연기 | 시작 | 6 | 0 / 0 | 0% | 기본 |
| 2 | 축기 | 80g | 9 | 0 / 0 | 12% | 공격력 +5% |
| 3 | 금단 | 180g | 12 | 2 / 2 | 22% | **신화 융합 해금**, 공격력 +10% |
| 4 | 원영 | 320g | 14 | 3 / 2 | 35% | 공격력 +10%, 최종딜 ×1.12 (천겁 ×1.18) |
| 5 | 화신 | 480g | 16 | 3 / 2 | 45% | 공격력 +10%, 최종딜 ×1.18 (천겁 ×1.24), 시너지·처형 상한 +25% |
| 6+ (`k=lv-5`) | 대승 `k`중 | `380 + (k-1)×140g` | 16 | 3 / 2 | 50% | Lv.5 기준 최종딜 `×1.16^k`, 시너지·처형 상한 `+(25+20k)%` |

- **상점 2성 확률 단일 원천**: `Math.min(0.75, realm.tier2Chance + globalMods.shopTier2Bonus)`
- **시너지·처형 공식**: `realmSynergyBonus`는 고정 피해 시너지(`목`/`수`/`화`/`오행`)에 `(1 + synergyProcDamagePct) * (1 + realmSynergyBonus)`로 적용하고 `만검귀종` `execute.maxBonus = Math.round(160 * (1 + realmSynergyBonus))` 적용. 비율 시너지(`금`/`토`)는 이미 경지 배율이 반영된 `proj.damage`만 상속(이중 곱셈 방지). 독·장판 틱 피해에도 경지 공격력/최종딜 배율 일관 적용.
- **3조건 신화 가드 (`fuseTower` & `getFusionOptions`)**: ① `realmLevel < 3` 잠금, ② 동일 신화 고유 1기, ③ 전장 신화 총 보유 상한(`입문 3 / 천겁 2`).

### 2.2 2종 맵 + 오행 영맥(명당) 3칸
- **`windingValley` (구곡 계곡, 33칸 / 1,980px)** · **`taijiSpiral` (태극 회오리, 35칸 / 2,100px)**.
- `setMap(state, mapId)`: `currentWave === 0 && phase === 'ready' && !codexOpen`에서만 허용. 배치 타워 100% 환불 후 영맥 3칸 재추첨.
- **오행 영맥 5속성** (타워 `elements`에 동일 속성 포함 시 **2배 공명**):
  - `금맥`: 공속 `+10% / +20%` · `목맥`: 독·장판 틱 `+12% / +24%` · `수맥`: 사거리 `+18 / +36` · `화맥`: 공격력 `+10% / +20%` · `토맥`: 기존 `armorShred`/`hazard.armorShredAmount`/토 지진 `shredAmount` `+2 / +4` & `splash`/`hazard.radius`/토 지진 반경 `+12% / +24%` (없는 효과 신규 생성 안 함).
- `findIngredientTower`는 동일 1성 재료 중 **영맥 타일 밖 타워**를 우선 흡수.

### 2.3 15파 3막 + 무한모드(`16파~`) + 보스 칭호 5종
- **스토리 15파**: 1~14파 입문 누적 기본 수입 `3,856g`(초기 `145g` 포함), 5파 `철갑 요수장`(칭호 1), 10파 `천년 요수왕`(입문 1 / 천겁 2), 15파 최종보스 `태고 마존`(42,000 HP, 칭호 2). 기연 유물 `relicWaveNumbers: [3, 6, 9, 12]`.
- **무한모드(`16파~`, `k = waveNumber - 15`)**:
  - 일반 파: `hpMult = 2.0 × 1.22^k`, `spdMult = min(1.42, 1.10 + 0.025k)`, `armorAdd = 4 + floor(k/2)`.
  - 무한 보스(매 3파: 18, 21, 24...): `boss`(42,000 HP) 기준 `hpMult = 1.22^k`, `spdMult = min(1.42, 1 + 0.025k)`, `armorAdd = floor(k/2)` + 2파 전 선예고 칭호 2종 + 격파 시 유물/강화 3택1.
- **보스 칭호 5종 (`BOSS_AFFIXES`)**:
  - `[철갑]`: HP ≤ 50% 최초 1회 최대체력 18% 보호막 + 유지 중 방어 +6 (`ignoreArmor`도 보호막 우선 차감).
  - `[분열]`: HP ≤ 66%/33% 각 1회 `splitMinion` 4기(천겁 5기) 소환 (`maxHp = max(160, round(boss.maxHp * 0.045))`, 출구 30px 전 클램프, 스냅샷 루프로 동시 피격 방지).
  - `[위압]`: `updateTowers` 선행 갱신, 반경 150px 내 공속 `×0.7` (비중첩, 보스 사망·웨이브 종료 시 즉시 해제).
  - `[질풍]`: 초기 쿨 `5.5s`(이후 `6.0s`) → `0.8s` 예고(정상 이동) → `1.5s` 돌진(둔화 무시 `×1.45`, 빙결·경직 시 정지).
  - `[재생]`: 기본 `+0.4% maxHp/s`, HP ≤ 50% 시 `×2` (독 `60%` 억제 적용).

### 2.4 돌발 기연·심마 8종 & 천겁 재앙 4종
- **돌발 이벤트 (`phase: 'event'`)**: 비-기연 웨이브(`2파~`) 종료 시 25% 확률(4파 연속 미발생 시 확정). 8종(`혈서 계약`, `광폭 도발`, `천마 투자`, `파천 마검`, `탐욕 대진`, `주화입마`, `비경 상인`, `영단 제련`) 중 1건 출현.
  - 악용 방지: `혈서 계약`(`lives <= 3` 비활성), `주화입마`(`lives <= 4` 비활성), `천마 투자`(`gold < 20` 비활성, `floor(gold*0.5)` 예치 → `2배` 반환), 이벤트 영석 보상은 천겁 `goldMult` 미감산, `14파→15파` 계약은 `victory` 전이 직전 우선 정산.
  - `영단 제련` 65% 대성공 시 `pendingEvent = null` 선행 정리 후 `openRelicModal` 직결(`pausedBeforeModal` 보존).
- **리롤 공식**: 무료 리롤(`freeRerolls`) 우선 `0g` 소진, 유료 시 `max(minCost, min(maxCost, base + count*step) + curseRerollAdd + relicRerollAdd - rerollDiscount)`.
- **천겁(하드 모드)**: `hpMult: 1.2, speedMult: 1.05, goldMult: 0.9` + 0파 공개 재앙 4종(`철갑겁`, `질풍겁`, `혈재생겁`, `금령겁`).
- **독 사망 추가 영석**: 1성 `+2` / 2성(공용 `목` 합진 포함) `+3` / 신화 `+5`.
