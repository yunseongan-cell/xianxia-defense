/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.3 — 순수 시뮬레이션 엔진 (window.GameEngine)
 * --------------------------------------------------------------------------
 * - DOM / Canvas 완전 무의존 (Node.js 헤드리스 테스트 가능)
 * - 4칸 진법 상점(원자 구매·잠금·리롤), 전장 전역 시너지 6종(눈에 보이는 발동)
 * - Tier 1->2->3 신화 재료 흡수 융합, 기연 유물 8종, 10파 3막 + 선택형 무한모드
 * - 버그 원천 차단: depth<1 연쇄 제한, 보스 ccImmuneTimer, 최종보스 유출 즉시 패배,
 *   GAME_DATA 불변, maxVfx=80 / maxFloatingTexts=40 / maxHazards=12 FIFO 상한
 * ========================================================================== */

(function () {
  'use strict';

  const DATA = window.GAME_DATA;

  /* ------------------------------------------------------------------------
   * 1. 경로 / 좌표 순수 유틸
   * ------------------------------------------------------------------------ */
  function cellToCenter(col, row) {
    const cs = DATA.map.cellSize;
    return { x: col * cs + cs * 0.5, y: row * cs + cs * 0.5 };
  }

  function buildPathData() {
    const wps = DATA.map.waypoints;
    const points = wps.map(function (wp) {
      return cellToCenter(wp.col, wp.row);
    });
    const segments = [];
    let totalLength = 0;

    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      segments.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, dx: dx, dy: dy, len: len, startDist: totalLength });
      totalLength += len;
    }

    const pathCells = new Set();
    for (let i = 0; i < wps.length - 1; i++) {
      const c0 = wps[i].col;
      const r0 = wps[i].row;
      const c1 = wps[i + 1].col;
      const r1 = wps[i + 1].row;
      const dc = Math.sign(c1 - c0);
      const dr = Math.sign(r1 - r0);
      let c = c0;
      let r = r0;
      pathCells.add(c + ',' + r);
      while (c !== c1 || r !== r1) {
        c += dc;
        r += dr;
        pathCells.add(c + ',' + r);
      }
    }

    return { points: points, segments: segments, totalLength: totalLength, pathCells: pathCells };
  }

  const PATH = buildPathData();

  function positionAtDistance(dist) {
    if (dist <= 0) return { x: PATH.points[0].x, y: PATH.points[0].y };
    if (dist >= PATH.totalLength) {
      const last = PATH.points[PATH.points.length - 1];
      return { x: last.x, y: last.y };
    }
    for (let i = 0; i < PATH.segments.length; i++) {
      const seg = PATH.segments[i];
      if (dist <= seg.startDist + seg.len) {
        const t = (dist - seg.startDist) / seg.len;
        return { x: seg.ax + seg.dx * t, y: seg.ay + seg.dy * t };
      }
    }
    const last = PATH.points[PATH.points.length - 1];
    return { x: last.x, y: last.y };
  }

  function shuffleArray(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function getCanonicalTowerId(elements) {
    return elements.slice().sort().join('+');
  }

  function getMaxTowers() {
    return typeof DATA.config.maxTowers === 'number' ? DATA.config.maxTowers : null;
  }

  /* ------------------------------------------------------------------------
   * 2. VFX / FloatingText FIFO 상한 헬퍼 (engine.js 소유 — render.js 읽기전용 유지)
   * ------------------------------------------------------------------------ */
  function pushVfx(state, item) {
    state.vfx.push(item);
    const maxVfx = DATA.config.maxVfx || 80;
    while (state.vfx.length > maxVfx) {
      state.vfx.shift();
    }
  }

  function addRingVfx(state, x, y, maxRadius, color, duration) {
    pushVfx(state, {
      kind: 'ring',
      x: x,
      y: y,
      maxRadius: maxRadius,
      color: color,
      age: 0,
      duration: duration || 0.34
    });
  }

  function addBeamVfx(state, x1, y1, x2, y2, color, width, duration) {
    pushVfx(state, {
      kind: 'beam',
      x1: x1,
      y1: y1,
      x2: x2,
      y2: y2,
      color: color,
      width: width || 3,
      age: 0,
      duration: duration || 0.24
    });
  }

  function addLightningVfx(state, x, y, radius, color) {
    pushVfx(state, {
      kind: 'lightning',
      x: x,
      y: y,
      radius: radius || 65,
      color: color || '#c084fc',
      age: 0,
      duration: 0.36
    });
  }

  function addFreezeVfx(state, x, y, radius) {
    pushVfx(state, {
      kind: 'freeze',
      x: x,
      y: y,
      radius: radius || 22,
      color: '#93c5fd',
      age: 0,
      duration: 0.42
    });
  }

  function addQuakeVfx(state, x, y, maxRadius) {
    pushVfx(state, {
      kind: 'quake',
      x: x,
      y: y,
      maxRadius: maxRadius || 95,
      color: '#d6a46c',
      age: 0,
      duration: 0.38
    });
  }

  function pushFloatingText(state, x, y, text, color, scale) {
    state.floatingTexts.push({
      x: x,
      y: y,
      text: text,
      color: color || '#e8eef9',
      scale: scale || 1,
      age: 0,
      duration: 0.78
    });
    const maxFt = DATA.config.maxFloatingTexts || 40;
    while (state.floatingTexts.length > maxFt) {
      state.floatingTexts.shift();
    }
  }

  function showToast(state, msg, duration) {
    state.toastMessage = msg;
    state.toastTimer = duration || 2.8;
  }

  /* ------------------------------------------------------------------------
   * 3. 전역 시너지 계산 (전장 내 모든 타워의 elements 합산 — 융합 손실 0)
   * ------------------------------------------------------------------------ */
  function getActiveSynergies(state, extraTowerTypeId) {
    const counts = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };

    for (let i = 0; i < state.towers.length; i++) {
      const def = DATA.towers[state.towers[i].typeId];
      if (!def || !def.elements) continue;
      for (let e = 0; e < def.elements.length; e++) {
        const el = def.elements[e];
        if (counts[el] !== undefined) counts[el] += 1;
      }
    }

    if (extraTowerTypeId && DATA.towers[extraTowerTypeId]) {
      const extraEls = DATA.towers[extraTowerTypeId].elements || [];
      for (let e = 0; e < extraEls.length; e++) {
        const el = extraEls[e];
        if (counts[el] !== undefined) counts[el] += 1;
      }
    }

    let harmonyCount = 0;
    const tiers = {};
    for (let i = 0; i < DATA.towerOrder.length; i++) {
      const el = DATA.towerOrder[i];
      const c = counts[el];
      if (c >= 1) harmonyCount += 1;
      if (c >= 4) tiers[el] = 4;
      else if (c >= 2) tiers[el] = 2;
      else tiers[el] = 0;
    }
    tiers.harmony = harmonyCount >= 5 ? 5 : 0;

    return {
      counts: counts,
      harmonyCount: harmonyCount,
      tiers: tiers
    };
  }

  /* ------------------------------------------------------------------------
   * 4. 웨이브 조회 및 무한모드 동적 생성기
   * ------------------------------------------------------------------------ */
  function generateEndlessWave(waveNumber) {
    const k = Math.max(1, waveNumber - DATA.config.storyWaves);
    const hpMult = Math.pow(1.26, k);
    const spdMult = Math.min(1.45, 1 + k * 0.03);
    const armorAdd = Math.floor(k / 2);
    const isBossWave = k % DATA.config.endlessBossInterval === 0;
    const clearBonus = Math.round(90 + k * 18);

    if (isBossWave) {
      return {
        number: waveNumber,
        isEndless: true,
        isBossWave: true,
        title: waveNumber + '파 · [무한 보스] 혼원 마왕 ' + Math.floor(k / DATA.config.endlessBossInterval) + '계',
        hint: '무한 보스 유출 시 즉시 패배! 격파 시 기연 유물(또는 무한 강화) 획득',
        clearBonus: clearBonus + 50,
        scale: { hpMult: hpMult, spdMult: spdMult, armorAdd: armorAdd },
        groups: [
          { enemyId: 'general', count: 5 + Math.min(6, k), interval: 0.72 },
          { enemyId: 'boss', count: 1, interval: 1.5, delayBefore: 0.9 },
          { enemyId: 'fox', count: 8 + Math.min(8, k), interval: 0.48, delayBefore: 0.8 }
        ]
      };
    }

    const pattern = k % 3;
    let groups;
    let subTitle;
    if (pattern === 1) {
      subTitle = '광폭 요장 군단';
      groups = [
        { enemyId: 'general', count: 10 + Math.min(10, k), interval: 0.68 },
        { enemyId: 'golem', count: 6 + Math.min(6, k), interval: 0.78, delayBefore: 0.6 }
      ];
    } else if (pattern === 2) {
      subTitle = '질풍 혈염 쇄도';
      groups = [
        { enemyId: 'swarm', count: 24 + Math.min(14, k * 2), interval: 0.34 },
        { enemyId: 'fox', count: 12 + Math.min(8, k), interval: 0.44, delayBefore: 0.5 }
      ];
    } else {
      subTitle = '혼합 정예 행군';
      groups = [
        { enemyId: 'armored', count: 12 + Math.min(8, k), interval: 0.62 },
        { enemyId: 'general', count: 8 + Math.min(8, k), interval: 0.7, delayBefore: 0.6 }
      ];
    }

    return {
      number: waveNumber,
      isEndless: true,
      isBossWave: false,
      title: waveNumber + '파 · [무한] ' + subTitle,
      hint: '체력 ×' + hpMult.toFixed(2) + ' · 속도 ×' + spdMult.toFixed(2) + ' · 방어 +' + armorAdd,
      clearBonus: clearBonus,
      scale: { hpMult: hpMult, spdMult: spdMult, armorAdd: armorAdd },
      groups: groups
    };
  }

  function getWaveDef(waveNumber) {
    if (waveNumber < 1) return DATA.waves[0];
    if (waveNumber <= DATA.waves.length) {
      return DATA.waves[waveNumber - 1];
    }
    return generateEndlessWave(waveNumber);
  }

  function getDifficultyPreset(difficulty) {
    const presets = DATA.config.difficultyPresets;
    return difficulty === 'hard' ? presets.hard : presets.normal;
  }

  function getEffectiveEnemyStats(enemyId, waveDef, difficulty) {
    const tpl = DATA.enemies[enemyId];
    if (!tpl) return null;
    const diff = getDifficultyPreset(difficulty);
    const scale = waveDef && waveDef.scale ? waveDef.scale : null;
    const hpMult = (scale ? scale.hpMult : 1) * diff.hpMult;
    const spdMult = (scale ? scale.spdMult : 1) * diff.speedMult;
    const armorAdd = scale ? scale.armorAdd : 0;

    return {
      maxHp: Math.max(1, Math.round(tpl.maxHp * hpMult)),
      speed: Math.max(1, Math.round(tpl.speed * spdMult)),
      armor: tpl.armor + armorAdd,
      regenPerSec: tpl.regenPerSec ? Math.round(tpl.regenPerSec * Math.sqrt(scale ? scale.hpMult : 1)) : 0,
      slowResist: tpl.slowResist || 0,
      reward: Math.max(1, Math.round(tpl.reward * diff.goldMult)),
      livesCost: tpl.livesCost
    };
  }

  function getWaveClearBonus(waveDef, difficulty) {
    const raw = waveDef ? waveDef.clearBonus : 30;
    const diff = getDifficultyPreset(difficulty);
    return Math.max(1, Math.round(raw * diff.goldMult));
  }

  function getScaledSynergyValue(spec, waveNum) {
    if (typeof spec === 'number') return spec;
    if (!spec || typeof spec.base !== 'number') return 0;
    const w = Math.max(1, waveNum || 1);
    return Math.max(1, Math.round(spec.base + w * (spec.perWave || 0)));
  }

  function hasMythicOnBoard(state, mythicId) {
    for (let i = 0; i < state.towers.length; i++) {
      if (state.towers[i].typeId === mythicId) return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------------
   * 5. 4칸 진법 상점 (초기 4속성 확정 · 잠금 · 리롤 · 원자 구매)
   * ------------------------------------------------------------------------ */
  function getShopTier2Chance(state) {
    const nextWave = state.currentWave + 1;
    let base = 0;
    if (nextWave >= 8) base = 0.3;
    else if (nextWave >= 5) base = 0.18;
    return Math.min(0.65, base + (state.globalMods.shopTier2Bonus || 0));
  }

  function getShopRerollCost(state) {
    const cfg = DATA.config;
    const raw = Math.min(cfg.shopRerollMaxCost, cfg.shopRerollBaseCost + state.shop.rerollCount * cfg.shopRerollStepCost);
    return Math.max(cfg.shopRerollMinCost, raw - (state.globalMods.rerollDiscount || 0));
  }

  function areAllShopSlotsLocked(state) {
    const slots = state.shop.slots;
    if (!slots || slots.length === 0) return false;
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].sold || !slots[i].locked) return false;
    }
    return true;
  }

  function rollInitialShop(state) {
    const picked = shuffleArray(DATA.towerOrder).slice(0, DATA.config.shopSlots);
    state.shop.slots = [];
    for (let i = 0; i < DATA.config.shopSlots; i++) {
      const id = picked[i];
      state.shop.slots.push({
        slotIndex: i,
        towerId: id,
        cost: DATA.towers[id].cost,
        sold: false,
        locked: false
      });
    }
    state.shop.rerollCount = 0;
  }

  function refreshShop(state, preserveLocked, resetRerollCount) {
    const tier2Chance = getShopTier2Chance(state);
    const existingCounts = {};

    for (let i = 0; i < state.shop.slots.length; i++) {
      const s = state.shop.slots[i];
      if (preserveLocked && s && s.locked && !s.sold) {
        existingCounts[s.towerId] = (existingCounts[s.towerId] || 0) + 1;
      }
    }

    const nextSlots = [];
    for (let i = 0; i < DATA.config.shopSlots; i++) {
      const prev = state.shop.slots[i];
      if (preserveLocked && prev && prev.locked && !prev.sold) {
        nextSlots.push({
          slotIndex: i,
          towerId: prev.towerId,
          cost: prev.cost,
          sold: false,
          locked: true
        });
        continue;
      }

      let pickedId = null;
      const rollTier2 = tier2Chance > 0 && Math.random() < tier2Chance;
      if (rollTier2) {
        const candidates = DATA.comboIds.filter(function (cid) {
          return (existingCounts[cid] || 0) < 1;
        });
        const pool = candidates.length > 0 ? candidates : DATA.comboIds;
        pickedId = pool[Math.floor(Math.random() * pool.length)];
      } else {
        const candidates = DATA.towerOrder.filter(function (tid) {
          return (existingCounts[tid] || 0) < 2;
        });
        const pool = candidates.length > 0 ? candidates : DATA.towerOrder;
        pickedId = pool[Math.floor(Math.random() * pool.length)];
      }

      existingCounts[pickedId] = (existingCounts[pickedId] || 0) + 1;
      nextSlots.push({
        slotIndex: i,
        towerId: pickedId,
        cost: DATA.towers[pickedId].cost,
        sold: false,
        locked: false
      });
    }

    state.shop.slots = nextSlots;
    if (resetRerollCount) {
      state.shop.rerollCount = 0;
    }

    state.selectedShopSlot = null;
  }

  function toggleShopLock(state, slotIndex) {
    if (state.phase !== 'ready' && state.phase !== 'wave') return false;
    const slot = state.shop.slots[slotIndex];
    if (!slot || slot.sold) return false;
    slot.locked = !slot.locked;
    showToast(state, DATA.towers[slot.towerId].shortName + ' 슬롯 ' + (slot.locked ? '잠금' : '잠금 해제'));
    return true;
  }

  function rerollShop(state) {
    if (state.phase !== 'ready' && state.phase !== 'wave') return false;
    if (areAllShopSlotsLocked(state)) {
      showToast(state, '모든 슬롯이 잠겨 있어 리롤할 수 없습니다.');
      return false;
    }
    const cost = getShopRerollCost(state);
    if (state.gold < cost) {
      showToast(state, '리롤 영석이 부족합니다. (' + cost + ' 영석 필요)');
      return false;
    }
    state.gold -= cost;
    state.shop.rerollCount += 1;
    refreshShop(state, true, false);
    showToast(state, '진법 상점 갱신 (-' + cost + ' 영석)');
    return true;
  }

  function selectShopSlot(state, slotIndex) {
    if (state.phase !== 'ready' && state.phase !== 'wave') return false;
    if (slotIndex === null || slotIndex === undefined) {
      state.selectedShopSlot = null;
      return true;
    }
    const slot = state.shop.slots[slotIndex];
    if (!slot || slot.sold) return false;
    if (state.selectedShopSlot === slotIndex) {
      state.selectedShopSlot = null;
      return true;
    }
    const maxTowers = getMaxTowers();
    if (maxTowers !== null && state.towers.length >= maxTowers) {
      showToast(state, '진법 배치 상한(' + maxTowers + '기)에 도달했습니다. 융합하거나 판매하세요.');
      return false;
    }
    state.selectedShopSlot = slotIndex;
    state.selectedTowerId = null;
    return true;
  }

  /* ------------------------------------------------------------------------
   * 6. 상태 초기화 (schemaVersion: 2, 시작 즉시 ready + 4속성 상점)
   * ------------------------------------------------------------------------ */
  function createInitialState(difficulty) {
    const diffId = difficulty === 'hard' ? 'hard' : 'normal';
    const state = {
      schemaVersion: 2,
      difficulty: diffId,
      mythicUnlocked: false,
      justUnlockedMythic: false,
      phase: 'ready', // 'ready' | 'wave' | 'choice' | 'victory' | 'gameover'
      returnPhase: 'ready',
      paused: false,
      pausedBeforeModal: false,
      codexOpen: false,
      pausedBeforeCodex: false,
      endlessMode: false,
      defeatReason: null,
      speedMult: 1,
      gold: DATA.config.startingGold,
      lives: DATA.config.startingLives,
      kills: 0,
      currentWave: 0,
      waveElapsed: 0,
      activeWaveDef: null,
      selectedShopSlot: null,
      selectedTowerId: null,
      nextEntityId: 1,
      shop: {
        slots: [],
        rerollCount: 0
      },
      relicIds: [],
      globalMods: {
        damageAddPct: 0,
        damageMultFactor: 1,
        attackSpeedAddPct: 0,
        rangeFlat: 0,
        projectileSpeedPct: 0,
        doubleCastChance: 0,
        synergyProcDamagePct: 0,
        bossDamagePct: 0,
        shopTier2Bonus: 0,
        rerollDiscount: 0,
        waveGoldBonus: 0,
        sellRefundRatio: DATA.config.sellRefundRatio
      },
      pendingChoices: [],
      choiceRerollRemaining: 0,
      towers: [],
      enemies: [],
      projectiles: [],
      hazards: [],
      vfx: [],
      floatingTexts: [],
      spawnQueue: [],
      toastMessage: '상점에서 진법 2기를 골라 중앙 7열에 배치하고 1파를 시작하세요!',
      toastTimer: 4.5
    };

    rollInitialShop(state);
    return state;
  }

  function setDifficulty(state, difficulty) {
    if (state.currentWave > 0 || state.phase !== 'ready' || state.codexOpen) {
      showToast(state, '난이도는 1파 시작 전에만 변경할 수 있습니다. (재시작 후 변경)');
      return false;
    }
    const nextDiff = difficulty === 'hard' ? 'hard' : 'normal';
    if (state.difficulty === nextDiff) return true;
    state.difficulty = nextDiff;
    const preset = getDifficultyPreset(nextDiff);
    showToast(state, '난이도 변경: ' + preset.label + ' (' + preset.desc + ')', 3.2);
    return true;
  }

  /* ------------------------------------------------------------------------
   * 7. 타워 스탯 계산 — GAME_DATA 원본 불변 보장
   *    (기본값 + 고정합) * (1 + 합%) * 곱%
   * ------------------------------------------------------------------------ */
  function getTowerStats(tower, state) {
    const def = DATA.towers[tower.typeId];
    const mods = state.globalMods;
    const syn = getActiveSynergies(state);
    const hasElement = function (el) {
      return def.elements && def.elements.indexOf(el) !== -1;
    };

    const dmgFlat = 0;
    const dmgAddPct = mods.damageAddPct || 0;
    const dmgMult = mods.damageMultFactor || 1;
    const damage = Math.max(1, Math.round((def.damage + dmgFlat) * (1 + dmgAddPct) * dmgMult));

    const spdFlat = 0;
    const spdAddPct = mods.attackSpeedAddPct || 0;
    const attackSpeed = Math.min(DATA.config.maxAttackSpeed, Number(((def.attackSpeed + spdFlat) * (1 + spdAddPct)).toFixed(3)));

    const range = Math.min(DATA.config.maxRange, Math.round((def.range + (mods.rangeFlat || 0)) * 1));
    const projectileSpeed = Math.round(def.projectileSpeed * (1 + (mods.projectileSpeedPct || 0)));

    const metalTier = hasElement('metal') ? syn.tiers.metal : 0;
    const woodTier = hasElement('wood') ? syn.tiers.wood : 0;
    const fireTier = hasElement('fire') ? syn.tiers.fire : 0;

    const metalCritBonus = metalTier >= 4 ? DATA.globalSynergies.metal.tiers[4].critBonus : 0;
    const woodTickBonus = woodTier >= 4 ? DATA.globalSynergies.wood.tiers[4].poisonTickBonusPct : 0;
    const fireRadiusBonus = fireTier >= 4
      ? DATA.globalSynergies.fire.tiers[4].splashRadiusBonusPct
      : (fireTier >= 2 ? DATA.globalSynergies.fire.tiers[2].splashRadiusBonusPct : 0);

    const effects = [];
    for (let i = 0; i < def.effects.length; i++) {
      const eff = Object.assign({}, def.effects[i]);
      if (eff.type === 'crit') {
        eff.chance = Math.min(0.85, Number((eff.chance + metalCritBonus).toFixed(3)));
      } else if (eff.type === 'poison') {
        eff.tickDamage = Math.max(1, Math.round(eff.tickDamage * (1 + dmgAddPct + woodTickBonus) * dmgMult));
      } else if (eff.type === 'hazard') {
        eff.tickDamage = Math.max(1, Math.round(eff.tickDamage * (1 + dmgAddPct) * dmgMult));
      } else if (eff.type === 'splash') {
        eff.radius = Math.round(eff.radius * (1 + fireRadiusBonus));
      }
      effects.push(eff);
    }

    return {
      damage: damage,
      attackSpeed: attackSpeed,
      range: range,
      projectileSpeed: projectileSpeed,
      effects: effects
    };
  }

  /* ------------------------------------------------------------------------
   * 8. 재료 흡수 융합 (Tier 1 -> Tier 2 -> Tier 3 신화 4종, 인접 불필요)
   * ------------------------------------------------------------------------ */
  function findIngredientTower(state, excludeTowerId, elementId) {
    const matches = [];
    for (let i = 0; i < state.towers.length; i++) {
      const t = state.towers[i];
      if (t.id !== excludeTowerId && t.typeId === elementId) {
        matches.push(t);
      }
    }
    if (matches.length === 0) return null;
    matches.sort(function (a, b) {
      if (a.investedGold !== b.investedGold) return a.investedGold - b.investedGold;
      return b.id - a.id; // 가장 최근 배치된 Tier 1 우선 흡수
    });
    return matches[0];
  }

  function getFusionOptions(state, towerId) {
    const tower = getTowerById(state, towerId);
    if (!tower) return [];
    const baseDef = DATA.towers[tower.typeId];
    if (!baseDef || baseDef.tier >= 3) return [];

    const options = [];

    if (baseDef.tier === 1) {
      for (let i = 0; i < DATA.towerOrder.length; i++) {
        const needEl = DATA.towerOrder[i];
        if (needEl === baseDef.id) continue;
        const targetId = getCanonicalTowerId([baseDef.id, needEl]);
        const targetDef = DATA.towers[targetId];
        if (!targetDef) continue;
        const ingredient = findIngredientTower(state, tower.id, needEl);
        const fee = targetDef.mergeFee || DATA.config.mergeFeeGenericT2;
        options.push({
          targetId: targetId,
          targetDef: targetDef,
          needElement: needEl,
          ingredientTower: ingredient,
          fee: fee,
          locked: false,
          lockReason: null,
          canAfford: state.gold >= fee,
          ready: Boolean(ingredient) && state.gold >= fee
        });
      }
      options.sort(function (a, b) {
        if (a.ready !== b.ready) return a.ready ? -1 : 1;
        if (Boolean(a.targetDef.isSignature) !== Boolean(b.targetDef.isSignature)) {
          return a.targetDef.isSignature ? -1 : 1;
        }
        return 0;
      });
      return options;
    }

    if (baseDef.tier === 2) {
      const baseEls = baseDef.elements;
      for (let i = 0; i < DATA.mythicIds.length; i++) {
        const mythicId = DATA.mythicIds[i];
        const mythicDef = DATA.towers[mythicId];
        const hasAllBase = baseEls.every(function (el) {
          return mythicDef.elements.indexOf(el) !== -1;
        });
        if (!hasAllBase) continue;

        let needEl = null;
        for (let j = 0; j < mythicDef.elements.length; j++) {
          if (baseEls.indexOf(mythicDef.elements[j]) === -1) {
            needEl = mythicDef.elements[j];
            break;
          }
        }
        if (!needEl) continue;

        const ingredient = findIngredientTower(state, tower.id, needEl);
        const fee = mythicDef.mergeFee || DATA.config.mergeFeeMythicT3;
        let locked = false;
        let lockReason = null;

        if (!state.mythicUnlocked) {
          locked = true;
          lockReason = '4파 중보스 격파 후 해금';
        } else if (DATA.config.uniqueMythicOnBoard && hasMythicOnBoard(state, mythicId)) {
          locked = true;
          lockReason = '전장 고유 1기 (보유 중)';
        }

        options.push({
          targetId: mythicId,
          targetDef: mythicDef,
          needElement: needEl,
          ingredientTower: ingredient,
          fee: fee,
          locked: locked,
          lockReason: lockReason,
          canAfford: state.gold >= fee,
          ready: !locked && Boolean(ingredient) && state.gold >= fee
        });
      }
      options.sort(function (a, b) {
        if (a.ready !== b.ready) return a.ready ? -1 : 1;
        if (a.locked !== b.locked) return a.locked ? 1 : -1;
        return 0;
      });
      return options;
    }

    return options;
  }

  function fuseTower(state, towerId, targetTypeId) {
    if (state.phase !== 'ready' && state.phase !== 'wave') return false;
    const tower = getTowerById(state, towerId);
    if (!tower) return false;

    const options = getFusionOptions(state, towerId);
    let picked = null;
    for (let i = 0; i < options.length; i++) {
      if (options[i].targetId === targetTypeId) {
        picked = options[i];
        break;
      }
    }
    if (!picked) return false;

    // 엔진 본체 직접 가드 (UI 우회 호출 원천 차단)
    if (picked.targetDef.tier === 3) {
      if (!state.mythicUnlocked) {
        showToast(state, '4파 중보스 격파(금단기 돌파) 후 신화 융합이 해금됩니다.');
        return false;
      }
      if (DATA.config.uniqueMythicOnBoard && hasMythicOnBoard(state, picked.targetId)) {
        showToast(state, picked.targetDef.shortName + '는 전장에 최대 1기만 보유할 수 있습니다.');
        return false;
      }
    }
    if (picked.locked) {
      showToast(state, picked.lockReason || '아직 융합할 수 없습니다.');
      return false;
    }

    if (!picked.ingredientTower) {
      showToast(state, '전장에 ' + DATA.towers[picked.needElement].shortName + ' 1속성 진법이 필요합니다.');
      return false;
    }
    if (state.gold < picked.fee) {
      showToast(state, '융합 영석이 부족합니다. (' + picked.fee + ' 영석 필요)');
      return false;
    }

    const consumed = picked.ingredientTower;
    const idx = state.towers.findIndex(function (t) {
      return t.id === consumed.id;
    });
    if (idx === -1 || consumed.id === tower.id) return false;

    state.gold -= picked.fee;
    state.towers.splice(idx, 1);

    tower.typeId = picked.targetId;
    tower.investedGold += consumed.investedGold + picked.fee;
    tower.totalDamage += consumed.totalDamage;
    tower.kills += consumed.kills;
    tower.cooldown = 0;

    state.selectedShopSlot = null;
    state.selectedTowerId = tower.id;

    addBeamVfx(state, consumed.x, consumed.y, tower.x, tower.y, picked.targetDef.color, 4, 0.38);
    addRingVfx(state, tower.x, tower.y, picked.targetDef.tier === 3 ? 64 : 44, picked.targetDef.color, 0.44);
    if (picked.targetDef.tier === 3) {
      addLightningVfx(state, tower.x, tower.y, 70, '#fef08a');
      pushFloatingText(state, tower.x, tower.y - 24, '★ 신화 각성: ' + picked.targetDef.shortName + '!', '#fef08a', 1.25);
    } else {
      pushFloatingText(state, tower.x, tower.y - 18, picked.targetDef.shortName + ' 융합!', picked.targetDef.color, 1.05);
    }
    showToast(state, picked.targetDef.name + ' 융합 완료! (-' + picked.fee + ' 영석)');
    return true;
  }

  /* ------------------------------------------------------------------------
   * 9. 기연 유물 3지선다 모달 & 조합표 모달 상태 제어
   * ------------------------------------------------------------------------ */
  function rollRelicChoices(state, avoidIds) {
    const avoidSet = new Set(avoidIds || []);
    const available = DATA.relics.filter(function (r) {
      return state.relicIds.indexOf(r.id) === -1;
    });

    const preferred = shuffleArray(available.filter(function (r) {
      return !avoidSet.has(r.id);
    }));
    const remainder = shuffleArray(available.filter(function (r) {
      return avoidSet.has(r.id);
    }));

    const picked = [];
    const pushUnique = function (card) {
      if (picked.length >= 3) return;
      for (let i = 0; i < picked.length; i++) {
        if (picked[i].id === card.id) return;
      }
      picked.push(Object.assign({}, card));
    };

    for (let i = 0; i < preferred.length; i++) pushUnique(preferred[i]);
    for (let i = 0; i < remainder.length; i++) pushUnique(remainder[i]);

    if (picked.length < 3) {
      const fbs = shuffleArray(DATA.fallbackRelics);
      for (let i = 0; i < fbs.length; i++) pushUnique(fbs[i]);
    }
    return picked;
  }

  function openRelicModal(state) {
    state.returnPhase = 'ready';
    state.pausedBeforeModal = state.paused;
    state.paused = false;
    state.selectedShopSlot = null;
    state.choiceRerollRemaining = DATA.config.relicFreeRerollsPerModal;
    state.pendingChoices = rollRelicChoices(state, []);
    state.phase = 'choice';
  }

  function rerollRelicChoices(state) {
    if (state.phase !== 'choice') return false;
    if (state.choiceRerollRemaining <= 0) {
      showToast(state, '무료 리롤을 이미 사용했습니다.');
      return false;
    }
    const prevIds = state.pendingChoices.map(function (c) {
      return c.id;
    });
    state.choiceRerollRemaining -= 1;
    state.pendingChoices = rollRelicChoices(state, prevIds);
    showToast(state, '기연 유물 선택지를 다시 뽑았습니다.');
    return true;
  }

  function applyRelicChoice(state, choiceIndex) {
    if (state.phase !== 'choice') return false;
    const card = state.pendingChoices[choiceIndex];
    if (!card) return false;

    const a = card.apply || {};
    const m = state.globalMods;
    if (card.kind === 'relic' && state.relicIds.indexOf(card.id) === -1) {
      state.relicIds.push(card.id);
    }
    if (a.damageAddPct) m.damageAddPct += a.damageAddPct;
    if (a.damageMultFactor) m.damageMultFactor = Number((m.damageMultFactor * a.damageMultFactor).toFixed(4));
    if (a.attackSpeedAddPct) m.attackSpeedAddPct += a.attackSpeedAddPct;
    if (a.rangeFlat) m.rangeFlat += a.rangeFlat;
    if (a.projectileSpeedPct) m.projectileSpeedPct += a.projectileSpeedPct;
    if (a.doubleCastChance) m.doubleCastChance = Math.min(0.6, m.doubleCastChance + a.doubleCastChance);
    if (a.synergyProcDamagePct) m.synergyProcDamagePct += a.synergyProcDamagePct;
    if (a.bossDamagePct) m.bossDamagePct += a.bossDamagePct;
    if (a.shopTier2Bonus) m.shopTier2Bonus += a.shopTier2Bonus;
    if (a.rerollDiscount) m.rerollDiscount += a.rerollDiscount;
    if (a.waveGoldBonus) m.waveGoldBonus += a.waveGoldBonus;
    if (a.sellRefundRatio) m.sellRefundRatio = Math.max(m.sellRefundRatio, a.sellRefundRatio);
    if (a.instantGold) state.gold += a.instantGold;

    state.pendingChoices = [];
    state.choiceRerollRemaining = 0;
    state.justUnlockedMythic = false;
    state.phase = state.returnPhase || 'ready';
    state.paused = state.pausedBeforeModal;
    showToast(state, '기연 획득: ' + card.title);
    return true;
  }

  function openCodex(state) {
    if (state.codexOpen) return false;
    if (state.phase === 'choice' || state.phase === 'victory' || state.phase === 'gameover') return false;
    state.codexOpen = true;
    state.pausedBeforeCodex = state.paused;
    if (state.phase === 'wave') {
      state.paused = true;
    }
    return true;
  }

  function closeCodex(state) {
    if (!state.codexOpen) return false;
    state.codexOpen = false;
    if (state.phase === 'wave') {
      state.paused = state.pausedBeforeCodex;
    }
    return true;
  }

  function enterEndlessMode(state) {
    if (state.phase !== 'victory') return false;
    state.endlessMode = true;
    state.phase = 'ready';
    state.paused = false;
    state.selectedShopSlot = null;
    refreshShop(state, true, true);
    showToast(state, '무한 수련 모드 개방! 11파부터 매 3파마다 강화 보스가 출현합니다.', 4.0);
    return true;
  }

  /* ------------------------------------------------------------------------
   * 10. 보드 조회 / 건설 / 판매 / 타게팅 토글
   * ------------------------------------------------------------------------ */
  function isCellInBounds(col, row) {
    return col >= 0 && col < DATA.map.cols && row >= 0 && row < DATA.map.rows;
  }

  function isPathCell(col, row) {
    return PATH.pathCells.has(col + ',' + row);
  }

  function getTowerAtCell(state, col, row) {
    for (let i = 0; i < state.towers.length; i++) {
      if (state.towers[i].col === col && state.towers[i].row === row) return state.towers[i];
    }
    return null;
  }

  function getTowerById(state, id) {
    for (let i = 0; i < state.towers.length; i++) {
      if (state.towers[i].id === id) return state.towers[i];
    }
    return null;
  }

  function canBuildAt(state, col, row) {
    if (!isCellInBounds(col, row)) return false;
    if (isPathCell(col, row)) return false;
    if (getTowerAtCell(state, col, row)) return false;
    return true;
  }

  function buyAndBuildFromShop(state, slotIndex, col, row) {
    if (state.phase !== 'ready' && state.phase !== 'wave') return false;
    const slot = state.shop.slots[slotIndex];
    if (!slot || slot.sold) return false;

    const def = DATA.towers[slot.towerId];
    if (!def) return false;

    const maxTowers = getMaxTowers();
    if (maxTowers !== null && state.towers.length >= maxTowers) {
      showToast(state, '진법 배치 상한(' + maxTowers + '기)에 도달했습니다.');
      return false;
    }
    if (!canBuildAt(state, col, row)) {
      showToast(state, '길목이나 이미 진법이 있는 칸에는 배치할 수 없습니다.');
      return false;
    }
    if (state.gold < slot.cost) {
      showToast(state, '영석이 부족합니다. (' + slot.cost + ' 영석 필요)');
      return false;
    }

    const pos = cellToCenter(col, row);
    const tower = {
      id: state.nextEntityId++,
      typeId: def.id,
      col: col,
      row: row,
      x: pos.x,
      y: pos.y,
      investedGold: slot.cost,
      targeting: 'first',
      cooldown: 0,
      shotCount: 0,
      totalDamage: 0,
      kills: 0
    };

    state.gold -= slot.cost;
    state.towers.push(tower);
    slot.sold = true;
    slot.locked = false;
    state.selectedShopSlot = null;
    state.selectedTowerId = tower.id;

    addRingVfx(state, pos.x, pos.y, 30, def.color, 0.34);
    showToast(state, def.name + ' 배치 완료 (-' + slot.cost + ' 영석)');
    return true;
  }

  function sellTower(state, towerId) {
    if (state.phase !== 'ready' && state.phase !== 'wave') return false;
    const idx = state.towers.findIndex(function (t) {
      return t.id === towerId;
    });
    if (idx === -1) return false;

    const tower = state.towers[idx];
    const def = DATA.towers[tower.typeId];
    const refund = Math.floor(tower.investedGold * state.globalMods.sellRefundRatio);

    state.towers.splice(idx, 1);
    state.gold += refund;
    if (state.selectedTowerId === towerId) {
      state.selectedTowerId = null;
    }

    pushFloatingText(state, tower.x, tower.y - 10, '+' + refund + ' 영석', '#fef08a');
    showToast(state, def.name + ' 회수 (+' + refund + ' 영석)');
    return true;
  }

  function cycleTowerTargeting(state, towerId) {
    if (state.phase !== 'ready' && state.phase !== 'wave') return false;
    const tower = getTowerById(state, towerId);
    if (!tower) return false;
    const modes = DATA.targetingModes;
    let idx = 0;
    for (let i = 0; i < modes.length; i++) {
      if (modes[i].id === tower.targeting) {
        idx = i;
        break;
      }
    }
    const nextMode = modes[(idx + 1) % modes.length];
    tower.targeting = nextMode.id;
    showToast(state, DATA.towers[tower.typeId].shortName + ' 타게팅: ' + nextMode.label);
    return true;
  }

  /* ------------------------------------------------------------------------
   * 11. 웨이브 스폰 & 적 생성 (10파 + 무한모드 스케일링)
   * ------------------------------------------------------------------------ */
  function startNextWave(state) {
    if (state.phase !== 'ready' || state.codexOpen) return false;

    const nextWaveNum = state.currentWave + 1;
    const waveDef = getWaveDef(nextWaveNum);
    if (!waveDef) return false;

    state.currentWave = nextWaveNum;
    state.activeWaveDef = waveDef;
    state.waveElapsed = 0;
    state.spawnQueue = [];
    state.phase = 'wave';
    state.paused = false;

    let cursor = 0.25;
    for (let g = 0; g < waveDef.groups.length; g++) {
      const grp = waveDef.groups[g];
      if (grp.delayBefore) cursor += grp.delayBefore;
      for (let i = 0; i < grp.count; i++) {
        state.spawnQueue.push({
          time: cursor,
          enemyId: grp.enemyId,
          scale: waveDef.scale || null
        });
        cursor += grp.interval;
      }
    }

    showToast(state, waveDef.title + ' 출현!', 2.6);
    return true;
  }

  function spawnEnemy(state, enemyId, scale) {
    const tpl = DATA.enemies[enemyId];
    if (!tpl) return;
    const startPos = PATH.points[0];
    const eff = getEffectiveEnemyStats(enemyId, scale ? { scale: scale } : state.activeWaveDef, state.difficulty);
    if (!eff) return;

    state.enemies.push({
      id: state.nextEntityId++,
      typeId: tpl.id,
      name: tpl.name,
      hp: eff.maxHp,
      maxHp: eff.maxHp,
      speed: eff.speed,
      armor: eff.armor,
      regenPerSec: eff.regenPerSec,
      slowResist: eff.slowResist,
      reward: eff.reward,
      livesCost: eff.livesCost,
      radius: tpl.radius,
      color: tpl.color,
      stroke: tpl.stroke,
      isBoss: Boolean(tpl.isBoss),
      isMidBoss: Boolean(tpl.isMidBoss),
      isFinalBoss: Boolean(tpl.isFinalBoss),
      instantDefeatOnLeak: Boolean(tpl.instantDefeatOnLeak),
      progress: 0,
      x: startPos.x,
      y: startPos.y,
      dead: false,
      reachedExit: false,
      waterHitCounter: 0,
      ccImmuneTimer: 0,
      statuses: {}
    });
  }

  /* ------------------------------------------------------------------------
   * 12. 상태이상 적용 · 피해 단일 경로 · 6종 전역 시너지 특수 발동
   * ------------------------------------------------------------------------ */
  function applyHardCC(enemy, type, rawDuration) {
    const isBossLike = enemy.isBoss || enemy.isMidBoss;
    if (isBossLike && enemy.ccImmuneTimer > 0) {
      return false;
    }
    const dur = isBossLike ? rawDuration * DATA.config.bossCcDurationScale : rawDuration;
    const existing = enemy.statuses[type];
    if (!existing || dur > existing.remaining) {
      enemy.statuses[type] = { remaining: dur };
    }
    if (isBossLike) {
      enemy.ccImmuneTimer = DATA.config.bossCcImmuneDuration;
    }
    return true;
  }

  function applyStatusEffect(enemy, eff, sourceTowerId) {
    if (enemy.dead) return;
    if (eff.type === 'poison') {
      const existing = enemy.statuses.poison;
      if (!existing) {
        enemy.statuses.poison = {
          tickDamage: eff.tickDamage,
          tickInterval: eff.tickInterval || DATA.config.poisonTickInterval,
          tickTimer: eff.tickInterval || DATA.config.poisonTickInterval,
          remaining: eff.duration,
          ignoreArmor: eff.ignoreArmor !== false,
          deathBonusGold: eff.deathBonusGold || 0,
          bonusVsSlowed: eff.bonusVsSlowed || 0,
          sourceTowerId: sourceTowerId
        };
      } else {
        existing.remaining = Math.max(existing.remaining, eff.duration);
        existing.deathBonusGold = Math.max(existing.deathBonusGold, eff.deathBonusGold || 0);
        existing.bonusVsSlowed = Math.max(existing.bonusVsSlowed || 0, eff.bonusVsSlowed || 0);
        if (eff.tickDamage >= existing.tickDamage) {
          existing.tickDamage = eff.tickDamage;
          existing.sourceTowerId = sourceTowerId;
        }
      }
    } else if (eff.type === 'burn') {
      const existing = enemy.statuses.burn;
      if (!existing) {
        enemy.statuses.burn = {
          tickDamage: eff.tickDamage,
          tickInterval: DATA.config.burnTickInterval,
          tickTimer: DATA.config.burnTickInterval,
          remaining: eff.duration,
          sourceTowerId: sourceTowerId
        };
      } else {
        existing.remaining = Math.max(existing.remaining, eff.duration);
        if (eff.tickDamage >= existing.tickDamage) {
          existing.tickDamage = eff.tickDamage;
          existing.sourceTowerId = sourceTowerId;
        }
      }
    } else if (eff.type === 'slow') {
      const ratio = Math.min(DATA.config.maxSlowRatio, eff.ratio);
      const existing = enemy.statuses.slow;
      if (!existing || ratio > existing.ratio) {
        enemy.statuses.slow = {
          ratio: ratio,
          remaining: existing ? Math.max(existing.remaining, eff.duration) : eff.duration
        };
      } else {
        existing.remaining = Math.max(existing.remaining, eff.duration);
      }
    } else if (eff.type === 'armorShred') {
      const existing = enemy.statuses.armorShred;
      if (!existing || eff.amount > existing.amount) {
        enemy.statuses.armorShred = {
          amount: eff.amount,
          remaining: existing ? Math.max(existing.remaining, eff.duration) : eff.duration
        };
      } else {
        existing.remaining = Math.max(existing.remaining, eff.duration);
      }
    }
  }

  function applyStatusList(enemy, effects, sourceTowerId) {
    for (let i = 0; i < effects.length; i++) {
      const t = effects[i].type;
      if (t === 'poison' || t === 'slow' || t === 'armorShred' || t === 'burn') {
        applyStatusEffect(enemy, effects[i], sourceTowerId);
      }
    }
  }

  function applyDamage(state, enemy, rawAmount, opts) {
    if (!enemy || enemy.dead) return 0;
    const o = opts || {};
    let amount = rawAmount;

    if ((enemy.isBoss || enemy.isMidBoss) && state.globalMods.bossDamagePct > 0) {
      amount *= 1 + state.globalMods.bossDamagePct;
    }

    let finalDmg;
    if (o.ignoreArmor) {
      finalDmg = Math.max(1, Math.round(amount));
    } else {
      const shred = enemy.statuses.armorShred ? enemy.statuses.armorShred.amount : 0;
      const effArmor = Math.max(0, enemy.armor - shred);
      finalDmg = Math.max(1, Math.round(amount - effArmor));
    }

    enemy.hp -= finalDmg;
    if (o.sourceTower) {
      o.sourceTower.totalDamage += finalDmg;
    }

    if (enemy.hp <= 0) {
      onEnemyKilled(state, enemy, o.sourceTower || null, o);
    }
    return finalDmg;
  }

  function onEnemyKilled(state, enemy, sourceTower, opts) {
    if (enemy.dead) return;
    enemy.dead = true;
    state.kills += 1;

    const bonusGold = enemy.statuses.poison ? (enemy.statuses.poison.deathBonusGold || 0) : 0;
    const totalGold = enemy.reward + bonusGold;
    state.gold += totalGold;

    if (sourceTower) {
      sourceTower.kills += 1;
    }

    if (bonusGold > 0) {
      pushFloatingText(state, enemy.x, enemy.y - 14, '+' + totalGold + ' (독+' + bonusGold + ')', '#2dd4bf');
    } else {
      pushFloatingText(state, enemy.x, enemy.y - 10, '+' + totalGold, '#fef08a');
    }

    // 사망 연쇄 시너지 (depth < 1 엄수 — 무한 연쇄 원천 차단)
    const depth = (opts && opts.depth) || 0;
    if (depth >= 1) return;

    const syn = getActiveSynergies(state);
    const procMult = 1 + (state.globalMods.synergyProcDamagePct || 0);

    // 목(2/4) 역병: 독 상태 적 사망 시 독안개 폭발 + 주변 독 전염
    if (enemy.statuses.poison && syn.tiers.wood >= 2) {
      const tierCfg = DATA.globalSynergies.wood.tiers[syn.tiers.wood];
      const baseBurst = getScaledSynergyValue(tierCfg.burstDamage, state.currentWave);
      const burstDmg = Math.round(baseBurst * procMult);
      const srcPoison = enemy.statuses.poison;
      addRingVfx(state, enemy.x, enemy.y, tierCfg.spreadRadius, '#2dd4bf', 0.36);
      pushFloatingText(state, enemy.x, enemy.y - 24, '독폭발!', '#2dd4bf', 0.95);

      for (let i = 0; i < state.enemies.length; i++) {
        const other = state.enemies[i];
        if (other.dead || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.y - enemy.y) <= tierCfg.spreadRadius) {
          applyStatusEffect(other, {
            type: 'poison',
            tickDamage: srcPoison.tickDamage,
            tickInterval: srcPoison.tickInterval,
            duration: 2.6,
            ignoreArmor: true,
            deathBonusGold: srcPoison.deathBonusGold,
            bonusVsSlowed: srcPoison.bonusVsSlowed
          }, srcPoison.sourceTowerId);
          applyDamage(state, other, burstDmg, {
            ignoreArmor: true,
            sourceTower: sourceTower,
            sourceType: 'proc',
            depth: depth + 1
          });
        }
      }
    }

    // 화(4) 작열: 화상 적 사망 시 65px 2차 불꽃 폭발
    if (enemy.statuses.burn && syn.tiers.fire >= 4) {
      const tierCfg = DATA.globalSynergies.fire.tiers[4];
      const baseBlast = getScaledSynergyValue(tierCfg.deathBlastDamage, state.currentWave);
      const blastDmg = Math.round(baseBlast * procMult);
      addRingVfx(state, enemy.x, enemy.y, tierCfg.deathBlastRadius, '#ff5a36', 0.32);

      for (let i = 0; i < state.enemies.length; i++) {
        const other = state.enemies[i];
        if (other.dead || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.y - enemy.y) <= tierCfg.deathBlastRadius) {
          applyDamage(state, other, blastDmg, {
            ignoreArmor: false,
            sourceTower: sourceTower,
            sourceType: 'proc',
            depth: depth + 1
          });
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
   * 13. 타겟 탐색 / 발사 / 투사체 착탄 / 시너지 프로크
   * ------------------------------------------------------------------------ */
  function enemyMissingTowerStatus(enemy, effects) {
    let hasStatusEffect = false;
    for (let i = 0; i < effects.length; i++) {
      const t = effects[i].type;
      if (t === 'poison' || t === 'slow' || t === 'armorShred') {
        hasStatusEffect = true;
        if (!enemy.statuses[t]) return true;
      }
    }
    return hasStatusEffect ? false : false;
  }

  function towerHasStatusEffects(effects) {
    for (let i = 0; i < effects.length; i++) {
      const t = effects[i].type;
      if (t === 'poison' || t === 'slow' || t === 'armorShred') return true;
    }
    return false;
  }

  function findTarget(state, tower, stats) {
    const mode = tower.targeting || 'first';
    const checkUnafflicted = mode === 'unafflicted' && towerHasStatusEffects(stats.effects);

    let best = null;
    let bestScore = -Infinity;
    let bestUnafflicted = null;
    let bestUnafflictedProg = -Infinity;

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;
      if (Math.hypot(e.x - tower.x, e.y - tower.y) > stats.range) continue;

      if (checkUnafflicted && enemyMissingTowerStatus(e, stats.effects)) {
        if (e.progress > bestUnafflictedProg) {
          bestUnafflictedProg = e.progress;
          bestUnafflicted = e;
        }
      }

      const score = mode === 'strong' ? e.hp * 100000 + e.progress : e.progress;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }

    if (checkUnafflicted && bestUnafflicted) return bestUnafflicted;
    return best;
  }

  function spawnProjectile(state, tower, target, stats, offsetBack) {
    const def = DATA.towers[tower.typeId];
    const dx = target.x - tower.x;
    const dy = target.y - tower.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ox = offsetBack ? -(dx / dist) * offsetBack : 0;
    const oy = offsetBack ? -(dy / dist) * offsetBack : 0;

    state.projectiles.push({
      id: state.nextEntityId++,
      towerId: tower.id,
      towerTypeId: tower.typeId,
      elements: def.elements.slice(),
      x: tower.x + ox,
      y: tower.y + oy,
      targetId: target.id,
      lastTargetX: target.x,
      lastTargetY: target.y,
      speed: stats.projectileSpeed,
      damage: stats.damage,
      color: def.color,
      secondaryColor: def.secondaryColor || null,
      tertiaryColor: def.tertiaryColor || null,
      projectileShape: def.projectileShape || 'circle',
      tier: def.tier,
      effects: stats.effects,
      shotIndex: tower.shotCount
    });
  }

  function spawnOrRefreshHazard(state, x, y, hazardEff, towerId) {
    const maxStacks = DATA.config.maxHazardStacks || 3;
    for (let i = 0; i < state.hazards.length; i++) {
      const h = state.hazards[i];
      if (Math.hypot(h.x - x, h.y - y) <= h.radius * 0.72) {
        h.remaining = Math.max(h.remaining, hazardEff.duration);
        h.stacks = Math.min(maxStacks, (h.stacks || 1) + 1);
        h.tickDamage = Math.max(h.tickDamage, hazardEff.tickDamage);
        h.radius = Math.max(h.radius, hazardEff.radius);
        if (hazardEff.slowRatio) {
          h.slowRatio = Math.max(h.slowRatio || 0, hazardEff.slowRatio);
          h.slowDuration = Math.max(h.slowDuration || 0, hazardEff.slowDuration || 1.5);
        }
        return;
      }
    }

    state.hazards.push({
      id: state.nextEntityId++,
      x: x,
      y: y,
      radius: hazardEff.radius,
      tickDamage: hazardEff.tickDamage,
      tickInterval: hazardEff.tickInterval || 0.5,
      tickTimer: 0.12,
      remaining: hazardEff.duration,
      color: hazardEff.color || '#ff5a36',
      armorShredAmount: hazardEff.armorShredAmount || 0,
      armorShredDuration: hazardEff.armorShredDuration || 2.0,
      slowRatio: hazardEff.slowRatio || 0,
      slowDuration: hazardEff.slowDuration || 0,
      stacks: 1,
      sourceTowerId: towerId
    });

    while (state.hazards.length > DATA.config.maxHazards) {
      state.hazards.shift();
    }
  }

  function resolveProjectileImpact(state, proj, primaryTarget) {
    const tower = getTowerById(state, proj.towerId);
    const syn = getActiveSynergies(state);
    const procMult = 1 + (state.globalMods.synergyProcDamagePct || 0);
    const hasEl = function (el) {
      return proj.elements && proj.elements.indexOf(el) !== -1;
    };

    const impactX = primaryTarget && !primaryTarget.dead ? primaryTarget.x : proj.lastTargetX;
    const impactY = primaryTarget && !primaryTarget.dead ? primaryTarget.y : proj.lastTargetY;

    let critEff = null;
    let splashEff = null;
    let hazardEff = null;
    let chainEff = null;
    let executeEff = null;
    for (let i = 0; i < proj.effects.length; i++) {
      const eff = proj.effects[i];
      if (eff.type === 'crit') critEff = eff;
      else if (eff.type === 'splash') splashEff = eff;
      else if (eff.type === 'hazard') hazardEff = eff;
      else if (eff.type === 'chainLightning') chainEff = eff;
      else if (eff.type === 'execute') executeEff = eff;
    }

    let isCrit = false;
    let baseDmg = proj.damage;
    if (critEff && Math.random() < critEff.chance) {
      isCrit = true;
      baseDmg = Math.round(baseDmg * critEff.multiplier);
    }

    // 1) 주 타겟 직타 (또는 폭발)
    if (splashEff) {
      addRingVfx(state, impactX, impactY, splashEff.radius, proj.color, 0.3);
      const fireTier = hasEl('fire') ? syn.tiers.fire : 0;
      const fireCfg = fireTier >= 2 ? DATA.globalSynergies.fire.tiers[fireTier] : null;

      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (e.dead) continue;
        const d = Math.hypot(e.x - impactX, e.y - impactY);
        const isPrimary = primaryTarget && e.id === primaryTarget.id;
        if (!isPrimary && d > splashEff.radius) continue;

        if (isPrimary || splashEff.spreadStatuses !== false) {
          applyStatusList(e, proj.effects, proj.towerId);
        }
        if (fireCfg) {
          const baseBurn = getScaledSynergyValue(fireCfg.burnTickDamage, state.currentWave);
          applyStatusEffect(e, {
            type: 'burn',
            tickDamage: Math.round(baseBurn * procMult),
            duration: fireCfg.burnDuration
          }, proj.towerId);
        }

        const dmg = isPrimary ? baseDmg : Math.round(baseDmg * splashEff.ratio);
        applyDamage(state, e, dmg, {
          ignoreArmor: false,
          sourceTower: tower,
          sourceType: isPrimary ? 'primary' : 'proc',
          depth: 0,
          isCrit: isCrit
        });
      }
      if (isCrit) {
        pushFloatingText(state, impactX, impactY - 18, '치명 폭발!', '#fef08a', 1.0);
      }
    } else if (primaryTarget && !primaryTarget.dead) {
      applyStatusList(primaryTarget, proj.effects, proj.towerId);
      if (hasEl('fire') && syn.tiers.fire >= 2) {
        const fireCfg = DATA.globalSynergies.fire.tiers[syn.tiers.fire];
        const baseBurn = getScaledSynergyValue(fireCfg.burnTickDamage, state.currentWave);
        applyStatusEffect(primaryTarget, {
          type: 'burn',
          tickDamage: Math.round(baseBurn * procMult),
          duration: fireCfg.burnDuration
        }, proj.towerId);
      }
      let singleDmg = baseDmg;
      if (executeEff) {
        const missing = Math.max(0, primaryTarget.maxHp - primaryTarget.hp);
        const bonus = Math.min(executeEff.maxBonus, Math.round(missing * executeEff.missingHpPct));
        singleDmg += bonus;
      }
      applyDamage(state, primaryTarget, singleDmg, {
        ignoreArmor: false,
        sourceTower: tower,
        sourceType: 'primary',
        depth: 0,
        isCrit: isCrit
      });
      if (isCrit) {
        pushFloatingText(state, primaryTarget.x, primaryTarget.y - 18, '치명 ' + singleDmg, '#fef08a', 0.95);
      }
    }

    // 2) 용암 / 혼원지옥 장판 생성
    if (hazardEff) {
      spawnOrRefreshHazard(state, impactX, impactY, hazardEff, proj.towerId);
    }

    // 3) 태극빙뢰 고유 연쇄 빙뢰 (applyStatusList 호출 전 기존 둔화 여부 wasSlowed 먼저 캡처)
    if (chainEff) {
      const targets = [];
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (e.dead || (primaryTarget && e.id === primaryTarget.id)) continue;
        const d = Math.hypot(e.x - impactX, e.y - impactY);
        if (d <= chainEff.radius) targets.push({ enemy: e, dist: d });
      }
      targets.sort(function (a, b) {
        return a.dist - b.dist;
      });
      let prevX = impactX;
      let prevY = impactY;
      const limit = Math.min(chainEff.targets, targets.length);
      for (let i = 0; i < limit; i++) {
        const e = targets[i].enemy;
        const wasSlowed = Boolean(e.statuses.slow);
        applyStatusList(e, proj.effects, proj.towerId);
        let chainDmg = Math.round(baseDmg * chainEff.ratio);
        if (chainEff.bonusVsSlowed && wasSlowed) {
          chainDmg = Math.round(chainDmg * (1 + chainEff.bonusVsSlowed));
        }
        addBeamVfx(state, prevX, prevY, e.x, e.y, '#93c5fd', 3, 0.25);
        applyDamage(state, e, chainDmg, {
          ignoreArmor: false,
          sourceTower: tower,
          sourceType: 'proc',
          depth: 0
        });
        prevX = e.x;
        prevY = e.y;
      }
    }

    // 4) [전역 시너지] 금(2/4) 검기 연쇄 (치명타 시 주변 적 연쇄 참격)
    if (isCrit && hasEl('metal') && syn.tiers.metal >= 2) {
      const cfg = DATA.globalSynergies.metal.tiers[syn.tiers.metal];
      const candidates = [];
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (e.dead || (primaryTarget && e.id === primaryTarget.id)) continue;
        const d = Math.hypot(e.x - impactX, e.y - impactY);
        if (d <= cfg.chainRadius) candidates.push({ enemy: e, dist: d });
      }
      candidates.sort(function (a, b) {
        return a.dist - b.dist;
      });
      const count = Math.min(cfg.chainCount, candidates.length);
      const slashDmg = Math.round(proj.damage * cfg.chainDamageRatio * procMult);
      for (let i = 0; i < count; i++) {
        const e = candidates[i].enemy;
        addBeamVfx(state, impactX, impactY, e.x, e.y, '#fef08a', 3.2, 0.26);
        applyDamage(state, e, slashDmg, {
          ignoreArmor: false,
          sourceTower: tower,
          sourceType: 'proc',
          depth: 0
        });
      }
      if (count > 0) {
        pushFloatingText(state, impactX, impactY - 26, '검기!', '#fef08a', 0.9);
      }
    }

    // 5) [전역 시너지] 수(2/4) 빙결 (둔화된 적에게 4타/3타 누적 시 빙결 + 쇄빙, 보스 면역 중에도 카운터 즉시 리셋)
    if (hasEl('water') && syn.tiers.water >= 2 && primaryTarget && !primaryTarget.dead && primaryTarget.statuses.slow) {
      const cfg = DATA.globalSynergies.water.tiers[syn.tiers.water];
      primaryTarget.waterHitCounter = (primaryTarget.waterHitCounter || 0) + 1;
      if (primaryTarget.waterHitCounter >= cfg.hitsNeeded) {
        primaryTarget.waterHitCounter = 0;
        const frozen = applyHardCC(primaryTarget, 'freeze', cfg.freezeDuration);
        const baseShatter = getScaledSynergyValue(cfg.shatterDamage, state.currentWave);
        const shatterDmg = Math.round(baseShatter * procMult);
        addFreezeVfx(state, primaryTarget.x, primaryTarget.y, primaryTarget.radius + 10);
        pushFloatingText(state, primaryTarget.x, primaryTarget.y - 22, frozen ? '빙결!' : '쇄빙!', '#93c5fd', 0.95);
        applyDamage(state, primaryTarget, shatterDmg, {
          ignoreArmor: true,
          sourceTower: tower,
          sourceType: 'proc',
          depth: 0
        });
      }
    }

    // 6) [전역 시너지] 토(2/4) 지진 충격파 (전용 earthQuakeCounter >= threshold 리셋)
    if (hasEl('earth') && syn.tiers.earth >= 2 && tower) {
      const cfg = DATA.globalSynergies.earth.tiers[syn.tiers.earth];
      tower.earthQuakeCounter = (tower.earthQuakeCounter || 0) + 1;
      if (tower.earthQuakeCounter >= cfg.everyNthShot) {
        tower.earthQuakeCounter = 0;
        addQuakeVfx(state, impactX, impactY, cfg.quakeRadius);
        pushFloatingText(state, impactX, impactY - 24, '지진!', '#d6a46c', 0.95);
        const quakeDmg = cfg.damageRatio > 0 ? Math.round(proj.damage * cfg.damageRatio * procMult) : 0;

        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.dead) continue;
          if (Math.hypot(e.x - impactX, e.y - impactY) > cfg.quakeRadius) continue;
          applyStatusEffect(e, { type: 'armorShred', amount: cfg.shredAmount, duration: cfg.shredDuration }, proj.towerId);
          applyHardCC(e, 'stun', cfg.stunDuration);
          if (quakeDmg > 0) {
            applyDamage(state, e, quakeDmg, {
              ignoreArmor: false,
              sourceTower: tower,
              sourceType: 'proc',
              depth: 0
            });
          }
        }
      }
    }

    // 7) [전역 시너지] 오행조화(5) — 기본 착탄 시 15% 확률 오행 낙뢰 (웨이브 비례)
    if (syn.tiers.harmony >= 5) {
      const cfg = DATA.globalSynergies.harmony.tiers[5];
      if (Math.random() < cfg.procChance) {
        const baseBolt = getScaledSynergyValue(cfg.damage, state.currentWave);
        const boltDmg = Math.round(baseBolt * procMult);
        addLightningVfx(state, impactX, impactY, cfg.radius, '#c084fc');
        pushFloatingText(state, impactX, impactY - 28, '오행 낙뢰!', '#e9d5ff', 1.05);
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.dead) continue;
          if (Math.hypot(e.x - impactX, e.y - impactY) <= cfg.radius) {
            applyDamage(state, e, boltDmg, {
              ignoreArmor: true,
              sourceTower: tower,
              sourceType: 'proc',
              depth: 0
            });
          }
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
   * 14. 프레임 업데이트 루프 (서브스텝 단위 dt)
   * ------------------------------------------------------------------------ */
  function updateSpawnQueue(state, dt) {
    state.waveElapsed += dt;
    while (state.spawnQueue.length > 0 && state.spawnQueue[0].time <= state.waveElapsed) {
      const next = state.spawnQueue.shift();
      spawnEnemy(state, next.enemyId, next.scale);
    }
  }

  function updateTowers(state, dt) {
    for (let i = 0; i < state.towers.length; i++) {
      const tower = state.towers[i];
      tower.cooldown -= dt;
      if (tower.cooldown > 0) continue;

      const stats = getTowerStats(tower, state);
      const target = findTarget(state, tower, stats);
      if (!target) {
        if (tower.cooldown < 0) tower.cooldown = 0;
        continue;
      }

      tower.shotCount = (tower.shotCount || 0) + 1;
      spawnProjectile(state, tower, target, stats, 0);

      // 기연 유물: 이중 시전
      if (state.globalMods.doubleCastChance > 0 && Math.random() < state.globalMods.doubleCastChance) {
        spawnProjectile(state, tower, target, stats, 12);
      }

      const interval = 1 / stats.attackSpeed;
      tower.cooldown = Math.max(-interval * 0.5, tower.cooldown) + interval;
    }
  }

  function updateProjectiles(state, dt) {
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      let target = null;
      for (let j = 0; j < state.enemies.length; j++) {
        if (state.enemies[j].id === p.targetId && !state.enemies[j].dead) {
          target = state.enemies[j];
          break;
        }
      }

      if (target) {
        p.lastTargetX = target.x;
        p.lastTargetY = target.y;
      } else {
        let explodeOnLastPos = false;
        for (let k = 0; k < p.effects.length; k++) {
          if (p.effects[k].type === 'splash' && p.effects[k].explodeOnLastPos) {
            explodeOnLastPos = true;
            break;
          }
        }
        if (!explodeOnLastPos) {
          state.projectiles.splice(i, 1);
          continue;
        }
      }

      const dx = p.lastTargetX - p.x;
      const dy = p.lastTargetY - p.y;
      const dist = Math.hypot(dx, dy);
      const step = p.speed * dt;

      if (dist <= step + 8) {
        resolveProjectileImpact(state, p, target);
        state.projectiles.splice(i, 1);
      } else {
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
      }
    }
  }

  function updateHazards(state, dt) {
    const stackStep = DATA.config.hazardStackStepPct || 0.35;
    for (let i = state.hazards.length - 1; i >= 0; i--) {
      const h = state.hazards[i];
      h.remaining -= dt;
      h.tickTimer -= dt;

      if (h.tickTimer <= 0) {
        h.tickTimer += h.tickInterval;
        const srcTower = getTowerById(state, h.sourceTowerId);
        const stackMult = 1 + ((h.stacks || 1) - 1) * stackStep;
        const tickDmg = Math.max(1, Math.round(h.tickDamage * stackMult));

        for (let j = 0; j < state.enemies.length; j++) {
          const e = state.enemies[j];
          if (e.dead) continue;
          if (Math.hypot(e.x - h.x, e.y - h.y) <= h.radius + e.radius * 0.4) {
            if (h.armorShredAmount > 0) {
              applyStatusEffect(e, { type: 'armorShred', amount: h.armorShredAmount, duration: h.armorShredDuration }, h.sourceTowerId);
            }
            if (h.slowRatio > 0) {
              applyStatusEffect(e, { type: 'slow', ratio: h.slowRatio, duration: h.slowDuration }, h.sourceTowerId);
            }
            applyDamage(state, e, tickDmg, {
              ignoreArmor: false,
              sourceTower: srcTower,
              sourceType: 'hazard',
              depth: 0
            });
          }
        }
      }

      if (h.remaining <= 0) {
        state.hazards.splice(i, 1);
      }
    }
  }

  function updateEnemyStatusesAndMovement(state, dt) {
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;

      if (e.ccImmuneTimer > 0) {
        e.ccImmuneTimer = Math.max(0, e.ccImmuneTimer - dt);
      }

      // 1) 독 틱
      if (e.statuses.poison) {
        const ps = e.statuses.poison;
        ps.remaining -= dt;
        ps.tickTimer -= dt;
        while (ps.tickTimer <= 0 && !e.dead) {
          ps.tickTimer += ps.tickInterval;
          let tickDmg = ps.tickDamage;
          if (ps.bonusVsSlowed && e.statuses.slow) {
            tickDmg = Math.round(tickDmg * (1 + ps.bonusVsSlowed));
          }
          const srcTower = getTowerById(state, ps.sourceTowerId);
          applyDamage(state, e, tickDmg, {
            ignoreArmor: ps.ignoreArmor,
            sourceTower: srcTower,
            sourceType: 'dot',
            depth: 0
          });
        }
        if (ps.remaining <= 0 && !e.dead) {
          delete e.statuses.poison;
        }
      }
      if (e.dead) continue;

      // 2) 화상 틱
      if (e.statuses.burn) {
        const bs = e.statuses.burn;
        bs.remaining -= dt;
        bs.tickTimer -= dt;
        while (bs.tickTimer <= 0 && !e.dead) {
          bs.tickTimer += bs.tickInterval;
          const srcTower = getTowerById(state, bs.sourceTowerId);
          applyDamage(state, e, bs.tickDamage, {
            ignoreArmor: true,
            sourceTower: srcTower,
            sourceType: 'dot',
            depth: 0
          });
        }
        if (bs.remaining <= 0 && !e.dead) {
          delete e.statuses.burn;
        }
      }
      if (e.dead) continue;

      // 3) 둔화 / 방깎 / 빙결 / 경직 만료
      if (e.statuses.slow) {
        e.statuses.slow.remaining -= dt;
        if (e.statuses.slow.remaining <= 0) delete e.statuses.slow;
      }
      if (e.statuses.armorShred) {
        e.statuses.armorShred.remaining -= dt;
        if (e.statuses.armorShred.remaining <= 0) delete e.statuses.armorShred;
      }
      if (e.statuses.freeze) {
        e.statuses.freeze.remaining -= dt;
        if (e.statuses.freeze.remaining <= 0) delete e.statuses.freeze;
      }
      if (e.statuses.stun) {
        e.statuses.stun.remaining -= dt;
        if (e.statuses.stun.remaining <= 0) delete e.statuses.stun;
      }

      // 4) 초당 재생 (float 누적, 독 적용 시 60% 억제)
      if (e.regenPerSec > 0 && e.hp < e.maxHp) {
        const regenFactor = e.statuses.poison ? (1 - DATA.config.poisonRegenReduction) : 1;
        e.hp = Math.min(e.maxHp, e.hp + e.regenPerSec * regenFactor * dt);
      }

      // 5) 이동 (빙결·경직 중 정지, 둔화는 slowResist 반영)
      const immobilized = Boolean(e.statuses.freeze || e.statuses.stun);
      if (!immobilized) {
        const rawSlow = e.statuses.slow ? e.statuses.slow.ratio : 0;
        const effectiveSlow = rawSlow * (1 - (e.slowResist || 0));
        const speed = e.speed * (1 - effectiveSlow);
        e.progress += speed * dt;
        const pos = positionAtDistance(e.progress);
        e.x = pos.x;
        e.y = pos.y;
      }

      // 6) 출구 도달 (최종보스/무한보스 유출 시 남은 생명과 무관하게 즉시 패배!)
      if (e.progress >= PATH.totalLength) {
        e.dead = true;
        e.reachedExit = true;
        if (e.instantDefeatOnLeak) {
          state.lives = 0;
          state.defeatReason = 'boss_leaked';
          state.phase = 'gameover';
          state.selectedShopSlot = null;
          showToast(state, e.name + ' 돌파! 수련처가 함락되었습니다.', 5.0);
          return;
        }
        state.lives = Math.max(0, state.lives - e.livesCost);
        pushFloatingText(state, e.x - 16, e.y - 12, '-' + e.livesCost + ' 생명', '#f43f5e', 1.05);
        if (state.lives <= 0) {
          state.defeatReason = 'lives_zero';
          state.phase = 'gameover';
          state.selectedShopSlot = null;
          return;
        }
      }
    }
  }

  function cleanupEnemies(state) {
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      if (state.enemies[i].dead) {
        state.enemies.splice(i, 1);
      }
    }
  }

  function updateVisuals(state, dt) {
    for (let i = state.vfx.length - 1; i >= 0; i--) {
      state.vfx[i].age += dt;
      if (state.vfx[i].age >= state.vfx[i].duration) {
        state.vfx.splice(i, 1);
      }
    }
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      state.floatingTexts[i].age += dt;
      state.floatingTexts[i].y -= 24 * dt;
      if (state.floatingTexts[i].age >= state.floatingTexts[i].duration) {
        state.floatingTexts.splice(i, 1);
      }
    }
    if (state.toastTimer > 0) {
      state.toastTimer = Math.max(0, state.toastTimer - dt);
      if (state.toastTimer === 0) state.toastMessage = '';
    }
  }

  function checkWaveComplete(state) {
    if (state.phase !== 'wave') return;
    if (state.spawnQueue.length > 0 || state.enemies.length > 0) return;

    if (state.lives <= 0) {
      state.phase = 'gameover';
      return;
    }

    const waveDef = state.activeWaveDef || getWaveDef(state.currentWave);
    const baseClearBonus = getWaveClearBonus(waveDef, state.difficulty);
    const bonus = baseClearBonus + (state.globalMods.waveGoldBonus || 0);
    state.gold += bonus;
    state.projectiles = [];
    state.hazards = [];

    // 4파 중보스 완전 격파 시 금단기 돌파 -> Tier 3 신화 융합 해금
    let unlockedNow = false;
    if (!state.mythicUnlocked && state.currentWave >= DATA.config.mythicUnlockWave) {
      state.mythicUnlocked = true;
      state.justUnlockedMythic = true;
      unlockedNow = true;
    }

    // 매 웨이브 종료 시 잠금 슬롯 유지 + 상점 자동 갱신
    refreshShop(state, true, true);

    if (!state.endlessMode && state.currentWave === DATA.config.storyWaves) {
      state.phase = 'victory';
      state.selectedShopSlot = null;
      showToast(state, '천년 요수왕 격파! 무한 수련 모드가 해금되었습니다.', 5.0);
      return;
    }

    const isRelicWave = !state.endlessMode
      ? DATA.config.relicWaveNumbers.indexOf(state.currentWave) !== -1
      : ((state.currentWave - DATA.config.storyWaves) % DATA.config.endlessBossInterval === 0);

    if (isRelicWave) {
      showToast(
        state,
        unlockedNow
          ? '★ 금단기 돌파! 신화 융합 해금 (+' + bonus + ' 영석)'
          : state.currentWave + '파 돌파! (+' + bonus + ' 영석 · 기연 유물 선택)',
        3.6
      );
      openRelicModal(state);
    } else {
      state.phase = 'ready';
      showToast(state, state.currentWave + '파 돌파! (+' + bonus + ' 영석 · 상점 갱신)', 2.8);
    }
  }

  function stepSimulation(state, dt) {
    updateVisuals(state, dt);
    if (state.phase !== 'wave' || state.paused || state.codexOpen) return;

    updateSpawnQueue(state, dt);
    updateTowers(state, dt);
    updateProjectiles(state, dt);
    updateHazards(state, dt);
    updateEnemyStatusesAndMovement(state, dt);
    cleanupEnemies(state);

    if (state.phase === 'wave') {
      checkWaveComplete(state);
    }
  }

  window.GameEngine = {
    PATH: PATH,
    cellToCenter: cellToCenter,
    getCanonicalTowerId: getCanonicalTowerId,
    getMaxTowers: getMaxTowers,
    getDifficultyPreset: getDifficultyPreset,
    setDifficulty: setDifficulty,
    getEffectiveEnemyStats: getEffectiveEnemyStats,
    getWaveClearBonus: getWaveClearBonus,
    getScaledSynergyValue: getScaledSynergyValue,
    hasMythicOnBoard: hasMythicOnBoard,
    getActiveSynergies: getActiveSynergies,
    getWaveDef: getWaveDef,
    generateEndlessWave: generateEndlessWave,
    getShopTier2Chance: getShopTier2Chance,
    getShopRerollCost: getShopRerollCost,
    areAllShopSlotsLocked: areAllShopSlotsLocked,
    toggleShopLock: toggleShopLock,
    rerollShop: rerollShop,
    selectShopSlot: selectShopSlot,
    buyAndBuildFromShop: buyAndBuildFromShop,
    createInitialState: createInitialState,
    getTowerStats: getTowerStats,
    getFusionOptions: getFusionOptions,
    fuseTower: fuseTower,
    rerollRelicChoices: rerollRelicChoices,
    applyRelicChoice: applyRelicChoice,
    openCodex: openCodex,
    closeCodex: closeCodex,
    enterEndlessMode: enterEndlessMode,
    isCellInBounds: isCellInBounds,
    isPathCell: isPathCell,
    getTowerAtCell: getTowerAtCell,
    getTowerById: getTowerById,
    canBuildAt: canBuildAt,
    showToast: showToast,
    startNextWave: startNextWave,
    stepSimulation: stepSimulation,
    sellTower: sellTower,
    cycleTowerTargeting: cycleTowerTargeting,
    pushVfx: pushVfx,
    pushFloatingText: pushFloatingText
  };
})();
