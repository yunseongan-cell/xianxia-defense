/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.3 — HUD / 4칸 상점 / 시너지 바 / 조합표 / 인스펙터
 * --------------------------------------------------------------------------
 * - 비파괴 라이브 패치: 영석·누적피해 틱에서 상점/시너지/인스펙터 버튼 DOM 재구축 금지
 * - 상점 슬롯 선택 시 즉시 시너지 바 활성 예정 강조 (모바일 대응)
 * - 인스펙터 융합 버튼 호버 시 캔버스 흡수 대상 하이라이트 + 모바일용 좌표 표기
 * - 최종보스/중보스 경고 배너 + 강조 체력바 (보스 선처치 시 null-safe 숨김)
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
    const hudSig = [
      waveText, towersText, state.gold, state.lives, state.kills,
      state.phase, state.paused, state.speedMult, state.codexOpen, state.endlessMode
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
    const waveSig = targetWaveNum + '|' + state.phase + '|' + (waveDef ? waveDef.title : '');

    if (waveSig !== cache.waveSig && waveDef) {
      cache.waveSig = waveSig;
      dom.waveTitle.textContent = waveDef.title;
      dom.waveHint.textContent = waveDef.hint;

      const scale = waveDef.scale || null;
      const html = waveDef.groups.map(function (g) {
        const e = DATA.enemies[g.enemyId];
        if (!e) return '';
        const hp = scale ? Math.round(e.maxHp * scale.hpMult) : e.maxHp;
        const spd = scale ? Math.round(e.speed * scale.spdMult) : e.speed;
        const armor = scale ? e.armor + scale.armorAdd : e.armor;
        const tags = [];
        if (e.instantDefeatOnLeak) tags.push('<span class="gimmick-tag is-fatal">유출 시 즉시패배</span>');
        else if (e.isMidBoss) tags.push('<span class="gimmick-tag">중보스 -5생명</span>');
        if (e.regenPerSec) {
          const rVal = scale ? Math.round(e.regenPerSec * Math.sqrt(scale.hpMult)) : e.regenPerSec;
          tags.push('<span class="gimmick-tag is-regen">재생 ' + rVal + '/s</span>');
        }
        if (e.slowResist) {
          tags.push('<span class="gimmick-tag">둔화저항 ' + Math.round(e.slowResist * 100) + '%</span>');
        }
        return (
          '<span class="wave-chip">' +
          '<strong>' + escapeHtml(e.name) + '×' + g.count + '</strong>' +
          '<span>HP ' + formatNum(hp) + '</span>' +
          (armor > 0 ? '<span>방 ' + armor + '</span>' : '') +
          '<span>속 ' + spd + '</span>' +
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
   * 2. 전장 전역 시너지 바 (상점 선택 시 즉시 활성 예정 프리뷰 강조)
   * ------------------------------------------------------------------------ */
  function syncSynergyBar(state) {
    const curSyn = Engine.getActiveSynergies(state);
    let previewTowerId = null;
    if (state.selectedShopSlot !== null) {
      const slot = state.shop.slots[state.selectedShopSlot];
      if (slot && !slot.sold) previewTowerId = slot.towerId;
    }
    const prevSyn = previewTowerId ? Engine.getActiveSynergies(state, previewTowerId) : null;

    const sig = JSON.stringify(curSyn.counts) + '|' + curSyn.harmonyCount + '|' + (previewTowerId || '');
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

      const tooltipLines = def.thresholds.map(function (th) {
        return '[' + th + '] ' + def.tiers[th].label;
      }).join('\n');

      const countDisplay = nextVal > curVal ? (curVal + '→' + nextVal + '/' + targetStr) : (curVal + '/' + targetStr);
      const badgeText = tierUp
        ? (nextTier + ' 활성 예정!')
        : (curTier > 0 ? (isHarmony ? '발동' : curTier + '단계') : '');

      return (
        '<div class="syn-pill ' + tierCls + ' ' + prevCls + '" title="' + escapeHtml(def.name + '\n' + tooltipLines) + '">' +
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

    // 비파괴 라이브 패치: 영석 부족 클래스 & 리롤 버튼 텍스트/disabled만 직접 갱신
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
      : '단축키 1~4 · R 리롤 · C 조합표 · 5파부터 T2 등장';
    dom.btnShopReroll.textContent = allLocked ? '전부 잠금됨' : '상점 리롤 (' + rerollCost + ')';
    dom.btnShopReroll.disabled = phaseGroup !== 'play' || allLocked || state.gold < rerollCost;

    // 보유 기연 유물 스트립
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
   * 4. 선택 진법 인스펙터 (비파괴 라이브 패치 + 3갈래 신화 융합 지원)
   * ------------------------------------------------------------------------ */
  function syncInspector(state) {
    const phaseGroup = (state.phase === 'ready' || state.phase === 'wave') && !state.codexOpen ? 'play' : 'locked';
    const selectedTower = state.selectedTowerId ? Engine.getTowerById(state, state.selectedTowerId) : null;
    const selectedSlot = state.selectedShopSlot !== null ? state.shop.slots[state.selectedShopSlot] : null;

    let structSig = 'empty:' + phaseGroup;
    let fusionOpts = [];

    if (selectedTower) {
      fusionOpts = Engine.getFusionOptions(state, selectedTower.id);
      const matSig = fusionOpts.map(function (o) {
        return o.targetId + ':' + (o.ingredientTower ? o.ingredientTower.id : 'none');
      }).join(',');
      structSig = 'tower:' + selectedTower.id + ':' + selectedTower.typeId + ':' + matSig + ':' + phaseGroup;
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
            '<span>• 배치된 진법을 클릭하면 전장 어디의 재료든 흡수해 <strong>2속성 영웅 → 3속성 신화</strong>로 융합할 수 있습니다.</span>' +
            '<span>• 우측 상단 <strong>[조합표]</strong>에서 신화 4종 레시피와 보유 재료를 언제든 확인하세요.</span>' +
          '</div>';
      }
    }

    if (selectedTower) {
      updateTowerInspectorLive(state, selectedTower, fusionOpts, phaseGroup);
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
      const sectionLabel = def.tier === 2 ? '★ Tier 3 신화 융합 (재료 흡수)' : 'Tier 2 융합 (재료 흡수)';
      const btns = fusionOpts.map(function (o) {
        const needDef = DATA.towers[o.needElement];
        const tierCls = o.targetDef.tier === 3 ? 'is-mythic' : (o.targetDef.isSignature ? 'is-signature' : '');
        const matText = o.ingredientTower
          ? needDef.shortName + '(' + o.ingredientTower.col + ',' + o.ingredientTower.row + ') 흡수 준비'
          : '재료 ' + needDef.shortName + ' 1기 필요';
        return (
          '<button type="button" class="fusion-btn ' + tierCls + '" ' +
            'data-fusion-target="' + escapeHtml(o.targetId) + '" ' +
            'data-consume-id="' + (o.ingredientTower ? o.ingredientTower.id : '') + '" ' +
            'data-fee="' + o.fee + '">' +
            '<span class="fusion-btn-left">' +
              '<span class="fusion-btn-name" style="color:' + o.targetDef.color + '">' +
                escapeHtml(o.targetDef.symbol + ' ' + o.targetDef.name) +
              '</span>' +
              '<span class="fusion-btn-mat ' + (o.ingredientTower ? 'is-ready' : '') + '">' + escapeHtml(matText) + '</span>' +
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
          if (actions.fuseTower) actions.fuseTower(tower.id, targetId);
        });
        btn.addEventListener('mouseenter', function () {
          if (uiRef && consumeId) uiRef.hoveredConsumeTowerId = consumeId;
        });
        btn.addEventListener('mouseleave', function () {
          if (uiRef) uiRef.hoveredConsumeTowerId = null;
        });
      })(fBtns[i]);
    }
  }

  function updateTowerInspectorLive(state, tower, fusionOpts, phaseGroup) {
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

    const fBtns = dom.inspectorContent.querySelectorAll('.fusion-btn');
    for (let i = 0; i < fBtns.length; i++) {
      const btn = fBtns[i];
      const hasConsume = Boolean(btn.dataset.consumeId);
      const fee = Number(btn.dataset.fee || '0');
      btn.disabled = phaseGroup !== 'play' || !hasConsume || state.gold < fee;
    }
  }

  /* ------------------------------------------------------------------------
   * 5. 기연 유물 모달 / 조합표 모달 / 결과 모달
   * ------------------------------------------------------------------------ */
  function syncModals(state) {
    // (a) 기연 유물 3지선다 모달
    const choiceVisible = state.phase === 'choice';
    const choiceSig = choiceVisible
      ? state.currentWave + '|' + state.choiceRerollRemaining + '|' + state.pendingChoices.map(function (c) { return c.id; }).join(',')
      : 'hidden';

    if (choiceSig !== cache.choiceSig) {
      cache.choiceSig = choiceSig;
      dom.choiceOverlay.classList.toggle('hidden', !choiceVisible);
      if (choiceVisible) {
        dom.choiceBadge.textContent = state.currentWave + '파 돌파 기연';
        dom.choiceTitle.textContent = '기연 유물을 선택하세요';
        dom.choiceDesc.textContent = '빌드 전체를 강화하는 기연 유물 1종을 고르세요. (모달당 무료 리롤 1회)';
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

    // (b) 조합표(도감) 모달
    const codexSig = state.codexOpen
      ? 'open:' + state.towers.map(function (t) { return t.typeId; }).sort().join(',')
      : 'closed';
    if (codexSig !== cache.codexSig) {
      cache.codexSig = codexSig;
      dom.codexOverlay.classList.toggle('hidden', !state.codexOpen);
      if (state.codexOpen) {
        renderCodexBody(state);
      }
    }

    // (c) 승리 / 패배 결과 모달
    const resVisible = state.phase === 'victory' || state.phase === 'gameover';
    const resSig = resVisible
      ? state.phase + '|' + state.defeatReason + '|' + state.currentWave + '|' + state.kills + '|' + state.endlessMode
      : 'hidden';
    if (resSig !== cache.resultSig) {
      cache.resultSig = resSig;
      dom.resultOverlay.classList.toggle('hidden', !resVisible);
      if (resVisible) {
        const isVictory = state.phase === 'victory';
        dom.resultBadge.textContent = isVictory ? '10파 방어 성공' : '방어 실패';
        if (isVictory) {
          dom.resultTitle.textContent = '천년 요수왕 격파!';
          dom.resultDesc.textContent = '10파 최종보스를 완전히 섬멸했습니다! 이 진법 그대로 무한 수련(11파~)에서 한계를 시험해 보세요.';
        } else if (state.defeatReason === 'boss_leaked') {
          dom.resultTitle.textContent = '최종보스 돌파 — 수련처 함락';
          dom.resultDesc.textContent = '보스가 출구까지 돌파하여 남은 생명과 무관하게 방어에 실패했습니다. 신화 진법과 전역 시너지로 보스 화력을 집중하세요!';
        } else {
          dom.resultTitle.textContent = '수련처 방어 실패';
          dom.resultDesc.textContent = state.currentWave + '파에서 생명이 모두 소진되었습니다. 상점 잠금과 3속성 신화 융합을 노려보세요!';
        }

        const mythicsOwned = state.towers.filter(function (t) {
          return DATA.towers[t.typeId] && DATA.towers[t.typeId].tier === 3;
        }).length;

        dom.resultStats.innerHTML =
          '<div><dt>도달 웨이브</dt><dd>' + state.currentWave + '파' + (state.endlessMode ? ' (무한)' : '') + '</dd></div>' +
          '<div><dt>총 처치 요수</dt><dd>' + formatNum(state.kills) + '마리</dd></div>' +
          '<div><dt>배치 진법 / 신화</dt><dd>' + state.towers.length + '기 / 신화 ' + mythicsOwned + '기</dd></div>' +
          '<div><dt>보유 기연 유물</dt><dd>' + state.relicIds.length + '종</dd></div>';

        dom.btnOverlayEndless.classList.toggle('hidden', !isVictory);
      }
    }
  }

  function renderCodexBody(state) {
    const syn = Engine.getActiveSynergies(state);
    const tier1Owned = {};
    for (let i = 0; i < state.towers.length; i++) {
      const d = DATA.towers[state.towers[i].typeId];
      if (d && d.tier === 1) tier1Owned[d.id] = (tier1Owned[d.id] || 0) + 1;
    }

    const renderGroup = function (ids, isMythic) {
      return ids.map(function (id) {
        const def = DATA.towers[id];
        const elPills = def.elements.map(function (el) {
          const b = DATA.towers[el];
          const owned = (syn.counts[el] || 0) > 0;
          return (
            '<span class="codex-el-pill ' + (owned ? 'is-owned' : '') + '">' +
            escapeHtml(b.shortName + '(' + b.hanja + ')') +
            (owned ? ' ✓' : '') +
            '</span>'
          );
        }).join('');
        return (
          '<div class="codex-card ' + (isMythic ? 'is-mythic' : '') + '">' +
            '<div class="codex-card-head">' +
              '<span class="codex-card-name" style="color:' + def.color + '">' + escapeHtml(def.symbol + ' ' + def.name) + '</span>' +
              '<span class="codex-card-fee">융합 +' + def.mergeFee + 'g</span>' +
            '</div>' +
            '<div class="codex-els">' + elPills + '</div>' +
            '<p class="codex-card-desc">' + escapeHtml(def.desc) + '</p>' +
          '</div>'
        );
      }).join('');
    };

    const sigIds = ['fire+metal', 'water+wood', 'earth+fire'];
    dom.codexBody.innerHTML =
      '<div>' +
        '<div class="codex-group-title">★ Tier 3 신화 진법 4종 (2속성 10쌍 100% 도달 가능 · 어떤 2속성에서든 남은 1속성 흡수)</div>' +
        '<div class="codex-grid">' + renderGroup(DATA.mythicIds, true) + '</div>' +
      '</div>' +
      '<div>' +
        '<div class="codex-group-title">◆ Tier 2 전용 영웅 진법 3종 (나머지 7쌍은 공용 합진 +20g으로 융합)</div>' +
        '<div class="codex-grid">' + renderGroup(sigIds, false) + '</div>' +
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
