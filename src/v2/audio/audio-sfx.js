import { clamp } from "../../utils/math.js";

const CHIME_PATTERNS = {
  lesson: [
    [784, 784, 0.055, 0.03, 0],
    [1175, 1175, 0.08, 0.03, 0.05],
  ],
  menu_move: [[1046, 988, 0.024, 0.024, 0, "square"]],
  menu_tab: [
    [1318, 1318, 0.022, 0.022, 0, "triangle"],
    [988, 988, 0.032, 0.022, 0.026, "triangle"],
  ],
  menu_confirm: [
    [659, 659, 0.032, 0.03, 0, "triangle"],
    [988, 988, 0.055, 0.036, 0.034, "triangle"],
  ],
  menu_modes: [
    [132, 68, 0.095, 0.09, 0, "sine"],
    [660, 920, 0.045, 0.034, 0.018, "triangle"],
    [1244, 1244, 0.065, 0.045, 0.105, "triangle"],
  ],
  menu_back: [
    [880, 740, 0.028, 0.028, 0, "triangle"],
    [587, 520, 0.05, 0.026, 0.03, "triangle"],
  ],
  menu_start: [
    [659, 659, 0.04, 0.036, 0, "triangle"],
    [831, 831, 0.04, 0.036, 0.04, "triangle"],
    [988, 988, 0.045, 0.04, 0.08, "triangle"],
    [1318, 1360, 0.14, 0.045, 0.125, "triangle"],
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
  start_beep: [[540, 540, 0.14, 0.12, 0, "square"]],
  start_beep_final: [[620, 620, 0.18, 0.135, 0, "square"]],
  start_go: [
    [988, 1020, 0.24, 0.13, 0, "triangle"],
    [1318, 1340, 0.34, 0.14, 0.02, "square"],
    [1976, 2000, 0.28, 0.06, 0.04, "sine"],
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
    if (kind === "radio") {
      playNoiseBurst(1850, 1.4, 0.095, 0.042, "bandpass", 0.1);
      playTone(940, 940, 0.046, 0.029, "sine", 0.125);
      playTone(1260, 1260, 0.055, 0.024, "sine", 0.185);
      return;
    }
    if (kind === "menu_move") {
      playNoiseBurst(2600, 3.0, 0.018, 0.018, "bandpass", 0);
    } else if (kind === "menu_confirm" || kind === "menu_start" || kind === "menu_modes") {
      playNoiseBurst(3200, 2.5, 0.022, 0.02, "highpass", 0);
    }
    const notes = CHIME_PATTERNS[kind];
    if (!notes) {
      playTone(1046, 1120, 0.07, 0.04);
      return;
    }
    for (const [f0, f1, dur, vol, delay, wave = "triangle"] of notes) {
      playTone(f0, f1, dur, vol, wave, delay);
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

  function playCollision(severity = 1, kind = "wall", inTunnel = false) {
    const s = clamp(severity, 0.25, 1.15);
    if (kind === "car") {
      // Hollow carbon-fiber composite thwack + tire rub chirp + punchy short sub-thump
      playTone(152, 46, 0.11, 0.2 * s, "triangle");
      playTone(390, 140, 0.065, 0.11 * s, "square");
      playNoiseBurst(2250, 1.8, 0.085, 0.13 * s, "bandpass");
      if (s > 0.65) {
        playNoiseBurst(780, 1.4, 0.12, 0.1 * s, "bandpass", 0.015);
      }
      return;
    }

    // Concrete / guardrail barrier slam with deeper body thud & metallic ping (extra resonant in tunnel)
    const decayScale = inTunnel ? 1.35 : 1.0;
    playTone(108, 28, 0.18 * decayScale, 0.28 * s, "triangle");
    playNoiseBurst(1050, 1.0, 0.16 * decayScale, 0.18 * s, "lowpass");
    playNoiseBurst(2750, 2.2, 0.095 * decayScale, 0.1 * s, "bandpass", 0.01);
    if (s > 0.55) {
      playTone(inTunnel ? 420 : 510, 220, 0.12 * decayScale, 0.06 * s, "sawtooth", 0.012);
    }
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
