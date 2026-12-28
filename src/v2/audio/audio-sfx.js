import { clamp } from "../../utils/math.js";

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * One-shot Web Audio synthesizer tuned for warm, analog RRT4 x F1 broadcast character:
 * detuned filtered voices, sweeping noise transients, randomized mechanical foley,
 * and routing into a shared warm plate-reverb SFX bus.
 */
export function createSfxPlayer({
  getContext,
  getMasterGain,
  getSfxBus,
  getNoiseBuffer,
  isMuted,
}) {
  function getOutNode() {
    return (typeof getSfxBus === "function" ? getSfxBus() : null) || getMasterGain();
  }

  function playNoiseBurst(
    centerFreq,
    q,
    duration,
    volume,
    filterType = "bandpass",
    delay = 0,
    endFreq = null,
    targetNode = null,
  ) {
    const ctx = getContext();
    const noiseBuffer = getNoiseBuffer();
    const out = targetNode || getOutNode();
    if (!ctx || !noiseBuffer || !out || isMuted()) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = false;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, centerFreq), now);
    if (endFreq !== null && endFreq !== centerFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    const atk = Math.min(0.006, duration * 0.2);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, volume), now + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    const maxOffset = Math.max(0.05, noiseBuffer.duration - duration - 0.05);
    src.start(now, Math.random() * maxOffset, duration + 0.025);
  }

  function playTone(
    startFreq,
    endFreq,
    duration,
    volume,
    type = "triangle",
    delay = 0,
    { detune = 0, filterStart = null, filterEnd = null, attack = null } = {},
  ) {
    const ctx = getContext();
    const out = getOutNode();
    if (!ctx || !out || isMuted()) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
    if (detune) osc.detune.setValueAtTime(detune, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    const gain = ctx.createGain();
    const atk = attack ?? Math.min(0.011, duration * 0.24);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, volume), now + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    let filter = null;
    if (filterStart !== null) {
      filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.max(80, filterStart), now);
      if (filterEnd !== null && filterEnd !== filterStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterEnd), now + duration);
      }
      filter.Q.setValueAtTime(0.85, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(out);
    osc.onended = () => {
      osc.disconnect();
      if (filter) filter.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Warm dual-detuned analog synth voice with dynamic lowpass decay. */
  function playAnalogVoice(
    startFreq,
    endFreq,
    duration,
    volume,
    {
      wave = "sawtooth",
      delay = 0,
      spreadCents = 6,
      filterPeak = null,
      filterEnd = null,
      attack = 0.008,
      subLevel = 0,
    } = {},
  ) {
    const fPeak = filterPeak ?? Math.min(6400, startFreq * 4.2);
    const fEnd = filterEnd ?? Math.max(220, startFreq * 1.15);
    const halfVol = volume * 0.56;
    playTone(startFreq, endFreq, duration, halfVol, wave, delay, {
      detune: -spreadCents,
      filterStart: fPeak,
      filterEnd: fEnd,
      attack,
    });
    playTone(startFreq, endFreq, duration, halfVol, wave, delay, {
      detune: spreadCents,
      filterStart: fPeak,
      filterEnd: fEnd,
      attack,
    });
    if (subLevel > 0) {
      playTone(startFreq * 0.5, endFreq * 0.5, duration * 0.95, volume * subLevel, "sine", delay, {
        attack,
      });
    }
  }

  function playChord(freqs, duration, volume, { delay = 0, stagger = 0.012, wave = "triangle", filterPeak = 3200, filterEnd = 700, sub = false } = {}) {
    freqs.forEach((f, idx) => {
      const fEnd = f;
      playAnalogVoice(f, fEnd, duration, volume / Math.sqrt(freqs.length), {
        wave,
        delay: delay + idx * stagger,
        spreadCents: 5.5,
        filterPeak,
        filterEnd,
        attack: 0.01,
        subLevel: sub && idx === 0 ? 0.5 : 0,
      });
    });
  }

  function playChime(kind) {
    const ctx = getContext();
    if (!ctx || ctx.state !== "running" || isMuted()) return;

    switch (kind) {
      case "menu_move": {
        // Tactile RRT4 anodized dial click (pitch-varied so rapid scrolling feels physical)
        const jitter = randRange(0.96, 1.04);
        playNoiseBurst(2150 * jitter, 3.2, 0.019, 0.032, "bandpass", 0, 980 * jitter);
        playTone(460 * jitter, 220 * jitter, 0.022, 0.022, "triangle", 0, {
          filterStart: 1200,
          filterEnd: 400,
          attack: 0.002,
        });
        return;
      }

      case "menu_tab": {
        // Cassette deck latch + warm subtle harmonic tick
        playNoiseBurst(1650, 2.8, 0.024, 0.035, "bandpass", 0, 740);
        playNoiseBurst(2900, 3.5, 0.018, 0.022, "bandpass", 0.032, 1600);
        playTone(740, 740, 0.045, 0.022, "sine", 0.004, { attack: 0.003 });
        playTone(1110, 1110, 0.06, 0.018, "triangle", 0.034, {
          filterStart: 2200,
          filterEnd: 900,
          attack: 0.003,
        });
        return;
      }

      case "menu_confirm": {
        // Crisp switch lock + warm RRT4 E5-B5 analog dyad
        playNoiseBurst(2600, 2.2, 0.024, 0.03, "bandpass", 0, 1100);
        playTone(190, 95, 0.045, 0.04, "sine", 0, { attack: 0.002 });
        playAnalogVoice(659.25, 659.25, 0.11, 0.045, {
          wave: "triangle",
          delay: 0.008,
          filterPeak: 2800,
          filterEnd: 820,
        });
        playAnalogVoice(987.77, 987.77, 0.16, 0.042, {
          wave: "triangle",
          delay: 0.038,
          filterPeak: 3400,
          filterEnd: 960,
        });
        return;
      }

      case "menu_modes": {
        // Hydraulic deck lock + warm rising filter swell
        playTone(118, 52, 0.14, 0.11, "sine", 0, { attack: 0.004 });
        playNoiseBurst(480, 1.4, 0.14, 0.048, "bandpass", 0.01, 2100);
        playAnalogVoice(587.33, 880, 0.12, 0.042, {
          wave: "triangle",
          delay: 0.018,
          filterPeak: 3000,
          filterEnd: 1100,
        });
        playAnalogVoice(1174.66, 1174.66, 0.19, 0.038, {
          wave: "sine",
          delay: 0.095,
          spreadCents: 4,
        });
        return;
      }

      case "menu_back": {
        // Damped downward release click + warm soft fourth
        playNoiseBurst(1250, 2.4, 0.026, 0.028, "bandpass", 0, 520);
        playTone(659.25, 587.33, 0.065, 0.028, "triangle", 0, {
          filterStart: 1900,
          filterEnd: 650,
          attack: 0.003,
        });
        playTone(493.88, 440, 0.095, 0.024, "sine", 0.032, { attack: 0.004 });
        return;
      }

      case "menu_start": {
        // Arcade broadcast ignition: pneumatic air rush + rising E-major chord + sub punch
        playTone(96, 44, 0.24, 0.13, "sine", 0, { attack: 0.005 });
        playNoiseBurst(520, 1.2, 0.24, 0.055, "bandpass", 0, 3200);
        playChord([329.63, 493.88, 659.25, 830.61], 0.34, 0.095, {
          delay: 0.02,
          stagger: 0.034,
          wave: "sawtooth",
          filterPeak: 3600,
          filterEnd: 920,
          sub: true,
        });
        playAnalogVoice(1318.5, 1340, 0.32, 0.036, {
          wave: "sine",
          delay: 0.145,
          spreadCents: 7,
        });
        return;
      }

      case "start_beep": {
        // Warm F1/FIA gantry light tone (filtered dual-harmonic pulse, NOT a harsh square beep)
        playNoiseBurst(1600, 3.0, 0.022, 0.026, "bandpass", 0, 900);
        playAnalogVoice(440, 440, 0.16, 0.095, {
          wave: "sawtooth",
          spreadCents: 3.5,
          filterPeak: 1450,
          filterEnd: 760,
          attack: 0.005,
          subLevel: 0.35,
        });
        playTone(880, 880, 0.14, 0.036, "triangle", 0, {
          filterStart: 1900,
          filterEnd: 900,
          attack: 0.005,
        });
        return;
      }

      case "start_beep_final": {
        // Slightly higher, taut 5th-light tension tone
        playNoiseBurst(2100, 3.2, 0.026, 0.032, "bandpass", 0, 1100);
        playAnalogVoice(523.25, 523.25, 0.21, 0.11, {
          wave: "sawtooth",
          spreadCents: 4,
          filterPeak: 1950,
          filterEnd: 900,
          attack: 0.004,
          subLevel: 0.4,
        });
        playTone(1046.5, 1046.5, 0.18, 0.044, "triangle", 0, {
          filterStart: 2400,
          filterEnd: 1100,
          attack: 0.004,
        });
        return;
      }

      case "start_go": {
        // Unmistakable LIGHTS OUT: brassy analog stab + deep sub boom + pneumatic launch rush
        playTone(92, 34, 0.38, 0.22, "sine", 0, { attack: 0.003 });
        playNoiseBurst(900, 0.9, 0.28, 0.095, "bandpass", 0, 4200);
        playChord([493.88, 659.25, 987.77, 1318.51], 0.42, 0.16, {
          delay: 0,
          stagger: 0.006,
          wave: "sawtooth",
          filterPeak: 4800,
          filterEnd: 1150,
          sub: true,
        });
        playTone(1975.53, 1995, 0.36, 0.042, "sine", 0.02, { attack: 0.008 });
        return;
      }

      case "launch_perfect": {
        // Crisp ignition lock + turbine shimmer + rewarding major fifth chord
        playTone(110, 48, 0.18, 0.13, "sine", 0, { attack: 0.003 });
        playNoiseBurst(980, 1.8, 0.18, 0.068, "bandpass", 0, 3600);
        playChord([659.25, 987.77, 1318.51, 1661.22], 0.3, 0.105, {
          delay: 0.015,
          stagger: 0.032,
          wave: "triangle",
          filterPeak: 4400,
          filterEnd: 1400,
        });
        return;
      }

      case "launch_bogged": {
        // Muted low drivetrain cough / stall stumble
        playNoiseBurst(340, 1.4, 0.1, 0.08, "bandpass", 0, 160);
        playTone(155, 86, 0.14, 0.085, "sawtooth", 0, { filterStart: 560, filterEnd: 210 });
        playTone(118, 64, 0.18, 0.075, "triangle", 0.085, { filterStart: 380, filterEnd: 150 });
        return;
      }

      case "apex_x": {
        // Signature mechanic: carbon aero snap + rising electric shimmer + golden major-9th swell
        playNoiseBurst(1600, 1.6, 0.16, 0.078, "bandpass", 0, 4600);
        playAnalogVoice(440, 880, 0.12, 0.055, {
          wave: "triangle",
          filterPeak: 3600,
          filterEnd: 1800,
          attack: 0.004,
        });
        playChord([880, 1318.51, 1760, 1975.53], 0.34, 0.082, {
          delay: 0.03,
          stagger: 0.028,
          wave: "sine",
          filterPeak: 5200,
          filterEnd: 2200,
        });
        return;
      }

      case "near_miss": {
        // High-speed Doppler pass-by air rush + subtle low body sweep
        const pitch = randRange(0.92, 1.09);
        playNoiseBurst(2850 * pitch, 1.7, 0.25, 0.145, "bandpass", 0, 420 * pitch);
        playNoiseBurst(4200 * pitch, 3.0, 0.16, 0.06, "highpass", 0.01, 1100 * pitch);
        playTone(235 * pitch, 88 * pitch, 0.22, 0.065, "sawtooth", 0, {
          filterStart: 760,
          filterEnd: 180,
          attack: 0.025,
        });
        playTone(1320 * pitch, 988 * pitch, 0.14, 0.022, "sine", 0.04, { attack: 0.012 });
        return;
      }

      case "overtake": {
        // Confident broadcast position-gain chime + brisk pass zip
        playNoiseBurst(1400, 1.9, 0.14, 0.055, "bandpass", 0, 3400);
        playChord([587.33, 880, 1174.66], 0.28, 0.088, {
          delay: 0.01,
          stagger: 0.034,
          wave: "triangle",
          filterPeak: 3800,
          filterEnd: 1300,
        });
        return;
      }

      case "overtake_ready": {
        // Restrained, iconic F1 pit-wall telemetry double-pip
        playTone(1174.66, 1174.66, 0.048, 0.034, "sine", 0, { attack: 0.003 });
        playTone(1567.98, 1567.98, 0.072, 0.038, "sine", 0.062, { attack: 0.003 });
        playNoiseBurst(3400, 4.0, 0.015, 0.014, "bandpass", 0);
        return;
      }

      case "lap": {
        // Clean timing-beam chime: bright fifth bell + subtle air sweep
        playNoiseBurst(2100, 2.2, 0.08, 0.036, "bandpass", 0, 3800);
        playAnalogVoice(783.99, 783.99, 0.15, 0.058, {
          wave: "triangle",
          filterPeak: 3100,
          filterEnd: 1050,
        });
        playAnalogVoice(1174.66, 1174.66, 0.26, 0.062, {
          wave: "triangle",
          delay: 0.068,
          filterPeak: 3800,
          filterEnd: 1200,
        });
        return;
      }

      case "final_lap": {
        // Dramatic final-lap brass/bell cue with tension sub hit
        playTone(104, 48, 0.22, 0.12, "sine", 0, { attack: 0.004 });
        playChord([587.33, 880, 1174.66, 1318.51], 0.36, 0.105, {
          delay: 0.01,
          stagger: 0.042,
          wave: "sawtooth",
          filterPeak: 3400,
          filterEnd: 1000,
          sub: true,
        });
        return;
      }

      case "finish": {
        // Checkered flag broadcast fanfare resolving on a lush wide D-major-9th chord
        playNoiseBurst(800, 0.9, 0.48, 0.048, "bandpass", 0, 2400);
        playChord([587.33, 880, 1174.66, 1479.98, 1760], 0.68, 0.13, {
          delay: 0.01,
          stagger: 0.045,
          wave: "sawtooth",
          filterPeak: 4200,
          filterEnd: 980,
          sub: true,
        });
        return;
      }

      case "lesson": {
        playAnalogVoice(783.99, 783.99, 0.1, 0.042, { wave: "sine", spreadCents: 3 });
        playAnalogVoice(1174.66, 1174.66, 0.16, 0.045, {
          wave: "triangle",
          delay: 0.055,
          filterPeak: 2800,
          filterEnd: 950,
        });
        return;
      }

      case "radio": {
        // Authentic F1 pit-wall VHF squelch + Motorola twin-tone chirp
        playNoiseBurst(1750, 1.5, 0.095, 0.058, "bandpass", 0.07, 2150);
        playTone(980, 980, 0.044, 0.036, "sine", 0.115, { attack: 0.002 });
        playTone(1320, 1320, 0.052, 0.032, "sine", 0.168, { attack: 0.002 });
        playNoiseBurst(2300, 2.4, 0.038, 0.03, "bandpass", 0.22, 1400);
        return;
      }

      default:
        playAnalogVoice(987.77, 1046.5, 0.12, 0.048, { wave: "triangle" });
    }
  }

  /** Crisp sequential dog-box upshift thump + latch click. */
  function playUpshift(gear = 2) {
    const pitch = randRange(0.95, 1.06) * (0.94 + Math.min(gear, 6) * 0.025);
    playTone(108 * pitch, 44 * pitch, 0.068, 0.16, "sine", 0, { attack: 0.002 });
    playNoiseBurst(190 * pitch, 1.3, 0.06, 0.13, "lowpass", 0);
    playNoiseBurst(1680 * pitch, 3.0, 0.024, 0.065, "bandpass", 0.004, 720 * pitch);
  }

  /** Organic multi-pulse turbo blow-off flutter ("stutututu") on high-gear shifts. */
  function playWastegateChirp() {
    const base = randRange(2550, 3150);
    const pulses = Math.random() > 0.35 ? 3 : 4;
    let t = 0.014;
    for (let i = 0; i < pulses; i++) {
      const decay = Math.pow(0.68, i);
      const f = base * (1 - i * 0.095);
      playNoiseBurst(f, 3.8, 0.042, 0.046 * decay, "bandpass", t, f * 0.72);
      if (i === 0) {
        playTone(f * 0.74, f * 0.42, 0.055, 0.02, "sine", t, { attack: 0.003 });
      }
      t += randRange(0.036, 0.052);
    }
  }

  /** Irregular rally/F1 exhaust overrun pops and crackles on downshifts. */
  function playOverrunCrackles() {
    const count = 2 + Math.floor(Math.random() * 3);
    let t = 0;
    for (let i = 0; i < count; i++) {
      const isLoud = i === 0 || Math.random() > 0.45;
      const bodyFreq = randRange(210, 440);
      const snapFreq = randRange(1250, 2350);
      const volScale = (isLoud ? 1.0 : 0.62) * Math.pow(0.84, i);
      playNoiseBurst(bodyFreq, 1.5, randRange(0.042, 0.068), 0.13 * volScale, "bandpass", t, bodyFreq * 0.6);
      playNoiseBurst(snapFreq, 2.4, randRange(0.022, 0.04), 0.062 * volScale, "bandpass", t + 0.005);
      if (isLoud && i === 0) {
        playTone(135, 52, 0.06, 0.085, "sine", t, { attack: 0.002 });
      }
      t += randRange(0.034, 0.082);
    }
  }

  /** Realistic pneumatic/hydraulic DRS & Active Aero flap actuation. */
  function playAeroActuator(nextMode) {
    if (nextMode === "X") {
      // Flap snaps flat: crisp release rush + rising electro-hydraulic servo hum
      playNoiseBurst(760, 1.6, 0.11, 0.115, "bandpass", 0, 2450);
      playTone(480, 1080, 0.085, 0.042, "triangle", 0.005, {
        filterStart: 2200,
        filterEnd: 3200,
        attack: 0.006,
      });
      playNoiseBurst(3100, 3.0, 0.032, 0.038, "highpass", 0.06);
    } else {
      // Flap slams shut for downforce: heavy seal thump + falling servo lock
      playTone(112, 46, 0.075, 0.11, "sine", 0, { attack: 0.002 });
      playNoiseBurst(1650, 1.9, 0.085, 0.105, "bandpass", 0, 480);
      playTone(540, 210, 0.072, 0.046, "triangle", 0.004, {
        filterStart: 1600,
        filterEnd: 650,
        attack: 0.004,
      });
    }
  }

  /** Multi-layered composite/concrete impact with pitch variance and tunnel resonance. */
  function playCollision(severity = 1, kind = "wall", inTunnel = false) {
    const s = clamp(severity, 0.25, 1.15);
    const pitch = randRange(0.91, 1.09);

    if (kind === "car") {
      // Hollow carbon-fiber tub knock + rubber tire chirp + crisp shard scatter
      playTone(162 * pitch, 44 * pitch, 0.125, 0.23 * s, "sine");
      playTone(340 * pitch, 118 * pitch, 0.078, 0.12 * s, "triangle", 0, {
        filterStart: 1200,
        filterEnd: 320,
      });
      playNoiseBurst(2300 * pitch, 2.1, 0.085, 0.14 * s, "bandpass", 0, 980 * pitch);
      if (s > 0.55) {
        playNoiseBurst(860 * pitch, 1.5, 0.13, 0.11 * s, "bandpass", 0.014, 340 * pitch);
        playNoiseBurst(3800 * pitch, 3.0, 0.07, 0.048 * s, "highpass", 0.032);
      }
      return;
    }

    // Tecpro / concrete / guardrail barrier slam with resonant body thud & tumbling debris
    const decayScale = inTunnel ? 1.42 : 1.0;
    playTone(114 * pitch, 28 * pitch, 0.22 * decayScale, 0.3 * s, "sine");
    playNoiseBurst(
      (inTunnel ? 860 : 1120) * pitch,
      0.95,
      0.19 * decayScale,
      0.2 * s,
      "lowpass",
      0,
      260,
    );
    playNoiseBurst(2550 * pitch, 2.4, 0.12 * decayScale, 0.115 * s, "bandpass", 0.008, 1200 * pitch);
    if (s > 0.48) {
      // Subtle metallic guardrail ring + loose debris rattle
      playAnalogVoice((inTunnel ? 370 : 470) * pitch, 190 * pitch, 0.16 * decayScale, 0.068 * s, {
        wave: "sawtooth",
        delay: 0.01,
        spreadCents: 11,
        filterPeak: 1400,
        filterEnd: 420,
      });
      playNoiseBurst(3200 * pitch, 2.6, 0.11, 0.045 * s, "bandpass", 0.055, 1100 * pitch);
    }
  }

  /** Punchy turbine ignition surge + electric harmonic pop when Overdrive engages (>=80% ERS). */
  function playOverdriveIgnite() {
    playNoiseBurst(520, 1.4, 0.28, 0.085, "bandpass", 0.005, 2900);
    playAnalogVoice(185, 540, 0.26, 0.072, {
      wave: "sawtooth",
      delay: 0.005,
      spreadCents: 14,
      filterPeak: 2400,
      filterEnd: 980,
    });
    playTone(392.0, 783.99, 0.22, 0.048, "triangle", 0.02, { attack: 0.006 });
    playNoiseBurst(4600, 2.2, 0.09, 0.036, "highpass", 0.015, 2200);
  }

  /** Crisp broadcast double-note overtake chime + subtle passing airburst on a clean Duel win. */
  function playDuelWin() {
    playTone(587.33, 587.33, 0.14, 0.052, "triangle", 0.005, { attack: 0.004 });
    playTone(880.0, 1174.66, 0.24, 0.058, "sine", 0.075, { attack: 0.005 });
    playNoiseBurst(1600, 2.0, 0.16, 0.038, "bandpass", 0.01, 4200);
  }

  return {
    playNoiseBurst,
    playChime,
    playOverdriveIgnite,
    playDuelWin,
    playUpshift,
    playWastegateChirp,
    playOverrunCrackles,
    playAeroActuator,
    playCollision,
  };
}
