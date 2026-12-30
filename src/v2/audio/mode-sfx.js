import { clamp } from "../../utils/math.js";

const STOP_TAIL_SEC = 0.015;
const MIN_GAIN = 0.0001;
const MAX_VOICE_GAIN = 0.35;

const COUNTDOWN_FREQ_BY_SEC = {
  5: 520,
  4: 590,
  3: 675,
  2: 780,
  1: 930,
};

const RECHARGE_PROFILES = {
  overdrive: {
    baseFreq: 493.88,
    volume: 0.026,
    duration: 0.075,
    ratios: [1],
    stagger: 0,
    noiseVol: 0.008,
  },
  apex_x: {
    baseFreq: 587.33,
    volume: 0.036,
    duration: 0.095,
    ratios: [1, 1.25],
    stagger: 0.022,
    noiseVol: 0.012,
  },
  drift: {
    baseFreq: 554.37,
    volume: 0.044,
    duration: 0.11,
    ratios: [1, 1.5],
    stagger: 0.024,
    noiseVol: 0.015,
  },
  drift_short: {
    baseFreq: 554.37,
    volume: 0.042,
    duration: 0.105,
    ratios: [1, 1.5],
    stagger: 0.022,
    noiseVol: 0.014,
  },
  drift_deep: {
    baseFreq: 622.25,
    volume: 0.052,
    duration: 0.13,
    ratios: [1, 1.5],
    stagger: 0.024,
    noiseVol: 0.018,
  },
  near_miss: {
    baseFreq: 659.25,
    volume: 0.056,
    duration: 0.135,
    ratios: [1, 1.5],
    stagger: 0.024,
    noiseVol: 0.02,
  },
  duel_won: {
    baseFreq: 739.99,
    volume: 0.078,
    duration: 0.19,
    ratios: [1, 1.25, 1.5],
    stagger: 0.026,
    noiseVol: 0.024,
  },
};

function safeDisconnect(node) {
  if (!node || typeof node.disconnect !== "function") return;
  try {
    node.disconnect();
  } catch {
    // Node may already be disconnected.
  }
}

function safeStop(node) {
  if (!node || typeof node.stop !== "function") return;
  try {
    node.stop();
  } catch {
    // Node may not have started or may already have stopped.
  }
}

/**
 * Synthesized Web Audio cue bank for CORTE AO VIVO and Volta 8 modes.
 * Produces restrained, enveloped broadcast-tension SFX routed strictly through getBus().
 */
export function createModeSfx({ getContext, getBus, isMuted } = {}) {
  const activeVoices = new Map();
  let cachedNoiseCtx = null;
  let cachedNoiseBuffer = null;
  let disposed = false;

  function resolveOutput() {
    if (disposed) return null;
    if (typeof isMuted === "function" && isMuted()) return null;
    const ctx = typeof getContext === "function" ? getContext() : null;
    if (!ctx || ctx.state === "closed") return null;
    const bus = typeof getBus === "function" ? getBus() : null;
    if (!bus) return null;
    return { ctx, bus };
  }

  function getBaseTime(ctx) {
    return Number.isFinite(ctx.currentTime) ? Math.max(0, ctx.currentTime) : 0;
  }

  function getNoiseBuffer(ctx) {
    if (cachedNoiseCtx === ctx && cachedNoiseBuffer) return cachedNoiseBuffer;
    if (typeof ctx.createBuffer !== "function") return null;

    const sampleRate =
      Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 44100;
    const length = Math.max(1, Math.floor(sampleRate * 1.0));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = typeof buffer?.getChannelData === "function" ? buffer.getChannelData(0) : null;

    if (data) {
      // Deterministic tilted noise keeps static warm and avoids test flakiness.
      let seed = 0x5f3759df;
      let prev = 0;
      for (let i = 0; i < data.length; i += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const white = (seed / 0xffffffff) * 2 - 1;
        prev = prev * 0.25 + white * 0.75;
        data[i] = prev;
      }
    }

    cachedNoiseCtx = ctx;
    cachedNoiseBuffer = buffer;
    return buffer;
  }

  function registerVoice(source, nodes) {
    const cleanup = () => {
      activeVoices.delete(source);
      for (const node of nodes) safeDisconnect(node);
    };
    activeVoices.set(source, cleanup);
    source.onended = cleanup;
  }

  function playTone(
    target,
    startFreq,
    endFreq,
    duration,
    volume,
    {
      type = "triangle",
      delay = 0,
      attack = 0.006,
      detune = 0,
      filterType = null,
      filterStart = null,
      filterEnd = null,
      filterQ = 1.0,
    } = {},
  ) {
    const { ctx, bus } = target;
    const safeDur = Math.max(0.015, duration);
    const startAt = getBaseTime(ctx) + Math.max(0, delay);
    const endAt = startAt + safeDur;
    const stopAt = endAt + STOP_TAIL_SEC;
    const safeStartFreq = Math.max(20, startFreq);
    const safeEndFreq = Math.max(20, endFreq);
    const peakGain = clamp(volume, 0.0002, MAX_VOICE_GAIN);
    const atk = clamp(attack, 0.003, safeDur * 0.4);

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(safeStartFreq, startAt);
    if (safeEndFreq !== safeStartFreq) {
      osc.frequency.exponentialRampToValueAtTime(safeEndFreq, endAt);
    }
    if (detune && osc.detune) {
      osc.detune.setValueAtTime(detune, startAt);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(MIN_GAIN, startAt);
    gain.gain.linearRampToValueAtTime(peakGain, startAt + atk);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, endAt);

    const nodes = [osc, gain];
    if (filterType && filterStart !== null && typeof ctx.createBiquadFilter === "function") {
      const filter = ctx.createBiquadFilter();
      const safeFilterStart = Math.max(40, filterStart);
      filter.type = filterType;
      filter.frequency.setValueAtTime(safeFilterStart, startAt);
      if (filterEnd !== null && filterEnd !== filterStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEnd), endAt);
      }
      filter.Q.setValueAtTime(Math.max(0.1, filterQ), startAt);
      osc.connect(filter);
      filter.connect(gain);
      nodes.push(filter);
    } else {
      osc.connect(gain);
    }

    gain.connect(bus);
    registerVoice(osc, nodes);
    osc.start(startAt);
    osc.stop(stopAt);
  }

  function playNoiseBurst(
    target,
    centerFreq,
    q,
    duration,
    volume,
    { filterType = "bandpass", delay = 0, endFreq = null, attack = 0.005, offset = 0 } = {},
  ) {
    const { ctx, bus } = target;
    const buffer = getNoiseBuffer(ctx);
    if (!buffer) return;

    const safeDur = Math.max(0.012, duration);
    const startAt = getBaseTime(ctx) + Math.max(0, delay);
    const endAt = startAt + safeDur;
    const stopAt = endAt + STOP_TAIL_SEC;
    const safeCenter = Math.max(40, centerFreq);
    const peakGain = clamp(volume, 0.0002, MAX_VOICE_GAIN);
    const atk = clamp(attack, 0.002, safeDur * 0.4);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = false;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(MIN_GAIN, startAt);
    gain.gain.linearRampToValueAtTime(peakGain, startAt + atk);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, endAt);

    const nodes = [src, gain];
    if (typeof ctx.createBiquadFilter === "function") {
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(safeCenter, startAt);
      if (endFreq !== null && endFreq !== centerFreq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), endAt);
      }
      filter.Q.setValueAtTime(Math.max(0.1, q), startAt);
      src.connect(filter);
      filter.connect(gain);
      nodes.push(filter);
    } else {
      src.connect(gain);
    }

    gain.connect(bus);
    registerVoice(src, nodes);

    const bufDur = Number.isFinite(buffer.duration) ? buffer.duration : safeDur + 0.1;
    const safeOffset = clamp(offset, 0, Math.max(0, bufDur - safeDur - STOP_TAIL_SEC));
    src.start(startAt, safeOffset, safeDur + STOP_TAIL_SEC);
    src.stop(stopAt);
  }

  /** Dry, rising broadcast countdown tick for seconds 5..1. */
  function playCutCountdownTick(secondsLeft = 5) {
    const target = resolveOutput();
    if (!target) return;

    const sec = clamp(Math.round(Number.isFinite(secondsLeft) ? secondsLeft : 5), 1, 5);
    const urgency = (5 - sec) / 4;
    const freq = COUNTDOWN_FREQ_BY_SEC[sec];
    const duration = 0.085 + urgency * 0.025;
    const volume = 0.085 + urgency * 0.045;

    playNoiseBurst(target, 2400 + urgency * 900, 3.6, 0.016, 0.024 + urgency * 0.012, {
      filterType: "bandpass",
      endFreq: 1100 + urgency * 450,
      attack: 0.002,
      offset: 0.05 * sec,
    });
    playTone(target, freq, freq * 0.992, duration, volume, {
      type: "triangle",
      attack: 0.003,
      filterType: "lowpass",
      filterStart: freq * 2.2,
      filterEnd: freq * 1.1,
      filterQ: 1.2,
    });
    playTone(target, freq, freq * 0.995, duration * 0.72, volume * 0.24, {
      type: "sawtooth",
      detune: 5,
      attack: 0.004,
      filterType: "bandpass",
      filterStart: freq * 2.4,
      filterEnd: freq * 1.3,
      filterQ: 2.0,
    });
  }

  /** Low punch + dry metallic latch click for hot-potato target swap. */
  function playTargetSwapped() {
    const target = resolveOutput();
    if (!target) return;

    playTone(target, 165, 58, 0.13, 0.14, {
      type: "triangle",
      attack: 0.003,
      filterType: "lowpass",
      filterStart: 520,
      filterEnd: 140,
      filterQ: 0.9,
    });
    playTone(target, 92, 42, 0.11, 0.11, {
      type: "sine",
      attack: 0.004,
    });
    playNoiseBurst(target, 1900, 2.8, 0.028, 0.055, {
      filterType: "bandpass",
      endFreq: 880,
      attack: 0.002,
      offset: 0.12,
    });
    playTone(target, 760, 510, 0.045, 0.055, {
      type: "triangle",
      delay: 0.004,
      attack: 0.003,
      filterType: "lowpass",
      filterStart: 1600,
      filterEnd: 700,
    });
    playTone(target, 1185, 920, 0.036, 0.032, {
      type: "sawtooth",
      delay: 0.008,
      attack: 0.003,
      filterType: "bandpass",
      filterStart: 2100,
      filterEnd: 1300,
      filterQ: 3.2,
    });
  }

  /** Tight broadcast-cut thump and noise gate when a rival is eliminated. */
  function playRivalEliminated() {
    const target = resolveOutput();
    if (!target) return;

    playTone(target, 128, 38, 0.18, 0.16, {
      type: "triangle",
      attack: 0.003,
      filterType: "lowpass",
      filterStart: 460,
      filterEnd: 110,
      filterQ: 0.9,
    });
    playTone(target, 220, 74, 0.13, 0.05, {
      type: "sawtooth",
      attack: 0.003,
      filterType: "lowpass",
      filterStart: 680,
      filterEnd: 180,
      filterQ: 1.1,
    });
    playNoiseBurst(target, 1500, 1.4, 0.14, 0.11, {
      filterType: "bandpass",
      endFreq: 360,
      attack: 0.003,
      offset: 0.21,
    });
    playNoiseBurst(target, 2600, 2.2, 0.045, 0.045, {
      filterType: "highpass",
      delay: 0.015,
      endFreq: 1600,
      attack: 0.002,
      offset: 0.34,
    });
  }

  /** Subtle harmonic micro-chime scaled by recharge source. */
  function playAudienceRecharge(source = "drift") {
    const target = resolveOutput();
    if (!target) return;

    const profile = RECHARGE_PROFILES[source] || RECHARGE_PROFILES.drift;
    const perNoteVol = profile.volume / Math.sqrt(profile.ratios.length);

    playNoiseBurst(target, 2400, 3.0, 0.018, profile.noiseVol, {
      filterType: "bandpass",
      endFreq: 1400,
      attack: 0.002,
      offset: 0.42,
    });
    profile.ratios.forEach((ratio, idx) => {
      const freq = profile.baseFreq * ratio;
      playTone(target, freq, freq * 1.004, profile.duration, perNoteVol, {
        type: "triangle",
        delay: idx * profile.stagger,
        attack: 0.006,
        filterType: "lowpass",
        filterStart: freq * 2.8,
        filterEnd: freq * 1.1,
        filterQ: 0.85,
      });
    });
  }

  /** Abrupt TV signal-loss burst (<= 0.45s) with restrained pitch drop. */
  function playSignalLost() {
    const target = resolveOutput();
    if (!target) return;

    playNoiseBurst(target, 2400, 1.1, 0.36, 0.095, {
      filterType: "bandpass",
      endFreq: 380,
      attack: 0.006,
      offset: 0.08,
    });
    playNoiseBurst(target, 3200, 0.9, 0.24, 0.036, {
      filterType: "highpass",
      delay: 0.01,
      endFreq: 1200,
      attack: 0.008,
      offset: 0.31,
    });
    playTone(target, 420, 58, 0.38, 0.095, {
      type: "triangle",
      attack: 0.008,
      filterType: "lowpass",
      filterStart: 950,
      filterEnd: 150,
      filterQ: 1.0,
    });
    playTone(target, 110, 34, 0.34, 0.09, {
      type: "sine",
      attack: 0.008,
    });
  }

  /** Sub impact + short dry metallic minor chord for 1v1 SP K.O. */
  function playSpKo() {
    const target = resolveOutput();
    if (!target) return;

    playTone(target, 118, 32, 0.38, 0.22, {
      type: "sine",
      attack: 0.004,
    });
    playTone(target, 220, 62, 0.2, 0.12, {
      type: "triangle",
      attack: 0.003,
      filterType: "lowpass",
      filterStart: 620,
      filterEnd: 160,
      filterQ: 1.0,
    });
    playNoiseBurst(target, 1400, 1.2, 0.22, 0.085, {
      filterType: "bandpass",
      endFreq: 320,
      attack: 0.003,
      offset: 0.17,
    });

    const chord = [146.83, 220.0, 293.66, 349.23];
    chord.forEach((freq, idx) => {
      playTone(target, freq, freq * 0.992, 0.28, 0.042, {
        type: "sawtooth",
        delay: 0.018 + idx * 0.006,
        detune: idx % 2 === 0 ? -5 : 5,
        attack: 0.005,
        filterType: "lowpass",
        filterStart: 2400,
        filterEnd: 480,
        filterQ: 1.3,
      });
    });

    playTone(target, 880, 865, 0.18, 0.025, {
      type: "triangle",
      delay: 0.02,
      attack: 0.004,
      filterType: "bandpass",
      filterStart: 1800,
      filterEnd: 1100,
      filterQ: 2.2,
    });
  }

  /** Minimal, calm gate confirmation for Volta 8. */
  function playVolta8Correct() {
    const target = resolveOutput();
    if (!target) return;

    playNoiseBurst(target, 1800, 3.0, 0.02, 0.018, {
      filterType: "bandpass",
      endFreq: 1000,
      attack: 0.003,
      offset: 0.51,
    });
    playTone(target, 523.25, 523.25, 0.11, 0.052, {
      type: "triangle",
      attack: 0.006,
      filterType: "lowpass",
      filterStart: 1900,
      filterEnd: 820,
      filterQ: 0.8,
    });
    playTone(target, 783.99, 783.99, 0.18, 0.056, {
      type: "triangle",
      delay: 0.058,
      attack: 0.006,
      filterType: "lowpass",
      filterStart: 2400,
      filterEnd: 960,
      filterQ: 0.8,
    });
  }

  /** Short 0.35s TV/tape static power-down for Volta 8 resets. */
  function playVolta8Reset() {
    const target = resolveOutput();
    if (!target) return;

    playNoiseBurst(target, 2100, 1.3, 0.335, 0.088, {
      filterType: "bandpass",
      endFreq: 420,
      attack: 0.005,
      offset: 0.27,
    });
    playNoiseBurst(target, 1200, 0.9, 0.29, 0.052, {
      filterType: "lowpass",
      delay: 0.02,
      endFreq: 240,
      attack: 0.006,
      offset: 0.44,
    });
    playTone(target, 290, 64, 0.32, 0.068, {
      type: "triangle",
      attack: 0.006,
      filterType: "lowpass",
      filterStart: 760,
      filterEnd: 160,
      filterQ: 1.0,
    });
  }

  /** Soft double lub-dub low pulse for the silence_heartbeat anomaly. */
  function playHeartbeatPulse(intensity = 1) {
    const target = resolveOutput();
    if (!target) return;

    const scale = clamp(Number.isFinite(intensity) ? intensity : 1, 0.2, 1.5);

    // Lub
    playTone(target, 72, 42, 0.13, 0.11 * scale, {
      type: "triangle",
      attack: 0.018,
      filterType: "lowpass",
      filterStart: 185,
      filterEnd: 95,
      filterQ: 0.75,
    });
    playTone(target, 54, 36, 0.14, 0.09 * scale, {
      type: "sine",
      attack: 0.02,
    });
    playNoiseBurst(target, 240, 0.8, 0.08, 0.018 * scale, {
      filterType: "lowpass",
      endFreq: 110,
      attack: 0.016,
      offset: 0.15,
    });

    // Dub
    playTone(target, 82, 46, 0.105, 0.082 * scale, {
      type: "triangle",
      delay: 0.21,
      attack: 0.015,
      filterType: "lowpass",
      filterStart: 200,
      filterEnd: 105,
      filterQ: 0.75,
    });
    playTone(target, 60, 40, 0.115, 0.068 * scale, {
      type: "sine",
      delay: 0.21,
      attack: 0.016,
    });
  }

  function dispose() {
    disposed = true;
    for (const [source, cleanup] of Array.from(activeVoices.entries())) {
      source.onended = null;
      safeStop(source);
      cleanup();
    }
    activeVoices.clear();
    cachedNoiseCtx = null;
    cachedNoiseBuffer = null;
  }

  return {
    playCutCountdownTick,
    playTargetSwapped,
    playRivalEliminated,
    playAudienceRecharge,
    playSignalLost,
    playSpKo,
    playVolta8Correct,
    playVolta8Reset,
    playHeartbeatPulse,
    dispose,
  };
}
