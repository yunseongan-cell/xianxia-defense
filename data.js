/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.3.1 — 통합 설계도 (window.GAME_DATA)
 * --------------------------------------------------------------------------
 * - Tier 3 신화 4파 중보스 격파 후 해금(금단기 돌파), 융합비 160g, 전장 고유 1기
 * - 입문 경제(~15% 절감) + 5~10파 체력(~25% 상향) + 천겁(하드 모드) 프리셋
 * - 전 시너지 고정 피해 웨이브 비례({ base, perWave }) 스케일링
 * - Tier 2 10쌍 상점가 === 재료 합산 원가 100% 일치
 * ========================================================================== */

(function () {
  'use strict';

  const CONFIG = {
    startingGold: 145,
    startingLives: 15,
    sellRefundRatio: 0.7,
    maxFrameDt: 0.05,
    poisonTickInterval: 0.5,
    burnTickInterval: 0.5,
    maxSlowRatio: 0.5,
    maxAttackSpeed: 4.5,
    maxRange: 340,
    maxHazards: 12,
    maxHazardStacks: 3,
    hazardStackStepPct: 0.35,
    maxTowers: 16,
    maxVfx: 80,
    maxFloatingTexts: 40,
    poisonRegenReduction: 0.6,
    bossCcImmuneDuration: 3.0,
    bossCcDurationScale: 0.5,
    shopSlots: 4,
    shopRerollBaseCost: 15,
    shopRerollStepCost: 5,
    shopRerollMaxCost: 35,
    shopRerollMinCost: 5,
    mergeFeeGenericT2: 20,
    mergeFeeSignatureT2: 30,
    mergeFeeMythicT3: 160,
    mythicUnlockWave: 4,
    uniqueMythicOnBoard: true,
    relicWaveNumbers: [2, 4, 6, 8],
    relicFreeRerollsPerModal: 1,
    storyWaves: 10,
    endlessBossInterval: 3,
    difficultyPresets: {
      normal: {
        id: 'normal',
        label: '입문',
        desc: '표준 난이도',
        hpMult: 1.0,
        speedMult: 1.0,
        goldMult: 1.0
      },
      hard: {
        id: 'hard',
        label: '천겁',
        desc: '적 체력 +25% · 이속 +8% · 기본 영석 -10%',
        hpMult: 1.25,
        speedMult: 1.08,
        goldMult: 0.9
      }
    }
  };

  const TARGETING_MODES = [
    { id: 'first', label: '선두' },
    { id: 'strong', label: '최고체력' },
    { id: 'unafflicted', label: '미감염' }
  ];

  // 전장 전역 시너지 정의 (고정 피해는 { base, perWave } 웨이브 비례 스케일링)
  const GLOBAL_SYNERGIES = {
    metal: {
      id: 'metal',
      name: '금 · 검기',
      shortLabel: '금',
      color: '#fef08a',
      thresholds: [2, 4],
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
        }
      }
    },
    wood: {
      id: 'wood',
      name: '목 · 역병',
      shortLabel: '목',
      color: '#2dd4bf',
      thresholds: [2, 4],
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
        }
      }
    },
    water: {
      id: 'water',
      name: '수 · 빙결',
      shortLabel: '수',
      color: '#60a5fa',
      thresholds: [2, 4],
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
        }
      }
    },
    fire: {
      id: 'fire',
      name: '화 · 작열',
      shortLabel: '화',
      color: '#ff5a36',
      thresholds: [2, 4],
      tiers: {
        2: {
          burnTickDamage: { base: 3, perWave: 0.6 },
          burnDuration: 2.5,
          splashRadiusBonusPct: 0.15,
          deathBlastRadius: 0,
          deathBlastDamage: null
        },
        4: {
          burnTickDamage: { base: 6, perWave: 1.2 },
          burnDuration: 2.5,
          splashRadiusBonusPct: 0.3,
          deathBlastRadius: 65,
          deathBlastDamage: { base: 14, perWave: 3 }
        }
      }
    },
    earth: {
      id: 'earth',
      name: '토 · 지진',
      shortLabel: '토',
      color: '#c26d1f',
      thresholds: [2, 4],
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
        }
      }
    },
    harmony: {
      id: 'harmony',
      name: '오행조화',
      shortLabel: '오행',
      color: '#c084fc',
      thresholds: [5],
      tiers: {
        5: {
          procChance: 0.15,
          damage: { base: 25, perWave: 8 },
          radius: 65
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

  const MAP = {
    cols: 16,
    rows: 9,
    cellSize: 60,
    width: 960,
    height: 540,
    waypoints: [
      { col: 0, row: 2 },
      { col: 5, row: 2 },
      { col: 5, row: 6 },
      { col: 9, row: 6 },
      { col: 9, row: 2 },
      { col: 15, row: 2 }
    ]
  };

  const TOWER_ORDER = ['metal', 'wood', 'water', 'fire', 'earth'];

  const BASE_TOWERS = {
    metal: {
      id: 'metal',
      tier: 1,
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
      desc: '0.5초 방무 독(5, 재생 60% 억제). 독 표식 사망 시 영석 +3.',
      effects: [
        {
          type: 'poison',
          tickDamage: 5,
          tickInterval: 0.5,
          duration: 3.0,
          ignoreArmor: true,
          deathBonusGold: 3
        }
      ]
    },
    water: {
      id: 'water',
      tier: 1,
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
      desc: '42% 둔화 + 0.5초 방무 맹독(13, 재생 60% 억제). 둔화 적 독 +50%, 사망 영석 +4.',
      effects: [
        { type: 'slow', ratio: 0.42, duration: 2.8 },
        {
          type: 'poison',
          tickDamage: 13,
          tickInterval: 0.5,
          duration: 3.5,
          ignoreArmor: true,
          deathBonusGold: 4,
          bonusVsSlowed: 0.5
        }
      ]
    },
    'earth+fire': {
      id: 'earth+fire',
      tier: 2,
      isSignature: true,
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
      glow: 'rgba(255, 90, 54, 0.7)',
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

  // Tier 3 신화 진법 4종 (4파 중보스 격파 후 해금 · 융합비 160g · 전장 고유 1기 · 10쌍 100% 커버)
  const MYTHIC_COMBOS = {
    'fire+metal+wood': {
      id: 'fire+metal+wood',
      tier: 3,
      isMythic: true,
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
      desc: '반경 92 치명 폭발(32%, 2.3배) + 범위 내 전원 삼매화독(17/0.5초 방무, 사망 영석 +6).',
      effects: [
        { type: 'crit', chance: 0.32, multiplier: 2.3 },
        { type: 'splash', radius: 92, ratio: 0.85, explodeOnLastPos: true, spreadStatuses: true },
        {
          type: 'poison',
          tickDamage: 17,
          tickInterval: 0.5,
          duration: 3.6,
          ignoreArmor: true,
          deathBonusGold: 6
        }
      ]
    },
    'metal+water+wood': {
      id: 'metal+water+wood',
      tier: 3,
      isMythic: true,
      elements: ['metal', 'water', 'wood'],
      name: '태극빙뢰(太極氷雷)',
      shortName: '태극빙뢰',
      hanja: '氷雷',
      shape: 'hexagon',
      projectileShape: 'diamond',
      symbol: '✦',
      color: '#60a5fa',
      secondaryColor: '#2dd4bf',
      tertiaryColor: '#fef08a',
      glow: 'rgba(96, 185, 250, 0.85)',
      cost: 340,
      mergeFee: CONFIG.mergeFeeMythicT3,
      damage: 48,
      attackSpeed: 1.38,
      range: 185,
      projectileSpeed: 470,
      role: '신화 · 연쇄 빙뢰 + 맹독',
      desc: '46% 둔화 + 방무 맹독(19, 둔화 +50%) + 주변 3명 연쇄 빙뢰(75% 피해, 기둔화 적 +50%, 사망 영석 +6).',
      effects: [
        { type: 'crit', chance: 0.3, multiplier: 2.15 },
        { type: 'slow', ratio: 0.46, duration: 3.0 },
        {
          type: 'poison',
          tickDamage: 19,
          tickInterval: 0.5,
          duration: 3.8,
          ignoreArmor: true,
          deathBonusGold: 6,
          bonusVsSlowed: 0.5
        },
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
      glow: 'rgba(255, 100, 60, 0.85)',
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
      role: '신화 · 보스 처형 초고속 독검진',
      desc: '초고속 연사 + 방깎 -10 + 방무 맹독(15, 재생 60% 억제, 사망 영석 +6) + 35% 치명(2.5배) + 잃은 체력 3.5% 처형(최대 +160).',
      effects: [
        { type: 'crit', chance: 0.35, multiplier: 2.5 },
        { type: 'armorShred', amount: 10, duration: 4.0 },
        {
          type: 'poison',
          tickDamage: 15,
          tickInterval: 0.5,
          duration: 3.5,
          ignoreArmor: true,
          deathBonusGold: 6
        },
        { type: 'execute', missingHpPct: 0.035, maxBonus: 160 }
      ]
    }
  };

  function cloneEffectForGeneric(eff) {
    const copy = Object.assign({}, eff);
    if (copy.type === 'splash') {
      copy.spreadStatuses = false;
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
        const combinedEffects = tA.effects.map(cloneEffectForGeneric).concat(
          tB.effects.map(cloneEffectForGeneric)
        );

        towers[key] = {
          id: key,
          tier: 2,
          isSignature: false,
          elements: [pair[0], pair[1]],
          name: tA.shortName + tB.shortName + '(' + tA.hanja + tB.hanja + ') 합진',
          shortName: tA.shortName + tB.shortName,
          hanja: tA.hanja + tB.hanja,
          shape: tA.shape,
          projectileShape: tA.projectileShape,
          symbol: tA.symbol + tB.symbol,
          color: tA.color,
          secondaryColor: tB.color,
          tertiaryColor: null,
          glow: tA.glow,
          cost: tA.cost + tB.cost + CONFIG.mergeFeeGenericT2,
          mergeFee: CONFIG.mergeFeeGenericT2,
          damage: Math.round((tA.damage + tB.damage) * 0.78),
          attackSpeed: Number((((tA.attackSpeed + tB.attackSpeed) / 2) * 1.05).toFixed(2)),
          range: Math.max(tA.range, tB.range) + 6,
          projectileSpeed: Math.round((tA.projectileSpeed + tB.projectileSpeed) * 0.5),
          role: tA.shortName + '+' + tB.shortName + ' 공용 합진',
          desc: tA.shortName + '·' + tB.shortName + ' 두 속성의 기본 효과를 결합한 공용 2속성 진법.',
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
      title: '영맥 개방',
      tag: '상점 기연',
      desc: '상점 2속성 등장 확률 +15%(3~4파 즉시 적용), 상점 리롤 비용 -5 (최소 5)',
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

  // 요수 원형 테이블 (입문 기준: 1~4파 유지, 5~10파 체력 ~25% 상향, 기본 영석 ~15% 절감)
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
      stroke: '#92400e'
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
      stroke: '#fed7aa'
    },
    midboss1: {
      id: 'midboss1',
      name: '철갑 요수장',
      maxHp: 1650,
      speed: 52,
      armor: 8,
      slowResist: 0.25,
      reward: 70,
      livesCost: 5,
      radius: 20,
      color: '#fbbf24',
      stroke: '#fef08a',
      isMidBoss: true
    },
    midboss2: {
      id: 'midboss2',
      name: '적염 마왕수',
      maxHp: 6400,
      speed: 54,
      armor: 10,
      regenPerSec: 18,
      slowResist: 0.4,
      reward: 110,
      livesCost: 5,
      radius: 21,
      color: '#fb7185',
      stroke: '#fed7aa',
      isMidBoss: true
    },
    boss: {
      id: 'boss',
      name: '천년 요수왕',
      maxHp: 17000,
      speed: 52,
      armor: 13,
      slowResist: 0.5,
      reward: 170,
      livesCost: 15,
      radius: 23,
      color: '#f43f5e',
      stroke: '#fef08a',
      isBoss: true,
      isFinalBoss: true,
      instantDefeatOnLeak: true
    }
  };

  // 10파 3막 (입문 기준 1~9파 누적 기본 수입: 초기 145 + 1,625 = 1,770g)
  const WAVES = [
    {
      number: 1,
      title: '1파 · 요랑 정찰대',
      hint: '상점에서 진법 2기 배치 후 첫 2시너지 준비 (1파 시작 전 입문/천겁 선택 가능)',
      clearBonus: 20,
      groups: [{ enemyId: 'wolf', count: 10, interval: 0.92 }]
    },
    {
      number: 2,
      title: '2파 · 동굴 박쥐 떼',
      hint: '클리어 시 첫 기연 유물(3택1) 획득! 4파 중보스 격파 시 신화 융합 해금',
      clearBonus: 25,
      groups: [{ enemyId: 'bat', count: 12, interval: 0.82 }]
    },
    {
      number: 3,
      title: '3파 · 철갑 천산갑',
      hint: '방어력 5 중갑 등장 — 전장 재료 흡수로 첫 2속성 영웅 진법 융합',
      clearBonus: 30,
      groups: [{ enemyId: 'armored', count: 11, interval: 0.88 }]
    },
    {
      number: 4,
      title: '4파 · [중보스] 철갑 요수장',
      hint: '격파 시 금단기 돌파(Tier 3 신화 융합 해금) + 기연 유물 #2 획득!',
      clearBonus: 42,
      groups: [
        { enemyId: 'armored', count: 4, interval: 0.85 },
        { enemyId: 'midboss1', count: 1, interval: 1.5, delayBefore: 0.8 }
      ]
    },
    {
      number: 5,
      title: '5파 · 질풍과 암석',
      hint: '상점에 2속성 완성품(18%) 개방 & 신화 융합 가동! 고속+재생 복합 공세',
      clearBonus: 38,
      groups: [
        { enemyId: 'fox', count: 16, interval: 0.54 },
        { enemyId: 'golem', count: 4, interval: 1.0, delayBefore: 0.7 }
      ]
    },
    {
      number: 6,
      title: '6파 · 흑암 석괴 행진',
      hint: '방어 9 + 재생 12/s 행군 — 첫 고유 신화 진법(+160g)과 4시너지 구축',
      clearBonus: 42,
      groups: [{ enemyId: 'golem', count: 12, interval: 0.85 }]
    },
    {
      number: 7,
      title: '7파 · 혈염 요충 대물량',
      hint: '26마리 물량 러시 — 광역 시너지 & 고유 신화 2기 완성 타이밍',
      clearBonus: 46,
      groups: [{ enemyId: 'swarm', count: 26, interval: 0.38 }]
    },
    {
      number: 8,
      title: '8파 · [중보스] 적염 마왕수',
      hint: '상점 2속성 30% 개방! 재생 요장 호위 + 적염 마왕수(둔화저항 40%)',
      clearBonus: 60,
      groups: [
        { enemyId: 'general', count: 5, interval: 0.85 },
        { enemyId: 'midboss2', count: 1, interval: 1.5, delayBefore: 0.9 }
      ]
    },
    {
      number: 9,
      title: '9파 · 요장 총공세',
      hint: '최종 결전 직전 마지막 영석 수급 — 상점 리롤로 최종 신화·시너지 완성',
      clearBonus: 64,
      groups: [
        { enemyId: 'general', count: 12, interval: 0.72 },
        { enemyId: 'fox', count: 10, interval: 0.52, delayBefore: 0.8 }
      ]
    },
    {
      number: 10,
      title: '10파 · [최종보스] 천년 요수왕',
      hint: '최종보스 유출 시 즉시 패배! 고유 신화 2~3기와 전역 시너지로 격파하세요',
      clearBonus: 100,
      groups: [
        { enemyId: 'armored', count: 6, interval: 0.7 },
        { enemyId: 'general', count: 4, interval: 0.82, delayBefore: 0.8 },
        { enemyId: 'boss', count: 1, interval: 1.5, delayBefore: 1.0 }
      ]
    }
  ];

  window.GAME_DATA = {
    version: '0.3.1',
    config: CONFIG,
    targetingModes: TARGETING_MODES,
    globalSynergies: GLOBAL_SYNERGIES,
    synergyOrder: SYNERGY_ORDER,
    activeTheme: 'inkCave',
    themes: THEMES,
    map: MAP,
    towerOrder: TOWER_ORDER,
    comboIds: NORMALIZED.comboIds,
    mythicIds: NORMALIZED.mythicIds,
    towers: NORMALIZED.towers,
    relics: RELICS,
    fallbackRelics: FALLBACK_RELICS,
    enemies: ENEMIES,
    waves: WAVES
  };
})();
