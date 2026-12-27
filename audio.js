/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.6.0 — 절차적 동양풍 Web Audio 엔진 (window.GameAudio)
 * --------------------------------------------------------------------------
 * - 외부 오디오 파일 0건 · 로컬 file:// 즉시 실행 보장 (ES Module 미사용)
 * - 오음계(궁상각치우: C-D-E-G-A) 기반 절차적 합성 20종 (v0.5 펀치업 + awaken/refine/move)
 * - 3단 볼륨 모드: loud(0.64) -> soft(0.34) -> muted(0), localStorage(xianxia_td_audio_mode)
 *   + 구버전 xianxia_td_muted === '1' 자동 마이그레이션 · M 음소거 시 직전 비음소거 모드 복원
 * - 전용 LCG 난수기 사용 (전역 난수 호출 0건 · 시뮬레이션 결정성 100% 보존)
 * - DynamicsCompressorNode(threshold -15, ratio 6) -> MasterGain -> destination
 * - MAX_VOICES = 8 (저우선순위 >= 6 선제 드롭, 고중요 효과음 선점 회수), 이중 보이스 회수, 카테고리 쿨다운
 * ========================================================================== */

(function (root) {
  'use strict';

  const STORAGE_MODE_KEY = 'xianxia_td_audio_mode';
  const LEGACY_MUTE_KEY = 'xianxia_td_muted';
  const MODE_GAINS = {
    loud: 0.64,
    soft: 0.34,
    muted: 0
  };
  const MODE_CYCLE = ['loud', 'soft', 'muted'];

  const MAX_VOICES = 8;
  const LOW_PRIORITY_CAP = 6;

  const LOW_PRIORITY = {
    hit: true,
    kill: true,
    uiClick: true
  };

  const HIGH_PRIORITY = {
    bossKill: true,
    bossSpawn: true,
    awaken: true,
    mythicFuse: true,
    victory: true,
    defeat: true,
    realmUp: true,
    refine: true
  };

  const COOLDOWNS_MS = {
    hit: 75,
    kill: 65,
    crit: 90,
    freeze: 105,
    lightning: 105,
    quake: 125,
    leak: 155,
    move: 60,
    uiClick: 40
  };

  // 오디오 전용 LCG PRNG (전역 RNG 미사용)
  let lcgSeed = 0x92d68ca2;
  function nextRand() {
    lcgSeed = (lcgSeed * 1664525 + 1013904223) >>> 0;
    return lcgSeed / 4294967296;
  }

  function jitter(freq) {
    return freq * (0.96 + nextRand() * 0.08);
  }

  function getNowMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function isValidMode(m) {
    return m === 'loud' || m === 'soft' || m === 'muted';
  }

  function loadModePref() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        const saved = localStorage.getItem(STORAGE_MODE_KEY);
        if (isValidMode(saved)) {
          return saved;
        }
        // 구버전 xianxia_td_muted === '1' 자동 마이그레이션
        const legacy = localStorage.getItem(LEGACY_MUTE_KEY);
        if (legacy === '1') {
          try {
            localStorage.setItem(STORAGE_MODE_KEY, 'muted');
          } catch (e2) {
            // 무시
          }
          return 'muted';
        }
      }
    } catch (e) {
      // file:// 또는 프라이빗 모드 저장소 접근 차단 시 무음 예외 무시
    }
    return 'loud';
  }

  function saveModePref(val) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(STORAGE_MODE_KEY, val);
        localStorage.setItem(LEGACY_MUTE_KEY, val === 'muted' ? '1' : '0');
      }
    } catch (e) {
      // 저장소 쓰기 차단 환경 무시
    }
  }

  let mode = loadModePref();
  let lastUnmutedMode = mode === 'muted' ? 'loud' : mode;
  let ctx = null;
  let compressor = null;
  let masterGain = null;
  let noiseBuffer = null;
  let activeVoices = 0;
  const lastPlayMs = {};

  function getMasterGainValue() {
    return MODE_GAINS[mode] !== undefined ? MODE_GAINS[mode] : MODE_GAINS.loud;
  }

  function syncMasterGain() {
    if (!ctx || !masterGain || !masterGain.gain) return;
    try {
      const target = getMasterGainValue();
      if (typeof masterGain.gain.setValueAtTime === 'function') {
        masterGain.gain.setValueAtTime(target, ctx.currentTime || 0);
      } else {
        masterGain.gain.value = target;
      }
    } catch (e) {
      // 무시
    }
  }

  function getAudioCtor() {
    if (!root) return null;
    return root.AudioContext || root.webkitAudioContext || null;
  }

  function unlock() {
    try {
      if (!ctx) {
        const Ctor = getAudioCtor();
        if (!Ctor) return false;
        ctx = new Ctor();
        if (!ctx || !ctx.destination) {
          ctx = null;
          return false;
        }

        masterGain = ctx.createGain();
        syncMasterGain();

        if (typeof ctx.createDynamicsCompressor === 'function') {
          compressor = ctx.createDynamicsCompressor();
          try {
            const now = ctx.currentTime || 0;
            if (compressor.threshold && compressor.threshold.setValueAtTime) {
              compressor.threshold.setValueAtTime(-15, now);
            }
            if (compressor.knee && compressor.knee.setValueAtTime) {
              compressor.knee.setValueAtTime(16, now);
            }
            if (compressor.ratio && compressor.ratio.setValueAtTime) {
              compressor.ratio.setValueAtTime(6, now);
            }
            if (compressor.attack && compressor.attack.setValueAtTime) {
              compressor.attack.setValueAtTime(0.003, now);
            }
            if (compressor.release && compressor.release.setValueAtTime) {
              compressor.release.setValueAtTime(0.14, now);
            }
          } catch (e) {
            // 기본 컴프레서 파라미터 유지
          }
          compressor.connect(masterGain);
          masterGain.connect(ctx.destination);
        } else {
          compressor = masterGain;
          masterGain.connect(ctx.destination);
        }
      }

      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') {
          p.catch(function () {});
        }
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function getNoiseBuffer() {
    if (!ctx || typeof ctx.createBuffer !== 'function') return null;
    if (noiseBuffer) return noiseBuffer;
    try {
      const sr = ctx.sampleRate || 44100;
      const len = Math.max(1, Math.floor(sr * 0.35));
      const buf = ctx.createBuffer(1, len, sr);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = nextRand() * 2 - 1;
      }
      noiseBuffer = buf;
      return noiseBuffer;
    } catch (e) {
      return null;
    }
  }

  function setParam(param, val, t) {
    if (!param) return;
    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(val, t);
    } else {
      param.value = val;
    }
  }

  function expRamp(param, val, t) {
    if (!param) return;
    const safe = Math.max(0.0001, val);
    if (typeof param.exponentialRampToValueAtTime === 'function') {
      param.exponentialRampToValueAtTime(safe, t);
    } else if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(safe, t);
    } else {
      param.value = safe;
    }
  }

  function linRamp(param, val, t) {
    if (!param) return;
    if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(val, t);
    } else {
      param.value = val;
    }
  }

  function scheduleTone(dest, opts) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = opts.start;
    const dur = opts.dur;
    const attack = Math.min(opts.attack || 0.005, dur * 0.4);
    const peak = Math.max(0.001, opts.gain || 0.14);
    const f0 = Math.max(20, opts.freq);
    const f1 = opts.freqEnd ? Math.max(20, opts.freqEnd) : f0;

    osc.type = opts.type || 'sine';
    setParam(osc.frequency, f0, t0);
    if (f1 !== f0) {
      expRamp(osc.frequency, f1, t0 + dur);
    }

    setParam(gain.gain, 0.0001, t0);
    linRamp(gain.gain, peak, t0 + attack);
    expRamp(gain.gain, 0.0001, t0 + dur);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.015);
    return osc;
  }

  function scheduleNoise(dest, opts) {
    const buf = getNoiseBuffer();
    if (!buf || typeof ctx.createBufferSource !== 'function') return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const gain = ctx.createGain();
    const t0 = opts.start;
    const dur = opts.dur;
    const attack = Math.min(opts.attack || 0.004, dur * 0.35);
    const peak = Math.max(0.001, opts.gain || 0.14);

    setParam(gain.gain, 0.0001, t0);
    linRamp(gain.gain, peak, t0 + attack);
    expRamp(gain.gain, 0.0001, t0 + dur);

    let outNode = src;
    if (typeof ctx.createBiquadFilter === 'function' && opts.filterType) {
      const flt = ctx.createBiquadFilter();
      flt.type = opts.filterType;
      setParam(flt.frequency, opts.filterFreq || 1000, t0);
      if (opts.q && flt.Q) {
        setParam(flt.Q, opts.q, t0);
      }
      src.connect(flt);
      outNode = flt;
    }

    outNode.connect(gain);
    gain.connect(dest);
    src.start(t0);
    src.stop(t0 + dur + 0.015);
    return src;
  }

  /* ------------------------------------------------------------------------
   * 20종 동양풍 절차적 사운드 팔레트 (궁상각치우 오음계 · v0.5 펀치업)
   * ------------------------------------------------------------------------ */
  const SYNTHS = {
    // 1. 일반 적중: 또렷한 목탁/죽간 톡 + 미세 어택 배음 (0.14)
    hit: function (dest, now) {
      const base = 300 + nextRand() * 90;
      scheduleTone(dest, {
        type: 'sine',
        freq: base * 2.05,
        freqEnd: base * 1.4,
        start: now,
        dur: 0.022,
        attack: 0.002,
        gain: 0.06
      });
      const node = scheduleTone(dest, {
        type: 'triangle',
        freq: base,
        freqEnd: base * 0.72,
        start: now,
        dur: 0.044,
        attack: 0.003,
        gain: 0.14
      });
      return { duration: 0.06, lastNode: node };
    },

    // 2. 일반 처치: 청명한 옥 파열 2음 (587Hz -> 988Hz + 1175Hz 배음)
    kill: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(587.33),
        freqEnd: jitter(987.77),
        start: now,
        dur: 0.068,
        attack: 0.003,
        gain: 0.16
      });
      const node = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(1174.66),
        freqEnd: jitter(1318.51),
        start: now + 0.012,
        dur: 0.06,
        attack: 0.003,
        gain: 0.11
      });
      return { duration: 0.085, lastNode: node };
    },

    // 3. 치명타: 날카로운 검명 3배음 (존재감 2배 강화)
    crit: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(1046.5),
        freqEnd: jitter(1174.66),
        start: now,
        dur: 0.125,
        attack: 0.003,
        gain: 0.24
      });
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(1567.98),
        freqEnd: jitter(1318.51),
        start: now + 0.005,
        dur: 0.12,
        attack: 0.003,
        gain: 0.17
      });
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(2093.0),
        freqEnd: jitter(1760.0),
        start: now + 0.01,
        dur: 0.11,
        attack: 0.003,
        gain: 0.1
      });
      return { duration: 0.145, lastNode: last };
    },

    // 4. 빙결/쇄빙: 맑은 빙정 2음 + 고역 반짝임
    freeze: function (dest, now) {
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(1318.51),
        freqEnd: jitter(1479.98),
        start: now,
        dur: 0.1,
        attack: 0.003,
        gain: 0.18
      });
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(2637.02),
        freqEnd: jitter(2093.0),
        start: now + 0.018,
        dur: 0.085,
        attack: 0.003,
        gain: 0.09
      });
      const last = scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(1760.0),
        freqEnd: jitter(1567.98),
        start: now + 0.032,
        dur: 0.11,
        attack: 0.003,
        gain: 0.16
      });
      return { duration: 0.16, lastNode: last };
    },

    // 5. 연쇄/오행 낙뢰: 강렬한 밴드패스 파열 노이즈 + 하강 뇌전 스윕
    lightning: function (dest, now) {
      scheduleNoise(dest, {
        start: now,
        dur: 0.1,
        attack: 0.003,
        gain: 0.22,
        filterType: 'bandpass',
        filterFreq: jitter(1900),
        q: 1.7
      });
      const last = scheduleTone(dest, {
        type: 'sawtooth',
        freq: jitter(1320),
        freqEnd: jitter(310),
        start: now,
        dur: 0.14,
        attack: 0.003,
        gain: 0.16
      });
      return { duration: 0.155, lastNode: last };
    },

    // 6. 토 지진: 묵직한 대북 저음 타격 + 지반 울림 노이즈
    quake: function (dest, now) {
      scheduleNoise(dest, {
        start: now,
        dur: 0.16,
        attack: 0.004,
        gain: 0.2,
        filterType: 'lowpass',
        filterFreq: 280,
        q: 1.0
      });
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(170),
        freqEnd: 58,
        start: now,
        dur: 0.15,
        attack: 0.004,
        gain: 0.18
      });
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(120),
        freqEnd: 44,
        start: now,
        dur: 0.2,
        attack: 0.004,
        gain: 0.34
      });
      return { duration: 0.22, lastNode: last };
    },

    // 7. 보스 출현: 장중한 대북 2타 + 동라 배음
    bossSpawn: function (dest, now) {
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(98),
        freqEnd: 40,
        start: now,
        dur: 0.19,
        attack: 0.005,
        gain: 0.36
      });
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(92),
        freqEnd: 38,
        start: now + 0.15,
        dur: 0.23,
        attack: 0.005,
        gain: 0.38
      });
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(220),
        freqEnd: jitter(210),
        start: now + 0.04,
        dur: 0.44,
        attack: 0.01,
        gain: 0.2
      });
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(311.13),
        freqEnd: jitter(296),
        start: now + 0.05,
        dur: 0.46,
        attack: 0.012,
        gain: 0.16
      });
      return { duration: 0.53, lastNode: last };
    },

    // 8. 보스 처치: 저음 대북 타격 + 웅장한 오음계 상승 화음 (C4-G4-C5-E5-G5)
    bossKill: function (dest, now) {
      scheduleTone(dest, {
        type: 'sine',
        freq: 110,
        freqEnd: 48,
        start: now,
        dur: 0.22,
        attack: 0.005,
        gain: 0.28
      });
      const notes = [261.63, 392.0, 523.25, 659.25, 783.99];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.055;
        const dur = 0.54 - i * 0.045;
        last = scheduleTone(dest, {
          type: i % 2 === 0 ? 'triangle' : 'sine',
          freq: jitter(notes[i]),
          start: start,
          dur: dur,
          attack: 0.007,
          gain: i === 0 ? 0.22 : 0.2
        });
      }
      return { duration: 0.62, lastNode: last };
    },

    // 9. 유출 경고: 묵직한 경고 북소리
    leak: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(175),
        freqEnd: 82,
        start: now,
        dur: 0.14,
        attack: 0.004,
        gain: 0.19
      });
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(132),
        freqEnd: 60,
        start: now,
        dur: 0.19,
        attack: 0.004,
        gain: 0.32
      });
      return { duration: 0.21, lastNode: last };
    },

    // 10. 진법 배치: 탄력 있는 옥돌 착수음 + 맑은 여운
    build: function (dest, now) {
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(880),
        freqEnd: jitter(660),
        start: now,
        dur: 0.04,
        attack: 0.003,
        gain: 0.12
      });
      const last = scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(440),
        freqEnd: jitter(660),
        start: now,
        dur: 0.085,
        attack: 0.004,
        gain: 0.22
      });
      return { duration: 0.1, lastNode: last };
    },

    // 11. 2성 융합: 청아한 2음 공명 + 옥 배음
    fuse: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(523.25),
        start: now,
        dur: 0.13,
        attack: 0.005,
        gain: 0.22
      });
      const last = scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(783.99),
        start: now + 0.055,
        dur: 0.17,
        attack: 0.005,
        gain: 0.24
      });
      return { duration: 0.24, lastNode: last };
    },

    // 12. 3성 신화 융합: 저음 공명 + 장엄한 오음계 아르페지오 (C5-E5-G5-C6)
    mythicFuse: function (dest, now) {
      scheduleTone(dest, {
        type: 'sine',
        freq: 196.0,
        freqEnd: 130.81,
        start: now,
        dur: 0.24,
        attack: 0.006,
        gain: 0.22
      });
      const notes = [523.25, 659.25, 783.99, 1046.5];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.072;
        const dur = i === notes.length - 1 ? 0.34 : 0.22;
        last = scheduleTone(dest, {
          type: i % 2 === 0 ? 'triangle' : 'sine',
          freq: jitter(notes[i]),
          start: start,
          dur: dur,
          attack: 0.006,
          gain: 0.23
        });
      }
      return { duration: 0.58, lastNode: last };
    },

    // 13. 경지 돌파: 상승 오음계 종소리 (D5-E5-A5-D6 + 저음 울림)
    breakthrough: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: 293.66,
        start: now,
        dur: 0.26,
        attack: 0.008,
        gain: 0.18
      });
      const notes = [587.33, 659.25, 880.0, 1174.66];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.058;
        const dur = i === notes.length - 1 ? 0.28 : 0.17;
        last = scheduleTone(dest, {
          type: 'sine',
          freq: jitter(notes[i]),
          start: start,
          dur: dur,
          attack: 0.005,
          gain: 0.23
        });
      }
      return { duration: 0.48, lastNode: last };
    },

    // 14. 승리: 선협 오음계 팡파르 (C5-D5-G5-C6)
    victory: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: 261.63,
        start: now,
        dur: 0.38,
        attack: 0.01,
        gain: 0.2
      });
      const notes = [523.25, 587.33, 783.99, 1046.5];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.088;
        const dur = i === notes.length - 1 ? 0.42 : 0.24;
        last = scheduleTone(dest, {
          type: i === notes.length - 1 ? 'triangle' : 'sine',
          freq: jitter(notes[i]),
          start: start,
          dur: dur,
          attack: 0.007,
          gain: 0.25
        });
      }
      return { duration: 0.72, lastNode: last };
    },

    // 15. 패배: 하강 단조 종소리 (A4 -> F4 -> D4)
    defeat: function (dest, now) {
      const notes = [440.0, 349.23, 293.66];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.13;
        const dur = i === notes.length - 1 ? 0.4 : 0.24;
        last = scheduleTone(dest, {
          type: 'triangle',
          freq: jitter(notes[i]),
          freqEnd: jitter(notes[i] * 0.96),
          start: start,
          dur: dur,
          attack: 0.009,
          gain: 0.24
        });
      }
      return { duration: 0.68, lastNode: last };
    },

    // 16. UI 클릭: 경쾌한 죽간 탭
    uiClick: function (dest, now) {
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(660),
        freqEnd: jitter(480),
        start: now,
        dur: 0.036,
        attack: 0.002,
        gain: 0.12
      });
      return { duration: 0.052, lastNode: last };
    },

    // 17. 불가 액션: 명확한 둔탁음
    error: function (dest, now) {
      const last = scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(165),
        freqEnd: 110,
        start: now,
        dur: 0.095,
        attack: 0.004,
        gain: 0.2
      });
      return { duration: 0.11, lastNode: last };
    },

    // 18. 신화 분기 각성 (v0.5 신규): 웅장한 동라 + 5음 승천 화음
    awaken: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: 196.0,
        freqEnd: 146.83,
        start: now,
        dur: 0.34,
        attack: 0.008,
        gain: 0.24
      });
      const notes = [523.25, 587.33, 783.99, 880.0, 1046.5];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.055;
        const dur = i === notes.length - 1 ? 0.34 : 0.2;
        last = scheduleTone(dest, {
          type: i % 2 === 0 ? 'triangle' : 'sine',
          freq: jitter(notes[i]),
          start: start,
          dur: dur,
          attack: 0.005,
          gain: 0.22
        });
      }
      return { duration: 0.58, lastNode: last };
    },

    // 19. 무한 신화 제련 (v0.5 신규): 선명한 단조 타격 + 상승 옥종 3음
    refine: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(659.25),
        freqEnd: jitter(640),
        start: now,
        dur: 0.14,
        attack: 0.003,
        gain: 0.24
      });
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(1318.51),
        freqEnd: jitter(1280),
        start: now,
        dur: 0.12,
        attack: 0.003,
        gain: 0.16
      });
      const notes = [783.99, 880.0, 1174.66];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        last = scheduleTone(dest, {
          type: 'sine',
          freq: jitter(notes[i]),
          start: now + 0.065 + i * 0.055,
          dur: i === notes.length - 1 ? 0.24 : 0.15,
          attack: 0.004,
          gain: 0.2
        });
      }
      return { duration: 0.44, lastNode: last };
    },

    // 20. 진법 이전 (v0.5 신규): 청옥 바람 스침 + 부드러운 착지 2음
    move: function (dest, now) {
      scheduleNoise(dest, {
        start: now,
        dur: 0.085,
        attack: 0.006,
        gain: 0.12,
        filterType: 'bandpass',
        filterFreq: jitter(1350),
        q: 2.2
      });
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(523.25),
        freqEnd: jitter(783.99),
        start: now + 0.02,
        dur: 0.11,
        attack: 0.005,
        gain: 0.18
      });
      return { duration: 0.15, lastNode: last };
    }
  };

  const activeVoicePool = [];
  let voiceSeq = 0;

  function getVoicePriority(type) {
    if (HIGH_PRIORITY[type]) return 2;
    if (LOW_PRIORITY[type]) return 0;
    return 1;
  }

  function preemptVoiceForHighPriority() {
    let victimIdx = -1;
    let victimPriority = 2;
    let victimSeq = Infinity;
    for (let i = 0; i < activeVoicePool.length; i++) {
      const v = activeVoicePool[i];
      if (!v || v.priority >= 2) continue;
      if (v.priority < victimPriority || (v.priority === victimPriority && v.seq < victimSeq)) {
        victimIdx = i;
        victimPriority = v.priority;
        victimSeq = v.seq;
      }
    }
    if (victimIdx === -1) return false;
    const victim = activeVoicePool[victimIdx];
    if (victim && typeof victim.preempt === 'function') {
      victim.preempt();
      return true;
    }
    return false;
  }

  function play(type, payload) {
    if (!type || mode === 'muted' || !ctx || ctx.state !== 'running') {
      return false;
    }

    const synth = SYNTHS[type];
    if (!synth) return false;

    const nowMs = getNowMs();
    const cd = COOLDOWNS_MS[type] || 0;
    if (cd > 0 && lastPlayMs[type] !== undefined && (nowMs - lastPlayMs[type]) < cd) {
      return false;
    }

    const priority = getVoicePriority(type);
    if (priority === 0 && activeVoices >= LOW_PRIORITY_CAP) {
      return false;
    }
    if (activeVoices >= MAX_VOICES) {
      if (priority < 2 || !preemptVoiceForHighPriority() || activeVoices >= MAX_VOICES) {
        return false;
      }
    }

    lastPlayMs[type] = nowMs;
    activeVoices += 1;

    const baseDest = compressor || masterGain || ctx.destination;
    const now = ctx.currentTime || 0;
    let voiceGain = null;
    let dest = baseDest;
    if (typeof ctx.createGain === 'function') {
      try {
        voiceGain = ctx.createGain();
        setParam(voiceGain.gain, 1.0, now);
        voiceGain.connect(baseDest);
        dest = voiceGain;
      } catch (e) {
        voiceGain = null;
        dest = baseDest;
      }
    }

    let released = false;
    let backupTimer = null;
    const voiceRecord = {
      seq: ++voiceSeq,
      type: type,
      priority: priority,
      preempt: null
    };

    function detachVoiceRecord() {
      const idx = activeVoicePool.indexOf(voiceRecord);
      if (idx !== -1) activeVoicePool.splice(idx, 1);
    }

    function disconnectVoiceGain() {
      if (voiceGain && typeof voiceGain.disconnect === 'function') {
        try {
          voiceGain.disconnect();
        } catch (e) {
          // 이미 해제된 노드 무시
        }
      }
    }

    function releaseVoice(deferDisconnectMs) {
      if (released) return;
      released = true;
      if (backupTimer !== null) {
        clearTimeout(backupTimer);
        backupTimer = null;
      }
      detachVoiceRecord();
      activeVoices = Math.max(0, activeVoices - 1);
      if (deferDisconnectMs > 0) {
        setTimeout(disconnectVoiceGain, deferDisconnectMs);
      } else {
        disconnectVoiceGain();
      }
    }

    voiceRecord.preempt = function () {
      if (released) return;
      let faded = false;
      if (voiceGain && voiceGain.gain) {
        try {
          const t = ctx && typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
          if (typeof voiceGain.gain.cancelScheduledValues === 'function') {
            voiceGain.gain.cancelScheduledValues(t);
          }
          setParam(voiceGain.gain, Math.max(0.0001, voiceGain.gain.value || 1), t);
          expRamp(voiceGain.gain, 0.0001, t + 0.015);
          faded = true;
        } catch (e) {
          // 무시
        }
      }
      releaseVoice(faded ? 25 : 0);
    };

    activeVoicePool.push(voiceRecord);

    try {
      const res = synth(dest, now, payload || {});
      if (!res || typeof res.duration !== 'number') {
        releaseVoice();
        return false;
      }
      if (res.lastNode) {
        res.lastNode.onended = releaseVoice;
      }
      backupTimer = setTimeout(releaseVoice, Math.ceil((res.duration + 0.12) * 1000));
      return true;
    } catch (e) {
      releaseVoice();
      return false;
    }
  }

  function handleEvents(events) {
    if (!events || !events.length || mode === 'muted' || !ctx || ctx.state !== 'running') {
      return;
    }
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev && ev.type) {
        play(ev.type, ev);
      }
    }
  }

  function getMode() {
    return mode;
  }

  function setMode(nextMode) {
    if (!isValidMode(nextMode)) return mode;
    if (nextMode !== 'muted') {
      lastUnmutedMode = nextMode;
    }
    mode = nextMode;
    saveModePref(mode);
    syncMasterGain();
    return mode;
  }

  function cycleMode() {
    const idx = MODE_CYCLE.indexOf(mode);
    const next = MODE_CYCLE[(idx + 1) % MODE_CYCLE.length];
    return setMode(next);
  }

  function isMuted() {
    return mode === 'muted';
  }

  function setMuted(val) {
    if (Boolean(val)) {
      setMode('muted');
    } else {
      setMode(lastUnmutedMode || 'loud');
    }
    return isMuted();
  }

  function toggleMute() {
    return setMuted(mode !== 'muted');
  }

  function getActiveVoices() {
    return activeVoices;
  }

  const AudioAPI = {
    unlock: unlock,
    play: play,
    handleEvents: handleEvents,
    getMode: getMode,
    setMode: setMode,
    cycleMode: cycleMode,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    getActiveVoices: getActiveVoices
  };

  if (root) {
    root.GameAudio = AudioAPI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
