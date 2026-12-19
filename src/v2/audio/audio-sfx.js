import { clamp } from "../../utils/math.js";

const CHIME_PATTERNS = {
  menu_move: [[920, 920, 0.028, 0.028, 0]],
  menu_confirm: [
    [660, 660, 0.032, 0.032, 0],
    [990, 990, 0.055, 0.034, 0.036],
  ],
  overtake: [
    [587, 587, 0.05, 0.04, 0],
    [880, 880, 0.05, 0.04, 0.045],
    [1175, 1175, 0.09, 0.05, 0.09],
  ],
  apex_x: [
    [880, 960, 0.06, 0.05, 0],
    [1320, 1480, 0.08, 0.05, 0.05],
    [1760, 1760, 0.09, 0.04, 0.1],
  ],
  launch_perfect: [
    [659, 659, 0.05, 0.05, 0],
    [988, 988, 0.06, 0.055, 0.045],
    [1318, 1318, 0.08, 0.055, 0.09],
    [1760, 1820, 0.13, 0.055, 0.14],
  ],
  launch_bogged: [
    [220, 165, 0.09, 0.055, 0],
    [180, 130, 0.12, 0.045, 0.08],
  ],
  final_lap: [
    [784, 784, 0.065, 0.045, 0],
    [988, 988, 0.065, 0.045, 0.065],
    [1318, 1318, 0.14, 0.055, 0.13],
  ],
  finish: [
    [587, 587, 0.07, 0.045, 0],
    [880, 880, 0.07, 0.045, 0.06],
    [1175, 1175, 0.08, 0.05, 0.12],
    [1568, 1568, 0.18, 0.06, 0.19],
  ],
  overtake_ready: [
    [1160, 1160, 0.035, 0.04, 0],
    [1480, 1480, 0.045, 0.045, 0.055],
  ],
  lap: [
    [784, 784, 0.07, 0.045, 0],
    [1046, 1046, 0.14, 0.055, 0.075],
  ],
};

/**
 * One-shot Web Audio synthesizer for mechanical actuators, shifts, impacts, and HUD chimes.
 */
export function createSfxPlayer({ getContext, getMasterGain, getNoiseBuffer, isMuted }) {
  function playNoiseBurst(centerFreq, q, duration, volume, filterType = "bandpass", delay = 0) {
    const ctx = getContext();
    const noiseBuffer = getNoiseBuffer();
    const masterGain = getMasterGain();
    if (!ctx || !noiseBuffer || !masterGain || isMuted()) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = false;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(centerFreq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);

    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(now, Math.random() * 0.45, duration + 0.02);
  }

  function playTone(startFreq, endFreq, duration, volume, type = "triangle", delay = 0) {
    const ctx = getContext();
    const masterGain = getMasterGain();
    if (!ctx || !masterGain || isMuted()) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  function playChime(kind) {
    const ctx = getContext();
    if (!ctx || ctx.state !== "running" || isMuted()) return;
    const notes = CHIME_PATTERNS[kind];
    if (!notes) {
      playTone(1046, 1120, 0.07, 0.04);
      return;
    }
    for (const [f0, f1, dur, vol, delay] of notes) {
      playTone(f0, f1, dur, vol, "triangle", delay);
    }
  }

  function playWastegateChirp() {
    playNoiseBurst(2750, 3.2, 0.065, 0.045);
    playTone(2200, 1120, 0.06, 0.022);
  }

  function playOverrunCrackles() {
    playNoiseBurst(290, 1.5, 0.055, 0.12, "bandpass", 0);
    playNoiseBurst(1550, 2.0, 0.035, 0.055, "bandpass", 0.028);
    if (Math.random() > 0.35) {
      playNoiseBurst(380, 1.8, 0.045, 0.085, "bandpass", 0.085);
    }
  }

  function playAeroActuator(nextMode) {
    if (nextMode === "X") {
      playNoiseBurst(1350, 1.8, 0.085, 0.11);
      playTone(620, 1140, 0.07, 0.04);
    } else {
      playNoiseBurst(620, 2.2, 0.065, 0.1);
      playTone(480, 210, 0.06, 0.05);
    }
  }

  function playCollision(severity = 1) {
    const s = clamp(severity, 0.4, 1.2);
    playTone(118, 34, 0.15, 0.24 * s);
    playNoiseBurst(1900, 1.1, 0.12, 0.15 * s);
  }

  return {
    playNoiseBurst,
    playChime,
    playWastegateChirp,
    playOverrunCrackles,
    playAeroActuator,
    playCollision,
  };
}
