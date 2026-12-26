/* ==========================================================================
 * 선협 오행 진법 디펜스 v0.4.2 — 절차적 동양풍 Web Audio 엔진 (window.GameAudio)
 * --------------------------------------------------------------------------
 * - 외부 오디오 파일 0건 · 로컬 file:// 즉시 실행 보장 (ES Module 미사용)
 * - 오음계(궁상각치우: C-D-E-G-A) 기반 절차적 합성 (귀 피로 0 설계)
 * - 전용 LCG 난수기 사용 (전역 RNG 간섭 0건 · 시뮬레이션 결정성 100% 보존)
 * - DynamicsCompressorNode -> MasterGain(0.32) -> destination 클리핑 방지
 * - MAX_VOICES = 8 (저우선순위 >= 6 선제 드롭), 이중 보이스 회수, 카테고리 쿨다운
 * - Autoplay unlock() & localStorage(xianxia_td_muted) 이중 안전 가드
 * ========================================================================== */

(function (root) {
  'use strict';

  const STORAGE_KEY = 'xianxia_td_muted';
  const MASTER_GAIN = 0.32;
  const MAX_VOICES = 8;
  const LOW_PRIORITY_CAP = 6;

  const LOW_PRIORITY = {
    hit: true,
    kill: true,
    uiClick: true
  };

  const COOLDOWNS_MS = {
    hit: 80,
    kill: 70,
    crit: 95,
    freeze: 110,
    lightning: 110,
    quake: 130,
    leak: 160,
    uiClick: 45
  };

  // 오디오 전용 LCG PRNG (전역 RNG 미사용)
  let lcgSeed = 0x92d68ca2;
  function nextRand() {
    lcgSeed = (lcgSeed * 1664525 + 1013904223) >>> 0;
    return lcgSeed / 4294967296;
  }

  function jitter(freq) {
    return freq * (0.95 + nextRand() * 0.1);
  }

  function getNowMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function loadMutedPref() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        return localStorage.getItem(STORAGE_KEY) === '1';
      }
    } catch (e) {
      // file:// 또는 프라이빗 모드 저장소 접근 차단 시 무음 예외 무시
    }
    return false;
  }

  function saveMutedPref(val) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(STORAGE_KEY, val ? '1' : '0');
      }
    } catch (e) {
      // 저장소 쓰기 차단 환경 무시
    }
  }

  let muted = loadMutedPref();
  let ctx = null;
  let compressor = null;
  let masterGain = null;
  let noiseBuffer = null;
  let activeVoices = 0;
  const lastPlayMs = {};

  function syncMasterGain() {
    if (!ctx || !masterGain || !masterGain.gain) return;
    try {
      const target = muted ? 0 : MASTER_GAIN;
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
              compressor.threshold.setValueAtTime(-16, now);
            }
            if (compressor.knee && compressor.knee.setValueAtTime) {
              compressor.knee.setValueAtTime(18, now);
            }
            if (compressor.ratio && compressor.ratio.setValueAtTime) {
              compressor.ratio.setValueAtTime(6, now);
            }
            if (compressor.attack && compressor.attack.setValueAtTime) {
              compressor.attack.setValueAtTime(0.004, now);
            }
            if (compressor.release && compressor.release.setValueAtTime) {
              compressor.release.setValueAtTime(0.15, now);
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
    const attack = Math.min(opts.attack || 0.006, dur * 0.4);
    const peak = Math.max(0.001, opts.gain || 0.1);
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
    const attack = Math.min(opts.attack || 0.005, dur * 0.35);
    const peak = Math.max(0.001, opts.gain || 0.1);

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
   * 17종 동양풍 절차적 사운드 팔레트 (궁상각치우 오음계 · 피로감 제로)
   * ------------------------------------------------------------------------ */
  const SYNTHS = {
    // 1. 일반 적중: 극저볼륨(0.06) 낮은 목탁/죽간 톡 (280~360Hz, 35ms)
    hit: function (dest, now) {
      const base = 280 + nextRand() * 80;
      const node = scheduleTone(dest, {
        type: 'triangle',
        freq: base,
        freqEnd: base * 0.78,
        start: now,
        dur: 0.035,
        attack: 0.003,
        gain: 0.06
      });
      return { duration: 0.05, lastNode: node };
    },

    // 2. 일반 처치: 맑고 짧은 옥음 (587Hz -> 880Hz, 55ms, 0.08)
    kill: function (dest, now) {
      const node = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(587.33),
        freqEnd: jitter(880),
        start: now,
        dur: 0.055,
        attack: 0.004,
        gain: 0.08
      });
      return { duration: 0.07, lastNode: node };
    },

    // 3. 치명타: 날카로운 검명 2배음 (1046Hz triangle + 1568Hz sine, 110ms)
    crit: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(1046.5),
        freqEnd: jitter(1174.66),
        start: now,
        dur: 0.11,
        attack: 0.004,
        gain: 0.13
      });
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(1567.98),
        freqEnd: jitter(1318.51),
        start: now + 0.006,
        dur: 0.11,
        attack: 0.004,
        gain: 0.085
      });
      return { duration: 0.13, lastNode: last };
    },

    // 4. 빙결/쇄빙: 맑은 빙정 2음 (1318Hz -> 1760Hz, 130ms)
    freeze: function (dest, now) {
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(1318.51),
        freqEnd: jitter(1396.91),
        start: now,
        dur: 0.09,
        attack: 0.004,
        gain: 0.1
      });
      const last = scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(1760),
        freqEnd: jitter(1567.98),
        start: now + 0.035,
        dur: 0.095,
        attack: 0.004,
        gain: 0.09
      });
      return { duration: 0.145, lastNode: last };
    },

    // 5. 연쇄/오행 낙뢰: 짧은 밴드패스 노이즈 + 하강 스윕 (1200 -> 320Hz, 130ms)
    lightning: function (dest, now) {
      scheduleNoise(dest, {
        start: now,
        dur: 0.09,
        attack: 0.003,
        gain: 0.14,
        filterType: 'bandpass',
        filterFreq: jitter(1800),
        q: 1.8
      });
      const last = scheduleTone(dest, {
        type: 'sawtooth',
        freq: jitter(1200),
        freqEnd: jitter(320),
        start: now,
        dur: 0.13,
        attack: 0.004,
        gain: 0.095
      });
      return { duration: 0.145, lastNode: last };
    },

    // 6. 토 지진: 저역 대북 타격 (115 -> 48Hz sine + 로우패스 노이즈, 180ms)
    quake: function (dest, now) {
      scheduleNoise(dest, {
        start: now,
        dur: 0.14,
        attack: 0.005,
        gain: 0.12,
        filterType: 'lowpass',
        filterFreq: 260,
        q: 1.0
      });
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(115),
        freqEnd: 48,
        start: now,
        dur: 0.18,
        attack: 0.005,
        gain: 0.24
      });
      return { duration: 0.195, lastNode: last };
    },

    // 7. 보스 출현: 장중한 대북 2타 (95 -> 42Hz) + 동라 배음 (220Hz + 311Hz, 420ms)
    bossSpawn: function (dest, now) {
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(95),
        freqEnd: 42,
        start: now,
        dur: 0.17,
        attack: 0.006,
        gain: 0.24
      });
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(92),
        freqEnd: 40,
        start: now + 0.15,
        dur: 0.2,
        attack: 0.006,
        gain: 0.26
      });
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(220),
        freqEnd: jitter(212),
        start: now + 0.04,
        dur: 0.4,
        attack: 0.012,
        gain: 0.12
      });
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(311.13),
        freqEnd: jitter(298),
        start: now + 0.05,
        dur: 0.42,
        attack: 0.015,
        gain: 0.1
      });
      return { duration: 0.48, lastNode: last };
    },

    // 8. 보스 처치: 웅장한 오음계 상승 화음 (C4-G4-C5-E5, 520ms)
    bossKill: function (dest, now) {
      const notes = [261.63, 392.0, 523.25, 659.25];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.06;
        const dur = 0.52 - i * 0.05;
        last = scheduleTone(dest, {
          type: i === 0 ? 'triangle' : 'sine',
          freq: jitter(notes[i]),
          start: start,
          dur: dur,
          attack: 0.008,
          gain: i === 0 ? 0.15 : 0.13
        });
      }
      return { duration: 0.56, lastNode: last };
    },

    // 9. 유출 경고: 낮은 경고 북소리 (130 -> 65Hz, 170ms)
    leak: function (dest, now) {
      scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(165),
        freqEnd: 82,
        start: now,
        dur: 0.13,
        attack: 0.005,
        gain: 0.11
      });
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(130),
        freqEnd: 65,
        start: now,
        dur: 0.17,
        attack: 0.005,
        gain: 0.22
      });
      return { duration: 0.185, lastNode: last };
    },

    // 10. 진법 배치: 경쾌한 옥돌 착수음 (440 -> 660Hz, 70ms)
    build: function (dest, now) {
      const last = scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(440),
        freqEnd: jitter(660),
        start: now,
        dur: 0.07,
        attack: 0.004,
        gain: 0.12
      });
      return { duration: 0.085, lastNode: last };
    },

    // 11. 2성 융합: 청아한 2음 공명 (523 -> 784Hz, 150ms)
    fuse: function (dest, now) {
      scheduleTone(dest, {
        type: 'sine',
        freq: jitter(523.25),
        start: now,
        dur: 0.11,
        attack: 0.006,
        gain: 0.12
      });
      const last = scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(783.99),
        start: now + 0.055,
        dur: 0.145,
        attack: 0.006,
        gain: 0.13
      });
      return { duration: 0.215, lastNode: last };
    },

    // 12. 3성 신화 융합: 장엄한 오음계 아르페지오 (C5 -> E5 -> G5 -> C6, 480ms)
    mythicFuse: function (dest, now) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.075;
        const dur = i === notes.length - 1 ? 0.3 : 0.2;
        last = scheduleTone(dest, {
          type: i % 2 === 0 ? 'triangle' : 'sine',
          freq: jitter(notes[i]),
          start: start,
          dur: dur,
          attack: 0.007,
          gain: 0.135
        });
      }
      return { duration: 0.54, lastNode: last };
    },

    // 13. 경지 돌파: 상승 오음계 종소리 (D5 -> E5 -> A5 -> D6, 360ms)
    breakthrough: function (dest, now) {
      const notes = [587.33, 659.25, 880.0, 1174.66];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.06;
        const dur = i === notes.length - 1 ? 0.24 : 0.15;
        last = scheduleTone(dest, {
          type: 'sine',
          freq: jitter(notes[i]),
          start: start,
          dur: dur,
          attack: 0.006,
          gain: 0.13
        });
      }
      return { duration: 0.43, lastNode: last };
    },

    // 14. 승리: 선협 오음계 팡파르 (상승 4음: C5-D5-G5-C6)
    victory: function (dest, now) {
      const notes = [523.25, 587.33, 783.99, 1046.5];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.09;
        const dur = i === notes.length - 1 ? 0.38 : 0.22;
        last = scheduleTone(dest, {
          type: i === notes.length - 1 ? 'triangle' : 'sine',
          freq: jitter(notes[i]),
          start: start,
          dur: dur,
          attack: 0.008,
          gain: 0.145
        });
      }
      return { duration: 0.66, lastNode: last };
    },

    // 15. 패배: 하강 단조 종소리 (3음: A4 -> F4 -> D4)
    defeat: function (dest, now) {
      const notes = [440.0, 349.23, 293.66];
      let last = null;
      for (let i = 0; i < notes.length; i++) {
        const start = now + i * 0.13;
        const dur = i === notes.length - 1 ? 0.36 : 0.22;
        last = scheduleTone(dest, {
          type: 'triangle',
          freq: jitter(notes[i]),
          freqEnd: jitter(notes[i] * 0.97),
          start: start,
          dur: dur,
          attack: 0.01,
          gain: 0.15
        });
      }
      return { duration: 0.64, lastNode: last };
    },

    // 16. UI 클릭: 미세 죽간 탭 (0.05)
    uiClick: function (dest, now) {
      const last = scheduleTone(dest, {
        type: 'sine',
        freq: jitter(620),
        freqEnd: jitter(460),
        start: now,
        dur: 0.032,
        attack: 0.003,
        gain: 0.05
      });
      return { duration: 0.048, lastNode: last };
    },

    // 17. 불가 액션: 짧은 둔탁음 (160Hz, 80ms)
    error: function (dest, now) {
      const last = scheduleTone(dest, {
        type: 'triangle',
        freq: jitter(160),
        freqEnd: 115,
        start: now,
        dur: 0.08,
        attack: 0.004,
        gain: 0.11
      });
      return { duration: 0.095, lastNode: last };
    }
  };

  function play(type, payload) {
    if (!type || muted || !ctx || ctx.state !== 'running') {
      return false;
    }

    const synth = SYNTHS[type];
    if (!synth) return false;

    const nowMs = getNowMs();
    const cd = COOLDOWNS_MS[type] || 0;
    if (cd > 0 && lastPlayMs[type] !== undefined && (nowMs - lastPlayMs[type]) < cd) {
      return false;
    }

    if (LOW_PRIORITY[type] && activeVoices >= LOW_PRIORITY_CAP) {
      return false;
    }
    if (activeVoices >= MAX_VOICES) {
      return false;
    }

    lastPlayMs[type] = nowMs;
    activeVoices += 1;

    let released = false;
    let backupTimer = null;
    function releaseVoice() {
      if (released) return;
      released = true;
      if (backupTimer !== null) {
        clearTimeout(backupTimer);
        backupTimer = null;
      }
      activeVoices = Math.max(0, activeVoices - 1);
    }

    try {
      const dest = compressor || masterGain || ctx.destination;
      const now = ctx.currentTime || 0;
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
    if (!events || !events.length || muted || !ctx || ctx.state !== 'running') {
      return;
    }
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev && ev.type) {
        play(ev.type, ev);
      }
    }
  }

  function isMuted() {
    return muted;
  }

  function setMuted(val) {
    muted = Boolean(val);
    saveMutedPref(muted);
    syncMasterGain();
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function getActiveVoices() {
    return activeVoices;
  }

  const AudioAPI = {
    unlock: unlock,
    play: play,
    handleEvents: handleEvents,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    getActiveVoices: getActiveVoices
  };

  if (root) {
    root.GameAudio = AudioAPI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
