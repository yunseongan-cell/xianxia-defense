/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.6.0 — 통합 설계도 (window.GAME_DATA)
 * --------------------------------------------------------------------------
 * - 오행 5신화 완전 대칭(목 주속성 만독청림 신설) · 2택1 분기 각성 10종
 * - 전역 시너지 6단계 극의 · 주속성 5종 오행조화 · 천겁 이속 상한(일반108/보스85)
 * - 기연 유물 14종(판당 무료 리롤 1회 + 40g 유료) · 준비 단계 진법 이전 · 무한 신화 제련
 * - 2종 전장 맵(구곡 계곡 / 태극 회오리 +7% 이속 균형) + 외곽 오행 영맥(주속성 공명)
 * - 15파 3막 스토리 + 무한모드(16파~ · 대승 보조화) · 보스 칭호 5종 · 돌발 이벤트 9종
 * - Tier 2 10쌍 상점가 === 재료 합산 원가 100% 일치 · GAME_DATA 불변 유지
 * ========================================================================== */

(function () {
  'use strict';

  const CONFIG = {
    startingGold: 145,
    startingLives: 15,
    maxLives: 20,
    sellRefundRatio: 0.7,
    maxFrameDt: 0.05,
    poisonTickInterval: 0.5,
    burnTickInterval: 0.5,
    maxSlowRatio: 0.5,
    maxAttackSpeed: 4.5,
    maxRange: 340,
    minRange: 90,
    maxEnemySpeedNormal: 108,
    maxEnemySpeedBoss: 85,
    maxHazards: 12,
    maxHazardStacks: 3,
    hazardStackStepPct: 0.35,
    maxTowers: 16,
    maxVfx: 80,
    maxFloatingTexts: 40,
    poisonRegenReduction: 0.6,
    bossCcImmuneDuration: 3.0,
    bossCcDurationScale: 0.5,
    maxVulnBonusPct: 1.0,
    shopSlots: 4,
    shopRerollBaseCost: 15,
    shopRerollStepCost: 5,
    shopRerollMaxCost: 35,
    shopRerollMinCost: 5,
    shopTier2MaxChance: 0.75,
    mergeFeeGenericT2: 20,
    mergeFeeSignatureT2: 30,
    mergeFeeMythicT3: 160,
    mythicUnlockRealm: 3,
    uniqueMythicOnBoard: true,
    mythicAwakenCost: 120,
    towerMoveCost: 25,
    baseFreeMovesPerWave: 1,
    mythicRefineBaseCost: 140,
    mythicRefineStepCost: 60,
    mythicMaxRefineLevel: 5,
    mythicRefineDmgMultPerLevel: 1.16,
    mythicRefineAsAddPctPerLevel: 0.05,
    relicWaveNumbers: [3, 6, 9, 12],
    relicFreeRerollsPerRun: 1,
    relicPaidRerollCost: 40,
    storyWaves: 15,
    endlessBossInterval: 3,
    defaultMapId: 'windingValley',
    spiritVeinCount: 3,
    unexpectedEventChance: 0.25,
    unexpectedEventPityWaves: 4,
    difficultyPresets: {
      normal: {
        id: 'normal',
        label: '입문',
        desc: '표준 난이도 · 신화 최대 3기',
        hpMult: 1.0,
        speedMult: 1.0,
        goldMult: 1.0
      },
      hard: {
        id: 'hard',
        label: '천겁',
        desc: '적 체력 +20% · 이속 +5% · 기본 영석 -10% · 신화 최대 2기 · 재앙 1종',
        hpMult: 1.2,
        speedMult: 1.05,
        goldMult: 0.9
      }
    }
  };

  // 롤체(TFT)식 영석 경지 돌파 테이블 (Lv.1~Lv.5 단일 대체값, Lv.6+ 대승 무한)
  const REALMS = [
    {
      level: 1,
      name: '연기',
      cost: 0,
      maxTowers: 6,
      maxMythics: { normal: 0, hard: 0 },
      tier2Chance: 0,
      dmgAddPct: 0,
      dmgMult: { normal: 1.0, hard: 1.0 },
      synergyBonus: 0,
      desc: '기본 경지 (배치 6기)'
    },
    {
      level: 2,
      name: '축기',
      cost: 80,
      maxTowers: 9,
      maxMythics: { normal: 0, hard: 0 },
      tier2Chance: 0.12,
      dmgAddPct: 0.05,
      dmgMult: { normal: 1.0, hard: 1.0 },
      synergyBonus: 0,
      desc: '배치 9기 · 2성 12% · 공격력 +5%'
    },
    {
      level: 3,
      name: '금단',
      cost: 180,
      maxTowers: 12,
      maxMythics: { normal: 2, hard: 2 },
      tier2Chance: 0.22,
      dmgAddPct: 0.1,
      dmgMult: { normal: 1.0, hard: 1.0 },
      synergyBonus: 0,
      desc: '신화 융합 해금(최대 2기) · 배치 12기 · 2성 22% · 공격력 +10%'
    },
    {
      level: 4,
      name: '원영',
      cost: 320,
      maxTowers: 14,
      maxMythics: { normal: 3, hard: 2 },
      tier2Chance: 0.35,
      dmgAddPct: 0.1,
      dmgMult: { normal: 1.12, hard: 1.18 },
      synergyBonus: 0,
      desc: '배치 14기 · 신화 3기(천겁 2기) · 2성 35% · 최종딜 ×1.12(천겁 ×1.18)'
    },
    {
      level: 5,
      name: '화신',
      cost: 480,
      maxTowers: 16,
      maxMythics: { normal: 3, hard: 2 },
      tier2Chance: 0.45,
      dmgAddPct: 0.1,
      dmgMult: { normal: 1.22, hard: 1.32 },
      synergyBonus: 0.25,
      desc: '배치 16기 · 2성 45% · 최종딜 ×1.22(천겁 ×1.32) · 시너지·처형 상한 +25%'
    }
  ];

  // Lv.6+ (k = realmLevel - 5) 대승 무한 경지 설정 (15파 격파 후 해금)
  const DAESEUNG_CONFIG = {
    baseCost: 360,
    costStep: 120,
    maxTowers: 16,
    maxMythics: { normal: 3, hard: 2 },
    tier2Chance: 0.5,
    dmgAddPct: 0.1,
    baseDmgMult: { normal: 1.22, hard: 1.32 },
    dmgMultPerStack: 1.12,
    baseSynergyBonus: 0.25,
    synergyBonusPerStack: 0.2
  };

  // 2종 합리적 맵 정의 (16x9, cellSize 60, 960x540 유지)
  const MAPS = {
    windingValley: {
      id: 'windingValley',
      name: '구곡 계곡',
      shortName: '구곡 계곡',
      desc: '33칸 구불구불한 계곡 길 · 직선·긴 사거리 유리 (기본맵)',
      enemySpeedMult: 1.0,
      cols: 16,
      rows: 9,
      cellSize: 60,
      width: 960,
      height: 540,
      waypoints: [
        { col: 0, row: 1 },
        { col: 4, row: 1 },
        { col: 4, row: 7 },
        { col: 9, row: 7 },
        { col: 9, row: 1 },
        { col: 13, row: 1 },
        { col: 13, row: 7 },
        { col: 15, row: 7 }
      ],
      veinCandidates: [
        { col: 3, row: 0 },
        { col: 2, row: 0 },
        { col: 3, row: 5 },
        { col: 5, row: 3 },
        { col: 8, row: 3 },
        { col: 10, row: 5 },
        { col: 12, row: 5 },
        { col: 6, row: 8 },
        { col: 14, row: 4 }
      ]
    },
    taijiSpiral: {
      id: 'taijiSpiral',
      name: '태극 회오리',
      shortName: '태극 회오리',
      desc: '35칸 중앙 수련처 포위 선협 회오리맵 · 중앙 포위 · 적 이속 +7%',
      enemySpeedMult: 1.07,
      cols: 16,
      rows: 9,
      cellSize: 60,
      width: 960,
      height: 540,
      waypoints: [
        { col: 1, row: 1 },
        { col: 13, row: 1 },
        { col: 13, row: 7 },
        { col: 4, row: 7 },
        { col: 4, row: 4 },
        { col: 9, row: 4 }
      ],
      veinCandidates: [
        { col: 5, row: 0 },
        { col: 11, row: 0 },
        { col: 3, row: 4 },
        { col: 3, row: 6 },
        { col: 6, row: 8 },
        { col: 11, row: 8 },
        { col: 14, row: 3 },
        { col: 14, row: 5 },
        { col: 11, row: 4 }
      ]
    }
  };

  const MAP_ORDER = ['windingValley', 'taijiSpiral'];

  // 오행 영맥(명당) 5속성 — 타워 primaryElement 일치 시에만 공명 발동 (불일치 시 효과 없음)
  const SPIRIT_VEINS = {
    metal: {
      id: 'metal',
      name: '금맥',
      hanja: '金',
      color: '#fef08a',
      attackSpeedAddPct: 0.25,
      critChanceAdd: 0.15,
      critBaseMultiplier: 2.0,
      resonanceMult: 1,
      shortDesc: '공속 +25% · 치명 +15%',
      desc: '주속성 일치 시 발동 · 공속 +25% · 치명타 확률 +15%'
    },
    wood: {
      id: 'wood',
      name: '목맥',
      hanja: '木',
      color: '#2dd4bf',
      dotTickMult: 1.35,
      killBonusGold: 2,
      resonanceMult: 1,
      shortDesc: '독·장판 틱 ×1.35 · 처치 +2g',
      desc: '주속성 일치 시 발동 · 독·장판 틱 피해 ×1.35 · 처치 영석 +2g'
    },
    water: {
      id: 'water',
      name: '수맥',
      hanja: '水',
      color: '#60a5fa',
      rangeFlat: 60,
      resonanceMult: 1,
      shortDesc: '사거리 +60',
      desc: '주속성 일치 시 발동 · 사거리 +60'
    },
    fire: {
      id: 'fire',
      name: '화맥',
      hanja: '火',
      color: '#ff5a36',
      damageMult: 1.25,
      areaRadiusPct: 0.2,
      resonanceMult: 1,
      shortDesc: '최종피해 ×1.25 · 광역 반경 +20%',
      desc: '주속성 일치 시 발동 · 최종피해 ×1.25 · 광역 반경 +20%'
    },
    earth: {
      id: 'earth',
      name: '토맥',
      hanja: '土',
      color: '#c26d1f',
      armorShredFlat: 4,
      armorShredDuration: 3.5,
      areaRadiusPct: 0.25,
      resonanceMult: 1,
      shortDesc: '방깎 +4 · 광역/지진 반경 +25%',
      desc: '주속성 일치 시 발동 · 방깎 +4 · 광역/지진 반경 +25%'
    }
  };

  // 예고되는 랜덤 보스 칭호 5종
  const BOSS_AFFIXES = {
    shield: {
      id: 'shield',
      name: '철갑',
      tag: '[철갑]',
      color: '#93c5fd',
      triggerHpRatio: 0.5,
      shieldRatio: 0.18,
      shieldArmorBonus: 6,
      desc: 'HP 50% 이하 최초 도달 시 최대체력 18% 보호막 생성 (유지 중 방어 +6)'
    },
    split: {
      id: 'split',
      name: '분열',
      tag: '[분열]',
      color: '#c084fc',
      thresholds: [0.66, 0.33],
      countNormal: 4,
      countHard: 5,
      hpRatio: 0.045,
      minHp: 160,
      desc: 'HP 66%/33% 도달 시 분열 요수 4기(천겁 5기) 소환'
    },
    aura: {
      id: 'aura',
      name: '위압',
      tag: '[위압]',
      color: '#f43f5e',
      radius: 150,
      attackSpeedMult: 0.7,
      desc: '반경 150px 내 모든 진법 공격속도 ×0.7 (중첩 불가)'
    },
    dash: {
      id: 'dash',
      name: '질풍',
      tag: '[질풍]',
      color: '#38bdf8',
      initialCooldown: 5.5,
      cooldown: 6.0,
      telegraphDuration: 0.8,
      activeDuration: 1.5,
      speedMult: 1.45,
      desc: '6초마다 0.8초 예고 후 1.5초간 둔화 무시 돌진(이속 ×1.45, 빙결·경직 시 정지)'
    },
    regen: {
      id: 'regen',
      name: '재생',
      tag: '[재생]',
      color: '#4ade80',
      regenRatio: 0.004,
      lowHpThreshold: 0.5,
      lowHpMult: 2.0,
      desc: '초당 최대체력 0.4% 재생 추가 (HP 50% 이하 시 2배, 독으로 60% 억제 가능)'
    }
  };

  const BOSS_AFFIX_ORDER = ['shield', 'split', 'aura', 'dash', 'regen'];

  // 천겁(하드 모드) 0파 공개 재앙 4종
  const TRIBULATION_CURSES = {
    iron: {
      id: 'iron',
      name: '철갑겁',
      tag: '재앙: 철갑겁',
      desc: '모든 적 방어 +3 (보스 +5)',
      armorNormal: 3,
      armorBoss: 5
    },
    gale: {
      id: 'gale',
      name: '질풍겁',
      tag: '재앙: 질풍겁',
      desc: '모든 적 이동속도 추가 ×1.10',
      speedMult: 1.1
    },
    blood: {
      id: 'blood',
      name: '혈재생겁',
      tag: '재앙: 혈재생겁',
      desc: '보스·중보스·정예 재생 +10/s, 5파+ 일반 적 재생 +4/s',
      regenElite: 10,
      regenNormal: 4,
      normalMinWave: 5
    },
    austerity: {
      id: 'austerity',
      name: '금령겁',
      tag: '재앙: 금령겁',
      desc: '상점 리롤비 +8, 경지 돌파 비용 ×1.15',
      rerollAdd: 8,
      realmCostMult: 1.15
    }
  };

  const CURSE_ORDER = ['iron', 'gale', 'blood', 'austerity'];

  // 돌발 기연 & 심마 이벤트 8종 (반드시 안전 선택지 포함)
  const UNEXPECTED_EVENTS = [
    {
      id: 'blood_pact',
      category: '심마의 거래',
      title: '혈서 계약',
      flavor: '붉은 기운을 띤 심마가 수련처 문턱에서 영석 보따리를 내민다.',
      riskTag: '심마 거래',
      riskTitle: '혈서 계약 체결',
      riskDesc: '즉시 생명 -3 → 영석 +200g 획득 (천겁 미감산)',
      safeTag: '안전 선택',
      safeTitle: '마도를 거절한다',
      safeDesc: '안전하게 패스하고 영석 +30g 획득',
      safeGold: 30,
      isUniqueRelic: false
    },
    {
      id: 'frenzy_taunt',
      category: '심마의 거래',
      title: '광폭 도발',
      flavor: '요수 무리를 도발해 광폭화시키는 대신 막대한 전리품을 노릴 수 있다.',
      riskTag: '계약 도전',
      riskTitle: '광폭 도발 수락',
      riskDesc: '다음 파 적 이속 ×1.25 → 클리어 시 영석 +260g + 무료 리롤 3회',
      safeTag: '안전 선택',
      safeTitle: '도발을 무시한다',
      safeDesc: '안전하게 패스하고 영석 +30g 획득',
      safeGold: 30,
      isUniqueRelic: false
    },
    {
      id: 'demon_invest',
      category: '심마의 거래',
      title: '천마 투자',
      flavor: '천마 상단이 다음 전투에 영석을 걸고 두 배로 불려 주겠다고 제안한다.',
      riskTag: '위험 투자',
      riskTitle: '천마 투자 집행',
      riskDesc: '보유 영석 50% 예치 + 다음 파 적 체력 ×1.20 → 클리어 시 예치금 2배 반환',
      safeTag: '안전 선택',
      safeTitle: '투자를 거절한다',
      safeDesc: '안전하게 패스하고 영석 +30g 획득',
      safeGold: 30,
      isUniqueRelic: false
    },
    {
      id: 'cursed_blade',
      category: '쌍날의 검 비급',
      title: '파천 마검',
      flavor: '극한의 살기를 품은 마도 검결을 발견했다. 사거리를 내어주고 파멸의 위력을 얻는다.',
      riskTag: '영구 비급',
      riskTitle: '파천 마검 수련',
      riskDesc: '[영구] 모든 진법 공격력 +42%, 사거리 -24 (최소 사거리 90 보장)',
      safeTag: '안전 선택',
      safeTitle: '비급을 봉인한다',
      safeDesc: '안전하게 패스하고 영석 +30g 획득',
      safeGold: 30,
      isUniqueRelic: true,
      relicTitle: '파천 마검',
      relicDesc: '[비급] 모든 진법 공격력 +42%, 사거리 -24 (최소 90)'
    },
    {
      id: 'greed_array',
      category: '쌍날의 검 비급',
      title: '탐욕 대진',
      flavor: '요수의 영핵을 남김없이 추출하는 금단 진법. 대신 상단의 눈총을 사게 된다.',
      riskTag: '영구 비급',
      riskTitle: '탐욕 대진 전개',
      riskDesc: '[영구] 요수 처치 영석 +2 (천겁 미감산), 상점 리롤비 +10',
      safeTag: '안전 선택',
      safeTitle: '대진을 거절한다',
      safeDesc: '안전하게 패스하고 영석 +30g 획득',
      safeGold: 30,
      isUniqueRelic: true,
      relicTitle: '탐욕 대진',
      relicDesc: '[비급] 요수 처치 영석 +2, 상점 리롤비 +10'
    },
    {
      id: 'qi_deviation',
      category: '쌍날의 검 비급',
      title: '주화입마',
      flavor: '경맥을 억지로 역류시켜 치명타의 극의를 끌어올릴 수 있으나 내상이 극심하다.',
      riskTag: '영구 비급',
      riskTitle: '주화입마 감수',
      riskDesc: '[영구] 모든 치명타 배율 +0.75, 즉시 생명 -4',
      safeTag: '안전 선택',
      safeTitle: '심마를 다스린다',
      safeDesc: '안전하게 패스하고 영석 +30g 획득',
      safeGold: 30,
      isUniqueRelic: true,
      relicTitle: '주화입마',
      relicDesc: '[비급] 모든 치명타 배율 +0.75'
    },
    {
      id: 'secret_merchant',
      category: '비경 상인',
      title: '비경 상인',
      flavor: '안개 너머에서 나타난 은둔 상인이 2성 영웅 진법 특가 보따리를 풀어놓았다.',
      riskTag: '비경 특가',
      riskTitle: '비경 진열 수락',
      riskDesc: '현재 상점 4칸을 2성 진법 4종(15% 할인가)으로 즉시 교체 (기존 잠금 해제)',
      safeTag: '안전 선택',
      safeTitle: '상인을 돌려보낸다',
      safeDesc: '현재 상점을 유지하고 영석 +30g 획득',
      safeGold: 30,
      isUniqueRelic: false
    },
    {
      id: 'elixir_refining',
      category: '비경 도박',
      title: '영단 제련',
      flavor: '고대 연단로가 은은히 타오른다. 영석을 투입해 기연 유물을 정련할 수 있다.',
      riskTag: '연단 도박',
      riskTitle: '영단 제련 시도 (-90g)',
      riskDesc: '영석 90g 투입 → 65% 대성공(기연 유물 3택1 즉시 개방) / 35% 실패(영석 소멸)',
      safeTag: '안전 선택',
      safeTitle: '제련하지 않는다',
      safeDesc: '영석을 아끼고 안전하게 패스 (비용 없음)',
      safeGold: 0,
      isUniqueRelic: false
    },
    {
      id: 'spirit_herb',
      category: '비경 기연',
      title: '천년 영약 채취',
      flavor: '험준한 절벽 틈에서 천년 영약이 빛난다. 강화된 요수 공세를 버텨내면 수련처의 생명을 크게 회복할 수 있다.',
      riskTag: '회복 도전',
      riskTitle: '천년 영약 채취 감행',
      riskDesc: '다음 파 적 체력 ×1.25 → 클리어 시 생명 +3 회복(최대 20) + 영석 +80g',
      safeTag: '안전 선택',
      safeTitle: '무리하지 않고 물러난다',
      safeDesc: '안전하게 패스하고 영석 +30g 획득',
      safeGold: 30,
      isUniqueRelic: false
    }
  ];

  const TARGETING_MODES = [
    { id: 'first', label: '선두' },
    { id: 'strong', label: '최고체력' },
    { id: 'unafflicted', label: '미감염' }
  ];

  // 전장 전역 시너지 정의 (3단계 2/4/6 극의 · 주속성 5종 오행조화 · 고정 피해 { base, perWave })
  const GLOBAL_SYNERGIES = {
    metal: {
      id: 'metal',
      name: '금 · 검기',
      shortLabel: '금',
      color: '#fef08a',
      thresholds: [2, 4, 6],
      tiers: {
        2: {
          critBonus: 0,
          chainCount: 1,
          chainRadius: 90,
          chainDamageRatio: 0.6
        },
        4: {
          critBonus: 0.1,
          chainCount: 2,
          chainRadius: 90,
          chainDamageRatio: 0.9
        },
        6: {
          label: '만검극의',
          critBonus: 0.18,
          chainCount: 3,
          chainRadius: 90,
          chainDamageRatio: 1.2,
          critArmorPiercePct: 0.4
        }
      }
    },
    wood: {
      id: 'wood',
      name: '목 · 역병',
      shortLabel: '목',
      color: '#2dd4bf',
      thresholds: [2, 4, 6],
      tiers: {
        2: {
          spreadRadius: 85,
          burstDamage: { base: 10, perWave: 2 },
          poisonTickBonusPct: 0
        },
        4: {
          spreadRadius: 115,
          burstDamage: { base: 20, perWave: 4 },
          poisonTickBonusPct: 0.35
        },
        6: {
          label: '만독극의',
          spreadRadius: 140,
          burstDamage: { base: 36, perWave: 7 },
          poisonTickBonusPct: 0.65,
          poisonVulnPct: 0.12
        }
      }
    },
    water: {
      id: 'water',
      name: '수 · 빙결',
      shortLabel: '수',
      color: '#60a5fa',
      thresholds: [2, 4, 6],
      tiers: {
        2: {
          hitsNeeded: 4,
          freezeDuration: 0.8,
          shatterDamage: { base: 18, perWave: 3 }
        },
        4: {
          hitsNeeded: 3,
          freezeDuration: 1.1,
          shatterDamage: { base: 36, perWave: 6 }
        },
        6: {
          label: '빙하극의',
          hitsNeeded: 2,
          freezeDuration: 1.3,
          shatterDamage: { base: 64, perWave: 11 },
          slowFreezeVulnPct: 0.1
        }
      }
    },
    fire: {
      id: 'fire',
      name: '화 · 작열',
      shortLabel: '화',
      color: '#ff5a36',
      thresholds: [2, 4, 6],
      tiers: {
        2: {
          burnTickDamage: { base: 3, perWave: 0.6 },
          burnDuration: 2.5,
          splashRadiusBonusPct: 0.15,
          deathBlastRadius: 0,
          deathBlastDamage: null,
          deathSpreadBurn: false
        },
        4: {
          burnTickDamage: { base: 6, perWave: 1.2 },
          burnDuration: 2.5,
          splashRadiusBonusPct: 0.3,
          deathBlastRadius: 65,
          deathBlastDamage: { base: 14, perWave: 3 },
          deathSpreadBurn: false
        },
        6: {
          label: '업화극의',
          burnTickDamage: { base: 11, perWave: 2.2 },
          burnDuration: 2.5,
          splashRadiusBonusPct: 0.45,
          deathBlastRadius: 90,
          deathBlastDamage: { base: 28, perWave: 6 },
          deathSpreadBurn: true
        }
      }
    },
    earth: {
      id: 'earth',
      name: '토 · 지진',
      shortLabel: '토',
      color: '#c26d1f',
      thresholds: [2, 4, 6],
      tiers: {
        2: {
          everyNthShot: 4,
          quakeRadius: 90,
          shredAmount: 5,
          shredDuration: 3.0,
          stunDuration: 0.35,
          damageRatio: 0
        },
        4: {
          everyNthShot: 3,
          quakeRadius: 115,
          shredAmount: 8,
          shredDuration: 3.5,
          stunDuration: 0.55,
          damageRatio: 0.7
        },
        6: {
          label: '후토극의',
          everyNthShot: 2,
          quakeRadius: 140,
          shredAmount: 12,
          shredDuration: 4.0,
          stunDuration: 0.75,
          damageRatio: 1.15
        }
      }
    },
    harmony: {
      id: 'harmony',
      name: '오행조화(주속성 5종)',
      shortLabel: '오행(주)',
      color: '#c084fc',
      thresholds: [5],
      tiers: {
        5: {
          procChance: 0.22,
          damage: { base: 35, perWave: 11 },
          radius: 85
        }
      }
    }
  };

  const SYNERGY_ORDER = ['metal', 'wood', 'water', 'fire', 'earth', 'harmony'];

  const THEMES = {
    inkCave: {
      name: '먹색 동굴',
      canvasBg: '#0c1018',
      gridCell: '#131a26',
      gridCellAlt: '#161e2c',
      gridLine: 'rgba(130, 155, 195, 0.12)',
      pathFill: '#1d2534',
      pathInner: '#263042',
      pathEdge: 'rgba(150, 180, 220, 0.22)',
      pathFlow: 'rgba(176, 206, 255, 0.16)',
      spawnColor: '#f43f5e',
      exitColor: '#60a5fa',
      hoverValid: 'rgba(96, 165, 250, 0.24)',
      hoverInvalid: 'rgba(244, 63, 94, 0.26)',
      rangeFill: 'rgba(148, 197, 255, 0.08)',
      rangeStroke: 'rgba(148, 197, 255, 0.48)',
      textPrimary: '#e8eef9',
      textMuted: '#9fb0c9'
    }
  };

  const TOWER_ORDER = ['metal', 'wood', 'water', 'fire', 'earth'];

  const BASE_TOWERS = {
    metal: {
      id: 'metal',
      tier: 1,
      primaryElement: 'metal',
      elements: ['metal'],
      name: '금(金) 경금진',
      shortName: '금',
      hanja: '金',
      shape: 'diamond',
      projectileShape: 'diamond',
      symbol: '◇',
      color: '#fef08a',
      secondaryColor: null,
      tertiaryColor: null,
      glow: 'rgba(254, 240, 138, 0.55)',
      cost: 55,
      damage: 28,
      attackSpeed: 0.88,
      range: 168,
      projectileSpeed: 470,
      role: '단일 극딜 · 치명타',
      desc: '높은 단일 피해. 25% 확률로 2배 치명타.',
      effects: [
        { type: 'crit', chance: 0.25, multiplier: 2.0 }
      ]
    },
    wood: {
      id: 'wood',
      tier: 1,
      primaryElement: 'wood',
      elements: ['wood'],
      name: '목(木) 청목진',
      shortName: '목',
      hanja: '木',
      shape: 'hexagon',
      projectileShape: 'leaf',
      symbol: '⬡',
      color: '#2dd4bf',
      secondaryColor: null,
      tertiaryColor: null,
      glow: 'rgba(45, 212, 191, 0.55)',
      cost: 45,
      damage: 9,
      attackSpeed: 1.15,
      range: 160,
      projectileSpeed: 390,
      role: '방무 독 · 재생 억제',
      desc: '0.5초 방무 독(5, 재생 60% 억제). 독 표식 사망 시 영석 +2.',
      effects: [
        {
          type: 'poison',
          tickDamage: 5,
          tickInterval: 0.5,
          duration: 3.0,
          ignoreArmor: true,
          deathBonusGold: 2
        }
      ]
    },
    water: {
      id: 'water',
      tier: 1,
      primaryElement: 'water',
      elements: ['water'],
      name: '수(水) 현수진',
      shortName: '수',
      hanja: '水',
      shape: 'circle',
      projectileShape: 'droplet',
      symbol: '○',
      color: '#60a5fa',
      secondaryColor: null,
      tertiaryColor: null,
      glow: 'rgba(96, 165, 250, 0.55)',
      cost: 50,
      damage: 15,
      attackSpeed: 1.08,
      range: 165,
      projectileSpeed: 410,
      role: '이동속도 둔화(CC)',
      desc: '명중한 요수의 이동속도를 2.4초간 35% 둔화.',
      effects: [
        { type: 'slow', ratio: 0.35, duration: 2.4 }
      ]
    },
    fire: {
      id: 'fire',
      tier: 1,
      primaryElement: 'fire',
      elements: ['fire'],
      name: '화(火) 염화진',
      shortName: '화',
      hanja: '火',
      shape: 'triangle',
      projectileShape: 'fireball',
      symbol: '△',
      color: '#ff5a36',
      secondaryColor: null,
      tertiaryColor: null,
      glow: 'rgba(255, 90, 54, 0.58)',
      cost: 60,
      damage: 22,
      attackSpeed: 0.78,
      range: 158,
      projectileSpeed: 325,
      role: '광역 폭발',
      desc: '착탄 반경 68 광역 폭발(주변 75%). 타겟 사망 시 마지막 위치 폭발.',
      effects: [
        { type: 'splash', radius: 68, ratio: 0.75, explodeOnLastPos: true, spreadStatuses: true }
      ]
    },
    earth: {
      id: 'earth',
      tier: 1,
      primaryElement: 'earth',
      elements: ['earth'],
      name: '토(土) 후토진',
      shortName: '토',
      hanja: '土',
      shape: 'square',
      projectileShape: 'rock',
      symbol: '□',
      color: '#c26d1f',
      secondaryColor: null,
      tertiaryColor: null,
      glow: 'rgba(194, 109, 31, 0.55)',
      cost: 50,
      damage: 18,
      attackSpeed: 1.04,
      range: 165,
      projectileSpeed: 375,
      role: '방어력 감소',
      desc: '3.5초간 요수 방어력 -6 (최소 0). 중갑 요수 저격에 핵심.',
      effects: [
        { type: 'armorShred', amount: 6, duration: 3.5 }
      ]
    }
  };

  // Tier 2 전용 3종 — 상점가 === 재료 1속성 합 + 융합비(30) 100% 일치
  const SIGNATURE_COMBOS = {
    'fire+metal': {
      id: 'fire+metal',
      tier: 2,
      isSignature: true,
      primaryElement: 'fire',
      elements: ['fire', 'metal'],
      name: '검화(劍火) 진법',
      shortName: '검화',
      hanja: '劍火',
      shape: 'diamond',
      projectileShape: 'fireball',
      symbol: '◈',
      color: '#ff5a36',
      secondaryColor: '#fef08a',
      tertiaryColor: null,
      glow: 'rgba(255, 90, 54, 0.7)',
      cost: BASE_TOWERS.fire.cost + BASE_TOWERS.metal.cost + CONFIG.mergeFeeSignatureT2, // 145
      mergeFee: CONFIG.mergeFeeSignatureT2,
      damage: 48,
      attackSpeed: 0.92,
      range: 174,
      projectileSpeed: 430,
      role: '치명타 광역 폭격',
      desc: '반경 80 광역 폭발 + 30% 확률 2.25배 치명타(마지막 위치 폭발에도 적용).',
      effects: [
        { type: 'crit', chance: 0.3, multiplier: 2.25 },
        { type: 'splash', radius: 80, ratio: 0.85, explodeOnLastPos: true, spreadStatuses: true }
      ]
    },
    'water+wood': {
      id: 'water+wood',
      tier: 2,
      isSignature: true,
      primaryElement: 'water',
      elements: ['water', 'wood'],
      name: '빙독(氷毒) 진법',
      shortName: '빙독',
      hanja: '氷毒',
      shape: 'hexagon',
      projectileShape: 'droplet',
      symbol: '⬢',
      color: '#60a5fa',
      secondaryColor: '#2dd4bf',
      tertiaryColor: null,
      glow: 'rgba(96, 165, 250, 0.7)',
      cost: BASE_TOWERS.water.cost + BASE_TOWERS.wood.cost + CONFIG.mergeFeeSignatureT2, // 125
      mergeFee: CONFIG.mergeFeeSignatureT2,
      damage: 22,
      attackSpeed: 1.2,
      range: 170,
      projectileSpeed: 420,
      role: '둔화 증폭 맹독',
      desc: '42% 둔화 + 0.5초 방무 맹독(13, 재생 60% 억제). 둔화 적 독 +50%, 사망 영석 +3.',
      effects: [
        { type: 'slow', ratio: 0.42, duration: 2.8 },
        {
          type: 'poison',
          tickDamage: 13,
          tickInterval: 0.5,
          duration: 3.5,
          ignoreArmor: true,
          deathBonusGold: 3,
          bonusVsSlowed: 0.5
        }
      ]
    },
    'earth+fire': {
      id: 'earth+fire',
      tier: 2,
      isSignature: true,
      primaryElement: 'earth',
      elements: ['earth', 'fire'],
      name: '용암(熔岩) 진법',
      shortName: '용암',
      hanja: '熔岩',
      shape: 'square',
      projectileShape: 'fireball',
      symbol: '▣',
      color: '#c26d1f',
      secondaryColor: '#ff5a36',
      tertiaryColor: null,
      glow: 'rgba(194, 109, 31, 0.7)',
      cost: BASE_TOWERS.earth.cost + BASE_TOWERS.fire.cost + CONFIG.mergeFeeSignatureT2, // 140
      mergeFee: CONFIG.mergeFeeSignatureT2,
      damage: 32,
      attackSpeed: 0.84,
      range: 168,
      projectileSpeed: 350,
      role: '방깎 · 용암 장판',
      desc: '방어력 -9 + 폭발 착탄 지점에 용암 장판 생성(같은 위치 착탄 시 지속 갱신 + 최대 3스택).',
      effects: [
        { type: 'armorShred', amount: 9, duration: 4.0 },
        { type: 'splash', radius: 66, ratio: 0.7, explodeOnLastPos: true, spreadStatuses: true },
        {
          type: 'hazard',
          radius: 60,
          tickDamage: 13,
          tickInterval: 0.5,
          duration: 3.4,
          color: '#ff5a36',
          armorShredAmount: 9,
          armorShredDuration: 2.2
        }
      ]
    }
  };

  // 공용 2성 7쌍 명시적 주속성 테이블 (P1-1: primary/secondary 색상 완전 분리)
  const GENERIC_PRIMARY_ELEMENTS = {
    'metal+water': 'metal',
    'earth+metal': 'metal',
    'metal+wood': 'wood',
    'earth+wood': 'wood',
    'fire+water': 'water',
    'fire+wood': 'fire',
    'earth+water': 'earth'
  };

  // Tier 3 신화 진법 5종 (오행 5속성 각 3회 출현 완전 대칭 · 2성 10쌍 100% 신화 도달 · 최대 분기 2개)
  const MYTHIC_COMBOS = {
    'fire+metal+wood': {
      id: 'fire+metal+wood',
      tier: 3,
      isMythic: true,
      primaryElement: 'fire',
      elements: ['fire', 'metal', 'wood'],
      name: '삼매진화(三昧眞火)',
      shortName: '삼매진화',
      hanja: '三昧',
      shape: 'triangle',
      projectileShape: 'fireball',
      symbol: '✦',
      color: '#ff5a36',
      secondaryColor: '#fef08a',
      tertiaryColor: '#2dd4bf',
      glow: 'rgba(255, 130, 54, 0.85)',
      cost: 350,
      mergeFee: CONFIG.mergeFeeMythicT3,
      damage: 76,
      attackSpeed: 1.04,
      range: 185,
      projectileSpeed: 440,
      role: '신화 · 치명 광역 삼매화독',
      desc: '반경 92 치명 폭발(32%, 2.3배) + 범위 내 전원 삼매화독(17/0.5초 방무, 사망 영석 +5).',
      effects: [
        { type: 'crit', chance: 0.32, multiplier: 2.3 },
        { type: 'splash', radius: 92, ratio: 0.85, explodeOnLastPos: true, spreadStatuses: true },
        {
          type: 'poison',
          tickDamage: 17,
          tickInterval: 0.5,
          duration: 3.6,
          ignoreArmor: true,
          deathBonusGold: 5
        }
      ]
    },
    'earth+metal+water': {
      id: 'earth+metal+water',
      tier: 3,
      isMythic: true,
      primaryElement: 'water',
      elements: ['earth', 'metal', 'water'],
      name: '태극빙뢰(太極氷雷)',
      shortName: '태극빙뢰',
      hanja: '氷雷',
      shape: 'hexagon',
      projectileShape: 'diamond',
      symbol: '✦',
      color: '#60a5fa',
      secondaryColor: '#fef08a',
      tertiaryColor: '#c26d1f',
      glow: 'rgba(96, 185, 250, 0.85)',
      cost: 340,
      mergeFee: CONFIG.mergeFeeMythicT3,
      damage: 54,
      attackSpeed: 1.38,
      range: 185,
      projectileSpeed: 470,
      role: '신화 · 연쇄 빙뢰 + 둔화·방깎',
      desc: '46% 둔화 + 방깎 -10(4초) + 30% 치명(2.15배) + 주변 3명 연쇄 빙뢰(75% 피해, 기둔화 적 +50%, 둔화·방깎 동시 전염).',
      effects: [
        { type: 'crit', chance: 0.3, multiplier: 2.15 },
        { type: 'slow', ratio: 0.46, duration: 3.0 },
        { type: 'armorShred', amount: 10, duration: 4.0 },
        {
          type: 'chainLightning',
          targets: 3,
          radius: 125,
          ratio: 0.75,
          bonusVsSlowed: 0.5
        }
      ]
    },
    'earth+fire+water': {
      id: 'earth+fire+water',
      tier: 3,
      isMythic: true,
      primaryElement: 'earth',
      elements: ['earth', 'fire', 'water'],
      name: '혼원지옥(混元地獄)',
      shortName: '혼원지옥',
      hanja: '混元',
      shape: 'square',
      projectileShape: 'fireball',
      symbol: '✦',
      color: '#c26d1f',
      secondaryColor: '#ff5a36',
      tertiaryColor: '#60a5fa',
      glow: 'rgba(194, 109, 31, 0.85)',
      cost: 350,
      mergeFee: CONFIG.mergeFeeMythicT3,
      damage: 56,
      attackSpeed: 0.96,
      range: 180,
      projectileSpeed: 370,
      role: '신화 · 둔화+방깎 거대 용암지대',
      desc: '방깎 -12 + 42% 둔화 + 거대 혼원 용암 장판(반경 76, 틱 24, 최대 3스택, 장판 위 둔화·방깎 유지).',
      effects: [
        { type: 'armorShred', amount: 12, duration: 4.5 },
        { type: 'slow', ratio: 0.42, duration: 3.0 },
        { type: 'splash', radius: 78, ratio: 0.75, explodeOnLastPos: true, spreadStatuses: true },
        {
          type: 'hazard',
          radius: 76,
          tickDamage: 24,
          tickInterval: 0.5,
          duration: 4.0,
          color: '#ff5a36',
          armorShredAmount: 12,
          armorShredDuration: 2.5,
          slowRatio: 0.4,
          slowDuration: 1.5
        }
      ]
    },
    'earth+metal+wood': {
      id: 'earth+metal+wood',
      tier: 3,
      isMythic: true,
      primaryElement: 'metal',
      elements: ['earth', 'metal', 'wood'],
      name: '만검귀종(萬劍歸宗)',
      shortName: '만검귀종',
      hanja: '萬劍',
      shape: 'diamond',
      projectileShape: 'diamond',
      symbol: '✦',
      color: '#fef08a',
      secondaryColor: '#2dd4bf',
      tertiaryColor: '#c26d1f',
      glow: 'rgba(254, 240, 138, 0.88)',
      cost: 330,
      mergeFee: CONFIG.mergeFeeMythicT3,
      damage: 46,
      attackSpeed: 1.64,
      range: 190,
      projectileSpeed: 520,
      role: '신화 · 보스 처형 초고속 검진',
      desc: '초고속 연사 + 방깎 -10(4초) + 35% 치명(2.5배) + 잃은 체력 3.5% 처형(기본 최대 +160, 경지 비례).',
      effects: [
        { type: 'crit', chance: 0.35, multiplier: 2.5 },
        { type: 'armorShred', amount: 10, duration: 4.0 },
        { type: 'execute', missingHpPct: 0.035, maxBonus: 160 }
      ]
    },
    'fire+water+wood': {
      id: 'fire+water+wood',
      tier: 3,
      isMythic: true,
      primaryElement: 'wood',
      elements: ['fire', 'water', 'wood'],
      name: '만독청림(萬毒靑林)',
      shortName: '만독청림',
      hanja: '毒林',
      shape: 'circle',
      projectileShape: 'leaf',
      symbol: '✦',
      color: '#2dd4bf',
      secondaryColor: '#ff5a36',
      tertiaryColor: '#60a5fa',
      glow: 'rgba(45, 212, 191, 0.88)',
      cost: 340,
      mergeFee: CONFIG.mergeFeeMythicT3,
      damage: 24,
      attackSpeed: 1.26,
      range: 190,
      projectileSpeed: 460,
      role: '신화 · 광역 방무 맹독 + 재생억제·취약',
      desc: '반경 78 광역 확산 + 방무 맹독(24/0.5초, 4.2초, 재생 60% 억제, 사망 영석 +4) + 32% 둔화 + 받는 피해 +12% 취약(2.8초).',
      effects: [
        { type: 'splash', radius: 78, ratio: 0.35, explodeOnLastPos: true, spreadStatuses: true },
        {
          type: 'poison',
          tickDamage: 24,
          tickInterval: 0.5,
          duration: 4.2,
          ignoreArmor: true,
          deathBonusGold: 4
        },
        { type: 'slow', ratio: 0.32, duration: 2.5 },
        { type: 'vulnerable', pct: 0.12, duration: 2.8 }
      ]
    }
  };

  // 신화 5종 2택1 Transformative 분기 각성 (10종 · 120g · 영구 1회 선택)
  const MYTHIC_AWAKENINGS = {
    'earth+metal+wood': [
      {
        id: 'sword_slayer',
        route: 'A',
        name: '참마검선',
        shortName: '참마검선',
        color: '#fbbf24',
        summary: '보스 처형×2 · 방벽 ×1.6',
        desc: '처형 잃은 체력 5.5% · 처형 상한 ×2.0 · 보호막(방벽) 대상 피해 ×1.6 (보호막 구간 한정)',
        executeMissingHpPct: 0.055,
        executeMaxBonusMult: 2.0,
        shieldDamageMult: 1.6
      },
      {
        id: 'sword_rain',
        route: 'B',
        name: '만검강림',
        shortName: '만검강림',
        color: '#2dd4bf',
        summary: '5타 6기 검우+방깎',
        desc: '매 5타마다 사거리 내 최대 6기에게 공격력 110% 비검 소나기 + 방깎 -10(4초)',
        everyNthHit: 5,
        maxTargets: 6,
        damageRatio: 1.1,
        shredAmount: 10,
        shredDuration: 4.0
      }
    ],
    'earth+metal+water': [
      {
        id: 'thunder_prison',
        route: 'A',
        name: '구천뢰옥',
        shortName: '구천뢰옥',
        color: '#fef08a',
        summary: '6기 175px 95% · 취약+12%',
        desc: '연쇄 빙뢰 대상 6기 · 반경 175 · 피해 95% 확장 + 연쇄 피격 적 취약 +12%(2.5초) 추가 부여',
        chainTargets: 6,
        chainRadius: 175,
        chainRatio: 0.95,
        chainVulnPct: 0.12,
        chainVulnDuration: 2.5
      },
      {
        id: 'absolute_zero',
        route: 'B',
        name: '절대영도',
        shortName: '절대영도',
        color: '#60a5fa',
        summary: '둔화 50% · 4타 빙결폭',
        desc: '둔화 50% · 매 4타마다 85px 강제 빙결(1.0초, 보스 0.5초) + 방무 쇄빙 피해(140+파수×18, 경지 비례)',
        slowRatio: 0.5,
        everyNthHit: 4,
        radius: 85,
        freezeDuration: 1.0,
        shatterBase: 140,
        shatterPerWave: 18
      }
    ],
    'fire+metal+wood': [
      {
        id: 'crimson_lotus',
        route: 'A',
        name: '홍련업화',
        shortName: '홍련업화',
        color: '#f43f5e',
        summary: '반경 120 · 사망 업화폭',
        desc: '폭발 반경 120 · 화독 사망 시 110px 최대체력 8%(보스 2%, 상한 450+파×35) 2차 폭발 + 화독 전염',
        splashRadius: 120,
        blastRadius: 110,
        normalHpPct: 0.08,
        bossHpPct: 0.02,
        capBase: 450,
        capPerWave: 35
      },
      {
        id: 'alchemy_flame',
        route: 'B',
        name: '단화연성',
        shortName: '단화연성',
        color: '#fbbf24',
        summary: '치명 48%(2.8배) · +9g',
        desc: '기본 치명타 48% · 치명 배율 2.8배 · 화독 사망 추가 영석 +9g (천겁 미감산)',
        critChance: 0.48,
        critMultiplier: 2.8,
        deathBonusGold: 9
      }
    ],
    'earth+fire+water': [
      {
        id: 'eight_gates',
        route: 'A',
        name: '팔문금쇄',
        shortName: '팔문금쇄',
        color: '#38bdf8',
        summary: '장판 108 · 취약 +18%',
        desc: '장판 반경 108 · 지속 5.5초 · 방깎 -18 · 장판 위 적 받는 모든 피해 +18% 취약(1.5초)',
        hazardRadius: 108,
        hazardDuration: 5.5,
        armorShredAmount: 18,
        vulnPct: 0.18,
        vulnDuration: 1.5
      },
      {
        id: 'heaven_quake',
        route: 'B',
        name: '천지개벽',
        shortName: '천지개벽',
        color: '#ff5a36',
        summary: '추적 3스택 130px 대지진',
        desc: '장판 갱신 반경 확장(1.25배 · 중심 추적) + 3스택 갱신 시(쿨 2.5초) 130px 대지진(공격력 ×3.2 + 0.7초 기절, 보스 0.35초)',
        radius: 130,
        damageMult: 3.2,
        stunDuration: 0.7,
        cooldown: 2.5,
        hazardRefreshRadiusMult: 1.25,
        hazardPullRatio: 0.65
      }
    ],
    'fire+water+wood': [
      {
        id: 'plague_bloom',
        route: 'A',
        name: '역병만연',
        shortName: '역병만연',
        color: '#34d399',
        summary: '확산 112 · 사망 방무 독폭발',
        desc: '광역 확산 반경 112 · 취약 +20% · 중독 적 사망 시 120px 방무 독폭발(120+파수×14, 경지 비례) + 맹독·취약 전염',
        splashRadius: 112,
        vulnPct: 0.2,
        blastRadius: 120,
        blastBase: 120,
        blastPerWave: 14
      },
      {
        id: 'venom_corrode',
        route: 'B',
        name: '고독침식',
        shortName: '고독침식',
        color: '#a3e635',
        summary: '재생 85% 억제 · 방깎-14 · 취약+22%',
        desc: '맹독 재생 억제 60%→85% 강화 + 방깎 -14(4초) 추가 + 취약 +22%(3.2초) — 재생·철갑 보스 극카운터',
        regenReduction: 0.85,
        shredAmount: 14,
        shredDuration: 4.0,
        vulnPct: 0.22,
        vulnDuration: 3.2
      }
    ]
  };

  function cloneEffectForGeneric(eff) {
    const copy = Object.assign({}, eff);
    if (copy.type === 'splash') {
      copy.spreadStatuses = false;
    }
    if (copy.type === 'poison') {
      copy.deathBonusGold = 3;
    }
    return copy;
  }

  function buildNormalizedTowers() {
    const towers = {};
    const comboIds = [];
    const mythicIds = [];

    for (let i = 0; i < TOWER_ORDER.length; i++) {
      const id = TOWER_ORDER[i];
      towers[id] = BASE_TOWERS[id];
    }

    for (let i = 0; i < TOWER_ORDER.length; i++) {
      for (let j = i + 1; j < TOWER_ORDER.length; j++) {
        const pair = [TOWER_ORDER[i], TOWER_ORDER[j]].sort();
        const key = pair[0] + '+' + pair[1];
        comboIds.push(key);

        if (SIGNATURE_COMBOS[key]) {
          towers[key] = SIGNATURE_COMBOS[key];
          continue;
        }

        const tA = BASE_TOWERS[pair[0]];
        const tB = BASE_TOWERS[pair[1]];
        const primaryEl = GENERIC_PRIMARY_ELEMENTS[key] || pair[0];
        const secondaryEl = pair[0] === primaryEl ? pair[1] : pair[0];
        const tPrimary = BASE_TOWERS[primaryEl];
        const tSecondary = BASE_TOWERS[secondaryEl];
        const combinedEffects = tA.effects.map(cloneEffectForGeneric).concat(
          tB.effects.map(cloneEffectForGeneric)
        );
        const hasWood = pair.indexOf('wood') !== -1;

        towers[key] = {
          id: key,
          tier: 2,
          isSignature: false,
          primaryElement: primaryEl,
          elements: [pair[0], pair[1]],
          name: tA.shortName + tB.shortName + '(' + tA.hanja + tB.hanja + ') 합진',
          shortName: tA.shortName + tB.shortName,
          hanja: tA.hanja + tB.hanja,
          shape: tPrimary.shape,
          projectileShape: tPrimary.projectileShape,
          symbol: tPrimary.symbol + tSecondary.symbol,
          color: tPrimary.color,
          secondaryColor: tSecondary.color,
          tertiaryColor: null,
          glow: tPrimary.glow,
          cost: tA.cost + tB.cost + CONFIG.mergeFeeGenericT2,
          mergeFee: CONFIG.mergeFeeGenericT2,
          damage: Math.round((tA.damage + tB.damage) * 0.78),
          attackSpeed: Number((((tA.attackSpeed + tB.attackSpeed) / 2) * 1.05).toFixed(2)),
          range: Math.max(tA.range, tB.range) + 6,
          projectileSpeed: Math.round((tA.projectileSpeed + tB.projectileSpeed) * 0.5),
          role: tA.shortName + '+' + tB.shortName + ' 공용 합진',
          desc: tA.shortName + '·' + tB.shortName + ' 두 속성의 기본 효과를 결합한 공용 2속성 진법.' + (hasWood ? ' (독 표식 사망 영석 +3)' : ''),
          effects: combinedEffects
        };
      }
    }

    const mythicKeys = Object.keys(MYTHIC_COMBOS);
    for (let i = 0; i < mythicKeys.length; i++) {
      const key = mythicKeys[i];
      mythicIds.push(key);
      towers[key] = MYTHIC_COMBOS[key];
    }

    return { towers: towers, comboIds: comboIds, mythicIds: mythicIds };
  }

  const NORMALIZED = buildNormalizedTowers();

  // 하데스2식 기연 유물 8종
  const RELICS = [
    {
      id: 'relic_vein',
      kind: 'relic',
      title: '상단 영맥',
      tag: '상점 기연',
      desc: '경지 무관 상점 2성 확률 +15%, 리롤 비용 -5 (최소 5)',
      apply: { shopTier2Bonus: 0.15, rerollDiscount: 5 }
    },
    {
      id: 'relic_resonance',
      kind: 'relic',
      title: '쌍성 공명',
      tag: '시너지 기연',
      desc: '모든 전역 시너지 발동 피해(검기·독폭발·쇄빙·화상·지진·낙뢰) +45%',
      apply: { synergyProcDamagePct: 0.45 }
    },
    {
      id: 'relic_boss_slayer',
      kind: 'relic',
      title: '파천 일격',
      tag: '보스 기연',
      desc: '중보스·최종보스 상대 모든 피해 +28%',
      apply: { bossDamagePct: 0.28 }
    },
    {
      id: 'relic_double_cast',
      kind: 'relic',
      title: '이중 시전',
      tag: '전투 기연',
      desc: '모든 진법 공격 시 16% 확률로 투사체 1발 추가 연사',
      apply: { doubleCastChance: 0.16 }
    },
    {
      id: 'relic_haste',
      kind: 'relic',
      title: '강기 폭주',
      tag: '전투 기연',
      desc: '모든 진법 공격속도 +18%',
      apply: { attackSpeedAddPct: 0.18 }
    },
    {
      id: 'relic_reach',
      kind: 'relic',
      title: '신식 확장',
      tag: '전투 기연',
      desc: '모든 진법 사거리 +28, 투사체 속도 +30%',
      apply: { rangeFlat: 28, projectileSpeedPct: 0.3 }
    },
    {
      id: 'relic_fortune',
      kind: 'relic',
      title: '영석의 축복',
      tag: '경제 기연',
      desc: '웨이브 클리어 영석 +35(천겁 미감산), 진법 판매 환급률 70% → 85%',
      apply: { waveGoldBonus: 35, sellRefundRatio: 0.85 }
    },
    {
      id: 'relic_innate',
      kind: 'relic',
      title: '선천 영근',
      tag: '전투 기연',
      desc: '모든 진법 기본 공격력 및 독·장판 틱 피해 +22%',
      apply: { damageAddPct: 0.22 }
    },
    {
      id: 'relic_crit_master',
      kind: 'relic',
      title: '검심통명',
      tag: '치명 기연',
      desc: '모든 치명타 확률 +10%, 치명타 배율 +0.35 (미보유 진법에도 10% 치명타 부여)',
      apply: { critChanceAdd: 0.1, critMultAdd: 0.35 }
    },
    {
      id: 'relic_plague_lord',
      kind: 'relic',
      title: '만독불침',
      tag: '맹독 기연',
      desc: '독 틱 피해 +35%, 독 표식 적 받는 모든 피해 +12%',
      apply: { poisonTickPct: 0.35, poisonVulnPct: 0.12 }
    },
    {
      id: 'relic_frost_heart',
      kind: 'relic',
      title: '빙심결',
      tag: '빙결 기연',
      desc: '둔화·빙결 상태 적 상대 모든 피해 +22%',
      apply: { slowFreezeVulnPct: 0.22 }
    },
    {
      id: 'relic_inferno_core',
      kind: 'relic',
      title: '화염핵',
      tag: '폭발 기연',
      desc: '광역(폭발)·장판 피해 +24%, 광역·장판 반경 +14%',
      apply: { areaDamagePct: 0.24, areaRadiusPct: 0.14 }
    },
    {
      id: 'relic_earth_shatter',
      kind: 'relic',
      title: '파갑진',
      tag: '파갑 기연',
      desc: '모든 방깎 수치 +3, 방어력 0인 적 상대 모든 피해 +15%',
      apply: { armorShredFlat: 3, zeroArmorVulnPct: 0.15 }
    },
    {
      id: 'relic_vein_master',
      kind: 'relic',
      title: '지맥통달',
      tag: '영맥 기연',
      desc: '영맥 공명 타워 최종 피해 ×1.18 추가 증폭 + 웨이브당 무료 진법 이전 +1회',
      apply: { veinResonantDmgMult: 1.18, bonusFreeMoves: 1 }
    }
  ];

  const FALLBACK_RELICS = [
    {
      id: 'fb_overdrive_dmg',
      kind: 'fallback',
      title: '무극 검기 연마',
      tag: '무한 강화',
      desc: '모든 진법 최종 공격력 ×1.14 (곱연산)',
      apply: { damageMultFactor: 1.14 }
    },
    {
      id: 'fb_overdrive_spd',
      kind: 'fallback',
      title: '무극 진기 가속',
      tag: '무한 강화',
      desc: '모든 진법 공격속도 +12%',
      apply: { attackSpeedAddPct: 0.12 }
    },
    {
      id: 'fb_overdrive_gold',
      kind: 'fallback',
      title: '대영맥 채굴',
      tag: '영석 보상',
      desc: '즉시 영석 +140 획득',
      apply: { instantGold: 140 }
    }
  ];

  // 요수 원형 테이블 (v0.4: 33~35칸 길 길이 · 15파 3막 반영)
  const ENEMIES = {
    wolf: {
      id: 'wolf',
      name: '혈안 요랑',
      maxHp: 45,
      speed: 60,
      armor: 0,
      reward: 8,
      livesCost: 1,
      radius: 13,
      color: '#cbd5e1',
      stroke: '#64748b'
    },
    bat: {
      id: 'bat',
      name: '독안개 박쥐',
      maxHp: 56,
      speed: 66,
      armor: 0,
      reward: 8,
      livesCost: 1,
      radius: 11,
      color: '#a78bfa',
      stroke: '#6d28d9'
    },
    armored: {
      id: 'armored',
      name: '철갑 천산갑',
      maxHp: 190,
      speed: 55,
      armor: 5,
      reward: 9,
      livesCost: 1,
      radius: 15,
      color: '#94a3b8',
      stroke: '#e2e8f0'
    },
    fox: {
      id: 'fox',
      name: '질풍 영호',
      maxHp: 235,
      speed: 100,
      armor: 2,
      reward: 7,
      livesCost: 1,
      radius: 12,
      color: '#67e8f9',
      stroke: '#0891b2'
    },
    golem: {
      id: 'golem',
      name: '흑암 석괴',
      maxHp: 550,
      speed: 52,
      armor: 9,
      regenPerSec: 12,
      reward: 13,
      livesCost: 2,
      radius: 17,
      color: '#d6a46c',
      stroke: '#92400e',
      isElite: true
    },
    swarm: {
      id: 'swarm',
      name: '혈염 요충',
      maxHp: 330,
      speed: 82,
      armor: 2,
      reward: 6,
      livesCost: 1,
      radius: 11,
      color: '#fda4af',
      stroke: '#be123c'
    },
    general: {
      id: 'general',
      name: '고대 요장',
      maxHp: 800,
      speed: 66,
      armor: 8,
      regenPerSec: 18,
      reward: 13,
      livesCost: 2,
      radius: 16,
      color: '#f97316',
      stroke: '#fed7aa',
      isElite: true
    },
    splitMinion: {
      id: 'splitMinion',
      name: '분열 요수',
      maxHp: 260,
      speed: 92,
      armor: 1,
      reward: 2,
      livesCost: 1,
      radius: 9,
      color: '#c084fc',
      stroke: '#f5d0fe',
      isSplitMinion: true
    },
    midboss1: {
      id: 'midboss1',
      name: '철갑 요수장',
      maxHp: 2400,
      speed: 54,
      armor: 8,
      slowResist: 0.25,
      reward: 80,
      livesCost: 5,
      radius: 20,
      color: '#fbbf24',
      stroke: '#fef08a',
      isMidBoss: true
    },
    midboss2: {
      id: 'midboss2',
      name: '천년 요수왕',
      maxHp: 18000,
      speed: 54,
      armor: 13,
      regenPerSec: 24,
      slowResist: 0.4,
      reward: 130,
      livesCost: 6,
      radius: 21,
      color: '#fb7185',
      stroke: '#fed7aa',
      isMidBoss: true
    },
    boss: {
      id: 'boss',
      name: '태고 마존',
      maxHp: 38000,
      speed: 54,
      armor: 15,
      regenPerSec: 24,
      slowResist: 0.5,
      reward: 250,
      livesCost: 15,
      radius: 24,
      color: '#f43f5e',
      stroke: '#fef08a',
      isBoss: true,
      isFinalBoss: true,
      instantDefeatOnLeak: true
    }
  };

  // 15파 3막 (입문 기준 1~14파 누적 기본 수입: 초기 145 + 3,711 = 3,856g)
  const WAVES = [
    {
      number: 1,
      title: '1파 · 요랑 정찰대',
      hint: '0파에서 맵·난이도를 고르고 주속성이 일치하는 오행 영맥(명당)에 진법을 배치하세요! (5파 보스 칭호 예고 확인)',
      clearBonus: 25,
      groups: [{ enemyId: 'wolf', count: 10, interval: 0.9 }]
    },
    {
      number: 2,
      title: '2파 · 동굴 박쥐 떼',
      hint: 'Lv.2 축기(80g) 경지 돌파 권장 — 배치 9기 확대 + 상점 2성(12%) 개방',
      clearBonus: 30,
      groups: [{ enemyId: 'bat', count: 12, interval: 0.8 }]
    },
    {
      number: 3,
      title: '3파 · 철갑 천산갑',
      hint: '방어력 5 중갑 등장 · 클리어 시 첫 기연 유물 #1 획득!',
      clearBonus: 35,
      groups: [{ enemyId: 'armored', count: 11, interval: 0.85 }]
    },
    {
      number: 4,
      title: '4파 · 질풍 정찰',
      hint: '고속 영호 + 중갑 혼성 — 패스트 금단(Lv.3 · 180g) 돌파 분기점',
      clearBonus: 40,
      groups: [
        { enemyId: 'fox', count: 12, interval: 0.56 },
        { enemyId: 'armored', count: 4, interval: 0.85, delayBefore: 0.6 }
      ]
    },
    {
      number: 5,
      title: '5파 · [1막 보스] 철갑 요수장',
      hint: '랜덤 칭호 1개 보유 · 정석 금단(Lv.3) 돌파로 Tier 3 신화 융합을 여세요!',
      clearBonus: 55,
      groups: [
        { enemyId: 'armored', count: 5, interval: 0.82 },
        { enemyId: 'midboss1', count: 1, interval: 1.5, delayBefore: 0.8 }
      ]
    },
    {
      number: 6,
      title: '6파 · 질풍과 암석',
      hint: '클리어 시 기연 유물 #2 획득 · 10파 대보스 칭호 예고 개시',
      clearBonus: 50,
      scale: { hpMult: 1.15, spdMult: 1.0, armorAdd: 0 },
      groups: [
        { enemyId: 'fox', count: 16, interval: 0.52 },
        { enemyId: 'golem', count: 5, interval: 0.95, delayBefore: 0.7 }
      ]
    },
    {
      number: 7,
      title: '7파 · 흑암 석괴 행진',
      hint: '고방어·재생 석괴 군단 — 첫 신화 진법과 방깎·독 진형을 정비하세요',
      clearBonus: 55,
      scale: { hpMult: 1.2, spdMult: 1.0, armorAdd: 0 },
      groups: [{ enemyId: 'golem', count: 12, interval: 0.84 }]
    },
    {
      number: 8,
      title: '8파 · 혈염 요충 쇄도',
      hint: '28마리 물량 + 영호 쇄도 — 광역 화력 및 전역 시너지 점검',
      clearBonus: 60,
      scale: { hpMult: 1.25, spdMult: 1.0, armorAdd: 0 },
      groups: [
        { enemyId: 'swarm', count: 28, interval: 0.36 },
        { enemyId: 'fox', count: 8, interval: 0.48, delayBefore: 0.6 }
      ]
    },
    {
      number: 9,
      title: '9파 · 고대 요장 선봉',
      hint: '정예 요장 + 석괴 복합 공세 · 클리어 시 기연 유물 #3 획득!',
      clearBonus: 68,
      scale: { hpMult: 1.3, spdMult: 1.0, armorAdd: 0 },
      groups: [
        { enemyId: 'general', count: 10, interval: 0.74 },
        { enemyId: 'golem', count: 6, interval: 0.88, delayBefore: 0.7 }
      ]
    },
    {
      number: 10,
      title: '10파 · [2막 대보스] 천년 요수왕',
      hint: '칭호 1개(천겁 2개) · 원영(Lv.4 · 320g) 돌파 및 신화 2~3기 점검 시점',
      clearBonus: 85,
      groups: [
        { enemyId: 'general', count: 6, interval: 0.8 },
        { enemyId: 'midboss2', count: 1, interval: 1.5, delayBefore: 0.9 }
      ]
    },
    {
      number: 11,
      title: '11파 · 마군 진격',
      hint: '3막 개시 · 15파 최종보스 태고 마존의 칭호 2종 예고 확인!',
      clearBonus: 75,
      scale: { hpMult: 1.4, spdMult: 1.05, armorAdd: 1 },
      groups: [
        { enemyId: 'general', count: 14, interval: 0.68 },
        { enemyId: 'fox', count: 12, interval: 0.48, delayBefore: 0.6 }
      ]
    },
    {
      number: 12,
      title: '12파 · 혈염 석괴 대군',
      hint: '대물량 + 중갑 석괴 · 클리어 시 마지막 스토리 기연 유물 #4 획득!',
      clearBonus: 85,
      scale: { hpMult: 1.65, spdMult: 1.08, armorAdd: 2 },
      groups: [
        { enemyId: 'swarm', count: 34, interval: 0.34 },
        { enemyId: 'golem', count: 10, interval: 0.8, delayBefore: 0.6 }
      ]
    },
    {
      number: 13,
      title: '13파 · 철갑 요장 군단',
      hint: '고방어 군단 — 방깎·독·신화 집중 화력으로 돌파하세요',
      clearBonus: 95,
      scale: { hpMult: 1.95, spdMult: 1.1, armorAdd: 3 },
      groups: [
        { enemyId: 'armored', count: 16, interval: 0.6 },
        { enemyId: 'general', count: 14, interval: 0.68, delayBefore: 0.6 }
      ]
    },
    {
      number: 14,
      title: '14파 · 총공세 전야',
      hint: '최종 결전 직전! 화신(Lv.5 · 480g) 돌파로 최종딜과 시너지 상한을 끌어올리세요',
      clearBonus: 110,
      scale: { hpMult: 2.3, spdMult: 1.12, armorAdd: 4 },
      groups: [
        { enemyId: 'general', count: 16, interval: 0.64 },
        { enemyId: 'fox', count: 16, interval: 0.45, delayBefore: 0.5 },
        { enemyId: 'golem', count: 8, interval: 0.78, delayBefore: 0.6 }
      ]
    },
    {
      number: 15,
      title: '15파 · [3막 최종보스] 태고 마존',
      hint: '칭호 2개 보유 · 유출 시 즉시 패배! 격파 시 승리, 대승(Lv.6+) · 신화 상한 확장 해금',
      clearBonus: 160,
      groups: [
        { enemyId: 'general', count: 8, interval: 0.72 },
        { enemyId: 'golem', count: 4, interval: 0.85, delayBefore: 0.7 },
        { enemyId: 'boss', count: 1, interval: 1.5, delayBefore: 1.0 }
      ]
    }
  ];

  window.GAME_DATA = {
    version: '0.6.0',
    config: CONFIG,
    realms: REALMS,
    daeseungConfig: DAESEUNG_CONFIG,
    maps: MAPS,
    mapOrder: MAP_ORDER,
    map: MAPS[CONFIG.defaultMapId], // 구형 render.js 호환용 기본 맵 참조
    spiritVeins: SPIRIT_VEINS,
    bossAffixes: BOSS_AFFIXES,
    bossAffixOrder: BOSS_AFFIX_ORDER,
    tribulationCurses: TRIBULATION_CURSES,
    curseOrder: CURSE_ORDER,
    unexpectedEvents: UNEXPECTED_EVENTS,
    targetingModes: TARGETING_MODES,
    globalSynergies: GLOBAL_SYNERGIES,
    synergyOrder: SYNERGY_ORDER,
    activeTheme: 'inkCave',
    themes: THEMES,
    towerOrder: TOWER_ORDER,
    comboIds: NORMALIZED.comboIds,
    mythicIds: NORMALIZED.mythicIds,
    mythicAwakenings: MYTHIC_AWAKENINGS,
    towers: NORMALIZED.towers,
    relics: RELICS,
    fallbackRelics: FALLBACK_RELICS,
    enemies: ENEMIES,
    waves: WAVES
  };
})();
