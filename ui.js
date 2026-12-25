/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.3.1 — HUD / 상점 / 시너지 바 / 조합표 / 인스펙터
 * --------------------------------------------------------------------------
 * - 비파괴 라이브 패치 유지 (data-locked="1" 이중 가드로 골드 틱 잠금 해제 원천 차단)
 * - 천겁(하드) 토글: hudSig & waveSig에 state.difficulty 포함, getEffectiveEnemyStats 통일
 * - 시너지 바 툴팁: synergySig에 현재 파수 포함, 웨이브 비례 실제 피해 수치 실시간 표시
 * - [조합표] 역착시 제거: codexSig에 mythicUnlocked/gold 포함, 5단 정밀 배지 적용
 * ========================================================================== */

(function () {
  'use strict';

  const DATA = window.GAME_DATA;
  const Engine = window.GameEngine;

  let dom = {};
  let actions = {};
  let uiRef = null;

  let cache = {
    hudSig: '',
    waveSig: '',
    synergySig: '',
    shopSig: '',
    relicSig: '',
    inspectorStructSig: '',
    choiceSig: '',
    codexSig: '',
    resultSig: ''
  };

  function resetCache() {
    cache.hudSig = '';
    cache.waveSig = '';
    cache.synergySig = '';
    cache.shopSig = '';
    cache.relicSig = '';
    cache.inspectorStructSig = '';
    cache.choiceSig = '';
    cache.codexSig = '';
    cache.resultSig = '';
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatNum(n) {
    return Math.round(n).toLocaleString('ko-KR');
  }

  function getTargetingLabel(modeId) {
    const modes = DATA.targetingModes;
    for (let i = 0; i < modes.length; i++) {
      if (modes[i].id === modeId) return modes[i].label;
    }
    return '선두';
  }

  function getPhaseLabel(state) {
    if (state.codexOpen) return '조합표';
    if (state.phase === 'ready') return state.endlessMode ? '무한 준비' : '준비';
    if (state.phase === 'wave') return state.paused ? '일시정지' : (state.endlessMode ? '무한 전투' : '전투 중');
    if (state.phase === 'choice') return '유물 선택';
    if (state.phase === 'victory') return '승리';
    if (state.phase === 'gameover') return '패배';
    return '대기';
  }

  function formatSynergyTooltip(key, waveNum) {
    const def = DATA.globalSynergies[key];
    const w = Math.max(1, waveNum || 1);
    const lines = [];
    if (key === 'metal') {
      lines.push('[2] 치명타 시 주변 90px 적 1명에게 공격력 60% 황금 검기 연쇄');
      lines.push('[4] 치명타율 +10%, 주변 90px 적 2명에게 공격력 90% 황금 검기 연쇄');
    } else if (key === 'wood') {
      const b2 = Engine.getScaledSynergyValue(def.tiers[2].burstDamage, w);
      const b4 = Engine.getScaledSynergyValue(def.tiers[4].burstDamage, w);
      lines.push('[2] 독 적 사망 시 85px 독안개 폭발(현재 ' + w + '파 기준 방무 ' + b2 + ' + 독 전염)');
      lines.push('[4] 115px 독안개 폭발(방무 ' + b4 + ') + 독 틱 피해 +35%');
    } else if (key === 'water') {
      const s2 = Engine.getScaledSynergyValue(def.tiers[2].shatterDamage, w);
      const s4 = Engine.getScaledSynergyValue(def.tiers[4].shatterDamage, w);
      lines.push('[2] 둔화 적 수 계열 4타 누적 시 0.8초 빙결 + ' + s2 + ' 쇄빙 피해');
      lines.push('[4] 둔화 적 수 계열 3타 누적 시 1.1초 빙결 + ' + s4 + ' 쇄빙 피해');
    } else if (key === 'fire') {
      const t2 = Engine.getScaledSynergyValue(def.tiers[2].burnTickDamage, w);
      const t4 = Engine.getScaledSynergyValue(def.tiers[4].burnTickDamage, w);
      const d4 = Engine.getScaledSynergyValue(def.tiers[4].deathBlastDamage, w);
      lines.push('[2] 화 계열 착탄 시 화상(' + t2 + '/0.5초) + 폭발 반경 +15%');
      lines.push('[4] 화상(' + t4 + '/0.5초) + 반경 +30% + 화상 적 사망 시 65px 폭발(' + d4 + ')');
    } else if (key === 'earth') {
      lines.push('[2] 토 계열 4타마다 90px 지진 충격파(방깎 -5 + 0.35초 경직)');
      lines.push('[4] 토 계열 3타마다 115px 충격파(방깎 -8 + 0.55초 경직 + 공력 70%)');
    } else if (key === 'harmony') {
      const bolt = Engine.getScaledSynergyValue(def.tiers[5].damage, w);
      lines.push('[5] 5속성 모두 보유 시 기본 착탄 15% 확률 오행 낙뢰(현재 ' + w + '파 기준 방무 ' + bolt + ', 65px)');
    }
    return def.name + ' (' + w + '파 기준)\n' + lines.join('\n');
  }

  function init(actionHandlers, uiStateRef) {
    actions = actionHandlers || {};
    uiRef = uiStateRef || {};

    dom = {
      hudWave: document.getElementById('hud-wave'),
      hudTowersPill: document.getElementById('hud-towers-pill'),
      hudTowers: document.getElementById('hud-towers'),
      hudGold: document.getElementById('hud-gold'),
      hudLives: document.getElementById('hud-lives'),
      hudKills: document.getElementById('hud-kills'),
      hudPhase: document.getElementById('hud-phase'),
      btnDifficulty: document.getElementById('btn-difficulty'),
      btnCodex: document.getElementById('btn-codex'),
      btnWave: document.getElementById('btn-wave'),
      btnSpeed: document.getElementById('btn-speed'),
      btnPause: document.getElementById('btn-pause'),
      btnRestart: document.getElementById('btn-restart'),
      synergyBar: document.getElementById('synergy-bar'),
      waveTitle: document.getElementById('wave-title'),
      waveHint: document.getElementById('wave-hint'),
      toastMsg: document.getElementById('toast-msg'),
      waveChips: document.getElementById('wave-chips'),
      bossBar: document.getElementById('boss-bar'),
      bossBarBadge: document.getElementById('boss-bar-badge'),
      bossBarName: document.getElementById('boss-bar-name'),
      bossBarHp: document.getElementById('boss-bar-hp'),
      bossHpFill: document.getElementById('boss-hp-fill'),
      shopTierHint: document.getElementById('shop-tier-hint'),
      btnShopReroll: document.getElementById('btn-shop-reroll'),
      shopGrid: document.getElementById('shop-grid'),
      relicStrip: document.getElementById('relic-strip'),
      inspectorContent: document.getElementById('inspector-content'),
      choiceOverlay: document.getElementById('choice-overlay'),
      choiceBadge: document.getElementById('choice-badge'),
      choiceUnlockBanner: document.getElementById('choice-unlock-banner'),
      choiceTitle: document.getElementById('choice-title'),
      choiceDesc: document.getElementById('choice-desc'),
      choiceGrid: document.getElementById('choice-grid'),
      choiceGold: document.getElementById('choice-gold'),
      btnRelicReroll: document.getElementById('btn-relic-reroll'),
      codexOverlay: document.getElementById('codex-overlay'),
      codexBody: document.getElementById('codex-body'),
      btnCodexClose: document.getElementById('btn-codex-close'),
      resultOverlay: document.getElementById('result-overlay'),
      resultBadge: document.getElementById('result-badge'),
      resultTitle: document.getElementById('result-title'),
      resultDesc: document.getElementById('result-desc'),
      resultStats: document.getElementById('result-stats'),
      btnOverlayEndless: document.getElementById('btn-overlay-endless'),
      btnOverlayRestart: document.getElementById('btn-overlay-restart')
    };

    dom.btnDifficulty.addEventListener('click', function () {
      if (actions.toggleDifficulty) actions.toggleDifficulty();
    });
    dom.btnCodex.addEventListener('click', function () {
      if (actions.toggleCodex) actions.toggleCodex();
    });
    dom.btnCodexClose.addEventListener('click', function () {
      if (actions.closeCodex) actions.closeCodex();
    });
    dom.codexOverlay.addEventListener('click', function (e) {
      if (e.target === dom.codexOverlay && actions.closeCodex) actions.closeCodex();
    });
    dom.btnWave.addEventListener('click', function () {
      if (actions.startWave) actions.startWave();
    });
    dom.btnSpeed.addEventListener('click', function () {
      if (actions.toggleSpeed) actions.toggleSpeed();
    });
    dom.btnPause.addEventListener('click', function () {
      if (actions.togglePause) actions.togglePause();
    });
    dom.btnRestart.addEventListener('click', function () {
      if (actions.restart) actions.restart();
    });
    dom.btnShopReroll.addEventListener('click', function () {
      if (actions.rerollShop) actions.rerollShop();
    });
    dom.btnRelicReroll.addEventListener('click', function () {
      if (actions.rerollRelics) actions.rerollRelics();
    });
    dom.btnOverlayEndless.addEventListener('click', function () {
      if (actions.enterEndless) actions.enterEndless();
    });
    dom.btnOverlayRestart.addEventListener('click', function () {
      if (actions.restart) actions.restart();
    });

    resetCache();
  }

  /* ------------------------------------------------------------------------
   * 1. HUD & 웨이브 정보 & 보스 체력바 (비파괴 갱신)
   * ------------------------------------------------------------------------ */
  function syncHud(state) {
    const maxTowers = Engine.getMaxTowers();
    const waveText = state.endlessMode
      ? state.currentWave + '파 · 무한'
      : state.currentWave + ' / ' + DATA.config.storyWaves;
    const towersText = maxTowers !== null
      ? state.towers.length + ' / ' + maxTowers
      : String(state.towers.length);
    const modalLocked = state.phase === 'choice' || state.phase === 'victory' || state.phase === 'gameover' || state.codexOpen;
    const canToggleDiff = state.currentWave === 0 && state.phase === 'ready' && !state.codexOpen;
    const hudSig = [
      waveText, towersText, state.gold, state.lives, state.kills,
      state.phase, state.paused, state.speedMult, state.codexOpen,
      state.endlessMode, state.difficulty, state.mythicUnlocked, canToggleDiff
    ].join('|');

    if (hudSig !== cache.hudSig) {
      cache.hudSig = hudSig;
      dom.hudWave.textContent = waveText;
      dom.hudTowers.textContent = towersText;
      dom.hudTowersPill.classList.toggle('is-at-cap', maxTowers !== null && state.towers.length >= maxTowers);
      dom.hudGold.textContent = String(state.gold);
      dom.hudLives.textContent = String(state.lives);
      dom.hudKills.textContent = String(state.kills);
      dom.hudPhase.textContent = getPhaseLabel(state);

      const isHard = state.difficulty === 'hard';
      const preset = Engine.getDifficultyPreset(state.difficulty);
      dom.btnDifficulty.textContent = isHard ? '천겁 (하드)' : '입문';
      dom.btnDifficulty.classList.toggle('is-hard', isHard);
      dom.btnDifficulty.disabled = !canToggleDiff;
      dom.btnDifficulty.title = canToggleDiff
        ? '클릭해 입문/천겁 난이도 전환 (' + preset.desc + ')'
        : '재시작 후 변경 가능 (' + preset.label + ': ' + preset.desc + ')';

      const nextWaveNum = state.currentWave + 1;
      dom.btnWave.textContent = state.phase === 'wave'
        ? state.currentWave + '파 진행 중'
        : nextWaveNum + '파 시작';
      dom.btnWave.disabled = state.phase !== 'ready' || state.codexOpen;

      dom.btnSpeed.textContent = state.speedMult + 'x';
      dom.btnSpeed.setAttribute('aria-pressed', state.speedMult === 2 ? 'true' : 'false');
      dom.btnSpeed.disabled = modalLocked;

      dom.btnPause.textContent = state.paused ? '재개' : '일시정지';
      dom.btnPause.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
      dom.btnPause.disabled = state.phase !== 'wave' || state.codexOpen;

      dom.btnCodex.disabled = state.phase === 'choice' || state.phase === 'victory' || state.phase === 'gameover';
    }

    dom.toastMsg.textContent = state.toastMessage || '';
  }

  function syncWaveBanner(state) {
    const targetWaveNum = state.phase === 'wave' ? state.currentWave : state.currentWave + 1;
    const waveDef = state.phase === 'wave' && state.activeWaveDef
      ? state.activeWaveDef
      : Engine.getWaveDef(targetWaveNum);
    const waveSig = targetWaveNum + '|' + state.phase + '|' + state.difficulty + '|' + (waveDef ? waveDef.title : '');

    if (waveSig !== cache.waveSig && waveDef) {
      cache.waveSig = waveSig;
      const diffBadge = state.difficulty === 'hard' ? ' [천겁]' : '';
      dom.waveTitle.textContent = waveDef.title + diffBadge;
      dom.waveHint.textContent = waveDef.hint;

      const html = waveDef.groups.map(function (g) {
        const tpl = DATA.enemies[g.enemyId];
        const eff = Engine.getEffectiveEnemyStats(g.enemyId, waveDef, state.difficulty);
        if (!tpl || !eff) return '';
        const tags = [];
        if (tpl.instantDefeatOnLeak) tags.push('<span class="gimmick-tag is-fatal">유출 시 즉시패배</span>');
        else if (tpl.isMidBoss) tags.push('<span class="gimmick-tag">중보스 -5생명</span>');
        if (eff.regenPerSec > 0) {
          tags.push('<span class="gimmick-tag is-regen">재생 ' + eff.regenPerSec + '/s</span>');
        }
        if (eff.slowResist > 0) {
          tags.push('<span class="gimmick-tag">둔화저항 ' + Math.round(eff.slowResist * 100) + '%</span>');
        }
        return (
          '<span class="wave-chip">' +
          '<strong>' + escapeHtml(tpl.name) + '×' + g.count + '</strong>' +
          '<span>HP ' + formatNum(eff.maxHp) + '</span>' +
          (eff.armor > 0 ? '<span>방 ' + eff.armor + '</span>' : '') +
          '<span>속 ' + eff.speed + '</span>' +
          tags.join('') +
          '</span>'
        );
      }).join('');
      dom.waveChips.innerHTML = html;
    }

    // 최종보스 / 중보스 강조 체력바 (비파괴 라이브 패치, 선처치 시 null-safe 숨김)
    let activeBoss = null;
    if (state.phase === 'wave') {
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (e.dead) continue;
        if (e.instantDefeatOnLeak || e.isFinalBoss || e.isBoss) {
          activeBoss = e;
          break;
        }
        if (e.isMidBoss && !activeBoss) {
          activeBoss = e;
        }
      }
    }

    if (!activeBoss) {
      dom.bossBar.classList.add('hidden');
    } else {
      const isFatal = Boolean(activeBoss.instantDefeatOnLeak || activeBoss.isFinalBoss);
      dom.bossBar.classList.remove('hidden');
      dom.bossBar.classList.toggle('is-midboss', !isFatal);
      dom.bossBarBadge.textContent = isFatal ? '최종보스 · 유출 시 즉시 패배' : '중보스 출현 · 유출 시 -5 생명';
      dom.bossBarName.textContent = activeBoss.name;
      const clampedHp = Math.max(0, Math.ceil(activeBoss.hp));
      const pct = Math.max(0, Math.min(100, (activeBoss.hp / activeBoss.maxHp) * 100));
      dom.bossBarHp.textContent = formatNum(clampedHp) + ' / ' + formatNum(activeBoss.maxHp);
      dom.bossHpFill.style.width = pct.toFixed(1) + '%';
    }
  }

  /* ------------------------------------------------------------------------
   * 2. 전장 전역 시너지 바 (상점 선택 시 프리뷰 + 현재 파수 툴팁 실시간 동기화)
   * ------------------------------------------------------------------------ */
  function syncSynergyBar(state) {
    const effWave = Math.max(1, state.currentWave);
    const curSyn = Engine.getActiveSynergies(state);
    let previewTowerId = null;
    if (state.selectedShopSlot !== null) {
      const slot = state.shop.slots[state.selectedShopSlot];
      if (slot && !slot.sold) previewTowerId = slot.towerId;
    }
    const prevSyn = previewTowerId ? Engine.getActiveSynergies(state, previewTowerId) : null;

    const sig = effWave + '|' + JSON.stringify(curSyn.counts) + '|' + curSyn.harmonyCount + '|' + (previewTowerId || '');
    if (sig === cache.synergySig) return;
    cache.synergySig = sig;

    const html = DATA.synergyOrder.map(function (key) {
      const def = DATA.globalSynergies[key];
      const isHarmony = key === 'harmony';
      const curVal = isHarmony ? curSyn.harmonyCount : curSyn.counts[key];
      const curTier = curSyn.tiers[key];
      const nextVal = prevSyn ? (isHarmony ? prevSyn.harmonyCount : prevSyn.counts[key]) : curVal;
      const nextTier = prevSyn ? prevSyn.tiers[key] : curTier;

      const tierUp = nextTier > curTier;
      const countUp = !tierUp && nextVal > curVal;
      const targetStr = isHarmony ? '5' : (curVal >= 2 ? '4' : '2');
      const tierCls = curTier === 5 ? 'is-tier-5' : (curTier === 4 ? 'is-tier-4' : (curTier === 2 ? 'is-tier-2' : ''));
      const prevCls = tierUp ? 'is-preview-up' : (countUp ? 'is-preview-count' : '');

      const tooltip = formatSynergyTooltip(key, effWave);
      const countDisplay = nextVal > curVal ? (curVal + '→' + nextVal + '/' + targetStr) : (curVal + '/' + targetStr);
      const badgeText = tierUp
        ? (nextTier + ' 활성 예정!')
        : (curTier > 0 ? (isHarmony ? '발동' : curTier + '단계') : '');

      return (
        '<div class="syn-pill ' + tierCls + ' ' + prevCls + '" title="' + escapeHtml(tooltip) + '">' +
        '<span class="syn-dot" style="background:' + def.color + '"></span>' +
        '<span>' + escapeHtml(def.shortLabel) + '</span>' +
        '<span class="syn-count">' + countDisplay + '</span>' +
        (badgeText ? '<span class="syn-badge">' + escapeHtml(badgeText) + '</span>' : '') +
        '</div>'
      );
    }).join('');

    dom.synergyBar.innerHTML = html;
  }

  /* ------------------------------------------------------------------------
   * 3. 4칸 진법 상점 & 유물 스트립 (비파괴 갱신)
   * ------------------------------------------------------------------------ */
  function syncShop(state) {
    const phaseGroup = (state.phase === 'ready' || state.phase === 'wave') && !state.codexOpen ? 'play' : 'locked';
    const slots = state.shop.slots;
    const shopSig = slots.map(function (s) {
      return s.towerId + ':' + (s.sold ? 1 : 0) + ':' + (s.locked ? 1 : 0);
    }).join('|') + '@' + state.selectedShopSlot + '@' + phaseGroup;

    if (shopSig !== cache.shopSig) {
      cache.shopSig = shopSig;
      dom.shopGrid.innerHTML = '';

      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const card = document.createElement('div');
        card.className = 'shop-card';
        card.dataset.slotIndex = String(i);

        if (slot.sold) {
          card.classList.add('is-sold');
          card.innerHTML = '<span class="hotkey-hint">배치 완료</span>';
          dom.shopGrid.appendChild(card);
          continue;
        }

        const def = DATA.towers[slot.towerId];
        if (def.tier === 2) card.classList.add('is-tier2');
        if (slot.locked) card.classList.add('is-locked');
        if (state.selectedShopSlot === i) card.classList.add('is-selected');

        const elChips = def.elements.map(function (el) {
          const b = DATA.towers[el];
          return '<span class="el-chip" style="color:' + b.color + '">' + b.shortName + '</span>';
        }).join('');

        card.innerHTML =
          '<div class="shop-card-top">' +
            '<span class="shop-hotkey">' + (i + 1) + '</span>' +
            (def.tier === 2 ? '<span class="shop-tier-badge">영웅 T2</span>' : '') +
            '<button type="button" class="shop-lock-btn ' + (slot.locked ? 'is-locked' : '') + '" data-lock-slot="' + i + '">' +
              (slot.locked ? '잠금됨' : '잠금') +
            '</button>' +
          '</div>' +
          '<div class="shop-name" style="color:' + def.color + '">' + escapeHtml(def.symbol + ' ' + def.name) + '</div>' +
          '<div class="shop-role">' + escapeHtml(def.role) + '</div>' +
          '<div class="shop-bottom">' +
            '<div class="shop-el-tags">' + elChips + '</div>' +
            '<span class="shop-cost">' + slot.cost + '</span>' +
          '</div>';

        (function (idx) {
          card.addEventListener('click', function () {
            if (actions.selectShopSlot) actions.selectShopSlot(idx);
          });
          const lockBtn = card.querySelector('.shop-lock-btn');
          if (lockBtn) {
            lockBtn.addEventListener('click', function (e) {
              e.stopPropagation();
              if (actions.toggleShopLock) actions.toggleShopLock(idx);
            });
          }
        })(i);

        dom.shopGrid.appendChild(card);
      }
    }

    const cards = dom.shopGrid.querySelectorAll('.shop-card');
    for (let i = 0; i < cards.length; i++) {
      const slot = slots[i];
      if (!slot || slot.sold) continue;
      cards[i].classList.toggle('is-unaffordable', state.gold < slot.cost);
    }

    const rerollCost = Engine.getShopRerollCost(state);
    const allLocked = Engine.areAllShopSlotsLocked(state);
    const tier2Pct = Math.round(Engine.getShopTier2Chance(state) * 100);
    dom.shopTierHint.textContent = tier2Pct > 0
      ? '단축키 1~4 · R 리롤 · C 조합표 · T2 등장 ' + tier2Pct + '%'
      : '단축키 1~4 · R 리롤 · C 조합표 · 5파(또는 영맥 개방)부터 T2 등장';
    dom.btnShopReroll.textContent = allLocked ? '전부 잠금됨' : '상점 리롤 (' + rerollCost + ')';
    dom.btnShopReroll.disabled = phaseGroup !== 'play' || allLocked || state.gold < rerollCost;

    const relicSig = state.relicIds.join(',');
    if (relicSig !== cache.relicSig) {
      cache.relicSig = relicSig;
      if (state.relicIds.length === 0) {
        dom.relicStrip.classList.add('hidden');
        dom.relicStrip.innerHTML = '';
      } else {
        dom.relicStrip.classList.remove('hidden');
        dom.relicStrip.innerHTML = state.relicIds.map(function (rid) {
          const r = DATA.relics.find(function (x) { return x.id === rid; });
          if (!r) return '';
          return '<span class="relic-pill" title="' + escapeHtml(r.desc) + '">✦ ' + escapeHtml(r.title) + '</span>';
        }).join('');
      }
    }
  }

  /* ------------------------------------------------------------------------
   * 4. 선택 진법 인스펙터 (data-locked="1" 이중 가드 + 3갈래 신화 융합)
   * ------------------------------------------------------------------------ */
  function syncInspector(state) {
    const phaseGroup = (state.phase === 'ready' || state.phase === 'wave') && !state.codexOpen ? 'play' : 'locked';
    const selectedTower = state.selectedTowerId ? Engine.getTowerById(state, state.selectedTowerId) : null;
    const selectedSlot = state.selectedShopSlot !== null ? state.shop.slots[state.selectedShopSlot] : null;

    let structSig = 'empty:' + phaseGroup;
    let fusionOpts = [];

    if (selectedTower) {
      fusionOpts = Engine.getFusionOptions(state, selectedTower.id);
      const ownedMythics = state.towers
        .filter(function (t) { return DATA.towers[t.typeId] && DATA.towers[t.typeId].tier === 3; })
        .map(function (t) { return t.typeId; })
        .sort()
        .join(',');
      const matSig = fusionOpts.map(function (o) {
        return o.targetId + ':' + (o.ingredientTower ? o.ingredientTower.id : 'none') + ':' + (o.locked ? 'L' : 'U');
      }).join(',');
      structSig = [
        'tower', selectedTower.id, selectedTower.typeId,
        state.mythicUnlocked ? 'M1' : 'M0',
        ownedMythics, matSig, phaseGroup
      ].join(':');
    } else if (selectedSlot && !selectedSlot.sold) {
      structSig = 'shop:' + selectedSlot.slotIndex + ':' + selectedSlot.towerId + ':' + phaseGroup;
    }

    if (structSig !== cache.inspectorStructSig) {
      cache.inspectorStructSig = structSig;
      if (uiRef) uiRef.hoveredConsumeTowerId = null;

      if (selectedTower) {
        renderTowerInspectorDOM(state, selectedTower, fusionOpts);
      } else if (selectedSlot && !selectedSlot.sold) {
        renderShopPreviewInspectorDOM(state, selectedSlot);
      } else {
        dom.inspectorContent.innerHTML =
          '<div class="insp-empty">' +
            '<strong>진법을 선택하거나 상점에서 배치하세요</strong>' +
            '<span>• 상점 카드 선택 시 상단 <strong>전역 시너지 바</strong>에 활성 예정 시너지가 즉시 강조됩니다.</span>' +
            '<span>• 1~4파는 2속성 영웅 진법으로 버티고, <strong>4파 중보스 격파(금단기 돌파)</strong> 후 <strong>Tier 3 신화(+160g · 고유 1기)</strong>가 열립니다.</span>' +
            '<span>• 우측 상단 <strong>[조합표]</strong>에서 보유 재료와 융합 가능 상태를 실시간 확인하세요.</span>' +
          '</div>';
      }
    }

    if (selectedTower) {
      updateTowerInspectorLive(state, selectedTower, phaseGroup);
    }
  }

  function renderShopPreviewInspectorDOM(state, slot) {
    const def = DATA.towers[slot.towerId];
    const previewRange = Math.min(DATA.config.maxRange, def.range + (state.globalMods.rangeFlat || 0));
    const tierLabel = def.tier === 2 ? '영웅 Tier 2' : '기본 Tier 1';
    dom.inspectorContent.innerHTML =
      '<div class="insp-head">' +
        '<span class="insp-title" style="color:' + def.color + '">' + escapeHtml(def.symbol + ' ' + def.name) + '</span>' +
        '<span class="tier-tag tier-' + def.tier + '">' + tierLabel + ' · ' + slot.cost + ' 영석</span>' +
      '</div>' +
      '<p class="insp-desc">' + escapeHtml(def.desc) + '</p>' +
      '<div class="insp-stats">' +
        '<div class="insp-stat-box"><span>기본 공격력</span><strong>' + def.damage + '</strong></div>' +
        '<div class="insp-stat-box"><span>공격속도</span><strong>' + def.attackSpeed.toFixed(2) + '/s</strong></div>' +
        '<div class="insp-stat-box"><span>사거리</span><strong>' + previewRange + '</strong></div>' +
      '</div>' +
      '<p class="insp-desc">빈 칸을 클릭해 배치하세요. (우클릭/ESC 취소 · 중앙 7열은 3면 동시 커버)</p>';
  }

  function renderTowerInspectorDOM(state, tower, fusionOpts) {
    const def = DATA.towers[tower.typeId];
    const tierLabel = def.tier === 3 ? '★ 신화 Tier 3' : (def.tier === 2 ? '영웅 Tier 2' : '기본 Tier 1');

    let fusionHtml = '';
    if (def.tier < 3 && fusionOpts.length > 0) {
      const sectionLabel = def.tier === 2
        ? (state.mythicUnlocked ? '★ Tier 3 신화 융합 (재료 흡수 · 고유 1기)' : '🔒 Tier 3 신화 융합 (4파 중보스 격파 시 해금)')
        : 'Tier 2 융합 (재료 흡수)';
      const btns = fusionOpts.map(function (o) {
        const needDef = DATA.towers[o.needElement];
        const tierCls = o.locked
          ? 'is-locked'
          : (o.targetDef.tier === 3 ? 'is-mythic' : (o.targetDef.isSignature ? 'is-signature' : ''));
        const matText = o.locked
          ? '🔒 ' + o.lockReason
          : (o.ingredientTower
            ? needDef.shortName + '(' + o.ingredientTower.col + ',' + o.ingredientTower.row + ') 흡수 준비'
            : '재료 ' + needDef.shortName + ' 1기 필요');
        return (
          '<button type="button" class="fusion-btn ' + tierCls + '" ' +
            'data-fusion-target="' + escapeHtml(o.targetId) + '" ' +
            'data-consume-id="' + (!o.locked && o.ingredientTower ? o.ingredientTower.id : '') + '" ' +
            'data-locked="' + (o.locked ? '1' : '') + '" ' +
            'data-fee="' + o.fee + '">' +
            '<span class="fusion-btn-left">' +
              '<span class="fusion-btn-name" style="color:' + o.targetDef.color + '">' +
                escapeHtml(o.targetDef.symbol + ' ' + o.targetDef.name) +
              '</span>' +
              '<span class="fusion-btn-mat ' + (!o.locked && o.ingredientTower ? 'is-ready' : '') + '">' + escapeHtml(matText) + '</span>' +
            '</span>' +
            '<span class="fusion-btn-fee">+' + o.fee + ' 영석</span>' +
          '</button>'
        );
      }).join('');
      fusionHtml =
        '<div class="fusion-section">' +
          '<span class="fusion-label">' + sectionLabel + '</span>' +
          '<div class="fusion-list">' + btns + '</div>' +
        '</div>';
    }

    dom.inspectorContent.innerHTML =
      '<div class="insp-head">' +
        '<span class="insp-title" style="color:' + def.color + '">' + escapeHtml(def.symbol + ' ' + def.name) + '</span>' +
        '<span class="tier-tag tier-' + def.tier + '">' + tierLabel + '</span>' +
      '</div>' +
      '<p class="insp-desc">' + escapeHtml(def.desc) + '</p>' +
      '<div class="insp-stats">' +
        '<div class="insp-stat-box"><span>공격력</span><strong id="insp-dmg">-</strong></div>' +
        '<div class="insp-stat-box"><span>공속 / 사거리</span><strong id="insp-spd-rng">-</strong></div>' +
        '<div class="insp-stat-box"><span>누적피해 / 처치</span><strong id="insp-perf">-</strong></div>' +
      '</div>' +
      fusionHtml +
      '<div class="insp-actions">' +
        '<button type="button" id="btn-tower-targeting" class="btn btn-target">타게팅: 선두</button>' +
        '<button type="button" id="btn-tower-sell" class="btn btn-danger">판매 (+0)</button>' +
      '</div>';

    const targetBtn = document.getElementById('btn-tower-targeting');
    if (targetBtn) {
      targetBtn.addEventListener('click', function () {
        if (actions.cycleTargeting) actions.cycleTargeting(tower.id);
      });
    }

    const sellBtn = document.getElementById('btn-tower-sell');
    if (sellBtn) {
      sellBtn.addEventListener('click', function () {
        if (actions.sellTower) actions.sellTower(tower.id);
      });
    }

    const fBtns = dom.inspectorContent.querySelectorAll('.fusion-btn');
    for (let i = 0; i < fBtns.length; i++) {
      (function (btn) {
        const targetId = btn.dataset.fusionTarget;
        const consumeId = btn.dataset.consumeId ? Number(btn.dataset.consumeId) : null;
        btn.addEventListener('click', function () {
          if (btn.dataset.locked) return;
          if (actions.fuseTower) actions.fuseTower(tower.id, targetId);
        });
        btn.addEventListener('mouseenter', function () {
          if (uiRef && consumeId && !btn.dataset.locked) uiRef.hoveredConsumeTowerId = consumeId;
        });
        btn.addEventListener('mouseleave', function () {
          if (uiRef) uiRef.hoveredConsumeTowerId = null;
        });
      })(fBtns[i]);
    }
  }

  function updateTowerInspectorLive(state, tower, phaseGroup) {
    const stats = Engine.getTowerStats(tower, state);
    const dmgEl = document.getElementById('insp-dmg');
    const spdRngEl = document.getElementById('insp-spd-rng');
    const perfEl = document.getElementById('insp-perf');
    const targetBtn = document.getElementById('btn-tower-targeting');
    const sellBtn = document.getElementById('btn-tower-sell');

    if (dmgEl) dmgEl.textContent = String(stats.damage);
    if (spdRngEl) spdRngEl.textContent = stats.attackSpeed.toFixed(2) + ' / ' + stats.range;
    if (perfEl) perfEl.textContent = formatNum(tower.totalDamage) + ' / ' + tower.kills;
    if (targetBtn) {
      targetBtn.textContent = '타게팅: ' + getTargetingLabel(tower.targeting);
      targetBtn.disabled = phaseGroup !== 'play';
    }
    if (sellBtn) {
      const refund = Math.floor(tower.investedGold * state.globalMods.sellRefundRatio);
      sellBtn.textContent = '판매 (+' + refund + ')';
      sellBtn.disabled = phaseGroup !== 'play';
    }

    // 이중 가드: data-locked="1" 검사로 골드 증가 틱에서도 잠금 해제 절대 불가
    const fBtns = dom.inspectorContent.querySelectorAll('.fusion-btn');
    for (let i = 0; i < fBtns.length; i++) {
      const btn = fBtns[i];
      const isLocked = Boolean(btn.dataset.locked);
      const hasConsume = Boolean(btn.dataset.consumeId);
      const fee = Number(btn.dataset.fee || '0');
      btn.disabled = isLocked || phaseGroup !== 'play' || !hasConsume || state.gold < fee;
    }
  }

  /* ------------------------------------------------------------------------
   * 5. 기연 유물 모달 / 조합표 모달 / 결과 모달
   * ------------------------------------------------------------------------ */
  function syncModals(state) {
    // (a) 기연 유물 3지선다 모달 (+ 4파 금단기 돌파 해금 배너)
    const choiceVisible = state.phase === 'choice';
    const choiceSig = choiceVisible
      ? state.currentWave + '|' + (state.justUnlockedMythic ? 1 : 0) + '|' + state.choiceRerollRemaining + '|' + state.pendingChoices.map(function (c) { return c.id; }).join(',')
      : 'hidden';

    if (choiceSig !== cache.choiceSig) {
      cache.choiceSig = choiceSig;
      dom.choiceOverlay.classList.toggle('hidden', !choiceVisible);
      if (choiceVisible) {
        dom.choiceBadge.textContent = state.justUnlockedMythic
          ? '4파 돌파 · 금단기 각성'
          : state.currentWave + '파 돌파 기연';
        dom.choiceUnlockBanner.classList.toggle('hidden', !state.justUnlockedMythic);
        dom.choiceTitle.textContent = '기연 유물을 선택하세요';
        dom.choiceDesc.textContent = state.justUnlockedMythic
          ? '금단기에 도달해 Tier 3 신화 융합(+160g · 고유 1기)이 열렸습니다! 기연 유물 1종도 함께 선택하세요.'
          : '빌드 전체를 강화하는 기연 유물 1종을 고르세요. (모달당 무료 리롤 1회)';
        dom.choiceGrid.innerHTML = '';

        for (let i = 0; i < state.pendingChoices.length; i++) {
          const card = state.pendingChoices[i];
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'choice-card';
          btn.innerHTML =
            '<span class="choice-card-tag">' + escapeHtml(card.tag || '기연 유물') + '</span>' +
            '<span class="choice-card-title">✦ ' + escapeHtml(card.title) + '</span>' +
            '<span class="choice-card-desc">' + escapeHtml(card.desc) + '</span>';
          (function (idx) {
            btn.addEventListener('click', function () {
              if (actions.pickRelic) actions.pickRelic(idx);
            });
          })(i);
          dom.choiceGrid.appendChild(btn);
        }

        const rem = state.choiceRerollRemaining;
        dom.btnRelicReroll.textContent = rem > 0 ? '무료 리롤 (' + rem + '/1)' : '무료 리롤 사용됨';
        dom.btnRelicReroll.disabled = rem <= 0;
      }
    }
    if (choiceVisible) {
      dom.choiceGold.textContent = String(state.gold);
    }

    // (b) 조합표(도감) 모달 (codexSig에 mythicUnlocked, gold 포함 — 자동 일시정지 상태라 틱 낭비 0)
    const codexSig = state.codexOpen
      ? [
          'open',
          state.mythicUnlocked ? 'M1' : 'M0',
          state.gold,
          state.towers.map(function (t) { return t.typeId; }).sort().join(',')
        ].join(':')
      : 'closed';
    if (codexSig !== cache.codexSig) {
      cache.codexSig = codexSig;
      dom.codexOverlay.classList.toggle('hidden', !state.codexOpen);
      if (state.codexOpen) {
        renderCodexBody(state);
      }
    }

    // (c) 승리 / 패배 결과 모달 (난이도 표기 포함)
    const resVisible = state.phase === 'victory' || state.phase === 'gameover';
    const resSig = resVisible
      ? [state.phase, state.difficulty, state.defeatReason, state.currentWave, state.kills, state.endlessMode].join('|')
      : 'hidden';
    if (resSig !== cache.resultSig) {
      cache.resultSig = resSig;
      dom.resultOverlay.classList.toggle('hidden', !resVisible);
      if (resVisible) {
        const isVictory = state.phase === 'victory';
        const diffPreset = Engine.getDifficultyPreset(state.difficulty);
        dom.resultBadge.textContent = (isVictory ? '10파 방어 성공' : '방어 실패') + ' · ' + diffPreset.label;
        if (isVictory) {
          dom.resultTitle.textContent = state.difficulty === 'hard' ? '천겁 천년 요수왕 격파!' : '천년 요수왕 격파!';
          dom.resultDesc.textContent = '10파 최종보스를 완전히 섬멸했습니다! 이 진법 그대로 무한 수련(11파~)에서 한계를 시험해 보세요.';
        } else if (state.defeatReason === 'boss_leaked') {
          dom.resultTitle.textContent = '최종보스 돌파 — 수련처 함락';
          dom.resultDesc.textContent = '보스가 출구까지 돌파하여 남은 생명과 무관하게 방어에 실패했습니다. 고유 신화 진법과 전역 시너지로 보스 화력을 집중하세요!';
        } else {
          dom.resultTitle.textContent = '수련처 방어 실패';
          dom.resultDesc.textContent = state.currentWave + '파에서 생명이 모두 소진되었습니다. 상점 잠금과 4파 이후 신화 융합을 노려보세요!';
        }

        const mythicsOwned = state.towers.filter(function (t) {
          return DATA.towers[t.typeId] && DATA.towers[t.typeId].tier === 3;
        }).length;

        dom.resultStats.innerHTML =
          '<div><dt>난이도 / 도달</dt><dd>' + escapeHtml(diffPreset.label) + ' · ' + state.currentWave + '파' + (state.endlessMode ? ' (무한)' : '') + '</dd></div>' +
          '<div><dt>총 처치 요수</dt><dd>' + formatNum(state.kills) + '마리</dd></div>' +
          '<div><dt>배치 진법 / 신화</dt><dd>' + state.towers.length + '기 / 신화 ' + mythicsOwned + '기</dd></div>' +
          '<div><dt>보유 기연 유물</dt><dd>' + state.relicIds.length + '종</dd></div>';

        dom.btnOverlayEndless.classList.toggle('hidden', !isVictory);
      }
    }
  }

  function renderCodexBody(state) {
    const tier1Owned = {};
    const onBoardSet = {};
    const fusionByTarget = {};

    for (let i = 0; i < state.towers.length; i++) {
      const t = state.towers[i];
      const d = DATA.towers[t.typeId];
      onBoardSet[t.typeId] = (onBoardSet[t.typeId] || 0) + 1;
      if (d && d.tier === 1) {
        tier1Owned[d.id] = (tier1Owned[d.id] || 0) + 1;
      }

      const opts = Engine.getFusionOptions(state, t.id);
      for (let j = 0; j < opts.length; j++) {
        const o = opts[j];
        if (!fusionByTarget[o.targetId]) {
          fusionByTarget[o.targetId] = { hasBase: false, baseNames: [], hasIngredient: false, ready: false, locked: o.locked, lockReason: o.lockReason, needGold: false };
        }
        const entry = fusionByTarget[o.targetId];
        entry.hasBase = true;
        if (entry.baseNames.indexOf(d.shortName) === -1) entry.baseNames.push(d.shortName);
        if (o.ingredientTower) entry.hasIngredient = true;
        if (o.ready) entry.ready = true;
        if (!o.locked && o.ingredientTower && !o.canAfford) entry.needGold = true;
      }
    }

    const renderMythicCards = function () {
      return DATA.mythicIds.map(function (id) {
        const def = DATA.towers[id];
        const info = fusionByTarget[id] || null;
        const ownedOnBoard = (onBoardSet[id] || 0) > 0;

        let badgeText = '재료 부족';
        let badgeCls = 'is-need-mat';
        if (ownedOnBoard) {
          badgeText = '보유 중(1기 제한)';
          badgeCls = 'is-owned';
        } else if (!state.mythicUnlocked) {
          badgeText = '4파 격파 후 해금';
          badgeCls = 'is-locked';
        } else if (info && info.ready) {
          badgeText = '융합 가능';
          badgeCls = 'is-ready';
        } else if (info && info.needGold) {
          badgeText = '영석 부족';
          badgeCls = 'is-need-gold';
        }

        const baseRow = info && info.hasBase
          ? '<div class="codex-base-row">보유 기반 2성: <strong>' + escapeHtml(info.baseNames.join(', ')) + '</strong></div>'
          : '<div class="codex-base-row">기반 2성: 전장 미보유</div>';

        const elPills = def.elements.map(function (el) {
          const b = DATA.towers[el];
          const cnt = tier1Owned[el] || 0;
          return (
            '<span class="codex-el-pill ' + (cnt > 0 ? 'is-owned' : '') + '">' +
            escapeHtml(b.shortName + '(' + b.hanja + ') ×' + cnt) +
            '</span>'
          );
        }).join('');

        return (
          '<div class="codex-card is-mythic">' +
            '<div class="codex-card-head">' +
              '<span class="codex-card-name" style="color:' + def.color + '">' + escapeHtml(def.symbol + ' ' + def.name) + '</span>' +
              '<span class="codex-card-meta">' +
                '<span class="codex-status-badge ' + badgeCls + '">' + escapeHtml(badgeText) + '</span>' +
                '<span class="codex-card-fee">+' + def.mergeFee + 'g</span>' +
              '</span>' +
            '</div>' +
            baseRow +
            '<div class="codex-els">' + elPills + '</div>' +
            '<p class="codex-card-desc">' + escapeHtml(def.desc) + '</p>' +
          '</div>'
        );
      }).join('');
    };

    const renderTier2Cards = function () {
      const sigIds = ['fire+metal', 'water+wood', 'earth+fire'];
      return sigIds.map(function (id) {
        const def = DATA.towers[id];
        const info = fusionByTarget[id] || null;
        const ownedOnBoard = (onBoardSet[id] || 0) > 0;

        let badgeText = '재료 부족';
        let badgeCls = 'is-need-mat';
        if (ownedOnBoard) {
          badgeText = '보유 중';
          badgeCls = 'is-owned';
        } else if (info && info.ready) {
          badgeText = '융합 가능';
          badgeCls = 'is-ready';
        } else if (info && info.needGold) {
          badgeText = '영석 부족';
          badgeCls = 'is-need-gold';
        }

        const elPills = def.elements.map(function (el) {
          const b = DATA.towers[el];
          const cnt = tier1Owned[el] || 0;
          return (
            '<span class="codex-el-pill ' + (cnt > 0 ? 'is-owned' : '') + '">' +
            escapeHtml(b.shortName + '(' + b.hanja + ') ×' + cnt) +
            '</span>'
          );
        }).join('');

        return (
          '<div class="codex-card">' +
            '<div class="codex-card-head">' +
              '<span class="codex-card-name" style="color:' + def.color + '">' + escapeHtml(def.symbol + ' ' + def.name) + '</span>' +
              '<span class="codex-card-meta">' +
                '<span class="codex-status-badge ' + badgeCls + '">' + escapeHtml(badgeText) + '</span>' +
                '<span class="codex-card-fee">+' + def.mergeFee + 'g</span>' +
              '</span>' +
            '</div>' +
            '<div class="codex-els">' + elPills + '</div>' +
            '<p class="codex-card-desc">' + escapeHtml(def.desc) + '</p>' +
          '</div>'
        );
      }).join('');
    };

    dom.codexBody.innerHTML =
      '<div>' +
        '<div class="codex-group-title">★ Tier 3 신화 진법 4종 (4파 격파 후 해금 · +160g · 전장 고유 1기 · 1성 재료 ×N 표기)</div>' +
        '<div class="codex-grid">' + renderMythicCards() + '</div>' +
      '</div>' +
      '<div>' +
        '<div class="codex-group-title">◆ Tier 2 전용 영웅 진법 3종 (나머지 7쌍은 공용 합진 +20g · 상점가=재료원가 100% 일치)</div>' +
        '<div class="codex-grid">' + renderTier2Cards() + '</div>' +
      '</div>';
  }

  function sync(state) {
    syncHud(state);
    syncWaveBanner(state);
    syncSynergyBar(state);
    syncShop(state);
    syncInspector(state);
    syncModals(state);
  }

  window.GameUI = {
    init: init,
    sync: sync,
    resetCache: resetCache
  };
})();
