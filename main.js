/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.4.1 — 엔트리 / 메인 루프 / 입력 연결 (main.js)
 * --------------------------------------------------------------------------
 * - 단일 state (schemaVersion: 3), requestAnimationFrame 최초 1회 등록
 * - dt <= 0.05s 클램프 + 2배속 서브스텝 2회
 * - choice/event/codex/victory/gameover 모달 중 모든 보드·상점·경지 단축키 차단
 * - [재시작] 시 직전 난이도(difficulty)와 맵(mapId) 모두 유지
 * ========================================================================== */

(function () {
  'use strict';

  const DATA = window.GAME_DATA;
  const Engine = window.GameEngine;
  const Render = window.GameRender;
  const UI = window.GameUI;

  let state = Engine.createInitialState();
  const uiState = {
    hoverCell: null,
    hoveredConsumeTowerId: null
  };

  let rafRegistered = false;
  let lastTimestamp = 0;

  function isModalBlockingInput() {
    return (
      state.codexOpen ||
      state.phase === 'choice' ||
      state.phase === 'event' ||
      state.phase === 'victory' ||
      state.phase === 'gameover'
    );
  }

  const actions = {
    toggleMap: function () {
      const order = DATA.mapOrder || ['windingValley', 'taijiSpiral'];
      const curIdx = order.indexOf(state.mapId);
      const nextMap = order[(curIdx + 1) % order.length];
      Engine.setMap(state, nextMap);
      uiState.hoverCell = null;
      uiState.hoveredConsumeTowerId = null;
      UI.sync(state);
    },
    toggleDifficulty: function () {
      const next = state.difficulty === 'hard' ? 'normal' : 'hard';
      Engine.setDifficulty(state, next);
      UI.sync(state);
    },
    breakthroughRealm: function () {
      if (isModalBlockingInput()) return;
      Engine.breakthroughRealm(state);
      UI.sync(state);
    },
    startWave: function () {
      if (isModalBlockingInput()) return;
      Engine.startNextWave(state);
      UI.sync(state);
    },
    toggleSpeed: function () {
      if (isModalBlockingInput()) return;
      state.speedMult = state.speedMult === 1 ? 2 : 1;
      UI.sync(state);
    },
    togglePause: function () {
      if (state.phase !== 'wave' || state.codexOpen) return;
      state.paused = !state.paused;
      UI.sync(state);
    },
    toggleCodex: function () {
      if (state.codexOpen) Engine.closeCodex(state);
      else Engine.openCodex(state);
      UI.sync(state);
    },
    closeCodex: function () {
      Engine.closeCodex(state);
      UI.sync(state);
    },
    selectShopSlot: function (slotIndex) {
      if (isModalBlockingInput()) return;
      Engine.selectShopSlot(state, slotIndex);
      uiState.hoveredConsumeTowerId = null;
      UI.sync(state);
    },
    toggleShopLock: function (slotIndex) {
      if (isModalBlockingInput()) return;
      Engine.toggleShopLock(state, slotIndex);
      UI.sync(state);
    },
    rerollShop: function () {
      if (isModalBlockingInput()) return;
      Engine.rerollShop(state);
      uiState.hoveredConsumeTowerId = null;
      UI.sync(state);
    },
    fuseTower: function (towerId, targetId) {
      if (isModalBlockingInput()) return;
      Engine.fuseTower(state, towerId, targetId);
      uiState.hoveredConsumeTowerId = null;
      UI.sync(state);
    },
    sellTower: function (towerId) {
      if (isModalBlockingInput()) return;
      Engine.sellTower(state, towerId);
      uiState.hoveredConsumeTowerId = null;
      UI.sync(state);
    },
    cycleTargeting: function (towerId) {
      if (isModalBlockingInput()) return;
      Engine.cycleTowerTargeting(state, towerId);
      UI.sync(state);
    },
    pickRelic: function (choiceIndex) {
      Engine.applyRelicChoice(state, choiceIndex);
      UI.sync(state);
    },
    rerollRelics: function () {
      Engine.rerollRelicChoices(state);
      UI.sync(state);
    },
    resolveEvent: function (choice) {
      Engine.resolveUnexpectedEvent(state, choice);
      UI.sync(state);
    },
    enterEndless: function () {
      Engine.enterEndlessMode(state);
      UI.resetCache();
      UI.sync(state);
    },
    restart: function () {
      const keepDiff = state.difficulty;
      const keepMap = state.mapId;
      state = Engine.createInitialState(keepDiff, keepMap);
      uiState.hoverCell = null;
      uiState.hoveredConsumeTowerId = null;
      UI.resetCache();
      UI.sync(state);
    }
  };

  function bindCanvasAndKeyboard(canvasEl) {
    canvasEl.addEventListener('mousemove', function (e) {
      if (isModalBlockingInput()) {
        uiState.hoverCell = null;
        return;
      }
      const pos = Render.clientToLogical(e.clientX, e.clientY);
      const cell = Render.logicalToCell(pos.x, pos.y);
      uiState.hoverCell = Engine.isCellInBounds(cell.col, cell.row) ? cell : null;
    });

    canvasEl.addEventListener('mouseleave', function () {
      uiState.hoverCell = null;
    });

    canvasEl.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      if (isModalBlockingInput()) return;
      state.selectedShopSlot = null;
      state.selectedTowerId = null;
      uiState.hoveredConsumeTowerId = null;
      UI.sync(state);
    });

    canvasEl.addEventListener('click', function (e) {
      if (isModalBlockingInput()) return;
      const pos = Render.clientToLogical(e.clientX, e.clientY);
      const cell = Render.logicalToCell(pos.x, pos.y);
      if (!Engine.isCellInBounds(cell.col, cell.row)) return;

      const existing = Engine.getTowerAtCell(state, cell.col, cell.row);
      if (existing) {
        state.selectedShopSlot = null;
        state.selectedTowerId = existing.id;
        uiState.hoveredConsumeTowerId = null;
        UI.sync(state);
        return;
      }

      if (state.selectedShopSlot !== null) {
        Engine.buyAndBuildFromShop(state, state.selectedShopSlot, cell.col, cell.row);
        uiState.hoveredConsumeTowerId = null;
        UI.sync(state);
        return;
      }

      state.selectedTowerId = null;
      uiState.hoveredConsumeTowerId = null;
      UI.sync(state);
    });

    window.addEventListener('keydown', function (e) {
      // ESC: 조합표 닫기만 허용 (choice/event 모달 강제 닫기 금지!)
      if (e.key === 'Escape') {
        if (state.codexOpen) {
          actions.closeCodex();
          return;
        }
        if (state.phase === 'ready' || state.phase === 'wave') {
          state.selectedShopSlot = null;
          state.selectedTowerId = null;
          uiState.hoveredConsumeTowerId = null;
          UI.sync(state);
        }
        return;
      }

      // C: 조합표 토글 (choice/event/victory/gameover 중 차단)
      if (e.key === 'c' || e.key === 'C') {
        if (e.repeat) return;
        if (state.phase === 'ready' || state.phase === 'wave') {
          actions.toggleCodex();
        }
        return;
      }

      // 모달 열림 중 모든 전투/상점/경지 단축키 완전 차단
      if (isModalBlockingInput()) {
        if (e.code === 'Space' || e.key === ' ') e.preventDefault();
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        if (state.phase === 'ready') actions.startWave();
        else if (state.phase === 'wave') actions.togglePause();
        return;
      }

      if (e.key === 'l' || e.key === 'L') {
        if (e.repeat) return;
        actions.breakthroughRealm();
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        if (e.repeat) return;
        actions.rerollShop();
        return;
      }

      if (e.key >= '1' && e.key <= '4') {
        const idx = Number(e.key) - 1;
        actions.selectShopSlot(idx);
      }
    });

    window.addEventListener('resize', function () {
      Render.syncCanvasDpr();
    });
  }

  function frameLoop(ts) {
    if (!lastTimestamp) lastTimestamp = ts;
    const rawDt = (ts - lastTimestamp) / 1000;
    lastTimestamp = ts;
    const dt = Math.min(DATA.config.maxFrameDt, Math.max(0, rawDt));

    const steps = state.speedMult === 2 ? 2 : 1;
    for (let i = 0; i < steps; i++) {
      Engine.stepSimulation(state, dt);
    }

    Render.render(state, uiState);
    UI.sync(state);

    window.requestAnimationFrame(frameLoop);
  }

  function boot() {
    const canvasEl = document.getElementById('game-canvas');
    Render.init(canvasEl);
    UI.init(actions, uiState);
    bindCanvasAndKeyboard(canvasEl);
    UI.sync(state);
    Render.render(state, uiState);

    if (!rafRegistered) {
      rafRegistered = true;
      window.requestAnimationFrame(frameLoop);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
