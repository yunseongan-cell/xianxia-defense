/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.6.0 — 수묵 선협 캔버스 렌더러 (window.GameRender)
 * --------------------------------------------------------------------------
 * - state 절대 수정 금지 (100% 읽기 전용 · 비결정론 난수 호출 0건)
 * - 오프스크린 캔버스 캐싱(mapId/DPR 키): 수묵 산수 배경 · 한지 결 · 돌길 경로 60fps 보장
 * - 동적 맵(구곡 계곡 / 태극 회오리 중앙 수련처 태극진 핵) + 외곽 오행 영맥 주속성 공명/비공명 연출
 * - Tier 1 오행 문양 · Tier 2 이중 합진 · Tier 3 신화 5종 2D 아트(만독청림 포함) + 10각성 오라 · 제련 별
 * - 요수 11종 실루엣 + 보스 칭호 5종 + 취약 표식 + 준비 단계 진법 이전 호버 프리뷰
 * - 로컬 타격감(feelState): 결정론적 셰이크 · 수묵 충격파 · 타워 반동(lastTargetX/Y) · 보스 피격 플래시
 * ========================================================================== */

(function () {
  'use strict';

  const DATA = window.GAME_DATA;
  const Engine = window.GameEngine;

  let canvas = null;
  let ctx = null;
  let currentDpr = 1;

  // 오프스크린 정적 전장 캐시 (mapId / DPR 변경 시에만 재생성)
  let bgCacheCanvas = null;
  let bgCacheMapId = null;
  let bgCacheDpr = 0;

  const FONT_SANS = '"Pretendard", "Noto Sans KR", -apple-system, BlinkMacSystemFont, sans-serif';
  const FONT_SERIF = '"Noto Serif KR", "Batang", "Songti SC", "Pretendard", serif';

  // v0.4.2~v0.6.0 로컬 타격감 상태 (state 절대 불변 · 전용 LCG · 프레임 독립 감쇠)
  const FEEL_MAX_AMP = 7.0;
  const FEEL_MAX_EFFECTS = 24;
  const TOWER_RECOIL_DURATION = 0.11;
  const TOWER_RECOIL_MAX_PX = 3.8;
  const ENEMY_FLASH_DURATION = 0.065;
  const MAX_PENDING_HIT_POINTS = 24;

  const feelState = {
    lastNowSec: 0,
    shakeAmp: 0,
    shakeTimer: 0,
    shakeDuration: 0,
    shakeSeed: 0x9e3779b9,
    vignetteAlpha: 0,
    vignetteTimer: 0,
    vignetteDuration: 0,
    vignetteColor: '#fef08a',
    effects: [],
    pendingHitPoints: [],
    towerAnim: new Map(),
    enemyAnim: new Map()
  };

  function nextFeelRand() {
    feelState.shakeSeed = (Math.imul(feelState.shakeSeed, 1664525) + 1013904223) >>> 0;
    return feelState.shakeSeed / 4294967296;
  }

  function resetFeel() {
    feelState.lastNowSec = 0;
    feelState.shakeAmp = 0;
    feelState.shakeTimer = 0;
    feelState.shakeDuration = 0;
    feelState.vignetteAlpha = 0;
    feelState.vignetteTimer = 0;
    feelState.vignetteDuration = 0;
    feelState.vignetteColor = '#fef08a';
    feelState.effects.length = 0;
    feelState.pendingHitPoints.length = 0;
    feelState.towerAnim.clear();
    feelState.enemyAnim.clear();
  }

  function triggerShake(amp, duration) {
    if (amp <= 0 || duration <= 0) return;
    const clampedAmp = Math.min(FEEL_MAX_AMP, amp);
    const curProgress = feelState.shakeDuration > 0
      ? Math.max(0, Math.min(1, feelState.shakeTimer / feelState.shakeDuration))
      : 0;
    const curEffective = feelState.shakeAmp * curProgress;
    if (clampedAmp >= curEffective) {
      feelState.shakeAmp = clampedAmp;
      feelState.shakeTimer = Math.max(feelState.shakeTimer, duration);
      feelState.shakeDuration = Math.max(feelState.shakeTimer, duration);
      nextFeelRand();
    }
  }

  function triggerVignette(color, alpha, duration) {
    if (alpha <= 0 || duration <= 0) return;
    const clampedAlpha = Math.min(0.2, alpha);
    const curProgress = feelState.vignetteDuration > 0
      ? Math.max(0, Math.min(1, feelState.vignetteTimer / feelState.vignetteDuration))
      : 0;
    const curEffective = feelState.vignetteAlpha * curProgress;
    if (clampedAlpha >= curEffective) {
      feelState.vignetteColor = color || '#fef08a';
      feelState.vignetteAlpha = clampedAlpha;
      feelState.vignetteTimer = duration;
      feelState.vignetteDuration = duration;
    }
  }

  function pushFeelEffect(effect) {
    while (feelState.effects.length >= FEEL_MAX_EFFECTS) {
      feelState.effects.shift();
    }
    feelState.effects.push(effect);
  }

  function pushFeelEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return;
    const W = DATA && DATA.map ? DATA.map.width : 960;
    const H = DATA && DATA.map ? DATA.map.height : 540;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev || !ev.type) continue;
      const type = ev.type;
      const hasPos = typeof ev.x === 'number' && typeof ev.y === 'number' && (ev.x !== 0 || ev.y !== 0);
      const fxX = hasPos ? ev.x : W * 0.5;
      const fxY = hasPos ? ev.y : H * 0.5;
      const color = ev.color || null;

      // 직타(hit / crit) 좌표는 로컬 피격 플래시 큐에 기록 (DoT 미세틱은 fxEvent 미발행 -> 스트로브 0건)
      if ((type === 'hit' || type === 'crit') && hasPos) {
        if (feelState.pendingHitPoints.length >= MAX_PENDING_HIT_POINTS) {
          feelState.pendingHitPoints.shift();
        }
        feelState.pendingHitPoints.push({ x: fxX, y: fxY });
      }

      // hit / kill: 멀미 방지를 위해 셰이크 절대 0px
      if (type === 'hit' || type === 'kill') {
        continue;
      }

      if (type === 'bossKill') {
        triggerShake(6.5, 0.36);
        triggerVignette('#fef08a', 0.2, 0.35);
        pushFeelEffect({
          kind: 'bossWave',
          x: fxX,
          y: fxY,
          color: '#fef08a',
          accent: '#f43f5e',
          age: 0,
          duration: 0.44,
          maxRadius: 112,
          angleOffset: nextFeelRand() * Math.PI * 2
        });
      } else if (type === 'mythicFuse') {
        triggerShake(5.0, 0.28);
        triggerVignette('#fef08a', 0.18, 0.30);
        pushFeelEffect({
          kind: 'inkBurst',
          x: fxX,
          y: fxY,
          color: '#fef08a',
          accent: '#2dd4bf',
          age: 0,
          duration: 0.38,
          maxRadius: 96,
          angleOffset: nextFeelRand() * Math.PI * 2
        });
      } else if (type === 'leak') {
        triggerShake(4.5, 0.24);
        triggerVignette('#f43f5e', 0.2, 0.25);
        pushFeelEffect({
          kind: 'leakPulse',
          x: fxX,
          y: fxY,
          color: '#f43f5e',
          accent: '#fda4af',
          age: 0,
          duration: 0.26,
          maxRadius: 62,
          angleOffset: 0
        });
      } else if (type === 'bossSpawn') {
        triggerShake(4.0, 0.26);
        triggerVignette('#f43f5e', 0.19, 0.35);
        pushFeelEffect({
          kind: 'bossWave',
          x: fxX,
          y: fxY,
          color: '#f43f5e',
          accent: '#fef08a',
          age: 0,
          duration: 0.42,
          maxRadius: 98,
          angleOffset: nextFeelRand() * Math.PI * 2
        });
      } else if (type === 'breakthrough') {
        triggerShake(3.5, 0.22);
        triggerVignette('#2dd4bf', 0.17, 0.30);
        pushFeelEffect({
          kind: 'inkBurst',
          x: fxX,
          y: fxY,
          color: '#fef08a',
          accent: '#2dd4bf',
          age: 0,
          duration: 0.40,
          maxRadius: 108,
          angleOffset: nextFeelRand() * Math.PI * 2
        });
      } else if (type === 'quake') {
        triggerShake(2.2, 0.12);
      } else if (type === 'crit') {
        triggerShake(1.6, 0.09);
        pushFeelEffect({
          kind: 'critGlint',
          x: fxX,
          y: fxY,
          color: '#fef08a',
          accent: '#ffffff',
          age: 0,
          duration: 0.14,
          maxRadius: 20,
          angleOffset: nextFeelRand() * Math.PI * 0.5
        });
      } else if (type === 'lightning') {
        triggerShake(1.6, 0.09);
      } else if (type === 'build') {
        pushFeelEffect({
          kind: 'placeRipple',
          x: fxX,
          y: fxY,
          color: color || '#2dd4bf',
          accent: '#fef08a',
          age: 0,
          duration: 0.18,
          maxRadius: 34,
          angleOffset: 0
        });
      } else if (type === 'awaken') {
        // 신화 2택1 분기 각성: 금옥 수묵 충격파 + 4.5px/0.28s 셰이크 + 은은한 금옥 비네트 (<= 0.18)
        triggerShake(4.5, 0.28);
        triggerVignette(color || '#fef08a', 0.18, 0.30);
        pushFeelEffect({
          kind: 'awakenBurst',
          x: fxX,
          y: fxY,
          color: color || '#fef08a',
          accent: '#2dd4bf',
          age: 0,
          duration: 0.44,
          maxRadius: 102,
          angleOffset: nextFeelRand() * Math.PI * 2
        });
      } else if (type === 'refine') {
        // 무한 신화 제련(★1~★5): 성광 금빛 확산 링 + 3.8px/0.24s 셰이크 + 금빛 비네트 (<= 0.16)
        triggerShake(3.8, 0.24);
        triggerVignette('#fef08a', 0.16, 0.26);
        pushFeelEffect({
          kind: 'refineBurst',
          x: fxX,
          y: fxY,
          color: '#fef08a',
          accent: '#fbbf24',
          age: 0,
          duration: 0.38,
          maxRadius: 84,
          angleOffset: nextFeelRand() * Math.PI * 2
        });
      } else if (type === 'move') {
        // 준비 단계 진법 이전: 청옥 순간이동 파문 링 · 셰이크 절대 0px
        pushFeelEffect({
          kind: 'moveRipple',
          x: fxX,
          y: fxY,
          color: color || '#2dd4bf',
          accent: '#99f6e4',
          age: 0,
          duration: 0.26,
          maxRadius: 42,
          angleOffset: 0
        });
      } else if (type === 'fuse') {
        pushFeelEffect({
          kind: 'placeRipple',
          x: fxX,
          y: fxY,
          color: '#fef08a',
          accent: color || '#2dd4bf',
          age: 0,
          duration: 0.18,
          maxRadius: 42,
          angleOffset: 0
        });
      }
    }
  }

  function updateFeel(nowSec) {
    const dt = Math.min(0.05, Math.max(0, feelState.lastNowSec > 0 ? nowSec - feelState.lastNowSec : 0));
    feelState.lastNowSec = nowSec;

    if (feelState.shakeTimer > 0) {
      feelState.shakeTimer = Math.max(0, feelState.shakeTimer - dt);
      if (feelState.shakeTimer <= 0) {
        feelState.shakeAmp = 0;
        feelState.shakeDuration = 0;
      }
    }

    if (feelState.vignetteTimer > 0) {
      feelState.vignetteTimer = Math.max(0, feelState.vignetteTimer - dt);
      if (feelState.vignetteTimer <= 0) {
        feelState.vignetteAlpha = 0;
        feelState.vignetteDuration = 0;
      }
    }

    for (let i = feelState.effects.length - 1; i >= 0; i--) {
      const fx = feelState.effects[i];
      fx.age += dt;
      if (fx.age >= fx.duration) {
        feelState.effects.splice(i, 1);
      }
    }
    return dt;
  }

  function inferTowerAimAngle(state, tower, fallbackAngle) {
    let bestDist = Infinity;
    let bestAngle = fallbackAngle;
    const projs = state.projectiles || [];
    for (let i = 0; i < projs.length; i++) {
      const p = projs[i];
      if (!p || p.towerId !== tower.id) continue;
      const d = Math.hypot((p.x || 0) - tower.x, (p.y || 0) - tower.y);
      if (d < bestDist && d < 64) {
        bestDist = d;
        const tx = typeof p.lastTargetX === 'number' ? p.lastTargetX : p.x;
        const ty = typeof p.lastTargetY === 'number' ? p.lastTargetY : p.y;
        if (Math.hypot(tx - tower.x, ty - tower.y) > 2) {
          bestAngle = Math.atan2(ty - tower.y, tx - tower.x);
        }
      }
    }
    if (bestDist < Infinity) return bestAngle;
    const enemies = state.enemies || [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || e.dead) continue;
      const d = Math.hypot(e.x - tower.x, e.y - tower.y);
      if (d < bestDist) {
        bestDist = d;
        bestAngle = Math.atan2(e.y - tower.y, e.x - tower.x);
      }
    }
    return bestAngle;
  }

  // v0.6.0 로컬 타워 발사 반동 + 적 피격 백색 플래시 (state 100% 읽기 전용 · 보스 직타 100% 발동 · DoT 0스트로브)
  function updateEntityAnims(state, dt) {
    const towers = state.towers || [];
    const aliveTowerIds = new Set();
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i];
      aliveTowerIds.add(t.id);
      const cd = typeof t.cooldown === 'number' ? t.cooldown : 0;
      let rec = feelState.towerAnim.get(t.id);
      if (!rec) {
        rec = { prevCooldown: cd, recoil: 0, angle: -Math.PI * 0.5 };
        feelState.towerAnim.set(t.id, rec);
      } else {
        if (cd > rec.prevCooldown + 0.05) {
          rec.recoil = 1.0;
          rec.angle = inferTowerAimAngle(state, t, rec.angle);
        } else if (rec.recoil > 0 && dt > 0) {
          rec.recoil = Math.max(0, rec.recoil - dt / TOWER_RECOIL_DURATION);
        }
        rec.prevCooldown = cd;
      }
    }
    feelState.towerAnim.forEach(function (_, id) {
      if (!aliveTowerIds.has(id)) feelState.towerAnim.delete(id);
    });

    const enemies = state.enemies || [];
    const aliveEnemyIds = new Set();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || e.dead) continue;
      aliveEnemyIds.add(e.id);
      const pool = Math.max(0, e.hp || 0) + Math.max(0, e.shield || 0);
      let rec = feelState.enemyAnim.get(e.id);
      if (!rec) {
        rec = { prevPool: pool, flashTimer: 0 };
        feelState.enemyAnim.set(e.id, rec);
      } else {
        const lost = rec.prevPool - pool;
        const directHitThreshold = Math.min(45, Math.max(8, (e.maxHp || 100) * 0.015));
        if (lost >= directHitThreshold) {
          const isBossEnemy = Boolean(e.isBoss || e.isFinalBoss || e.isMidBoss);
          rec.flashTimer = isBossEnemy ? 0.085 : ENEMY_FLASH_DURATION;
        } else if (rec.flashTimer > 0 && dt > 0) {
          rec.flashTimer = Math.max(0, rec.flashTimer - dt);
        }
        rec.prevPool = pool;
      }
    }

    // hit/crit fxEvent 좌표 직접 매칭 (저피해 직타도 보스전 100% 번쩍임 보장)
    if (feelState.pendingHitPoints.length > 0 && enemies.length > 0) {
      for (let h = 0; h < feelState.pendingHitPoints.length; h++) {
        const pt = feelState.pendingHitPoints[h];
        let bestEnemy = null;
        let bestDist = Infinity;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e || e.dead) continue;
          const matchR = Math.max(26, (e.radius || 14) + 14);
          const d = Math.hypot((e.x || 0) - pt.x, (e.y || 0) - pt.y);
          if (d <= matchR && d < bestDist) {
            bestDist = d;
            bestEnemy = e;
          }
        }
        if (bestEnemy) {
          const rec = feelState.enemyAnim.get(bestEnemy.id);
          if (rec) {
            const isBossEnemy = Boolean(bestEnemy.isBoss || bestEnemy.isFinalBoss || bestEnemy.isMidBoss);
            const dur = isBossEnemy ? 0.085 : ENEMY_FLASH_DURATION;
            if (dur > rec.flashTimer) rec.flashTimer = dur;
          }
        }
      }
      feelState.pendingHitPoints.length = 0;
    } else if (feelState.pendingHitPoints.length > 0) {
      feelState.pendingHitPoints.length = 0;
    }

    feelState.enemyAnim.forEach(function (_, id) {
      if (!aliveEnemyIds.has(id)) feelState.enemyAnim.delete(id);
    });
  }

  function getShakeOffset(nowSec) {
    if (feelState.shakeTimer <= 0 || feelState.shakeDuration <= 0 || feelState.shakeAmp <= 0) {
      return { x: 0, y: 0 };
    }
    const tNorm = Math.max(0, Math.min(1, feelState.shakeTimer / feelState.shakeDuration));
    const mag = Math.min(FEEL_MAX_AMP, feelState.shakeAmp) * tNorm * tNorm;
    if (mag < 0.05) return { x: 0, y: 0 };
    const phase = (feelState.shakeSeed & 0xffff) * 0.001;
    const sx = (Math.sin(nowSec * 68 + phase) * 0.68 + Math.cos(nowSec * 113 + phase * 1.7) * 0.32) * mag;
    const sy = (Math.cos(nowSec * 74 + phase * 1.3) * 0.68 + Math.sin(nowSec * 127 + phase * 2.1) * 0.32) * mag;
    return { x: sx, y: sy };
  }

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    syncCanvasDpr();
  }

  function syncCanvasDpr() {
    if (!canvas || !ctx) return;
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
    const W = DATA.map.width;
    const H = DATA.map.height;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    currentDpr = dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: -1, y: -1 };
    return {
      x: ((clientX - rect.left) / rect.width) * DATA.map.width,
      y: ((clientY - rect.top) / rect.height) * DATA.map.height
    };
  }

  function logicalToCell(x, y) {
    return {
      col: Math.floor(x / DATA.map.cellSize),
      row: Math.floor(y / DATA.map.cellSize)
    };
  }

  function getTheme() {
    return DATA.themes[DATA.activeTheme] || DATA.themes.inkCave;
  }

  // 결정론적 해시(오프스크린 수묵 질감용 — 프레임 깜빡임 0)
  function hash2D(x, y, seed) {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function hexToRgba(hex, alpha) {
    if (!hex || hex.charAt(0) !== '#') return 'rgba(255,255,255,' + alpha + ')';
    const clean = hex.length === 4
      ? hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3]
      : hex.slice(1, 7);
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  /* ------------------------------------------------------------------------
   * 1. 수묵 선협 전장 오프스크린 캐시 (산수 원경 · 한지 질감 · 돌길 · 지형 격자)
   * ------------------------------------------------------------------------ */
  function buildBgCache(mapId, dpr) {
    const pathData = Engine.getPathData(mapId);
    const W = pathData.width;
    const H = pathData.height;
    const cs = pathData.cellSize;
    const cols = pathData.cols;
    const rows = pathData.rows;
    const seed = mapId === 'taijiSpiral' ? 7 : 3;

    const off = document.createElement('canvas');
    off.width = Math.round(W * dpr);
    off.height = Math.round(H * dpr);
    const c = off.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1-1) 깊은 수묵 야경 바탕 + 은은한 청옥·고서 톤
    const bgGrad = c.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.5, W * 0.72);
    if (mapId === 'taijiSpiral') {
      bgGrad.addColorStop(0, '#141f2d');
      bgGrad.addColorStop(0.55, '#0e1520');
      bgGrad.addColorStop(1, '#080c13');
    } else {
      bgGrad.addColorStop(0, '#131d29');
      bgGrad.addColorStop(0.55, '#0d141f');
      bgGrad.addColorStop(1, '#080b12');
    }
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, W, H);

    // 1-2) 원경 수묵 산맥 실루엣 (상단 & 하단 먹번짐 + 담묵 능선 하이라이트)
    drawInkMountainLayer(c, W, H, 0, 148, 34, 'rgba(38, 58, 82, 0.42)', 'rgba(170, 198, 224, 0.1)', seed + 1);
    drawInkMountainLayer(c, W, H, 0, 96, 26, 'rgba(24, 39, 58, 0.48)', 'rgba(148, 182, 212, 0.08)', seed + 5);
    drawInkMountainLayer(c, W, H, H - 135, 92, 32, 'rgba(32, 50, 72, 0.36)', 'rgba(165, 196, 222, 0.09)', seed + 11);

    // 1-3) 수묵 운무(먹번짐 구름 띠)
    const mistSpecs = [
      { x: W * 0.16, y: H * 0.2, rx: 210, ry: 60, a: 0.085 },
      { x: W * 0.8, y: H * 0.22, rx: 240, ry: 66, a: 0.08 },
      { x: W * 0.5, y: H * 0.5, rx: 280, ry: 105, a: 0.075 },
      { x: W * 0.22, y: H * 0.82, rx: 230, ry: 58, a: 0.075 },
      { x: W * 0.84, y: H * 0.78, rx: 205, ry: 54, a: 0.075 }
    ];
    for (let i = 0; i < mistSpecs.length; i++) {
      const m = mistSpecs[i];
      c.save();
      c.translate(m.x, m.y);
      c.scale(1, m.ry / m.rx);
      const mg = c.createRadialGradient(0, 0, 12, 0, 0, m.rx);
      mg.addColorStop(0, 'rgba(206, 224, 240, ' + m.a + ')');
      mg.addColorStop(0.55, 'rgba(138, 174, 206, ' + (m.a * 0.45) + ')');
      mg.addColorStop(1, 'rgba(138, 174, 206, 0)');
      c.fillStyle = mg;
      c.beginPath();
      c.arc(0, 0, m.rx, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // 1-4) 한지(화선지) 미세 섬유결 질감 (정적 1회 베이크)
    c.save();
    for (let i = 0; i < 260; i++) {
      const px = hash2D(i, 1.3, seed) * W;
      const py = hash2D(i, 4.7, seed) * H;
      const len = 8 + hash2D(i, 9.1, seed) * 28;
      const ang = (hash2D(i, 13.7, seed) - 0.5) * 0.45;
      c.strokeStyle = i % 2 === 0 ? 'rgba(228, 218, 194, 0.032)' : 'rgba(150, 185, 218, 0.028)';
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
      c.stroke();
    }
    c.restore();

    // 1-5) 건설 가능 타일 (배경 < 영맥 < 경로 위계 유지를 위해 반투명 먹돌 격자)
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if (Engine.isPathCell(col, r, mapId)) continue;
        const x = col * cs;
        const y = r * cs;
        const n = hash2D(col, r, seed);

        c.fillStyle = (col + r) % 2 === 0
          ? 'rgba(18, 27, 40, 0.48)'
          : 'rgba(23, 33, 48, 0.48)';
        c.fillRect(x + 1, y + 1, cs - 2, cs - 2);

        // 미세한 석판 음영
        if (n > 0.58) {
          c.fillStyle = 'rgba(220, 208, 178, 0.025)';
          c.fillRect(x + 3, y + 3, cs - 6, cs - 6);
        }

        // 절제된 격자선
        c.strokeStyle = 'rgba(148, 174, 208, 0.12)';
        c.lineWidth = 1;
        c.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);

        // 아주 미세한 모서리 각인점
        c.fillStyle = 'rgba(218, 198, 152, 0.14)';
        c.fillRect(x + 2, y + 2, 2, 2);
      }
    }

    // 1-6) 태극 회오리 전용: 중앙 수련처(9,4) 주변 은은한 바닥 팔괘 각인
    if (mapId === 'taijiSpiral') {
      const exitPt = pathData.points[pathData.points.length - 1];
      c.save();
      c.translate(exitPt.x, exitPt.y);
      c.strokeStyle = 'rgba(218, 194, 134, 0.12)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(0, 0, 86, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([4, 6]);
      c.beginPath();
      c.arc(0, 0, 118, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.restore();
    }

    // 1-7) 동적 돌길 경로 (깊은 그림자 -> 금석 테두리 -> 석판 바닥 -> 중앙 기류 통로)
    const pts = pathData.points;
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';

    // 외곽 계곡 그림자
    c.strokeStyle = 'rgba(4, 7, 12, 0.72)';
    c.lineWidth = cs + 2;
    tracePolyline(c, pts);
    c.stroke();

    // 석조 경계 턱
    c.strokeStyle = 'rgba(182, 168, 136, 0.26)';
    c.lineWidth = cs - 4;
    tracePolyline(c, pts);
    c.stroke();

    // 어두운 청석 바닥
    c.strokeStyle = '#1b2434';
    c.lineWidth = cs - 9;
    tracePolyline(c, pts);
    c.stroke();

    // 안쪽 밝은 청석 통로
    c.strokeStyle = '#243044';
    c.lineWidth = cs - 22;
    tracePolyline(c, pts);
    c.stroke();

    // 횡방향 돌판 이음선(세그먼트 따라 일정 간격으로 각인)
    c.lineCap = 'butt';
    c.strokeStyle = 'rgba(10, 15, 24, 0.42)';
    c.lineWidth = 1.2;
    const halfStone = (cs - 16) * 0.5;
    for (let i = 0; i < pathData.segments.length; i++) {
      const seg = pathData.segments[i];
      if (seg.len <= 0) continue;
      const ux = seg.dx / seg.len;
      const uy = seg.dy / seg.len;
      const nx = -uy;
      const ny = ux;
      for (let d = 24; d < seg.len - 16; d += 30) {
        const sx = seg.ax + ux * d;
        const sy = seg.ay + uy * d;
        c.beginPath();
        c.moveTo(sx - nx * halfStone, sy - ny * halfStone);
        c.lineTo(sx + nx * halfStone, sy + ny * halfStone);
        c.stroke();
      }
    }

    // 중간 굴곡점(웨이포인트) 석등·부적 석판 장식
    for (let i = 1; i < pts.length - 1; i++) {
      const pt = pts[i];
      c.save();
      c.translate(pt.x, pt.y);
      c.rotate(Math.PI / 4);
      c.strokeStyle = 'rgba(218, 194, 134, 0.22)';
      c.lineWidth = 1.2;
      c.strokeRect(-11, -11, 22, 22);
      c.restore();
    }

    // 외곽 수묵 프레임 비네트 (가장자리 깊이감)
    const vig = c.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.36, W * 0.5, H * 0.5, W * 0.62);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(3, 6, 11, 0.42)');
    c.fillStyle = vig;
    c.fillRect(0, 0, W, H);

    c.restore();
    return off;
  }

  function drawInkMountainLayer(c, W, H, baseY, amp, step, fillStyle, ridgeStroke, seed) {
    c.save();
    const isTop = baseY < H * 0.5;
    const pts = [];
    for (let x = 0; x <= W + step; x += step) {
      const wave = Math.sin(x * 0.0085 + seed) * amp * 0.5 + Math.cos(x * 0.019 + seed * 2) * amp * 0.32;
      const jitter = (hash2D(x, isTop ? 1 : 2, seed) - 0.5) * 14;
      const py = isTop ? Math.max(12, baseY + wave + jitter) : Math.min(H - 10, baseY + wave + jitter);
      pts.push({ x: x, y: py });
    }

    c.beginPath();
    c.moveTo(0, isTop ? 0 : H);
    for (let i = 0; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.lineTo(W, isTop ? 0 : H);
    c.closePath();
    c.fillStyle = fillStyle;
    c.fill();

    if (ridgeStroke && pts.length > 1) {
      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
      c.strokeStyle = ridgeStroke;
      c.lineWidth = 1.4;
      c.stroke();
    }
    c.restore();
  }

  function tracePolyline(targetCtx, pts) {
    targetCtx.beginPath();
    targetCtx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      targetCtx.lineTo(pts[i].x, pts[i].y);
    }
  }

  function ensureBgCache(mapId) {
    const id = mapId || DATA.config.defaultMapId || 'windingValley';
    if (!bgCacheCanvas || bgCacheMapId !== id || bgCacheDpr !== currentDpr) {
      bgCacheCanvas = buildBgCache(id, currentDpr);
      bgCacheMapId = id;
      bgCacheDpr = currentDpr;
    }
  }

  function drawBackgroundAndPortals(state, theme, nowSec) {
    const mapId = state.mapId || DATA.config.defaultMapId;
    const pathData = Engine.getPathData(mapId);
    ensureBgCache(mapId);

    // 캐싱된 수묵 전장 1회 복사 (초고속)
    ctx.drawImage(bgCacheCanvas, 0, 0, pathData.width, pathData.height);

    // 경로 위 흐르는 영기 점선 (진행 방향 시각화)
    const pts = pathData.points;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(186, 214, 245, 0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 14]);
    ctx.lineDashOffset = -nowSec * 24;
    tracePolyline(ctx, pts);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 입구(마계 균열) & 출구(수련처 / 태극 회오리 중앙 진법 핵)
    const startPt = pts[0];
    const exitPt = pts[pts.length - 1];
    drawDemonRiftPortal(startPt.x, startPt.y, nowSec, theme.spawnColor);
    if (mapId === 'taijiSpiral') {
      drawTaijiSanctuaryCore(exitPt.x, exitPt.y, nowSec);
    } else {
      drawSanctuaryPortal(exitPt.x, exitPt.y, nowSec, theme.exitColor);
    }
  }

  function drawDemonRiftPortal(x, y, nowSec, color) {
    ctx.save();
    const pulse = 0.84 + 0.16 * Math.sin(nowSec * 3.6);

    const glow = ctx.createRadialGradient(x, y, 4, x, y, 29);
    glow.addColorStop(0, 'rgba(244, 63, 94, 0.42)');
    glow.addColorStop(0.6, 'rgba(159, 18, 57, 0.18)');
    glow.addColorStop(1, 'rgba(159, 18, 57, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 29, 0, Math.PI * 2);
    ctx.fill();

    // 회전하는 요마 균열 외곽 링
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-nowSec * 1.1);
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, 23 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(x, y, 18.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18, 10, 18, 0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color || '#f43f5e';
    ctx.stroke();

    ctx.fillStyle = '#fda4af';
    ctx.font = '800 11px ' + FONT_SANS;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('출현', x, y + 0.5);
    ctx.restore();
  }

  function drawSanctuaryPortal(x, y, nowSec, color) {
    ctx.save();
    const pulse = 0.88 + 0.12 * Math.sin(nowSec * 2.8);

    const glow = ctx.createRadialGradient(x, y, 5, x, y, 30);
    glow.addColorStop(0, 'rgba(96, 165, 250, 0.42)');
    glow.addColorStop(0.6, 'rgba(45, 212, 191, 0.16)');
    glow.addColorStop(1, 'rgba(45, 212, 191, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 30, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(nowSec * 0.7);
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, 23.5 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(x, y, 19, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 18, 28, 0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color || '#60a5fa';
    ctx.stroke();

    ctx.fillStyle = '#bae6fd';
    ctx.font = '800 11px ' + FONT_SANS;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('수련처', x, y + 0.5);
    ctx.restore();
  }

  // 태극 회오리 전용: 중앙 수련처(9,4) 빛나는 태극·팔괘 진법 핵
  function drawTaijiSanctuaryCore(x, y, nowSec) {
    ctx.save();
    const pulse = 0.9 + 0.1 * Math.sin(nowSec * 3.0);

    // 청옥·금빛 후광
    const halo = ctx.createRadialGradient(x, y, 6, x, y, 42 * pulse);
    halo.addColorStop(0, 'rgba(254, 240, 138, 0.45)');
    halo.addColorStop(0.45, 'rgba(45, 212, 191, 0.24)');
    halo.addColorStop(0.8, 'rgba(96, 165, 250, 0.1)');
    halo.addColorStop(1, 'rgba(96, 165, 250, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, 42 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // 회전하는 팔괘(8방) 진법 링
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(nowSec * 0.45);
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i - Math.PI / 8;
      const px = Math.cos(a) * 28;
      const py = Math.sin(a) * 28;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // 8방 괘(卦) 약식 삼선 문양
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.75)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((Math.PI / 4) * i);
      ctx.beginPath();
      ctx.moveTo(-4, -24.5);
      ctx.lineTo(4, -24.5);
      if (i % 2 === 0) {
        ctx.moveTo(-4, -22);
        ctx.lineTo(-1, -22);
        ctx.moveTo(1, -22);
        ctx.lineTo(4, -22);
      } else {
        ctx.moveTo(-4, -22);
        ctx.lineTo(4, -22);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 역회전하는 중앙 태극 문양
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-nowSec * 0.85);
    const r = 17.5;

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0c1522';
    ctx.fill();

    // 양(금옥색) 반원
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.arc(0, r * 0.5, r * 0.5, Math.PI * 0.5, -Math.PI * 0.5, true);
    ctx.arc(0, -r * 0.5, r * 0.5, Math.PI * 0.5, -Math.PI * 0.5, false);
    ctx.closePath();
    ctx.fillStyle = 'rgba(254, 240, 138, 0.34)';
    ctx.fill();

    // 음(청수색) 반원
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 0.5, -Math.PI * 0.5);
    ctx.arc(0, -r * 0.5, r * 0.5, -Math.PI * 0.5, Math.PI * 0.5, true);
    ctx.arc(0, r * 0.5, r * 0.5, -Math.PI * 0.5, Math.PI * 0.5, false);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
    ctx.fill();

    // 태극 눈 2개
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, -r * 0.5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, r * 0.5, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 중앙 라벨 (항상 정립 유지)
    ctx.font = '800 10.5px ' + FONT_SANS;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(8, 12, 20, 0.92)';
    ctx.lineWidth = 3;
    ctx.strokeText('수련처', x, y + 0.5);
    ctx.fillStyle = '#fef08a';
    ctx.fillText('수련처', x, y + 0.5);
    ctx.restore();
  }

  // 캔버스 경계 안전 클램프 배지/라벨 (row=0, row=8, col=14 등 외곽 영맥 클리핑 원천 차단)
  function drawClampedPillLabel(text, x, y, textColor, borderColor, opts) {
    const W = DATA.map.width;
    const H = DATA.map.height;
    const font = (opts && opts.font) || ('800 10px ' + FONT_SANS);
    const padX = (opts && opts.padX) != null ? opts.padX : 7;
    const pillH = (opts && opts.height) != null ? opts.height : 16;
    const radius = (opts && opts.radius) != null ? opts.radius : 5;
    const marginX = 5;
    const marginY = 4;

    ctx.save();
    ctx.font = font;
    const tw = ctx.measureText(text).width;
    const pillW = tw + padX * 2;
    const cx = Math.max(pillW * 0.5 + marginX, Math.min(W - pillW * 0.5 - marginX, x));
    const cy = Math.max(pillH * 0.5 + marginY, Math.min(H - pillH * 0.5 - marginY, y));
    const rx = cx - pillW * 0.5;
    const ry = cy - pillH * 0.5;

    ctx.fillStyle = (opts && opts.bgColor) || 'rgba(8, 12, 20, 0.9)';
    ctx.strokeStyle = borderColor || 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = (opts && opts.borderWidth) || 1.1;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(rx, ry, pillW, pillH, radius);
    } else {
      ctx.rect(rx, ry, pillW, pillH);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = textColor || '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
   * 2. 오행 영맥(명당) 3칸 — 빈 영맥 / 비공명(감쇠 점선) / 주속성 공명(✦공명 이중 링)
   * ------------------------------------------------------------------------ */
  function drawSpiritVeins(state, nowSec) {
    const veins = state.spiritVeins;
    if (!veins || veins.length === 0) return;

    const cs = DATA.map.cellSize;
    for (let i = 0; i < veins.length; i++) {
      const v = veins[i];
      const vDef = DATA.spiritVeins[v.element];
      if (!vDef) continue;

      const occTower = Engine.getTowerAtCell(state, v.col, v.row);
      const bonus = occTower ? Engine.getTowerVeinBonus(occTower, state) : null;
      const isResonant = Boolean(bonus && bonus.resonant);
      const isInactive = Boolean(bonus && !bonus.resonant);
      const isOccupied = Boolean(occTower);

      const breathe = 0.78 + 0.22 * Math.sin(nowSec * (isResonant ? 4.2 : 2.3) + i * 2.1);
      const x0 = v.col * cs;
      const y0 = v.row * cs;
      const cx = v.x;
      const cy = v.y;
      const color = vDef.color;

      ctx.save();

      if (isInactive) {
        // 비공명 타워 점유 중: "효과 없음(0%)"을 차분하게 전달하는 감쇠 점선 링
        const dimGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 26);
        dimGrad.addColorStop(0, 'rgba(148, 163, 184, 0.08)');
        dimGrad.addColorStop(0.65, hexToRgba(color, 0.04));
        dimGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = dimGrad;
        ctx.fillRect(x0 + 1, y0 + 1, cs - 2, cs - 2);

        // 흐릿한 모서리 꺾쇠
        const bLen = 7;
        const pad = 4;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x0 + pad, y0 + pad + bLen);
        ctx.lineTo(x0 + pad, y0 + pad);
        ctx.lineTo(x0 + pad + bLen, y0 + pad);
        ctx.moveTo(x0 + cs - pad - bLen, y0 + pad);
        ctx.lineTo(x0 + cs - pad, y0 + pad);
        ctx.lineTo(x0 + cs - pad, y0 + pad + bLen);
        ctx.moveTo(x0 + cs - pad, y0 + cs - pad - bLen);
        ctx.lineTo(x0 + cs - pad, y0 + cs - pad);
        ctx.lineTo(x0 + cs - pad - bLen, y0 + cs - pad);
        ctx.moveTo(x0 + pad + bLen, y0 + cs - pad);
        ctx.lineTo(x0 + pad, y0 + cs - pad);
        ctx.lineTo(x0 + pad, y0 + cs - pad - bLen);
        ctx.stroke();

        // 비활성 감쇠 점선 링 (정지 · 무광)
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.arc(cx, cy, 24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // 좌상단 작은 감쇠 한자로 아래 영맥 속성만 식별 유지
        ctx.fillStyle = 'rgba(148, 163, 184, 0.62)';
        ctx.font = '700 9.5px ' + FONT_SERIF;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(vDef.hanja, x0 + 5, y0 + 4);
      } else {
        // 빈 영맥 또는 주속성 공명 영맥
        const radR = isResonant ? 34 : 28;
        const grad = ctx.createRadialGradient(cx, cy, 3, cx, cy, radR);
        grad.addColorStop(0, hexToRgba(color, (isResonant ? 0.38 : 0.2) * breathe));
        grad.addColorStop(0.65, hexToRgba(color, (isResonant ? 0.17 : 0.08) * breathe));
        grad.addColorStop(1, hexToRgba(color, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(x0 + 1, y0 + 1, cs - 2, cs - 2);

        // 타일 네 모서리 선협 진법 꺾쇠
        const bLen = 8;
        const pad = 4;
        ctx.strokeStyle = hexToRgba(color, isResonant ? 0.94 : 0.48 * breathe);
        ctx.lineWidth = isResonant ? 2 : 1.3;
        ctx.beginPath();
        ctx.moveTo(x0 + pad, y0 + pad + bLen);
        ctx.lineTo(x0 + pad, y0 + pad);
        ctx.lineTo(x0 + pad + bLen, y0 + pad);
        ctx.moveTo(x0 + cs - pad - bLen, y0 + pad);
        ctx.lineTo(x0 + cs - pad, y0 + pad);
        ctx.lineTo(x0 + cs - pad, y0 + pad + bLen);
        ctx.moveTo(x0 + cs - pad, y0 + cs - pad - bLen);
        ctx.lineTo(x0 + cs - pad, y0 + cs - pad);
        ctx.lineTo(x0 + cs - pad - bLen, y0 + cs - pad);
        ctx.moveTo(x0 + pad + bLen, y0 + cs - pad);
        ctx.lineTo(x0 + pad, y0 + cs - pad);
        ctx.lineTo(x0 + pad, y0 + cs - pad - bLen);
        ctx.stroke();

        // 내부 바닥 영맥 룬 원
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(nowSec * (isResonant ? 0.95 : 0.32) * (i % 2 === 0 ? 1 : -1));
        ctx.strokeStyle = hexToRgba(color, isResonant ? 0.9 : 0.55 * breathe);
        ctx.lineWidth = isResonant ? 2.1 : 1.3;
        ctx.setLineDash(isResonant ? [7, 4] : [5, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, isResonant ? 26.5 : 21, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        if (isResonant) {
          // 주속성 공명 활성: 찬란한 이중 링 + 공전하는 영기 입자 3기 + ✦공명 배지
          ctx.strokeStyle = hexToRgba(color, 0.96);
          ctx.lineWidth = 1.7;
          ctx.shadowColor = color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(cx, cy, 23.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.shadowBlur = 0;

          for (let m = 0; m < 3; m++) {
            const a = nowSec * 2.4 + (Math.PI * 2 * m) / 3;
            const mx = cx + Math.cos(a) * 26.5;
            const my = cy + Math.sin(a) * 26.5;
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = color;
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(mx, my, 2.3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.shadowBlur = 0;

          // ✦공명 표식 (v0.5.2 캔버스 텍스트 다이어트: 비선택 시 '✦' 아이콘, 선택 시 '✦공명' 표시)
          const hasRefineStars = Boolean(occTower && (occTower.refineLevel || 0) > 0);
          const isSelectedVeinTower = Boolean(occTower && state.selectedTowerId === occTower.id);
          const veinPillText = isSelectedVeinTower ? '✦공명' : '✦';
          const badgeY = (occTower && occTower.debuffedByAura && !hasRefineStars)
            ? (y0 + 9)
            : (y0 + cs - 5);
          const badgeX = isSelectedVeinTower
            ? ((occTower && occTower.debuffedByAura && hasRefineStars) ? (x0 + cs - 17) : (x0 + cs - 20))
            : (x0 + cs - 10);
          drawClampedPillLabel(veinPillText, badgeX, badgeY, color, hexToRgba(color, 0.72), {
            font: '800 9px ' + FONT_SANS,
            padX: isSelectedVeinTower ? 4 : 3.5,
            height: 12.5,
            radius: 4,
            bgColor: 'rgba(8, 12, 20, 0.88)'
          });
        } else if (!isOccupied) {
          // 빈 영맥 타일: 중앙 한자 문양(金木水火土) + 은은한 호흡
          ctx.fillStyle = hexToRgba(color, 0.78 * breathe);
          ctx.font = '700 18px ' + FONT_SERIF;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = color;
          ctx.shadowBlur = 8;
          ctx.fillText(vDef.hanja, cx, cy + 1);
          ctx.shadowBlur = 0;
        }
      }

      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 3. 장판 (용암 / 혼원지옥)
   * ------------------------------------------------------------------------ */
  function drawHazards(state, nowSec) {
    for (let i = 0; i < state.hazards.length; i++) {
      const h = state.hazards[i];
      const pulse = 0.88 + 0.12 * Math.sin(nowSec * 5 + h.id);
      const fade = Math.min(1, h.remaining / 0.5);
      const isAbyss = h.slowRatio > 0;

      ctx.save();
      ctx.globalAlpha = 0.36 * fade * pulse;
      const grad = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, h.radius);
      grad.addColorStop(0, isAbyss ? '#bae6fd' : '#fef08a');
      grad.addColorStop(0.48, h.color || '#ff5a36');
      grad.addColorStop(1, 'rgba(255, 90, 54, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
      ctx.fill();

      // 회전 마그마/혼원 룬 경계 (팔문금쇄 장판은 팔각 청옥·자홍 취약 룬 추가)
      const isEightGates = (h.vulnPct || 0) > 0;
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(nowSec * (isAbyss ? -0.9 : 0.7));
      ctx.globalAlpha = 0.68 * fade;
      ctx.strokeStyle = isEightGates ? '#38bdf8' : (isAbyss ? '#60a5fa' : '#ff5a36');
      ctx.lineWidth = 1.6 + (h.stacks || 1) * 0.55;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * 0.92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (isEightGates) {
        ctx.rotate(-nowSec * 1.4);
        ctx.globalAlpha = 0.52 * fade;
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (Math.PI / 4) * k;
          const ox = Math.cos(a) * h.radius * 0.72;
          const oy = Math.sin(a) * h.radius * 0.72;
          if (k === 0) ctx.moveTo(ox, oy);
          else ctx.lineTo(ox, oy);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();

      if ((h.stacks || 1) > 1) {
        ctx.globalAlpha = 0.94 * fade;
        ctx.font = '800 11px ' + FONT_SANS;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(8, 12, 20, 0.9)';
        ctx.lineWidth = 2.5;
        ctx.strokeText('×' + h.stacks, h.x, h.y);
        ctx.fillStyle = '#fef08a';
        ctx.fillText('×' + h.stacks, h.x, h.y);
      }
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 4. 도형 / 타워 (Tier 1 오행 · Tier 2 이중 · Tier 3 신화 4종 2D 아트)
   * ------------------------------------------------------------------------ */
  function traceShape(shape, x, y, r) {
    ctx.beginPath();
    if (shape === 'diamond') {
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
    } else if (shape === 'hexagon') {
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (shape === 'triangle') {
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.95, y + r * 0.8);
      ctx.lineTo(x - r * 0.95, y + r * 0.8);
      ctx.closePath();
    } else if (shape === 'square') {
      const s = r * 0.84;
      ctx.rect(x - s, y - s, s * 2, s * 2);
    } else {
      ctx.arc(x, y, r * 0.92, 0, Math.PI * 2);
    }
  }

  function drawRangeCircle(x, y, range, color, theme) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, range, 0, Math.PI * 2);
    ctx.fillStyle = theme.rangeFill;
    ctx.fill();
    ctx.strokeStyle = color || theme.rangeStroke;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Tier 1 오행별 고유 실루엣 장식
  function drawTier1Ornament(def, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = hexToRgba(def.color, 0.55);
    ctx.fillStyle = hexToRgba(def.color, 0.35);
    ctx.lineWidth = 1.2;

    if (def.id === 'metal') {
      // 4방 검끝 돌기
      for (let k = 0; k < 4; k++) {
        ctx.save();
        ctx.rotate((Math.PI / 2) * k);
        ctx.beginPath();
        ctx.moveTo(0, -r - 4);
        ctx.lineTo(2.5, -r + 1);
        ctx.lineTo(-2.5, -r + 1);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (def.id === 'wood') {
      // 6방 청목 연잎 마디
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k - Math.PI / 6;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (r + 1.5), Math.sin(a) * (r + 1.5), 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (def.id === 'water') {
      // 파문 물결 외곽 호
      ctx.beginPath();
      ctx.arc(0, 0, r + 2.5, -0.6, 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r + 2.5, Math.PI - 0.6, Math.PI + 0.6);
      ctx.stroke();
    } else if (def.id === 'fire') {
      // 상단 불꽃 관
      ctx.beginPath();
      ctx.moveTo(0, -r - 5);
      ctx.quadraticCurveTo(5, -r + 1, 0, -r + 3);
      ctx.quadraticCurveTo(-5, -r + 1, 0, -r - 5);
      ctx.fill();
    } else if (def.id === 'earth') {
      // 4모서리 석재 요새 리벳
      const s = r * 0.84 + 1.5;
      const corners = [[-s, -s], [s, -s], [s, s], [-s, s]];
      for (let k = 0; k < 4; k++) {
        ctx.fillRect(corners[k][0] - 1.8, corners[k][1] - 1.8, 3.6, 3.6);
      }
    }
    ctx.restore();
  }

  // 신화 2택1 분기 각성 메타데이터 읽기 전용 조회
  function getTowerAwakeningDef(tower) {
    if (!tower || !tower.awakeningId || !DATA.mythicAwakenings) return null;
    const routes = DATA.mythicAwakenings[tower.typeId];
    if (!routes) return null;
    for (let i = 0; i < routes.length; i++) {
      if (routes[i].id === tower.awakeningId) return routes[i];
    }
    return null;
  }

  // 결정론적 5각 미세 금별 (제련 ★1~★5 · 폰트 글리프 오차 0)
  function drawMicroStar(cx, cy, outerR, innerR) {
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI * 0.5 + (Math.PI / 5) * k;
      const r = k % 2 === 0 ? outerR : innerR;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // 신화 2택1 분기 각성 전용 외곽 성광 광배 (Route A 공격·금홍/뇌광 vs Route B 제어·청옥/심연 폭풍)
  function drawMythicAwakeningAura(t, def, awDef, nowSec) {
    const x = t.x;
    const y = t.y;
    const awColor = awDef.color || '#fef08a';
    const isRouteB = awDef.route === 'B';
    const pulse = 0.88 + 0.12 * Math.sin(nowSec * 4.4 + t.id);

    ctx.save();
    ctx.translate(x, y);

    // 1) 분기 고유 외곽 확산 광배
    const outerR = 35.5 * pulse;
    const halo = ctx.createRadialGradient(0, 0, 14, 0, 0, outerR);
    if (isRouteB) {
      halo.addColorStop(0, hexToRgba(awColor, 0.34));
      halo.addColorStop(0.55, 'rgba(56, 189, 248, 0.16)');
      halo.addColorStop(0.82, 'rgba(139, 92, 246, 0.09)');
      halo.addColorStop(1, 'rgba(10, 14, 22, 0)');
    } else {
      halo.addColorStop(0, hexToRgba(awColor, 0.36));
      halo.addColorStop(0.55, 'rgba(244, 63, 94, 0.16)');
      halo.addColorStop(0.82, 'rgba(251, 191, 36, 0.1)');
      halo.addColorStop(1, 'rgba(10, 14, 22, 0)');
    }
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.fill();

    if (!isRouteB) {
      // [Route A] 공격형 금홍/뇌광 사방 성창 광륜 (시계방향 회전 · 날카로운 4방 창끝 + 팔문/뇌광 디테일)
      ctx.save();
      ctx.rotate(nowSec * 1.05 + t.id * 0.4);
      ctx.strokeStyle = hexToRgba(awColor, 0.86);
      ctx.lineWidth = 1.65;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 29.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4방 공격형 성창(聖槍) 다이아몬드 첨두
      for (let k = 0; k < 4; k++) {
        ctx.save();
        ctx.rotate((Math.PI * 0.5) * k);
        ctx.fillStyle = k % 2 === 0 ? awColor : '#fef08a';
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.82)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(0, -34.2);
        ctx.lineTo(3.1, -27.2);
        ctx.lineTo(0, -24.8);
        ctx.lineTo(-3.1, -27.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 내곽 금홍 공명 링
      ctx.strokeStyle = hexToRgba(awColor, 0.72 * pulse);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, 24.5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // [Route B] 제어/폭풍형 청옥·빙하/심연 쌍월(雙月) 육각 성진 (반시계 회전 · 유선형 초승달 호 + 6방 룬 구슬)
      ctx.save();
      ctx.rotate(-nowSec * 0.88 + t.id * 0.5);

      // 육각 성진 외곽선
      ctx.strokeStyle = hexToRgba(awColor, 0.78);
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const px = Math.cos(a) * 28.5;
        const py = Math.sin(a) * 28.5;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      // 6방 공전 성광 구슬
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        ctx.fillStyle = k % 2 === 0 ? awColor : '#e0f2fe';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 28.5, Math.sin(a) * 28.5, k % 2 === 0 ? 2.5 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 대칭 쌍월(雙月) 폭풍 호 2개 (정방향 유영)
      ctx.save();
      ctx.rotate(nowSec * 1.45);
      ctx.strokeStyle = hexToRgba(awColor, 0.9);
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.shadowColor = awColor;
      ctx.shadowBlur = 7;
      for (let k = 0; k < 2; k++) {
        const a0 = k * Math.PI + 0.15;
        ctx.beginPath();
        ctx.arc(0, 0, 31.8, a0, a0 + 1.05);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    ctx.restore();
  }

  // 무한모드 신화 제련 별 표식 (★1~★5 · 타워 상단 테두리 · row===0 클램프 · 하단 공명/위압 배지 무충돌)
  function drawMythicRefineStars(t, awDef) {
    const level = Math.max(0, Math.min(5, t.refineLevel || 0));
    if (level <= 0) return;

    const W = DATA.map.width;
    const starOuter = level >= 5 ? 3.5 : 3.9;
    const starInner = starOuter * 0.46;
    const step = level >= 5 ? 7.8 : 8.5;
    const spanW = (level - 1) * step + starOuter * 2;
    const pillW = spanW + 8;
    const pillH = 11.5;

    // row === 0(t.y=30)에서도 y >= 9.5로 클램프하여 상단 클리핑 원천 차단
    const cx = Math.max(pillW * 0.5 + 4, Math.min(W - pillW * 0.5 - 4, t.x));
    const cy = Math.max(pillH * 0.5 + 3.5, t.y - 20.5);

    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 22, 0.88)';
    ctx.strokeStyle = awDef ? hexToRgba(awDef.color || '#fef08a', 0.88) : 'rgba(254, 240, 138, 0.78)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, 5.5);
    } else {
      ctx.rect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH);
    }
    ctx.fill();
    ctx.stroke();

    const startX = cx - ((level - 1) * step) * 0.5;
    for (let s = 0; s < level; s++) {
      const sx = startX + s * step;
      drawMicroStar(sx, cy + 0.3, starOuter, starInner);
      ctx.fillStyle = level >= 5 ? '#fef9c3' : '#fef08a';
      ctx.fill();
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Tier 3 신화 5종 전용 프로시저럴 2D 아트워크
  function drawMythicArt(t, def, nowSec, awDef) {
    const x = t.x;
    const y = t.y;
    const id = def.id;

    // 0) 분기 각성 완료 시 전용 외곽 성광 광배 선행 렌더
    if (awDef) {
      drawMythicAwakeningAura(t, def, awDef, nowSec);
    }

    // 1) 공통 신화 광배
    const auraR = 27 + Math.sin(nowSec * 3.4 + t.id) * 1.6;
    const grad = ctx.createRadialGradient(x, y, 8, x, y, auraR + 7);
    grad.addColorStop(0, def.glow || 'rgba(254, 240, 138, 0.52)');
    grad.addColorStop(0.6, hexToRgba((awDef && awDef.color) || def.secondaryColor || def.color, 0.24));
    grad.addColorStop(1, 'rgba(10, 14, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, auraR + 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);

    if (id === 'earth+metal+wood') {
      // ★ 만검귀종(萬劍歸宗): 8자루 공전 비검(飛劍) 검진 후광
      ctx.rotate(nowSec * 1.15);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.stroke();

      for (let k = 0; k < 8; k++) {
        ctx.save();
        ctx.rotate((Math.PI * 2 * k) / 8);
        // 작은 황금·청옥 비검
        ctx.fillStyle = k % 2 === 0 ? '#fef08a' : '#2dd4bf';
        ctx.beginPath();
        ctx.moveTo(0, -29);
        ctx.lineTo(2.4, -22);
        ctx.lineTo(0, -19.5);
        ctx.lineTo(-2.4, -22);
        ctx.closePath();
        ctx.fill();
        // 검 코등이(가드)
        ctx.strokeStyle = '#c26d1f';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-3.2, -21);
        ctx.lineTo(3.2, -21);
        ctx.stroke();
        ctx.restore();
      }
    } else if (id === 'earth+metal+water') {
      // ★ 태극빙뢰(太極氷雷 · 금+수+토): 회전 빙정 6각 결정 + 번개 호 + 금·토 결정점
      ctx.save();
      ctx.rotate(-nowSec * 0.75);
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.78)';
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
        ctx.lineTo(Math.cos(a) * 27.5, Math.sin(a) * 27.5);
        ctx.stroke();
        // 결정 끝점 (빙정/금박 교차)
        ctx.fillStyle = k % 2 === 0 ? '#e0f2fe' : '#fef08a';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 27.5, Math.sin(a) * 27.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 외곽 뇌전 아크 3줄
      ctx.rotate(nowSec * 1.4);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.4;
      for (let k = 0; k < 3; k++) {
        const a0 = (Math.PI * 2 * k) / 3;
        const a1 = a0 + 0.55;
        const aMid = a0 + 0.275;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a0) * 24, Math.sin(a0) * 24);
        ctx.lineTo(Math.cos(aMid) * 27.5, Math.sin(aMid) * 27.5);
        ctx.lineTo(Math.cos(a1) * 23.5, Math.sin(a1) * 23.5);
        ctx.stroke();
      }
    } else if (id === 'fire+metal+wood') {
      // ★ 삼매진화(三昧眞火): 6엽 불꽃 연꽃 화관 + 3색 삼매 불구슬 공전
      ctx.save();
      ctx.rotate(nowSec * 0.65);
      for (let k = 0; k < 6; k++) {
        ctx.save();
        ctx.rotate((Math.PI / 3) * k);
        ctx.fillStyle = k % 2 === 0 ? 'rgba(255, 90, 54, 0.72)' : 'rgba(254, 240, 138, 0.58)';
        ctx.beginPath();
        ctx.moveTo(0, -28.5);
        ctx.quadraticCurveTo(5.5, -21, 0, -17);
        ctx.quadraticCurveTo(-5.5, -21, 0, -28.5);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 삼매 3색 화염 구슬
      ctx.rotate(-nowSec * 1.6);
      const fireOrbs = ['#ff5a36', '#fef08a', '#2dd4bf'];
      for (let k = 0; k < 3; k++) {
        const a = (Math.PI * 2 * k) / 3;
        ctx.fillStyle = fireOrbs[k];
        ctx.shadowColor = fireOrbs[k];
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 24.5, Math.sin(a) * 24.5, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    } else if (id === 'earth+fire+water') {
      // ★ 혼원지옥(混元地獄): 흑요석 사방 주춧돌 + 빙화 역회전 소용돌이 링
      ctx.save();
      ctx.rotate(nowSec * 0.8);
      ctx.strokeStyle = '#ff5a36';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, Math.PI * 0.8);
      ctx.stroke();
      ctx.strokeStyle = '#60a5fa';
      ctx.beginPath();
      ctx.arc(0, 0, 25, Math.PI, Math.PI * 1.8);
      ctx.stroke();
      ctx.restore();

      // 4방 현무암 기둥 각인
      ctx.fillStyle = '#c26d1f';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1;
      const d = 21;
      const pts = [[-d, -d], [d, -d], [d, d], [-d, d]];
      for (let k = 0; k < 4; k++) {
        ctx.fillRect(pts[k][0] - 2.6, pts[k][1] - 2.6, 5.2, 5.2);
        ctx.strokeRect(pts[k][0] - 2.6, pts[k][1] - 2.6, 5.2, 5.2);
      }
    } else if (id === 'fire+water+wood') {
      // ★ 만독청림(萬毒靑林 · 목+화+수): 청옥 8엽 독림 덩굴 만다라 + 3색(청옥·주홍·빙청) 포자 공전
      ctx.save();
      ctx.rotate(nowSec * 0.55);
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.56)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, 22.5, 0, Math.PI * 2);
      ctx.stroke();

      for (let k = 0; k < 8; k++) {
        ctx.save();
        ctx.rotate((Math.PI * 2 * k) / 8);
        ctx.fillStyle = k % 2 === 0 ? 'rgba(45, 212, 191, 0.78)' : 'rgba(163, 230, 53, 0.62)';
        ctx.beginPath();
        ctx.moveTo(0, -28.8);
        ctx.quadraticCurveTo(4.4, -22.5, 0, -18.2);
        ctx.quadraticCurveTo(-4.4, -22.5, 0, -28.8);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 역회전 삼색 독안개 포자 구슬 (청옥 · 수청 · 화홍)
      ctx.rotate(-nowSec * 1.35);
      const venomOrbs = ['#2dd4bf', '#60a5fa', '#ff5a36'];
      for (let k = 0; k < 3; k++) {
        const a = (Math.PI * 2 * k) / 3;
        ctx.fillStyle = venomOrbs[k];
        ctx.shadowColor = venomOrbs[k];
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 24.5, Math.sin(a) * 24.5, 2.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    } else {
      // 폴백 신화 오라
      ctx.rotate(nowSec * 0.9);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 24.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  function drawTowers(state, uiState, theme, nowSec) {
    const selectedTower = state.selectedTowerId ? Engine.getTowerById(state, state.selectedTowerId) : null;
    const movingTowerId = (uiState && uiState.movingTowerId !== null && state.phase === 'ready')
      ? uiState.movingTowerId
      : null;
    const hideSelectedRangeForMove = Boolean(
      selectedTower &&
      movingTowerId === selectedTower.id &&
      uiState &&
      uiState.hoverCell &&
      Engine.isCellInBounds(uiState.hoverCell.col, uiState.hoverCell.row) &&
      (uiState.hoverCell.col !== selectedTower.col || uiState.hoverCell.row !== selectedTower.row) &&
      Engine.canBuildAt(state, uiState.hoverCell.col, uiState.hoverCell.row)
    );
    if (selectedTower && !hideSelectedRangeForMove) {
      const stats = Engine.getTowerStats(selectedTower, state);
      const def = DATA.towers[selectedTower.typeId];
      drawRangeCircle(selectedTower.x, selectedTower.y, stats.range, def.color, theme);
    }

    for (let i = 0; i < state.towers.length; i++) {
      const t = state.towers[i];
      const def = DATA.towers[t.typeId];
      if (!def) continue;
      const isSelected = t.id === state.selectedTowerId;
      const isConsumeTarget = uiState && uiState.hoveredConsumeTowerId === t.id;
      const isMovingSource = movingTowerId === t.id;
      const awDef = def.tier === 3 ? getTowerAwakeningDef(t) : null;
      const refineLv = def.tier === 3 ? (t.refineLevel || 0) : 0;

      ctx.save();

      // 1) 등급별 배경 오라 & 고유 아트워크 (Tier 1 < Tier 2 < Tier 3 < 각성 신화)
      if (def.tier === 3) {
        drawMythicArt(t, def, nowSec, awDef);
      } else if (def.tier === 2) {
        // Tier 2 영웅: 이중 속성 발광 링 + 공전 쌍구슬
        ctx.strokeStyle = hexToRgba(def.secondaryColor || def.color, 0.72);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 22, 0, Math.PI * 2);
        ctx.stroke();

        if (def.isSignature) {
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.48)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(t.x, t.y, 24.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        const orbAng = nowSec * 1.3 + t.id;
        ctx.fillStyle = def.color;
        ctx.beginPath();
        ctx.arc(t.x + Math.cos(orbAng) * 22, t.y + Math.sin(orbAng) * 22, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = def.secondaryColor || def.color;
        ctx.beginPath();
        ctx.arc(t.x - Math.cos(orbAng) * 22, t.y - Math.sin(orbAng) * 22, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        drawTier1Ornament(def, t.x, t.y, 17);
      }

      // 2) 선택 강조 링 (이동 중인 원본 타워는 청옥 점선 링으로 대체 강조)
      if (isMovingSource) {
        const movePulse = 0.72 + 0.28 * Math.sin(nowSec * 7.5);
        const moveRingR = (def.tier === 3 ? 30.5 : 26.5) + Math.sin(nowSec * 6) * 1.6;
        ctx.save();
        ctx.translate(t.x, t.y);
        ctx.rotate(nowSec * 1.4);
        ctx.strokeStyle = 'rgba(45, 212, 191, ' + (0.65 + 0.35 * movePulse).toFixed(2) + ')';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([6, 4]);
        ctx.shadowColor = '#2dd4bf';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(0, 0, moveRingR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;
        ctx.restore();
      } else if (isSelected) {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(t.x, t.y, def.tier === 3 ? 29.5 : 25.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3) 타워 본체 받침 & 도형 (v0.5.2 로컬 발사 반동 3.8px 킥백 적용)
      const radius = def.tier === 3 ? 19.5 : (def.tier === 2 ? 18 : 16.5);
      const tAnim = feelState.towerAnim.get(t.id);
      const recoilMag = (tAnim && tAnim.recoil > 0.01) ? (tAnim.recoil * tAnim.recoil * TOWER_RECOIL_MAX_PX) : 0;
      const recoilX = recoilMag > 0 ? (-Math.cos(tAnim.angle) * recoilMag) : 0;
      const recoilY = recoilMag > 0 ? (-Math.sin(tAnim.angle) * recoilMag) : 0;

      ctx.save();
      if (recoilX !== 0 || recoilY !== 0) {
        ctx.translate(recoilX, recoilY);
      }
      if (isMovingSource) {
        ctx.globalAlpha = 0.82;
      }
      ctx.shadowColor = (awDef && awDef.color) || def.glow || def.color;
      ctx.shadowBlur = def.tier === 3 ? (awDef ? 18 : 16) : (def.tier === 2 ? 10 : 5);
      traceShape(def.shape, t.x, t.y, radius);
      const bodyGrad = ctx.createRadialGradient(t.x, t.y - 4, 2, t.x, t.y, radius);
      if (def.tier === 3) {
        bodyGrad.addColorStop(0, awDef ? (awDef.route === 'B' ? '#1d2d45' : '#3a2232') : '#2a2740');
        bodyGrad.addColorStop(1, '#131726');
      } else if (def.tier === 2) {
        bodyGrad.addColorStop(0, '#1e273a');
        bodyGrad.addColorStop(1, '#101622');
      } else {
        bodyGrad.addColorStop(0, '#182233');
        bodyGrad.addColorStop(1, '#0e141f');
      }
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.lineWidth = def.tier === 3 ? (awDef ? 3.0 : 2.8) : (def.tier === 2 ? 2.3 : 2);
      ctx.strokeStyle = (awDef && awDef.color) || def.color;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Tier 2/3 내부 보조 속성 테두리
      if (def.secondaryColor) {
        traceShape(def.shape, t.x, t.y, radius - 4);
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = def.secondaryColor;
        ctx.stroke();
      }

      // 한자 각인
      ctx.font = def.tier >= 2
        ? '800 10.5px ' + FONT_SERIF
        : '800 14px ' + FONT_SERIF;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(8, 11, 18, 0.9)';
      ctx.lineWidth = 2.6;
      ctx.strokeText(def.hanja, t.x, t.y + 0.5);
      ctx.fillStyle = def.tier === 3 ? '#fef08a' : def.color;
      ctx.fillText(def.hanja, t.x, t.y + 0.5);
      ctx.globalAlpha = 1;

      // Tier 3 상단 표식: 제련 ★1~★5 (최우선 · row===0 클램프) / 미제련 각성 성휘(✦) / 기본 신화 별(★)
      if (def.tier === 3) {
        if (refineLv > 0) {
          drawMythicRefineStars(t, awDef);
        } else if (awDef) {
          const crestY = Math.max(9, t.y - 17.5);
          ctx.save();
          ctx.fillStyle = awDef.color || '#fef08a';
          ctx.strokeStyle = 'rgba(8, 11, 18, 0.94)';
          ctx.lineWidth = 2.6;
          ctx.font = '800 11px ' + FONT_SANS;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const crestGlyph = awDef.route === 'B' ? '❖' : '✦';
          ctx.strokeText(crestGlyph, t.x, crestY);
          ctx.fillText(crestGlyph, t.x, crestY);
          ctx.restore();
        } else {
          ctx.fillStyle = '#fef08a';
          ctx.font = '800 10px sans-serif';
          ctx.strokeStyle = 'rgba(8, 11, 18, 0.92)';
          ctx.lineWidth = 2.5;
          ctx.strokeText('★', t.x, t.y - 16);
          ctx.fillText('★', t.x, t.y - 16);
        }
      }
      ctx.restore();

      // 3-b) 진법 이전 원본 타워 배지 (자기 칸 호버 시 '제자리 취소', 그 외 '이동 중' · 경계 클램프)
      if (isMovingSource) {
        const isHoveringOwnCell = Boolean(
          uiState && uiState.hoverCell &&
          uiState.hoverCell.col === t.col &&
          uiState.hoverCell.row === t.row
        );
        const moveTagY = t.row === 0 ? (t.y + 27) : (t.y - (refineLv > 0 ? 31 : 27));
        drawClampedPillLabel(
          isHoveringOwnCell ? '제자리 취소' : '이동 중',
          t.x,
          moveTagY,
          isHoveringOwnCell ? '#fef08a' : '#99f6e4',
          isHoveringOwnCell ? 'rgba(254, 240, 138, 0.85)' : 'rgba(45, 212, 191, 0.85)',
          {
            font: '800 9.5px ' + FONT_SANS,
            padX: 6,
            height: 15,
            radius: 4,
            bgColor: 'rgba(8, 18, 26, 0.94)'
          }
        );
      }

      // 4) [위압] 보스 오라 둔화 디버프 표시 (tower.debuffedByAura · v0.5.2 캔버스 텍스트 다이어트: ▼ 축약)
      if (t.debuffedByAura) {
        const auraPulse = 0.65 + 0.35 * Math.sin(nowSec * 8 + t.id);
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 63, 94, ' + (0.55 + 0.35 * auraPulse).toFixed(2) + ')';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(t.x, t.y, radius + 6.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        const veinOnCell = Engine.getTowerVeinBonus ? Engine.getTowerVeinBonus(t, state) : null;
        const shiftLeftForResonance = Boolean(refineLv > 0 && veinOnCell && veinOnCell.resonant);
        const auraLabelX = shiftLeftForResonance ? (t.x - 14) : t.x;
        const auraLabelY = t.row === DATA.map.rows - 1 ? (t.y - radius - 8) : (t.y + radius + 8);
        ctx.fillStyle = '#f472b6';
        ctx.font = '800 10px ' + FONT_SANS;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(10, 12, 20, 0.9)';
        ctx.lineWidth = 2.5;
        ctx.strokeText('▼', auraLabelX, auraLabelY);
        ctx.fillText('▼', auraLabelX, auraLabelY);
        ctx.restore();
      }

      // 5) 융합 흡수 대상 점멸 하이라이트
      if (isConsumeTarget) {
        const pulseR = 25 + Math.sin(nowSec * 12) * 3;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.8;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(t.x, t.y, pulseR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        const consumeLabelY = t.row === 0 ? (t.y + 29) : (t.y - 29);
        ctx.fillStyle = '#38bdf8';
        ctx.font = '800 10px ' + FONT_SANS;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(8, 12, 20, 0.9)';
        ctx.lineWidth = 2.6;
        ctx.strokeText('흡수 재료', t.x, consumeLabelY);
        ctx.fillText('흡수 재료', t.x, consumeLabelY);

        if (selectedTower && selectedTower.id !== t.id) {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.lineDashOffset = -nowSec * 36;
          ctx.beginPath();
          ctx.moveTo(t.x, t.y);
          ctx.lineTo(selectedTower.x, selectedTower.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 5. 상점 선택 시 배치 호버 프리뷰 (주속성 영맥 SSOT · 수맥 사거리 조건부 · 외곽 클램프)
   * ------------------------------------------------------------------------ */
  function drawShopHoverPreview(state, uiState, theme) {
    if (state.selectedShopSlot === null || !uiState || !uiState.hoverCell) return;
    const slot = state.shop.slots[state.selectedShopSlot];
    if (!slot || slot.sold) return;

    const col = uiState.hoverCell.col;
    const row = uiState.hoverCell.row;
    if (!Engine.isCellInBounds(col, row)) return;

    const cs = DATA.map.cellSize;
    const def = DATA.towers[slot.towerId];
    if (!def) return;

    const maxTowers = Engine.getMaxTowers(state);
    const atCap = maxTowers !== null && state.towers.length >= maxTowers;
    const canPlaceCell = Engine.canBuildAt(state, col, row);
    const valid = !atCap && canPlaceCell && state.gold >= slot.cost;
    const center = Engine.cellToCenter(col, row);
    const vein = Engine.getSpiritVeinAt(state, col, row);
    const veinResonant = Boolean(vein && Engine.isTowerResonantWithVein(def, vein));

    ctx.save();
    ctx.fillStyle = valid ? theme.hoverValid : theme.hoverInvalid;
    ctx.fillRect(col * cs + 2, row * cs + 2, cs - 4, cs - 4);

    if (valid) {
      let veinRangeBonus = 0;
      if (vein && vein.element === 'water' && veinResonant) {
        const wDef = DATA.spiritVeins.water;
        veinRangeBonus = wDef.rangeFlat || 60;
      }
      const previewRange = Math.max(
        DATA.config.minRange || 90,
        Math.min(DATA.config.maxRange, def.range + (state.globalMods.rangeFlat || 0) + veinRangeBonus)
      );
      drawRangeCircle(center.x, center.y, previewRange, def.color, theme);
    }

    // 영맥 호버 피드백 (빈 영맥 타일: 공명 시 발광 링 + 효과 요약 / 비공명 시 감쇠 점선 + 주속성 안내)
    if (vein && canPlaceCell) {
      const vDef = DATA.spiritVeins[vein.element];
      if (vDef) {
        if (veinResonant) {
          ctx.strokeStyle = vDef.color;
          ctx.lineWidth = 2.6;
          ctx.shadowColor = vDef.color;
          ctx.shadowBlur = 9;
          ctx.beginPath();
          ctx.arc(center.x, center.y, 26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.shadowBlur = 0;
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(center.x, center.y, 25, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 외곽 클리핑 방지: row === 0은 하단(center.y + 25), row === 8 등 일반은 상단(center.y - 25) + 좌우 클램프
        const labelY = row === 0 ? (center.y + 25) : (center.y - 25);
        const tagText = veinResonant
          ? ('✦ ' + vDef.name + ' 공명!' + (vDef.shortDesc ? ' (' + vDef.shortDesc + ')' : ''))
          : ('주속성 ' + vDef.hanja + ' 필요 (효과 없음)');
        const tagColor = veinResonant ? vDef.color : '#94a3b8';
        const tagBorder = veinResonant ? hexToRgba(vDef.color, 0.78) : 'rgba(148, 163, 184, 0.44)';

        drawClampedPillLabel(tagText, center.x, labelY, tagColor, tagBorder, {
          font: '800 10px ' + FONT_SANS,
          padX: 7,
          height: 17,
          radius: 5,
          bgColor: 'rgba(8, 12, 20, 0.92)'
        });
      }
    }

    ctx.globalAlpha = valid ? 0.85 : 0.48;
    traceShape(def.shape, center.x, center.y, def.tier === 2 ? 18 : 16.5);
    ctx.fillStyle = '#121824';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = valid ? def.color : '#f43f5e';
    ctx.stroke();

    ctx.fillStyle = valid ? def.color : '#f43f5e';
    ctx.font = def.tier >= 2 ? '800 10.5px ' + FONT_SERIF : '800 13.5px ' + FONT_SERIF;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.hanja, center.x, center.y + 0.5);
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
   * 5-b. 준비 단계 진법 이전 호버 프리뷰 (uiState.movingTowerId · 수맥 +60px SSOT · 외곽 클램프)
   * ------------------------------------------------------------------------ */
  function drawMoveHoverPreview(state, uiState, theme, nowSec) {
    if (!uiState || uiState.movingTowerId === null || state.phase !== 'ready' || !uiState.hoverCell) return;
    const movingTower = Engine.getTowerById(state, uiState.movingTowerId);
    if (!movingTower) return;
    const def = DATA.towers[movingTower.typeId];
    if (!def) return;

    const col = uiState.hoverCell.col;
    const row = uiState.hoverCell.row;
    if (!Engine.isCellInBounds(col, row)) return;

    const cs = DATA.map.cellSize;
    const center = Engine.cellToCenter(col, row);
    const isOwnCell = col === movingTower.col && row === movingTower.row;
    const canPlaceCell = !isOwnCell && Engine.canBuildAt(state, col, row);
    const canAffordMove = Engine.canMoveTower ? Engine.canMoveTower(state, movingTower.id) : true;
    const valid = canPlaceCell && canAffordMove;
    const labelY = row === 0 ? (center.y + 25) : (center.y - 25);

    ctx.save();

    if (isOwnCell) {
      // 자기 칸 호버: 비용 0 제자리 취소 타일 테두리 강조 (라벨은 drawTowers에서 최상단 렌더)
      ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
      ctx.fillRect(col * cs + 2, row * cs + 2, cs - 4, cs - 4);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(col * cs + 3, row * cs + 3, cs - 6, cs - 6);
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    // 타일 바탕 하이라이트 (청옥 유효 vs 붉은 불가)
    ctx.fillStyle = valid ? 'rgba(45, 212, 191, 0.24)' : theme.hoverInvalid;
    ctx.fillRect(col * cs + 2, row * cs + 2, cs - 4, cs - 4);
    ctx.strokeStyle = valid ? 'rgba(94, 234, 212, 0.75)' : 'rgba(244, 63, 94, 0.62)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(col * cs + 2.5, row * cs + 2.5, cs - 5, cs - 5);

    const vein = Engine.getSpiritVeinAt(state, col, row);
    const veinResonant = Boolean(vein && Engine.isTowerResonantWithVein(def, vein));

    if (valid) {
      // 원본 → 대상 청옥 점선 이동 경로선
      ctx.save();
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.78)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -nowSec * 32;
      ctx.beginPath();
      ctx.moveTo(movingTower.x, movingTower.y);
      ctx.lineTo(center.x, center.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 사거리 프리뷰 (수맥 +60px는 주속성 공명 시에만 적용 — drawShopHoverPreview 규칙 100% 일치)
      let veinRangeBonus = 0;
      if (vein && vein.element === 'water' && veinResonant) {
        const wDef = DATA.spiritVeins.water;
        veinRangeBonus = wDef.rangeFlat || 60;
      }
      const previewRange = Math.max(
        DATA.config.minRange || 90,
        Math.min(DATA.config.maxRange, Math.round(def.range + (state.globalMods.rangeFlat || 0) + veinRangeBonus))
      );
      drawRangeCircle(center.x, center.y, previewRange, def.color, theme);
    }

    // 영맥 호버 피드백 (빈 영맥 타일: 공명 시 발광 링 + 효과 / 비공명 시 감쇠 점선 + 주속성 안내)
    if (vein && canPlaceCell) {
      const vDef = DATA.spiritVeins[vein.element];
      if (vDef) {
        if (veinResonant) {
          ctx.strokeStyle = vDef.color;
          ctx.lineWidth = 2.6;
          ctx.shadowColor = vDef.color;
          ctx.shadowBlur = 9;
          ctx.beginPath();
          ctx.arc(center.x, center.y, 26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.shadowBlur = 0;
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(center.x, center.y, 25, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        const tagText = veinResonant
          ? ('✦ ' + vDef.name + ' 공명!' + (vDef.shortDesc ? ' (' + vDef.shortDesc + ')' : ''))
          : ('주속성 ' + vDef.hanja + ' 필요 (효과 없음)');
        const tagColor = veinResonant ? vDef.color : '#94a3b8';
        const tagBorder = veinResonant ? hexToRgba(vDef.color, 0.78) : 'rgba(148, 163, 184, 0.44)';

        drawClampedPillLabel(tagText, center.x, labelY, tagColor, tagBorder, {
          font: '800 10px ' + FONT_SANS,
          padX: 7,
          height: 17,
          radius: 5,
          bgColor: 'rgba(8, 12, 20, 0.92)'
        });
      }
    } else if (!valid) {
      drawClampedPillLabel('이전 불가', center.x, labelY, '#fda4af', 'rgba(244, 63, 94, 0.72)', {
        font: '800 10px ' + FONT_SANS,
        padX: 6,
        height: 16,
        radius: 5,
        bgColor: 'rgba(18, 10, 16, 0.92)'
      });
    }

    // 반투명 타워 실루엣 프리뷰
    const previewR = def.tier === 3 ? 19.5 : (def.tier === 2 ? 18 : 16.5);
    ctx.globalAlpha = valid ? 0.84 : 0.44;
    traceShape(def.shape, center.x, center.y, previewR);
    ctx.fillStyle = '#121824';
    ctx.fill();
    ctx.lineWidth = def.tier === 3 ? 2.5 : 2;
    ctx.strokeStyle = valid ? def.color : '#f43f5e';
    ctx.stroke();

    if (valid && def.secondaryColor) {
      traceShape(def.shape, center.x, center.y, previewR - 4);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = def.secondaryColor;
      ctx.stroke();
    }

    ctx.fillStyle = valid ? (def.tier === 3 ? '#fef08a' : def.color) : '#f43f5e';
    ctx.font = def.tier >= 2 ? '800 10.5px ' + FONT_SERIF : '800 13.5px ' + FONT_SERIF;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.hanja, center.x, center.y + 0.5);
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
   * 6. 보스 [위압] 150px 오라 바닥 링 (적 본체 하단 레이어)
   * ------------------------------------------------------------------------ */
  function drawBossAuraRings(state, nowSec) {
    const auraRadius = DATA.bossAffixes && DATA.bossAffixes.aura ? DATA.bossAffixes.aura.radius : 150;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead || !e.affixes || e.affixes.indexOf('aura') === -1) continue;

      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 3.8 + e.id);

      // 반투명 붉은 위압 영역
      const grad = ctx.createRadialGradient(e.x, e.y, e.radius, e.x, e.y, auraRadius);
      grad.addColorStop(0, 'rgba(244, 63, 94, 0.02)');
      grad.addColorStop(0.75, 'rgba(244, 63, 94, 0.075)');
      grad.addColorStop(1, 'rgba(244, 63, 94, 0.16)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(e.x, e.y, auraRadius, 0, Math.PI * 2);
      ctx.fill();

      // 회전하는 150px 붉은 점선 경계
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(nowSec * 0.35);
      ctx.strokeStyle = 'rgba(244, 63, 94, ' + (0.5 + 0.25 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, auraRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 확장 파동 링
      const waveT = (nowSec * 0.65) % 1;
      const waveR = e.radius + (auraRadius - e.radius) * waveT;
      ctx.strokeStyle = 'rgba(251, 113, 133, ' + ((1 - waveT) * 0.38).toFixed(2) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(e.x, e.y, waveR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 7. 요수 11종 고유 실루엣 + 보스 칭호 5종 + 상태이상 + 체력/보호막/칭호바
   * ------------------------------------------------------------------------ */
  function getEnemyHeading(e, mapId) {
    const ahead = Engine.positionAtDistance((e.progress || 0) + 6, mapId);
    const dx = ahead.x - e.x;
    const dy = ahead.y - e.y;
    if (Math.hypot(dx, dy) < 0.01) return 0;
    return Math.atan2(dy, dx);
  }

  function drawEnemySilhouette(e, heading, nowSec) {
    const r = e.radius;
    const type = e.typeId || 'wolf';

    ctx.save();
    ctx.translate(e.x, e.y);

    if (type === 'wolf') {
      // 혈안 요랑: 뾰족한 두 귀 · 주둥이 · 붉은 눈
      ctx.rotate(heading);
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 1.8;

      ctx.beginPath();
      ctx.moveTo(r * 1.15, 0);
      ctx.lineTo(r * 0.35, -r * 0.65);
      ctx.lineTo(-r * 0.15, -r * 1.05); // 왼귀
      ctx.lineTo(-r * 0.35, -r * 0.55);
      ctx.lineTo(-r * 0.95, -r * 0.45);
      ctx.lineTo(-r * 0.72, 0);
      ctx.lineTo(-r * 0.95, r * 0.45);
      ctx.lineTo(-r * 0.35, r * 0.55);
      ctx.lineTo(-r * 0.15, r * 1.05); // 오른귀
      ctx.lineTo(r * 0.35, r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 혈안(붉은 눈)
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(r * 0.32, -r * 0.25, 1.8, 0, Math.PI * 2);
      ctx.arc(r * 0.32, r * 0.25, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'bat') {
      // 독안개 박쥐: 펄럭이는 박쥐 날개 + 작은 몸통
      const flap = Math.sin(nowSec * 16 + e.id) * 0.36;
      ctx.rotate(heading);
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 1.6;

      // 양쪽 날개
      for (let side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.scale(1, side);
        ctx.beginPath();
        ctx.moveTo(2, 2);
        ctx.quadraticCurveTo(-r * 0.1, r * (1.25 + flap), -r * 0.95, r * (1.0 + flap));
        ctx.quadraticCurveTo(-r * 0.6, r * 0.55, -r * 0.55, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      // 몸통 & 귀
      ctx.beginPath();
      ctx.arc(r * 0.1, 0, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(r * 0.32, -2, 1.4, 0, Math.PI * 2);
      ctx.arc(r * 0.32, 2, 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'armored') {
      // 철갑 천산갑: 육각 중갑 등딱지 + 금속 절개선
      ctx.rotate(heading);
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 2.1;

      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const px = Math.cos(a) * r * (k === 0 ? 1.08 : 0.98);
        const py = Math.sin(a) * r * 0.88;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 철갑 갑옷 마디
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, -r * 0.65);
      ctx.lineTo(-r * 0.35, r * 0.65);
      ctx.moveTo(r * 0.2, -r * 0.68);
      ctx.lineTo(r * 0.2, r * 0.68);
      ctx.stroke();

      // 금속 광택
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.12, -r * 0.5);
      ctx.lineTo(r * 0.45, -r * 0.25);
      ctx.stroke();
    } else if (type === 'fox') {
      // 질풍 영호: 날렵한 여우 머리 + 3갈래 흐르는 청풍 꼬리
      ctx.rotate(heading);
      const sway = Math.sin(nowSec * 12 + e.id) * 3.2;

      // 3갈래 영혼 꼬리
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      for (let t = -1; t <= 1; t++) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.4, t * 2);
        ctx.quadraticCurveTo(-r * 1.1, t * 5 + sway * 0.6, -r * 1.65, t * 7.5 + sway);
        ctx.stroke();
      }

      // 날렵한 영호 몸체
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(r * 1.2, 0);
      ctx.lineTo(r * 0.15, -r * 0.65);
      ctx.lineTo(-r * 0.45, -r * 0.95);
      ctx.lineTo(-r * 0.65, 0);
      ctx.lineTo(-r * 0.45, r * 0.95);
      ctx.lineTo(r * 0.15, r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#083344';
      ctx.beginPath();
      ctx.arc(r * 0.35, -2.4, 1.5, 0, Math.PI * 2);
      ctx.arc(r * 0.35, 2.4, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'golem') {
      // 흑암 석괴: 거친 바위 다각형 + 빛나는 호박색 룬 균열
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 2.2;
      const pts = [
        [0, -r * 1.02],
        [r * 0.82, -r * 0.65],
        [r * 1.04, r * 0.12],
        [r * 0.68, r * 0.92],
        [-r * 0.12, r * 1.0],
        [-r * 0.88, r * 0.68],
        [-r * 1.0, -r * 0.25],
        [-r * 0.65, -r * 0.85]
      ];
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 균열 룬 빛
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, -r * 0.2);
      ctx.lineTo(0, r * 0.1);
      ctx.lineTo(r * 0.48, -r * 0.25);
      ctx.moveTo(0, r * 0.1);
      ctx.lineTo(-r * 0.15, r * 0.55);
      ctx.stroke();
    } else if (type === 'swarm') {
      // 혈염 요충: 집게 턱 + 갑충 절지
      ctx.rotate(heading);
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 1.6;

      // 앞 집게 2개
      ctx.beginPath();
      ctx.moveTo(r * 0.65, -3);
      ctx.lineTo(r * 1.25, -5);
      ctx.moveTo(r * 0.65, 3);
      ctx.lineTo(r * 1.25, 5);
      ctx.stroke();

      // 타원형 곤충 본체
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.95, r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 등 중앙 분할선
      ctx.strokeStyle = '#881337';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, 0);
      ctx.lineTo(r * 0.65, 0);
      ctx.stroke();
    } else if (type === 'general') {
      // 고대 요장: 뿔 달린 요마 투구 + 견갑 + 화염 관
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 2.1;

      // 좌우 뿔
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.55);
      ctx.quadraticCurveTo(-r * 1.05, -r * 1.1, -r * 0.4, -r * 1.25);
      ctx.lineTo(-r * 0.22, -r * 0.72);
      ctx.moveTo(r * 0.55, -r * 0.55);
      ctx.quadraticCurveTo(r * 1.05, -r * 1.1, r * 0.4, -r * 1.25);
      ctx.lineTo(r * 0.22, -r * 0.72);
      ctx.fill();
      ctx.stroke();

      // 육각 장갑 본체
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.95);
      ctx.lineTo(r * 0.95, -r * 0.35);
      ctx.lineTo(r * 0.78, r * 0.82);
      ctx.lineTo(0, r * 1.0);
      ctx.lineTo(-r * 0.78, r * 0.82);
      ctx.lineTo(-r * 0.95, -r * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 강렬한 투구 눈빛
      ctx.fillStyle = '#0c1018';
      ctx.fillRect(-r * 0.5, -2.5, r, 4.5);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-r * 0.34, -1.2, 4, 2);
      ctx.fillRect(r * 0.34 - 4, -1.2, 4, 2);
    } else if (type === 'splitMinion') {
      // 분열 요수: 보랏빛 잔영 도깨비불
      ctx.rotate(heading);
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(r * 1.1, 0);
      ctx.quadraticCurveTo(r * 0.3, -r * 0.95, -r * 0.6, -r * 0.5);
      ctx.lineTo(-r * 1.15, 0);
      ctx.lineTo(-r * 0.6, r * 0.5);
      ctx.quadraticCurveTo(r * 0.3, r * 0.95, r * 1.1, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r * 0.25, 0, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'midboss1') {
      // 5파 중보스 철갑 요수장: 쌍금각 + 중갑 방패 견갑 + 將
      drawBossCrownHorns(r, '#fef08a', '#92400e', 1.0);
      ctx.fillStyle = e.color;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (Math.PI / 4) * k - Math.PI / 8;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 내부 장식 링
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#0c1018';
      ctx.font = '900 13px ' + FONT_SERIF;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('將', 0, 1);
    } else if (type === 'midboss2') {
      // 10파 대보스 천년 요수왕: 3첨 왕관 뿔 + 화염 망토 오라 + 王
      drawBossCrownHorns(r, '#fed7aa', '#9f1239', 1.18);

      // 톱니 요왕 광륜
      ctx.save();
      ctx.rotate(nowSec * 0.6);
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let k = 0; k < 12; k++) {
        const a = (Math.PI / 6) * k;
        const rr = k % 2 === 0 ? r + 5.5 : r + 1.5;
        if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      const grad = ctx.createRadialGradient(0, -4, 3, 0, 0, r);
      grad.addColorStop(0, '#fda4af');
      grad.addColorStop(0.65, e.color);
      grad.addColorStop(1, '#9f1239');
      ctx.fillStyle = grad;
      ctx.strokeStyle = e.stroke;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0c1018';
      ctx.font = '900 13.5px ' + FONT_SERIF;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('王', 0, 1);
    } else {
      // 15파 최종보스 / 무한보스 태고 마존: 회전 마존 광배 + 거대 쌍마각 + 尊
      ctx.save();
      ctx.rotate(-nowSec * 0.8);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let k = 0; k < 8; k++) {
        const a = (Math.PI / 4) * k;
        ctx.fillStyle = k % 2 === 0 ? '#fef08a' : '#f43f5e';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (r + 7), Math.sin(a) * (r + 7), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      drawBossCrownHorns(r, '#fef08a', '#881337', 1.32);

      const grad = ctx.createRadialGradient(0, -5, 4, 0, 0, r);
      grad.addColorStop(0, '#fb7185');
      grad.addColorStop(0.55, '#e11d48');
      grad.addColorStop(1, '#4c0519');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 마존 내곽 금선
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.65)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, r - 4.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.font = '900 15px ' + FONT_SERIF;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#2a0612';
      ctx.lineWidth = 2.6;
      ctx.strokeText('尊', 0, 1);
      ctx.fillText('尊', 0, 1);
    }

    ctx.restore();
  }

  function drawBossCrownHorns(r, fill, stroke, scale) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.8;
    for (let side = -1; side <= 1; side += 2) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.45, -r * 0.65);
      ctx.quadraticCurveTo(side * r * 1.15 * scale, -r * 0.95 * scale, side * r * 0.72 * scale, -r * 1.38 * scale);
      ctx.quadraticCurveTo(side * r * 0.55, -r * 0.92, side * r * 0.2, -r * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnemies(state, nowSec) {
    const mapId = state.mapId || DATA.config.defaultMapId;
    const dashCfg = DATA.bossAffixes && DATA.bossAffixes.dash ? DATA.bossAffixes.dash : { telegraphDuration: 0.8 };

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;

      const heading = getEnemyHeading(e, mapId);
      const isBossLike = Boolean(e.isBoss || e.isFinalBoss || e.isMidBoss);
      const affixes = e.affixes || [];

      ctx.save();

      // 1) [질풍] 돌진 중 잔상 + 속도선 (본체 뒤 경로 따라 렌더링)
      if (e.dashActiveTimer > 0) {
        const ghostOffsets = [22, 11];
        for (let g = 0; g < ghostOffsets.length; g++) {
          const gp = Engine.positionAtDistance(Math.max(0, e.progress - ghostOffsets[g]), mapId);
          ctx.save();
          ctx.globalAlpha = g === 0 ? 0.22 : 0.4;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, e.radius * (g === 0 ? 0.82 : 0.92), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 속도선 스트릭
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(heading);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        for (let s = -1; s <= 1; s++) {
          ctx.beginPath();
          ctx.moveTo(-e.radius - 4, s * 8);
          ctx.lineTo(-e.radius - 22 - (s === 0 ? 6 : 0), s * 10);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 2) [질풍] 돌진 예고 수축 경고 링 (dashTelegraphTimer > 0)
      if (e.dashTelegraphTimer > 0) {
        const ratio = Math.max(0, Math.min(1, e.dashTelegraphTimer / (dashCfg.telegraphDuration || 0.8)));
        const shrinkR = e.radius + 5 + ratio * 30;
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 63, 94, ' + (0.95 - ratio * 0.35).toFixed(2) + ')';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(e.x, e.y, shrinkR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 3) [재생] 녹색 펄스 테두리 (재생 중일 때, 독 억제 시 흐려짐)
      if (e.regenPerSec > 0 && e.hp < e.maxHp) {
        const enragedRegen = Boolean(e.hasRegenAffix && e.hp <= e.maxHp * 0.5);
        const rp = 0.45 + 0.55 * Math.sin(nowSec * (enragedRegen ? 8 : 5) + e.id);
        ctx.strokeStyle = e.statuses.poison
          ? 'rgba(148, 163, 184, 0.38)'
          : 'rgba(74, 222, 128, ' + ((enragedRegen ? 0.5 : 0.3) + rp * 0.38).toFixed(2) + ')';
        ctx.lineWidth = enragedRegen ? 3 : 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 4.5 + rp * 1.8, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 4) 보스/중보스 기본 경고 오라
      if (e.isFinalBoss || e.isBoss) {
        const pulse = 0.55 + 0.45 * Math.sin(nowSec * 6);
        ctx.strokeStyle = 'rgba(244, 63, 94, ' + (0.45 + 0.35 * pulse).toFixed(2) + ')';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 5 + pulse * 2, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.isMidBoss) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 5) 바닥 그림자
      ctx.fillStyle = 'rgba(4, 7, 12, 0.45)';
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + e.radius * 0.62, e.radius * 0.85, e.radius * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();

      // 6) 요수 고유 실루엣 본체 + v0.5.2 로컬 피격 백색 플래시 (0.065초 · DoT 필터링)
      drawEnemySilhouette(e, heading, nowSec);
      const eAnim = feelState.enemyAnim.get(e.id);
      if (eAnim && eAnim.flashTimer > 0) {
        const fRatio = Math.max(0, Math.min(1, eAnim.flashTimer / ENEMY_FLASH_DURATION));
        ctx.save();
        ctx.fillStyle = 'rgba(255, 250, 238, ' + (0.72 * fRatio).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * 0.96, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(254, 240, 138, ' + (0.85 * fRatio).toFixed(2) + ')';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      // 7) [분열] 미사용 분열 임계치 공전 보라 핵 표시 (시각 예고)
      if (affixes.indexOf('split') !== -1 && e.splitThresholdsUsed) {
        let remSplits = 0;
        for (let s = 0; s < e.splitThresholdsUsed.length; s++) {
          if (!e.splitThresholdsUsed[s]) remSplits += 1;
        }
        for (let s = 0; s < remSplits; s++) {
          const ang = nowSec * 2.2 + s * Math.PI;
          const ox = e.x + Math.cos(ang) * (e.radius + 9);
          const oy = e.y + Math.sin(ang) * (e.radius + 9);
          ctx.fillStyle = '#c084fc';
          ctx.strokeStyle = '#f5d0fe';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(ox, oy, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // 8) [철갑] 청백색 육각 방벽 링 (shield > 0)
      if (e.shield > 0) {
        const sPulse = 0.8 + 0.2 * Math.sin(nowSec * 7 + e.id);
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(nowSec * 0.55);
        traceShape('hexagon', 0, 0, e.radius + 6.5);
        ctx.fillStyle = 'rgba(186, 230, 253, 0.2)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(224, 242, 254, ' + (0.78 + 0.22 * sPulse).toFixed(2) + ')';
        ctx.lineWidth = 2.4;
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();
      }

      // 9) 상태이상 오버레이 (둔화 / 독 / 화상 / 빙결 / 경직 / 방깎 / 재생+)
      if (e.statuses.slow) {
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (e.statuses.poison) {
        ctx.fillStyle = 'rgba(45, 212, 191, 0.34)';
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * 0.82, 0, Math.PI * 2);
        ctx.fill();
        const bubY = e.y - e.radius * 0.3 + Math.sin(nowSec * 8 + e.id) * 2.5;
        ctx.fillStyle = '#5eead4';
        ctx.beginPath();
        ctx.arc(e.x - e.radius * 0.45, bubY, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (e.statuses.burn) {
        const flicker = Math.sin(nowSec * 15 + e.id) * 2.2;
        ctx.fillStyle = '#ff5a36';
        ctx.beginPath();
        ctx.arc(e.x + e.radius * 0.55, e.y - e.radius * 0.45 + flicker, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(e.x + e.radius * 0.55, e.y - e.radius * 0.45 + flicker, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      if (e.statuses.freeze) {
        traceShape('hexagon', e.x, e.y, e.radius + 3.5);
        ctx.fillStyle = 'rgba(147, 197, 253, 0.44)';
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2.1;
        ctx.stroke();
      }

      if (e.statuses.stun) {
        ctx.fillStyle = '#fef08a';
        for (let s = 0; s < 2; s++) {
          const ang = nowSec * 6.5 + s * Math.PI;
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(ang) * (e.radius * 0.72), e.y - e.radius - 4, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (e.statuses.armorShred) {
        ctx.fillStyle = '#f59e0b';
        ctx.font = '800 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('▼', e.x - e.radius - 6, e.y + 1);
      }

      // [팔문금쇄] 취약 디버프 표식 (자홍/진홍 점선 링 + 갈라진 마름모 표식)
      if (e.statuses && e.statuses.vulnerable && e.statuses.vulnerable.remaining > 0) {
        const vPulse = 0.62 + 0.38 * Math.sin(nowSec * 7.5 + e.id);
        ctx.save();
        ctx.strokeStyle = 'rgba(236, 72, 153, ' + (0.48 + 0.36 * vPulse).toFixed(2) + ')';
        ctx.lineWidth = 1.65;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 5.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // 우하단 균열 마름모 마크
        const dx = e.x + e.radius * 0.72;
        const dy = e.y + e.radius * 0.58;
        const dr = 4.2;
        ctx.fillStyle = '#ec4899';
        ctx.strokeStyle = '#fbcfe8';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(dx, dy - dr);
        ctx.lineTo(dx + dr * 0.85, dy);
        ctx.lineTo(dx, dy + dr);
        ctx.lineTo(dx - dr * 0.85, dy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 내부 균열선
        ctx.strokeStyle = '#1f0716';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(dx - 1.6, dy - 2.1);
        ctx.lineTo(dx + 0.7, dy);
        ctx.lineTo(dx - 0.8, dy + 2.1);
        ctx.stroke();
        ctx.restore();
      }

      if (e.regenPerSec > 0 && e.hp < e.maxHp) {
        const p = 0.55 + 0.45 * Math.sin(nowSec * 6 + e.id);
        ctx.fillStyle = e.statuses.poison ? 'rgba(148, 163, 184, 0.75)' : 'rgba(74, 222, 128, ' + p.toFixed(2) + ')';
        ctx.font = '800 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', e.x + e.radius + 7, e.y + 1);
      }

      // 10) 체력바 + [철갑] 청백색 보호막 게이지 + 보스 칭호 태그 배지
      const bw = e.isBoss ? 56 : (e.isMidBoss ? 46 : (e.isSplitMinion ? 22 : 28));
      const bh = e.isBoss ? 6 : (e.isMidBoss ? 5 : 4);
      const bx = e.x - bw * 0.5;
      const by = e.y - e.radius - (isBossLike ? 13 : 10);
      const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));

      ctx.fillStyle = 'rgba(8, 12, 20, 0.9)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = e.isBoss
        ? '#f43f5e'
        : (e.isMidBoss ? '#fbbf24' : (ratio > 0.5 ? '#4ade80' : (ratio > 0.25 ? '#fbbf24' : '#f43f5e')));
      ctx.fillRect(bx, by, bw * ratio, bh);

      // [철갑] 보호막 게이지 (HP바 위 청백색 겹침 게이지 + 상단 별도 방벽 바)
      if (e.shield > 0 && e.maxShield > 0) {
        const shieldRatio = Math.max(0, Math.min(1, e.shield / e.maxShield));
        const sy = by - 4.5;
        ctx.fillStyle = 'rgba(8, 16, 28, 0.9)';
        ctx.fillRect(bx - 1, sy - 1, bw + 2, 4);
        const sGrad = ctx.createLinearGradient(bx, sy, bx + bw, sy);
        sGrad.addColorStop(0, '#bae6fd');
        sGrad.addColorStop(0.5, '#f0f9ff');
        sGrad.addColorStop(1, '#38bdf8');
        ctx.fillStyle = sGrad;
        ctx.fillRect(bx, sy, bw * shieldRatio, 2.5);
      }

      // 보스 상단 칭호 태그 배지 (예: [철갑] [위압])
      if (isBossLike && affixes.length > 0) {
        const tagY = (e.shield > 0 ? by - 13 : by - 9.5);
        const tags = [];
        for (let a = 0; a < affixes.length; a++) {
          const ad = DATA.bossAffixes[affixes[a]];
          if (ad) tags.push(ad);
        }
        if (tags.length > 0) {
          ctx.font = '800 9.5px ' + FONT_SANS;
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'center';
          const pillGap = 3;
          let totalW = 0;
          const widths = [];
          for (let a = 0; a < tags.length; a++) {
            const tw = ctx.measureText(tags[a].tag).width + 8;
            widths.push(tw);
            totalW += tw + (a > 0 ? pillGap : 0);
          }
          let curX = e.x - totalW * 0.5;
          for (let a = 0; a < tags.length; a++) {
            const tw = widths[a];
            ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
            ctx.strokeStyle = hexToRgba(tags[a].color, 0.78);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(curX, tagY - 6.5, tw, 13, 4) : ctx.rect(curX, tagY - 6.5, tw, 13);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = tags[a].color;
            ctx.fillText(tags[a].tag, curX + tw * 0.5, tagY + 0.5);
            curX += tw + pillGap;
          }
        }
      }

      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 8. 투사체 (속성별 도형 · 잔광 꼬리 · 2/3속성 이중/삼중 코어)
   * ------------------------------------------------------------------------ */
  function drawProjectiles(state) {
    for (let i = 0; i < state.projectiles.length; i++) {
      const p = state.projectiles[i];
      const ang = Math.atan2(p.lastTargetY - p.y, p.lastTargetX - p.x);
      const scale = p.tier === 3 ? 1.32 : (p.tier === 2 ? 1.14 : 1.0);
      const s = 5.2 * scale;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      // 방향성 잔광 꼬리
      const tailLen = p.tier === 3 ? 16 : (p.tier === 2 ? 12 : 9);
      const tailGrad = ctx.createLinearGradient(-tailLen, 0, 0, 0);
      tailGrad.addColorStop(0, hexToRgba(p.color, 0));
      tailGrad.addColorStop(1, hexToRgba(p.color, 0.65));
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = s * 0.72;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-tailLen, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();

      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.secondaryColor || '#0c1018';
      ctx.lineWidth = p.tier >= 2 ? 1.8 : 1.1;
      if (p.tier >= 2) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = p.tier === 3 ? 9 : 5;
      }

      ctx.beginPath();
      if (p.projectileShape === 'diamond') {
        ctx.moveTo(s * 1.45, 0);
        ctx.lineTo(0, s * 0.68);
        ctx.lineTo(-s * 1.1, 0);
        ctx.lineTo(0, -s * 0.68);
        ctx.closePath();
      } else if (p.projectileShape === 'leaf') {
        ctx.moveTo(s * 1.35, 0);
        ctx.quadraticCurveTo(0, s * 0.9, -s, 0);
        ctx.quadraticCurveTo(0, -s * 0.9, s * 1.35, 0);
      } else if (p.projectileShape === 'droplet') {
        ctx.moveTo(s * 1.25, 0);
        ctx.arc(-s * 0.15, 0, s * 0.72, Math.PI * 0.35, Math.PI * 1.65);
        ctx.closePath();
      } else if (p.projectileShape === 'rock') {
        ctx.rect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
      } else {
        ctx.arc(0, 0, s * 0.88, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      if (p.secondaryColor) {
        ctx.fillStyle = p.tertiaryColor || p.secondaryColor;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 9. 6종 전역 시너지 · 보스 칭호 발동 VFX + 플로팅 텍스트
   * ------------------------------------------------------------------------ */
  function drawVfxAndTexts(state) {
    for (let i = 0; i < state.vfx.length; i++) {
      const v = state.vfx[i];
      const t = Math.min(1, v.age / v.duration);
      const alpha = 1 - t;

      ctx.save();
      if (v.kind === 'ring') {
        const r = Math.max(4, v.maxRadius * (0.22 + 0.78 * t));
        ctx.globalAlpha = alpha * 0.78;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 2.8 * (1 - t * 0.45);
        ctx.beginPath();
        ctx.arc(v.x, v.y, r, 0, Math.PI * 2);
        ctx.stroke();

        // 내부 잔향 링 (폭발·분열·보호막 타격감 강화)
        ctx.globalAlpha = alpha * 0.42;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(v.x, v.y, r * 0.68, 0, Math.PI * 2);
        ctx.stroke();
      } else if (v.kind === 'beam') {
        const mx = (v.x1 + v.x2) * 0.5 + ((i % 2 === 0 ? 1 : -1) * 7 * alpha);
        const my = (v.y1 + v.y2) * 0.5 + ((i % 2 === 0 ? -1 : 1) * 7 * alpha);

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = (v.width || 3) * (1 - t * 0.35) + 1.5;
        ctx.shadowColor = v.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(v.x1, v.y1);
        ctx.lineTo(mx, my);
        ctx.lineTo(v.x2, v.y2);
        ctx.stroke();

        // 백열 중심선
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, (v.width || 3) * 0.4 * alpha);
        ctx.beginPath();
        ctx.moveTo(v.x1, v.y1);
        ctx.lineTo(mx, my);
        ctx.lineTo(v.x2, v.y2);
        ctx.stroke();
      } else if (v.kind === 'lightning') {
        // 오행조화·신화 각성 하늘 낙뢰 기둥 + 지상 룬 파동
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 6 * alpha + 1.5;
        ctx.shadowColor = v.color;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.moveTo(v.x - 12, Math.max(0, v.y - 168));
        ctx.lineTo(v.x + 9, v.y - 102);
        ctx.lineTo(v.x - 7, v.y - 48);
        ctx.lineTo(v.x, v.y);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2 * alpha + 0.6;
        ctx.stroke();

        ctx.strokeStyle = v.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(v.x, v.y, v.radius * (0.28 + 0.72 * t), 0, Math.PI * 2);
        ctx.stroke();
      } else if (v.kind === 'freeze') {
        ctx.globalAlpha = alpha * 0.92;
        const fr = v.radius * (0.62 + 0.48 * t);
        traceShape('hexagon', v.x, v.y, fr);
        ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (v.kind === 'quake') {
        ctx.globalAlpha = alpha * 0.82;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 3.2 * alpha + 1;
        const qr = v.maxRadius * (0.2 + 0.8 * t);
        ctx.beginPath();
        ctx.arc(v.x, v.y, qr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(v.x, v.y, v.maxRadius * (0.1 + 0.55 * t), 0, Math.PI * 2);
        ctx.stroke();

        // 방사형 지면 균열선
        ctx.lineWidth = 1.6 * alpha;
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k + 0.2;
          ctx.beginPath();
          ctx.moveTo(v.x + Math.cos(a) * (qr * 0.35), v.y + Math.sin(a) * (qr * 0.35));
          ctx.lineTo(v.x + Math.cos(a) * (qr * 0.92), v.y + Math.sin(a) * (qr * 0.92));
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    for (let i = 0; i < state.floatingTexts.length; i++) {
      const ft = state.floatingTexts[i];
      const alpha = Math.max(0, 1 - ft.age / ft.duration);
      const size = Math.round(12 * (ft.scale || 1));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 ' + size + 'px ' + FONT_SANS;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(8, 12, 20, 0.94)';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 10. v0.4.2 타격감 로컬 히트-플래시 / 수묵 충격파 / 화면 외곽 비네트
   * ------------------------------------------------------------------------ */
  function drawFeelEffects() {
    if (feelState.effects.length === 0) return;

    for (let i = 0; i < feelState.effects.length; i++) {
      const fx = feelState.effects[i];
      const t = Math.max(0, Math.min(1, fx.age / fx.duration));
      const alpha = 1 - t;
      const easeOut = 1 - alpha * alpha;

      ctx.save();
      if (fx.kind === 'critGlint') {
        // 치명타 금빛 십자 섬광 (0.14s)
        const arm = fx.maxRadius * (0.45 + 0.55 * easeOut);
        const thick = 2.4 * alpha + 0.5;
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angleOffset);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = thick;
        ctx.lineCap = 'round';
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 8;

        ctx.beginPath();
        ctx.moveTo(-arm, 0);
        ctx.lineTo(arm, 0);
        ctx.moveTo(0, -arm);
        ctx.lineTo(0, arm);
        ctx.stroke();

        // 대각 보조 섬광 + 백금 코어
        const diag = arm * 0.52;
        ctx.lineWidth = thick * 0.65;
        ctx.beginPath();
        ctx.moveTo(-diag, -diag);
        ctx.lineTo(diag, diag);
        ctx.moveTo(diag, -diag);
        ctx.lineTo(-diag, diag);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.fillStyle = fx.accent;
        ctx.beginPath();
        ctx.arc(0, 0, 3.2 * alpha + 0.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'inkBurst') {
        // 신화 융합 / 경지 돌파: 금옥(金玉) 수묵 확장 링 + 8방 영기 광선
        const r = Math.max(10, fx.maxRadius * (0.18 + 0.82 * easeOut));
        ctx.translate(fx.x, fx.y);

        // 외곽 금빛 주링
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 3.4 * alpha + 1.1;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // 내곽 청옥 점선 진법 링
        ctx.save();
        ctx.rotate(fx.angleOffset + t * 0.8);
        ctx.globalAlpha = alpha * 0.72;
        ctx.strokeStyle = fx.accent;
        ctx.lineWidth = 2.0 * alpha + 0.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // 8방 짧은 영기 발산선
        ctx.globalAlpha = alpha * 0.55;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 1.4;
        for (let k = 0; k < 8; k++) {
          const a = fx.angleOffset + (Math.PI * 0.25) * k;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
          ctx.lineTo(Math.cos(a) * (r * 1.08), Math.sin(a) * (r * 1.08));
          ctx.stroke();
        }
      } else if (fx.kind === 'bossWave') {
        // 보스 출현 / 보스 처치: 적금(赤金) 수묵 충격파 + 4방 붓질 호
        const r = Math.max(12, fx.maxRadius * (0.16 + 0.84 * easeOut));
        ctx.translate(fx.x, fx.y);

        ctx.globalAlpha = alpha * 0.86;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 4.2 * alpha + 1.2;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // 대비 내곽 링
        ctx.globalAlpha = alpha * 0.68;
        ctx.strokeStyle = fx.accent;
        ctx.lineWidth = 2.2 * alpha + 0.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
        ctx.stroke();

        // 4방 수묵 붓질 외곽 호
        ctx.globalAlpha = alpha * 0.6;
        ctx.strokeStyle = fx.accent;
        ctx.lineWidth = 2.6 * alpha + 0.6;
        for (let k = 0; k < 4; k++) {
          const startA = fx.angleOffset + (Math.PI * 0.5) * k + t * 0.6;
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.12, startA, startA + 0.52);
          ctx.stroke();
        }
      } else if (fx.kind === 'leakPulse') {
        // 수련처 유출: 붉은 경계 충격 링
        const r = Math.max(8, fx.maxRadius * (0.24 + 0.76 * easeOut));
        ctx.globalAlpha = alpha * 0.82;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 3.2 * alpha + 1;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.55;
        ctx.strokeStyle = fx.accent;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r * 0.65, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (fx.kind === 'awakenBurst') {
        // 신화 2택1 분기 각성: 금옥 수묵 성광 충격파 + 회전 팔방 광선
        const r = Math.max(12, fx.maxRadius * (0.16 + 0.84 * easeOut));
        ctx.translate(fx.x, fx.y);

        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 3.8 * alpha + 1.2;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // 내곽 청옥·금 점선 진법 링
        ctx.save();
        ctx.rotate(fx.angleOffset - t * 1.1);
        ctx.globalAlpha = alpha * 0.76;
        ctx.strokeStyle = fx.accent;
        ctx.lineWidth = 2.2 * alpha + 0.7;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // 8방 성광 방사선 + 다이아몬드 섬광
        ctx.globalAlpha = alpha * 0.68;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 1.6;
        for (let k = 0; k < 8; k++) {
          const a = fx.angleOffset + (Math.PI * 0.25) * k;
          const inner = r * (k % 2 === 0 ? 0.62 : 0.78);
          const outer = r * (k % 2 === 0 ? 1.15 : 1.02);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
          ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
          ctx.stroke();
        }
      } else if (fx.kind === 'refineBurst') {
        // 무한 신화 제련(★1~★5): 찬란한 성광 금빛 확산 링 + 5방 별빛 섬광
        const r = Math.max(10, fx.maxRadius * (0.2 + 0.8 * easeOut));
        ctx.translate(fx.x, fx.y);

        ctx.globalAlpha = alpha * 0.88;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 3.2 * alpha + 1.0;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.globalAlpha = alpha * 0.62;
        ctx.strokeStyle = fx.accent;
        ctx.lineWidth = 1.8 * alpha + 0.5;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
        ctx.stroke();

        // 5방 공전 성광 미세별
        ctx.globalAlpha = alpha * 0.92;
        ctx.fillStyle = '#fef9c3';
        for (let k = 0; k < 5; k++) {
          const a = fx.angleOffset + (Math.PI * 2 * k) / 5 + t * 0.9;
          drawMicroStar(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88, 4.4 * alpha + 1.2, 2.0 * alpha + 0.6);
          ctx.fill();
        }
      } else if (fx.kind === 'moveRipple') {
        // 준비 단계 진법 이전: 청옥 순간이동 이중 파문 링 (무셰이크)
        const r = Math.max(8, fx.maxRadius * (0.26 + 0.74 * easeOut));
        ctx.globalAlpha = alpha * 0.86;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 2.6 * alpha + 0.8;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.globalAlpha = alpha * 0.58;
        ctx.strokeStyle = fx.accent;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r * 0.64, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.globalAlpha = alpha * 0.2;
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'placeRipple') {
        // 진법 배치 / 융합: 은은한 청옥·금빛 파문 링 (0.18s)
        const r = Math.max(8, fx.maxRadius * (0.35 + 0.65 * easeOut));
        ctx.globalAlpha = alpha * 0.78;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 2.4 * alpha + 0.8;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.22;
        ctx.fillStyle = fx.accent;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFeelVignette(W, H) {
    if (feelState.vignetteTimer <= 0 || feelState.vignetteDuration <= 0 || feelState.vignetteAlpha <= 0) {
      return;
    }
    const tNorm = Math.max(0, Math.min(1, feelState.vignetteTimer / feelState.vignetteDuration));
    const effectiveAlpha = Math.min(0.2, feelState.vignetteAlpha * tNorm);
    if (effectiveAlpha <= 0.004) return;

    ctx.save();
    const grad = ctx.createRadialGradient(
      W * 0.5,
      H * 0.5,
      Math.min(W, H) * 0.28,
      W * 0.5,
      H * 0.5,
      W * 0.66
    );
    grad.addColorStop(0, hexToRgba(feelState.vignetteColor, 0));
    grad.addColorStop(0.68, hexToRgba(feelState.vignetteColor, effectiveAlpha * 0.35));
    grad.addColorStop(1, hexToRgba(feelState.vignetteColor, effectiveAlpha));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 캔버스 외곽 미세 발광 테두리 (셰이크 비적용 고정 좌표)
    ctx.strokeStyle = hexToRgba(feelState.vignetteColor, effectiveAlpha * 0.9);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(1.25, 1.25, W - 2.5, H - 2.5);
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
   * 메인 렌더 (시각 위계: 배경 < 영맥 < 장판 < 프리뷰 < 타워 < 위압오라 < 요수/보스 < 투사체 < VFX < 타격감 < 비네트)
   * ------------------------------------------------------------------------ */
  function render(state, uiState) {
    if (!canvas || !ctx) return;
    syncCanvasDpr();
    const theme = getTheme();
    const nowSec = performance.now() * 0.001;
    const W = DATA.map.width;
    const H = DATA.map.height;

    const dt = updateFeel(nowSec);
    updateEntityAnims(state, dt);
    const shake = getShakeOffset(nowSec);

    // 외곽 심(Seam) 노출 차단: translate 직전 캔버스 전체 배경 채움
    ctx.fillStyle = '#080b12';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }

    drawBackgroundAndPortals(state, theme, nowSec);
    drawSpiritVeins(state, nowSec);
    drawHazards(state, nowSec);
    drawShopHoverPreview(state, uiState, theme);
    drawMoveHoverPreview(state, uiState, theme, nowSec);
    drawTowers(state, uiState, theme, nowSec);
    drawBossAuraRings(state, nowSec);
    drawEnemies(state, nowSec);
    drawProjectiles(state);
    drawVfxAndTexts(state);
    drawFeelEffects();

    ctx.restore();

    // 화면 외곽 비네트 플래시는 흔들리지 않는 고정 캔버스 좌표에 렌더
    drawFeelVignette(W, H);
  }

  window.GameRender = {
    init: init,
    syncCanvasDpr: syncCanvasDpr,
    clientToLogical: clientToLogical,
    logicalToCell: logicalToCell,
    pushFeelEvents: pushFeelEvents,
    resetFeel: resetFeel,
    render: render
  };
})();
