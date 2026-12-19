import { clamp } from "../../utils/math.js";

// 152 BPM F# Phrygian — High-octane, jumping rave Tech-Psy / Warehouse Psytrance
// Deeply interactive: beat-quantized event payoffs, live DJ menu feel, brake-tension -> corner-exit drops,
// slipstream tension, Aero X / ERS overdrive, and Final Lap rave climax!
const BPM = 152;
const STEPS_PER_BEAT = 4;
const BEATS_PER_BAR = 4;
const STEPS_PER_BAR = STEPS_PER_BEAT * BEATS_PER_BAR;
const TOTAL_BARS = 64;
const BEAT_SEC = 60 / BPM; // ~0.3947s
const SIXTEENTH_SEC = BEAT_SEC / STEPS_PER_BEAT; // ~0.0987s
const TRIPLET_SEC = BEAT_SEC / 3; // ~0.1316s
const DOTTED_EIGHTH_SEC = SIXTEENTH_SEC * 3; // ~0.2961s
const LOOKAHEAD_MS = 20;
const SCHEDULE_AHEAD_SEC = 0.13;
const MUSIC_BASE_GAIN = 0.82;

function mtof(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Base root F#1 = 30 (46.25 Hz); shifts per circuit (Aurora = F#, Port Meridian = G)
const BASE_ROOT_FS1 = 30;
const BASS_BAR_OFFSETS = [
  0,
  0,
  0,
  0, // F#1 (relentless hypnotic jump!)
  0,
  0,
  1,
  0, // bII Phrygian snap -> root
  0,
  0,
  0,
  0,
  -2,
  -2,
  1,
  0, // bVII -> bII -> root turnaround
];

// Bouncy rave bass pocket (K - b1 - B2! - b3): extra punch on step 2 (the offbeat "&"!)
// Makes the whole track bounce "UNCE-da-UNCE-da!" so you want to jump!
const BASS_STEP_VEL = [0, 0.78, 1.05, 0.9];
const BASS_STEP_NUDGE = [0, 0.006, 0.001, 0];

// Heavy, badass 90s warehouse Hoover / Rave Stab riff (offsets from root + 12 = F#2–F#3)
// Syncopated 3-3-2 jump rhythm — NOT a childish melody, pure rave adrenaline!
const RAVE_STAB_A = [
  { o: 0, len: 2, accent: true },
  null,
  null,
  { o: 0, len: 2, accent: false },
  null,
  null,
  { o: 3, len: 2, accent: true }, // dark minor 3rd jump!
  null,
  null,
  null,
  { o: 1, len: 2, accent: true }, // Phrygian bII bite!
  null,
  null,
  { o: 0, len: 2, accent: false },
  null,
  { o: 7, len: 1, accent: true }, // fifth pickup!
];

const RAVE_STAB_B = [
  { o: 0, len: 2, accent: true },
  null,
  { o: 12, len: 1, accent: true }, // octave whip!
  null,
  null,
  { o: 3, len: 2, accent: false },
  null,
  null,
  { o: 7, len: 2, accent: true },
  null,
  null,
  { o: 1, len: 2, accent: true }, // menacing bII!
  null,
  { o: 0, len: 2, accent: false },
  null,
  null,
];

// Screaming low-register TB-303 Acid Riff offsets from root + 12
const ACID_RIFF_A = [
  { o: 0, a: true, s: false },
  null,
  { o: 0, a: false, s: false },
  { o: 1, a: true, s: true },
  null,
  { o: 0, a: false, s: false },
  { o: 7, a: true, s: false },
  null,
  { o: 0, a: false, s: false },
  null,
  { o: 12, a: true, s: false },
  null,
  { o: 3, a: false, s: true },
  { o: 1, a: true, s: false },
  { o: 0, a: false, s: false },
  null,
];

const ACID_RIFF_B = [
  { o: 0, a: true, s: false },
  { o: 12, a: true, s: false },
  null,
  { o: 0, a: false, s: false },
  null,
  { o: 1, a: true, s: true },
  null,
  { o: 7, a: true, s: false },
  { o: 0, a: false, s: false },
  null,
  { o: -2, a: true, s: false },
  null,
  { o: 1, a: true, s: true },
  null,
  { o: 0, a: true, s: false },
  { o: 12, a: false, s: false },
];

// Industrial FM call-and-response pockets
const FM_GRID = [
  null,
  null,
  null,
  { o: 7, ratio: 3.0 },
  null,
  null,
  { o: 1, ratio: 2.41 },
  null,
  null,
  null,
  null,
  { o: 12, ratio: 4.0 },
  null,
  null,
  { o: 7, ratio: 3.5 },
  null,
];

// Punchy rave low-tom bounce
const TOM_PATTERN = [
  null,
  null,
  null,
  { pitch: 118, pan: -0.44, vel: 0.85 },
  null,
  null,
  { pitch: 88, pan: 0.44, vel: 0.94 },
  null,
  null,
  { pitch: 132, pan: -0.35, vel: 0.68 },
  { pitch: 98, pan: 0.48, vel: 0.88 },
  null,
  null,
  null,
  { pitch: 108, pan: -0.46, vel: 0.96 },
  { pitch: 84, pan: 0.38, vel: 0.82 },
];

// Metallic rave cowbell / rimshot syncopation (instant head-nod bounce!)
const COWBELL_STEPS = [0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 1, 0];

// Dark industrial power-chord voicings (offsets from root + 12)
const DARK_STAB_OFFSETS = [
  [0, 7, 12],
  [0, 7, 13],
  [-2, 5, 10],
  [1, 8, 13],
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
      ride: localBar >= 12,
      cowbell: localBar >= 8,
      clap: localBar >= 8,
      tom: true,
      fm: localBar >= 4,
      acid: localBar >= 8,
      stab: localBar >= 4,
      arp: false,
      riser: localBar >= 14,
      dropCrash: localBar === 0,
      intensity: 0.74 + (localBar / 16) * 0.2,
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
      ride: localBar >= 4,
      cowbell: true,
      clap: true,
      tom: true,
      fm: true,
      acid: true,
      stab: true,
      arp: false,
      riser: localBar === 15,
      dropCrash: localBar === 0,
      intensity: 0.95 + (localBar / 16) * 0.05,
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
      cowbell: inBuild && !isDropBreath,
      clap: inBuild,
      tom: !isDropBreath,
      fm: !isDropBreath,
      acid: localBar >= 4 && !isDropBreath,
      stab: !isDropBreath,
      arp: true,
      riser: localBar >= 9,
      dropCrash: false,
      intensity: inBuild ? 0.78 + ((localBar - 8) / 8) * 0.22 : 0.65,
    };
  }
  return {
    name: "peak",
    bar,
    localBar,
    kick: true,
    bass: true,
    tripletBass: localBar >= 8,
    hats: true,
    openHat: true,
    ride: true,
    cowbell: true,
    clap: true,
    tom: true,
    fm: true,
    acid: true,
    stab: true,
    arp: true,
    riser: localBar >= 14,
    dropCrash: localBar === 0 || localBar === 8,
    intensity: 1.0,
  };
}

/**
 * Pure Web Audio API procedural 152 BPM interactive jumping rave Tech-Psy engine.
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
  let brakeHighpass = null;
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

  // Live telemetry state
  let lastEnergy = 0.65;
  let lastBoost = 0;
  let lastTunnel = 0;
  let lastAeroX = 0;
  let lastOvertakeReady = 0;
  let lastBraking = false;
  let brakeTension = 0; // builds while braking into corners, snaps into a DROP on release!

  // Dynamic beat-synced interactive state
  let keyTranspose = 0; // Aurora = 0 (F#), Port Meridian = +1 (G)
  let teamBiteOffset = 0;
  let teamDetuneBoost = 0;
  let hypeBoost = 0;
  let menuPulse = 0;
  let impactDip = 0;
  let finalLapMode = false;
  let lastEventDecayTime = 0;
  let pendingQuantizedEvents = []; // beat-locked musical payoffs!

  function currentRoot() {
    return BASE_ROOT_FS1 + keyTranspose;
  }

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

    softClipCurve = createWaveshaperCurve(2.1);
    hardClipCurve = createWaveshaperCurve(3.6);

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -7;
    compressor.knee.value = 8;
    compressor.ratio.value = 3.6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.095;
    compressor.connect(ctx.destination);

    outputGain = ctx.createGain();
    outputGain.gain.value = enabled && !muted ? MUSIC_BASE_GAIN * 0.82 : 0;
    outputGain.connect(compressor);

    masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.value = 5400;
    masterFilter.Q.value = 0.85;
    masterFilter.connect(outputGain);

    // DJ-style highpass filter that sweeps up while braking into corners, then SLAMS down on exit!
    brakeHighpass = ctx.createBiquadFilter();
    brakeHighpass.type = "highpass";
    brakeHighpass.frequency.value = 28;
    brakeHighpass.Q.value = 1.6;
    brakeHighpass.connect(masterFilter);

    const kickShaper = ctx.createWaveShaper();
    kickShaper.curve = softClipCurve;
    kickShaper.oversample = "none";
    kickBus = ctx.createGain();
    kickBus.gain.value = 1.18;
    kickBus.connect(kickShaper);
    kickShaper.connect(brakeHighpass);

    const bassHp = ctx.createBiquadFilter();
    bassHp.type = "highpass";
    bassHp.frequency.value = 35;
    bassBus = ctx.createGain();
    bassBus.gain.value = 1.1;
    bassBus.connect(bassHp);
    bassHp.connect(brakeHighpass);

    synthSidechain = ctx.createGain();
    synthSidechain.gain.value = 1.0;
    synthSidechain.connect(brakeHighpass);

    delaySend = ctx.createGain();
    delaySend.gain.value = 0.44;
    const delayHp = ctx.createBiquadFilter();
    delayHp.type = "highpass";
    delayHp.frequency.value = 320;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = "lowpass";
    delayLp.frequency.value = 4400;
    const delayL = ctx.createDelay(1.0);
    delayL.delayTime.value = DOTTED_EIGHTH_SEC;
    const delayR = ctx.createDelay(1.0);
    delayR.delayTime.value = DOTTED_EIGHTH_SEC;
    const fbL = ctx.createGain();
    fbL.gain.value = 0.46;
    const fbR = ctx.createGain();
    fbR.gain.value = 0.44;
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

    tunnelSend = ctx.createGain();
    tunnelSend.gain.value = 0;
    const tunDelay = ctx.createDelay(0.4);
    tunDelay.delayTime.value = 0.082;
    const tunFb = ctx.createGain();
    tunFb.gain.value = 0.46;
    const tunLp = ctx.createBiquadFilter();
    tunLp.type = "lowpass";
    tunLp.frequency.value = 1950;
    tunnelSend.connect(tunDelay);
    tunDelay.connect(tunFb);
    tunFb.connect(tunDelay);
    tunDelay.connect(tunLp);
    tunLp.connect(outputGain);

    initialized = true;
    nextNoteTime = ctx.currentTime + 0.04;
    lastEventDecayTime = ctx.currentTime;
    return true;
  }

  // Deep chest-bouncing rave sidechain pump tied to every kick!
  function triggerSidechain(t, depth = 0.16) {
    if (!synthSidechain) return;
    synthSidechain.gain.cancelScheduledValues(t);
    synthSidechain.gain.setValueAtTime(depth, t);
    synthSidechain.gain.exponentialRampToValueAtTime(1.0, t + 0.105);
  }

  function triggerKick(t, gainScale = 1.0) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(104, t + 0.011);
    osc.frequency.exponentialRampToValueAtTime(mtof(currentRoot()), t + 0.076);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1.0 * gainScale, t + 0.002);
    g.gain.setValueAtTime(0.94 * gainScale, t + 0.044);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.112);

    osc.connect(g);
    g.connect(kickBus);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.12);

    const snap = ctx.createOscillator();
    snap.type = "triangle";
    snap.frequency.setValueAtTime(1040, t);
    snap.frequency.exponentialRampToValueAtTime(175, t + 0.01);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.42 * gainScale, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
    snap.connect(sg);
    sg.connect(kickBus);
    snap.onended = () => {
      snap.disconnect();
      sg.disconnect();
    };
    snap.start(t);
    snap.stop(t + 0.014);

    const click = ctx.createBufferSource();
    click.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 4200;
    bp.Q.value = 1.4;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.32 * gainScale, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
    click.connect(bp);
    bp.connect(cg);
    cg.connect(kickBus);
    click.onended = () => {
      click.disconnect();
      bp.disconnect();
      cg.disconnect();
    };
    click.start(t, Math.random() * 0.4, 0.018);

    triggerSidechain(t, mode === "menu" ? 0.3 : 0.16);
  }

  function triggerBass(t, midiNote, velocity = 0.94, durSec = SIXTEENTH_SEC * 0.8) {
    const freq = mtof(midiNote);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);

    const peakCutoff = clamp(
      2600 + velocity * 2050 + lastBoost * 1300 + hypeBoost * 1200 + teamBiteOffset,
      1200,
      7600,
    );
    const lp1 = ctx.createBiquadFilter();
    lp1.type = "lowpass";
    lp1.Q.value = 3.2;
    lp1.frequency.setValueAtTime(peakCutoff, t);
    lp1.frequency.exponentialRampToValueAtTime(145, t + Math.min(0.042, durSec * 0.56));

    const lp2 = ctx.createBiquadFilter();
    lp2.type = "lowpass";
    lp2.Q.value = 1.5;
    lp2.frequency.setValueAtTime(peakCutoff * 1.1, t);
    lp2.frequency.exponentialRampToValueAtTime(160, t + Math.min(0.046, durSec * 0.62));

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.74 * velocity, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);

    osc.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(g);
    g.connect(bassBus);

    const midHp = ctx.createBiquadFilter();
    midHp.type = "highpass";
    midHp.frequency.value = 285;
    const midDrive = ctx.createWaveShaper();
    midDrive.curve = hardClipCurve;
    const midG = ctx.createGain();
    midG.gain.value = 0.34;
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

  /**
   * Thick, badass 90s warehouse Hoover / Rave Stab (detuned saw stack + subtle sub + resonant bite!)
   * Gives massive jumping club energy without any childish sing-song melody!
   */
  function triggerHooverStab(t, midiNote, steps = 2, accent = true, energy = 1.0, pan = 0) {
    const freq = mtof(midiNote);
    const dur = SIXTEENTH_SEC * steps * 0.88;
    const detuneSpread = 16 + teamDetuneBoost + lastBoost * 8;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = accent ? 4.2 : 2.6;
    const fPeak = clamp(
      2400 + energy * 2400 + lastBoost * 2200 + hypeBoost * 1800 + teamBiteOffset,
      1100,
      9600,
    );
    lp.frequency.setValueAtTime(fPeak, t);
    lp.frequency.exponentialRampToValueAtTime(340, t + dur);

    const drive = ctx.createWaveShaper();
    drive.curve = softClipCurve;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime((accent ? 0.2 : 0.14) * (0.82 + energy * 0.24), t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03);

    const p = createPanner(pan);
    lp.connect(drive);
    drive.connect(env);
    env.connect(p);
    p.connect(synthSidechain);
    p.connect(delaySend);
    p.connect(tunnelSend);

    const oscs = [];
    for (const [det, mul] of [
      [-detuneSpread, 1],
      [0, 1],
      [detuneSpread, 1],
      [-detuneSpread * 0.5, 2], // fierce upper rave octave edge!
    ]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq * mul * (accent ? 1.03 : 1.0), t);
      if (accent) {
        osc.frequency.exponentialRampToValueAtTime(freq * mul, t + 0.025);
      }
      osc.detune.value = det;
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.05);
      oscs.push(osc);
    }

    oscs[0].onended = () => {
      for (const osc of oscs) osc.disconnect();
      lp.disconnect();
      drive.disconnect();
      env.disconnect();
      p.disconnect();
    };
  }

  function triggerHat(t, kind = "closed", velocity = 0.72, pan = 0) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();

    let dur = 0.022;
    let baseVol = 0.125;
    if (kind === "open") {
      filter.type = "highpass";
      filter.frequency.value = 6400;
      filter.Q.value = 1.3;
      dur = 0.135;
      baseVol = 0.23;
    } else if (kind === "ride") {
      filter.type = "bandpass";
      filter.frequency.value = 8400 + (finalLapMode ? 1200 : 0);
      filter.Q.value = 2.8;
      dur = 0.092;
      baseVol = 0.18;
    } else {
      filter.type = "bandpass";
      filter.frequency.value = 10800;
      filter.Q.value = 1.8;
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(baseVol * velocity, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const p = createPanner(pan);
    src.connect(filter);
    filter.connect(g);
    g.connect(p);
    p.connect(brakeHighpass);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
      p.disconnect();
    };
    src.start(t, Math.random() * 0.4, dur + 0.01);
  }

  // Crisp metallic rave cowbell / rimshot for irresistible offbeat bounce!
  function triggerCowbell(t, velocity = 0.8, pan = 0) {
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = "square";
    oscB.type = "square";
    oscA.frequency.value = 545;
    oscB.frequency.value = 812;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1150;
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11 * velocity, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.068);

    const p = createPanner(pan);
    oscA.connect(bp);
    oscB.connect(bp);
    bp.connect(g);
    g.connect(p);
    p.connect(synthSidechain);
    p.connect(delaySend);
    oscA.onended = () => {
      oscA.disconnect();
      oscB.disconnect();
      bp.disconnect();
      g.disconnect();
      p.disconnect();
    };
    oscA.start(t);
    oscB.start(t);
    oscA.stop(t + 0.075);
    oscB.stop(t + 0.075);
  }

  function triggerTom(t, pitch = 98, velocity = 0.85, pan = 0) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(pitch * 1.85, t);
    osc.frequency.exponentialRampToValueAtTime(pitch, t + 0.028);

    const drive = ctx.createWaveShaper();
    drive.curve = softClipCurve;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.27 * velocity, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

    const p = createPanner(pan);
    osc.connect(drive);
    drive.connect(g);
    g.connect(p);
    p.connect(brakeHighpass);
    osc.onended = () => {
      osc.disconnect();
      drive.disconnect();
      g.disconnect();
      p.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.12);
  }

  function triggerClap(t, velocity = 0.96) {
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(225, t);
    body.frequency.exponentialRampToValueAtTime(98, t + 0.05);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.32 * velocity, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    body.connect(bg);
    bg.connect(brakeHighpass);
    body.onended = () => {
      body.disconnect();
      bg.disconnect();
    };
    body.start(t);
    body.stop(t + 0.065);

    for (const [offset, gainMul] of [
      [0, 0.72],
      [0.008, 0.62],
      [0.018, 1.0],
    ]) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1720;
      bp.Q.value = 1.25;
      const g = ctx.createGain();
      const start = t + offset;
      const dur = offset > 0.015 ? 0.12 : 0.022;
      g.gain.setValueAtTime(0.22 * velocity * gainMul, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(brakeHighpass);
      if (offset > 0.015) g.connect(delaySend);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        g.disconnect();
      };
      src.start(start, Math.random() * 0.35, dur + 0.01);
    }
  }

  function triggerAcid(t, midiNote, accented = false, slide = false, energy = 0.95, pan = 0) {
    const freq = mtof(midiNote);
    const osc = ctx.createOscillator();
    osc.type = accented ? "sawtooth" : "square";
    osc.frequency.setValueAtTime(freq, t);
    if (slide) {
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t + SIXTEENTH_SEC * 0.8);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = clamp((accented ? 13.8 : 9.2) + lastBoost * 2.4 + hypeBoost * 2.0, 6, 19);
    const fStart = clamp(
      (accented ? 3200 : 1750) +
        energy * 1850 +
        lastBoost * 1550 +
        hypeBoost * 1650 +
        teamBiteOffset,
      540,
      8800,
    );
    filter.frequency.setValueAtTime(fStart, t);
    filter.frequency.exponentialRampToValueAtTime(240, t + (accented ? 0.12 : 0.075));

    const drive = ctx.createWaveShaper();
    drive.curve = hardClipCurve;
    drive.oversample = "none";

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((accented ? 0.24 : 0.15) * (0.82 + energy * 0.26), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * (accented ? 1.24 : 0.86));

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
    osc.stop(t + SIXTEENTH_SEC * 1.32);
  }

  function triggerFmStab(t, midiNote, ratio = 3.0, pan = 0, energy = 0.95) {
    const f0 = mtof(midiNote);
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modG = ctx.createGain();

    car.type = "sawtooth";
    car.frequency.setValueAtTime(f0, t);
    car.frequency.exponentialRampToValueAtTime(f0 * 0.62, t + 0.095);

    mod.type = "sine";
    mod.frequency.setValueAtTime(f0 * ratio, t);
    modG.gain.setValueAtTime(f0 * (3.4 + lastBoost * 1.5 + hypeBoost * 1.2), t);
    modG.gain.exponentialRampToValueAtTime(f0 * 0.18, t + 0.085);

    const drive = ctx.createWaveShaper();
    drive.curve = hardClipCurve;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 6.5;
    const sweepUp = energy + lastBoost + hypeBoost > 1.3;
    bp.frequency.setValueAtTime(sweepUp ? 390 : 3700, t);
    bp.frequency.exponentialRampToValueAtTime(sweepUp ? 3900 : 410, t + 0.095);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24 * (0.78 + energy * 0.28), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 1.05);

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
    car.stop(t + SIXTEENTH_SEC * 1.12);
    mod.stop(t + SIXTEENTH_SEC * 1.12);
  }

  function triggerLaserSweep(t, startHz, endHz, dur = 0.14, pan = 0, vol = 0.17) {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), t + dur);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(startHz * 0.65, t);
    bp.frequency.exponentialRampToValueAtTime(Math.max(120, endHz * 1.4), t + dur);
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const p = createPanner(pan);
    osc.connect(bp);
    bp.connect(g);
    g.connect(p);
    p.connect(delaySend);
    p.connect(masterFilter);
    osc.onended = () => {
      osc.disconnect();
      bp.disconnect();
      g.disconnect();
      p.disconnect();
    };
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function triggerDarkStab(t, chordMidis, durSec = 0.52, gainScale = 1.0) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 3.2;
    lp.frequency.setValueAtTime(2600 + lastBoost * 1600 + hypeBoost * 1600, t);
    lp.frequency.exponentialRampToValueAtTime(280, t + durSec);

    const drive = ctx.createWaveShaper();
    drive.curve = softClipCurve;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * gainScale, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);

    lp.connect(drive);
    drive.connect(g);
    g.connect(synthSidechain);
    g.connect(delaySend);
    g.connect(tunnelSend);

    const oscs = [];
    for (const midi of chordMidis) {
      for (const detune of [-12, 12]) {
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

  function triggerSubImpact(t, vol = 0.46, dur = 0.5) {
    const boom = ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(128, t);
    boom.frequency.exponentialRampToValueAtTime(34, t + dur);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(vol, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
    boom.connect(bg);
    bg.connect(masterFilter);
    boom.onended = () => {
      boom.disconnect();
      bg.disconnect();
    };
    boom.start(t);
    boom.stop(t + dur + 0.06);
  }

  function triggerDropCrash(t, vol = 0.34) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(4200, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    src.connect(hp);
    hp.connect(g);
    g.connect(synthSidechain);
    src.onended = () => {
      src.disconnect();
      hp.disconnect();
      g.disconnect();
    };
    src.start(t, 0, 1.0);
    triggerSubImpact(t, 0.44, 0.5);
  }

  function triggerRiserStep(t, progress01) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(420 + progress01 * 6400, t);
    bp.Q.value = 3.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055 + progress01 * 0.17, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 1.12);
    src.connect(bp);
    bp.connect(g);
    g.connect(masterFilter);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
    };
    src.start(t, Math.random() * 0.3, SIXTEENTH_SEC * 1.18);

    if (progress01 > 0.25) {
      const s = ctx.createOscillator();
      s.type = "sawtooth";
      const f = 195 + progress01 * 880;
      s.frequency.setValueAtTime(f, t);
      s.frequency.exponentialRampToValueAtTime(f * 1.11, t + SIXTEENTH_SEC);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.065 * progress01, t);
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
   * Beat-locked payoff consumer: fires queued event accents RIGHT on the next 16th groove step!
   * Makes interactions feel seamlessly embedded INSIDE the music instead of random UI beeps!
   */
  function flushQuantizedEvents(t) {
    if (pendingQuantizedEvents.length === 0) return;
    const root = currentRoot() + 12;
    const batch = pendingQuantizedEvents.splice(0, pendingQuantizedEvents.length);

    for (const ev of batch) {
      if (ev.kind === "menu_tab") {
        triggerClap(t, 0.85);
        triggerHooverStab(t, root + 7, 2, true, 0.95, 0.25);
      } else if (ev.kind === "menu_confirm") {
        triggerAcid(t, root + 12, true, true, 1.0, 0);
        triggerHooverStab(t, root, 2, true, 1.0, 0);
      } else if (ev.kind === "team_switch") {
        triggerAcid(t, root, true, true, 1.0, -0.35);
        triggerAcid(t + SIXTEENTH_SEC * 0.5, root + 12, true, false, 1.0, 0.35);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[1].map((o) => root + o),
          0.38,
          1.1,
        );
      } else if (ev.kind === "track_switch") {
        triggerDropCrash(t, 0.36);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          0.55,
          1.3,
        );
      } else if (ev.kind === "overtake") {
        triggerDropCrash(t, 0.28);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[3].map((o) => root + o),
          0.48,
          1.35,
        );
        triggerHooverStab(t, root + 12, 3, true, 1.2, 0);
      } else if (ev.kind === "apex_x") {
        triggerFmStab(t, root + 12, 3.5, -0.5, 1.1);
        triggerHooverStab(t, root + 7, 2, true, 1.15, 0.5);
      } else if (ev.kind === "corner_exit_drop") {
        triggerSubImpact(t, 0.4, 0.3);
        triggerHooverStab(t, root, 2, true, 1.15, 0);
      } else if (ev.kind === "lap") {
        triggerDropCrash(t, 0.36);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[1].map((o) => root + o),
          0.6,
          1.3,
        );
      } else if (ev.kind === "final_lap") {
        triggerDropCrash(t, 0.44);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o + 12),
          0.7,
          1.4,
        );
      } else if (ev.kind === "launch_perfect") {
        triggerDropCrash(t, 0.42);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          0.65,
          1.4,
        );
      }
    }
  }

  /**
   * Direct entry point for menu interactions & race events.
   * Pairs an instant micro-response (feel snappy!) with a beat-quantized musical payoff!
   */
  function triggerEvent(kind, meta = null) {
    if (!enabled || muted) return;
    if (!initialized || !ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const root = currentRoot() + 12;

    if (kind === "track_switch") {
      keyTranspose = meta === "port-meridian" ? 1 : 0;
      menuPulse = 1.0;
      hypeBoost = Math.min(1.5, hypeBoost + 0.75);
      triggerLaserSweep(t, 2800, 180, 0.14, 0, 0.16);
      pendingQuantizedEvents.push({ kind });
      return;
    }

    if (kind === "team_switch") {
      const str = String(meta || "");
      let h = 0;
      for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
      teamBiteOffset = (Math.abs(h) % 9) * 110 - 330;
      teamDetuneBoost = (Math.abs(h) % 5) * 4;
      menuPulse = 1.0;
      hypeBoost = Math.min(1.4, hypeBoost + 0.45);
      pendingQuantizedEvents.push({ kind });
      return;
    }

    switch (kind) {
      case "menu_move":
        // Live DJ controller touch: opens filter & ticks hi-hat softly instead of harsh beep!
        menuPulse = Math.max(menuPulse, 0.42);
        triggerHat(t, "closed", 0.55, (Math.random() - 0.5) * 0.7);
        break;
      case "menu_tab":
        menuPulse = Math.max(menuPulse, 0.9);
        hypeBoost = Math.min(1.3, hypeBoost + 0.35);
        pendingQuantizedEvents.push({ kind });
        break;
      case "menu_confirm":
        menuPulse = 1.0;
        hypeBoost = Math.min(1.4, hypeBoost + 0.45);
        pendingQuantizedEvents.push({ kind });
        break;
      case "menu_back":
        menuPulse = Math.max(menuPulse, 0.58);
        triggerLaserSweep(t, 2400, 260, 0.12, -0.25, 0.14);
        break;
      case "menu_start":
        menuPulse = 1.0;
        hypeBoost = 1.3;
        triggerLaserSweep(t, 200, 4200, 0.36, 0, 0.24);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          0.42,
          1.25,
        );
        break;
      case "launch_perfect":
        hypeBoost = 1.5;
        pendingQuantizedEvents.push({ kind });
        break;
      case "launch_bogged":
        impactDip = 0.95;
        triggerLaserSweep(t, 640, 85, 0.22, 0, 0.2);
        break;
      case "overtake":
        hypeBoost = Math.min(1.5, hypeBoost + 0.95);
        triggerLaserSweep(t, 380, 3600, 0.14, 0.4, 0.18);
        pendingQuantizedEvents.push({ kind });
        break;
      case "apex_x":
        hypeBoost = Math.min(1.5, hypeBoost + 0.85);
        pendingQuantizedEvents.push({ kind });
        break;
      case "collision":
        impactDip = Math.max(impactDip, 0.88);
        triggerSubImpact(t, 0.44, 0.24);
        break;
      case "aero_x":
        hypeBoost = Math.min(1.5, hypeBoost + 0.38);
        triggerLaserSweep(t, 720, 2800, 0.08, 0, 0.11);
        break;
      case "aero_z":
        triggerLaserSweep(t, 1800, 420, 0.07, 0, 0.08);
        break;
      case "shift":
        hypeBoost = Math.min(1.5, hypeBoost + 0.16);
        break;
      case "lap":
        hypeBoost = Math.min(1.5, hypeBoost + 0.95);
        pendingQuantizedEvents.push({ kind });
        break;
      case "final_lap":
        finalLapMode = true;
        hypeBoost = 1.5;
        triggerLaserSweep(t, 300, 4400, 0.28, 0, 0.24);
        pendingQuantizedEvents.push({ kind });
        break;
      case "finish":
        finalLapMode = false;
        hypeBoost = 1.0;
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          1.25,
          1.35,
        );
        break;
      default:
        break;
    }
  }

  /**
   * Jumping, pumping 152 BPM underground rave menu groove!
   */
  function scheduleMenuStep(stepIndex, t) {
    const barIndex = Math.floor(stepIndex / STEPS_PER_BAR) % 8;
    const stepInBar = stepIndex % STEPS_PER_BAR;
    const stepInBeat = stepInBar % STEPS_PER_BEAT;
    const rootMidi = currentRoot() + BASS_BAR_OFFSETS[barIndex];

    if (stepInBeat === 0) triggerKick(t, 0.94 + menuPulse * 0.1);

    if (stepInBeat !== 0) {
      triggerBass(
        t + BASS_STEP_NUDGE[stepInBeat],
        rootMidi,
        BASS_STEP_VEL[stepInBeat] * 0.96,
        SIXTEENTH_SEC * 0.8,
      );
    }

    if (stepInBeat === 2) triggerHat(t, "open", 0.88 + menuPulse * 0.18, 0.22);
    else if (stepInBar % 2 === 1 || menuPulse > 0.4) {
      triggerHat(t, "closed", 0.6 + menuPulse * 0.28, stepInBar % 4 === 1 ? -0.4 : 0.4);
    }
    if (COWBELL_STEPS[stepInBar] && (barIndex % 4 >= 2 || menuPulse > 0.35)) {
      triggerCowbell(t, 0.55 + menuPulse * 0.35, stepInBar % 2 === 0 ? -0.35 : 0.35);
    }

    const tom = TOM_PATTERN[stepInBar];
    if (tom) triggerTom(t, tom.pitch, tom.vel * (0.86 + menuPulse * 0.2), tom.pan);

    const stab = (barIndex % 2 === 0 ? RAVE_STAB_A : RAVE_STAB_B)[stepInBar];
    if (stab && (barIndex % 4 >= 1 || menuPulse > 0.3)) {
      triggerHooverStab(
        t,
        currentRoot() + 12 + stab.o,
        stab.len,
        stab.accent,
        0.78 + menuPulse * 0.35,
        stepInBar % 2 === 0 ? -0.3 : 0.3,
      );
    }

    const acidStep = (barIndex % 4 < 2 ? ACID_RIFF_A : ACID_RIFF_B)[stepInBar];
    if (acidStep) {
      const oct = menuPulse > 0.72 && acidStep.a ? 12 : 0;
      triggerAcid(
        t,
        currentRoot() + 12 + acidStep.o + oct,
        acidStep.a,
        acidStep.s,
        0.76 + menuPulse * 0.35,
        acidStep.a ? 0.42 : -0.42,
      );
    }

    if (stepInBar === 0 && barIndex % 4 === 0) {
      const chord = DARK_STAB_OFFSETS[barIndex % DARK_STAB_OFFSETS.length].map(
        (o) => currentRoot() + 12 + o,
      );
      triggerDarkStab(t, chord, 0.62, 1.0 + menuPulse * 0.28);
    }
  }

  function scheduleStep(stepIndex, t) {
    const totalSteps = TOTAL_BARS * STEPS_PER_BAR;
    const wrapped = stepIndex % totalSteps;
    const barIndex = Math.floor(wrapped / STEPS_PER_BAR);
    const stepInBar = wrapped % STEPS_PER_BAR;
    const stepInBeat = stepInBar % STEPS_PER_BEAT;

    // Fire any queued event payoffs tightly on this exact groove step!
    flushQuantizedEvents(t);

    if (mode === "menu" || mode === "paused" || mode === "finished") {
      scheduleMenuStep(wrapped, t);
      return;
    }

    const baseRoot = currentRoot();

    // Countdown: jumping triplet march + escalating snare fill into the launch DROP!
    if (mode === "countdown") {
      const prog = (stepInBar % 8) / 8;
      if (stepInBeat === 0) {
        triggerKick(t, 1.0);
        triggerBass(t + TRIPLET_SEC, baseRoot, 0.9 + prog * 0.1, TRIPLET_SEC * 0.82);
        triggerBass(t + TRIPLET_SEC * 2, baseRoot, 1.0, TRIPLET_SEC * 0.82);
      }
      if (stepInBar === 0) {
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => baseRoot + 12 + o),
          0.36,
          1.2,
        );
      }
      if (stepInBar % 2 === 0) triggerRiserStep(t, 0.45 + prog * 0.55);
      return;
    }

    const sec = getPsytranceSection(barIndex);
    const energy = clamp(
      sec.intensity + (finalLapMode ? 0.22 : 0) + hypeBoost * 0.18 + lastEnergy * 0.12,
      0.55,
      1.4,
    );
    const rootMidi = baseRoot + BASS_BAR_OFFSETS[sec.localBar % BASS_BAR_OFFSETS.length];

    // 1-beat rave fill cut right before big 8-bar drops makes the JUMP hit 10x harder!
    const inMiniFillCut =
      sec.name !== "build" && sec.localBar % 8 === 7 && stepInBar >= 12 && !lastBraking;

    if (sec.dropCrash && stepInBar === 0) {
      triggerDropCrash(t);
    }

    // Crushing 152 BPM kick (pauses briefly on the 1-beat mini-fill cut!)
    if (sec.kick && stepInBeat === 0 && !inMiniFillCut) {
      triggerKick(t, 1.0);
    }

    // Stutter snare/clap rave fill on mini-breaks!
    if (inMiniFillCut) {
      triggerClap(t, 0.65 + (stepInBar - 12) * 0.12);
      triggerRiserStep(t, 0.5 + (stepInBar - 12) * 0.16);
    }

    // Bouncy bass: rolling 16ths (with punchy offbeat step 2!) OR stomping triplet march!
    if (sec.bass && !inMiniFillCut) {
      if (sec.tripletBass) {
        if (stepInBeat === 0) {
          const oct = (sec.localBar % 4 === 3 || finalLapMode) && stepInBar === 12 ? 12 : 0;
          triggerBass(t + TRIPLET_SEC, rootMidi, 0.94, TRIPLET_SEC * 0.82);
          triggerBass(t + TRIPLET_SEC * 2, rootMidi + oct, 1.02, TRIPLET_SEC * 0.82);
        }
      } else if (stepInBeat !== 0) {
        const oct = (sec.name === "peak" || finalLapMode) && stepInBar === 15 ? 12 : 0;
        triggerBass(
          t + BASS_STEP_NUDGE[stepInBeat],
          rootMidi + oct,
          BASS_STEP_VEL[stepInBeat],
          SIXTEENTH_SEC * 0.8,
        );
      }
    }

    // Relentless jumping rave percussion (scales dynamically with speed, Aero X, Final Lap & Slipstream!)
    if (sec.hats && (lastEnergy > 0.35 || sec.name === "peak")) {
      const shakerVel = [0.46, 0.72, 1.0, 0.86][stepInBeat];
      triggerHat(t, "closed", shakerVel, stepInBar % 2 === 0 ? -0.35 : 0.35);
    }
    if (sec.openHat && stepInBeat === 2 && !inMiniFillCut) {
      triggerHat(t, "open", 1.0, 0.18);
    }
    const rideDouble = finalLapMode || lastAeroX > 0.5 || lastBoost > 0.45;
    if ((sec.ride || rideDouble) && (rideDouble ? stepInBar % 2 === 0 : stepInBeat === 2)) {
      triggerHat(t, "ride", stepInBeat === 2 ? 0.98 : 0.68, -0.22);
    }
    // Heartbeat slipstream tension tick when hunting a rival (< 1s behind)!
    if (lastOvertakeReady > 0.5 && stepInBeat === 3) {
      triggerCowbell(t, 0.75, 0.5);
    } else if ((sec.cowbell || finalLapMode) && COWBELL_STEPS[stepInBar]) {
      triggerCowbell(t, finalLapMode ? 0.92 : 0.72, stepInBar % 2 === 0 ? -0.38 : 0.38);
    }
    if (sec.tom && !inMiniFillCut) {
      const tom = TOM_PATTERN[stepInBar];
      if (tom) triggerTom(t, tom.pitch, tom.vel, tom.pan);
    }

    // Heavy clap on 2 & 4 + accelerating build snare roll
    if (sec.name === "build" && sec.localBar >= 11) {
      const rollDiv = sec.localBar >= 14 ? 1 : sec.localBar >= 12 ? 2 : 4;
      if (stepInBar % rollDiv === 0) {
        const buildProg = ((sec.localBar - 11) * 16 + stepInBar) / 80;
        triggerClap(t, 0.52 + buildProg * 0.72);
      }
    } else if (sec.clap && (stepInBar === 4 || stepInBar === 12) && !inMiniFillCut) {
      triggerClap(t, 1.0);
    }

    // Thick, badass warehouse Hoover Rave Stabs (the jumping centerpiece!)
    if (sec.stab && !inMiniFillCut && (lastEnergy > 0.38 || sec.name === "peak")) {
      const riff = barIndex % 4 < 2 ? RAVE_STAB_A : RAVE_STAB_B;
      const stab = riff[stepInBar];
      if (stab) {
        const oct = finalLapMode && stab.accent ? 12 : 0;
        triggerHooverStab(
          t,
          baseRoot + 12 + stab.o + oct,
          stab.len,
          stab.accent,
          energy,
          stepInBar % 2 === 0 ? -0.35 : 0.35,
        );
      }
    }

    // Screaming low-register TB-303 acid line
    if (sec.acid && !inMiniFillCut) {
      const riff = barIndex % 8 < 4 ? ACID_RIFF_A : ACID_RIFF_B;
      const step = riff[stepInBar];
      if (step) {
        const oct =
          (finalLapMode || lastAeroX > 0.5 || (sec.name === "peak" && sec.localBar >= 12)) && step.a
            ? 12
            : 0;
        triggerAcid(t, baseRoot + 12 + step.o + oct, step.a, step.s, energy, step.a ? 0.44 : -0.44);
      }
    }

    // Aggressive FM industrial call-and-response pockets
    if (sec.fm && !inMiniFillCut) {
      const fm = FM_GRID[stepInBar];
      if (fm) {
        triggerFmStab(
          t,
          baseRoot + 12 + fm.o,
          fm.ratio,
          stepInBar % 2 === 0 ? -0.62 : 0.62,
          energy,
        );
      }
    }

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
      nextNoteTime = now + 0.025;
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
    if (!outputGain || !masterFilter || !brakeHighpass || !tunnelSend) return;
    const active = enabled && !muted;
    if (!active) {
      outputGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    const dt = clamp(now - lastEventDecayTime, 0, 0.25);
    lastEventDecayTime = now;
    hypeBoost = Math.max(0, hypeBoost - dt * 0.68);
    menuPulse = Math.max(0, menuPulse - dt * 1.45);
    impactDip = Math.max(0, impactDip - dt * 5.0);

    // Smooth DJ brake tension filter: builds up while braking, slams open on corner exit!
    if (mode === "racing" && lastBraking) {
      brakeTension = Math.min(1, brakeTension + dt * 2.4);
    } else {
      brakeTension = Math.max(0, brakeTension - dt * 6.5);
    }

    let gain = MUSIC_BASE_GAIN;
    let cutoff = 18500;
    let q = 0.8;
    let hpFreq = 28;

    if (mode === "menu") {
      gain = MUSIC_BASE_GAIN * (0.82 + menuPulse * 0.16);
      cutoff = 5200 + Math.sin(now * 0.65) * 900 + menuPulse * 7200 + hypeBoost * 2400;
      q = 1.05 + menuPulse * 1.1;
    } else if (mode === "countdown") {
      gain = MUSIC_BASE_GAIN * 0.98;
      cutoff = 7200 + Math.sin(now * 2.5) * 1800 + hypeBoost * 3200;
      q = 1.4;
    } else if (mode === "paused") {
      gain = MUSIC_BASE_GAIN * 0.42;
      cutoff = 980;
      q = 0.9;
    } else if (mode === "finished") {
      gain = MUSIC_BASE_GAIN * 0.78;
      cutoff = 4800 + hypeBoost * 3600;
      q = 0.9;
    } else {
      const lapBoost = finalLapMode ? 0.12 : 0;
      gain =
        MUSIC_BASE_GAIN *
        (0.98 + lastEnergy * 0.1 + lastBoost * 0.1 + lapBoost + Math.min(0.14, hypeBoost * 0.09));
      cutoff =
        9500 + lastEnergy * 6800 + lastBoost * 4200 + hypeBoost * 3200 + (finalLapMode ? 2400 : 0);
      q = 0.78 + lastBoost * 0.8 + Math.min(1.0, hypeBoost * 0.5);
      // Braking into corners raises a DJ highpass sweep (max ~420 Hz) for thrilling release!
      hpFreq = 28 + brakeTension * 390;
    }

    if (impactDip > 0.02) {
      cutoff = 380 + (1 - impactDip) * (cutoff - 380);
      gain *= 0.78 + (1 - impactDip) * 0.22;
    }

    outputGain.gain.setTargetAtTime(gain, now, mode === "racing" ? 0.045 : 0.09);
    masterFilter.frequency.setTargetAtTime(clamp(cutoff, 360, 19800), now, 0.06);
    masterFilter.Q.setTargetAtTime(q, now, 0.08);
    brakeHighpass.frequency.setTargetAtTime(hpFreq, now, lastBraking ? 0.07 : 0.035);
    tunnelSend.gain.setTargetAtTime(mode === "racing" ? lastTunnel * 0.46 : 0.08, now, 0.08);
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

    if (mode === "menu" && prevMode !== "menu") {
      finalLapMode = false;
      hypeBoost = 0;
      impactDip = 0;
      brakeTension = 0;
      pendingQuantizedEvents = [];
    } else if (mode === "racing" && (prevMode === "menu" || prevMode === "countdown")) {
      currentStep = 48 * STEPS_PER_BAR;
      nextNoteTime = now + 0.015;
      finalLapMode = false;
      hypeBoost = 1.1;
    } else if (mode === "countdown" && prevMode !== "countdown") {
      currentStep = 0;
      nextNoteTime = now + 0.015;
      finalLapMode = false;
    }
    prevMode = mode;

    // Detect corner exit! When releasing brake after heavy braking tension, fire a beat-locked DROP!
    const brakingNow = Boolean(car?.isBraking) && mode === "racing";
    if (lastBraking && !brakingNow && brakeTension > 0.35 && (car?.speed || 0) > 15) {
      hypeBoost = Math.min(1.5, hypeBoost + 0.65);
      pendingQuantizedEvents.push({ kind: "corner_exit_drop" });
    }
    lastBraking = brakingNow;

    const speed = Number.isFinite(car?.speed) ? car.speed : 0;
    lastEnergy = clamp(speed / 86, 0.35, 1.0);
    lastAeroX = car?.aeroMode === "X" ? 1 : 0;
    const ers = car?.isBoosting ? 0.85 : 0;
    lastBoost = clamp(lastAeroX * 0.45 + ers, 0, 1);
    lastOvertakeReady = car?.overtakeReady ? 1 : 0;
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
    pendingQuantizedEvents = [];
    initialized = false;
    ctx = null;
    noiseBuf = null;
  }

  return {
    unlock: ensureStarted,
    update,
    triggerEvent,
    setEnabled,
    setMuted,
    isEnabled: () => enabled,
    getMode: () => mode,
    destroy,
  };
}
