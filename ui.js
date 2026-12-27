/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.6.0 — HUD / 경지 돌파 / 상점 / 신화 각성·제련·이전 / 모달
 * --------------------------------------------------------------------------
 * - 비파괴 라이브 패치 유지 (data-locked="1" 이중 가드, phase: 'event' 전역 입력 차단)
 * - 3단 볼륨(#btn-audio: loud/soft/muted) · 1x/2x/3x 배속 · 시너지 6극의(.is-tier-6)
 * - 신화 인스펙터 1화면 수납: .awaken-panel/.awaken-badge · .refine-section · .move-btn
 * - 오행 5신화 동적 도감 · 유물 모달 판당 무료 1회 + 40g 유료 리롤 · 보스 중 예고 바 라이브 숨김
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
    realmSig: '',
    relicSig: '',
    inspectorStructSig: '',
    choiceSig: '',
    eventSig: '',
    codexSig: '',
    resultSig: ''
  };

  function resetCache() {
    cache.hudSig = '';
    cache.waveSig = '';
    cache.synergySig = '';
    cache.shopSig = '';
    cache.realmSig = '';
    cache.relicSig = '';
    cache.inspectorStructSig = '';
    cache.choiceSig = '';
    cache.eventSig = '';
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

  function getPrimaryElementDef(def) {
    if (!def) return null;
    const el = def.primaryElement || (def.elements && def.elements[0]);
    return el && DATA.towers[el] ? DATA.towers[el] : null;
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
    if (state.phase === 'event') return '돌발 기연';
    if (state.phase === 'victory') return '승리';
    if (state.phase === 'gameover') return '패배';
    return '대기';
  }

  function formatAffixTags(affixIds) {
    if (!affixIds || affixIds.length === 0) return '';
    return affixIds.map(function (id) {
      const a = DATA.bossAffixes[id];
      return a ? a.tag : '[' + id + ']';
    }).join(' ');
  }

  function formatAffixTooltip(affixIds) {
    if (!affixIds || affixIds.length === 0) return '';
    return affixIds.map(function (id) {
      const a = DATA.bossAffixes[id];
      return a ? (a.tag + ' ' + a.desc) : id;
    }).join('\n');
  }

  function formatSynergyTooltip(key, waveNum, state) {
    const def = DATA.globalSynergies[key];
    const w = Math.max(1, waveNum || 1);
    const realm = Engine.getCurrentRealm(state);
    const baseProcMult = 1 + (state && state.globalMods ? (state.globalMods.synergyProcDamagePct || 0) : 0);
    const fixedProcMult = baseProcMult * (1 + (realm.synergyBonus || 0));
    const lines = [];

    if (key === 'metal') {
      lines.push('[2] 치명타 시 주변 90px 적 1명에게 공격력 60% 황금 검기 연쇄');
      lines.push('[4] 치명타율 +10%, 주변 90px 적 2명에게 공격력 90% 황금 검기 연쇄');
      lines.push('[6 만검극의] 치명타율 +18%, 3명 120% 검기 연쇄 + 치명타 시 방어 40% 관통');
    } else if (key === 'wood') {
      const b2 = Math.round(Engine.getScaledSynergyValue(def.tiers[2].burstDamage, w) * fixedProcMult);
      const b4 = Math.round(Engine.getScaledSynergyValue(def.tiers[4].burstDamage, w) * fixedProcMult);
      const b6 = Math.round(Engine.getScaledSynergyValue(def.tiers[6].burstDamage, w) * fixedProcMult);
      lines.push('[2] 독 적 사망 시 85px 독안개 폭발(현재 ' + w + '파 기준 방무 ' + b2 + ' + 독 전염)');
      lines.push('[4] 115px 독안개 폭발(방무 ' + b4 + ') + 독 틱 피해 +35%');
      lines.push('[6 만독극의] 140px 폭발(방무 ' + b6 + ') + 독 틱 +65% + 독 표식 적 받는 피해 +12%');
    } else if (key === 'water') {
      const s2 = Math.round(Engine.getScaledSynergyValue(def.tiers[2].shatterDamage, w) * fixedProcMult);
      const s4 = Math.round(Engine.getScaledSynergyValue(def.tiers[4].shatterDamage, w) * fixedProcMult);
      const s6 = Math.round(Engine.getScaledSynergyValue(def.tiers[6].shatterDamage, w) * fixedProcMult);
      lines.push('[2] 둔화 적 수 계열 4타 누적 시 0.8초 빙결 + ' + s2 + ' 쇄빙 피해');
      lines.push('[4] 둔화 적 수 계열 3타 누적 시 1.1초 빙결 + ' + s4 + ' 쇄빙 피해');
      lines.push('[6 빙하극의] 2타 누적 시 1.3초 빙결 + ' + s6 + ' 쇄빙 + 둔화·빙결 적 받는 피해 +10%');
    } else if (key === 'fire') {
      const t2 = Math.round(Engine.getScaledSynergyValue(def.tiers[2].burnTickDamage, w) * fixedProcMult);
      const t4 = Math.round(Engine.getScaledSynergyValue(def.tiers[4].burnTickDamage, w) * fixedProcMult);
      const d4 = Math.round(Engine.getScaledSynergyValue(def.tiers[4].deathBlastDamage, w) * fixedProcMult);
      const t6 = Math.round(Engine.getScaledSynergyValue(def.tiers[6].burnTickDamage, w) * fixedProcMult);
      const d6 = Math.round(Engine.getScaledSynergyValue(def.tiers[6].deathBlastDamage, w) * fixedProcMult);
      lines.push('[2] 화 계열 착탄 시 화상(' + t2 + '/0.5초) + 폭발 반경 +15%');
      lines.push('[4] 화상(' + t4 + '/0.5초) + 반경 +30% + 화상 적 사망 시 65px 폭발(' + d4 + ')');
      lines.push('[6 업화극의] 화상(' + t6 + '/0.5초) + 반경 +45% + 90px 폭발(' + d6 + ') + 화상 재전염');
    } else if (key === 'earth') {
      lines.push('[2] 토 계열 4타마다 90px 지진 충격파(방깎 -5 + 0.35초 경직)');
      lines.push('[4] 토 계열 3타마다 115px 충격파(방깎 -8 + 0.55초 경직 + 공력 70%)');
      lines.push('[6 후토극의] 토 계열 2타마다 140px 대지진(방깎 -12 + 0.75초 기절 + 공력 115%)');
    } else if (key === 'harmony') {
      const bolt = Math.round(Engine.getScaledSynergyValue(def.tiers[5].damage, w) * fixedProcMult);
      lines.push('[5 주속성 5종] 주속성(金·木·水·火·土) 5종 모두 배치 시 착탄 22% 확률 오행 낙뢰(현재 ' + w + '파 기준 방무 ' + bolt + ', 85px)');
    }
    return def.name + ' (' + w + '파 · ' + realm.name + ' 기준)\n' + lines.join('\n');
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
      btnMap: document.getElementById('btn-map'),
      btnDifficulty: document.getElementById('btn-difficulty'),
      curseBadge: document.getElementById('curse-badge'),
      btnCodex: document.getElementById('btn-codex'),
      btnWave: document.getElementById('btn-wave'),
      btnSpeed: document.getElementById('btn-speed'),
      btnPause: document.getElementById('btn-pause'),
      btnAudio: document.getElementById('btn-audio'),
      btnRestart: document.getElementById('btn-restart'),
      synergyBar: document.getElementById('synergy-bar'),
      waveTitle: document.getElementById('wave-title'),
      bossPreviewBar: document.getElementById('boss-preview-bar'),
      waveHint: document.getElementById('wave-hint'),
      toastMsg: document.getElementById('toast-msg'),
      waveChips: document.getElementById('wave-chips'),
      bossBar: document.getElementById('boss-bar'),
      bossBarBadge: document.getElementById('boss-bar-badge'),
      bossBarName: document.getElementById('boss-bar-name'),
      bossBarHp: document.getElementById('boss-bar-hp'),
      bossHpFill: document.getElementById('boss-hp-fill'),
      bossShieldFill: document.getElementById('boss-shield-fill'),
      shopTierHint: document.getElementById('shop-tier-hint'),
      btnRealm: document.getElementById('btn-realm'),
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
      eventOverlay: document.getElementById('event-overlay'),
      eventBadge: document.getElementById('event-badge'),
      eventTitle: document.getElementById('event-title'),
      eventDesc: document.getElementById('event-desc'),
      eventGrid: document.getElementById('event-grid'),
      btnEventRisk: document.getElementById('btn-event-risk'),
      btnEventSafe: document.getElementById('btn-event-safe'),
      eventGold: document.getElementById('event-gold'),
      eventLives: document.getElementById('event-lives'),
      codexOverlay: document.getElementById('codex-overlay'),
      codexBody: document.getElementById('codex-body'),
      btnCodexClose: document.getElementById('btn-codex-close'),
      resultOverlay: document.getElementById('result-overlay'),
      resultBadge: document.getElementById('result-badge'),
      resultTitle: document.getElementById('result-title'),
      resultDesc: document.getElementById('result-desc'),
      resultStats: document.getElementById('result-stats'),
      resultReport: document.getElementById('result-report'),
      btnOverlayEndless: document.getElementById('btn-overlay-endless'),
      btnOverlayRestart: document.getElementById('btn-overlay-restart')
    };

    if (dom.btnMap) {
      dom.btnMap.addEventListener('click', function () {
        if (actions.toggleMap) actions.toggleMap();
      });
    }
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
    if (dom.btnAudio) {
      dom.btnAudio.addEventListener('click', function () {
        if (actions.cycleAudio) actions.cycleAudio();
        else if (actions.toggleAudio) actions.toggleAudio();
      });
    }
    dom.btnRestart.addEventListener('click', function () {
      if (actions.restart) actions.restart();
    });
    if (dom.btnRealm) {
      dom.btnRealm.addEventListener('click', function () {
        if (actions.breakthroughRealm) actions.breakthroughRealm();
      });
    }
    dom.btnShopReroll.addEventListener('click', function () {
      if (actions.rerollShop) actions.rerollShop();
    });
    dom.btnRelicReroll.addEventListener('click', function () {
      if (actions.rerollRelics) actions.rerollRelics();
    });
    if (dom.btnEventRisk) {
      dom.btnEventRisk.addEventListener('click', function () {
        if (actions.resolveEvent) actions.resolveEvent('risk');
      });
    }
    if (dom.btnEventSafe) {
      dom.btnEventSafe.addEventListener('click', function () {
        if (actions.resolveEvent) actions.resolveEvent('safe');
      });
    }
    dom.btnOverlayEndless.addEventListener('click', function () {
      if (actions.enterEndless) actions.enterEndless();
    });
    dom.btnOverlayRestart.addEventListener('click', function () {
      if (actions.restart) actions.restart();
    });

    resetCache();
    syncAudioButton();
  }

  const AUDIO_ICONS = {
    loud: '<svg class="audio-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>',
    soft: '<svg class="audio-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>',
    muted: '<svg class="audio-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="22" y1="9" x2="16" y2="15"></line><line x1="16" y1="9" x2="22" y2="15"></line></svg>'
  };

  function syncAudioButton() {
    if (!dom.btnAudio) return;
    const Audio = window.GameAudio;
    let mode = 'loud';
    if (Audio && typeof Audio.getMode === 'function') {
      mode = Audio.getMode();
    } else if (Audio && typeof Audio.isMuted === 'function' && Audio.isMuted()) {
      mode = 'muted';
    }
    const isMuted = mode === 'muted';
    const isSoft = mode === 'soft';
    const iconKey = isMuted ? 'muted' : (isSoft ? 'soft' : 'loud');
    dom.btnAudio.innerHTML = AUDIO_ICONS[iconKey];
    dom.btnAudio.classList.toggle('is-muted', isMuted);
    dom.btnAudio.classList.toggle('is-soft', isSoft);
    dom.btnAudio.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    let label;
    if (isMuted) {
      label = '효과음: 음소거 (클릭: 100% · M: 복원)';
    } else if (isSoft) {
      label = '효과음: 50% (클릭: 음소거 · M: 음소거)';
    } else {
      label = '효과음: 100% (클릭: 50% · M: 음소거)';
    }
    dom.btnAudio.title = label;
    dom.btnAudio.setAttribute('aria-label', label);
  }

  /* ------------------------------------------------------------------------
   * 1. HUD & 웨이브 정보 & 보스 예고 & 보스 체력/보호막바 (비파괴 갱신)
   * ------------------------------------------------------------------------ */
  function syncHud(state) {
    const maxTowers = Engine.getMaxTowers(state);
    const waveText = state.endlessMode
      ? state.currentWave + '파 · 무한'
      : state.currentWave + ' / ' + DATA.config.storyWaves;
    const towersText = maxTowers !== null
      ? state.towers.length + ' / ' + maxTowers
      : String(state.towers.length);
    const modalLocked =
      state.phase === 'choice' ||
      state.phase === 'event' ||
      state.phase === 'victory' ||
      state.phase === 'gameover' ||
      state.codexOpen;
    const canTogglePrep = state.currentWave === 0 && state.phase === 'ready' && !state.codexOpen;

    const hudSig = [
      waveText, towersText, state.gold, state.lives, state.kills,
      state.phase, state.paused, state.speedMult, state.codexOpen,
      state.endlessMode, state.difficulty, state.mapId, state.activeCurse || '',
      state.realmLevel, canTogglePrep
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

      // 0파 전용 맵 토글 (1파 시작 후 숨김)
      if (dom.btnMap) {
        const mapDef = DATA.maps[state.mapId] || DATA.maps[DATA.config.defaultMapId];
        dom.btnMap.textContent = '맵: ' + mapDef.shortName;
        dom.btnMap.disabled = !canTogglePrep;
        dom.btnMap.classList.toggle('hidden', state.currentWave > 0);
        dom.btnMap.title = canTogglePrep
          ? '클릭해 전장 맵 전환 (구곡 계곡: 직선·긴 사거리 유리 / 태극 회오리: 중앙 포위 · 적 이속 +7% · 배치 진법 100% 환불)'
          : '맵은 1파 시작 전에만 전환 가능';
      }

      const isHard = state.difficulty === 'hard';
      const preset = Engine.getDifficultyPreset(state.difficulty);
      dom.btnDifficulty.textContent = isHard ? '천겁 (하드)' : '입문';
      dom.btnDifficulty.classList.toggle('is-hard', isHard);
      dom.btnDifficulty.disabled = !canTogglePrep;
      dom.btnDifficulty.title = canTogglePrep
        ? '클릭해 입문/천겁 난이도 전환 (' + preset.desc + ')'
        : '재시작 후 변경 가능 (' + preset.label + ': ' + preset.desc + ')';

      // 천겁 재앙 배지 (1파 이후에도 상단 요약 유지)
      if (dom.curseBadge) {
        const curse = isHard && state.activeCurse ? DATA.tribulationCurses[state.activeCurse] : null;
        if (curse) {
          dom.curseBadge.classList.remove('hidden');
          dom.curseBadge.textContent = curse.tag;
          dom.curseBadge.title = curse.name + ': ' + curse.desc;
        } else {
          dom.curseBadge.classList.add('hidden');
          dom.curseBadge.textContent = '';
          dom.curseBadge.title = '';
        }
      }

      const nextWaveNum = state.currentWave + 1;
      dom.btnWave.textContent = state.phase === 'wave'
        ? state.currentWave + '파 진행 중'
        : nextWaveNum + '파 시작';
      dom.btnWave.disabled = state.phase !== 'ready' || state.codexOpen;

      dom.btnSpeed.textContent = state.speedMult + 'x';
      dom.btnSpeed.setAttribute('aria-pressed', state.speedMult > 1 ? 'true' : 'false');
      dom.btnSpeed.disabled = modalLocked;

      dom.btnPause.textContent = state.paused ? '재개' : '일시정지';
      dom.btnPause.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
      dom.btnPause.disabled = state.phase !== 'wave' || state.codexOpen;

      dom.btnCodex.disabled =
        state.phase === 'choice' ||
        state.phase === 'event' ||
        state.phase === 'victory' ||
        state.phase === 'gameover';
    }

    dom.toastMsg.textContent = state.toastMessage || '';
  }

  function syncWaveBanner(state) {
    const targetWaveNum = state.phase === 'wave' ? state.currentWave : state.currentWave + 1;
    const waveDef = state.phase === 'wave' && state.activeWaveDef
      ? state.activeWaveDef
      : Engine.getWaveDef(targetWaveNum);
    const preview = Engine.getUpcomingBossPreview(state);
    const contractSig = state.nextWaveContract
      ? (state.nextWaveContract.id + ':' + (state.nextWaveContract.rewardGold || 0) + ':' + (state.nextWaveContract.rewardLives || 0))
      : '';
    const waveSig = [
      targetWaveNum, state.phase, state.difficulty, state.mapId, state.activeCurse || '',
      waveDef ? waveDef.title : '',
      preview ? (preview.waveNumber + ':' + preview.affixes.join(',')) : '',
      contractSig
    ].join('|');

    if (waveSig !== cache.waveSig && waveDef) {
      cache.waveSig = waveSig;
      const diffBadge = state.difficulty === 'hard' ? ' [천겁]' : '';
      dom.waveTitle.textContent = waveDef.title + diffBadge;
      dom.waveHint.textContent = waveDef.hint;

      // 인라인 보스 칭호 예고 / 현재 파수 칭호 배지 (.boss-preview-bar)
      if (dom.bossPreviewBar && preview) {
        const affixTags = formatAffixTags(preview.affixes);
        const isCurrentBossWave = state.currentWave === preview.waveNumber;
        const prefix = isCurrentBossWave ? '칭호:' : '예고:';
        dom.bossPreviewBar.textContent = preview.waveNumber + '파 ' + prefix + ' ' + (affixTags ? affixTags + ' ' : '') + preview.bossName;
        dom.bossPreviewBar.title = preview.waveNumber + '파 ' + preview.bossName + ' ' + (isCurrentBossWave ? '보스 칭호' : '칭호 예고') + '\n' + formatAffixTooltip(preview.affixes);
      }

      const chips = [];
      if (state.nextWaveContract) {
        const c = state.nextWaveContract;
        let cDesc;
        if (c.id === 'frenzy_taunt') {
          cDesc = '적 이속 ×1.25 → +' + c.rewardGold + 'g · 무료리롤 ' + c.rewardFreeRerolls;
        } else if (c.id === 'spirit_herb') {
          cDesc = '적 체력 ×1.25 → 생명 +' + (c.rewardLives || 3) + '(최대' + (DATA.config.maxLives || 20) + ') · +' + c.rewardGold + 'g';
        } else {
          cDesc = '적 체력 ×1.20 → +' + c.rewardGold + 'g 반환';
        }
        chips.push(
          '<span class="wave-chip wave-chip--contract">' +
          '<strong>계약 · ' + escapeHtml(c.title) + '</strong>' +
          '<span>' + escapeHtml(cDesc) + '</span>' +
          '</span>'
        );
      }

      for (let i = 0; i < waveDef.groups.length; i++) {
        const g = waveDef.groups[i];
        const tpl = DATA.enemies[g.enemyId];
        const eff = Engine.getEffectiveEnemyStats(g.enemyId, waveDef, state.difficulty, state.activeCurse, state.nextWaveContract, state.mapId);
        if (!tpl || !eff) continue;
        const tags = [];
        if (tpl.instantDefeatOnLeak) tags.push('<span class="gimmick-tag is-fatal">유출 시 즉시패배</span>');
        else if (tpl.isMidBoss) tags.push('<span class="gimmick-tag">보스 -' + tpl.livesCost + '생명</span>');
        if (eff.regenPerSec > 0) {
          tags.push('<span class="gimmick-tag is-regen">재생 ' + eff.regenPerSec + '/s</span>');
        }
        if (eff.slowResist > 0) {
          tags.push('<span class="gimmick-tag">둔화저항 ' + Math.round(eff.slowResist * 100) + '%</span>');
        }
        chips.push(
          '<span class="wave-chip">' +
          '<strong>' + escapeHtml(tpl.name) + '×' + g.count + '</strong>' +
          '<span>HP ' + formatNum(eff.maxHp) + '</span>' +
          (eff.armor > 0 ? '<span>방 ' + eff.armor + '</span>' : '') +
          '<span>속 ' + eff.speed + '</span>' +
          tags.join('') +
          '</span>'
        );
      }
      dom.waveChips.innerHTML = chips.join('');
    }

    // 최종보스 / 중보스 강조 체력바 + 칭호 + 보호막 (비파괴 라이브 패치)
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

    // P2-6: 보스 생존 중 #boss-preview-bar 라이브 숨김 (하단 #boss-bar와 중복 제거)
    if (dom.bossPreviewBar) {
      dom.bossPreviewBar.classList.toggle('hidden', Boolean(activeBoss));
    }

    if (!activeBoss) {
      dom.bossBar.classList.add('hidden');
    } else {
      const isFatal = Boolean(activeBoss.instantDefeatOnLeak || activeBoss.isFinalBoss);
      dom.bossBar.classList.remove('hidden');
      dom.bossBar.classList.toggle('is-midboss', !isFatal);
      dom.bossBarBadge.textContent = isFatal
        ? '최종보스 · 유출 시 즉시 패배'
        : '보스 출현 · 유출 시 -' + activeBoss.livesCost + ' 생명';
      const affixPrefix = formatAffixTags(activeBoss.affixes);
      dom.bossBarName.textContent = affixPrefix ? (affixPrefix + ' ' + activeBoss.name) : activeBoss.name;
      dom.bossBarName.title = formatAffixTooltip(activeBoss.affixes);

      const clampedHp = Math.max(0, Math.ceil(activeBoss.hp));
      const pct = Math.max(0, Math.min(100, (activeBoss.hp / activeBoss.maxHp) * 100));
      const shieldVal = Math.max(0, Math.ceil(activeBoss.shield || 0));
      dom.bossBarHp.textContent = shieldVal > 0
        ? formatNum(clampedHp) + ' / ' + formatNum(activeBoss.maxHp) + ' (+방벽 ' + formatNum(shieldVal) + ')'
        : formatNum(clampedHp) + ' / ' + formatNum(activeBoss.maxHp);
      dom.bossHpFill.style.width = pct.toFixed(1) + '%';
      if (dom.bossShieldFill) {
        const shieldPct = shieldVal > 0 ? Math.min(100, (activeBoss.shield / activeBoss.maxHp) * 100) : 0;
        dom.bossShieldFill.style.width = shieldPct.toFixed(1) + '%';
      }
    }
  }

  /* ------------------------------------------------------------------------
   * 2. 전장 전역 시너지 바 (상점 선택 시 프리뷰 + 경지/파수 툴팁 실시간 동기화)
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

    const sig = [
      effWave,
      state.realmLevel,
      state.globalMods.synergyProcDamagePct || 0,
      JSON.stringify(curSyn.counts),
      curSyn.harmonyCount,
      previewTowerId || ''
    ].join('|');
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
      const targetStr = isHarmony ? '5' : (curVal >= 4 ? '6' : (curVal >= 2 ? '4' : '2'));
      const tierCls = curTier === 6
        ? 'is-tier-6'
        : (curTier === 5 ? 'is-tier-5' : (curTier === 4 ? 'is-tier-4' : (curTier === 2 ? 'is-tier-2' : '')));
      const prevCls = tierUp ? 'is-preview-up' : (countUp ? 'is-preview-count' : '');

      const tooltip = formatSynergyTooltip(key, effWave, state);
      const countDisplay = nextVal > curVal ? (curVal + '→' + nextVal + '/' + targetStr) : (curVal + '/' + targetStr);
      const badgeText = tierUp
        ? (nextTier === 6 ? '6극의 예정!' : nextTier + ' 활성 예정!')
        : (curTier > 0 ? (isHarmony ? '발동' : (curTier === 6 ? '6극의' : curTier + '단계')) : '');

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
   * 3. 4칸 진법 상점 · 경지 돌파 버튼 · 유물/비급 스트립 (비파괴 갱신)
   * ------------------------------------------------------------------------ */
  function syncShop(state) {
    const phaseGroup = (state.phase === 'ready' || state.phase === 'wave') && !state.codexOpen ? 'play' : 'locked';
    const slots = state.shop.slots;
    const shopSig = slots.map(function (s) {
      return s.towerId + ':' + s.cost + ':' + (s.sold ? 1 : 0) + ':' + (s.locked ? 1 : 0) + ':' + (s.discounted ? 1 : 0);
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
        if (slot.discounted) card.classList.add('is-discounted');
        if (state.selectedShopSlot === i) card.classList.add('is-selected');

        const primaryEl = def.primaryElement || (def.elements && def.elements[0]);
        const orderedEls = def.elements.slice().sort(function (a, b) {
          if (a === primaryEl) return -1;
          if (b === primaryEl) return 1;
          return 0;
        });
        const elChips = orderedEls.map(function (el) {
          const b = DATA.towers[el];
          const isPrimary = el === primaryEl;
          return isPrimary
            ? '<span class="el-chip is-primary" style="color:' + b.color + '" title="주속성 영맥 공명: ' + b.shortName + '(' + b.hanja + ')">주·' + b.hanja + '</span>'
            : '<span class="el-chip" style="color:' + b.color + '">' + b.shortName + '</span>';
        }).join('');

        const tierBadge = slot.discounted
          ? '<span class="shop-tier-badge">특가 -15%</span>'
          : (def.tier === 2 ? '<span class="shop-tier-badge">영웅 T2</span>' : '');

        card.innerHTML =
          '<div class="shop-card-top">' +
            '<span class="shop-hotkey">' + (i + 1) + '</span>' +
            tierBadge +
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

    // [경지 돌파 (.realm-btn)] 갱신 (canBreakthroughRealm / getMaxTowers / getMaxMythics 단일 원천)
    if (dom.btnRealm) {
      const realm = Engine.getCurrentRealm(state);
      const nextRealm = Engine.getNextRealmInfo(state);
      const check = Engine.canBreakthroughRealm(state);
      const nextCost = check.cost;
      const maxTowers = Engine.getMaxTowers(state);
      const maxMythics = Engine.getMaxMythics(state);
      const mythicsOwned = Engine.countMythicsOnBoard(state);
      const affordable = check.allowed && phaseGroup === 'play';
      const realmSig = [
        realm.level, nextCost, state.towers.length, maxTowers,
        mythicsOwned, maxMythics, check.allowed ? 1 : 0, check.locked ? 1 : 0,
        state.endlessUnlocked ? 1 : 0, phaseGroup, state.difficulty, state.activeCurse || ''
      ].join('|');

      if (realmSig !== cache.realmSig) {
        cache.realmSig = realmSig;
        const mainText = check.locked
          ? (realm.name + ' Lv.' + realm.level + ' (15파 후 대승 해금)')
          : (realm.name + ' Lv.' + realm.level + ' → ' + nextRealm.name + ' (' + nextCost + 'g) [L]');
        dom.btnRealm.innerHTML =
          '<span class="realm-btn-main">' + escapeHtml(mainText) + '</span>' +
          '<span class="realm-btn-meta">배치 ' + state.towers.length + '/' + maxTowers + ' · 신화 ' + mythicsOwned + '/' + maxMythics + '</span>';
        dom.btnRealm.classList.toggle('is-affordable', affordable);
        dom.btnRealm.classList.toggle('is-locked', Boolean(check.locked));
        dom.btnRealm.disabled = !check.allowed;
        dom.btnRealm.title = check.locked
          ? (
              '현재 경지: ' + realm.name + ' (Lv.' + realm.level + ') — ' + realm.desc + '\n' +
              '🔒 ' + check.reason
            )
          : (
              '현재 경지: ' + realm.name + ' (Lv.' + realm.level + ') — ' + realm.desc + '\n' +
              '다음 경지: ' + nextRealm.name + ' (Lv.' + nextRealm.level + ', ' + nextCost + 'g) — ' + nextRealm.desc + '\n' +
              '단축키 L로 즉시 돌파'
            );
      }
    }

    const freeRerolls = state.shop.freeRerolls || 0;
    const rerollCost = Engine.getShopRerollCost(state);
    const allLocked = Engine.areAllShopSlotsLocked(state);
    const tier2Pct = Math.round(Engine.getShopTier2Chance(state) * 100);
    dom.shopTierHint.textContent = tier2Pct > 0
      ? '1~4 배치 · R 리롤 · L 경지 · V 이전 · C 조합표 · T2 ' + tier2Pct + '%'
      : '1~4 배치 · R 리롤 · L 경지 · V 이전 · C 조합표 · 축기 T2';
    if (allLocked) {
      dom.btnShopReroll.textContent = '전부 잠금됨';
    } else if (freeRerolls > 0) {
      dom.btnShopReroll.textContent = '무료 리롤 (' + freeRerolls + ')';
    } else {
      dom.btnShopReroll.textContent = '상점 리롤 (' + rerollCost + ')';
    }
    dom.btnShopReroll.disabled = phaseGroup !== 'play' || allLocked || (freeRerolls <= 0 && state.gold < rerollCost);

    const relicSig = state.relicIds.join(',') + '|' + (state.eventRelicIds || []).join(',');
    if (relicSig !== cache.relicSig) {
      cache.relicSig = relicSig;
      const totalRelics = state.relicIds.length + (state.eventRelicIds ? state.eventRelicIds.length : 0);
      if (totalRelics === 0) {
        dom.relicStrip.classList.add('hidden');
        dom.relicStrip.innerHTML = '';
      } else {
        dom.relicStrip.classList.remove('hidden');
        const normalHtml = state.relicIds.map(function (rid) {
          const r = DATA.relics.find(function (x) { return x.id === rid; });
          if (!r) return '';
          return '<span class="relic-pill" title="' + escapeHtml(r.desc) + '">✦ ' + escapeHtml(r.title) + '</span>';
        });
        const eventHtml = (state.eventRelicIds || []).map(function (eid) {
          const ev = DATA.unexpectedEvents.find(function (x) { return x.id === eid; });
          if (!ev) return '';
          return '<span class="relic-pill is-cursed" title="' + escapeHtml(ev.relicDesc || ev.riskDesc) + '">❖ ' + escapeHtml(ev.relicTitle || ev.title) + '</span>';
        });
        dom.relicStrip.innerHTML = normalHtml.concat(eventHtml).join('');
      }
    }
  }

  /* ------------------------------------------------------------------------
   * 4. 선택 진법 인스펙터 (data-locked="1" 이중 가드 + 영맥/오라 상태 + 3조건 신화 융합)
   * ------------------------------------------------------------------------ */
  function syncInspector(state) {
    const phaseGroup = (state.phase === 'ready' || state.phase === 'wave') && !state.codexOpen ? 'play' : 'locked';
    const selectedTower = state.selectedTowerId ? Engine.getTowerById(state, state.selectedTowerId) : null;
    const selectedSlot = state.selectedShopSlot !== null ? state.shop.slots[state.selectedShopSlot] : null;

    const maxMythicsCur = Engine.getMaxMythics(state);
    const maxTowersCur = Engine.getMaxTowers(state);
    let structSig = 'empty:' + phaseGroup + ':' + state.realmLevel + ':' + state.difficulty + ':' + maxMythicsCur + ':' + maxTowersCur + ':' + (state.endlessUnlocked ? 1 : 0);
    let fusionOpts = [];

    if (selectedTower) {
      fusionOpts = Engine.getFusionOptions(state, selectedTower.id);
      const ownedMythics = state.towers
        .filter(function (t) { return DATA.towers[t.typeId] && DATA.towers[t.typeId].tier === 3; })
        .map(function (t) { return t.typeId; })
        .sort()
        .join(',');
      const matSig = fusionOpts.map(function (o) {
        return o.targetId + ':' + (o.ingredientTower ? o.ingredientTower.id : 'none') + ':' + (o.locked ? ('L:' + o.lockReason) : 'U') + ':' + (o.breaksResonance ? 'R1' : 'R0');
      }).join(',');
      const veinBonus = Engine.getTowerVeinBonus(selectedTower, state);
      const veinSig = veinBonus ? (veinBonus.element + ':' + (veinBonus.resonant ? 1 : 0)) : 'none';
      const refineInfo = Engine.getMythicRefineInfo ? Engine.getMythicRefineInfo(state, selectedTower) : null;
      const refineSig = refineInfo
        ? ((refineInfo.unlocked ? 1 : 0) + ':' + refineInfo.level + ':' + (refineInfo.maxed ? 1 : 0) + ':' + (refineInfo.ingredient ? refineInfo.ingredient.id : 'none'))
        : 'none';
      structSig = [
        'tower', selectedTower.id, selectedTower.typeId,
        selectedTower.awakeningId || 'none',
        selectedTower.refineLevel || 0,
        state.realmLevel, state.difficulty, maxMythicsCur, maxTowersCur,
        state.endlessUnlocked ? 1 : 0,
        veinSig, refineSig,
        selectedTower.debuffedByAura ? 'A1' : 'A0',
        ownedMythics, matSig, phaseGroup
      ].join(':');
    } else if (selectedSlot && !selectedSlot.sold) {
      structSig = 'shop:' + selectedSlot.slotIndex + ':' + selectedSlot.towerId + ':' + selectedSlot.cost + ':' + phaseGroup;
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
            '<span>• 외곽 <strong>오행 영맥(金木水火土)</strong>에 <strong>주속성</strong>이 일치하는 진법을 배치하면 공명이 발동합니다.</span>' +
            '<span>• 준비 단계에서 <strong>[이전(V)]</strong>으로 진법 자리를 옮길 수 있으며(웨이브당 무료 1회), 신화는 <strong>2택1 각성(120g)</strong>이 가능합니다.</span>' +
            '<span>• <strong>[경지 돌파(L)]</strong>로 배치(' + maxTowersCur + '기)·신화(' + maxMythicsCur + '기)를 확장하고 <strong>6단계 극의</strong>를 노려보세요.</span>' +
          '</div>';
      }
    }

    if (selectedTower) {
      updateTowerInspectorLive(state, selectedTower, phaseGroup);
    }
  }

  function renderShopPreviewInspectorDOM(state, slot) {
    const def = DATA.towers[slot.towerId];
    const pDef = getPrimaryElementDef(def);
    const previewRange = Math.max(DATA.config.minRange || 90, Math.min(DATA.config.maxRange, def.range + (state.globalMods.rangeFlat || 0)));
    const tierLabel = def.tier === 2 ? '영웅 T2' : '기본 T1';
    const primaryLabel = pDef ? (' · 주속성 ' + pDef.shortName + '(' + pDef.hanja + ')') : '';
    dom.inspectorContent.innerHTML =
      '<div class="insp-head">' +
        '<span class="insp-title" style="color:' + def.color + '">' + escapeHtml(def.symbol + ' ' + def.name) + '</span>' +
        '<span class="tier-tag tier-' + def.tier + '">' + escapeHtml(tierLabel + primaryLabel + ' · ' + slot.cost + 'g') + '</span>' +
      '</div>' +
      '<p class="insp-desc" title="' + escapeHtml(def.desc) + '">' + escapeHtml(def.desc) + '</p>' +
      '<div class="insp-stats">' +
        '<div class="insp-stat-box"><span>기본 공격력</span><strong>' + def.damage + '</strong></div>' +
        '<div class="insp-stat-box"><span>공격속도</span><strong>' + def.attackSpeed.toFixed(2) + '/s</strong></div>' +
        '<div class="insp-stat-box"><span>사거리</span><strong>' + previewRange + '</strong></div>' +
      '</div>' +
      '<p class="insp-desc">빈 칸을 클릭해 배치하세요. (주속성 ' + escapeHtml(pDef ? pDef.hanja : '') + ' 영맥 위 배치 시 공명 발동 · 우클릭/ESC 취소)</p>';
  }

  function renderTowerInspectorDOM(state, tower, fusionOpts) {
    const def = DATA.towers[tower.typeId];
    const pDef = getPrimaryElementDef(def);
    const refineStars = (tower.refineLevel || 0) > 0 ? (' ★' + tower.refineLevel) : '';
    const tierLabel = def.tier === 3 ? ('★ 신화 T3' + refineStars) : (def.tier === 2 ? '영웅 T2' : '기본 T1');
    const primaryLabel = pDef ? (' · 주속성 ' + pDef.hanja) : '';
    const veinBonus = Engine.getTowerVeinBonus(tower, state);
    const maxMythics = Engine.getMaxMythics(state);
    const mythicsOwned = Engine.countMythicsOnBoard(state);

    let statusBadgesHtml = '';
    if (veinBonus) {
      if (veinBonus.resonant) {
        statusBadgesHtml +=
          '<span class="insp-vein-tag is-resonant" style="color:' + veinBonus.veinDef.color + '">' +
          '✦ ' + escapeHtml(veinBonus.veinDef.name) + ' 공명 · ' + escapeHtml(veinBonus.veinDef.shortDesc || veinBonus.veinDef.desc) +
          '</span>';
      } else {
        statusBadgesHtml +=
          '<span class="insp-vein-tag is-inactive">' +
          escapeHtml(veinBonus.veinDef.name + ' 미공명 (주속성 ' + veinBonus.veinDef.hanja + ' 필요)') +
          '</span>';
      }
    }
    if (tower.debuffedByAura) {
      statusBadgesHtml += '<span class="insp-aura-tag">⚠ [위압] 공속 ×0.7</span>';
    }

    // P1-1: 신화 2택1 분기 각성 (컴팩트 2열 .awaken-grid / 각성 후 1줄 .awaken-badge 대체)
    let awakenHtml = '';
    if (def.tier === 3 && Engine.getMythicAwakeningOptions) {
      const awInfo = Engine.getMythicAwakeningOptions(state, tower);
      if (awInfo) {
        if (awInfo.awakened && awInfo.current) {
          const cur = awInfo.current;
          awakenHtml =
            '<div class="awaken-badge" style="border-color:' + cur.color + '" title="' + escapeHtml(cur.name + ': ' + cur.desc) + '">' +
              '<span class="awaken-badge-name" style="color:' + cur.color + '">✦ 각성 · ' + escapeHtml(cur.name) + '</span>' +
              '<span class="awaken-badge-sub">' + escapeHtml(cur.summary) + '</span>' +
            '</div>';
        } else if (awInfo.options && awInfo.options.length > 0) {
          const awBtns = awInfo.options.map(function (opt) {
            const routeCls = opt.route === 'B' ? 'is-route-b' : 'is-route-a';
            return (
              '<button type="button" class="awaken-btn ' + routeCls + '" ' +
                'data-awaken-id="' + escapeHtml(opt.id) + '" ' +
                'data-cost="' + awInfo.cost + '" ' +
                'title="' + escapeHtml(opt.name + ' (' + awInfo.cost + 'g): ' + opt.desc) + '">' +
                '<span class="awaken-btn-name" style="color:' + opt.color + '">' + escapeHtml(opt.route + ' · ' + opt.name) + '</span>' +
                '<span class="awaken-btn-sub">' + escapeHtml(opt.summary) + '</span>' +
              '</button>'
            );
          }).join('');
          awakenHtml =
            '<div class="awaken-panel">' +
              '<span class="fusion-label">★ 신화 분기 각성 (택1 · ' + awInfo.cost + 'g · 영구)</span>' +
              '<div class="awaken-grid">' + awBtns + '</div>' +
            '</div>';
        }
      }
    }

    // P1-1 & P2-1: 무한모드 신화 제련 (1줄 .refine-btn + 호버 시 재료 타워 하이라이트)
    let refineHtml = '';
    if (def.tier === 3 && state.endlessUnlocked && Engine.getMythicRefineInfo) {
      const rInfo = Engine.getMythicRefineInfo(state, tower);
      if (rInfo) {
        let rLabel;
        let rTitle;
        if (rInfo.maxed) {
          rLabel = '★' + rInfo.level + ' 신화 제련 최대 달성';
          rTitle = '신화 제련 최대 단계(★' + rInfo.maxLevel + ')입니다.';
        } else if (rInfo.ingredient) {
          const ingDef = DATA.towers[rInfo.ingredient.typeId];
          rLabel = '★' + rInfo.level + '→★' + (rInfo.level + 1) + ' 제련 (' + (ingDef ? ingDef.shortName : '2성') + ' 흡수 · ' + rInfo.cost + 'g)';
          rTitle = '소속 2성 ' + (ingDef ? ingDef.name : '') + '(' + rInfo.ingredient.col + ',' + rInfo.ingredient.row + ') 흡수 · 최종딜 ×1.16 · 공속 +5%';
        } else {
          rLabel = '★' + rInfo.level + '→★' + (rInfo.level + 1) + ' 제련 · 소속 2성 1기 필요 (' + rInfo.cost + 'g)';
          rTitle = '해당 신화의 3속성 중 2속성으로 이루어진 Tier 2 타워 1기를 전장에 배치하세요. (영맥 밖 우선 흡수)';
        }
        refineHtml =
          '<div class="refine-section">' +
            '<button type="button" id="btn-tower-refine" class="refine-btn ' + (rInfo.maxed ? 'is-maxed' : '') + '" ' +
              'data-consume-id="' + (!rInfo.maxed && rInfo.ingredient ? rInfo.ingredient.id : '') + '" ' +
              'data-cost="' + rInfo.cost + '" ' +
              'data-maxed="' + (rInfo.maxed ? '1' : '') + '" ' +
              'title="' + escapeHtml(rTitle) + '">' +
              escapeHtml(rLabel) +
            '</button>' +
          '</div>';
      }
    }

    let fusionHtml = '';
    if (def.tier < 3 && fusionOpts.length > 0) {
      const unlockRealm = DATA.config.mythicUnlockRealm || 3;
      const sectionLabel = def.tier === 2
        ? (state.realmLevel >= unlockRealm
          ? '★ Tier 3 신화 융합 (보유 ' + mythicsOwned + '/' + maxMythics + '기 · 고유 1기)'
          : '🔒 Tier 3 신화 융합 (금단 Lv.' + unlockRealm + ' 경지 돌파 후 해금)')
        : 'Tier 2 융합 (재료 흡수 · 영맥 밖 우선)';
      const btns = fusionOpts.map(function (o) {
        const needDef = DATA.towers[o.needElement];
        const tierCls = o.locked
          ? 'is-locked'
          : (o.targetDef.tier === 3 ? 'is-mythic' : (o.targetDef.isSignature ? 'is-signature' : ''));
        const breakCls = (!o.locked && o.breaksResonance) ? ' is-vein-break' : '';
        const matText = o.locked
          ? '🔒 ' + o.lockReason
          : (o.ingredientTower
            ? needDef.shortName + '(' + o.ingredientTower.col + ',' + o.ingredientTower.row + ') 흡수 준비'
            : '재료 ' + needDef.shortName + ' 1기 필요');
        const warnHtml = (!o.locked && o.breaksResonance)
          ? '<span class="fusion-btn-warn">▲ ' + escapeHtml(o.brokenVeinName || '영맥') + ' 공명 해제</span>'
          : '';
        const warnTitle = (!o.locked && o.breaksResonance)
          ? ('융합 시 주속성이 변경되어 현재 ' + (o.brokenVeinName || '영맥') + ' 공명이 해제됩니다. 준비 단계 [이전(V)]으로 재배치할 수 있습니다.')
          : '';
        return (
          '<button type="button" class="fusion-btn ' + tierCls + breakCls + '" ' +
            'data-fusion-target="' + escapeHtml(o.targetId) + '" ' +
            'data-consume-id="' + (!o.locked && o.ingredientTower ? o.ingredientTower.id : '') + '" ' +
            'data-locked="' + (o.locked ? '1' : '') + '" ' +
            'data-fee="' + o.fee + '"' +
            (warnTitle ? ' title="' + escapeHtml(warnTitle) + '"' : '') + '>' +
            '<span class="fusion-btn-left">' +
              '<span class="fusion-btn-name" style="color:' + o.targetDef.color + '">' +
                escapeHtml(o.targetDef.symbol + ' ' + o.targetDef.name) +
              '</span>' +
              '<span class="fusion-btn-mat ' + (!o.locked && o.ingredientTower ? 'is-ready' : '') + '">' + escapeHtml(matText) + '</span>' +
              warnHtml +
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
        '<span class="tier-tag tier-' + def.tier + '">' + escapeHtml(tierLabel + primaryLabel) + '</span>' +
      '</div>' +
      (statusBadgesHtml ? '<div class="insp-status-row">' + statusBadgesHtml + '</div>' : '') +
      '<p class="insp-desc" title="' + escapeHtml(def.desc) + '">' + escapeHtml(def.desc) + '</p>' +
      '<div class="insp-stats">' +
        '<div class="insp-stat-box"><span>공격력</span><strong id="insp-dmg">-</strong></div>' +
        '<div class="insp-stat-box"><span>공속 / 사거리</span><strong id="insp-spd-rng">-</strong></div>' +
        '<div class="insp-stat-box"><span>누적피해 / 처치</span><strong id="insp-perf">-</strong></div>' +
      '</div>' +
      awakenHtml +
      refineHtml +
      fusionHtml +
      '<div class="insp-actions">' +
        '<button type="button" id="btn-tower-targeting" class="btn btn-target">타게팅: 선두</button>' +
        '<button type="button" id="btn-tower-move" class="btn move-btn" title="준비 단계에서 진법 위치 이전 (단축키 V)">이전(무료)[V]</button>' +
        '<button type="button" id="btn-tower-sell" class="btn btn-danger">판매(+0)</button>' +
      '</div>';

    const targetBtn = document.getElementById('btn-tower-targeting');
    if (targetBtn) {
      targetBtn.addEventListener('click', function () {
        if (actions.cycleTargeting) actions.cycleTargeting(tower.id);
      });
    }

    const moveBtn = document.getElementById('btn-tower-move');
    if (moveBtn) {
      moveBtn.addEventListener('click', function () {
        if (actions.toggleMoveTower) actions.toggleMoveTower(tower.id);
      });
    }

    const sellBtn = document.getElementById('btn-tower-sell');
    if (sellBtn) {
      sellBtn.addEventListener('click', function () {
        if (actions.sellTower) actions.sellTower(tower.id);
      });
    }

    const awBtns = dom.inspectorContent.querySelectorAll('.awaken-btn');
    for (let i = 0; i < awBtns.length; i++) {
      (function (btn) {
        const awId = btn.dataset.awakenId;
        btn.addEventListener('click', function () {
          if (actions.awakenTower) actions.awakenTower(tower.id, awId);
        });
      })(awBtns[i]);
    }

    const refineBtn = document.getElementById('btn-tower-refine');
    if (refineBtn) {
      const consumeId = refineBtn.dataset.consumeId ? Number(refineBtn.dataset.consumeId) : null;
      refineBtn.addEventListener('click', function () {
        if (actions.refineMythicTower) actions.refineMythicTower(tower.id);
      });
      refineBtn.addEventListener('mouseenter', function () {
        if (uiRef && consumeId && !refineBtn.dataset.maxed) {
          uiRef.hoveredConsumeTowerId = consumeId;
        }
      });
      refineBtn.addEventListener('mouseleave', function () {
        if (uiRef) uiRef.hoveredConsumeTowerId = null;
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
    const moveBtn = document.getElementById('btn-tower-move');
    const sellBtn = document.getElementById('btn-tower-sell');

    if (dmgEl) dmgEl.textContent = String(stats.damage);
    if (spdRngEl) spdRngEl.textContent = stats.attackSpeed.toFixed(2) + ' / ' + stats.range;
    if (perfEl) perfEl.textContent = formatNum(tower.totalDamage) + ' / ' + tower.kills;
    if (targetBtn) {
      targetBtn.textContent = '타게팅: ' + getTargetingLabel(tower.targeting);
      targetBtn.disabled = phaseGroup !== 'play';
    }
    if (moveBtn) {
      const isMovingThis = Boolean(uiRef && uiRef.movingTowerId === tower.id);
      const moveCost = Engine.getMoveTowerCost ? Engine.getMoveTowerCost(state) : 25;
      moveBtn.classList.toggle('is-moving', isMovingThis);
      if (isMovingThis) {
        moveBtn.textContent = '이전 취소[V]';
        moveBtn.disabled = false;
        moveBtn.title = '클릭하거나 우클릭/ESC로 진법 이전을 취소합니다.';
      } else {
        moveBtn.textContent = moveCost === 0 ? '이전(무료)[V]' : '이전(' + moveCost + 'g)[V]';
        moveBtn.disabled = state.phase !== 'ready' || state.codexOpen || state.gold < moveCost;
        moveBtn.title = state.phase !== 'ready'
          ? '진법 이전은 준비 단계(웨이브 시작 전)에서만 가능합니다.'
          : (moveCost === 0
            ? '이번 웨이브 무료 이전 잔여 ' + (state.freeMovesRemaining || 0) + '회 (단축키 V)'
            : '영석 ' + moveCost + 'g으로 진법 위치 이전 (단축키 V · 판매 환급 미포함)');
      }
    }
    if (sellBtn) {
      const refund = Math.floor(tower.investedGold * state.globalMods.sellRefundRatio);
      sellBtn.textContent = '판매(+' + refund + ')';
      sellBtn.disabled = phaseGroup !== 'play';
    }

    const awBtns = dom.inspectorContent.querySelectorAll('.awaken-btn');
    for (let i = 0; i < awBtns.length; i++) {
      const btn = awBtns[i];
      const cost = Number(btn.dataset.cost || '120');
      btn.disabled = phaseGroup !== 'play' || state.gold < cost;
    }

    const refineBtn = document.getElementById('btn-tower-refine');
    if (refineBtn && Engine.getMythicRefineInfo) {
      const rInfo = Engine.getMythicRefineInfo(state, tower);
      refineBtn.disabled = !rInfo || !rInfo.canRefine;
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
   * 5. 기연 유물 모달 · 돌발 기연/심마 모달 · 조합표 모달 · 결과 모달
   * ------------------------------------------------------------------------ */
  function syncModals(state) {
    // (a) 기연 유물 3지선다 모달 (P1-5: 판당 무료 1회 + 40g 유료 리롤)
    const choiceVisible = state.phase === 'choice';
    const paidCost = DATA.config.relicPaidRerollCost || 40;
    const freeRem = state.relicFreeRerollsRemaining || 0;
    const choiceSig = choiceVisible
      ? [
          state.currentWave,
          freeRem,
          state.gold >= paidCost ? 1 : 0,
          state.pendingUnlockBanner || '',
          state.pendingChoices.map(function (c) { return c.id; }).join(',')
        ].join('|')
      : 'hidden';

    if (choiceSig !== cache.choiceSig) {
      cache.choiceSig = choiceSig;
      dom.choiceOverlay.classList.toggle('hidden', !choiceVisible);
      if (choiceVisible) {
        dom.choiceBadge.textContent = state.currentWave + '파 돌파 기연';
        if (dom.choiceUnlockBanner) {
          if (state.pendingUnlockBanner) {
            dom.choiceUnlockBanner.textContent = state.pendingUnlockBanner;
            dom.choiceUnlockBanner.classList.remove('hidden');
          } else {
            dom.choiceUnlockBanner.textContent = '';
            dom.choiceUnlockBanner.classList.add('hidden');
          }
        }
        dom.choiceTitle.textContent = '기연 유물을 선택하세요';
        dom.choiceDesc.textContent = '빌드 전체를 강화하는 기연 유물 1종을 고르세요. (판당 무료 리롤 1회 · 이후 ' + paidCost + 'g)';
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

        if (freeRem > 0) {
          dom.btnRelicReroll.textContent = '무료 리롤 (' + freeRem + '/1)';
          dom.btnRelicReroll.disabled = false;
        } else {
          dom.btnRelicReroll.textContent = '유료 리롤 (' + paidCost + 'g)';
          dom.btnRelicReroll.disabled = state.gold < paidCost;
        }
      }
    }
    if (choiceVisible) {
      dom.choiceGold.textContent = String(state.gold);
    }

    // (b) 돌발 기연 & 심마 이벤트 모달 (phase: 'event')
    const eventVisible = state.phase === 'event' && Boolean(state.pendingEvent);
    const ev = state.pendingEvent;
    const eventSig = eventVisible
      ? [ev.id, ev.riskDisabled ? 1 : 0, ev.riskDisabledReason || '', ev.deposit || 0, state.gold, state.lives].join('|')
      : 'hidden';

    if (dom.eventOverlay && eventSig !== cache.eventSig) {
      cache.eventSig = eventSig;
      dom.eventOverlay.classList.toggle('hidden', !eventVisible);
      if (eventVisible) {
        dom.eventBadge.textContent = '돌발 이벤트 · ' + ev.category;
        dom.eventTitle.textContent = ev.title;
        dom.eventDesc.textContent = ev.flavor;

        dom.btnEventRisk.disabled = Boolean(ev.riskDisabled);
        dom.btnEventRisk.classList.toggle('is-disabled', Boolean(ev.riskDisabled));
        dom.btnEventRisk.innerHTML =
          '<span class="choice-card-tag event-tag--risk">' + escapeHtml(ev.riskTag || '위험 선택') + '</span>' +
          '<span class="choice-card-title">' + escapeHtml(ev.riskTitle) + '</span>' +
          '<span class="choice-card-desc">' + escapeHtml(ev.riskDesc) + '</span>' +
          (ev.riskDisabled ? '<span class="event-disabled-reason">🔒 ' + escapeHtml(ev.riskDisabledReason) + '</span>' : '');

        dom.btnEventSafe.disabled = false;
        dom.btnEventSafe.innerHTML =
          '<span class="choice-card-tag event-tag--safe">' + escapeHtml(ev.safeTag || '안전 선택') + '</span>' +
          '<span class="choice-card-title">' + escapeHtml(ev.safeTitle) + '</span>' +
          '<span class="choice-card-desc">' + escapeHtml(ev.safeDesc) + '</span>';

        dom.eventGold.textContent = String(state.gold);
        dom.eventLives.textContent = String(state.lives);
      }
    }

    // (c) 조합표(도감) 모달
    const maxMythics = Engine.getMaxMythics(state);
    const mythicsOwned = Engine.countMythicsOnBoard(state);
    const codexSig = state.codexOpen
      ? [
          'open',
          state.realmLevel,
          state.difficulty,
          mythicsOwned + '/' + maxMythics,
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

    // (d) 승리 / 패배 결과 모달 (+ 전투 결산 리포트 #result-report.battle-report)
    const resVisible = state.phase === 'victory' || state.phase === 'gameover';
    const cs = state.combatStats || { totalDamage: 0, byTowerType: {}, bySynergy: {}, lastLeak: null };
    const lastLeakSig = cs.lastLeak
      ? (cs.lastLeak.wave + ':' + cs.lastLeak.enemyId + ':' + cs.lastLeak.livesLost)
      : '';
    const resSig = resVisible
      ? [
          state.phase, state.difficulty, state.mapId, state.realmLevel,
          state.defeatReason, state.currentWave, state.kills, state.endlessMode,
          state.relicIds.length, (state.eventRelicIds || []).length,
          Math.round(cs.totalDamage || 0), lastLeakSig, state.lastUnlockNotice || ''
        ].join('|')
      : 'hidden';
    if (resSig !== cache.resultSig) {
      cache.resultSig = resSig;
      dom.resultOverlay.classList.toggle('hidden', !resVisible);
      if (resVisible) {
        const isVictory = state.phase === 'victory';
        const diffPreset = Engine.getDifficultyPreset(state.difficulty);
        const mapDef = DATA.maps[state.mapId] || DATA.maps[DATA.config.defaultMapId];
        const realm = Engine.getCurrentRealm(state);

        dom.resultBadge.textContent = (isVictory ? DATA.config.storyWaves + '파 방어 성공' : '방어 실패') + ' · ' + diffPreset.label + ' · ' + mapDef.shortName;
        if (isVictory) {
          dom.resultTitle.textContent = state.difficulty === 'hard' ? '천겁 태고 마존 격파!' : '태고 마존 격파!';
          dom.resultDesc.textContent = '15파 최종보스를 완전히 섬멸했습니다! 이 진법 그대로 무한 수련(16파~)과 대승 경지 돌파에 도전해 보세요.';
        } else if (state.defeatReason === 'boss_leaked') {
          dom.resultTitle.textContent = '최종보스 돌파 — 수련처 함락';
          dom.resultDesc.textContent = '보스가 출구까지 돌파하여 남은 생명과 무관하게 방어에 실패했습니다. 경지 돌파와 주속성 영맥 공명, 보스 칭호 대응 진형을 점검하세요!';
        } else {
          dom.resultTitle.textContent = '수련처 방어 실패';
          dom.resultDesc.textContent = state.currentWave + '파에서 생명이 모두 소진되었습니다. 축기·금단 경지 돌파(L)와 주속성 영맥 공명을 활용해 보세요!';
        }

        const totalRelics = state.relicIds.length + (state.eventRelicIds ? state.eventRelicIds.length : 0);
        dom.resultStats.innerHTML =
          '<div><dt>난이도 · 맵 · 도달</dt><dd>' + escapeHtml(diffPreset.label + ' · ' + mapDef.shortName + ' · ' + state.currentWave + '파' + (state.endlessMode ? ' (무한)' : '')) + '</dd></div>' +
          '<div><dt>도달 경지</dt><dd>' + escapeHtml(realm.name + ' (Lv.' + realm.level + ')') + '</dd></div>' +
          '<div><dt>배치 진법 / 신화</dt><dd>' + state.towers.length + '기 / 신화 ' + mythicsOwned + '기</dd></div>' +
          '<div><dt>총 처치 / 유물·비급</dt><dd>' + formatNum(state.kills) + '마리 / ' + totalRelics + '종</dd></div>';

        if (dom.resultReport) {
          dom.resultReport.innerHTML = renderBattleReportHtml(state, isVictory);
        }

        dom.btnOverlayEndless.classList.toggle('hidden', !isVictory);
      }
    }
  }

  function renderBattleReportHtml(state, isVictory) {
    const cs = state.combatStats || { totalDamage: 0, byTowerType: {}, bySynergy: {}, lastLeak: null };
    const totalDmg = Math.max(0, cs.totalDamage || 0);

    const towerEntries = Object.keys(cs.byTowerType || {}).map(function (tid) {
      return { id: tid, dmg: cs.byTowerType[tid] || 0 };
    }).filter(function (item) {
      return item.dmg > 0;
    });
    towerEntries.sort(function (a, b) {
      return b.dmg - a.dmg;
    });
    const top3 = towerEntries.slice(0, 3);

    let rowsHtml = '';
    if (top3.length === 0) {
      rowsHtml = '<div class="report-empty">기록된 진법 피해가 없습니다.</div>';
    } else {
      rowsHtml = top3.map(function (entry, idx) {
        const def = DATA.towers[entry.id];
        const name = def ? def.shortName : entry.id;
        const color = def ? def.color : '#93c5fd';
        const pct = totalDmg > 0 ? Math.min(100, (entry.dmg / totalDmg) * 100) : 0;
        return (
          '<div class="report-row">' +
            '<div class="report-row-head">' +
              '<span class="report-rank">#' + (idx + 1) + '</span>' +
              '<span class="report-name" style="color:' + color + '">' + escapeHtml(name) + '</span>' +
              '<span class="report-val">' + formatNum(entry.dmg) + ' (' + pct.toFixed(1) + '%)</span>' +
            '</div>' +
            '<div class="report-bar-track">' +
              '<div class="report-bar-fill" style="width:' + pct.toFixed(1) + '%;background:' + color + '"></div>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    let synTotal = 0;
    let topSynId = null;
    let topSynDmg = 0;
    const synMap = cs.bySynergy || {};
    const synKeys = Object.keys(synMap);
    for (let i = 0; i < synKeys.length; i++) {
      const k = synKeys[i];
      const v = synMap[k] || 0;
      synTotal += v;
      if (v > topSynDmg) {
        topSynDmg = v;
        topSynId = k;
      }
    }
    const synPct = totalDmg > 0 ? (synTotal / totalDmg) * 100 : 0;
    const topSynDef = topSynId && DATA.globalSynergies[topSynId] ? DATA.globalSynergies[topSynId] : null;
    const synSummary = synTotal > 0
      ? ('전역 시너지 총 기여: ' + formatNum(synTotal) + ' (' + synPct.toFixed(1) + '%)' + (topSynDef ? ' · 최다 ' + topSynDef.shortLabel : ''))
      : '전역 시너지 총 기여: 0 (0.0%)';

    let causeHtml = '';
    if (isVictory) {
      const notice = state.lastUnlockNotice || ('★ 대승(Lv.6+) 경지 해금 · 신화 상한 ' + Engine.getMaxMythics(state) + '기 확장!');
      causeHtml = '<div class="report-cause is-victory">' + escapeHtml(notice) + '</div>';
    } else if (cs.lastLeak) {
      const lk = cs.lastLeak;
      const affixStr = lk.affixes && lk.affixes.length > 0 ? (' ' + formatAffixTags(lk.affixes)) : '';
      const curseDef = lk.curseId && DATA.tribulationCurses[lk.curseId] ? DATA.tribulationCurses[lk.curseId] : null;
      const curseStr = curseDef ? (' · ' + curseDef.name) : '';
      const fatalStr = lk.instantDefeat ? '즉시 패배' : ('-' + lk.livesLost + ' 생명');
      causeHtml =
        '<div class="report-cause is-defeat">' +
          '돌파 원인: ' + escapeHtml(lk.wave + '파' + affixStr + ' ' + lk.enemyName + ' (' + fatalStr + ')' + curseStr) +
        '</div>';
    }

    return (
      '<div class="report-title">전투 결산 MVP · 총 피해 ' + formatNum(totalDmg) + '</div>' +
      '<div class="report-list">' + rowsHtml + '</div>' +
      '<div class="report-synergy-line">' + escapeHtml(synSummary) + '</div>' +
      causeHtml
    );
  }

  function renderCodexBody(state) {
    const tier1Owned = {};
    const onBoardSet = {};
    const fusionByTarget = {};
    const unlockRealm = DATA.config.mythicUnlockRealm || 3;
    const maxMythics = Engine.getMaxMythics(state);
    const mythicsOwned = Engine.countMythicsOnBoard(state);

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
          badgeText = '보유 중(1기)';
          badgeCls = 'is-owned';
        } else if ((state.realmLevel || 1) < unlockRealm) {
          badgeText = '금단 Lv.' + unlockRealm + ' 필요';
          badgeCls = 'is-locked';
        } else if (mythicsOwned >= maxMythics) {
          badgeText = '상한(' + maxMythics + '기) 도달';
          badgeCls = 'is-locked';
        } else if (info && info.ready) {
          badgeText = '융합 가능';
          badgeCls = 'is-ready';
        } else if (info && info.needGold) {
          badgeText = '영석 부족';
          badgeCls = 'is-need-gold';
        }

        const pDef = getPrimaryElementDef(def);
        const primaryNote = pDef ? (' · 영맥 주속성: <strong style="color:' + pDef.color + '">' + escapeHtml(pDef.shortName + '(' + pDef.hanja + ')') + '</strong>') : '';
        const baseRow = info && info.hasBase
          ? '<div class="codex-base-row">기반 2성: <strong>' + escapeHtml(info.baseNames.join(', ')) + '</strong>' + primaryNote + '</div>'
          : '<div class="codex-base-row">기반 2성: 미보유' + primaryNote + '</div>';

        const elPills = def.elements.map(function (el) {
          const b = DATA.towers[el];
          const cnt = tier1Owned[el] || 0;
          const isPrimary = el === def.primaryElement;
          return (
            '<span class="codex-el-pill ' + (cnt > 0 ? 'is-owned' : '') + (isPrimary ? ' is-primary' : '') + '">' +
            escapeHtml((isPrimary ? '주·' : '') + b.shortName + '(' + b.hanja + ') ×' + cnt) +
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
          const isPrimary = el === def.primaryElement;
          return (
            '<span class="codex-el-pill ' + (cnt > 0 ? 'is-owned' : '') + (isPrimary ? ' is-primary' : '') + '">' +
            escapeHtml((isPrimary ? '주·' : '') + b.shortName + '(' + b.hanja + ') ×' + cnt) +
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

    const mythicCapInfo = state.realmLevel >= unlockRealm
      ? ('현재 신화 ' + mythicsOwned + '/' + maxMythics + '기')
      : ('금단 Lv.' + unlockRealm + ' 해금 · 입문 3기 / 천겁 2기 (무한 최대 4기)');

    dom.codexBody.innerHTML =
      '<div>' +
        '<div class="codex-group-title">★ Tier 3 신화 진법 ' + DATA.mythicIds.length + '종 (+160g · 전장 고유 1기 · ' + mythicCapInfo + ')</div>' +
        '<div class="codex-grid">' + renderMythicCards() + '</div>' +
      '</div>' +
      '<div>' +
        '<div class="codex-group-title">◆ Tier 2 전용 영웅 진법 3종 (나머지 7쌍 공용 합진 +20g · 상점가=재료원가 100% 일치)</div>' +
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
    resetCache: resetCache,
    syncAudioButton: syncAudioButton
  };
})();
