/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.4.2 — 엔트리 / 메인 루프 / 입력·오디오 연결 (main.js)
 * --------------------------------------------------------------------------
 * - 단일 state (schemaVersion: 3), requestAnimationFrame 최초 1회 등록
 * - dt <= 0.05s 클램프 + 2배속 서브스텝 2회
 * - Engine.drainFxEvents(state) -> GameAudio.handleEvents + GameRender.pushFeelEvents 분배
 * - 최초 pointerdown/keydown 오디오 unlock, 전역 M 음소거 단축키 (모달 무관 · IME 대응)
 * - [재시작] 시 직전 난이도(difficulty)와 맵(mapId) 모두 유지 + GameRender.resetFeel()
 * ========================================================================== */

(function () {
  'use strict';

  const DATA = window.GAME_DATA;
  const Engine = window.GameEngine;
  const Render = window.GameRender;
  const UI = window.GameUI;
  const Audio = window.GameAudio;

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

  function isTextInputTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(el.isContentEditable);
  }

  function unlockAudio() {
    if (Audio && typeof Audio.unlock === 'function') {
      Audio.unlock();
    }
  }

  function playUiSound(type) {
    if (Audio && typeof Audio.play === 'function') {
      Audio.play(type);
    }
  }

  function flushFxEvents() {
    if (!Engine || typeof Engine.drainFxEvents !== 'function') return;
    const events = Engine.drainFxEvents(state);
    if (!events || events.length === 0) return;
    if (Audio && typeof Audio.handleEvents === 'function') {
      Audio.handleEvents(events);
    }
    if (Render && typeof Render.pushFeelEvents === 'function') {
      Render.pushFeelEvents(events);
    }
  }

  const actions = {
    toggleMap: function () {
      unlockAudio();
      const order = DATA.mapOrder || ['windingValley', 'taijiSpiral'];
      const curIdx = order.indexOf(state.mapId);
      const nextMap = order[(curIdx + 1) % order.length];
      const ok = Engine.setMap(state, nextMap);
      uiState.hoverCell = null;
      uiState.hoveredConsumeTowerId = null;
      playUiSound(ok ? 'uiClick' : 'error');
      flushFxEvents();
      UI.sync(state);
    },
    toggleDifficulty: function () {
      unlockAudio();
      const next = state.difficulty === 'hard' ? 'normal' : 'hard';
      const ok = Engine.setDifficulty(state, next);
      playUiSound(ok ? 'uiClick' : 'error');
      flushFxEvents();
      UI.sync(state);
    },
    breakthroughRealm: function () {
      if (isModalBlockingInput()) return;
      unlockAudio();
      const ok = Engine.breakthroughRealm(state);
      if (!ok) playUiSound('error');
      flushFxEvents();
      UI.sync(state);
    },
    startWave: function () {
      if (isModalBlockingInput()) return;
      unlockAudio();
      const ok = Engine.startNextWave(state);
      playUiSound(ok ? 'uiClick' : 'error');
      flushFxEvents();
      UI.sync(state);
    },
    toggleSpeed: function () {
      if (isModalBlockingInput()) return;
      unlockAudio();
      state.speedMult = state.speedMult === 1 ? 2 : 1;
      playUiSound('uiClick');
      UI.sync(state);
    },
    togglePause: function () {
      if (state.phase !== 'wave' || state.codexOpen) return;
      unlockAudio();
      state.paused = !state.paused;
      playUiSound('uiClick');
      UI.sync(state);
    },
    toggleAudio: function () {
      unlockAudio();
      if (Audio && typeof Audio.toggleMute === 'function') {
        const nowMuted = Audio.toggleMute();
        if (!nowMuted) playUiSound('uiClick');
      }
      if (UI && typeof UI.syncAudioButton === 'function') {
        UI.syncAudioButton();
      }
    },
    toggleCodex: function () {
      unlockAudio();
      const ok = state.codexOpen ? Engine.closeCodex(state) : Engine.openCodex(state);
      if (ok) playUiSound('uiClick');
      UI.sync(state);
    },
    closeCodex: function () {
      unlockAudio();
      const ok = Engine.closeCodex(state);
      if (ok) playUiSound('uiClick');
      UI.sync(state);
    },
    selectShopSlot: function (slotIndex) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      const ok = Engine.selectShopSlot(state, slotIndex);
      uiState.hoveredConsumeTowerId = null;
      playUiSound(ok ? 'uiClick' : 'error');
      UI.sync(state);
    },
    toggleShopLock: function (slotIndex) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      const ok = Engine.toggleShopLock(state, slotIndex);
      if (ok) playUiSound('uiClick');
      UI.sync(state);
    },
    rerollShop: function () {
      if (isModalBlockingInput()) return;
      unlockAudio();
      const ok = Engine.rerollShop(state);
      uiState.hoveredConsumeTowerId = null;
      playUiSound(ok ? 'uiClick' : 'error');
      UI.sync(state);
    },
    fuseTower: function (towerId, targetId) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      const ok = Engine.fuseTower(state, towerId, targetId);
      uiState.hoveredConsumeTowerId = null;
      if (!ok) playUiSound('error');
      flushFxEvents();
      UI.sync(state);
    },
    sellTower: function (towerId) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      const ok = Engine.sellTower(state, towerId);
      uiState.hoveredConsumeTowerId = null;
      if (ok) playUiSound('uiClick');
      UI.sync(state);
    },
    cycleTargeting: function (towerId) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      const ok = Engine.cycleTowerTargeting(state, towerId);
      if (ok) playUiSound('uiClick');
      UI.sync(state);
    },
    pickRelic: function (choiceIndex) {
      unlockAudio();
      const ok = Engine.applyRelicChoice(state, choiceIndex);
      if (ok) playUiSound('uiClick');
      flushFxEvents();
      UI.sync(state);
    },
    rerollRelics: function () {
      unlockAudio();
      const ok = Engine.rerollRelicChoices(state);
      playUiSound(ok ? 'uiClick' : 'error');
      UI.sync(state);
    },
    resolveEvent: function (choice) {
      unlockAudio();
      const ok = Engine.resolveUnexpectedEvent(state, choice);
      playUiSound(ok ? 'uiClick' : 'error');
      flushFxEvents();
      UI.sync(state);
    },
    enterEndless: function () {
      unlockAudio();
      const ok = Engine.enterEndlessMode(state);
      if (ok) playUiSound('uiClick');
      UI.resetCache();
      UI.sync(state);
    },
    restart: function () {
      unlockAudio();
      const keepDiff = state.difficulty;
      const keepMap = state.mapId;
      state = Engine.createInitialState(keepDiff, keepMap);
      uiState.hoverCell = null;
      uiState.hoveredConsumeTowerId = null;
      if (Render && typeof Render.resetFeel === 'function') {
        Render.resetFeel();
      }
      UI.resetCache();
      UI.sync(state);
      playUiSound('uiClick');
    }
  };

  function bindCanvasAndKeyboard(canvasEl) {
    window.addEventListener('pointerdown', unlockAudio);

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
      unlockAudio();
      if (isModalBlockingInput()) return;
      const pos = Render.clientToLogical(e.clientX, e.clientY);
      const cell = Render.logicalToCell(pos.x, pos.y);
      if (!Engine.isCellInBounds(cell.col, cell.row)) return;

      const existing = Engine.getTowerAtCell(state, cell.col, cell.row);
      if (existing) {
        state.selectedShopSlot = null;
        state.selectedTowerId = existing.id;
        uiState.hoveredConsumeTowerId = null;
        playUiSound('uiClick');
        UI.sync(state);
        return;
      }

      if (state.selectedShopSlot !== null) {
        const ok = Engine.buyAndBuildFromShop(state, state.selectedShopSlot, cell.col, cell.row);
        uiState.hoveredConsumeTowerId = null;
        if (!ok) playUiSound('error');
        flushFxEvents();
        UI.sync(state);
        return;
      }

      state.selectedTowerId = null;
      uiState.hoveredConsumeTowerId = null;
      UI.sync(state);
    });

    window.addEventListener('keydown', function (e) {
      unlockAudio();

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

      // M: 효과음 음소거 토글 (모달 열림 여부 무관 항상 작동 · 한글 IME 대응)
      if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextInputTarget(e.target)) return;
        actions.toggleAudio();
        return;
      }

      // C: 조합표 토글 (choice/event/victory/gameover 중 차단)
      if (e.key === 'c' || e.key === 'C') {
        if (e.repeat || isTextInputTarget(e.target)) return;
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

    flushFxEvents();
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
