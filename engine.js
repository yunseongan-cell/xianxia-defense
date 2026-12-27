/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.6.0 — 순수 시뮬레이션 엔진 (window.GameEngine)
 * --------------------------------------------------------------------------
 * - DOM / Canvas 완전 무의존 (Node.js 헤드리스 테스트 가능, schemaVersion: 3)
 * - 오행 5신화 완전 대칭(목 주속성 만독청림 신설) · 2택1 분기 각성 10종
 * - 전역 시너지 6단계 극의 · 주속성 5종 오행조화 · 천겁 이속 상한(일반108/보스85)
 * - 기연 유물 14종(판당 무료 1회 + 40g) · 준비 단계 진법 이전 · 무한 신화 제련(★1~★5)
 * - 2종 맵(구곡 계곡 / 태극 회오리 +7% 이속) + 외곽 오행 영맥 주속성 공명
 * - 15파 3막 + 무한모드(16파~), 예고 보스 칭호 5종, 돌발 이벤트 9종, 천겁 재앙 4종
 * - 전투 결산(combatStats: 상호 배타 피해 집계 + lastLeak) · fxEvents(FIFO 32) 큐
 * ========================================================================== */

(function () {
  'use strict';

  const DATA = window.GAME_DATA;

  // stepSimulation 중 applyDamage O(1) 조회용 시너지 캐시 (state 비오염)
  let simSynergyCache = null;
  let simSynergyCacheState = null;

  function invalidateSimSynergyCache() {
    simSynergyCache = null;
    simSynergyCacheState = null;
  }

  function getCachedSynergies(state) {
    if (simSynergyCacheState === state && simSynergyCache) {
      return simSynergyCache;
    }
    return getActiveSynergies(state);
  }

  /* ------------------------------------------------------------------------
   * 1. 동적 맵 / 경로 / 좌표 순수 유틸 (구형 render.js 호환 포함)
   * ------------------------------------------------------------------------ */
  function cellToCenter(col, row) {
    const cs = DATA.map.cellSize;
    return { x: col * cs + cs * 0.5, y: row * cs + cs * 0.5 };
  }

  function buildPathDataForMap(mapDef) {
    const wps = mapDef.waypoints;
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

    return {
      mapId: mapDef.id,
      cols: mapDef.cols,
      rows: mapDef.rows,
      cellSize: mapDef.cellSize,
      width: mapDef.width,
      height: mapDef.height,
      points: points,
      segments: segments,
      totalLength: totalLength,
      pathCells: pathCells
    };
  }

  const PATH_CACHE = {};
  (function initPathCache() {
    const ids = Object.keys(DATA.maps);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      PATH_CACHE[id] = buildPathDataForMap(DATA.maps[id]);
    }
  })();

  let activeMapId = DATA.config.defaultMapId || 'windingValley';

  function getPathData(mapId) {
    const id = mapId && PATH_CACHE[mapId] ? mapId : activeMapId;
    return PATH_CACHE[id] || PATH_CACHE[DATA.config.defaultMapId];
  }

  function positionAtDistance(dist, mapId) {
    const pd = getPathData(mapId);
    if (dist <= 0) return { x: pd.points[0].x, y: pd.points[0].y };
    if (dist >= pd.totalLength) {
      const last = pd.points[pd.points.length - 1];
      return { x: last.x, y: last.y };
    }
    for (let i = 0; i < pd.segments.length; i++) {
      const seg = pd.segments[i];
      if (dist <= seg.startDist + seg.len) {
        const t = seg.len > 0 ? (dist - seg.startDist) / seg.len : 0;
        return { x: seg.ax + seg.dx * t, y: seg.ay + seg.dy * t };
      }
    }
    const last = pd.points[pd.points.length - 1];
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

  /* ------------------------------------------------------------------------
   * 2. 롤체식 [영석 경지 돌파] SSOT (Lv.1 연기 ~ Lv.6+ 대승 무한)
   * ------------------------------------------------------------------------ */
  function getRealmInfo(realmLevel, difficulty) {
    const lv = Math.max(1, Math.floor(realmLevel || 1));
    const diff = difficulty === 'hard' ? 'hard' : 'normal';

    if (lv <= DATA.realms.length) {
      const r = DATA.realms[lv - 1];
      return {
        level: lv,
        name: r.name,
        stack: 0,
        maxTowers: r.maxTowers,
        maxMythics: r.maxMythics[diff],
        tier2Chance: r.tier2Chance,
        dmgAddPct: r.dmgAddPct,
        dmgMult: r.dmgMult[diff],
        synergyBonus: r.synergyBonus,
        desc: r.desc
      };
    }

    const k = lv - DATA.realms.length; // lv 6 -> k=1
    const ds = DATA.daeseungConfig;
    const dmgMult = Number((ds.baseDmgMult[diff] * Math.pow(ds.dmgMultPerStack, k)).toFixed(4));
    const synergyBonus = Number((ds.baseSynergyBonus + ds.synergyBonusPerStack * k).toFixed(4));
    return {
      level: lv,
      name: '대승 ' + k + '중',
      stack: k,
      maxTowers: ds.maxTowers,
      maxMythics: ds.maxMythics[diff],
      tier2Chance: ds.tier2Chance,
      dmgAddPct: ds.dmgAddPct,
      dmgMult: dmgMult,
      synergyBonus: synergyBonus,
      desc: '최종딜 ×' + dmgMult.toFixed(2) + ' · 시너지·처형 상한 +' + Math.round(synergyBonus * 100) + '%'
    };
  }

  function getCurrentRealm(state) {
    if (!state) return getRealmInfo(1, 'normal');
    return getRealmInfo(state.realmLevel, state.difficulty);
  }

  function getNextRealmInfo(state) {
    if (!state) return getRealmInfo(2, 'normal');
    return getRealmInfo((state.realmLevel || 1) + 1, state.difficulty);
  }

  function getNextRealmCost(state) {
    const nextLv = (state ? (state.realmLevel || 1) : 1) + 1;
    let cost;
    if (nextLv <= DATA.realms.length) {
      cost = DATA.realms[nextLv - 1].cost;
    } else {
      const k = nextLv - DATA.realms.length; // Lv.6 -> k=1 -> 380
      cost = DATA.daeseungConfig.baseCost + (k - 1) * DATA.daeseungConfig.costStep;
    }
    if (state && state.difficulty === 'hard' && state.activeCurse === 'austerity') {
      cost = Math.round(cost * DATA.tribulationCurses.austerity.realmCostMult);
    }
    return cost;
  }

  function getMaxTowers(state) {
    if (!state) return DATA.config.maxTowers;
    return getCurrentRealm(state).maxTowers + (state.endlessMaxTowersBonus || 0);
  }

  function getMaxMythics(state) {
    if (!state) return 3;
    if ((state.realmLevel || 1) < (DATA.config.mythicUnlockRealm || 3)) return 0;
    return Math.min(4, getCurrentRealm(state).maxMythics + (state.endlessMythicBonus || 0));
  }

  function countMythicsOnBoard(state) {
    let count = 0;
    for (let i = 0; i < state.towers.length; i++) {
      const def = DATA.towers[state.towers[i].typeId];
      if (def && def.tier === 3) count += 1;
    }
    return count;
  }

  function canBreakthroughRealm(state) {
    if (!state) {
      return { allowed: false, locked: true, canAfford: false, cost: 0, reason: '상태 없음' };
    }
    const cost = getNextRealmCost(state);
    if ((state.realmLevel || 1) >= DATA.realms.length && !state.endlessUnlocked) {
      return {
        allowed: false,
        locked: true,
        canAfford: state.gold >= cost,
        cost: cost,
        reason: '15파 격파(무한모드) 후 대승 해금'
      };
    }
    if ((state.phase !== 'ready' && state.phase !== 'wave') || state.codexOpen) {
      return {
        allowed: false,
        locked: false,
        canAfford: state.gold >= cost,
        cost: cost,
        reason: '현재 단계에서는 경지 돌파를 진행할 수 없습니다.'
      };
    }
    if (state.gold < cost) {
      return {
        allowed: false,
        locked: false,
        canAfford: false,
        cost: cost,
        reason: '경지 돌파 영석이 부족합니다. (' + cost + ' 영석 필요)'
      };
    }
    return {
      allowed: true,
      locked: false,
      canAfford: true,
      cost: cost,
      reason: ''
    };
  }

  function breakthroughRealm(state) {
    const check = canBreakthroughRealm(state);
    if (!check.allowed) {
      if ((state.phase === 'ready' || state.phase === 'wave') && !state.codexOpen && check.reason) {
        showToast(state, check.reason);
      }
      return false;
    }

    const cost = check.cost;
    state.gold -= cost;
    state.realmLevel = (state.realmLevel || 1) + 1;
    if (state.realmLevel >= (DATA.config.mythicUnlockRealm || 3)) {
      state.mythicUnlocked = true;
    }

    const realm = getCurrentRealm(state);
    const maxMythics = getMaxMythics(state);
    if (state.realmLevel === (DATA.config.mythicUnlockRealm || 3)) {
      showToast(state, '★ 금단(Lv.3) 경지 돌파! Tier 3 신화 융합 해금 (최대 ' + maxMythics + '기)', 3.6);
    } else {
      showToast(state, '★ ' + realm.name + '(Lv.' + realm.level + ') 경지 돌파! (-' + cost + ' 영석 · ' + realm.desc + ')', 3.4);
    }
    const pd = getPathData(state.mapId);
    emitFxEvent(state, 'breakthrough', {
      x: pd ? pd.width * 0.5 : 480,
      y: pd ? pd.height * 0.5 : 270,
      intensity: state.realmLevel >= 6 ? 1.35 : (state.realmLevel === 3 ? 1.25 : 1.05),
      color: '#34d399',
      element: null
    });
    return true;
  }

  /* ------------------------------------------------------------------------
   * 3. 오행 영맥(명당) 3칸 & 천겁 재앙 & 보스 칭호 스케줄
   * ------------------------------------------------------------------------ */
  function rollSpiritVeins(mapId) {
    const mapDef = DATA.maps[mapId] || DATA.maps[DATA.config.defaultMapId];
    const count = DATA.config.spiritVeinCount || 3;
    const cells = shuffleArray(mapDef.veinCandidates).slice(0, count);
    const elements = shuffleArray(DATA.towerOrder).slice(0, count);
    const veins = [];
    for (let i = 0; i < cells.length; i++) {
      const pos = cellToCenter(cells[i].col, cells[i].row);
      veins.push({
        col: cells[i].col,
        row: cells[i].row,
        x: pos.x,
        y: pos.y,
        element: elements[i]
      });
    }
    return veins;
  }

  function getSpiritVeinAt(state, col, row) {
    if (!state || !state.spiritVeins) return null;
    for (let i = 0; i < state.spiritVeins.length; i++) {
      const v = state.spiritVeins[i];
      if (v.col === col && v.row === row) return v;
    }
    return null;
  }

  function isTowerResonantWithVein(towerDef, vein) {
    return Boolean(towerDef && vein && towerDef.primaryElement === vein.element);
  }

  function getTowerVeinBonus(tower, state) {
    const vein = getSpiritVeinAt(state, tower.col, tower.row);
    if (!vein) return null;
    const def = DATA.towers[tower.typeId];
    const resonant = isTowerResonantWithVein(def, vein);
    const veinDef = DATA.spiritVeins[vein.element];
    return {
      vein: vein,
      veinDef: veinDef,
      element: vein.element,
      resonant: resonant,
      mult: resonant ? 1 : 0
    };
  }

  function rollTribulationCurse() {
    const list = DATA.curseOrder;
    return list[Math.floor(Math.random() * list.length)];
  }

  function rollBossAffixes(count) {
    return shuffleArray(DATA.bossAffixOrder).slice(0, count);
  }

  function initBossAffixSchedule(difficulty) {
    return {
      5: rollBossAffixes(1),
      10: rollBossAffixes(difficulty === 'hard' ? 2 : 1),
      15: rollBossAffixes(2)
    };
  }

  function ensureEndlessBossSchedule(state, waveNumber) {
    if (!state.bossAffixSchedule) state.bossAffixSchedule = {};
    if (!state.bossAffixSchedule[waveNumber]) {
      state.bossAffixSchedule[waveNumber] = rollBossAffixes(2);
    }
    return state.bossAffixSchedule[waveNumber];
  }

  function getUpcomingBossPreview(state) {
    const refWave = state.phase === 'wave' ? state.currentWave : state.currentWave + 1;
    let targetWave;
    let bossName;

    if (refWave <= DATA.config.storyWaves) {
      if (refWave <= 5) {
        targetWave = 5;
        bossName = DATA.enemies.midboss1.name;
      } else if (refWave <= 10) {
        targetWave = 10;
        bossName = DATA.enemies.midboss2.name;
      } else {
        targetWave = 15;
        bossName = DATA.enemies.boss.name;
      }
    } else {
      const k = refWave - DATA.config.storyWaves;
      const interval = DATA.config.endlessBossInterval || 3;
      const nextSlot = Math.ceil(k / interval) * interval;
      targetWave = DATA.config.storyWaves + nextSlot;
      bossName = '혼원 마존 ' + Math.floor(nextSlot / interval) + '계';
      ensureEndlessBossSchedule(state, targetWave);
    }

    const affixes = (state.bossAffixSchedule && state.bossAffixSchedule[targetWave])
      ? state.bossAffixSchedule[targetWave].slice()
      : [];

    return {
      waveNumber: targetWave,
      bossName: bossName,
      affixes: affixes
    };
  }

  /* ------------------------------------------------------------------------
   * 4. VFX / FloatingText FIFO 상한 헬퍼 (engine.js 소유 — render.js 읽기전용 유지)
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

  const MAX_FX_EVENTS = 32;

  function emitFxEvent(state, type, payload) {
    if (!state || !Array.isArray(state.fxEvents)) return;
    const p = payload || {};
    while (state.fxEvents.length >= MAX_FX_EVENTS) {
      let dropIdx = -1;
      for (let i = 0; i < state.fxEvents.length; i++) {
        const t = state.fxEvents[i].type;
        if (t === 'hit' || t === 'kill') {
          dropIdx = i;
          break;
        }
      }
      if (dropIdx !== -1) {
        state.fxEvents.splice(dropIdx, 1);
      } else {
        state.fxEvents.shift();
      }
    }
    state.fxEvents.push({
      id: state.nextFxEventId++,
      type: type,
      x: typeof p.x === 'number' ? p.x : 0,
      y: typeof p.y === 'number' ? p.y : 0,
      intensity: typeof p.intensity === 'number' ? p.intensity : 1,
      color: p.color || null,
      element: p.element || null
    });
  }

  function drainFxEvents(state) {
    if (!state || !Array.isArray(state.fxEvents) || state.fxEvents.length === 0) {
      return [];
    }
    const copy = state.fxEvents.slice();
    state.fxEvents.length = 0;
    return copy;
  }

  function showToast(state, msg, duration) {
    state.toastMessage = msg;
    state.toastTimer = duration || 2.8;
  }

  /* ------------------------------------------------------------------------
   * 5. 전역 시너지 계산 (3단계 2/4/6 극의 · 주속성 5종 오행조화 · 융합 손실 0)
   * ------------------------------------------------------------------------ */
  function getActiveSynergies(state, extraTowerTypeId) {
    const counts = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };
    const primaryPresent = { metal: false, wood: false, water: false, fire: false, earth: false };

    for (let i = 0; i < state.towers.length; i++) {
      const def = DATA.towers[state.towers[i].typeId];
      if (!def) continue;
      if (def.primaryElement && primaryPresent[def.primaryElement] !== undefined) {
        primaryPresent[def.primaryElement] = true;
      }
      if (def.elements) {
        for (let e = 0; e < def.elements.length; e++) {
          const el = def.elements[e];
          if (counts[el] !== undefined) counts[el] += 1;
        }
      }
    }

    if (extraTowerTypeId && DATA.towers[extraTowerTypeId]) {
      const extraDef = DATA.towers[extraTowerTypeId];
      if (extraDef.primaryElement && primaryPresent[extraDef.primaryElement] !== undefined) {
        primaryPresent[extraDef.primaryElement] = true;
      }
      const extraEls = extraDef.elements || [];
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
      if (primaryPresent[el]) harmonyCount += 1;
      if (c >= 6) tiers[el] = 6;
      else if (c >= 4) tiers[el] = 4;
      else if (c >= 2) tiers[el] = 2;
      else tiers[el] = 0;
    }
    tiers.harmony = harmonyCount >= 5 ? 5 : 0;

    return {
      counts: counts,
      primaryPresent: primaryPresent,
      harmonyCount: harmonyCount,
      tiers: tiers
    };
  }

  /* ------------------------------------------------------------------------
   * 6. 웨이브 조회 및 무한모드(16파~) 동적 생성기 (P1 #1 연속 스케일링)
   * ------------------------------------------------------------------------ */
  function generateEndlessWave(waveNumber) {
    const k = Math.max(1, waveNumber - DATA.config.storyWaves);
    const normalHpMult = 2.3 * Math.pow(1.18, k);
    const normalSpdMult = Math.min(1.42, 1.12 + k * 0.022);
    const normalArmorAdd = 4 + Math.floor(k / 2);

    const bossHpMult = Math.pow(1.16, k);
    const bossSpdMult = Math.min(1.42, 1.0 + k * 0.022);
    const bossArmorAdd = Math.floor(k / 2);

    const isBossWave = k % DATA.config.endlessBossInterval === 0;
    const clearBonus = Math.round(130 + k * 24);

    if (isBossWave) {
      return {
        number: waveNumber,
        isEndless: true,
        isBossWave: true,
        title: waveNumber + '파 · [무한 보스] 혼원 마존 ' + Math.floor(k / DATA.config.endlessBossInterval) + '계',
        hint: '칭호 2개 보유 · 유출 시 즉시 패배! 격파 시 기연 유물(또는 무한 강화) 획득',
        clearBonus: clearBonus + 50,
        scale: { hpMult: normalHpMult, spdMult: normalSpdMult, armorAdd: normalArmorAdd },
        bossScale: { hpMult: bossHpMult, spdMult: bossSpdMult, armorAdd: bossArmorAdd },
        groups: [
          { enemyId: 'general', count: 6 + Math.min(6, k), interval: 0.7 },
          { enemyId: 'boss', count: 1, interval: 1.5, delayBefore: 0.9 },
          { enemyId: 'fox', count: 8 + Math.min(8, k), interval: 0.46, delayBefore: 0.8 }
        ]
      };
    }

    const pattern = k % 3;
    let groups;
    let subTitle;
    if (pattern === 1) {
      subTitle = '광폭 요장 군단';
      groups = [
        { enemyId: 'general', count: 12 + Math.min(10, k), interval: 0.64 },
        { enemyId: 'golem', count: 6 + Math.min(6, k), interval: 0.76, delayBefore: 0.6 }
      ];
    } else if (pattern === 2) {
      subTitle = '질풍 혈염 쇄도';
      groups = [
        { enemyId: 'swarm', count: 28 + Math.min(14, k * 2), interval: 0.33 },
        { enemyId: 'fox', count: 14 + Math.min(8, k), interval: 0.44, delayBefore: 0.5 }
      ];
    } else {
      subTitle = '혼합 정예 행군';
      groups = [
        { enemyId: 'armored', count: 14 + Math.min(8, k), interval: 0.6 },
        { enemyId: 'general', count: 10 + Math.min(8, k), interval: 0.66, delayBefore: 0.6 }
      ];
    }

    return {
      number: waveNumber,
      isEndless: true,
      isBossWave: false,
      title: waveNumber + '파 · [무한] ' + subTitle,
      hint: '체력 ×' + normalHpMult.toFixed(2) + ' · 속도 ×' + normalSpdMult.toFixed(2) + ' · 방어 +' + normalArmorAdd,
      clearBonus: clearBonus,
      scale: { hpMult: normalHpMult, spdMult: normalSpdMult, armorAdd: normalArmorAdd },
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

  function getEffectiveEnemyStats(enemyId, waveDef, difficulty, activeCurse, nextWaveContract, mapId) {
    const tpl = DATA.enemies[enemyId];
    if (!tpl) return null;
    const diff = getDifficultyPreset(difficulty);
    const mapDef = DATA.maps[mapId || activeMapId] || DATA.maps[DATA.config.defaultMapId];
    const mapSpeedMult = (mapDef && typeof mapDef.enemySpeedMult === 'number') ? mapDef.enemySpeedMult : 1.0;
    const useBossScale = Boolean(tpl.isBoss && waveDef && waveDef.bossScale);
    const scale = useBossScale
      ? waveDef.bossScale
      : (waveDef && waveDef.scale ? waveDef.scale : null);

    let hpMult = (scale ? scale.hpMult : 1) * diff.hpMult;
    let spdMult = (scale ? scale.spdMult : 1) * diff.speedMult * mapSpeedMult;
    let armorAdd = scale ? scale.armorAdd : 0;
    let regenPerSec = tpl.regenPerSec ? Math.round(tpl.regenPerSec * Math.sqrt(scale ? scale.hpMult : 1)) : 0;

    // 천겁 재앙 보정
    if (difficulty === 'hard' && activeCurse) {
      const curse = DATA.tribulationCurses[activeCurse];
      if (curse) {
        if (activeCurse === 'iron') {
          armorAdd += (tpl.isBoss || tpl.isMidBoss) ? curse.armorBoss : curse.armorNormal;
        } else if (activeCurse === 'gale') {
          spdMult *= curse.speedMult;
        } else if (activeCurse === 'blood') {
          const isEliteOrBoss = Boolean(tpl.isBoss || tpl.isMidBoss || tpl.isElite);
          const waveNum = waveDef && waveDef.number ? waveDef.number : 1;
          if (isEliteOrBoss) {
            regenPerSec += curse.regenElite;
          } else if (waveNum >= curse.normalMinWave) {
            regenPerSec += curse.regenNormal;
          }
        }
      }
    }

    // 돌발 이벤트 계약 보정 (광폭 도발 / 천마 투자)
    if (nextWaveContract) {
      if (nextWaveContract.enemyHpMult) hpMult *= nextWaveContract.enemyHpMult;
      if (nextWaveContract.enemySpeedMult) spdMult *= nextWaveContract.enemySpeedMult;
    }

    const rawSpeed = Math.max(1, Math.round(tpl.speed * spdMult));
    const speedCap = (tpl.isBoss || tpl.isMidBoss)
      ? (DATA.config.maxEnemySpeedBoss || 85)
      : (DATA.config.maxEnemySpeedNormal || 108);

    return {
      maxHp: Math.max(1, Math.round(tpl.maxHp * hpMult)),
      speed: Math.min(speedCap, rawSpeed),
      armor: tpl.armor + armorAdd,
      regenPerSec: regenPerSec,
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
   * 7. 4칸 진법 상점 (경지 SSOT 2성 확률 · 리롤 상한 밖 페널티 · 무료 리롤)
   * ------------------------------------------------------------------------ */
  function getShopTier2Chance(state) {
    const realm = getCurrentRealm(state);
    const maxChance = DATA.config.shopTier2MaxChance || 0.75;
    return Math.min(maxChance, realm.tier2Chance + (state.globalMods.shopTier2Bonus || 0));
  }

  function getShopRerollCost(state) {
    if ((state.shop.freeRerolls || 0) > 0) return 0;
    const cfg = DATA.config;
    const baseCapped = Math.min(cfg.shopRerollMaxCost, cfg.shopRerollBaseCost + state.shop.rerollCount * cfg.shopRerollStepCost);
    const curseAdd = (state.difficulty === 'hard' && state.activeCurse === 'austerity')
      ? DATA.tribulationCurses.austerity.rerollAdd
      : 0;
    const relicAdd = state.globalMods.rerollPenalty || 0;
    const discount = state.globalMods.rerollDiscount || 0;
    return Math.max(cfg.shopRerollMinCost, baseCapped + curseAdd + relicAdd - discount);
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
        locked: false,
        discounted: false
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
          locked: true,
          discounted: Boolean(prev.discounted)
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
        locked: false,
        discounted: false
      });
    }

    state.shop.slots = nextSlots;
    if (resetRerollCount) {
      state.shop.rerollCount = 0;
    }

    state.selectedShopSlot = null;
  }

  function toggleShopLock(state, slotIndex) {
    if ((state.phase !== 'ready' && state.phase !== 'wave') || state.codexOpen) return false;
    const slot = state.shop.slots[slotIndex];
    if (!slot || slot.sold) return false;
    slot.locked = !slot.locked;
    showToast(state, DATA.towers[slot.towerId].shortName + ' 슬롯 ' + (slot.locked ? '잠금' : '잠금 해제'));
    return true;
  }

  function rerollShop(state) {
    if ((state.phase !== 'ready' && state.phase !== 'wave') || state.codexOpen) return false;
    if (areAllShopSlotsLocked(state)) {
      showToast(state, '모든 슬롯이 잠겨 있어 리롤할 수 없습니다.');
      return false;
    }
    if ((state.shop.freeRerolls || 0) > 0) {
      state.shop.freeRerolls -= 1;
      refreshShop(state, true, false);
      showToast(state, '무료 상점 리롤 사용! (잔여 ' + state.shop.freeRerolls + '회)');
      return true;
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
    if ((state.phase !== 'ready' && state.phase !== 'wave') || state.codexOpen) return false;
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
    const maxTowers = getMaxTowers(state);
    if (maxTowers !== null && state.towers.length >= maxTowers) {
      showToast(state, '현재 경지 배치 상한(' + maxTowers + '기)에 도달했습니다. 경지 돌파(L) 또는 융합/판매하세요.');
      return false;
    }
    state.selectedShopSlot = slotIndex;
    state.selectedTowerId = null;
    return true;
  }

  /* ------------------------------------------------------------------------
   * 8. 상태 초기화 (schemaVersion: 3, 맵·난이도 보존 재시작 지원)
   * ------------------------------------------------------------------------ */
  function createInitialState(difficulty, mapId) {
    const diffId = difficulty === 'hard' ? 'hard' : 'normal';
    const chosenMapId = mapId && DATA.maps[mapId] ? mapId : DATA.config.defaultMapId;
    activeMapId = chosenMapId;

    const state = {
      schemaVersion: 3,
      difficulty: diffId,
      mapId: chosenMapId,
      spiritVeins: rollSpiritVeins(chosenMapId),
      realmLevel: 1,
      mythicUnlocked: false, // state.realmLevel >= 3 동기화 플래그
      justUnlockedMythic: false,
      activeCurse: diffId === 'hard' ? rollTribulationCurse() : null,
      bossAffixSchedule: initBossAffixSchedule(diffId),
      phase: 'ready', // 'ready' | 'wave' | 'choice' | 'event' | 'victory' | 'gameover'
      returnPhase: 'ready',
      paused: false,
      pausedBeforeModal: false,
      codexOpen: false,
      pausedBeforeCodex: false,
      endlessMode: false,
      endlessUnlocked: false,
      endlessMythicBonus: 0,
      endlessMaxTowersBonus: 0,
      lastUnlockNotice: '',
      pendingUnlockBanner: '',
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
      combatStats: {
        totalDamage: 0,
        byTowerType: {},
        bySynergy: {},
        lastLeak: null
      },
      shop: {
        slots: [],
        rerollCount: 0,
        freeRerolls: 0
      },
      relicIds: [],
      eventRelicIds: [],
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
        rerollPenalty: 0,
        waveGoldBonus: 0,
        killGoldBonus: 0,
        critChanceAdd: 0,
        critMultAdd: 0,
        poisonTickPct: 0,
        poisonVulnPct: 0,
        slowFreezeVulnPct: 0,
        areaDamagePct: 0,
        areaRadiusPct: 0,
        armorShredFlat: 0,
        zeroArmorVulnPct: 0,
        veinResonantDmgMult: 1,
        bonusFreeMoves: 0,
        sellRefundRatio: DATA.config.sellRefundRatio
      },
      pendingChoices: [],
      relicFreeRerollsRemaining: DATA.config.relicFreeRerollsPerRun || 1,
      choiceRerollRemaining: DATA.config.relicFreeRerollsPerRun || 1,
      freeMovesRemaining: DATA.config.baseFreeMovesPerWave || 1,
      pendingEvent: null,
      wavesSinceLastEvent: 0,
      nextWaveContract: null,
      towers: [],
      enemies: [],
      projectiles: [],
      hazards: [],
      vfx: [],
      floatingTexts: [],
      fxEvents: [],
      nextFxEventId: 1,
      spawnQueue: [],
      toastMessage: '맵·난이도를 고르고 주속성이 일치하는 오행 영맥에 진법을 배치한 뒤 1파를 시작하세요!',
      toastTimer: 4.5
    };

    invalidateSimSynergyCache();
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
    state.activeCurse = nextDiff === 'hard' ? rollTribulationCurse() : null;
    state.bossAffixSchedule = initBossAffixSchedule(nextDiff);

    const preset = getDifficultyPreset(nextDiff);
    if (nextDiff === 'hard' && state.activeCurse) {
      const curse = DATA.tribulationCurses[state.activeCurse];
      showToast(state, '천겁 개방! 이번 판 재앙: [' + curse.name + '] ' + curse.desc, 4.0);
    } else {
      showToast(state, '난이도 변경: ' + preset.label + ' (' + preset.desc + ')', 3.2);
    }
    return true;
  }

  function setMap(state, mapId) {
    if (state.currentWave > 0 || state.phase !== 'ready' || state.codexOpen) {
      showToast(state, '맵은 1파 시작 전에만 변경할 수 있습니다. (재시작 후 변경)');
      return false;
    }
    const mapDef = DATA.maps[mapId];
    if (!mapDef) return false;
    if (state.mapId === mapId) return true;

    let refundedGold = 0;
    const refundedCount = state.towers.length;
    for (let i = 0; i < state.towers.length; i++) {
      refundedGold += state.towers[i].investedGold;
    }
    if (refundedCount > 0) {
      state.gold += refundedGold;
      state.towers = [];
      state.selectedTowerId = null;
      for (let i = 0; i < state.shop.slots.length; i++) {
        state.shop.slots[i].sold = false;
      }
    }

    state.mapId = mapId;
    activeMapId = mapId;
    state.spiritVeins = rollSpiritVeins(mapId);
    state.selectedShopSlot = null;
    state.selectedTowerId = null;
    state.freeMovesRemaining = (DATA.config.baseFreeMovesPerWave || 1) + (state.globalMods.bonusFreeMoves || 0);
    invalidateSimSynergyCache();

    if (refundedGold > 0) {
      showToast(state, '맵 전환: ' + mapDef.name + ' (배치 진법 전액 환불 +' + refundedGold + 'g · 영맥 재추첨)', 3.6);
    } else {
      showToast(state, '맵 전환: ' + mapDef.name + ' (' + mapDef.desc + ')', 3.2);
    }
    return true;
  }

  /* ------------------------------------------------------------------------
   * 9. 타워 스탯 계산 — GAME_DATA 원본 불변 보장 (경지 · 영맥 · 각성 · 제련 · 유물 통합)
   * ------------------------------------------------------------------------ */
  function getAwakeningDef(tower) {
    if (!tower || !tower.awakeningId || !DATA.mythicAwakenings) return null;
    const list = DATA.mythicAwakenings[tower.typeId];
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === tower.awakeningId) return list[i];
    }
    return null;
  }

  function getTowerStats(tower, state) {
    const def = DATA.towers[tower.typeId];
    const mods = state.globalMods;
    const syn = getCachedSynergies(state);
    const realm = getCurrentRealm(state);
    const veinBonus = getTowerVeinBonus(tower, state);
    const awDef = getAwakeningDef(tower);
    const awId = awDef ? awDef.id : null;
    const hasElement = function (el) {
      return def.elements && def.elements.indexOf(el) !== -1;
    };

    let metalVeinSpdAddPct = 0;
    let metalVeinCritAdd = 0;
    let metalVeinCritBaseMult = 2.0;
    let woodVeinDotMult = 1;
    let woodVeinKillGold = 0;
    let waterVeinRangeFlat = 0;
    let fireVeinDmgMult = 1;
    let fireVeinAreaPct = 0;
    let earthVeinShredBonus = 0;
    let earthVeinShredDuration = 3.5;
    let earthVeinAreaPct = 0;
    let veinMasterMult = 1;

    if (veinBonus && veinBonus.resonant && veinBonus.mult > 0) {
      const vd = veinBonus.veinDef;
      veinMasterMult = mods.veinResonantDmgMult || 1;
      if (veinBonus.element === 'metal') {
        metalVeinSpdAddPct = vd.attackSpeedAddPct || 0.25;
        metalVeinCritAdd = vd.critChanceAdd || 0.15;
        metalVeinCritBaseMult = vd.critBaseMultiplier || 2.0;
      } else if (veinBonus.element === 'wood') {
        woodVeinDotMult = vd.dotTickMult || 1.35;
        woodVeinKillGold = vd.killBonusGold || 2;
      } else if (veinBonus.element === 'water') {
        waterVeinRangeFlat = vd.rangeFlat || 60;
      } else if (veinBonus.element === 'fire') {
        fireVeinDmgMult = vd.damageMult || 1.25;
        fireVeinAreaPct = vd.areaRadiusPct || 0.2;
      } else if (veinBonus.element === 'earth') {
        earthVeinShredBonus = vd.armorShredFlat || 4;
        earthVeinShredDuration = vd.armorShredDuration || 3.5;
        earthVeinAreaPct = vd.areaRadiusPct || 0.25;
      }
    }

    const refineLevel = Math.max(0, Math.min(DATA.config.mythicMaxRefineLevel || 5, tower.refineLevel || 0));
    const refineDmgMult = refineLevel > 0 ? Math.pow(DATA.config.mythicRefineDmgMultPerLevel || 1.16, refineLevel) : 1;
    const refineSpdAddPct = refineLevel * (DATA.config.mythicRefineAsAddPctPerLevel || 0.05);

    const dmgAddPct = (mods.damageAddPct || 0) + (realm.dmgAddPct || 0);
    const dmgMult = (mods.damageMultFactor || 1) * (realm.dmgMult || 1) * fireVeinDmgMult * veinMasterMult * refineDmgMult;
    const damage = Math.max(1, Math.round(def.damage * (1 + dmgAddPct) * dmgMult));

    const spdAddPct = (mods.attackSpeedAddPct || 0) + metalVeinSpdAddPct + refineSpdAddPct;
    let rawAttackSpeed = Math.min(DATA.config.maxAttackSpeed, def.attackSpeed * (1 + spdAddPct));
    if (tower.debuffedByAura) {
      rawAttackSpeed *= DATA.bossAffixes.aura.attackSpeedMult;
    }
    const attackSpeed = Math.max(0.1, Number(rawAttackSpeed.toFixed(3)));

    const minRange = DATA.config.minRange || 90;
    const range = Math.max(minRange, Math.min(DATA.config.maxRange, Math.round(def.range + (mods.rangeFlat || 0) + waterVeinRangeFlat)));
    const projectileSpeed = Math.round(def.projectileSpeed * (1 + (mods.projectileSpeedPct || 0)));

    const metalTier = hasElement('metal') ? syn.tiers.metal : 0;
    const woodTier = hasElement('wood') ? syn.tiers.wood : 0;
    const fireTier = hasElement('fire') ? syn.tiers.fire : 0;

    // P1-4: tiers[4] 하드코딩 제거 -> tiers[tier] 동적 조회 (2/4/6)
    const metalCritBonus = metalTier >= 2 ? (DATA.globalSynergies.metal.tiers[metalTier].critBonus || 0) : 0;
    const woodTickBonus = woodTier >= 2 ? (DATA.globalSynergies.wood.tiers[woodTier].poisonTickBonusPct || 0) : 0;
    const fireRadiusBonus = fireTier >= 2 ? (DATA.globalSynergies.fire.tiers[fireTier].splashRadiusBonusPct || 0) : 0;

    const critMultAdd = mods.critMultAdd || 0;
    const realmSynBonus = realm.synergyBonus || 0;
    const relicPoisonTickPct = mods.poisonTickPct || 0;
    const relicAreaDmgPct = mods.areaDamagePct || 0;
    const relicAreaRadiusPct = mods.areaRadiusPct || 0;
    const relicShredFlat = mods.armorShredFlat || 0;

    let hasCrit = false;
    let hasArmorShred = false;
    const workingEffects = [];
    for (let i = 0; i < def.effects.length; i++) {
      const copy = Object.assign({}, def.effects[i]);
      // 신화 분기 각성 기본 스펙 오버라이드 (시너지/유물 가산 전 선적용)
      if (awDef) {
        if (awId === 'sword_slayer' && copy.type === 'execute') {
          copy.missingHpPct = awDef.executeMissingHpPct;
          copy.maxBonus = Math.round(copy.maxBonus * awDef.executeMaxBonusMult);
        } else if (awId === 'thunder_prison' && copy.type === 'chainLightning') {
          copy.targets = awDef.chainTargets;
          copy.radius = awDef.chainRadius;
          copy.ratio = awDef.chainRatio;
        } else if (awId === 'absolute_zero' && copy.type === 'slow') {
          copy.ratio = awDef.slowRatio;
        } else if (awId === 'crimson_lotus') {
          if (copy.type === 'splash') copy.radius = awDef.splashRadius;
          if (copy.type === 'poison') {
            copy.crimsonLotus = true;
            copy.crimsonLotusTowerId = tower.id;
          }
        } else if (awId === 'alchemy_flame') {
          if (copy.type === 'crit') {
            copy.chance = awDef.critChance;
            copy.multiplier = awDef.critMultiplier;
          }
          if (copy.type === 'poison') {
            copy.deathBonusGold = awDef.deathBonusGold; // +5 대체 -> +9
          }
        } else if (awId === 'eight_gates' && copy.type === 'hazard') {
          copy.radius = awDef.hazardRadius;
          copy.duration = awDef.hazardDuration;
          copy.armorShredAmount = awDef.armorShredAmount;
          copy.vulnPct = awDef.vulnPct;
          copy.vulnDuration = awDef.vulnDuration;
        } else if (awId === 'plague_bloom') {
          if (copy.type === 'splash') copy.radius = awDef.splashRadius;
          if (copy.type === 'vulnerable') copy.pct = awDef.vulnPct;
          if (copy.type === 'poison') {
            copy.plagueBloom = true;
            copy.plagueBloomTowerId = tower.id;
          }
        } else if (awId === 'venom_corrode') {
          if (copy.type === 'poison') copy.regenReduction = awDef.regenReduction;
          if (copy.type === 'vulnerable') {
            copy.pct = awDef.vulnPct;
            copy.duration = awDef.vulnDuration;
          }
        }
      }
      if (copy.type === 'crit') hasCrit = true;
      if (copy.type === 'armorShred') hasArmorShred = true;
      workingEffects.push(copy);
    }

    // 만독청림 - 고독침식: 기본 미보유 방깎 -14(4초) 추가 (토맥/파갑진 가산 루프 호환)
    if (awDef && awId === 'venom_corrode' && awDef.shredAmount > 0 && !hasArmorShred) {
      workingEffects.push({
        type: 'armorShred',
        amount: awDef.shredAmount,
        duration: awDef.shredDuration || 4.0
      });
      hasArmorShred = true;
    }

    // 금맥 공명(+15%) + 검심통명 유물(+10%): 미보유 타워에도 치명타 부여 후 표준 루프 일관 적용
    const extraCritChance = metalVeinCritAdd + (mods.critChanceAdd || 0);
    if (extraCritChance > 0) {
      if (hasCrit) {
        for (let i = 0; i < workingEffects.length; i++) {
          if (workingEffects[i].type === 'crit') {
            workingEffects[i].chance += extraCritChance;
          }
        }
      } else {
        workingEffects.push({
          type: 'crit',
          chance: extraCritChance,
          multiplier: metalVeinCritBaseMult
        });
      }
    }

    // 토맥 공명: 기존 armorShred가 없으면 신규 armorShred(4 + 파갑진, 3.5초) 부여
    if (earthVeinShredBonus > 0 && !hasArmorShred) {
      workingEffects.push({
        type: 'armorShred',
        amount: earthVeinShredBonus + relicShredFlat,
        duration: earthVeinShredDuration
      });
    }

    const effects = [];
    for (let i = 0; i < workingEffects.length; i++) {
      const eff = workingEffects[i];
      if (eff.type === 'crit') {
        eff.chance = Math.min(0.85, Number((eff.chance + metalCritBonus).toFixed(3)));
        if (critMultAdd > 0) {
          eff.multiplier = Number((eff.multiplier + critMultAdd).toFixed(3));
        }
      } else if (eff.type === 'poison') {
        eff.tickDamage = Math.max(1, Math.round(eff.tickDamage * (1 + dmgAddPct + woodTickBonus + relicPoisonTickPct) * dmgMult * woodVeinDotMult));
        if (woodVeinKillGold > 0) {
          eff.woodVeinKillBonus = true;
        }
      } else if (eff.type === 'hazard') {
        eff.tickDamage = Math.max(1, Math.round(eff.tickDamage * (1 + dmgAddPct) * dmgMult * woodVeinDotMult * (1 + relicAreaDmgPct)));
        const hazardAreaPct = fireVeinAreaPct + earthVeinAreaPct + relicAreaRadiusPct;
        if (hazardAreaPct > 0) {
          eff.radius = Math.round(eff.radius * (1 + hazardAreaPct));
        }
        if (eff.armorShredAmount > 0 && (earthVeinShredBonus > 0 || relicShredFlat > 0)) {
          eff.armorShredAmount += earthVeinShredBonus + relicShredFlat;
        }
      } else if (eff.type === 'splash') {
        eff.radius = Math.round(eff.radius * (1 + fireRadiusBonus + fireVeinAreaPct + earthVeinAreaPct + relicAreaRadiusPct));
      } else if (eff.type === 'armorShred') {
        if (hasArmorShred && (earthVeinShredBonus > 0 || relicShredFlat > 0)) {
          eff.amount += earthVeinShredBonus + relicShredFlat;
        }
      } else if (eff.type === 'execute') {
        eff.maxBonus = Math.round(eff.maxBonus * (1 + realmSynBonus));
      }
      effects.push(eff);
    }

    return {
      damage: damage,
      attackSpeed: attackSpeed,
      range: range,
      projectileSpeed: projectileSpeed,
      effects: effects,
      awakeningId: awId,
      refineLevel: refineLevel,
      earthVeinShredBonus: earthVeinShredBonus,
      earthVeinAreaPct: earthVeinAreaPct,
      woodVeinResonant: woodVeinKillGold > 0,
      veinBonus: veinBonus
    };
  }

  /* ------------------------------------------------------------------------
   * 10. 재료 흡수 융합 (영맥 밖 > 비공명 영맥 > 공명 영맥 우선 흡수 + 3조건 신화 가드)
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
    const veinPriority = function (t) {
      const vb = getTowerVeinBonus(t, state);
      if (!vb) return 0; // 영맥 밖 최우선
      return vb.resonant ? 2 : 1; // 비공명 영맥 > 공명 영맥
    };
    matches.sort(function (a, b) {
      const pA = veinPriority(a);
      const pB = veinPriority(b);
      if (pA !== pB) return pA - pB;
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
    const currentVein = getTowerVeinBonus(tower, state);
    const hasActiveResonance = Boolean(currentVein && currentVein.resonant && currentVein.element);

    if (baseDef.tier === 1) {
      for (let i = 0; i < DATA.towerOrder.length; i++) {
        const needEl = DATA.towerOrder[i];
        if (needEl === baseDef.id) continue;
        const targetId = getCanonicalTowerId([baseDef.id, needEl]);
        const targetDef = DATA.towers[targetId];
        if (!targetDef) continue;
        const ingredient = findIngredientTower(state, tower.id, needEl);
        const fee = targetDef.mergeFee || DATA.config.mergeFeeGenericT2;
        const breaksResonance = hasActiveResonance && targetDef.primaryElement !== currentVein.element;
        options.push({
          targetId: targetId,
          targetDef: targetDef,
          needElement: needEl,
          ingredientTower: ingredient,
          fee: fee,
          locked: false,
          lockReason: null,
          canAfford: state.gold >= fee,
          ready: Boolean(ingredient) && state.gold >= fee,
          breaksResonance: breaksResonance,
          brokenVeinName: breaksResonance && currentVein.veinDef ? currentVein.veinDef.name : null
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
      const unlockRealm = DATA.config.mythicUnlockRealm || 3;
      const maxMythics = getMaxMythics(state);
      const currentMythics = countMythicsOnBoard(state);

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

        if ((state.realmLevel || 1) < unlockRealm) {
          locked = true;
          lockReason = '금단(Lv.' + unlockRealm + ') 경지 돌파 후 해금';
        } else if (DATA.config.uniqueMythicOnBoard && hasMythicOnBoard(state, mythicId)) {
          locked = true;
          lockReason = '전장 고유 1기 (보유 중)';
        } else if (currentMythics >= maxMythics) {
          locked = true;
          lockReason = '전장 신화 상한(' + maxMythics + '기) 도달';
        }

        const breaksResonance = hasActiveResonance && mythicDef.primaryElement !== currentVein.element;
        options.push({
          targetId: mythicId,
          targetDef: mythicDef,
          needElement: needEl,
          ingredientTower: ingredient,
          fee: fee,
          locked: locked,
          lockReason: lockReason,
          canAfford: state.gold >= fee,
          ready: !locked && Boolean(ingredient) && state.gold >= fee,
          breaksResonance: breaksResonance,
          brokenVeinName: breaksResonance && currentVein.veinDef ? currentVein.veinDef.name : null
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
    if ((state.phase !== 'ready' && state.phase !== 'wave') || state.codexOpen) return false;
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

    // 엔진 본체 3조건 신화 가드 (UI 우회 호출 원천 차단)
    if (picked.targetDef.tier === 3) {
      const unlockRealm = DATA.config.mythicUnlockRealm || 3;
      if ((state.realmLevel || 1) < unlockRealm) {
        showToast(state, '금단(Lv.' + unlockRealm + ') 경지 돌파 후 신화 융합이 해금됩니다.');
        return false;
      }
      if (DATA.config.uniqueMythicOnBoard && hasMythicOnBoard(state, picked.targetId)) {
        showToast(state, picked.targetDef.shortName + '는 전장에 최대 1기만 보유할 수 있습니다.');
        return false;
      }
      const maxMythics = getMaxMythics(state);
      if (countMythicsOnBoard(state) >= maxMythics) {
        showToast(state, '전장 신화 총 상한(' + maxMythics + '기)에 도달했습니다.');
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
    tower.awakeningId = null;
    tower.awakenHitCounter = 0;
    tower.refineLevel = 0;

    state.selectedShopSlot = null;
    state.selectedTowerId = tower.id;
    invalidateSimSynergyCache();

    const isMythic = picked.targetDef.tier === 3;
    addBeamVfx(state, consumed.x, consumed.y, tower.x, tower.y, picked.targetDef.color, 4, 0.38);
    addRingVfx(state, tower.x, tower.y, isMythic ? 64 : 44, picked.targetDef.color, 0.44);
    if (isMythic) {
      addLightningVfx(state, tower.x, tower.y, 70, '#fef08a');
      pushFloatingText(state, tower.x, tower.y - 24, '★ 신화 융합: ' + picked.targetDef.shortName + '!', '#fef08a', 1.25);
    } else {
      pushFloatingText(state, tower.x, tower.y - 18, picked.targetDef.shortName + ' 융합!', picked.targetDef.color, 1.05);
    }
    emitFxEvent(state, isMythic ? 'mythicFuse' : 'fuse', {
      x: tower.x,
      y: tower.y,
      intensity: isMythic ? 1.45 : 1.05,
      color: isMythic ? '#fef08a' : picked.targetDef.color,
      element: picked.targetDef.primaryElement || (picked.targetDef.elements && picked.targetDef.elements[0]) || null
    });
    showToast(state, picked.targetDef.name + ' 융합 완료! (-' + picked.fee + ' 영석)');
    return true;
  }

  /* ------------------------------------------------------------------------
   * 10-B. 신화 2택1 분기 각성 · 무한 신화 제련(2성 흡수) · 준비 단계 진법 이전
   * ------------------------------------------------------------------------ */
  function getMythicAwakeningOptions(state, towerOrId) {
    const tower = typeof towerOrId === 'number' ? getTowerById(state, towerOrId) : towerOrId;
    if (!tower) return null;
    const def = DATA.towers[tower.typeId];
    if (!def || def.tier !== 3) return null;
    const routes = (DATA.mythicAwakenings && DATA.mythicAwakenings[tower.typeId]) || [];
    const cost = DATA.config.mythicAwakenCost || 120;
    const current = getAwakeningDef(tower);
    const canAct = Boolean(state && (state.phase === 'ready' || state.phase === 'wave') && !state.codexOpen);
    const canAfford = Boolean(state && state.gold >= cost);
    return {
      towerId: tower.id,
      typeId: tower.typeId,
      cost: cost,
      awakened: Boolean(current),
      current: current,
      canAfford: canAfford,
      canAwaken: canAct && !current && canAfford,
      options: routes
    };
  }

  function awakenTower(state, towerId, awakeningId) {
    if (!state || (state.phase !== 'ready' && state.phase !== 'wave') || state.codexOpen) return false;
    const tower = getTowerById(state, towerId);
    if (!tower) return false;
    const def = DATA.towers[tower.typeId];
    if (!def || def.tier !== 3) return false;
    if (tower.awakeningId) {
      showToast(state, '이미 분기 각성을 완료한 신화 진법입니다.');
      return false;
    }

    const routes = (DATA.mythicAwakenings && DATA.mythicAwakenings[tower.typeId]) || [];
    let picked = null;
    for (let i = 0; i < routes.length; i++) {
      if (routes[i].id === awakeningId) {
        picked = routes[i];
        break;
      }
    }
    if (!picked) return false;

    const cost = DATA.config.mythicAwakenCost || 120;
    if (state.gold < cost) {
      showToast(state, '신화 각성 영석이 부족합니다. (' + cost + ' 영석 필요)');
      return false;
    }

    state.gold -= cost;
    tower.investedGold += cost;
    tower.awakeningId = picked.id;
    tower.awakenHitCounter = 0;

    addRingVfx(state, tower.x, tower.y, 74, picked.color || '#fef08a', 0.48);
    addLightningVfx(state, tower.x, tower.y, 68, picked.color || '#fef08a');
    pushFloatingText(state, tower.x, tower.y - 26, '★ 각성: ' + picked.name + '!', picked.color || '#fef08a', 1.25);
    emitFxEvent(state, 'awaken', {
      x: tower.x,
      y: tower.y,
      intensity: 1.4,
      color: picked.color || '#fef08a',
      element: def.primaryElement || null
    });
    showToast(state, def.shortName + ' → [' + picked.name + '] 분기 각성 완료! (-' + cost + 'g)', 3.6);
    return true;
  }

  function findRefineIngredient(state, mythicTower) {
    const def = DATA.towers[mythicTower.typeId];
    if (!def || def.tier !== 3 || !def.elements) {
      return { ingredient: null, eligibleTowerIds: [] };
    }
    const matches = [];
    for (let i = 0; i < state.towers.length; i++) {
      const t = state.towers[i];
      if (t.id === mythicTower.id) continue;
      const tDef = DATA.towers[t.typeId];
      if (!tDef || tDef.tier !== 2 || !tDef.elements || tDef.elements.length !== 2) continue;
      const belongs = tDef.elements.every(function (el) {
        return def.elements.indexOf(el) !== -1;
      });
      if (belongs) matches.push(t);
    }
    if (matches.length === 0) {
      return { ingredient: null, eligibleTowerIds: [] };
    }
    const veinPriority = function (t) {
      const vb = getTowerVeinBonus(t, state);
      if (!vb) return 0; // 영맥 밖 최우선
      return vb.resonant ? 2 : 1; // 비공명 > 공명
    };
    matches.sort(function (a, b) {
      const pA = veinPriority(a);
      const pB = veinPriority(b);
      if (pA !== pB) return pA - pB;
      const sigA = DATA.towers[a.typeId] && DATA.towers[a.typeId].isSignature ? 1 : 0;
      const sigB = DATA.towers[b.typeId] && DATA.towers[b.typeId].isSignature ? 1 : 0;
      if (sigA !== sigB) return sigA - sigB; // 공용 T2 > 전용 T2
      if (a.investedGold !== b.investedGold) return a.investedGold - b.investedGold;
      return b.id - a.id; // 최근 배치 ID 우선
    });
    return {
      ingredient: matches[0],
      eligibleTowerIds: matches.map(function (t) { return t.id; })
    };
  }

  function getMythicRefineInfo(state, towerOrId) {
    const tower = typeof towerOrId === 'number' ? getTowerById(state, towerOrId) : towerOrId;
    if (!tower) return null;
    const def = DATA.towers[tower.typeId];
    if (!def || def.tier !== 3) return null;

    const unlocked = Boolean(state && state.endlessUnlocked);
    const level = tower.refineLevel || 0;
    const maxLevel = DATA.config.mythicMaxRefineLevel || 5;
    const maxed = level >= maxLevel;
    const cost = maxed ? 0 : (DATA.config.mythicRefineBaseCost || 140) + level * (DATA.config.mythicRefineStepCost || 60);
    const found = findRefineIngredient(state, tower);
    const canAct = Boolean(state && (state.phase === 'ready' || state.phase === 'wave') && !state.codexOpen);

    let reason = '';
    if (!unlocked) reason = '15파 격파(무한모드) 후 해금';
    else if (maxed) reason = '최대 제련(★' + maxLevel + ') 달성';
    else if (!canAct) reason = '현재 단계에서 제련 불가';
    else if (!found.ingredient) reason = '소속 2성 재료 1기 필요';
    else if (state.gold < cost) reason = '영석 ' + cost + 'g 필요';

    return {
      unlocked: unlocked,
      maxed: maxed,
      level: level,
      maxLevel: maxLevel,
      cost: cost,
      ingredient: found.ingredient,
      eligibleTowerIds: found.eligibleTowerIds,
      canRefine: unlocked && !maxed && canAct && Boolean(found.ingredient) && state.gold >= cost,
      reason: reason
    };
  }

  function refineMythicTower(state, towerId) {
    const tower = getTowerById(state, towerId);
    const info = getMythicRefineInfo(state, tower);
    if (!info) return false;
    if (!info.canRefine) {
      if (state && (state.phase === 'ready' || state.phase === 'wave') && !state.codexOpen && info.reason) {
        showToast(state, '신화 제련 불가: ' + info.reason);
      }
      return false;
    }

    const consumed = info.ingredient;
    const idx = state.towers.findIndex(function (t) {
      return t.id === consumed.id;
    });
    if (idx === -1 || consumed.id === tower.id) return false;

    const def = DATA.towers[tower.typeId];
    const consumedDef = DATA.towers[consumed.typeId];
    state.gold -= info.cost;
    state.towers.splice(idx, 1);

    tower.refineLevel = (tower.refineLevel || 0) + 1;
    tower.investedGold += consumed.investedGold + info.cost;
    tower.totalDamage += consumed.totalDamage;
    tower.kills += consumed.kills;

    state.selectedTowerId = tower.id;
    state.selectedShopSlot = null;
    invalidateSimSynergyCache();

    addBeamVfx(state, consumed.x, consumed.y, tower.x, tower.y, '#fef08a', 4, 0.4);
    addRingVfx(state, tower.x, tower.y, 68, '#fef08a', 0.45);
    pushFloatingText(state, tower.x, tower.y - 24, '★' + tower.refineLevel + ' 신화 제련!', '#fef08a', 1.2);
    emitFxEvent(state, 'refine', {
      x: tower.x,
      y: tower.y,
      intensity: 1.35,
      color: '#fef08a',
      element: def.primaryElement || null
    });
    showToast(state, def.shortName + ' ★' + tower.refineLevel + ' 제련 완료! (' + (consumedDef ? consumedDef.shortName : '2성') + ' 흡수 · -' + info.cost + 'g)', 3.6);
    return true;
  }

  function getMoveTowerCost(state) {
    if (state && (state.freeMovesRemaining || 0) > 0) return 0;
    return DATA.config.towerMoveCost || 25;
  }

  function canMoveTower(state, towerId) {
    if (!state || state.phase !== 'ready' || state.codexOpen) return false;
    if (towerId !== undefined && towerId !== null && !getTowerById(state, towerId)) return false;
    const cost = getMoveTowerCost(state);
    return state.gold >= cost;
  }

  function moveTower(state, towerId, col, row) {
    if (!state || state.phase !== 'ready' || state.codexOpen) {
      if (state) showToast(state, '진법 이전은 준비 단계에서만 가능합니다.');
      return false;
    }
    const tower = getTowerById(state, towerId);
    if (!tower) return false;
    // 자기 칸 클릭 = 비용 0 취소
    if (tower.col === col && tower.row === row) {
      return false;
    }
    if (!canBuildAt(state, col, row)) {
      showToast(state, '길목이나 이미 진법이 있는 칸으로는 이전할 수 없습니다.');
      return false;
    }

    const cost = getMoveTowerCost(state);
    if (state.gold < cost) {
      showToast(state, '진법 이전 영석이 부족합니다. (' + cost + ' 영석 필요)');
      return false;
    }

    if (cost === 0) {
      state.freeMovesRemaining = Math.max(0, (state.freeMovesRemaining || 0) - 1);
    } else {
      // P1-7: 이전 비용 25g은 tower.investedGold에 미합산
      state.gold -= cost;
    }

    const oldX = tower.x;
    const oldY = tower.y;
    const pos = cellToCenter(col, row);
    tower.col = col;
    tower.row = row;
    tower.x = pos.x;
    tower.y = pos.y;

    state.selectedTowerId = tower.id;
    state.selectedShopSlot = null;

    const def = DATA.towers[tower.typeId];
    const vb = getTowerVeinBonus(tower, state);
    addBeamVfx(state, oldX, oldY, pos.x, pos.y, '#2dd4bf', 3, 0.32);
    addRingVfx(state, pos.x, pos.y, 34, '#2dd4bf', 0.36);
    emitFxEvent(state, 'move', {
      x: pos.x,
      y: pos.y,
      intensity: vb && vb.resonant ? 1.15 : 0.95,
      color: '#2dd4bf',
      element: def ? (def.primaryElement || null) : null
    });

    const costTag = cost === 0 ? '무료' : ('-' + cost + 'g');
    if (vb && vb.resonant) {
      pushFloatingText(state, pos.x, pos.y - 18, '✦ ' + vb.veinDef.name + ' 공명!', vb.veinDef.color, 1.1);
      showToast(state, (def ? def.shortName : '진법') + ' 이전 완료 (' + vb.veinDef.name + ' 공명 · ' + costTag + ')', 3.0);
    } else {
      pushFloatingText(state, pos.x, pos.y - 18, '진법 이전', '#2dd4bf', 0.95);
      showToast(state, (def ? def.shortName : '진법') + ' 이전 완료 (' + costTag + ')', 2.6);
    }
    return true;
  }

  /* ------------------------------------------------------------------------
   * 11. 기연 유물 3지선다 모달 · 돌발 기연/심마 모달 · 조합표 · 무한모드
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

  function openRelicModal(state, preservePauseState) {
    if (!preservePauseState) {
      state.returnPhase = 'ready';
      state.pausedBeforeModal = state.paused;
    }
    state.paused = false;
    state.selectedShopSlot = null;
    // 판당 무료 리롤 1회 유지 (모달마다 초기화하지 않음)
    state.choiceRerollRemaining = state.relicFreeRerollsRemaining || 0;
    state.pendingChoices = rollRelicChoices(state, []);
    state.phase = 'choice';
  }

  function rerollRelicChoices(state) {
    if (state.phase !== 'choice') return false;
    const prevIds = state.pendingChoices.map(function (c) {
      return c.id;
    });
    if ((state.relicFreeRerollsRemaining || 0) > 0) {
      state.relicFreeRerollsRemaining -= 1;
      state.choiceRerollRemaining = state.relicFreeRerollsRemaining;
      state.pendingChoices = rollRelicChoices(state, prevIds);
      showToast(state, '무료 기연 유물 리롤 사용! (이후 ' + (DATA.config.relicPaidRerollCost || 40) + 'g)');
      return true;
    }
    const paidCost = DATA.config.relicPaidRerollCost || 40;
    if (state.gold < paidCost) {
      showToast(state, '유물 리롤 영석이 부족합니다. (' + paidCost + ' 영석 필요)');
      return false;
    }
    state.gold -= paidCost;
    state.pendingChoices = rollRelicChoices(state, prevIds);
    showToast(state, '기연 유물 선택지를 다시 뽑았습니다. (-' + paidCost + ' 영석)');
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
    if (a.critChanceAdd) m.critChanceAdd += a.critChanceAdd;
    if (a.critMultAdd) m.critMultAdd += a.critMultAdd;
    if (a.poisonTickPct) m.poisonTickPct += a.poisonTickPct;
    if (a.poisonVulnPct) m.poisonVulnPct += a.poisonVulnPct;
    if (a.slowFreezeVulnPct) m.slowFreezeVulnPct += a.slowFreezeVulnPct;
    if (a.areaDamagePct) m.areaDamagePct += a.areaDamagePct;
    if (a.areaRadiusPct) m.areaRadiusPct += a.areaRadiusPct;
    if (a.armorShredFlat) m.armorShredFlat += a.armorShredFlat;
    if (a.zeroArmorVulnPct) m.zeroArmorVulnPct += a.zeroArmorVulnPct;
    if (a.veinResonantDmgMult) m.veinResonantDmgMult = Number((m.veinResonantDmgMult * a.veinResonantDmgMult).toFixed(4));
    if (a.bonusFreeMoves) {
      m.bonusFreeMoves += a.bonusFreeMoves;
      state.freeMovesRemaining = (state.freeMovesRemaining || 0) + a.bonusFreeMoves;
    }
    if (a.instantGold) state.gold += a.instantGold;

    state.pendingChoices = [];
    state.choiceRerollRemaining = state.relicFreeRerollsRemaining || 0;
    state.justUnlockedMythic = false;
    state.pendingUnlockBanner = '';
    state.phase = state.returnPhase || 'ready';
    state.paused = state.pausedBeforeModal;
    showToast(state, '기연 획득: ' + card.title);
    return true;
  }

  // 돌발 기연 & 심마 이벤트 (phase: 'event')
  function buildEventPayload(state, template) {
    const ev = Object.assign({}, template);
    ev.riskDisabled = false;
    ev.riskDisabledReason = '';
    ev.deposit = 0;

    if (ev.id === 'blood_pact') {
      if (state.lives <= 3) {
        ev.riskDisabled = true;
        ev.riskDisabledReason = '생명 4 이상 필요 (현재 ' + state.lives + ')';
      }
    } else if (ev.id === 'qi_deviation') {
      if (state.lives <= 4) {
        ev.riskDisabled = true;
        ev.riskDisabledReason = '생명 5 이상 필요 (현재 ' + state.lives + ')';
      }
    } else if (ev.id === 'demon_invest') {
      if (state.gold < 20) {
        ev.riskDisabled = true;
        ev.riskDisabledReason = '영석 20 이상 필요 (현재 ' + state.gold + ')';
      } else {
        ev.deposit = Math.floor(state.gold * 0.5);
        ev.riskDesc = '영석 ' + ev.deposit + 'g 예치 + 다음 파 적 체력 ×1.20 → 클리어 시 ' + (ev.deposit * 2) + 'g 반환 (천겁 미감산)';
      }
    } else if (ev.id === 'elixir_refining') {
      if (state.gold < 90) {
        ev.riskDisabled = true;
        ev.riskDisabledReason = '영석 90 이상 필요 (현재 ' + state.gold + ')';
      }
    }
    return ev;
  }

  function openEventModal(state, forcedEventId) {
    const baseCandidates = DATA.unexpectedEvents.filter(function (ev) {
      if (ev.isUniqueRelic && state.eventRelicIds.indexOf(ev.id) !== -1) return false;
      return true;
    });
    if (baseCandidates.length === 0) return false;

    let chosen = null;
    if (forcedEventId) {
      for (let i = 0; i < baseCandidates.length; i++) {
        if (baseCandidates[i].id === forcedEventId) {
          chosen = baseCandidates[i];
          break;
        }
      }
    }
    if (!chosen) {
      // P2-5: 저체력(lives <= 5) 시 생명 소모 이벤트(blood_pact, qi_deviation) 랜덤 풀 자동 제외
      const pool = state.lives <= 5
        ? baseCandidates.filter(function (ev) {
            return ev.id !== 'blood_pact' && ev.id !== 'qi_deviation';
          })
        : baseCandidates;
      const finalPool = pool.length > 0 ? pool : baseCandidates;
      chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
    }

    state.returnPhase = 'ready';
    state.pausedBeforeModal = state.paused;
    state.paused = false;
    state.selectedShopSlot = null;
    state.pendingEvent = buildEventPayload(state, chosen);
    state.phase = 'event';
    return true;
  }

  function applySecretMerchantShop(state) {
    const picked = shuffleArray(DATA.comboIds).slice(0, DATA.config.shopSlots);
    state.shop.slots = [];
    for (let i = 0; i < picked.length; i++) {
      const cid = picked[i];
      const def = DATA.towers[cid];
      state.shop.slots.push({
        slotIndex: i,
        towerId: cid,
        cost: Math.max(1, Math.round(def.cost * 0.85)),
        sold: false,
        locked: false,
        discounted: true
      });
    }
    state.selectedShopSlot = null;
  }

  function resolveUnexpectedEvent(state, choice) {
    if (state.phase !== 'event' || !state.pendingEvent) return false;
    const ev = state.pendingEvent;

    if (choice === 'risk') {
      // 엔진 본체 조건 재검증 (UI 우회 차단)
      if (ev.id === 'blood_pact') {
        if (state.lives <= 3) {
          showToast(state, '생명이 부족해 혈서 계약을 체결할 수 없습니다. (생명 4 이상 필요)');
          return false;
        }
        state.lives -= 3;
        state.gold += 200;
        showToast(state, '혈서 계약 체결! 생명 -3, 영석 +200g', 3.4);
      } else if (ev.id === 'frenzy_taunt') {
        state.nextWaveContract = {
          id: 'frenzy_taunt',
          title: '광폭 도발',
          enemySpeedMult: 1.25,
          enemyHpMult: 1.0,
          rewardGold: 260,
          rewardFreeRerolls: 3,
          deposit: 0
        };
        showToast(state, '광폭 도발 수락! 다음 파 적 이속 ×1.25 (클리어 시 +260g + 무료 리롤 3회)', 3.6);
      } else if (ev.id === 'demon_invest') {
        if (state.gold < 20) {
          showToast(state, '영석이 부족해 천마 투자를 진행할 수 없습니다. (20g 이상 필요)');
          return false;
        }
        const deposit = Math.floor(state.gold * 0.5);
        state.gold -= deposit;
        state.nextWaveContract = {
          id: 'demon_invest',
          title: '천마 투자',
          enemySpeedMult: 1.0,
          enemyHpMult: 1.2,
          rewardGold: deposit * 2,
          rewardFreeRerolls: 0,
          deposit: deposit
        };
        showToast(state, '천마 투자 집행! -' + deposit + 'g 예치 (다음 파 적 체력 ×1.20 → 클리어 시 +' + (deposit * 2) + 'g)', 3.8);
      } else if (ev.id === 'cursed_blade') {
        if (state.eventRelicIds.indexOf('cursed_blade') !== -1) return false;
        state.eventRelicIds.push('cursed_blade');
        state.globalMods.damageAddPct += 0.42;
        state.globalMods.rangeFlat -= 24;
        showToast(state, '비급 습득: 파천 마검 (공격력 +42%, 사거리 -24)', 3.6);
      } else if (ev.id === 'greed_array') {
        if (state.eventRelicIds.indexOf('greed_array') !== -1) return false;
        state.eventRelicIds.push('greed_array');
        state.globalMods.killGoldBonus += 2;
        state.globalMods.rerollPenalty += 10;
        showToast(state, '비급 습득: 탐욕 대진 (처치 영석 +2, 리롤비 +10)', 3.6);
      } else if (ev.id === 'qi_deviation') {
        if (state.lives <= 4 || state.eventRelicIds.indexOf('qi_deviation') !== -1) {
          showToast(state, '생명이 부족해 주화입마를 감수할 수 없습니다. (생명 5 이상 필요)');
          return false;
        }
        state.eventRelicIds.push('qi_deviation');
        state.lives -= 4;
        state.globalMods.critMultAdd += 0.75;
        showToast(state, '비급 습득: 주화입마 (치명타 배율 +0.75, 생명 -4)', 3.6);
      } else if (ev.id === 'secret_merchant') {
        applySecretMerchantShop(state);
        showToast(state, '비경 상인 개방! 상점 4칸이 2성 특가 진법(15% 할인)으로 교체되었습니다.', 3.6);
      } else if (ev.id === 'elixir_refining') {
        if (state.gold < 90) {
          showToast(state, '영석이 부족해 영단 제련을 시도할 수 없습니다. (90g 필요)');
          return false;
        }
        state.gold -= 90;
        if (Math.random() < 0.65) {
          // 대성공: pendingEvent 선행 정리 + pausedBeforeModal 이중 덮어쓰기 방지
          state.pendingEvent = null;
          openRelicModal(state, true);
          showToast(state, '★ 영단 제련 대성공! 기연 유물 1종을 즉시 선택하세요.', 3.6);
          return true;
        }
        showToast(state, '영단 제련 실패... 투입한 영석 90g이 흩어졌습니다.', 3.4);
      } else if (ev.id === 'spirit_herb') {
        state.nextWaveContract = {
          id: 'spirit_herb',
          title: '천년 영약 채취',
          enemySpeedMult: 1.0,
          enemyHpMult: 1.25,
          rewardGold: 80,
          rewardFreeRerolls: 0,
          rewardLives: 3,
          deposit: 0
        };
        showToast(state, '천년 영약 채취 개시! 다음 파 적 체력 ×1.25 (클리어 시 생명 +3 · +80g)', 3.8);
      } else {
        return false;
      }
    } else if (choice === 'safe') {
      const safeGold = ev.safeGold || 0;
      if (safeGold > 0) {
        state.gold += safeGold;
        showToast(state, ev.title + ' 거절 — 안전하게 영석 +' + safeGold + 'g 획득', 3.0);
      } else {
        showToast(state, ev.title + ' 패스 — 영석을 보존했습니다.', 2.8);
      }
    } else {
      return false;
    }

    state.pendingEvent = null;
    state.phase = state.returnPhase || 'ready';
    state.paused = state.pausedBeforeModal;
    return true;
  }

  function settleNextWaveContract(state) {
    if (!state.nextWaveContract) return null;
    const c = state.nextWaveContract;
    state.nextWaveContract = null;
    const parts = [];
    if (c.rewardLives > 0) {
      const maxLives = DATA.config.maxLives || 20;
      const prevLives = state.lives;
      state.lives = Math.min(maxLives, state.lives + c.rewardLives);
      const gained = state.lives - prevLives;
      parts.push('생명 +' + gained + (state.lives >= maxLives ? '(최대 ' + maxLives + ')' : ''));
    }
    if (c.rewardGold > 0) {
      state.gold += c.rewardGold; // 돌발 이벤트 보상은 천겁 goldMult 미감산
      parts.push('+' + c.rewardGold + 'g');
    }
    if (c.rewardFreeRerolls > 0) {
      state.shop.freeRerolls = (state.shop.freeRerolls || 0) + c.rewardFreeRerolls;
      parts.push('무료 리롤 +' + c.rewardFreeRerolls);
    }
    return c.title + ' 정산 (' + parts.join(', ') + ')';
  }

  function openCodex(state) {
    if (state.codexOpen) return false;
    if (state.phase === 'choice' || state.phase === 'event' || state.phase === 'victory' || state.phase === 'gameover') return false;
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
    ensureEndlessBossSchedule(state, DATA.config.storyWaves + DATA.config.endlessBossInterval); // 18파 예고
    refreshShop(state, true, true);
    showToast(state, '무한 수련 모드 개방! 16파부터 매 3파마다 칭호 2개 무한 보스가 출현합니다.', 4.0);
    return true;
  }

  /* ------------------------------------------------------------------------
   * 12. 보드 조회 / 건설 / 판매 / 타게팅 토글
   * ------------------------------------------------------------------------ */
  function isCellInBounds(col, row) {
    return col >= 0 && col < DATA.map.cols && row >= 0 && row < DATA.map.rows;
  }

  function isPathCell(col, row, mapId) {
    return getPathData(mapId).pathCells.has(col + ',' + row);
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
    if (isPathCell(col, row, state ? state.mapId : undefined)) return false;
    if (state && getTowerAtCell(state, col, row)) return false;
    return true;
  }

  function buyAndBuildFromShop(state, slotIndex, col, row) {
    if ((state.phase !== 'ready' && state.phase !== 'wave') || state.codexOpen) return false;
    const slot = state.shop.slots[slotIndex];
    if (!slot || slot.sold) return false;

    const def = DATA.towers[slot.towerId];
    if (!def) return false;

    const maxTowers = getMaxTowers(state);
    if (maxTowers !== null && state.towers.length >= maxTowers) {
      showToast(state, '현재 경지 배치 상한(' + maxTowers + '기)에 도달했습니다.');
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
      kills: 0,
      debuffedByAura: false,
      awakeningId: null,
      awakenHitCounter: 0,
      refineLevel: 0
    };

    state.gold -= slot.cost;
    state.towers.push(tower);
    slot.sold = true;
    slot.locked = false;
    state.selectedShopSlot = null;
    state.selectedTowerId = tower.id;
    invalidateSimSynergyCache();

    const veinBonus = getTowerVeinBonus(tower, state);
    addRingVfx(state, pos.x, pos.y, 30, def.color, 0.34);
    emitFxEvent(state, 'build', {
      x: pos.x,
      y: pos.y,
      intensity: veinBonus && veinBonus.resonant ? 1.15 : 0.9,
      color: def.color,
      element: def.primaryElement || (def.elements && def.elements[0]) || null
    });
    if (veinBonus) {
      const label = veinBonus.resonant
        ? '✦ ' + veinBonus.veinDef.name + ' 공명!'
        : veinBonus.veinDef.name + ' 미공명';
      pushFloatingText(state, pos.x, pos.y - 18, label, veinBonus.resonant ? veinBonus.veinDef.color : '#94a3b8', veinBonus.resonant ? 1.1 : 0.9);
      showToast(state, def.name + ' 배치 완료 (' + label + ' · -' + slot.cost + ' 영석)');
    } else {
      showToast(state, def.name + ' 배치 완료 (-' + slot.cost + ' 영석)');
    }
    return true;
  }

  function sellTower(state, towerId) {
    if ((state.phase !== 'ready' && state.phase !== 'wave') || state.codexOpen) return false;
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
    invalidateSimSynergyCache();

    pushFloatingText(state, tower.x, tower.y - 10, '+' + refund + ' 영석', '#fef08a');
    showToast(state, def.name + ' 회수 (+' + refund + ' 영석)');
    return true;
  }

  function cycleTowerTargeting(state, towerId) {
    if ((state.phase !== 'ready' && state.phase !== 'wave') || state.codexOpen) return false;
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
   * 13. 웨이브 스폰 & 적 생성 (15파 + 무한모드 + 보스 칭호 5종)
   * ------------------------------------------------------------------------ */
  function startNextWave(state) {
    if (state.phase !== 'ready' || state.codexOpen) return false;

    const nextWaveNum = state.currentWave + 1;
    const waveDef = getWaveDef(nextWaveNum);
    if (!waveDef) return false;

    if (waveDef.isEndless && waveDef.isBossWave) {
      ensureEndlessBossSchedule(state, nextWaveNum);
    }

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
          enemyId: grp.enemyId
        });
        cursor += grp.interval;
      }
    }

    showToast(state, waveDef.title + ' 출현!', 2.6);
    return true;
  }

  function spawnEnemy(state, enemyId) {
    const tpl = DATA.enemies[enemyId];
    if (!tpl) return null;
    const pathData = getPathData(state.mapId);
    const startPos = pathData.points[0];
    const eff = getEffectiveEnemyStats(enemyId, state.activeWaveDef, state.difficulty, state.activeCurse, state.nextWaveContract, state.mapId);
    if (!eff) return null;

    const isBossLike = Boolean(tpl.isBoss || tpl.isMidBoss);
    let affixes = [];
    if (isBossLike && state.bossAffixSchedule && state.bossAffixSchedule[state.currentWave]) {
      affixes = state.bossAffixSchedule[state.currentWave].slice();
    }

    let regenPerSec = eff.regenPerSec;
    const hasRegenAffix = affixes.indexOf('regen') !== -1;
    if (hasRegenAffix) {
      regenPerSec += Math.round(eff.maxHp * DATA.bossAffixes.regen.regenRatio);
    }

    const hasDashAffix = affixes.indexOf('dash') !== -1;
    const enemy = {
      id: state.nextEntityId++,
      typeId: tpl.id,
      name: tpl.name,
      hp: eff.maxHp,
      maxHp: eff.maxHp,
      speed: eff.speed,
      armor: eff.armor,
      regenPerSec: regenPerSec,
      hasRegenAffix: hasRegenAffix,
      slowResist: eff.slowResist,
      reward: eff.reward,
      livesCost: eff.livesCost,
      radius: tpl.radius,
      color: tpl.color,
      stroke: tpl.stroke,
      isBoss: Boolean(tpl.isBoss),
      isMidBoss: Boolean(tpl.isMidBoss),
      isFinalBoss: Boolean(tpl.isFinalBoss),
      isSplitMinion: Boolean(tpl.isSplitMinion),
      instantDefeatOnLeak: Boolean(tpl.instantDefeatOnLeak),
      affixes: affixes,
      shield: 0,
      maxShield: 0,
      shieldTriggered: false,
      splitThresholdsUsed: [false, false],
      dashCooldown: hasDashAffix ? DATA.bossAffixes.dash.initialCooldown : 0,
      dashTelegraphTimer: 0,
      dashActiveTimer: 0,
      progress: 0,
      x: startPos.x,
      y: startPos.y,
      dead: false,
      reachedExit: false,
      waterHitCounter: 0,
      ccImmuneTimer: 0,
      statuses: {}
    };

    state.enemies.push(enemy);
    if (isBossLike) {
      emitFxEvent(state, 'bossSpawn', {
        x: enemy.x,
        y: enemy.y,
        intensity: enemy.isBoss ? 1.4 : 1.1,
        color: enemy.color,
        element: null
      });
    }
    return enemy;
  }

  function spawnSplitMinions(state, boss) {
    const cfg = DATA.bossAffixes.split;
    const tpl = DATA.enemies.splitMinion;
    if (!tpl) return;

    const count = state.difficulty === 'hard' ? cfg.countHard : cfg.countNormal;
    const minionHp = Math.max(cfg.minHp, Math.round(boss.maxHp * cfg.hpRatio)); // 난이도 hpMult 중복 곱셈 방지
    const pathData = getPathData(state.mapId);
    const maxProgress = Math.max(0, pathData.totalLength - 30);

    const effBase = getEffectiveEnemyStats('splitMinion', state.activeWaveDef, state.difficulty, state.activeCurse, state.nextWaveContract, state.mapId);
    const speed = effBase ? effBase.speed : tpl.speed;
    const armor = effBase ? effBase.armor : tpl.armor;
    const reward = effBase ? effBase.reward : tpl.reward;
    const regenPerSec = effBase ? effBase.regenPerSec : 0;

    addRingVfx(state, boss.x, boss.y, boss.radius + 32, '#c084fc', 0.44);
    pushFloatingText(state, boss.x, boss.y - 26, '분열 소환 ×' + count + '!', '#e9d5ff', 1.05);

    for (let i = 0; i < count; i++) {
      const offset = count > 1 ? (-12 + (24 * i) / (count - 1)) : 0;
      const prog = Math.max(0, Math.min(maxProgress, boss.progress + offset));
      const pos = positionAtDistance(prog, state.mapId);
      state.enemies.push({
        id: state.nextEntityId++,
        typeId: tpl.id,
        name: tpl.name,
        hp: minionHp,
        maxHp: minionHp,
        speed: speed,
        armor: armor,
        regenPerSec: regenPerSec,
        hasRegenAffix: false,
        slowResist: 0,
        reward: reward,
        livesCost: tpl.livesCost,
        radius: tpl.radius,
        color: tpl.color,
        stroke: tpl.stroke,
        isBoss: false,
        isMidBoss: false,
        isFinalBoss: false,
        isSplitMinion: true,
        instantDefeatOnLeak: false,
        affixes: [],
        shield: 0,
        maxShield: 0,
        shieldTriggered: false,
        splitThresholdsUsed: [true, true],
        dashCooldown: 0,
        dashTelegraphTimer: 0,
        dashActiveTimer: 0,
        progress: prog,
        x: pos.x,
        y: pos.y,
        dead: false,
        reachedExit: false,
        waterHitCounter: 0,
        ccImmuneTimer: 0,
        statuses: {}
      });
    }
  }

  /* ------------------------------------------------------------------------
   * 14. 상태이상 적용 · 피해 단일 경로 · 보스 칭호 트리거 · 6종 전역 시너지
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

  function applyStatusEffect(enemy, eff, sourceTowerId, sourceTowerTypeId) {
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
          regenReduction: eff.regenReduction || 0,
          woodVeinKillBonus: Boolean(eff.woodVeinKillBonus),
          crimsonLotus: Boolean(eff.crimsonLotus),
          crimsonLotusTowerId: eff.crimsonLotus ? (eff.crimsonLotusTowerId || sourceTowerId || null) : null,
          plagueBloom: Boolean(eff.plagueBloom),
          plagueBloomTowerId: eff.plagueBloom ? (eff.plagueBloomTowerId || sourceTowerId || null) : null,
          sourceTowerId: sourceTowerId,
          sourceTowerTypeId: sourceTowerTypeId || null
        };
      } else {
        existing.remaining = Math.max(existing.remaining, eff.duration);
        existing.deathBonusGold = Math.max(existing.deathBonusGold, eff.deathBonusGold || 0);
        existing.bonusVsSlowed = Math.max(existing.bonusVsSlowed || 0, eff.bonusVsSlowed || 0);
        existing.regenReduction = Math.max(existing.regenReduction || 0, eff.regenReduction || 0);
        existing.woodVeinKillBonus = Boolean(existing.woodVeinKillBonus || eff.woodVeinKillBonus);
        // P1-3: 홍련업화 / 역병만연 독립 플래그 OR 보존 (고틱 독 덮어쓰기 방지)
        if (eff.crimsonLotus) {
          existing.crimsonLotus = true;
          existing.crimsonLotusTowerId = eff.crimsonLotusTowerId || sourceTowerId || existing.crimsonLotusTowerId || null;
        }
        if (eff.plagueBloom) {
          existing.plagueBloom = true;
          existing.plagueBloomTowerId = eff.plagueBloomTowerId || sourceTowerId || existing.plagueBloomTowerId || null;
        }
        if (eff.tickDamage >= existing.tickDamage) {
          existing.tickDamage = eff.tickDamage;
          existing.sourceTowerId = sourceTowerId;
          if (sourceTowerTypeId) existing.sourceTowerTypeId = sourceTowerTypeId;
        } else if (!existing.sourceTowerTypeId && sourceTowerTypeId) {
          existing.sourceTowerTypeId = sourceTowerTypeId;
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
    } else if (eff.type === 'vulnerable') {
      const existing = enemy.statuses.vulnerable;
      if (!existing || eff.pct > existing.pct) {
        enemy.statuses.vulnerable = {
          pct: eff.pct,
          remaining: existing ? Math.max(existing.remaining, eff.duration) : eff.duration
        };
      } else {
        existing.remaining = Math.max(existing.remaining, eff.duration);
      }
    }
  }

  function applyStatusList(enemy, effects, sourceTowerId, sourceTowerTypeId) {
    for (let i = 0; i < effects.length; i++) {
      const t = effects[i].type;
      if (t === 'poison' || t === 'slow' || t === 'armorShred' || t === 'burn' || t === 'vulnerable') {
        applyStatusEffect(enemy, effects[i], sourceTowerId, sourceTowerTypeId);
      }
    }
  }

  function applyDamage(state, enemy, rawAmount, opts) {
    if (!enemy || enemy.dead) return 0;
    const o = opts || {};
    let amount = rawAmount;

    const syn = getCachedSynergies(state);
    const mods = state.globalMods;
    const shred = enemy.statuses.armorShred ? enemy.statuses.armorShred.amount : 0;
    const shieldArmor = enemy.shield > 0 ? DATA.bossAffixes.shield.shieldArmorBonus : 0;
    const rawEffArmor = Math.max(0, enemy.armor + shieldArmor - shred);

    // P1-2: 6종 취약/조건부 증폭 단일 합연산 버킷 (상한 Math.min(1.0, vulnPct), 최대 ×2.0)
    let vulnPct = 0;
    if (enemy.statuses.vulnerable && enemy.statuses.vulnerable.pct > 0) {
      vulnPct += enemy.statuses.vulnerable.pct;
    }
    if (enemy.statuses.poison) {
      if (syn.tiers.wood >= 6) {
        vulnPct += DATA.globalSynergies.wood.tiers[6].poisonVulnPct || 0.12;
      }
      if (mods.poisonVulnPct > 0) {
        vulnPct += mods.poisonVulnPct;
      }
    }
    if (enemy.statuses.slow || enemy.statuses.freeze) {
      if (syn.tiers.water >= 6) {
        vulnPct += DATA.globalSynergies.water.tiers[6].slowFreezeVulnPct || 0.1;
      }
      if (mods.slowFreezeVulnPct > 0) {
        vulnPct += mods.slowFreezeVulnPct;
      }
    }
    if (rawEffArmor === 0 && mods.zeroArmorVulnPct > 0) {
      vulnPct += mods.zeroArmorVulnPct;
    }

    const maxVuln = DATA.config.maxVulnBonusPct || 1.0;
    const cappedVuln = Math.min(maxVuln, vulnPct);
    if (cappedVuln > 0) {
      amount *= 1 + cappedVuln;
    }

    // 보스 피해 증폭만 별도 승산
    if ((enemy.isBoss || enemy.isMidBoss) && mods.bossDamagePct > 0) {
      amount *= 1 + mods.bossDamagePct;
    }

    let finalDmg;
    if (o.ignoreArmor) {
      finalDmg = Math.max(1, Math.round(amount));
    } else {
      // P1-4: metal 6단계 40% 방어 관통은 rawEffArmor 산출 후 적용
      let effArmor = rawEffArmor;
      if (o.isCrit && syn.tiers.metal >= 6) {
        const piercePct = DATA.globalSynergies.metal.tiers[6].critArmorPiercePct || 0.4;
        effArmor = Math.round(rawEffArmor * (1 - piercePct));
      }
      finalDmg = Math.max(1, Math.round(amount - effArmor));
    }

    // 보호막 우선 차감 (P1-3: sword_slayer shieldDamageMult는 보호막 구간에만 적용, 초과분은 비증폭 HP 전달)
    let remainingDmg = finalDmg;
    let shieldDmg = 0;
    let hpDmg = 0;
    const shieldMult = (o.shieldDamageMult && o.shieldDamageMult > 1) ? o.shieldDamageMult : 1;
    if (enemy.shield > 0) {
      if (shieldMult > 1) {
        const ampShieldDmg = Math.round(remainingDmg * shieldMult);
        if (ampShieldDmg <= enemy.shield) {
          shieldDmg = ampShieldDmg;
          enemy.shield -= shieldDmg;
          remainingDmg = 0;
        } else {
          shieldDmg = enemy.shield;
          const baseUsed = shieldDmg / shieldMult;
          enemy.shield = 0;
          remainingDmg = Math.max(0, Math.round(remainingDmg - baseUsed));
        }
      } else {
        shieldDmg = Math.min(enemy.shield, remainingDmg);
        enemy.shield -= shieldDmg;
        remainingDmg -= shieldDmg;
      }
    }
    if (remainingDmg > 0) {
      hpDmg = Math.min(Math.max(0, enemy.hp), remainingDmg);
      enemy.hp -= remainingDmg;
    }

    const rawActual = shieldDmg + hpDmg;
    const actual = rawActual > 0 ? Math.max(1, Math.round(rawActual)) : 0;

    if (o.sourceTower && actual > 0) {
      o.sourceTower.totalDamage += actual;
    }

    // P1-3: combatStats 상호 배타 누적 (정수 정규화로 IEEE-754 소수점 드리프트 원천 차단)
    if (state.combatStats && actual > 0) {
      if (o.sourceSynergyId) {
        const sid = o.sourceSynergyId;
        state.combatStats.totalDamage += actual;
        state.combatStats.bySynergy[sid] = (state.combatStats.bySynergy[sid] || 0) + actual;
      } else {
        const tid = o.sourceTowerTypeId || (o.sourceTower ? o.sourceTower.typeId : null);
        state.combatStats.totalDamage += actual;
        if (tid) {
          state.combatStats.byTowerType[tid] = (state.combatStats.byTowerType[tid] || 0) + actual;
        }
      }
    }

    if (enemy.hp <= 0) {
      onEnemyKilled(state, enemy, o.sourceTower || null, o);
      return actual;
    }

    // [철갑] 보호막 1회 발동 (HP <= 50% 최초 도달)
    if (enemy.affixes && enemy.affixes.indexOf('shield') !== -1 && !enemy.shieldTriggered) {
      if (enemy.hp <= enemy.maxHp * DATA.bossAffixes.shield.triggerHpRatio) {
        enemy.shieldTriggered = true;
        enemy.maxShield = Math.max(1, Math.round(enemy.maxHp * DATA.bossAffixes.shield.shieldRatio));
        enemy.shield = enemy.maxShield;
        addRingVfx(state, enemy.x, enemy.y, enemy.radius + 26, '#93c5fd', 0.48);
        pushFloatingText(state, enemy.x, enemy.y - 26, '철갑 보호막!', '#93c5fd', 1.1);
      }
    }

    // [분열] 소환 (HP <= 66%, <= 33% 각 1회 도달)
    if (enemy.affixes && enemy.affixes.indexOf('split') !== -1) {
      const thresholds = DATA.bossAffixes.split.thresholds;
      for (let t = 0; t < thresholds.length; t++) {
        if (!enemy.splitThresholdsUsed[t] && enemy.hp <= enemy.maxHp * thresholds[t]) {
          enemy.splitThresholdsUsed[t] = true;
          spawnSplitMinions(state, enemy);
        }
      }
    }

    return actual;
  }

  function clearTowerAuraDebuffs(state) {
    for (let i = 0; i < state.towers.length; i++) {
      state.towers[i].debuffedByAura = false;
    }
  }

  function updateBossAuras(state) {
    clearTowerAuraDebuffs(state);
    const radius = DATA.bossAffixes.aura.radius;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead || !e.affixes || e.affixes.indexOf('aura') === -1) continue;
      for (let j = 0; j < state.towers.length; j++) {
        const t = state.towers[j];
        if (!t.debuffedByAura && Math.hypot(t.x - e.x, t.y - e.y) <= radius) {
          t.debuffedByAura = true;
        }
      }
    }
  }

  function onEnemyKilled(state, enemy, sourceTower, opts) {
    if (enemy.dead) return;
    enemy.dead = true;
    state.kills += 1;

    const isBossLike = Boolean(enemy.isBoss || enemy.isMidBoss);
    emitFxEvent(state, isBossLike ? 'bossKill' : 'kill', {
      x: enemy.x,
      y: enemy.y,
      intensity: enemy.isBoss ? 1.5 : (enemy.isMidBoss ? 1.2 : 0.8),
      color: enemy.color,
      element: null
    });

    if (enemy.affixes && enemy.affixes.indexOf('aura') !== -1) {
      updateBossAuras(state);
    }

    // P1-2: 목맥 공명 +2g 적 1기당 최대 단 1회 지급 (천겁 goldMult 미감산)
    const isDirectTowerKill = !(opts && opts.sourceSynergyId);
    let isSourceWoodResonant = isDirectTowerKill && Boolean(opts && opts.woodVeinResonant);
    if (!isSourceWoodResonant && isDirectTowerKill && sourceTower) {
      const vb = getTowerVeinBonus(sourceTower, state);
      if (vb && vb.resonant && vb.element === 'wood') {
        isSourceWoodResonant = true;
      }
    }
    const poison = enemy.statuses.poison;
    const bonusGold = poison ? (poison.deathBonusGold || 0) : 0;
    const woodVeinGold = (isSourceWoodResonant || Boolean(poison && poison.woodVeinKillBonus))
      ? (DATA.spiritVeins.wood.killBonusGold || 2)
      : 0;
    const killBonus = state.globalMods.killGoldBonus || 0;
    const totalGold = enemy.reward + bonusGold + woodVeinGold + killBonus;
    state.gold += totalGold;

    if (sourceTower) {
      sourceTower.kills += 1;
    }

    if (bonusGold > 0 || woodVeinGold > 0) {
      pushFloatingText(state, enemy.x, enemy.y - 12, '+' + totalGold, '#2dd4bf');
    } else {
      pushFloatingText(state, enemy.x, enemy.y - 10, '+' + totalGold, '#fef08a');
    }

    // 사망 연쇄 시너지 & 각성 (P0: depth < 1 엄수 — 무한 연쇄 원천 차단)
    const depth = (opts && opts.depth) || 0;
    if (depth >= 1) return;

    const syn = getCachedSynergies(state);
    const realm = getCurrentRealm(state);
    const fixedProcMult = (1 + (state.globalMods.synergyProcDamagePct || 0)) * (1 + (realm.synergyBonus || 0));

    // 스냅샷 루프로 분열 소환 쫄 즉시 피격 방지
    const enemySnap = state.enemies.slice();

    // [신화 각성] 삼매진화 - 홍련업화: 화독 적 사망 시 110px 2차 업화 폭발 + 화독 전염
    if (enemy.statuses.poison && enemy.statuses.poison.crimsonLotus) {
      const srcPoison = enemy.statuses.poison;
      const clTower = srcPoison.crimsonLotusTowerId ? getTowerById(state, srcPoison.crimsonLotusTowerId) : sourceTower;
      const isBossLikeKill = Boolean(enemy.isBoss || enemy.isMidBoss);
      const hpPct = isBossLikeKill ? 0.02 : 0.08;
      const cap = 450 + Math.max(0, state.currentWave || 0) * 35;
      const clDmg = Math.max(1, Math.min(cap, Math.round(enemy.maxHp * hpPct)));
      addRingVfx(state, enemy.x, enemy.y, 110, '#f43f5e', 0.4);
      pushFloatingText(state, enemy.x, enemy.y - 28, '홍련업화!', '#fda4af', 1.05);

      for (let i = 0; i < enemySnap.length; i++) {
        const other = enemySnap[i];
        if (other.dead || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.y - enemy.y) <= 110) {
          applyStatusEffect(other, {
            type: 'poison',
            tickDamage: srcPoison.tickDamage,
            tickInterval: srcPoison.tickInterval,
            duration: 3.0,
            ignoreArmor: true,
            deathBonusGold: srcPoison.deathBonusGold,
            bonusVsSlowed: srcPoison.bonusVsSlowed,
            woodVeinKillBonus: false,
            crimsonLotus: true,
            crimsonLotusTowerId: srcPoison.crimsonLotusTowerId
          }, srcPoison.crimsonLotusTowerId || srcPoison.sourceTowerId, 'fire+metal+wood');
          applyDamage(state, other, clDmg, {
            ignoreArmor: false,
            sourceTower: clTower,
            sourceTowerTypeId: 'fire+metal+wood',
            sourceType: 'proc',
            depth: depth + 1
          });
        }
      }
    }

    // [신화 각성] 만독청림 - 역병만연: 중독 적 사망 시 120px 방무 독폭발 + 맹독·취약 전염 (전염 독 woodVeinKillBonus: false)
    if (enemy.statuses.poison && enemy.statuses.poison.plagueBloom) {
      const srcPoison = enemy.statuses.poison;
      const pbTower = srcPoison.plagueBloomTowerId ? getTowerById(state, srcPoison.plagueBloomTowerId) : sourceTower;
      const pbDmg = Math.max(1, Math.round((120 + Math.max(0, state.currentWave || 0) * 14) * (1 + (realm.synergyBonus || 0))));
      addRingVfx(state, enemy.x, enemy.y, 120, '#34d399', 0.4);
      pushFloatingText(state, enemy.x, enemy.y - 28, '역병만연!', '#6ee7b7', 1.05);

      for (let i = 0; i < enemySnap.length; i++) {
        const other = enemySnap[i];
        if (other.dead || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.y - enemy.y) <= 120) {
          applyStatusEffect(other, {
            type: 'poison',
            tickDamage: srcPoison.tickDamage,
            tickInterval: srcPoison.tickInterval,
            duration: 3.2,
            ignoreArmor: true,
            deathBonusGold: srcPoison.deathBonusGold,
            bonusVsSlowed: srcPoison.bonusVsSlowed,
            regenReduction: srcPoison.regenReduction || 0,
            woodVeinKillBonus: false,
            plagueBloom: true,
            plagueBloomTowerId: srcPoison.plagueBloomTowerId
          }, srcPoison.plagueBloomTowerId || srcPoison.sourceTowerId, 'fire+water+wood');
          applyStatusEffect(other, {
            type: 'vulnerable',
            pct: 0.2,
            duration: 2.8
          }, srcPoison.plagueBloomTowerId || srcPoison.sourceTowerId, 'fire+water+wood');
          applyDamage(state, other, pbDmg, {
            ignoreArmor: true,
            sourceTower: pbTower,
            sourceTowerTypeId: 'fire+water+wood',
            sourceType: 'proc',
            depth: depth + 1
          });
        }
      }
    }

    // 목(2/4/6) 역병: 독 상태 적 사망 시 독안개 폭발 + 주변 독 전염 (전염 독은 woodVeinKillBonus: false)
    if (enemy.statuses.poison && syn.tiers.wood >= 2) {
      const tierCfg = DATA.globalSynergies.wood.tiers[syn.tiers.wood];
      const baseBurst = getScaledSynergyValue(tierCfg.burstDamage, state.currentWave);
      const burstDmg = Math.round(baseBurst * fixedProcMult);
      const srcPoison = enemy.statuses.poison;
      addRingVfx(state, enemy.x, enemy.y, tierCfg.spreadRadius, '#2dd4bf', 0.36);
      pushFloatingText(state, enemy.x, enemy.y - 24, '독폭발!', '#2dd4bf', 0.95);

      for (let i = 0; i < enemySnap.length; i++) {
        const other = enemySnap[i];
        if (other.dead || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.y - enemy.y) <= tierCfg.spreadRadius) {
          applyStatusEffect(other, {
            type: 'poison',
            tickDamage: srcPoison.tickDamage,
            tickInterval: srcPoison.tickInterval,
            duration: 2.6,
            ignoreArmor: true,
            deathBonusGold: srcPoison.deathBonusGold,
            bonusVsSlowed: srcPoison.bonusVsSlowed,
            woodVeinKillBonus: false
          }, srcPoison.sourceTowerId, srcPoison.sourceTowerTypeId);
          applyDamage(state, other, burstDmg, {
            ignoreArmor: true,
            sourceTower: sourceTower,
            sourceSynergyId: 'wood',
            sourceType: 'proc',
            depth: depth + 1
          });
        }
      }
    }

    // 화(4/6) 작열: 화상 적 사망 시 2차 불꽃 폭발 (P1-4 동적 tiers[tier] + P0 6단계 화상 재전염)
    if (enemy.statuses.burn && syn.tiers.fire >= 4) {
      const tierCfg = DATA.globalSynergies.fire.tiers[syn.tiers.fire];
      const baseBlast = getScaledSynergyValue(tierCfg.deathBlastDamage, state.currentWave);
      const blastDmg = Math.round(baseBlast * fixedProcMult);
      const srcBurn = enemy.statuses.burn;
      addRingVfx(state, enemy.x, enemy.y, tierCfg.deathBlastRadius, '#ff5a36', 0.34);

      for (let i = 0; i < enemySnap.length; i++) {
        const other = enemySnap[i];
        if (other.dead || other.id === enemy.id) continue;
        if (Math.hypot(other.x - enemy.x, other.y - enemy.y) <= tierCfg.deathBlastRadius) {
          if (tierCfg.deathSpreadBurn && srcBurn) {
            applyStatusEffect(other, {
              type: 'burn',
              tickDamage: srcBurn.tickDamage,
              duration: tierCfg.burnDuration || 2.5
            }, srcBurn.sourceTowerId, null);
          }
          applyDamage(state, other, blastDmg, {
            ignoreArmor: false,
            sourceTower: sourceTower,
            sourceSynergyId: 'fire',
            sourceType: 'proc',
            depth: depth + 1
          });
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
   * 15. 타겟 탐색 / 발사 / 투사체 착탄 / 시너지 프로크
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
      awakeningId: stats.awakeningId || tower.awakeningId || null,
      towerRange: stats.range,
      earthVeinShredBonus: stats.earthVeinShredBonus || 0,
      earthVeinAreaPct: stats.earthVeinAreaPct || 0,
      woodVeinResonant: Boolean(stats.woodVeinResonant),
      shotIndex: tower.shotCount
    });
  }

  function spawnOrRefreshHazard(state, x, y, hazardEff, towerId, towerTypeId, proj) {
    const maxStacks = DATA.config.maxHazardStacks || 3;
    const isHeavenQuake = Boolean(proj && proj.awakeningId === 'heaven_quake');
    const refreshMult = isHeavenQuake ? 1.25 : 0.85;
    for (let i = 0; i < state.hazards.length; i++) {
      const h = state.hazards[i];
      if (Math.hypot(h.x - x, h.y - y) <= h.radius * refreshMult) {
        if (isHeavenQuake) {
          h.x += (x - h.x) * 0.65;
          h.y += (y - h.y) * 0.65;
        }
        h.remaining = Math.max(h.remaining, hazardEff.duration);
        h.stacks = Math.min(maxStacks, (h.stacks || 1) + 1);
        if (hazardEff.tickDamage >= h.tickDamage) {
          h.tickDamage = hazardEff.tickDamage;
          h.sourceTowerId = towerId;
          if (towerTypeId) h.sourceTowerTypeId = towerTypeId;
        } else if (!h.sourceTowerTypeId && towerTypeId) {
          h.sourceTowerTypeId = towerTypeId;
        }
        h.radius = Math.max(h.radius, hazardEff.radius);
        if (hazardEff.armorShredAmount) {
          h.armorShredAmount = Math.max(h.armorShredAmount || 0, hazardEff.armorShredAmount);
        }
        if (hazardEff.slowRatio) {
          h.slowRatio = Math.max(h.slowRatio || 0, hazardEff.slowRatio);
          h.slowDuration = Math.max(h.slowDuration || 0, hazardEff.slowDuration || 1.5);
        }
        if (hazardEff.vulnPct) {
          h.vulnPct = Math.max(h.vulnPct || 0, hazardEff.vulnPct);
          h.vulnDuration = Math.max(h.vulnDuration || 0, hazardEff.vulnDuration || 1.5);
        }

        // [신화 각성] 혼원지옥 - 천지개벽: 발사 타워가 heaven_quake 보유 && 3스택 갱신 && 쿨다운 만료
        if (proj && proj.awakeningId === 'heaven_quake' && h.stacks >= 3 && (h.heavenQuakeCooldown || 0) <= 0) {
          h.heavenQuakeCooldown = 2.5;
          const srcTower = getTowerById(state, towerId);
          const hqDmg = Math.max(1, Math.round(proj.damage * 3.2));
          const enemySnap = state.enemies.slice();
          addQuakeVfx(state, h.x, h.y, 130);
          addRingVfx(state, h.x, h.y, 130, '#ff5a36', 0.44);
          emitFxEvent(state, 'quake', {
            x: h.x,
            y: h.y,
            intensity: 1.4,
            color: '#ff5a36',
            element: 'earth'
          });
          pushFloatingText(state, h.x, h.y - 26, '천지개벽!', '#ff5a36', 1.15);
          for (let j = 0; j < enemySnap.length; j++) {
            const e = enemySnap[j];
            if (e.dead) continue;
            if (Math.hypot(e.x - h.x, e.y - h.y) <= 130) {
              applyHardCC(e, 'stun', 0.7);
              applyDamage(state, e, hqDmg, {
                ignoreArmor: false,
                sourceTower: srcTower,
                sourceTowerTypeId: 'earth+fire+water',
                woodVeinResonant: Boolean(proj.woodVeinResonant),
                sourceType: 'proc',
                depth: 0
              });
            }
          }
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
      vulnPct: hazardEff.vulnPct || 0,
      vulnDuration: hazardEff.vulnDuration || 1.5,
      heavenQuakeCooldown: 0,
      stacks: 1,
      sourceTowerId: towerId,
      sourceTowerTypeId: towerTypeId || null
    });

    while (state.hazards.length > DATA.config.maxHazards) {
      state.hazards.shift();
    }
  }

  function resolveProjectileImpact(state, proj, primaryTarget) {
    const tower = getTowerById(state, proj.towerId);
    const syn = getCachedSynergies(state);
    const realm = getCurrentRealm(state);
    const baseProcMult = 1 + (state.globalMods.synergyProcDamagePct || 0);
    const fixedProcMult = baseProcMult * (1 + (realm.synergyBonus || 0));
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

    // 스냅샷: 분열 소환 쫄이 동일 타격/스플래시에 즉사하지 않도록 보호
    const enemySnap = state.enemies.slice();

    const primaryEl = (DATA.towers[proj.towerTypeId] && DATA.towers[proj.towerTypeId].primaryElement) ||
      (proj.elements && proj.elements[0]) || null;

    // 1) 주 타겟 직타 (또는 폭발)
    if (splashEff) {
      addRingVfx(state, impactX, impactY, splashEff.radius, proj.color, 0.3);
      const fireTier = hasEl('fire') ? syn.tiers.fire : 0;
      const fireCfg = fireTier >= 2 ? DATA.globalSynergies.fire.tiers[fireTier] : null;
      const splashBaseDmg = Math.round(baseDmg * (1 + (state.globalMods.areaDamagePct || 0)));
      let hitAny = false;

      for (let i = 0; i < enemySnap.length; i++) {
        const e = enemySnap[i];
        if (e.dead) continue;
        const d = Math.hypot(e.x - impactX, e.y - impactY);
        const isPrimary = primaryTarget && e.id === primaryTarget.id;
        if (!isPrimary && d > splashEff.radius) continue;

        hitAny = true;
        if (isPrimary || splashEff.spreadStatuses !== false) {
          applyStatusList(e, proj.effects, proj.towerId, proj.towerTypeId);
        }
        if (fireCfg) {
          const baseBurn = getScaledSynergyValue(fireCfg.burnTickDamage, state.currentWave);
          applyStatusEffect(e, {
            type: 'burn',
            tickDamage: Math.round(baseBurn * fixedProcMult),
            duration: fireCfg.burnDuration
          }, proj.towerId, proj.towerTypeId);
        }

        const dmg = isPrimary ? splashBaseDmg : Math.round(splashBaseDmg * splashEff.ratio);
        applyDamage(state, e, dmg, {
          ignoreArmor: false,
          sourceTower: tower,
          sourceTowerTypeId: proj.towerTypeId,
          woodVeinResonant: proj.woodVeinResonant,
          sourceType: isPrimary ? 'primary' : 'proc',
          depth: 0,
          isCrit: isCrit
        });
      }
      if (hitAny) {
        emitFxEvent(state, isCrit ? 'crit' : 'hit', {
          x: impactX,
          y: impactY,
          intensity: isCrit ? 1.2 : 0.8,
          color: isCrit ? '#fef08a' : proj.color,
          element: primaryEl
        });
      }
      if (isCrit) {
        pushFloatingText(state, impactX, impactY - 18, '치명 폭발!', '#fef08a', 1.0);
      }
    } else if (primaryTarget && !primaryTarget.dead) {
      applyStatusList(primaryTarget, proj.effects, proj.towerId, proj.towerTypeId);
      if (hasEl('fire') && syn.tiers.fire >= 2) {
        const fireCfg = DATA.globalSynergies.fire.tiers[syn.tiers.fire];
        const baseBurn = getScaledSynergyValue(fireCfg.burnTickDamage, state.currentWave);
        applyStatusEffect(primaryTarget, {
          type: 'burn',
          tickDamage: Math.round(baseBurn * fixedProcMult),
          duration: fireCfg.burnDuration
        }, proj.towerId, proj.towerTypeId);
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
        sourceTowerTypeId: proj.towerTypeId,
        woodVeinResonant: proj.woodVeinResonant,
        sourceType: 'primary',
        depth: 0,
        isCrit: isCrit,
        shieldDamageMult: proj.awakeningId === 'sword_slayer' ? 1.6 : 1
      });
      emitFxEvent(state, isCrit ? 'crit' : 'hit', {
        x: impactX,
        y: impactY,
        intensity: isCrit ? 1.15 : 0.7,
        color: isCrit ? '#fef08a' : proj.color,
        element: primaryEl
      });
      if (isCrit) {
        pushFloatingText(state, primaryTarget.x, primaryTarget.y - 18, singleDmg + '!', '#fef08a', 0.95);
      }
    }

    // 1-B) [신화 각성] 만검강림(5타 광역 검우) & 절대영도(4타 85px 빙결+쇄빙)
    if (proj.awakeningId === 'sword_rain' && tower) {
      tower.awakenHitCounter = (tower.awakenHitCounter || 0) + 1;
      if (tower.awakenHitCounter >= 5) {
        tower.awakenHitCounter = 0;
        const rainRange = proj.towerRange || DATA.towers[proj.towerTypeId].range || 190;
        const candidates = [];
        for (let i = 0; i < enemySnap.length; i++) {
          const e = enemySnap[i];
          if (e.dead) continue;
          if (Math.hypot(e.x - tower.x, e.y - tower.y) <= rainRange) {
            candidates.push(e);
          }
        }
        candidates.sort(function (a, b) {
          return b.progress - a.progress;
        });
        const rainLimit = Math.min(6, candidates.length);
        const rainDmg = Math.max(1, Math.round(proj.damage * 1.1));
        const rainShred = 10 + (state.globalMods.armorShredFlat || 0) + (proj.earthVeinShredBonus || 0);
        if (rainLimit > 0) {
          addRingVfx(state, tower.x, tower.y, Math.min(140, rainRange), '#2dd4bf', 0.36);
          pushFloatingText(state, tower.x, tower.y - 24, '만검강림!', '#2dd4bf', 1.05);
          emitFxEvent(state, 'crit', {
            x: tower.x,
            y: tower.y,
            intensity: 1.05,
            color: '#2dd4bf',
            element: 'metal'
          });
          for (let i = 0; i < rainLimit; i++) {
            const e = candidates[i];
            if (e.dead) continue;
            applyStatusEffect(e, {
              type: 'armorShred',
              amount: rainShred,
              duration: 4.0
            }, proj.towerId, proj.towerTypeId);
            addBeamVfx(state, tower.x, tower.y, e.x, e.y, '#2dd4bf', 2.8, 0.28);
            applyDamage(state, e, rainDmg, {
              ignoreArmor: false,
              sourceTower: tower,
              sourceTowerTypeId: proj.towerTypeId,
              woodVeinResonant: proj.woodVeinResonant,
              sourceType: 'proc',
              depth: 0
            });
          }
        }
      }
    } else if (proj.awakeningId === 'absolute_zero' && tower) {
      tower.awakenHitCounter = (tower.awakenHitCounter || 0) + 1;
      if (tower.awakenHitCounter >= 4) {
        tower.awakenHitCounter = 0;
        const azDmg = Math.max(1, Math.round((140 + Math.max(0, state.currentWave || 0) * 18) * (1 + (realm.synergyBonus || 0))));
        addFreezeVfx(state, impactX, impactY, 85);
        addRingVfx(state, impactX, impactY, 85, '#60a5fa', 0.42);
        emitFxEvent(state, 'freeze', {
          x: impactX,
          y: impactY,
          intensity: 1.25,
          color: '#60a5fa',
          element: 'water'
        });
        pushFloatingText(state, impactX, impactY - 26, '절대영도!', '#93c5fd', 1.1);
        for (let i = 0; i < enemySnap.length; i++) {
          const e = enemySnap[i];
          if (e.dead) continue;
          if (Math.hypot(e.x - impactX, e.y - impactY) <= 85) {
            applyHardCC(e, 'freeze', 1.0);
            // 보스 CC 면역 중에도 쇄빙 방무 피해 정상 적용 (타워 귀속)
            applyDamage(state, e, azDmg, {
              ignoreArmor: true,
              sourceTower: tower,
              sourceTowerTypeId: proj.towerTypeId,
              woodVeinResonant: proj.woodVeinResonant,
              sourceType: 'proc',
              depth: 0
            });
          }
        }
      }
    }

    // 2) 용암 / 혼원지옥 장판 생성 (heaven_quake 3스택 대지진 연동)
    if (hazardEff) {
      spawnOrRefreshHazard(state, impactX, impactY, hazardEff, proj.towerId, proj.towerTypeId, proj);
    }

    // 3) 태극빙뢰 고유 연쇄 빙뢰 (applyStatusList 호출 전 기존 둔화 여부 wasSlowed 먼저 캡처)
    if (chainEff) {
      const targets = [];
      for (let i = 0; i < enemySnap.length; i++) {
        const e = enemySnap[i];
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
      if (limit > 0) {
        emitFxEvent(state, 'lightning', {
          x: impactX,
          y: impactY,
          intensity: 1.0,
          color: '#93c5fd',
          element: 'water'
        });
      }
      for (let i = 0; i < limit; i++) {
        const e = targets[i].enemy;
        if (e.dead) continue;
        const wasSlowed = Boolean(e.statuses.slow);
        applyStatusList(e, proj.effects, proj.towerId, proj.towerTypeId);
        if (proj.awakeningId === 'thunder_prison') {
          applyStatusEffect(e, {
            type: 'vulnerable',
            pct: 0.12,
            duration: 2.5
          }, proj.towerId, proj.towerTypeId);
        }
        let chainDmg = Math.round(baseDmg * chainEff.ratio);
        if (chainEff.bonusVsSlowed && wasSlowed) {
          chainDmg = Math.round(chainDmg * (1 + chainEff.bonusVsSlowed));
        }
        addBeamVfx(state, prevX, prevY, e.x, e.y, '#93c5fd', 3, 0.25);
        applyDamage(state, e, chainDmg, {
          ignoreArmor: false,
          sourceTower: tower,
          sourceTowerTypeId: proj.towerTypeId,
          woodVeinResonant: proj.woodVeinResonant,
          sourceType: 'proc',
          depth: 0
        });
        prevX = e.x;
        prevY = e.y;
      }
    }

    // 4) [전역 시너지] 금(2/4) 검기 연쇄 — 비율 시너지(proj.damage 경지 배율 상속, 이중 곱셈 방지)
    if (isCrit && hasEl('metal') && syn.tiers.metal >= 2) {
      const cfg = DATA.globalSynergies.metal.tiers[syn.tiers.metal];
      const candidates = [];
      for (let i = 0; i < enemySnap.length; i++) {
        const e = enemySnap[i];
        if (e.dead || (primaryTarget && e.id === primaryTarget.id)) continue;
        const d = Math.hypot(e.x - impactX, e.y - impactY);
        if (d <= cfg.chainRadius) candidates.push({ enemy: e, dist: d });
      }
      candidates.sort(function (a, b) {
        return a.dist - b.dist;
      });
      const count = Math.min(cfg.chainCount, candidates.length);
      const slashDmg = Math.round(proj.damage * cfg.chainDamageRatio * baseProcMult);
      for (let i = 0; i < count; i++) {
        const e = candidates[i].enemy;
        if (e.dead) continue;
        addBeamVfx(state, impactX, impactY, e.x, e.y, '#fef08a', 3.2, 0.26);
        applyDamage(state, e, slashDmg, {
          ignoreArmor: false,
          sourceTower: tower,
          sourceSynergyId: 'metal',
          sourceType: 'proc',
          depth: 0
        });
      }
      if (count > 0) {
        pushFloatingText(state, impactX, impactY - 26, '검기!', '#fef08a', 0.9);
      }
    }

    // 5) [전역 시너지] 수(2/4) 빙결 (고정 피해 시너지: fixedProcMult 적용)
    if (hasEl('water') && syn.tiers.water >= 2 && primaryTarget && !primaryTarget.dead && primaryTarget.statuses.slow) {
      const cfg = DATA.globalSynergies.water.tiers[syn.tiers.water];
      primaryTarget.waterHitCounter = (primaryTarget.waterHitCounter || 0) + 1;
      if (primaryTarget.waterHitCounter >= cfg.hitsNeeded) {
        primaryTarget.waterHitCounter = 0;
        const frozen = applyHardCC(primaryTarget, 'freeze', cfg.freezeDuration);
        const baseShatter = getScaledSynergyValue(cfg.shatterDamage, state.currentWave);
        const shatterDmg = Math.round(baseShatter * fixedProcMult);
        addFreezeVfx(state, primaryTarget.x, primaryTarget.y, primaryTarget.radius + 10);
        emitFxEvent(state, 'freeze', {
          x: primaryTarget.x,
          y: primaryTarget.y,
          intensity: frozen ? 1.1 : 0.9,
          color: '#93c5fd',
          element: 'water'
        });
        pushFloatingText(state, primaryTarget.x, primaryTarget.y - 22, frozen ? '빙결!' : '쇄빙!', '#93c5fd', 0.95);
        applyDamage(state, primaryTarget, shatterDmg, {
          ignoreArmor: true,
          sourceTower: tower,
          sourceSynergyId: 'water',
          sourceType: 'proc',
          depth: 0
        });
      }
    }

    // 6) [전역 시너지] 토(2/4/6) 지진 충격파 (비율 시너지 baseProcMult + 토맥·파갑진 보너스 연동)
    if (hasEl('earth') && syn.tiers.earth >= 2 && tower) {
      const cfg = DATA.globalSynergies.earth.tiers[syn.tiers.earth];
      tower.earthQuakeCounter = (tower.earthQuakeCounter || 0) + 1;
      if (tower.earthQuakeCounter >= cfg.everyNthShot) {
        tower.earthQuakeCounter = 0;
        const quakeRadius = Math.round(cfg.quakeRadius * (1 + (proj.earthVeinAreaPct || 0)));
        const shredAmount = cfg.shredAmount + (proj.earthVeinShredBonus || 0) + (state.globalMods.armorShredFlat || 0);
        addQuakeVfx(state, impactX, impactY, quakeRadius);
        emitFxEvent(state, 'quake', {
          x: impactX,
          y: impactY,
          intensity: syn.tiers.earth >= 6 ? 1.35 : (syn.tiers.earth >= 4 ? 1.2 : 0.95),
          color: '#d6a46c',
          element: 'earth'
        });
        pushFloatingText(state, impactX, impactY - 24, '지진!', '#d6a46c', 0.95);
        const quakeDmg = cfg.damageRatio > 0 ? Math.round(proj.damage * cfg.damageRatio * baseProcMult) : 0;

        for (let i = 0; i < enemySnap.length; i++) {
          const e = enemySnap[i];
          if (e.dead) continue;
          if (Math.hypot(e.x - impactX, e.y - impactY) > quakeRadius) continue;
          applyStatusEffect(e, { type: 'armorShred', amount: shredAmount, duration: cfg.shredDuration }, proj.towerId, proj.towerTypeId);
          applyHardCC(e, 'stun', cfg.stunDuration);
          if (quakeDmg > 0) {
            applyDamage(state, e, quakeDmg, {
              ignoreArmor: false,
              sourceTower: tower,
              sourceSynergyId: 'earth',
              sourceType: 'proc',
              depth: 0
            });
          }
        }
      }
    }

    // 7) [전역 시너지] 오행조화(5) — 고정 피해 시너지 (fixedProcMult 적용, sourceSynergyId: 'harmony')
    if (syn.tiers.harmony >= 5) {
      const cfg = DATA.globalSynergies.harmony.tiers[5];
      if (Math.random() < cfg.procChance) {
        const baseBolt = getScaledSynergyValue(cfg.damage, state.currentWave);
        const boltDmg = Math.round(baseBolt * fixedProcMult);
        addLightningVfx(state, impactX, impactY, cfg.radius, '#c084fc');
        emitFxEvent(state, 'lightning', {
          x: impactX,
          y: impactY,
          intensity: 1.25,
          color: '#c084fc',
          element: 'harmony'
        });
        pushFloatingText(state, impactX, impactY - 28, '오행 낙뢰!', '#e9d5ff', 1.05);
        for (let i = 0; i < enemySnap.length; i++) {
          const e = enemySnap[i];
          if (e.dead) continue;
          if (Math.hypot(e.x - impactX, e.y - impactY) <= cfg.radius) {
            applyDamage(state, e, boltDmg, {
              ignoreArmor: true,
              sourceTower: tower,
              sourceSynergyId: 'harmony',
              sourceType: 'proc',
              depth: 0
            });
          }
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
   * 16. 프레임 업데이트 루프 (서브스텝 단위 dt — 오라 선행 갱신)
   * ------------------------------------------------------------------------ */
  function updateSpawnQueue(state, dt) {
    state.waveElapsed += dt;
    while (state.spawnQueue.length > 0 && state.spawnQueue[0].time <= state.waveElapsed) {
      const next = state.spawnQueue.shift();
      spawnEnemy(state, next.enemyId);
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
      if (h.heavenQuakeCooldown > 0) {
        h.heavenQuakeCooldown = Math.max(0, h.heavenQuakeCooldown - dt);
      }

      if (h.tickTimer <= 0) {
        h.tickTimer += h.tickInterval;
        const srcTower = getTowerById(state, h.sourceTowerId);
        const stackMult = 1 + ((h.stacks || 1) - 1) * stackStep;
        const tickDmg = Math.max(1, Math.round(h.tickDamage * stackMult));
        const enemySnap = state.enemies.slice();

        for (let j = 0; j < enemySnap.length; j++) {
          const e = enemySnap[j];
          if (e.dead) continue;
          if (Math.hypot(e.x - h.x, e.y - h.y) <= h.radius + e.radius * 0.4) {
            if (h.armorShredAmount > 0) {
              applyStatusEffect(e, { type: 'armorShred', amount: h.armorShredAmount, duration: h.armorShredDuration }, h.sourceTowerId, h.sourceTowerTypeId);
            }
            if (h.slowRatio > 0) {
              applyStatusEffect(e, { type: 'slow', ratio: h.slowRatio, duration: h.slowDuration }, h.sourceTowerId, h.sourceTowerTypeId);
            }
            if (h.vulnPct > 0) {
              applyStatusEffect(e, { type: 'vulnerable', pct: h.vulnPct, duration: h.vulnDuration || 1.5 }, h.sourceTowerId, h.sourceTowerTypeId);
            }
            applyDamage(state, e, tickDmg, {
              ignoreArmor: false,
              sourceTower: srcTower,
              sourceTowerTypeId: h.sourceTowerTypeId || (srcTower ? srcTower.typeId : null),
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
    const pathData = getPathData(state.mapId);
    const enemySnap = state.enemies.slice();

    for (let i = 0; i < enemySnap.length; i++) {
      const e = enemySnap[i];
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
            sourceTowerTypeId: ps.sourceTowerTypeId || (srcTower ? srcTower.typeId : null),
            sourceType: 'dot',
            depth: 0
          });
        }
        if (ps.remaining <= 0 && !e.dead) {
          delete e.statuses.poison;
        }
      }
      if (e.dead) continue;

      // 2) 화상 틱 (P1-3: 화 시너지 피해로 귀속)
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
            sourceSynergyId: 'fire',
            sourceType: 'dot',
            depth: 0
          });
        }
        if (bs.remaining <= 0 && !e.dead) {
          delete e.statuses.burn;
        }
      }
      if (e.dead) continue;

      // 3) 둔화 / 방깎 / 취약 / 빙결 / 경직 만료
      if (e.statuses.slow) {
        e.statuses.slow.remaining -= dt;
        if (e.statuses.slow.remaining <= 0) delete e.statuses.slow;
      }
      if (e.statuses.armorShred) {
        e.statuses.armorShred.remaining -= dt;
        if (e.statuses.armorShred.remaining <= 0) delete e.statuses.armorShred;
      }
      if (e.statuses.vulnerable) {
        e.statuses.vulnerable.remaining -= dt;
        if (e.statuses.vulnerable.remaining <= 0) delete e.statuses.vulnerable;
      }
      if (e.statuses.freeze) {
        e.statuses.freeze.remaining -= dt;
        if (e.statuses.freeze.remaining <= 0) delete e.statuses.freeze;
      }
      if (e.statuses.stun) {
        e.statuses.stun.remaining -= dt;
        if (e.statuses.stun.remaining <= 0) delete e.statuses.stun;
      }

      // 4) 초당 재생 (float 누적, [재생] 칭호 HP<=50% 시 2배, 독 적용 시 기본 60% · 고독침식 85% 억제)
      if (e.regenPerSec > 0 && e.hp < e.maxHp) {
        let regenRate = e.regenPerSec;
        if (e.hasRegenAffix && e.hp <= e.maxHp * DATA.bossAffixes.regen.lowHpThreshold) {
          regenRate *= DATA.bossAffixes.regen.lowHpMult;
        }
        const poisonRed = e.statuses.poison
          ? Math.max(DATA.config.poisonRegenReduction, e.statuses.poison.regenReduction || 0)
          : 0;
        const regenFactor = 1 - poisonRed;
        e.hp = Math.min(e.maxHp, e.hp + regenRate * regenFactor * dt);
      }

      // 5) [질풍] 돌진 타이머 갱신 (5.5s 초기 -> 0.8s 예고 -> 1.5s 돌진 -> 6.0s 쿨)
      if (e.affixes && e.affixes.indexOf('dash') !== -1) {
        const dashCfg = DATA.bossAffixes.dash;
        if (e.dashActiveTimer > 0) {
          e.dashActiveTimer = Math.max(0, e.dashActiveTimer - dt);
          if (e.dashActiveTimer === 0) {
            e.dashCooldown = dashCfg.cooldown;
          }
        } else if (e.dashTelegraphTimer > 0) {
          e.dashTelegraphTimer = Math.max(0, e.dashTelegraphTimer - dt);
          if (e.dashTelegraphTimer === 0) {
            e.dashActiveTimer = dashCfg.activeDuration;
            addRingVfx(state, e.x, e.y, e.radius + 22, '#38bdf8', 0.34);
            pushFloatingText(state, e.x, e.y - 24, '질풍 돌진!', '#38bdf8', 1.0);
          }
        } else {
          e.dashCooldown = Math.max(0, (e.dashCooldown || 0) - dt);
          if (e.dashCooldown === 0) {
            e.dashTelegraphTimer = dashCfg.telegraphDuration;
          }
        }
      }

      // 6) 이동 (빙결·경직 중 정지, 질풍 돌진 중 둔화 무시 + ×1.45, 예고 중 정상 이동)
      const immobilized = Boolean(e.statuses.freeze || e.statuses.stun);
      if (!immobilized) {
        let speed;
        if (e.dashActiveTimer > 0) {
          speed = e.speed * DATA.bossAffixes.dash.speedMult;
        } else {
          const rawSlow = e.statuses.slow ? e.statuses.slow.ratio : 0;
          const effectiveSlow = rawSlow * (1 - (e.slowResist || 0));
          speed = e.speed * (1 - effectiveSlow);
        }
        e.progress += speed * dt;
        const pos = positionAtDistance(e.progress, state.mapId);
        e.x = pos.x;
        e.y = pos.y;
      }

      // 7) 출구 도달 (최종보스/무한보스 유출 시 남은 생명과 무관하게 즉시 패배! P1-3: lives=0 직전 livesLost 캡처)
      if (e.progress >= pathData.totalLength) {
        e.dead = true;
        e.reachedExit = true;
        const prevLives = state.lives;
        if (e.instantDefeatOnLeak) {
          const livesLost = prevLives;
          if (state.combatStats) {
            state.combatStats.lastLeak = {
              wave: state.currentWave,
              enemyId: e.typeId,
              enemyName: e.name,
              affixes: e.affixes ? e.affixes.slice() : [],
              curseId: state.difficulty === 'hard' ? (state.activeCurse || null) : null,
              livesLost: livesLost,
              instantDefeat: true
            };
          }
          state.lives = 0;
          state.defeatReason = 'boss_leaked';
          state.phase = 'gameover';
          state.selectedShopSlot = null;
          clearTowerAuraDebuffs(state);
          emitFxEvent(state, 'leak', {
            x: e.x,
            y: e.y,
            intensity: 1.5,
            color: '#f43f5e',
            element: null
          });
          emitFxEvent(state, 'defeat', {
            x: e.x,
            y: e.y,
            intensity: 1.5,
            color: '#f43f5e',
            element: null
          });
          showToast(state, e.name + ' 돌파! 수련처가 함락되었습니다.', 5.0);
          return;
        }
        const livesLost = Math.min(prevLives, e.livesCost);
        state.lives = Math.max(0, prevLives - e.livesCost);
        if (state.combatStats) {
          state.combatStats.lastLeak = {
            wave: state.currentWave,
            enemyId: e.typeId,
            enemyName: e.name,
            affixes: e.affixes ? e.affixes.slice() : [],
            curseId: state.difficulty === 'hard' ? (state.activeCurse || null) : null,
            livesLost: livesLost,
            instantDefeat: false
          };
        }
        emitFxEvent(state, 'leak', {
          x: e.x,
          y: e.y,
          intensity: e.isMidBoss ? 1.3 : 1.0,
          color: '#f43f5e',
          element: null
        });
        pushFloatingText(state, e.x - 16, e.y - 12, '-' + e.livesCost + ' 생명', '#f43f5e', 1.05);
        if (state.lives <= 0) {
          state.defeatReason = 'lives_zero';
          state.phase = 'gameover';
          state.selectedShopSlot = null;
          clearTowerAuraDebuffs(state);
          emitFxEvent(state, 'defeat', {
            x: e.x,
            y: e.y,
            intensity: 1.3,
            color: '#f43f5e',
            element: null
          });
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

    clearTowerAuraDebuffs(state);

    if (state.lives <= 0) {
      state.phase = 'gameover';
      let hasDefeat = false;
      for (let i = 0; i < state.fxEvents.length; i++) {
        if (state.fxEvents[i].type === 'defeat') {
          hasDefeat = true;
          break;
        }
      }
      if (!hasDefeat) {
        const pd = getPathData(state.mapId);
        emitFxEvent(state, 'defeat', {
          x: pd ? pd.width * 0.5 : 480,
          y: pd ? pd.height * 0.5 : 270,
          intensity: 1.3,
          color: '#f43f5e',
          element: null
        });
      }
      return;
    }

    const waveDef = state.activeWaveDef || getWaveDef(state.currentWave);
    const baseClearBonus = getWaveClearBonus(waveDef, state.difficulty);
    const bonus = baseClearBonus + (state.globalMods.waveGoldBonus || 0);
    state.gold += bonus;
    state.projectiles = [];
    state.hazards = [];

    // P1 #4: 14파→15파 계약 보상이 victory 전이 전에 반드시 먼저 정산되도록 고정
    const contractSummary = settleNextWaveContract(state);

    // 매 웨이브 종료 시 잠금 슬롯 유지 + 상점 자동 갱신 + 무료 진법 이전 횟수 리필
    state.freeMovesRemaining = (DATA.config.baseFreeMovesPerWave || 1) + (state.globalMods.bonusFreeMoves || 0);
    refreshShop(state, true, true);

    if (!state.endlessMode && state.currentWave === DATA.config.storyWaves) {
      // P1-4: victory 전이 직전 대승 해금 + 신화 상한 +1 해방
      state.endlessUnlocked = true;
      const prevMaxMythics = getMaxMythics(state);
      state.endlessMythicBonus = (state.endlessMythicBonus || 0) + 1;
      const nextMaxMythics = getMaxMythics(state);
      const unlockNotice = nextMaxMythics > prevMaxMythics
        ? '★ 대승(Lv.6+) 경지 해금 · 신화 상한 ' + prevMaxMythics + '→' + nextMaxMythics + '기 확장!'
        : '★ 대승(Lv.6+) 경지 해금 · 신화 상한 +1 확장!';
      state.lastUnlockNotice = unlockNotice;

      state.phase = 'victory';
      state.selectedShopSlot = null;
      const pd = getPathData(state.mapId);
      emitFxEvent(state, 'victory', {
        x: pd ? pd.width * 0.5 : 480,
        y: pd ? pd.height * 0.5 : 270,
        intensity: 1.5,
        color: '#fef08a',
        element: null
      });
      const msg = contractSummary
        ? '태고 마존 격파! ' + contractSummary + ' · ' + unlockNotice
        : '태고 마존 격파! ' + unlockNotice;
      showToast(state, msg, 5.2);
      return;
    }

    const isRelicWave = !state.endlessMode
      ? DATA.config.relicWaveNumbers.indexOf(state.currentWave) !== -1
      : ((state.currentWave - DATA.config.storyWaves) % DATA.config.endlessBossInterval === 0);

    let endlessUnlockText = '';
    // 무한 보스 격파 직후: 다음 무한 보스 칭호 선추첨 + 신화 상한(max 4) 또는 배치 상한(+1, max +4) 해방 (openRelicModal 직전)
    if (state.endlessMode && isRelicWave) {
      ensureEndlessBossSchedule(state, state.currentWave + DATA.config.endlessBossInterval);
      const curMaxMythics = getMaxMythics(state);
      if (curMaxMythics < 4) {
        state.endlessMythicBonus = (state.endlessMythicBonus || 0) + 1;
        const newMaxMythics = getMaxMythics(state);
        endlessUnlockText = newMaxMythics > curMaxMythics
          ? '★ ' + state.currentWave + '파 무한 보스 격파: 신화 상한 ' + curMaxMythics + '→' + newMaxMythics + '기 해방!'
          : '★ ' + state.currentWave + '파 무한 보스 격파: 신화 상한 +1 해방!';
        state.lastUnlockNotice = endlessUnlockText;
      } else if ((state.endlessMaxTowersBonus || 0) < 4) {
        const prevMaxTowers = getMaxTowers(state);
        state.endlessMaxTowersBonus = Math.min(4, (state.endlessMaxTowersBonus || 0) + 1);
        const newMaxTowers = getMaxTowers(state);
        endlessUnlockText = '★ ' + state.currentWave + '파 무한 보스 격파: 배치 상한 ' + prevMaxTowers + '→' + newMaxTowers + '기 확장!';
        state.lastUnlockNotice = endlessUnlockText;
      }
      state.pendingUnlockBanner = endlessUnlockText;
    }

    const suffix = contractSummary ? ' · ' + contractSummary : '';
    const unlockSuffix = endlessUnlockText ? ' · ' + endlessUnlockText : '';

    if (isRelicWave) {
      showToast(state, state.currentWave + '파 돌파! (+' + bonus + ' 영석' + suffix + unlockSuffix + ' · 기연 유물 선택)', 4.0);
      openRelicModal(state, false);
      return;
    }

    // 비-기연 웨이브(2파~14파 & 무한): 돌발 기연·심마 이벤트 25% 확률 (4파 연속 미발생 시 확정)
    if (state.currentWave >= 2) {
      state.wavesSinceLastEvent = (state.wavesSinceLastEvent || 0) + 1;
      const pityHit = state.wavesSinceLastEvent >= (DATA.config.unexpectedEventPityWaves || 4);
      const rollHit = Math.random() < (DATA.config.unexpectedEventChance || 0.25);
      if (pityHit || rollHit) {
        state.wavesSinceLastEvent = 0;
        if (openEventModal(state)) {
          showToast(state, state.currentWave + '파 돌파! (+' + bonus + ' 영석' + suffix + ' · 돌발 기연 출현!)', 3.4);
          return;
        }
      }
    }

    state.phase = 'ready';
    showToast(state, state.currentWave + '파 돌파! (+' + bonus + ' 영석' + suffix + ' · 상점 갱신)', 2.8);
  }

  function stepSimulation(state, dt) {
    updateVisuals(state, dt);
    if (state.phase !== 'wave' || state.paused || state.codexOpen) return;

    // P1-2: applyDamage O(1) 시너지 캐시 갱신 (state 비오염, 예외 시에도 반드시 해제)
    simSynergyCacheState = state;
    simSynergyCache = getActiveSynergies(state);
    try {
      updateSpawnQueue(state, dt);
      // [위압] 오라는 updateTowers보다 먼저 갱신해 즉시 공속 ×0.7 반영
      updateBossAuras(state);
      updateTowers(state, dt);
      updateProjectiles(state, dt);
      updateHazards(state, dt);
      updateEnemyStatusesAndMovement(state, dt);
      cleanupEnemies(state);

      if (state.phase === 'wave') {
        checkWaveComplete(state);
      }
    } finally {
      invalidateSimSynergyCache();
    }
  }

  const EngineAPI = {
    getPathData: getPathData,
    positionAtDistance: positionAtDistance,
    cellToCenter: cellToCenter,
    getCanonicalTowerId: getCanonicalTowerId,
    getRealmInfo: getRealmInfo,
    getCurrentRealm: getCurrentRealm,
    getNextRealmInfo: getNextRealmInfo,
    getNextRealmCost: getNextRealmCost,
    canBreakthroughRealm: canBreakthroughRealm,
    breakthroughRealm: breakthroughRealm,
    getMaxTowers: getMaxTowers,
    getMaxMythics: getMaxMythics,
    countMythicsOnBoard: countMythicsOnBoard,
    rollSpiritVeins: rollSpiritVeins,
    getSpiritVeinAt: getSpiritVeinAt,
    isTowerResonantWithVein: isTowerResonantWithVein,
    getTowerVeinBonus: getTowerVeinBonus,
    getUpcomingBossPreview: getUpcomingBossPreview,
    getDifficultyPreset: getDifficultyPreset,
    setDifficulty: setDifficulty,
    setMap: setMap,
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
    getMythicAwakeningOptions: getMythicAwakeningOptions,
    awakenTower: awakenTower,
    getMythicRefineInfo: getMythicRefineInfo,
    refineMythicTower: refineMythicTower,
    getMoveTowerCost: getMoveTowerCost,
    canMoveTower: canMoveTower,
    moveTower: moveTower,
    rerollRelicChoices: rerollRelicChoices,
    applyRelicChoice: applyRelicChoice,
    openEventModal: openEventModal,
    resolveUnexpectedEvent: resolveUnexpectedEvent,
    settleNextWaveContract: settleNextWaveContract,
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
    applyDamage: applyDamage,
    updateBossAuras: updateBossAuras,
    pushVfx: pushVfx,
    pushFloatingText: pushFloatingText,
    drainFxEvents: drainFxEvents
  };

  // 구형 render.js 하위 호환용 PATH 동적 게터 (Art Team 갱신 전에도 크래시 0건 보장)
  Object.defineProperty(EngineAPI, 'PATH', {
    get: function () {
      return getPathData(activeMapId);
    },
    enumerable: true
  });

  window.GameEngine = EngineAPI;
})();
