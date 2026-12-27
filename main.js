/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.5.1 — 엔트리 / 메인 루프 / 입력·오디오 연결 (main.js)
 * --------------------------------------------------------------------------
 * - 단일 state (schemaVersion: 3), requestAnimationFrame 최초 1회 등록
 * - dt <= 0.05s 클램프 + 1x/2x/3x 배속 서브스텝 (1/2/3회)
 * - 신화 분기 각성 · 무한 신화 제련 · 준비 단계 진법 이전(uiState.movingTowerId, V 키)
 * - Engine.drainFxEvents(state) -> GameAudio.handleEvents + GameRender.pushFeelEvents 분배
 * - 오디오 3단 순환(#btn-audio 클릭) & M 키 음소거 토글/직전 모드 복원 (모달 무관 · IME 대응)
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
    hoveredConsumeTowerId: null,
    movingTowerId: null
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

  function clearMoveMode() {
    uiState.movingTowerId = null;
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
      clearMoveMode();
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
      clearMoveMode();
      const next = state.difficulty === 'hard' ? 'normal' : 'hard';
      const ok = Engine.setDifficulty(state, next);
      playUiSound(ok ? 'uiClick' : 'error');
      flushFxEvents();
      UI.sync(state);
    },
    breakthroughRealm: function () {
      if (isModalBlockingInput()) return;
      unlockAudio();
      clearMoveMode();
      const ok = Engine.breakthroughRealm(state);
      if (!ok) playUiSound('error');
      flushFxEvents();
      UI.sync(state);
    },
    startWave: function () {
      if (isModalBlockingInput()) return;
      unlockAudio();
      clearMoveMode();
      uiState.hoveredConsumeTowerId = null;
      const ok = Engine.startNextWave(state);
      playUiSound(ok ? 'uiClick' : 'error');
      flushFxEvents();
      UI.sync(state);
    },
    toggleSpeed: function () {
      if (isModalBlockingInput()) return;
      unlockAudio();
      state.speedMult = state.speedMult === 1 ? 2 : (state.speedMult === 2 ? 3 : 1);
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
    cycleAudio: function () {
      unlockAudio();
      if (Audio && typeof Audio.cycleMode === 'function') {
        const nextMode = Audio.cycleMode();
        if (nextMode !== 'muted') playUiSound('uiClick');
      } else if (Audio && typeof Audio.toggleMute === 'function') {
        const nowMuted = Audio.toggleMute();
        if (!nowMuted) playUiSound('uiClick');
      }
      if (UI && typeof UI.syncAudioButton === 'function') {
        UI.syncAudioButton();
      }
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
      clearMoveMode();
      const ok = state.codexOpen ? Engine.closeCodex(state) : Engine.openCodex(state);
      if (ok) playUiSound('uiClick');
      UI.sync(state);
    },
    closeCodex: function () {
      unlockAudio();
      clearMoveMode();
      const ok = Engine.closeCodex(state);
      if (ok) playUiSound('uiClick');
      UI.sync(state);
    },
    selectShopSlot: function (slotIndex) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      clearMoveMode();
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
      clearMoveMode();
      const ok = Engine.rerollShop(state);
      uiState.hoveredConsumeTowerId = null;
      playUiSound(ok ? 'uiClick' : 'error');
      UI.sync(state);
    },
    fuseTower: function (towerId, targetId) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      clearMoveMode();
      const ok = Engine.fuseTower(state, towerId, targetId);
      uiState.hoveredConsumeTowerId = null;
      if (!ok) playUiSound('error');
      flushFxEvents();
      UI.sync(state);
    },
    awakenTower: function (towerId, awakeningId) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      clearMoveMode();
      uiState.hoveredConsumeTowerId = null;
      const ok = Engine.awakenTower(state, towerId, awakeningId);
      if (!ok) playUiSound('error');
      flushFxEvents();
      UI.sync(state);
    },
    refineMythicTower: function (towerId) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      clearMoveMode();
      uiState.hoveredConsumeTowerId = null;
      const ok = Engine.refineMythicTower(state, towerId);
      if (!ok) playUiSound('error');
      flushFxEvents();
      UI.sync(state);
    },
    toggleMoveTower: function (towerId) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      if (uiState.movingTowerId === towerId) {
        clearMoveMode();
        Engine.showToast(state, '진법 이전 취소', 1.8);
        playUiSound('uiClick');
        UI.sync(state);
        return;
      }
      if (state.phase !== 'ready') {
        Engine.showToast(state, '진법 이전은 준비 단계에서만 가능합니다.');
        playUiSound('error');
        UI.sync(state);
        return;
      }
      if (!Engine.canMoveTower(state, towerId)) {
        const cost = Engine.getMoveTowerCost(state);
        Engine.showToast(state, '진법 이전 영석이 부족합니다. (' + cost + ' 영석 필요)');
        playUiSound('error');
        UI.sync(state);
        return;
      }
      state.selectedShopSlot = null;
      state.selectedTowerId = towerId;
      uiState.movingTowerId = towerId;
      uiState.hoveredConsumeTowerId = null;
      Engine.showToast(state, '이전할 빈 칸을 클릭하세요. (자기 칸·우클릭·ESC 취소)', 3.0);
      playUiSound('uiClick');
      UI.sync(state);
    },
    sellTower: function (towerId) {
      if (isModalBlockingInput()) return;
      unlockAudio();
      clearMoveMode();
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
      clearMoveMode();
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
      clearMoveMode();
      const ok = Engine.resolveUnexpectedEvent(state, choice);
      playUiSound(ok ? 'uiClick' : 'error');
      flushFxEvents();
      UI.sync(state);
    },
    enterEndless: function () {
      unlockAudio();
      clearMoveMode();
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
      clearMoveMode();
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
      if (uiState.movingTowerId !== null) {
        clearMoveMode();
        Engine.showToast(state, '진법 이전 취소', 1.8);
        UI.sync(state);
        return;
      }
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

      // 준비 단계 진법 이전 모드 처리
      if (uiState.movingTowerId !== null) {
        const movingTower = Engine.getTowerById(state, uiState.movingTowerId);
        if (!movingTower || state.phase !== 'ready') {
          clearMoveMode();
        } else {
          // 자기 칸 클릭 = 비용 0 취소
          if (movingTower.col === cell.col && movingTower.row === cell.row) {
            clearMoveMode();
            Engine.showToast(state, '진법 이전 취소', 1.8);
            playUiSound('uiClick');
            UI.sync(state);
            return;
          }
          const moved = Engine.moveTower(state, movingTower.id, cell.col, cell.row);
          if (moved) {
            clearMoveMode();
            flushFxEvents();
          } else {
            playUiSound('error');
          }
          UI.sync(state);
          return;
        }
      }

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

      // ESC: 조합표 닫기 또는 이전 모드/선택 취소 (choice/event 모달 강제 닫기 금지!)
      if (e.key === 'Escape') {
        if (state.codexOpen) {
          actions.closeCodex();
          return;
        }
        if (uiState.movingTowerId !== null) {
          clearMoveMode();
          Engine.showToast(state, '진법 이전 취소', 1.8);
          UI.sync(state);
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

      // M: 효과음 음소거 토글/직전 모드 복원 (모달 열림 여부 무관 항상 작동 · 한글 IME 대응)
      if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextInputTarget(e.target)) return;
        actions.toggleAudio();
        return;
      }

      // C: 조합표 토글 (choice/event/victory/gameover 중 차단)
      if (e.code === 'KeyC' || e.key === 'c' || e.key === 'C') {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextInputTarget(e.target)) return;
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

      if (e.code === 'KeyV' || e.key === 'v' || e.key === 'V') {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextInputTarget(e.target)) return;
        if (state.selectedTowerId) {
          actions.toggleMoveTower(state.selectedTowerId);
        }
        return;
      }

      if (e.code === 'KeyL' || e.key === 'l' || e.key === 'L') {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextInputTarget(e.target)) return;
        actions.breakthroughRealm();
        return;
      }

      if (e.code === 'KeyR' || e.key === 'r' || e.key === 'R') {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextInputTarget(e.target)) return;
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

    const steps = state.speedMult === 3 ? 3 : (state.speedMult === 2 ? 2 : 1);
    for (let i = 0; i < steps; i++) {
      Engine.stepSimulation(state, dt);
    }

    // P1-7: ready 외 단계 전이 시 이동 모드 강제 해제
    if (uiState.movingTowerId !== null && (state.phase !== 'ready' || state.codexOpen)) {
      clearMoveMode();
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
