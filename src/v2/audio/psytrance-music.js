import { clamp } from "../../utils/math.js";

// 145 BPM F# Phrygian — Heavy, dark, hypnotic Tech-Psy / Night Full-On Racing Soundtrack
// Inspired by Freedom Fighters ("Raw"), Burn in Noise, Blastoyz ("Mandala"), Astrix ("Adhana"), and WipEout
const BPM = 145;
const STEPS_PER_BEAT = 4;
const BEATS_PER_BAR = 4;
const STEPS_PER_BAR = STEPS_PER_BEAT * BEATS_PER_BAR;
const TOTAL_BARS = 64;
const BEAT_SEC = 60 / BPM; // ~0.4138s
const SIXTEENTH_SEC = BEAT_SEC / STEPS_PER_BEAT; // ~0.1034s
const TRIPLET_SEC = BEAT_SEC / 3; // ~0.1379s
const DOTTED_EIGHTH_SEC = SIXTEENTH_SEC * 3; // ~0.3103s
const LOOKAHEAD_MS = 22;
const SCHEDULE_AHEAD_SEC = 0.14;
const MUSIC_BASE_GAIN = 0.78;

function mtof(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// F#1 = 46.25 Hz — crushing, dark club fundamental!
// Hypnotic Phrygian movement: locked root F#1 with menacing bII (G1) tension & E1 turnaround
const BASS_ROOT_FS1 = 30;
const BASS_BAR_NOTES = [
  30,
  30,
  30,
  30, // F#1 (relentless hypnotic drive)
  30,
  30,
  31,
  30, // G1 Phrygian tension stab -> back to F#1
  30,
  30,
  30,
  30, // F#1
  28,
  28,
  31,
  30, // E1 -> G1 -> F#1 badass turnaround
];

// Tight kick-bass pocket (K - b1 - b2 - b3): b1 slightly dipped & nudged for brutal punch!
const BASS_STEP_VEL = [0, 0.8, 1.0, 0.94];
const BASS_STEP_NUDGE = [0, 0.007, 0.002, 0];

// Heavy, menacing low-register TB-303 Acid Riff (F#2–F#3 — NOT high/childish!)
// { n: midi, a: accent, s: slide }
const ACID_RIFF_A = [
  { n: 42, a: true, s: false }, // F#2
  null,
  { n: 42, a: false, s: false },
  { n: 43, a: true, s: true }, // G2 menacing semitone slide!
  null,
  { n: 42, a: false, s: false },
  { n: 49, a: true, s: false }, // C#3 fifth punch
  null,
  { n: 42, a: false, s: false },
  null,
  { n: 54, a: true, s: false }, // F#3 octave rip!
  null,
  { n: 45, a: false, s: true }, // A2
  { n: 43, a: true, s: false }, // G2
  { n: 42, a: false, s: false },
  null,
];

const ACID_RIFF_B = [
  { n: 42, a: true, s: false },
  null,
  { n: 54, a: true, s: false }, // F#3 octave
  { n: 42, a: false, s: false },
  null,
  { n: 43, a: true, s: true }, // G2 slide
  null,
  { n: 49, a: true, s: false }, // C#3
  { n: 42, a: false, s: false },
  null,
  { n: 40, a: true, s: false }, // E2 drop
  null,
  { n: 43, a: true, s: true }, // G2 -> F#2 tension!
  null,
  { n: 42, a: true, s: false },
  { n: 54, a: false, s: false },
];

// Industrial FM metallic stab grid (Night Full-On / WipEout rhythmic call & response!)
const FM_GRID_A = [
  null,
  null,
  null,
  { n: 49, ratio: 3.0 }, // C#3
  null,
  null,
  { n: 43, ratio: 2.41 }, // dissonant G2 metallic bark
  null,
  null,
  null,
  null,
  { n: 54, ratio: 4.0 }, // F#3 laser zap
  null,
  null,
  { n: 49, ratio: 3.5 },
  null,
];

const FM_GRID_B = [
  null,
  { n: 54, ratio: 2.5 },
  null,
  null,
  null,
  { n: 43, ratio: 3.1 },
  null,
  null,
  null,
  { n: 49, ratio: 4.0 },
  null,
  { n: 45, ratio: 2.8 },
  null,
  null,
  { n: 55, ratio: 3.5 }, // G3 harsh bite
  { n: 42, ratio: 2.0 },
];

// Heavy, dark low-tom / industrial rumble pattern (massive club groove!)
const TOM_PATTERN = [
  null,
  null,
  null,
  { pitch: 112, pan: -0.4, vel: 0.78 },
  null,
  null,
  { pitch: 86, pan: 0.42, vel: 0.88 },
  null,
  null,
  { pitch: 124, pan: -0.35, vel: 0.62 },
  { pitch: 94, pan: 0.45, vel: 0.82 },
  null,
  null,
  null,
  { pitch: 102, pan: -0.45, vel: 0.92 },
  { pitch: 82, pan: 0.35, vel: 0.74 },
];

// Dark industrial chord voicings for ominous braam/horn stabs (NO pop chords!)
const DARK_STAB_NOTES = [
  [42, 49, 54], // F# power chord (brutal & wide!)
  [42, 49, 55], // F# + G Phrygian menace
  [40, 47, 52], // E power chord
  [43, 50, 55], // G power chord (bII tension!)
];

function createWaveshaperCurve(drive = 2.0) {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * drive);
  }
  return curve;
}

/**
 * Determine which musical section and active layers belong to a given 0..63 bar index.
 * Exported for deterministic unit testing.
 */
export function getPsytranceSection(barIndex) {
  const bar = ((barIndex % TOTAL_BARS) + TOTAL_BARS) % TOTAL_BARS;
  const localBar = bar % 16;

  if (bar < 16) {
    return {
      name: "intro",
      bar,
      localBar,
      kick: true,
      bass: true,
      tripletBass: false,
      hats: localBar >= 2,
      openHat: true,
      ride: false,
      clap: localBar >= 8,
      tom: true,
      fm: localBar >= 4,
      acid: localBar >= 8,
      stab: localBar % 8 === 0,
      arp: false,
      riser: localBar >= 14,
      dropCrash: localBar === 0,
      intensity: 0.68 + (localBar / 16) * 0.22,
    };
  }
  if (bar < 32) {
    return {
      name: "groove",
      bar,
      localBar,
      kick: true,
      bass: true,
      tripletBass: localBar >= 12,
      hats: true,
      openHat: true,
      ride: localBar >= 8, // Driving ride adds instant race speed!
      clap: true,
      tom: true,
      fm: true,
      acid: true,
      stab: localBar % 4 === 0,
      arp: false,
      riser: localBar === 15,
      dropCrash: localBar === 0,
      intensity: 0.92 + (localBar / 16) * 0.08,
    };
  }
  if (bar < 48) {
    const inBuild = localBar >= 8;
    const isDropBreath = localBar === 15;
    return {
      name: inBuild ? "build" : "breakdown",
      bar,
      localBar,
      kick: inBuild && !isDropBreath,
      bass: inBuild && !isDropBreath,
      tripletBass: inBuild,
      hats: inBuild,
      openHat: inBuild && !isDropBreath,
      ride: false,
      clap: inBuild,
      tom: !isDropBreath,
      fm: !isDropBreath,
      acid: localBar >= 4 && !isDropBreath,
      stab: localBar % 4 === 0 && !isDropBreath,
      arp: true, // Dark pulsing sub-synth texture in breakdown
      riser: localBar >= 9,
      dropCrash: false,
      intensity: inBuild ? 0.72 + ((localBar - 8) / 8) * 0.28 : 0.56,
    };
  }
  return {
    name: "peak",
    bar,
    localBar,
    kick: true,
    bass: true,
    tripletBass: localBar >= 8, // Bars 48–55: rolling 16ths! Bars 56–63: stomping triplet march!
    hats: true,
    openHat: true,
    ride: true, // Full relentless techno-psy ride!
    clap: true,
    tom: true,
    fm: true,
    acid: true,
    stab: localBar % 4 === 0,
    arp: true,
    riser: localBar >= 14,
    dropCrash: localBar === 0 || localBar === 8,
    intensity: 1.0,
  };
}

/**
 * Pure Web Audio API procedural 145 BPM heavy dark Tech-Psy / Night Full-On engine.
 * Shares the parent AudioContext and noise buffer so mobile autoplay stays unified.
 */
export function createPsytranceMusic({
  getContext,
  getNoiseBuffer,
  initialEnabled = true,
  initialMuted = false,
} = {}) {
  let ctx = null;
  let noiseBuf = null;
  let outputGain = null;
  let masterFilter = null;
  let compressor = null;
  let kickBus = null;
  let bassBus = null;
  let synthSidechain = null;
  let delaySend = null;
  let tunnelSend = null;
  let softClipCurve = null;
  let hardClipCurve = null;
  let initialized = false;
  let timerId = null;

  let enabled = Boolean(initialEnabled);
  let muted = Boolean(initialMuted);
  let mode = "menu"; // "menu" | "countdown" | "racing" | "paused" | "finished"
  let prevMode = "menu";
  let currentStep = 0;
  let nextNoteTime = 0;
  let lastEnergy = 0.55;
  let lastBoost = 0;
  let lastTunnel = 0;

  function createPanner(panValue) {
    if (typeof ctx.createStereoPanner === "function") {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(panValue, -1, 1);
      return p;
    }
    const g = ctx.createGain();
    g.gain.value = 1;
    return g;
  }

  function buildAudioGraph() {
    ctx = getContext?.();
    noiseBuf = getNoiseBuffer?.();
    if (!ctx || !noiseBuf || initialized) return false;

    softClipCurve = createWaveshaperCurve(2.0);
    hardClipCurve = createWaveshaperCurve(3.4);

    // Punchy bus compressor keeps the heavy low end massive without choking
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -7;
    compressor.knee.value = 8;
    compressor.ratio.value = 3.5;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.11;
    compressor.connect(ctx.destination);

    outputGain = ctx.createGain();
    outputGain.gain.value = enabled && !muted ? MUSIC_BASE_GAIN * 0.78 : 0;
    outputGain.connect(compressor);

    masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.value = 3600;
    masterFilter.Q.value = 0.75;
    masterFilter.connect(outputGain);

    // Heavy saturated kick bus
    const kickShaper = ctx.createWaveShaper();
    kickShaper.curve = softClipCurve;
    kickShaper.oversample = "none";
    kickBus = ctx.createGain();
    kickBus.gain.value = 1.12;
    kickBus.connect(kickShaper);
    kickShaper.connect(masterFilter);

    // Centered mono bass bus (highpassed cleanly at 35 Hz)
    const bassHp = ctx.createBiquadFilter();
    bassHp.type = "highpass";
    bassHp.frequency.value = 35;
    bassBus = ctx.createGain();
    bassBus.gain.value = 1.05;
    bassBus.connect(bassHp);
    bassHp.connect(masterFilter);

    synthSidechain = ctx.createGain();
    synthSidechain.gain.value = 1.0;
    synthSidechain.connect(masterFilter);

    // Dark dotted-eighth stereo ping-pong delay (acid & industrial FM echoes)
    delaySend = ctx.createGain();
    delaySend.gain.value = 0.42;
    const delayHp = ctx.createBiquadFilter();
    delayHp.type = "highpass";
    delayHp.frequency.value = 320;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = "lowpass";
    delayLp.frequency.value = 3600;
    const delayL = ctx.createDelay(1.0);
    delayL.delayTime.value = DOTTED_EIGHTH_SEC;
    const delayR = ctx.createDelay(1.0);
    delayR.delayTime.value = DOTTED_EIGHTH_SEC;
    const fbL = ctx.createGain();
    fbL.gain.value = 0.48;
    const fbR = ctx.createGain();
    fbR.gain.value = 0.45;
    const merger = ctx.createChannelMerger(2);

    delaySend.connect(delayHp);
    delayHp.connect(delayLp);
    delayLp.connect(delayL);
    delayL.connect(fbL);
    fbL.connect(delayR);
    delayR.connect(fbR);
    fbR.connect(delayL);
    delayL.connect(merger, 0, 0);
    delayR.connect(merger, 0, 1);
    merger.connect(synthSidechain);

    // Cavernous warehouse/tunnel echo send
    tunnelSend = ctx.createGain();
    tunnelSend.gain.value = 0;
    const tunDelay = ctx.createDelay(0.4);
    tunDelay.delayTime.value = 0.088;
    const tunFb = ctx.createGain();
    tunFb.gain.value = 0.42;
    const tunLp = ctx.createBiquadFilter();
    tunLp.type = "lowpass";
    tunLp.frequency.value = 1750;
    tunnelSend.connect(tunDelay);
    tunDelay.connect(tunFb);
    tunFb.connect(tunDelay);
    tunDelay.connect(tunLp);
    tunLp.connect(outputGain);

    initialized = true;
    nextNoteTime = ctx.currentTime + 0.05;
    return true;
  }

  function triggerSidechain(t, depth = 0.24) {
    if (!synthSidechain) return;
    synthSidechain.gain.cancelScheduledValues(t);
    synthSidechain.gain.setValueAtTime(depth, t);
    synthSidechain.gain.exponentialRampToValueAtTime(1.0, t + 0.088);
  }

  /**
   * Brutal, tight, club-heavy kick tuned strictly to F#1 (46.25 Hz) with punchy knock transient.
   */
  function triggerKick(t, gainScale = 1.0) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(225, t);
    osc.frequency.exponentialRampToValueAtTime(98, t + 0.012);
    osc.frequency.exponentialRampToValueAtTime(mtof(BASS_ROOT_FS1), t + 0.086);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1.0 * gainScale, t + 0.002);
    g.gain.setValueAtTime(0.92 * gainScale, t + 0.048);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

    osc.connect(g);
    g.connect(kickBus);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.128);

    // Mid-knock beater snap
    const snap = ctx.createOscillator();
    snap.type = "triangle";
    snap.frequency.setValueAtTime(860, t);
    snap.frequency.exponentialRampToValueAtTime(155, t + 0.011);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.36 * gainScale, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.013);
    snap.connect(sg);
    sg.connect(kickBus);
    snap.onended = () => {
      snap.disconnect();
      sg.disconnect();
    };
    snap.start(t);
    snap.stop(t + 0.015);

    const click = ctx.createBufferSource();
    click.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 3600;
    bp.Q.value = 1.4;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.28 * gainScale, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.013);
    click.connect(bp);
    bp.connect(cg);
    cg.connect(kickBus);
    click.onended = () => {
      click.disconnect();
      bp.disconnect();
      cg.disconnect();
    };
    click.start(t, Math.random() * 0.4, 0.02);

    triggerSidechain(t, mode === "menu" ? 0.42 : 0.24);
  }

  /**
   * Growling, distorted rolling psy bass (24dB/oct ladder chirp + hard-driven mid grit).
   */
  function triggerBass(t, midiNote, velocity = 0.92, durSec = SIXTEENTH_SEC * 0.8) {
    const freq = mtof(midiNote);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);

    const peakCutoff = clamp(2100 + velocity * 1950 + lastBoost * 1100, 1100, 6200);
    const lp1 = ctx.createBiquadFilter();
    lp1.type = "lowpass";
    lp1.Q.value = 3.0;
    lp1.frequency.setValueAtTime(peakCutoff, t);
    lp1.frequency.exponentialRampToValueAtTime(140, t + Math.min(0.048, durSec * 0.6));

    const lp2 = ctx.createBiquadFilter();
    lp2.type = "lowpass";
    lp2.Q.value = 1.5;
    lp2.frequency.setValueAtTime(peakCutoff * 1.1, t);
    lp2.frequency.exponentialRampToValueAtTime(155, t + Math.min(0.052, durSec * 0.66));

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.68 * velocity, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);

    osc.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(g);
    g.connect(bassBus);

    // Saturated mid-growl layer (> 280 Hz) for aggressive Night Full-On / Burn in Noise bite!
    const midHp = ctx.createBiquadFilter();
    midHp.type = "highpass";
    midHp.frequency.value = 280;
    const midDrive = ctx.createWaveShaper();
    midDrive.curve = hardClipCurve;
    const midG = ctx.createGain();
    midG.gain.value = 0.28;
    g.connect(midHp);
    midHp.connect(midDrive);
    midDrive.connect(midG);
    midG.connect(bassBus);

    osc.onended = () => {
      osc.disconnect();
      lp1.disconnect();
      lp2.disconnect();
      g.disconnect();
      midHp.disconnect();
      midDrive.disconnect();
      midG.disconnect();
    };
    osc.start(t);
    osc.stop(t + durSec + 0.01);
  }

  function triggerHat(t, kind = "closed", velocity = 0.7, pan = 0) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();

    let dur = 0.024;
    let baseVol = 0.1;
    if (kind === "open") {
      filter.type = "highpass";
      filter.frequency.value = 6400;
      filter.Q.value = 1.2;
      dur = 0.135;
      baseVol = 0.19;
    } else if (kind === "ride") {
      filter.type = "bandpass";
      filter.frequency.value = 7800;
      filter.Q.value = 2.6;
      dur = 0.095;
      baseVol = 0.14;
    } else {
      filter.type = "bandpass";
      filter.frequency.value = 10400;
      filter.Q.value = 1.8;
      dur = 0.024;
      baseVol = 0.11;
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(baseVol * velocity, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const p = createPanner(pan);
    src.connect(filter);
    filter.connect(g);
    g.connect(p);
    p.connect(masterFilter);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
      p.disconnect();
    };
    src.start(t, Math.random() * 0.4, dur + 0.01);
  }

  function triggerTom(t, pitch = 96, velocity = 0.85, pan = 0) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(pitch * 1.75, t);
    osc.frequency.exponentialRampToValueAtTime(pitch, t + 0.032);

    const drive = ctx.createWaveShaper();
    drive.curve = softClipCurve;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24 * velocity, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

    const p = createPanner(pan);
    osc.connect(drive);
    drive.connect(g);
    g.connect(p);
    p.connect(masterFilter);
    osc.onended = () => {
      osc.disconnect();
      drive.disconnect();
      g.disconnect();
      p.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.13);
  }

  function triggerClap(t, velocity = 0.95) {
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(215, t);
    body.frequency.exponentialRampToValueAtTime(98, t + 0.055);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.28 * velocity, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.062);
    body.connect(bg);
    bg.connect(masterFilter);
    body.onended = () => {
      body.disconnect();
      bg.disconnect();
    };
    body.start(t);
    body.stop(t + 0.07);

    for (const [offset, gainMul] of [
      [0, 0.72],
      [0.009, 0.6],
      [0.019, 1.0],
    ]) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1550;
      bp.Q.value = 1.3;
      const g = ctx.createGain();
      const start = t + offset;
      const dur = offset > 0.016 ? 0.125 : 0.024;
      g.gain.setValueAtTime(0.19 * velocity * gainMul, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(masterFilter);
      if (offset > 0.016) g.connect(delaySend);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        g.disconnect();
      };
      src.start(start, Math.random() * 0.35, dur + 0.01);
    }
  }

  /**
   * Screaming, aggressive low-register TB-303 acid line (WipEout / NFS III / Night Full-On!).
   */
  function triggerAcid(t, midiNote, accented = false, slide = false, energy = 0.9, pan = 0) {
    const freq = mtof(midiNote);
    const osc = ctx.createOscillator();
    osc.type = accented ? "sawtooth" : "square";
    osc.frequency.setValueAtTime(freq, t);
    if (slide) {
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t + SIXTEENTH_SEC * 0.85);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = (accented ? 13.5 : 9.0) + lastBoost * 2.5;
    const fStart = clamp((accented ? 2800 : 1500) + energy * 1700 + lastBoost * 1500, 480, 7400);
    filter.frequency.setValueAtTime(fStart, t);
    filter.frequency.exponentialRampToValueAtTime(220, t + (accented ? 0.13 : 0.08));

    const drive = ctx.createWaveShaper();
    drive.curve = hardClipCurve;
    drive.oversample = "none";

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((accented ? 0.22 : 0.14) * (0.78 + energy * 0.3), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * (accented ? 1.28 : 0.9));

    const p = createPanner(pan);
    osc.connect(filter);
    filter.connect(drive);
    drive.connect(g);
    g.connect(p);
    p.connect(synthSidechain);
    p.connect(delaySend);
    p.connect(tunnelSend);

    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      drive.disconnect();
      g.disconnect();
      p.disconnect();
    };
    osc.start(t);
    osc.stop(t + SIXTEENTH_SEC * 1.38);
  }

  /**
   * Aggressive metallic FM industrial stab (Night Full-On / Cyberpunk racing!).
   */
  function triggerFmStab(t, midiNote, ratio = 3.0, pan = 0, energy = 0.9) {
    const f0 = mtof(midiNote);
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modG = ctx.createGain();

    car.type = "sawtooth";
    car.frequency.setValueAtTime(f0, t);
    car.frequency.exponentialRampToValueAtTime(f0 * 0.65, t + 0.1);

    mod.type = "sine";
    mod.frequency.setValueAtTime(f0 * ratio, t);
    modG.gain.setValueAtTime(f0 * (3.2 + lastBoost * 1.5), t);
    modG.gain.exponentialRampToValueAtTime(f0 * 0.2, t + 0.09);

    const drive = ctx.createWaveShaper();
    drive.curve = hardClipCurve;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 6.5;
    const sweepUp = energy + lastBoost > 1.2;
    bp.frequency.setValueAtTime(sweepUp ? 360 : 3400, t);
    bp.frequency.exponentialRampToValueAtTime(sweepUp ? 3500 : 380, t + 0.1);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * (0.75 + energy * 0.3), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 1.1);

    const p = createPanner(pan);
    mod.connect(modG);
    modG.connect(car.frequency);
    car.connect(drive);
    drive.connect(bp);
    bp.connect(g);
    g.connect(p);
    p.connect(synthSidechain);
    p.connect(delaySend);
    p.connect(tunnelSend);

    car.onended = () => {
      mod.disconnect();
      modG.disconnect();
      car.disconnect();
      drive.disconnect();
      bp.disconnect();
      g.disconnect();
      p.disconnect();
    };
    car.start(t);
    mod.start(t);
    car.stop(t + SIXTEENTH_SEC * 1.18);
    mod.stop(t + SIXTEENTH_SEC * 1.18);
  }

  /**
   * Massive dark industrial BRAAM / power-chord stab (Redout / WipEout goosebumps!).
   */
  function triggerDarkStab(t, chordMidis, durSec = 0.55) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 3.2;
    lp.frequency.setValueAtTime(2200 + lastBoost * 1600, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + durSec);

    const drive = ctx.createWaveShaper();
    drive.curve = softClipCurve;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);

    lp.connect(drive);
    drive.connect(g);
    g.connect(synthSidechain);
    g.connect(delaySend);
    g.connect(tunnelSend);

    const oscs = [];
    for (const midi of chordMidis) {
      for (const detune of [-11, 11]) {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(mtof(midi), t);
        osc.detune.value = detune;
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + durSec + 0.04);
        oscs.push(osc);
      }
    }
    oscs[0].onended = () => {
      for (const osc of oscs) osc.disconnect();
      lp.disconnect();
      drive.disconnect();
      g.disconnect();
    };
  }

  /**
   * Dark rhythmic 16th-note techno-psy pulse (NOT a childish melody!).
   */
  function triggerDarkPulse(t, midiNote, energy = 0.9, pan = 0) {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(mtof(midiNote), t);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(680 + energy * 1400 + lastBoost * 1200, t);
    bp.Q.value = 3.5;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11 * energy, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 0.72);

    const p = createPanner(pan);
    osc.connect(bp);
    bp.connect(g);
    g.connect(p);
    p.connect(synthSidechain);
    p.connect(delaySend);
    osc.onended = () => {
      osc.disconnect();
      bp.disconnect();
      g.disconnect();
      p.disconnect();
    };
    osc.start(t);
    osc.stop(t + SIXTEENTH_SEC * 0.8);
  }

  function triggerDropCrash(t) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(4200, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    src.connect(hp);
    hp.connect(g);
    g.connect(synthSidechain);
    src.onended = () => {
      src.disconnect();
      hp.disconnect();
      g.disconnect();
    };
    src.start(t, 0, 1.0);

    // Massive sub-impact drop boom
    const boom = ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(118, t);
    boom.frequency.exponentialRampToValueAtTime(34, t + 0.52);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.42, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.56);
    boom.connect(bg);
    bg.connect(masterFilter);
    boom.onended = () => {
      boom.disconnect();
      bg.disconnect();
    };
    boom.start(t);
    boom.stop(t + 0.6);
  }

  function triggerRiserStep(t, progress01) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(360 + progress01 * 5800, t);
    bp.Q.value = 3.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05 + progress01 * 0.16, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 1.15);
    src.connect(bp);
    bp.connect(g);
    g.connect(masterFilter);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
    };
    src.start(t, Math.random() * 0.3, SIXTEENTH_SEC * 1.2);

    // Menacing pitch-climbing industrial siren on final buildup
    if (progress01 > 0.3) {
      const s = ctx.createOscillator();
      s.type = "sawtooth";
      const f = 185 + progress01 * 740;
      s.frequency.setValueAtTime(f, t);
      s.frequency.exponentialRampToValueAtTime(f * 1.1, t + SIXTEENTH_SEC);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.055 * progress01, t);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 1.05);
      s.connect(sg);
      sg.connect(delaySend);
      s.onended = () => {
        s.disconnect();
        sg.disconnect();
      };
      s.start(t);
      s.stop(t + SIXTEENTH_SEC * 1.1);
    }
  }

  /**
   * Dark, hypnotic underground paddock menu groove (RRT4 / WipEout / NFS swagger — zero cheese!)
   */
  function scheduleMenuStep(stepIndex, t) {
    const barIndex = Math.floor(stepIndex / STEPS_PER_BAR) % 8;
    const stepInBar = stepIndex % STEPS_PER_BAR;
    const stepInBeat = stepInBar % STEPS_PER_BEAT;
    const rootMidi = BASS_BAR_NOTES[barIndex];

    // Heavy pulsing club kick
    if (stepInBeat === 0) triggerKick(t, 0.88);

    // Hypnotic rolling dark bass underneath
    if (stepInBeat !== 0) {
      const vel = [0, 0.72, 0.92, 0.8][stepInBeat];
      triggerBass(t + BASS_STEP_NUDGE[stepInBeat], rootMidi, vel, SIXTEENTH_SEC * 0.78);
    }

    // Crisp underground offbeat open hat + shakers + low toms
    if (stepInBeat === 2) triggerHat(t, "open", 0.75, 0.2);
    else if (stepInBar % 2 === 1) triggerHat(t, "closed", 0.55, stepInBar % 4 === 1 ? -0.4 : 0.4);

    const tom = TOM_PATTERN[stepInBar];
    if (tom) triggerTom(t, tom.pitch, tom.vel * 0.8, tom.pan);

    // Menacing low TB-303 acid line bubbling in the garage
    const acidStep = (barIndex % 4 < 2 ? ACID_RIFF_A : ACID_RIFF_B)[stepInBar];
    if (acidStep) {
      triggerAcid(t, acidStep.n, acidStep.a, acidStep.s, 0.62, acidStep.a ? 0.38 : -0.38);
    }

    // Dark atmospheric stab on bar 0 & 4
    if (stepInBar === 0 && barIndex % 4 === 0) {
      triggerDarkStab(t, DARK_STAB_NOTES[barIndex % DARK_STAB_NOTES.length], 0.7);
    }
  }

  function scheduleStep(stepIndex, t) {
    const totalSteps = TOTAL_BARS * STEPS_PER_BAR;
    const wrapped = stepIndex % totalSteps;
    const barIndex = Math.floor(wrapped / STEPS_PER_BAR);
    const stepInBar = wrapped % STEPS_PER_BAR;
    const stepInBeat = stepInBar % STEPS_PER_BEAT;

    if (mode === "menu" || mode === "paused" || mode === "finished") {
      scheduleMenuStep(wrapped, t);
      return;
    }

    // Countdown: heavy stomping triplet march + rising industrial siren into the DROP!
    if (mode === "countdown") {
      const prog = (stepInBar % 8) / 8;
      if (stepInBeat === 0) {
        triggerKick(t, 0.96);
        triggerBass(t + TRIPLET_SEC, BASS_ROOT_FS1, 0.85 + prog * 0.15, TRIPLET_SEC * 0.84);
        triggerBass(t + TRIPLET_SEC * 2, BASS_ROOT_FS1, 0.96, TRIPLET_SEC * 0.84);
      }
      if (stepInBar === 0) triggerDarkStab(t, DARK_STAB_NOTES[0], 0.38);
      if (stepInBar % 2 === 0) triggerRiserStep(t, 0.4 + prog * 0.6);
      return;
    }

    const sec = getPsytranceSection(barIndex);
    const energy = sec.intensity;
    const rootMidi = BASS_BAR_NOTES[sec.localBar % BASS_BAR_NOTES.length];

    if (sec.dropCrash && stepInBar === 0) {
      triggerDropCrash(t);
    }

    // Crushing 4-on-the-floor F#1 kick + aggressive double-kick fills
    if (sec.kick && stepInBeat === 0) {
      triggerKick(t, 1.0);
    } else if (sec.kick && sec.localBar % 8 === 7 && (stepInBar === 14 || stepInBar === 15)) {
      triggerKick(t, stepInBar === 14 ? 0.78 : 0.95);
    }

    // Heavy distorted bass: rolling 16ths (K-b-b-b) OR stomping triplet march!
    if (sec.bass) {
      if (sec.tripletBass) {
        if (stepInBeat === 0) {
          const oct = sec.localBar % 4 === 3 && stepInBar === 12 ? 12 : 0;
          triggerBass(t + TRIPLET_SEC, rootMidi, 0.9, TRIPLET_SEC * 0.84);
          triggerBass(t + TRIPLET_SEC * 2, rootMidi + oct, 1.0, TRIPLET_SEC * 0.84);
        }
      } else if (stepInBeat !== 0) {
        const oct = sec.name === "peak" && sec.localBar % 2 === 1 && stepInBar === 15 ? 12 : 0;
        const vel = BASS_STEP_VEL[stepInBeat] * (0.94 + (energy - 0.5) * 0.12);
        triggerBass(
          t + BASS_STEP_NUDGE[stepInBeat],
          rootMidi + oct,
          clamp(vel, 0.68, 1.0),
          SIXTEENTH_SEC * 0.8,
        );
      }
    }

    // Relentless dancefloor percussion: 16th shakers, offbeat open hat, driving ride, heavy toms!
    if (sec.hats) {
      const shakerVel = [0.45, 0.7, 1.0, 0.82][stepInBeat];
      triggerHat(t, "closed", shakerVel, stepInBar % 2 === 0 ? -0.35 : 0.35);
    }
    if (sec.openHat && stepInBeat === 2) {
      triggerHat(t, "open", 1.0, 0.18);
    }
    if (sec.ride && (stepInBeat === 2 || (sec.name === "peak" && stepInBeat === 0))) {
      triggerHat(t, "ride", stepInBeat === 2 ? 0.92 : 0.55, -0.2);
    }
    if (sec.tom) {
      const tom = TOM_PATTERN[stepInBar];
      if (tom) triggerTom(t, tom.pitch, tom.vel, tom.pan);
    }

    // Heavy industrial clap/snare on 2 & 4 + accelerating build roll
    if (sec.name === "build" && sec.localBar >= 11) {
      const rollDiv = sec.localBar >= 14 ? 1 : sec.localBar >= 12 ? 2 : 4;
      if (stepInBar % rollDiv === 0) {
        const buildProg = ((sec.localBar - 11) * 16 + stepInBar) / 80;
        triggerClap(t, 0.48 + buildProg * 0.72);
      }
    } else if (sec.clap && (stepInBar === 4 || stepInBar === 12)) {
      triggerClap(t, 0.96);
    }

    // Dark industrial BRAAM stab on phrase drops
    if (sec.stab && stepInBar === 0) {
      triggerDarkStab(t, DARK_STAB_NOTES[barIndex % DARK_STAB_NOTES.length], 0.58);
    }

    // Screaming low-register TB-303 acid line
    if (sec.acid) {
      const riff = barIndex % 8 < 4 ? ACID_RIFF_A : ACID_RIFF_B;
      const step = riff[stepInBar];
      if (step) {
        const oct = sec.name === "peak" && sec.localBar >= 12 && step.a ? 12 : 0;
        triggerAcid(t, step.n + oct, step.a, step.s, energy, step.a ? 0.42 : -0.42);
      }
    }

    // Aggressive FM metallic call-and-response grid
    if (sec.fm) {
      const grid = barIndex % 4 < 2 ? FM_GRID_A : FM_GRID_B;
      const fm = grid[stepInBar];
      if (fm) {
        triggerFmStab(t, fm.n, fm.ratio, stepInBar % 2 === 0 ? -0.62 : 0.62, energy);
      }
    }

    // Dark pulsing rhythmic synth texture (replaces cheesy high-pitched melody!)
    if (sec.arp && stepInBar % 2 === 1) {
      const pulseNote = [42, 42, 43, 42, 49, 42, 45, 43][Math.floor(stepInBar / 2)];
      triggerDarkPulse(t, pulseNote + 12, energy, ((stepInBar % 4) - 1.5) * 0.45);
    }

    // Noise + industrial siren risers
    if (sec.riser) {
      const span = sec.name === "build" ? 7 * 16 : 2 * 16;
      const localOffset =
        sec.name === "build"
          ? (sec.localBar - 9) * 16 + stepInBar
          : (sec.localBar % 2) * 16 + stepInBar;
      triggerRiserStep(t, clamp(localOffset / span, 0, 1));
    }
  }

  function schedulerTick() {
    if (!initialized || !ctx || ctx.state !== "running" || !enabled || muted) return;
    const now = ctx.currentTime;
    if (nextNoteTime < now - 0.15) {
      nextNoteTime = now + 0.03;
    }
    while (nextNoteTime < now + SCHEDULE_AHEAD_SEC) {
      scheduleStep(currentStep, nextNoteTime);
      nextNoteTime += SIXTEENTH_SEC;
      currentStep = (currentStep + 1) % (TOTAL_BARS * STEPS_PER_BAR);
    }
  }

  function startScheduler() {
    if (timerId !== null) return;
    timerId = setInterval(schedulerTick, LOOKAHEAD_MS);
  }

  function stopScheduler() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function applyMixState(now) {
    if (!outputGain || !masterFilter || !tunnelSend) return;
    const active = enabled && !muted;
    if (!active) {
      outputGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    let gain = MUSIC_BASE_GAIN;
    let cutoff = 18500;
    let q = 0.75;

    if (mode === "menu") {
      // Sleek, dark, punchy garage pulse — heavy enough to hype you right away!
      gain = MUSIC_BASE_GAIN * 0.78;
      cutoff = 3800 + Math.sin(now * 0.4) * 900;
      q = 1.1;
    } else if (mode === "countdown") {
      gain = MUSIC_BASE_GAIN * 0.94;
      cutoff = 5600 + Math.sin(now * 2.2) * 1800;
      q = 1.4;
    } else if (mode === "paused") {
      gain = MUSIC_BASE_GAIN * 0.4;
      cutoff = 900;
      q = 0.9;
    } else if (mode === "finished") {
      gain = MUSIC_BASE_GAIN * 0.72;
      cutoff = 3600;
      q = 0.9;
    } else {
      gain = MUSIC_BASE_GAIN * (0.96 + lastEnergy * 0.12 + lastBoost * 0.12);
      cutoff = 9000 + lastEnergy * 7000 + lastBoost * 4000;
      q = 0.75 + lastBoost * 0.85;
    }

    outputGain.gain.setTargetAtTime(gain, now, mode === "racing" ? 0.05 : 0.1);
    masterFilter.frequency.setTargetAtTime(clamp(cutoff, 420, 19500), now, 0.09);
    masterFilter.Q.setTargetAtTime(q, now, 0.1);
    tunnelSend.gain.setTargetAtTime(mode === "racing" ? lastTunnel * 0.4 : 0.08, now, 0.08);
  }

  function ensureStarted() {
    if (!initialized) {
      if (!buildAudioGraph()) return;
    }
    startScheduler();
  }

  function update(car, uiState = null) {
    if (!enabled || muted) {
      if (initialized && ctx && outputGain) {
        outputGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      }
      return;
    }

    ensureStarted();
    if (!initialized || !ctx || ctx.state !== "running") return;

    const now = ctx.currentTime;
    const phase = uiState?.phase;
    const isFinished = Boolean(car?.finished) || phase === "finished";
    if (isFinished) mode = "finished";
    else if (phase === "paused") mode = "paused";
    else if (phase === "menu") mode = "menu";
    else if (phase === "countdown") mode = "countdown";
    else mode = "racing";

    // Entering a race slams straight into the heavy Peak Drop (Bar 48)!
    if (mode === "racing" && (prevMode === "menu" || prevMode === "countdown")) {
      currentStep = 48 * STEPS_PER_BAR;
      nextNoteTime = now + 0.015;
    } else if (mode === "countdown" && prevMode !== "countdown") {
      currentStep = 0;
      nextNoteTime = now + 0.015;
    }
    prevMode = mode;

    const speed = Number.isFinite(car?.speed) ? car.speed : 0;
    lastEnergy = clamp(speed / 90, 0.35, 1.0);
    const aeroX = car?.aeroMode === "X" ? 0.45 : 0;
    const ers = car?.isBoosting ? 0.75 : 0;
    lastBoost = clamp(aeroX + ers, 0, 1);
    lastTunnel = car?.trackSurface === "tunnel" ? 1 : 0;

    applyMixState(now);
  }

  function setEnabled(nextEnabled) {
    enabled = Boolean(nextEnabled);
    if (enabled && !muted) {
      ensureStarted();
      if (ctx) {
        nextNoteTime = ctx.currentTime + 0.03;
        applyMixState(ctx.currentTime);
      }
    } else if (ctx && outputGain) {
      outputGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    }
    return enabled;
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (ctx && outputGain) {
      if (muted) {
        outputGain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      } else if (enabled) {
        ensureStarted();
        nextNoteTime = ctx.currentTime + 0.03;
        applyMixState(ctx.currentTime);
      }
    }
  }

  function destroy() {
    stopScheduler();
    initialized = false;
    ctx = null;
    noiseBuf = null;
  }

  return {
    unlock: ensureStarted,
    update,
    setEnabled,
    setMuted,
    isEnabled: () => enabled,
    getMode: () => mode,
    destroy,
  };
}
