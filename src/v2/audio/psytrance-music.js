import { clamp } from "../../utils/math.js";

// 152 BPM F# Phrygian — Blistering, heavy, interactive Tech-Psy / Hi-Tech-lite Racing Soundtrack
// Reacts live to menu interactions, team/track selection, speed, Aero X/Z, ERS, overtakes, impacts & final lap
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
const MUSIC_BASE_GAIN = 0.8;

function mtof(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Base root F#1 = 30 (46.25 Hz); shifts per circuit (e.g. Aurora = F#, Port Meridian = G)
const BASE_ROOT_FS1 = 30;
const BASS_BAR_OFFSETS = [
  0,
  0,
  0,
  0, // root (relentless hypnotic drive)
  0,
  0,
  1,
  0, // bII Phrygian menace stab -> root
  0,
  0,
  0,
  0, // root
  -2,
  -2,
  1,
  0, // bVII -> bII -> root turnaround
];

// Tight kick-bass pocket (K - b1 - b2 - b3): b1 slightly dipped & nudged for brutal punch
const BASS_STEP_VEL = [0, 0.8, 1.0, 0.95];
const BASS_STEP_NUDGE = [0, 0.006, 0.002, 0];

// Heavy, menacing low-register TB-303 Acid Riff offsets from root + 12 (F#2–F#3)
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

// High-energy industrial FM call-and-response grid (offsets from root + 12)
const FM_GRID_A = [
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

const FM_GRID_B = [
  null,
  { o: 12, ratio: 2.5 },
  null,
  null,
  null,
  { o: 1, ratio: 3.1 },
  null,
  null,
  null,
  { o: 7, ratio: 4.0 },
  null,
  { o: 3, ratio: 2.8 },
  null,
  null,
  { o: 13, ratio: 3.5 },
  { o: 0, ratio: 2.0 },
];

// Driving low-tom / industrial rumble pattern
const TOM_PATTERN = [
  null,
  null,
  null,
  { pitch: 116, pan: -0.42, vel: 0.8 },
  null,
  null,
  { pitch: 88, pan: 0.44, vel: 0.9 },
  null,
  null,
  { pitch: 128, pan: -0.35, vel: 0.65 },
  { pitch: 96, pan: 0.45, vel: 0.84 },
  null,
  null,
  null,
  { pitch: 106, pan: -0.45, vel: 0.95 },
  { pitch: 84, pan: 0.35, vel: 0.78 },
];

// Dark industrial power-chord offsets from root + 12
const DARK_STAB_OFFSETS = [
  [0, 7, 12], // brutal root power chord
  [0, 7, 13], // bII Phrygian menace
  [-2, 5, 10], // bVII power chord
  [1, 8, 13], // bII power chord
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
      clap: localBar >= 8,
      tom: true,
      fm: localBar >= 4,
      acid: localBar >= 8,
      stab: localBar % 8 === 0,
      arp: false,
      riser: localBar >= 14,
      dropCrash: localBar === 0,
      intensity: 0.72 + (localBar / 16) * 0.2,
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
      clap: true,
      tom: true,
      fm: true,
      acid: true,
      stab: localBar % 4 === 0,
      arp: false,
      riser: localBar === 15,
      dropCrash: localBar === 0,
      intensity: 0.94 + (localBar / 16) * 0.06,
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
      arp: true,
      riser: localBar >= 9,
      dropCrash: false,
      intensity: inBuild ? 0.76 + ((localBar - 8) / 8) * 0.24 : 0.62,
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
 * Pure Web Audio API procedural 152 BPM interactive Tech-Psy / Night Full-On engine.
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
  let lastEnergy = 0.6;
  let lastBoost = 0;
  let lastTunnel = 0;
  let lastAeroX = 0;
  let lastOvertakeReady = 0;

  // Dynamic event-driven reactivity state!
  let keyTranspose = 0; // circuit flavor (Aurora = 0 F#, Port Meridian = +1 G)
  let teamBiteOffset = 0; // subtle acid resonance/cutoff personality per team
  let hypeBoost = 0; // decays smoothly: spikes on overtakes, apex X, launches, Aero X, tabs
  let menuPulse = 0; // decays smoothly: spikes on every hover/click/key/tab in menu
  let impactDip = 0; // brief muffled duck on collisions or bogged launches
  let finalLapMode = false;
  let lastEventDecayTime = 0;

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

    softClipCurve = createWaveshaperCurve(2.05);
    hardClipCurve = createWaveshaperCurve(3.6);

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -7;
    compressor.knee.value = 8;
    compressor.ratio.value = 3.5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.1;
    compressor.connect(ctx.destination);

    outputGain = ctx.createGain();
    outputGain.gain.value = enabled && !muted ? MUSIC_BASE_GAIN * 0.8 : 0;
    outputGain.connect(compressor);

    masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.value = 5000;
    masterFilter.Q.value = 0.8;
    masterFilter.connect(outputGain);

    const kickShaper = ctx.createWaveShaper();
    kickShaper.curve = softClipCurve;
    kickShaper.oversample = "none";
    kickBus = ctx.createGain();
    kickBus.gain.value = 1.15;
    kickBus.connect(kickShaper);
    kickShaper.connect(masterFilter);

    const bassHp = ctx.createBiquadFilter();
    bassHp.type = "highpass";
    bassHp.frequency.value = 35;
    bassBus = ctx.createGain();
    bassBus.gain.value = 1.08;
    bassBus.connect(bassHp);
    bassHp.connect(masterFilter);

    synthSidechain = ctx.createGain();
    synthSidechain.gain.value = 1.0;
    synthSidechain.connect(masterFilter);

    delaySend = ctx.createGain();
    delaySend.gain.value = 0.44;
    const delayHp = ctx.createBiquadFilter();
    delayHp.type = "highpass";
    delayHp.frequency.value = 330;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = "lowpass";
    delayLp.frequency.value = 4200;
    const delayL = ctx.createDelay(1.0);
    delayL.delayTime.value = DOTTED_EIGHTH_SEC;
    const delayR = ctx.createDelay(1.0);
    delayR.delayTime.value = DOTTED_EIGHTH_SEC;
    const fbL = ctx.createGain();
    fbL.gain.value = 0.48;
    const fbR = ctx.createGain();
    fbR.gain.value = 0.46;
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
    tunFb.gain.value = 0.42;
    const tunLp = ctx.createBiquadFilter();
    tunLp.type = "lowpass";
    tunLp.frequency.value = 1900;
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

  function triggerSidechain(t, depth = 0.24) {
    if (!synthSidechain) return;
    synthSidechain.gain.cancelScheduledValues(t);
    synthSidechain.gain.setValueAtTime(depth, t);
    synthSidechain.gain.exponentialRampToValueAtTime(1.0, t + 0.082);
  }

  function triggerKick(t, gainScale = 1.0) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(232, t);
    osc.frequency.exponentialRampToValueAtTime(102, t + 0.011);
    osc.frequency.exponentialRampToValueAtTime(mtof(currentRoot()), t + 0.078);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1.0 * gainScale, t + 0.002);
    g.gain.setValueAtTime(0.92 * gainScale, t + 0.042);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.108);

    osc.connect(g);
    g.connect(kickBus);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.116);

    const snap = ctx.createOscillator();
    snap.type = "triangle";
    snap.frequency.setValueAtTime(980, t);
    snap.frequency.exponentialRampToValueAtTime(175, t + 0.01);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.4 * gainScale, t);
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
    bp.frequency.value = 4100;
    bp.Q.value = 1.4;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.3 * gainScale, t);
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

    triggerSidechain(t, mode === "menu" ? 0.38 : 0.22);
  }

  function triggerBass(t, midiNote, velocity = 0.94, durSec = SIXTEENTH_SEC * 0.78) {
    const freq = mtof(midiNote);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);

    const peakCutoff = clamp(
      2450 + velocity * 1950 + lastBoost * 1250 + hypeBoost * 1200 + teamBiteOffset,
      1200,
      7200,
    );
    const lp1 = ctx.createBiquadFilter();
    lp1.type = "lowpass";
    lp1.Q.value = 3.2;
    lp1.frequency.setValueAtTime(peakCutoff, t);
    lp1.frequency.exponentialRampToValueAtTime(145, t + Math.min(0.04, durSec * 0.56));

    const lp2 = ctx.createBiquadFilter();
    lp2.type = "lowpass";
    lp2.Q.value = 1.5;
    lp2.frequency.setValueAtTime(peakCutoff * 1.1, t);
    lp2.frequency.exponentialRampToValueAtTime(160, t + Math.min(0.044, durSec * 0.62));

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.7 * velocity, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);

    osc.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(g);
    g.connect(bassBus);

    const midHp = ctx.createBiquadFilter();
    midHp.type = "highpass";
    midHp.frequency.value = 290;
    const midDrive = ctx.createWaveShaper();
    midDrive.curve = hardClipCurve;
    const midG = ctx.createGain();
    midG.gain.value = 0.31;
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

  function triggerHat(t, kind = "closed", velocity = 0.72, pan = 0) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();

    let dur = 0.022;
    let baseVol = 0.12;
    if (kind === "open") {
      filter.type = "highpass";
      filter.frequency.value = 6500;
      filter.Q.value = 1.25;
      dur = 0.125;
      baseVol = 0.21;
    } else if (kind === "ride") {
      filter.type = "bandpass";
      filter.frequency.value = 8200 + (finalLapMode ? 1200 : 0);
      filter.Q.value = 2.8;
      dur = 0.088;
      baseVol = 0.165;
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
    p.connect(masterFilter);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
      p.disconnect();
    };
    src.start(t, Math.random() * 0.4, dur + 0.01);
  }

  function triggerTom(t, pitch = 98, velocity = 0.85, pan = 0) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(pitch * 1.8, t);
    osc.frequency.exponentialRampToValueAtTime(pitch, t + 0.028);

    const drive = ctx.createWaveShaper();
    drive.curve = softClipCurve;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.25 * velocity, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.105);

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
    osc.stop(t + 0.115);
  }

  function triggerClap(t, velocity = 0.96) {
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(225, t);
    body.frequency.exponentialRampToValueAtTime(102, t + 0.05);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.29 * velocity, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.058);
    body.connect(bg);
    bg.connect(masterFilter);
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
      bp.frequency.value = 1650;
      bp.Q.value = 1.3;
      const g = ctx.createGain();
      const start = t + offset;
      const dur = offset > 0.015 ? 0.115 : 0.022;
      g.gain.setValueAtTime(0.2 * velocity * gainMul, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(masterFilter);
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
      (accented ? 3100 : 1700) +
        energy * 1800 +
        lastBoost * 1500 +
        hypeBoost * 1600 +
        teamBiteOffset,
      520,
      8600,
    );
    filter.frequency.setValueAtTime(fStart, t);
    filter.frequency.exponentialRampToValueAtTime(240, t + (accented ? 0.12 : 0.075));

    const drive = ctx.createWaveShaper();
    drive.curve = hardClipCurve;
    drive.oversample = "none";

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((accented ? 0.24 : 0.15) * (0.8 + energy * 0.28), t + 0.003);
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

  function triggerLaserZap(t, startHz = 2800, endHz = 160, dur = 0.14, pan = 0, vol = 0.18) {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), t + dur);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(startHz * 0.6, t);
    bp.frequency.exponentialRampToValueAtTime(Math.max(120, endHz * 1.5), t + dur);
    bp.Q.value = 3.0;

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
    lp.frequency.setValueAtTime(2400 + lastBoost * 1600 + hypeBoost * 1600, t);
    lp.frequency.exponentialRampToValueAtTime(280, t + durSec);

    const drive = ctx.createWaveShaper();
    drive.curve = softClipCurve;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.2 * gainScale, t + 0.008);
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

  function triggerDarkPulse(t, midiNote, energy = 0.95, pan = 0) {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(mtof(midiNote), t);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(760 + energy * 1500 + lastBoost * 1400 + hypeBoost * 1200, t);
    bp.Q.value = 3.5;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.125 * energy, t + 0.003);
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
    osc.stop(t + SIXTEENTH_SEC * 0.78);
  }

  function triggerSubImpact(t, vol = 0.44, dur = 0.5) {
    const boom = ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(125, t);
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

  function triggerDropCrash(t, vol = 0.32) {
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
    triggerSubImpact(t, 0.42, 0.5);
  }

  function triggerRiserStep(t, progress01) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(400 + progress01 * 6200, t);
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
      const f = 195 + progress01 * 820;
      s.frequency.setValueAtTime(f, t);
      s.frequency.exponentialRampToValueAtTime(f * 1.11, t + SIXTEENTH_SEC);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.06 * progress01, t);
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
   * Direct, immediate musical reactions to menu interactions & race events!
   */
  function triggerEvent(kind, meta = null) {
    if (!enabled || muted) return;
    if (!initialized || !ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const root = currentRoot() + 12;

    if (kind === "track_switch") {
      keyTranspose = meta === "port-meridian" ? 1 : 0;
      menuPulse = 1.0;
      hypeBoost = Math.min(1.4, hypeBoost + 0.65);
      triggerSubImpact(t, 0.36, 0.38);
      triggerDarkStab(
        t,
        DARK_STAB_OFFSETS[0].map((o) => currentRoot() + 12 + o),
        0.48,
        1.15,
      );
      triggerLaserZap(t, 2600, 180, 0.16, 0, 0.18);
      return;
    }

    if (kind === "team_switch") {
      // Map team id hash -> subtle acid bite personality (-300..+500 Hz)
      const str = String(meta || "");
      let h = 0;
      for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
      teamBiteOffset = (Math.abs(h) % 9) * 100 - 300;
      menuPulse = Math.max(menuPulse, 0.9);
      triggerAcid(t, currentRoot() + 12, true, true, 1.0, ((Math.abs(h) % 3) - 1) * 0.45);
      triggerSubImpact(t, 0.24, 0.24);
      return;
    }

    switch (kind) {
      case "menu_move":
        menuPulse = Math.max(menuPulse, 0.38);
        triggerLaserZap(t, 1650, 980, 0.045, (Math.random() - 0.5) * 0.7, 0.08);
        break;
      case "menu_tab":
        menuPulse = Math.max(menuPulse, 0.85);
        hypeBoost = Math.min(1.2, hypeBoost + 0.25);
        triggerLaserZap(t, 520, 2900, 0.095, 0.35, 0.16);
        triggerHat(t, "open", 0.7, -0.3);
        break;
      case "menu_confirm":
        menuPulse = Math.max(menuPulse, 0.95);
        hypeBoost = Math.min(1.2, hypeBoost + 0.35);
        triggerAcid(t, root, true, false, 0.95, 0);
        triggerSubImpact(t, 0.25, 0.26);
        break;
      case "menu_back":
        menuPulse = Math.max(menuPulse, 0.55);
        triggerLaserZap(t, 2400, 280, 0.12, -0.25, 0.14);
        break;
      case "menu_start":
        menuPulse = 1.0;
        hypeBoost = 1.1;
        triggerLaserZap(t, 220, 3800, 0.36, 0, 0.22);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          0.42,
          1.2,
        );
        break;
      case "launch_perfect":
        hypeBoost = 1.4;
        triggerDropCrash(t, 0.38);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          0.65,
          1.35,
        );
        break;
      case "launch_bogged":
        impactDip = 0.95;
        triggerLaserZap(t, 640, 85, 0.24, 0, 0.2);
        break;
      case "overtake":
        hypeBoost = Math.min(1.5, hypeBoost + 0.85);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[3].map((o) => root + o),
          0.45,
          1.25,
        );
        triggerLaserZap(t, 380, 3400, 0.16, 0.4, 0.2);
        break;
      case "apex_x":
        hypeBoost = Math.min(1.5, hypeBoost + 0.75);
        triggerFmStab(t, root + 12, 3.5, -0.5, 1.0);
        triggerLaserZap(t, 620, 3800, 0.12, 0.55, 0.18);
        break;
      case "collision":
        impactDip = Math.max(impactDip, 0.85);
        triggerSubImpact(t, 0.42, 0.22);
        break;
      case "aero_x":
        hypeBoost = Math.min(1.5, hypeBoost + 0.32);
        triggerLaserZap(t, 700, 2600, 0.08, 0, 0.11);
        break;
      case "aero_z":
        triggerLaserZap(t, 1800, 420, 0.07, 0, 0.08);
        break;
      case "shift":
        hypeBoost = Math.min(1.5, hypeBoost + 0.14);
        break;
      case "lap":
        hypeBoost = Math.min(1.5, hypeBoost + 0.9);
        triggerDropCrash(t, 0.32);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[1].map((o) => root + o),
          0.55,
          1.25,
        );
        break;
      case "final_lap":
        finalLapMode = true;
        hypeBoost = 1.5;
        triggerDropCrash(t, 0.4);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o + 12),
          0.65,
          1.35,
        );
        triggerLaserZap(t, 320, 4200, 0.28, 0, 0.24);
        break;
      case "finish":
        finalLapMode = false;
        hypeBoost = 1.0;
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          1.2,
          1.3,
        );
        break;
      default:
        break;
    }
  }

  /**
   * Energetic, dark, responsive 152 BPM underground garage menu groove!
   */
  function scheduleMenuStep(stepIndex, t) {
    const barIndex = Math.floor(stepIndex / STEPS_PER_BAR) % 8;
    const stepInBar = stepIndex % STEPS_PER_BAR;
    const stepInBeat = stepInBar % STEPS_PER_BEAT;
    const rootMidi = currentRoot() + BASS_BAR_OFFSETS[barIndex];

    if (stepInBeat === 0) triggerKick(t, 0.9 + menuPulse * 0.12);

    if (stepInBeat !== 0) {
      const vel = [0, 0.76, 0.96, 0.86][stepInBeat];
      triggerBass(t + BASS_STEP_NUDGE[stepInBeat], rootMidi, vel, SIXTEENTH_SEC * 0.78);
    }

    if (stepInBeat === 2) triggerHat(t, "open", 0.82 + menuPulse * 0.2, 0.22);
    else if (stepInBar % 2 === 1 || menuPulse > 0.45) {
      triggerHat(t, "closed", 0.58 + menuPulse * 0.28, stepInBar % 4 === 1 ? -0.4 : 0.4);
    }

    const tom = TOM_PATTERN[stepInBar];
    if (tom) triggerTom(t, tom.pitch, tom.vel * (0.82 + menuPulse * 0.22), tom.pan);

    const acidStep = (barIndex % 4 < 2 ? ACID_RIFF_A : ACID_RIFF_B)[stepInBar];
    if (acidStep) {
      const oct = menuPulse > 0.75 && acidStep.a ? 12 : 0;
      triggerAcid(
        t,
        currentRoot() + 12 + acidStep.o + oct,
        acidStep.a,
        acidStep.s,
        0.72 + menuPulse * 0.35,
        acidStep.a ? 0.42 : -0.42,
      );
    }

    if (stepInBar === 0 && barIndex % 4 === 0) {
      const chord = DARK_STAB_OFFSETS[barIndex % DARK_STAB_OFFSETS.length].map(
        (o) => currentRoot() + 12 + o,
      );
      triggerDarkStab(t, chord, 0.62, 0.95 + menuPulse * 0.25);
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

    const baseRoot = currentRoot();

    // Countdown: blistering triplet march + rising industrial siren into the DROP!
    if (mode === "countdown") {
      const prog = (stepInBar % 8) / 8;
      if (stepInBeat === 0) {
        triggerKick(t, 1.0);
        triggerBass(t + TRIPLET_SEC, baseRoot, 0.88 + prog * 0.12, TRIPLET_SEC * 0.82);
        triggerBass(t + TRIPLET_SEC * 2, baseRoot, 1.0, TRIPLET_SEC * 0.82);
      }
      if (stepInBar === 0) {
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => baseRoot + 12 + o),
          0.36,
          1.15,
        );
      }
      if (stepInBar % 2 === 0) triggerRiserStep(t, 0.45 + prog * 0.55);
      return;
    }

    const sec = getPsytranceSection(barIndex);
    const energy = clamp(sec.intensity + (finalLapMode ? 0.2 : 0) + hypeBoost * 0.15, 0.5, 1.35);
    const rootMidi = baseRoot + BASS_BAR_OFFSETS[sec.localBar % BASS_BAR_OFFSETS.length];

    if (sec.dropCrash && stepInBar === 0) {
      triggerDropCrash(t);
    }

    // Crushing 152 BPM kick + aggressive double-kick fills
    if (sec.kick && stepInBeat === 0) {
      triggerKick(t, 1.0);
    } else if (sec.kick && sec.localBar % 8 === 7 && (stepInBar === 14 || stepInBar === 15)) {
      triggerKick(t, stepInBar === 14 ? 0.8 : 0.96);
    }

    // Blistering bass: rolling 16ths OR stomping triplet march
    if (sec.bass) {
      if (sec.tripletBass) {
        if (stepInBeat === 0) {
          const oct = (sec.localBar % 4 === 3 || finalLapMode) && stepInBar === 12 ? 12 : 0;
          triggerBass(t + TRIPLET_SEC, rootMidi, 0.92, TRIPLET_SEC * 0.82);
          triggerBass(t + TRIPLET_SEC * 2, rootMidi + oct, 1.0, TRIPLET_SEC * 0.82);
        }
      } else if (stepInBeat !== 0) {
        const oct = (sec.name === "peak" || finalLapMode) && stepInBar === 15 ? 12 : 0;
        const vel = BASS_STEP_VEL[stepInBeat] * (0.95 + (Math.min(1, energy) - 0.5) * 0.12);
        triggerBass(
          t + BASS_STEP_NUDGE[stepInBeat],
          rootMidi + oct,
          clamp(vel, 0.7, 1.0),
          SIXTEENTH_SEC * 0.78,
        );
      }
    }

    // Double-time excitement percussion: 16th shakers, open hat, relentless ride (extra fast on Final Lap / Aero X!)
    if (sec.hats) {
      const shakerVel = [0.46, 0.72, 1.0, 0.86][stepInBeat];
      triggerHat(t, "closed", shakerVel, stepInBar % 2 === 0 ? -0.35 : 0.35);
    }
    if (sec.openHat && stepInBeat === 2) {
      triggerHat(t, "open", 1.0, 0.18);
    }
    const rideDouble = finalLapMode || lastAeroX > 0.5 || lastOvertakeReady > 0.5;
    if ((sec.ride || rideDouble) && (rideDouble ? stepInBar % 2 === 0 : stepInBeat === 2)) {
      triggerHat(t, "ride", stepInBeat === 2 ? 0.95 : 0.65, -0.22);
    }
    if (sec.tom) {
      const tom = TOM_PATTERN[stepInBar];
      if (tom) triggerTom(t, tom.pitch, tom.vel, tom.pan);
    }

    // Heavy clap on 2 & 4 + accelerating build snare roll
    if (sec.name === "build" && sec.localBar >= 11) {
      const rollDiv = sec.localBar >= 14 ? 1 : sec.localBar >= 12 ? 2 : 4;
      if (stepInBar % rollDiv === 0) {
        const buildProg = ((sec.localBar - 11) * 16 + stepInBar) / 80;
        triggerClap(t, 0.5 + buildProg * 0.72);
      }
    } else if (sec.clap && (stepInBar === 4 || stepInBar === 12)) {
      triggerClap(t, 0.98);
    }

    // Dark industrial BRAAM stab on phrase drops
    if (sec.stab && stepInBar === 0) {
      const chord = DARK_STAB_OFFSETS[barIndex % DARK_STAB_OFFSETS.length].map(
        (o) => baseRoot + 12 + o,
      );
      triggerDarkStab(t, chord, 0.52);
    }

    // Screaming low-register TB-303 acid line (jumps +1 oct when boosting, Aero X, or Final Lap!)
    if (sec.acid) {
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

    // Aggressive FM metallic call-and-response grid
    if (sec.fm) {
      const grid = barIndex % 4 < 2 ? FM_GRID_A : FM_GRID_B;
      const fm = grid[stepInBar];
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

    // Dark pulsing rhythmic synth texture
    if (sec.arp && stepInBar % 2 === 1) {
      const pulseOff = [0, 0, 1, 0, 7, 0, 3, 1][Math.floor(stepInBar / 2)];
      triggerDarkPulse(t, baseRoot + 24 + pulseOff, energy, ((stepInBar % 4) - 1.5) * 0.45);
    }

    // Bar transition laser zap on peak/final lap!
    if ((sec.name === "peak" || finalLapMode) && stepInBar === 0 && sec.localBar % 4 === 0) {
      triggerLaserZap(t, 2800, 180, 0.14, 0, 0.15);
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
    if (!outputGain || !masterFilter || !tunnelSend) return;
    const active = enabled && !muted;
    if (!active) {
      outputGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    const dt = clamp(now - lastEventDecayTime, 0, 0.25);
    lastEventDecayTime = now;
    hypeBoost = Math.max(0, hypeBoost - dt * 0.72);
    menuPulse = Math.max(0, menuPulse - dt * 1.6);
    impactDip = Math.max(0, impactDip - dt * 5.2);

    let gain = MUSIC_BASE_GAIN;
    let cutoff = 18500;
    let q = 0.78;

    if (mode === "menu") {
      // Punchy 152 BPM underground garage pulse that jumps open with every click/hover/tab!
      gain = MUSIC_BASE_GAIN * (0.8 + menuPulse * 0.16);
      cutoff = 4800 + Math.sin(now * 0.65) * 900 + menuPulse * 6800 + hypeBoost * 2400;
      q = 1.0 + menuPulse * 1.1;
    } else if (mode === "countdown") {
      gain = MUSIC_BASE_GAIN * 0.96;
      cutoff = 6800 + Math.sin(now * 2.5) * 1800 + hypeBoost * 3000;
      q = 1.4;
    } else if (mode === "paused") {
      gain = MUSIC_BASE_GAIN * 0.42;
      cutoff = 980;
      q = 0.9;
    } else if (mode === "finished") {
      gain = MUSIC_BASE_GAIN * 0.76;
      cutoff = 4200 + hypeBoost * 3600;
      q = 0.9;
    } else {
      const lapBoost = finalLapMode ? 0.12 : 0;
      gain =
        MUSIC_BASE_GAIN *
        (0.98 + lastEnergy * 0.1 + lastBoost * 0.1 + lapBoost + Math.min(0.12, hypeBoost * 0.08));
      cutoff =
        9500 + lastEnergy * 6800 + lastBoost * 4000 + hypeBoost * 3000 + (finalLapMode ? 2400 : 0);
      q = 0.75 + lastBoost * 0.8 + Math.min(1.0, hypeBoost * 0.5);
    }

    // Visceral brief lowpass duck on collisions or bogged launches
    if (impactDip > 0.02) {
      cutoff = 380 + (1 - impactDip) * (cutoff - 380);
      gain *= 0.78 + (1 - impactDip) * 0.22;
    }

    outputGain.gain.setTargetAtTime(gain, now, mode === "racing" ? 0.045 : 0.09);
    masterFilter.frequency.setTargetAtTime(clamp(cutoff, 360, 19800), now, 0.06);
    masterFilter.Q.setTargetAtTime(q, now, 0.08);
    tunnelSend.gain.setTargetAtTime(mode === "racing" ? lastTunnel * 0.42 : 0.08, now, 0.08);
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
    } else if (mode === "racing" && (prevMode === "menu" || prevMode === "countdown")) {
      currentStep = 48 * STEPS_PER_BAR;
      nextNoteTime = now + 0.015;
      finalLapMode = false;
      hypeBoost = 1.0;
    } else if (mode === "countdown" && prevMode !== "countdown") {
      currentStep = 0;
      nextNoteTime = now + 0.015;
      finalLapMode = false;
    }
    prevMode = mode;

    const speed = Number.isFinite(car?.speed) ? car.speed : 0;
    lastEnergy = clamp(speed / 88, 0.35, 1.0);
    lastAeroX = car?.aeroMode === "X" ? 1 : 0;
    const ers = car?.isBoosting ? 0.8 : 0;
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
