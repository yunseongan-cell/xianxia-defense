/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.3 — 캔버스 렌더러 (window.GameRender)
 * --------------------------------------------------------------------------
 * - state 절대 수정 금지 (읽기 전용)
 * - DPR 보정 + getBoundingClientRect() 논리 좌표(960x540) 매핑
 * - Tier 3 신화 전용 회전 오라, 6종 시너지 이펙트(검기/독폭발/빙결/화상/지진/낙뢰)
 * - 융합 흡수 대상 점멸 하이라이트 & 상점 배치 프리뷰
 * ========================================================================== */

(function () {
  'use strict';

  const DATA = window.GAME_DATA;
  const Engine = window.GameEngine;

  let canvas = null;
  let ctx = null;
  let currentDpr = 1;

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

  /* ------------------------------------------------------------------------
   * 1. 배경 그리드 & 동굴 길목
   * ------------------------------------------------------------------------ */
  function drawGridAndPath(theme) {
    const W = DATA.map.width;
    const H = DATA.map.height;
    const cs = DATA.map.cellSize;
    const cols = DATA.map.cols;
    const rows = DATA.map.rows;

    ctx.fillStyle = theme.canvasBg;
    ctx.fillRect(0, 0, W, H);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (Engine.isPathCell(c, r)) continue;
        ctx.fillStyle = (c + r) % 2 === 0 ? theme.gridCell : theme.gridCellAlt;
        ctx.fillRect(c * cs, r * cs, cs, cs);
        ctx.strokeStyle = theme.gridLine;
        ctx.lineWidth = 1;
        ctx.strokeRect(c * cs + 0.5, r * cs + 0.5, cs - 1, cs - 1);
      }
    }

    const pts = Engine.PATH.points;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = theme.pathEdge;
    ctx.lineWidth = cs - 4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    ctx.strokeStyle = theme.pathFill;
    ctx.lineWidth = cs - 10;
    ctx.stroke();

    ctx.strokeStyle = theme.pathInner;
    ctx.lineWidth = cs - 22;
    ctx.stroke();

    ctx.strokeStyle = theme.pathFlow;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 12]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    drawEndpointBadge(pts[0].x, pts[0].y, '출현', theme.spawnColor);
    const exitPt = pts[pts.length - 1];
    drawEndpointBadge(exitPt.x, exitPt.y, '수련처', theme.exitColor);
  }

  function drawEndpointBadge(x, y, label, color) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 20, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 16, 24, 0.88)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '700 11px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
   * 2. 장판 (용암 / 혼원지옥)
   * ------------------------------------------------------------------------ */
  function drawHazards(state, nowSec) {
    for (let i = 0; i < state.hazards.length; i++) {
      const h = state.hazards[i];
      const pulse = 0.88 + 0.12 * Math.sin(nowSec * 5 + h.id);
      const fade = Math.min(1, h.remaining / 0.5);
      const isAbyss = h.slowRatio > 0;

      ctx.save();
      ctx.globalAlpha = 0.34 * fade * pulse;
      const grad = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, h.radius);
      grad.addColorStop(0, isAbyss ? '#93c5fd' : '#fef08a');
      grad.addColorStop(0.5, h.color || '#ff5a36');
      grad.addColorStop(1, 'rgba(255, 90, 54, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.65 * fade;
      ctx.strokeStyle = isAbyss ? '#60a5fa' : '#ff5a36';
      ctx.lineWidth = 1.6 + (h.stacks || 1) * 0.6;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius * 0.92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if ((h.stacks || 1) > 1) {
        ctx.globalAlpha = 0.92 * fade;
        ctx.fillStyle = '#fef08a';
        ctx.font = '700 11px "Pretendard", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('×' + h.stacks, h.x, h.y);
      }
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 3. 도형 / 타워 / Tier 3 신화 오라 / 융합 재료 점멸 하이라이트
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

  function drawTowers(state, uiState, theme, nowSec) {
    const selectedTower = state.selectedTowerId ? Engine.getTowerById(state, state.selectedTowerId) : null;
    if (selectedTower) {
      const stats = Engine.getTowerStats(selectedTower, state);
      const def = DATA.towers[selectedTower.typeId];
      drawRangeCircle(selectedTower.x, selectedTower.y, stats.range, def.color, theme);
    }

    for (let i = 0; i < state.towers.length; i++) {
      const t = state.towers[i];
      const def = DATA.towers[t.typeId];
      const isSelected = t.id === state.selectedTowerId;
      const isConsumeTarget = uiState && uiState.hoveredConsumeTowerId === t.id;

      ctx.save();

      // Tier 3 신화 전용 회전 오라 & 3색 위성 룬
      if (def.tier === 3) {
        const auraR = 26 + Math.sin(nowSec * 3.5 + t.id) * 1.8;
        const grad = ctx.createRadialGradient(t.x, t.y, 10, t.x, t.y, auraR + 6);
        grad.addColorStop(0, def.glow || 'rgba(254, 240, 138, 0.5)');
        grad.addColorStop(1, 'rgba(12, 16, 24, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(t.x, t.y, auraR + 6, 0, Math.PI * 2);
        ctx.fill();

        // 회전 마법진 외곽 링
        ctx.save();
        ctx.translate(t.x, t.y);
        ctx.rotate(nowSec * 0.9);
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 24.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // 3속성 회전 구슬
        const orbColors = [def.color, def.secondaryColor || '#fef08a', def.tertiaryColor || '#60a5fa'];
        for (let k = 0; k < 3; k++) {
          const ang = (Math.PI * 2 * k) / 3;
          ctx.fillStyle = orbColors[k];
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * 24.5, Math.sin(ang) * 24.5, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (def.tier === 2) {
        // Tier 2 영웅 이중 발광 링
        ctx.strokeStyle = def.secondaryColor || def.color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 선택 강조 링
      if (isSelected) {
        ctx.strokeStyle = '#e8eef9';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(t.x, t.y, def.tier === 3 ? 28 : 25, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 타워 본체 도형
      const radius = def.tier === 3 ? 20 : (def.tier === 2 ? 18.5 : 17);
      ctx.shadowColor = def.glow || def.color;
      ctx.shadowBlur = def.tier === 3 ? 16 : (def.tier === 2 ? 10 : 6);
      traceShape(def.shape, t.x, t.y, radius);
      ctx.fillStyle = def.tier === 3 ? '#1a1f30' : '#121824';
      ctx.fill();
      ctx.lineWidth = def.tier === 3 ? 2.8 : 2.2;
      ctx.strokeStyle = def.color;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Tier 2/3 내부 보조 테두리
      if (def.secondaryColor) {
        traceShape(def.shape, t.x, t.y, radius - 4);
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = def.secondaryColor;
        ctx.stroke();
      }

      // 한자 각인
      ctx.fillStyle = def.tier === 3 ? '#fef08a' : def.color;
      ctx.font = def.tier >= 2
        ? '700 11px "Pretendard", "Noto Sans KR", serif'
        : '700 14px "Pretendard", "Noto Sans KR", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.hanja, t.x, t.y + 1);

      // Tier 3 상단 별 마크
      if (def.tier === 3) {
        ctx.fillStyle = '#fef08a';
        ctx.font = '700 10px sans-serif';
        ctx.fillText('★', t.x, t.y - 16);
      }

      // 융합 흡수 대상 점멸 하이라이트
      if (isConsumeTarget) {
        const pulseR = 25 + Math.sin(nowSec * 12) * 3;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.8;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(t.x, t.y, pulseR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 10px "Pretendard", sans-serif';
        ctx.fillText('흡수 재료', t.x, t.y - 29);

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
   * 4. 상점 선택 시 배치 호버 프리뷰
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
    const maxTowers = Engine.getMaxTowers();
    const atCap = maxTowers !== null && state.towers.length >= maxTowers;
    const valid = !atCap && Engine.canBuildAt(state, col, row) && state.gold >= slot.cost;
    const center = Engine.cellToCenter(col, row);

    ctx.save();
    ctx.fillStyle = valid ? theme.hoverValid : theme.hoverInvalid;
    ctx.fillRect(col * cs + 2, row * cs + 2, cs - 4, cs - 4);

    if (valid) {
      const previewRange = Math.min(DATA.config.maxRange, def.range + (state.globalMods.rangeFlat || 0));
      drawRangeCircle(center.x, center.y, previewRange, def.color, theme);
    }

    ctx.globalAlpha = valid ? 0.82 : 0.45;
    traceShape(def.shape, center.x, center.y, def.tier === 2 ? 18 : 16.5);
    ctx.fillStyle = '#121824';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = valid ? def.color : '#f43f5e';
    ctx.stroke();

    ctx.fillStyle = valid ? def.color : '#f43f5e';
    ctx.font = def.tier >= 2 ? '700 11px sans-serif' : '700 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.hanja, center.x, center.y + 1);
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
   * 5. 요수 + 상태이상 오버레이 (빙결/경직/화상/독/둔화/방깎/재생)
   * ------------------------------------------------------------------------ */
  function drawEnemies(state, nowSec) {
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;

      ctx.save();

      // 보스 / 중보스 경고 오라
      if (e.isFinalBoss || e.isBoss) {
        const pulse = 0.55 + 0.45 * Math.sin(nowSec * 6);
        ctx.strokeStyle = 'rgba(244, 63, 94, ' + (0.45 + 0.35 * pulse).toFixed(2) + ')';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 6 + pulse * 2, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.isMidBoss) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 본체
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.color;
      ctx.fill();
      ctx.lineWidth = e.isBoss ? 3 : 2;
      ctx.strokeStyle = e.stroke;
      ctx.stroke();

      // 둔화 외곽 링
      if (e.statuses.slow) {
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 독 틴트
      if (e.statuses.poison) {
        ctx.fillStyle = 'rgba(45, 212, 191, 0.38)';
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * 0.82, 0, Math.PI * 2);
        ctx.fill();
      }

      // 화상 불꽃 점
      if (e.statuses.burn) {
        ctx.fillStyle = '#ff5a36';
        const flicker = Math.sin(nowSec * 14 + e.id) * 2;
        ctx.beginPath();
        ctx.arc(e.x + e.radius * 0.55, e.y - e.radius * 0.45 + flicker, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 빙결 육각 결정 오버레이
      if (e.statuses.freeze) {
        traceShape('hexagon', e.x, e.y, e.radius + 3);
        ctx.fillStyle = 'rgba(147, 197, 253, 0.42)';
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 지진 경직 별
      if (e.statuses.stun) {
        ctx.fillStyle = '#fef08a';
        for (let s = 0; s < 2; s++) {
          const ang = nowSec * 6 + s * Math.PI;
          ctx.beginPath();
          ctx.arc(e.x + Math.cos(ang) * (e.radius * 0.7), e.y - e.radius - 4, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 방깎 표식
      if (e.statuses.armorShred) {
        ctx.fillStyle = '#f59e0b';
        ctx.font = '700 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('▼', e.x - e.radius - 5, e.y + 3);
      }

      // 재생 '+' 펄스
      if (e.regenPerSec > 0 && e.hp < e.maxHp) {
        const p = 0.55 + 0.45 * Math.sin(nowSec * 6 + e.id);
        ctx.fillStyle = e.statuses.poison ? 'rgba(148, 163, 184, 0.75)' : 'rgba(74, 222, 128, ' + p.toFixed(2) + ')';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('+', e.x + e.radius + 6, e.y + 3);
      }

      // 보스 글자
      if (e.isFinalBoss || e.isBoss) {
        ctx.fillStyle = '#0c1018';
        ctx.font = '800 12px "Pretendard", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('王', e.x, e.y + 1);
      } else if (e.isMidBoss) {
        ctx.fillStyle = '#0c1018';
        ctx.font = '800 11px "Pretendard", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('將', e.x, e.y + 1);
      }

      // 체력바
      const bw = e.isBoss ? 48 : (e.isMidBoss ? 40 : 28);
      const bh = e.isBoss ? 5.5 : 4;
      const bx = e.x - bw * 0.5;
      const by = e.y - e.radius - 10;
      const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));

      ctx.fillStyle = 'rgba(10, 14, 22, 0.85)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = e.isBoss ? '#f43f5e' : (ratio > 0.5 ? '#4ade80' : (ratio > 0.25 ? '#fbbf24' : '#f43f5e'));
      ctx.fillRect(bx, by, bw * ratio, bh);

      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 6. 투사체 (속성별 도형 + 2/3속성 이중·삼중 코어)
   * ------------------------------------------------------------------------ */
  function drawProjectiles(state) {
    for (let i = 0; i < state.projectiles.length; i++) {
      const p = state.projectiles[i];
      const ang = Math.atan2(p.lastTargetY - p.y, p.lastTargetX - p.x);
      const scale = p.tier === 3 ? 1.3 : (p.tier === 2 ? 1.12 : 1.0);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.secondaryColor || '#0c1018';
      ctx.lineWidth = p.tier >= 2 ? 1.8 : 1.1;

      const s = 5.2 * scale;
      ctx.beginPath();
      if (p.projectileShape === 'diamond') {
        ctx.moveTo(s * 1.4, 0);
        ctx.lineTo(0, s * 0.7);
        ctx.lineTo(-s * 1.1, 0);
        ctx.lineTo(0, -s * 0.7);
        ctx.closePath();
      } else if (p.projectileShape === 'leaf') {
        ctx.moveTo(s * 1.3, 0);
        ctx.quadraticCurveTo(0, s * 0.9, -s, 0);
        ctx.quadraticCurveTo(0, -s * 0.9, s * 1.3, 0);
      } else if (p.projectileShape === 'droplet') {
        ctx.moveTo(s * 1.2, 0);
        ctx.arc(-s * 0.15, 0, s * 0.72, Math.PI * 0.35, Math.PI * 1.65);
        ctx.closePath();
      } else if (p.projectileShape === 'rock') {
        ctx.rect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
      } else {
        ctx.arc(0, 0, s * 0.88, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      if (p.secondaryColor) {
        ctx.fillStyle = p.tertiaryColor || p.secondaryColor;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------------
   * 7. 6종 전역 시너지 & 전투 VFX + 플로팅 텍스트
   * ------------------------------------------------------------------------ */
  function drawVfxAndTexts(state) {
    for (let i = 0; i < state.vfx.length; i++) {
      const v = state.vfx[i];
      const t = Math.min(1, v.age / v.duration);
      const alpha = 1 - t;

      ctx.save();
      if (v.kind === 'ring') {
        const r = Math.max(4, v.maxRadius * (0.25 + 0.75 * t));
        ctx.globalAlpha = alpha * 0.72;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 2.6 * (1 - t * 0.5);
        ctx.beginPath();
        ctx.arc(v.x, v.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (v.kind === 'beam') {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = (v.width || 3) * (1 - t * 0.4);
        ctx.shadowColor = v.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(v.x1, v.y1);
        const mx = (v.x1 + v.x2) * 0.5 + ((i % 2 === 0 ? 1 : -1) * 7 * alpha);
        const my = (v.y1 + v.y2) * 0.5 + ((i % 2 === 0 ? -1 : 1) * 7 * alpha);
        ctx.lineTo(mx, my);
        ctx.lineTo(v.x2, v.y2);
        ctx.stroke();
      } else if (v.kind === 'lightning') {
        // 오행조화 하늘에서 내리꽂히는 5색 낙뢰 기둥 + 파동
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#e9d5ff';
        ctx.lineWidth = 5 * alpha + 1;
        ctx.shadowColor = v.color;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(v.x - 10, Math.max(0, v.y - 160));
        ctx.lineTo(v.x + 8, v.y - 95);
        ctx.lineTo(v.x - 6, v.y - 45);
        ctx.lineTo(v.x, v.y);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(v.x, v.y, v.radius * (0.3 + 0.7 * t), 0, Math.PI * 2);
        ctx.stroke();
      } else if (v.kind === 'freeze') {
        ctx.globalAlpha = alpha * 0.9;
        traceShape('hexagon', v.x, v.y, v.radius * (0.65 + 0.45 * t));
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (v.kind === 'quake') {
        ctx.globalAlpha = alpha * 0.78;
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 3 * alpha + 1;
        ctx.beginPath();
        ctx.arc(v.x, v.y, v.maxRadius * (0.2 + 0.8 * t), 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(v.x, v.y, v.maxRadius * (0.1 + 0.55 * t), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let i = 0; i < state.floatingTexts.length; i++) {
      const ft = state.floatingTexts[i];
      const alpha = Math.max(0, 1 - ft.age / ft.duration);
      const size = Math.round(12 * (ft.scale || 1));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 ' + size + 'px "Pretendard", "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(10, 14, 22, 0.92)';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function render(state, uiState) {
    if (!canvas || !ctx) return;
    syncCanvasDpr();
    const theme = getTheme();
    const nowSec = performance.now() * 0.001;

    drawGridAndPath(theme);
    drawHazards(state, nowSec);
    drawTowers(state, uiState, theme, nowSec);
    drawShopHoverPreview(state, uiState, theme);
    drawEnemies(state, nowSec);
    drawProjectiles(state);
    drawVfxAndTexts(state);
  }

  window.GameRender = {
    init: init,
    syncCanvasDpr: syncCanvasDpr,
    clientToLogical: clientToLogical,
    logicalToCell: logicalToCell,
    render: render
  };
})();
