import { clamp } from "../../utils/math.js";

// 144 BPM A Minor — bouncy, joyful, danceable Futureprog / Festival Psytrance
// Inspired by Mandragora's rubbery groove, Vini Vici's triplet drops, and Astrix's driving uplift
const BPM = 144;
const STEPS_PER_BEAT = 4;
const BEATS_PER_BAR = 4;
const STEPS_PER_BAR = STEPS_PER_BEAT * BEATS_PER_BAR;
const TOTAL_BARS = 64;
const BEAT_SEC = 60 / BPM; // ~0.4167s
const SIXTEENTH_SEC = BEAT_SEC / STEPS_PER_BEAT; // ~0.1042s
const TRIPLET_SEC = BEAT_SEC / 3; // ~0.1389s (Vini Vici galloping triplet!)
const DOTTED_EIGHTH_SEC = SIXTEENTH_SEC * 3; // ~0.3125s
const LOOKAHEAD_MS = 22;
const SCHEDULE_AHEAD_SEC = 0.14;
const MUSIC_BASE_GAIN = 0.78;

function mtof(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 8-bar euphoric festival progression: Am -> Am -> F -> F -> C -> C -> G -> G
const BASS_CHORD_ROOTS = [
  33,
  33, // A1 (55 Hz — golden punch frequency!)
  29,
  29, // F1
  36,
  36, // C2 (dropped -12 when subbed, bright bouncy punch!)
  31,
  31, // G1
];

const CHORD_VOICINGS = [
  [57, 60, 64], // Am (A3 C4 E4)
  [57, 60, 64],
  [53, 57, 60], // F  (F3 A3 C4)
  [53, 57, 60],
  [55, 60, 64], // C/G (open warm voicing)
  [55, 60, 64],
  [55, 59, 62], // G  (G3 B3 D4)
  [55, 59, 62],
];

// Kick-bass pocket velocity & micro-timing nudge (keeps kick transient crystal clean)
const BASS_STEP_VEL = [0, 0.78, 1.0, 0.92];
const BASS_STEP_NUDGE = [0, 0.007, 0.002, 0];

// Unforgettable 8-bar earworm hook in A minor using the danceable 3-3-2 (tresillo) rhythm.
// Same punchy rhythmic cell repeats across Am -> F -> C -> G with long held notes for breathing space!
const HOOK_BARS = [
  // Bar 0 (Am): E5 - - E5 - - G5 - | E5 - - D5 - C5 - -
  [
    { n: 76, len: 3, accent: true, scoop: true },
    null,
    null,
    { n: 76, len: 3, accent: true },
    null,
    null,
    { n: 79, len: 2, accent: true },
    null,
    { n: 76, len: 3, accent: true },
    null,
    null,
    { n: 74, len: 2 },
    null,
    { n: 72, len: 3, accent: true },
    null,
    null,
  ],
  // Bar 1 (Am): C5 - - C5 - - D5 - | E5 (sustained anthem hold!)
  [
    { n: 72, len: 3, accent: true },
    null,
    null,
    { n: 72, len: 3, accent: true },
    null,
    null,
    { n: 74, len: 2 },
    null,
    { n: 76, len: 6, accent: true, scoop: true },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ],
  // Bar 2 (F): F5 - - F5 - - A5 - | F5 - - E5 - C5 - -
  [
    { n: 77, len: 3, accent: true, scoop: true },
    null,
    null,
    { n: 77, len: 3, accent: true },
    null,
    null,
    { n: 81, len: 2, accent: true },
    null,
    { n: 77, len: 3, accent: true },
    null,
    null,
    { n: 76, len: 2 },
    null,
    { n: 72, len: 3, accent: true },
    null,
    null,
  ],
  // Bar 3 (F): C5 - - C5 - - D5 - | E5 (same addictive response!)
  [
    { n: 72, len: 3, accent: true },
    null,
    null,
    { n: 72, len: 3, accent: true },
    null,
    null,
    { n: 74, len: 2 },
    null,
    { n: 76, len: 6, accent: true, scoop: true },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ],
  // Bar 4 (C): G5 - - G5 - - A5 - | G5 - - E5 - C5 - -
  [
    { n: 79, len: 3, accent: true, scoop: true },
    null,
    null,
    { n: 79, len: 3, accent: true },
    null,
    null,
    { n: 81, len: 2, accent: true },
    null,
    { n: 79, len: 3, accent: true },
    null,
    null,
    { n: 76, len: 2 },
    null,
    { n: 72, len: 3, accent: true },
    null,
    null,
  ],
  // Bar 5 (C): E5 - - E5 - - G5 - | A5 (high euphoric lift!)
  [
    { n: 76, len: 3, accent: true },
    null,
    null,
    { n: 76, len: 3, accent: true },
    null,
    null,
    { n: 79, len: 2, accent: true },
    null,
    { n: 81, len: 6, accent: true, scoop: true },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ],
  // Bar 6 (G): B5 - - A5 - - G5 - | E5 - - D5 - B4 - -
  [
    { n: 83, len: 3, accent: true, scoop: true },
    null,
    null,
    { n: 81, len: 3, accent: true },
    null,
    null,
    { n: 79, len: 2, accent: true },
    null,
    { n: 76, len: 3, accent: true },
    null,
    null,
    { n: 74, len: 2 },
    null,
    { n: 71, len: 3, accent: true },
    null,
    null,
  ],
  // Bar 7 (G): D5 - - E5 - - G5 - | E5 (clean resolution straight back to Bar 0!)
  [
    { n: 74, len: 3, accent: true },
    null,
    null,
    { n: 76, len: 3, accent: true },
    null,
    null,
    { n: 79, len: 2, accent: true },
    null,
    { n: 76, len: 6, accent: true, scoop: true },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ],
];

// Menu theme plays the EXACT same catchy 3-3-2 hook on a crisp bright pluck for instant game identity!
const MENU_PLUCK_BARS = [
  [76, null, null, 76, null, null, 79, null, 76, null, null, 74, null, 72, null, null],
  [77, null, null, 77, null, null, 81, null, 77, null, null, 76, null, 72, null, null],
  [79, null, null, 79, null, null, 81, null, 79, null, null, 76, null, 72, null, null],
  [74, null, null, 76, null, null, 79, null, 76, null, null, null, null, null, null, null],
];

// Tribal conga/tom groove (Futureprog / Astrix Deep Jungle Walk bounce!)
const CONGA_PATTERN = [
  null,
  null,
  null,
  { pitch: 265, pan: -0.45, vel: 0.72 },
  null,
  null,
  { pitch: 198, pan: 0.45, vel: 0.85 },
  null,
  null,
  { pitch: 295, pan: -0.35, vel: 0.55 },
  { pitch: 210, pan: 0.5, vel: 0.78 },
  null,
  null,
  null,
  { pitch: 248, pan: -0.5, vel: 0.88 },
  { pitch: 185, pan: 0.4, vel: 0.65 },
];

// Playful bouncy FM squelch pockets (never fighting the main hook!)
const SQUELCH_STEPS = [
  null,
  null,
  null,
  { n: 57, ratio: 3.0 },
  null,
  null,
  null,
  { n: 60, ratio: 2.5 },
  null,
  null,
  null,
  { n: 64, ratio: 3.0 },
  null,
  null,
  { n: 60, ratio: 3.5 },
  null,
];

function createWaveshaperCurve(drive = 1.8) {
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
      clap: localBar >= 8,
      conga: true,
      squelch: localBar >= 4,
      acid: localBar >= 8,
      lead: localBar >= 8,
      arp: localBar >= 12,
      pad: true,
      chant: localBar >= 12,
      riser: localBar >= 14,
      dropCrash: localBar === 0,
      intensity: 0.66 + (localBar / 16) * 0.22,
    };
  }
  if (bar < 32) {
    return {
      name: "groove",
      bar,
      localBar,
      kick: true,
      bass: true,
      tripletBass: localBar >= 8, // Switch to galloping triplet groove mid-phrase!
      hats: true,
      openHat: true,
      clap: true,
      conga: true,
      squelch: true,
      acid: true,
      lead: true,
      arp: localBar >= 4,
      pad: localBar < 8,
      chant: localBar % 4 === 0,
      riser: localBar === 15,
      dropCrash: localBar === 0 || localBar === 8,
      intensity: 0.9 + (localBar / 16) * 0.1,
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
      clap: inBuild,
      conga: !isDropBreath,
      squelch: inBuild && !isDropBreath,
      acid: localBar >= 4 && !isDropBreath,
      lead: !isDropBreath,
      arp: true,
      pad: true,
      chant: localBar % 4 === 0 && !isDropBreath,
      riser: localBar >= 9,
      dropCrash: false,
      intensity: inBuild ? 0.72 + ((localBar - 8) / 8) * 0.28 : 0.58,
    };
  }
  return {
    name: "peak",
    bar,
    localBar,
    kick: true,
    bass: true,
    tripletBass: localBar >= 8, // Bars 48–55: rolling 16ths! Bars 56–63: galloping triplets!
    hats: true,
    openHat: true,
    clap: true,
    conga: true,
    squelch: true,
    acid: true,
    lead: true,
    arp: true,
    pad: true,
    chant: localBar % 4 === 0,
    riser: localBar >= 14,
    dropCrash: localBar === 0 || localBar === 8,
    intensity: 1.0,
  };
}

/**
 * Pure Web Audio API procedural 144 BPM Futureprog / Festival Psytrance engine.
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
  let initialized = false;
  let timerId = null;

  let enabled = Boolean(initialEnabled);
  let muted = Boolean(initialMuted);
  let mode = "menu"; // "menu" | "countdown" | "racing" | "paused" | "finished"
  let prevMode = "menu";
  let currentStep = 0;
  let nextNoteTime = 0;
  let lastEnergy = 0.5;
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

    softClipCurve = createWaveshaperCurve(1.45);

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -7;
    compressor.knee.value = 10;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.006;
    compressor.release.value = 0.13;
    compressor.connect(ctx.destination);

    outputGain = ctx.createGain();
    outputGain.gain.value = enabled && !muted ? MUSIC_BASE_GAIN * 0.82 : 0;
    outputGain.connect(compressor);

    // Master filter stays bright & musical (menu is clear, NOT muffled!)
    masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.value = 6800;
    masterFilter.Q.value = 0.7;
    masterFilter.connect(outputGain);

    const kickShaper = ctx.createWaveShaper();
    kickShaper.curve = softClipCurve;
    kickShaper.oversample = "none";
    kickBus = ctx.createGain();
    kickBus.gain.value = 1.05;
    kickBus.connect(kickShaper);
    kickShaper.connect(masterFilter);

    const bassHp = ctx.createBiquadFilter();
    bassHp.type = "highpass";
    bassHp.frequency.value = 38;
    bassBus = ctx.createGain();
    bassBus.gain.value = 1.0;
    bassBus.connect(bassHp);
    bassHp.connect(masterFilter);

    synthSidechain = ctx.createGain();
    synthSidechain.gain.value = 1.0;
    synthSidechain.connect(masterFilter);

    // Stereo dotted-eighth ping-pong delay for festival hook & psychedelic bounce
    delaySend = ctx.createGain();
    delaySend.gain.value = 0.36;
    const delayHp = ctx.createBiquadFilter();
    delayHp.type = "highpass";
    delayHp.frequency.value = 380;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = "lowpass";
    delayLp.frequency.value = 5200;
    const delayL = ctx.createDelay(1.0);
    delayL.delayTime.value = DOTTED_EIGHTH_SEC;
    const delayR = ctx.createDelay(1.0);
    delayR.delayTime.value = DOTTED_EIGHTH_SEC;
    const fbL = ctx.createGain();
    fbL.gain.value = 0.42;
    const fbR = ctx.createGain();
    fbR.gain.value = 0.4;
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
    tunDelay.delayTime.value = 0.085;
    const tunFb = ctx.createGain();
    tunFb.gain.value = 0.34;
    const tunLp = ctx.createBiquadFilter();
    tunLp.type = "lowpass";
    tunLp.frequency.value = 2100;
    tunnelSend.connect(tunDelay);
    tunDelay.connect(tunFb);
    tunFb.connect(tunDelay);
    tunDelay.connect(tunLp);
    tunLp.connect(outputGain);

    initialized = true;
    nextNoteTime = ctx.currentTime + 0.05;
    return true;
  }

  function triggerSidechain(t, depth = 0.3) {
    if (!synthSidechain) return;
    synthSidechain.gain.cancelScheduledValues(t);
    synthSidechain.gain.setValueAtTime(depth, t);
    synthSidechain.gain.exponentialRampToValueAtTime(1.0, t + 0.09);
  }

  function triggerKick(t, gainScale = 1.0) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(102, t + 0.013);
    osc.frequency.exponentialRampToValueAtTime(55.0, t + 0.092); // Tuned to A1!

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.95 * gainScale, t + 0.002);
    g.gain.setValueAtTime(0.86 * gainScale, t + 0.048);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.125);

    osc.connect(g);
    g.connect(kickBus);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.13);

    const click = ctx.createBufferSource();
    click.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 3800;
    bp.Q.value = 1.5;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.22 * gainScale, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
    click.connect(bp);
    bp.connect(cg);
    cg.connect(kickBus);
    click.onended = () => {
      click.disconnect();
      bp.disconnect();
      cg.disconnect();
    };
    click.start(t, Math.random() * 0.4, 0.02);

    triggerSidechain(t, mode === "menu" ? 0.58 : 0.28);
  }

  /**
   * Rubbery, bouncy Mandragora/Futureprog bass with 24dB/oct filter chirp,
   * optional octave slide glide, and mid-growl layer for fun dancefloor bounce.
   */
  function triggerBass(t, midiNote, velocity = 0.9, durSec = SIXTEENTH_SEC * 0.8, slideUp = false) {
    const freq = mtof(midiNote);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);
    if (slideUp) {
      osc.frequency.exponentialRampToValueAtTime(freq * 1.498, t + durSec * 0.9);
    }

    const peakCutoff = clamp(1900 + velocity * 1650 + lastBoost * 950, 950, 5600);
    const lp1 = ctx.createBiquadFilter();
    lp1.type = "lowpass";
    lp1.Q.value = 2.6;
    lp1.frequency.setValueAtTime(peakCutoff, t);
    lp1.frequency.exponentialRampToValueAtTime(160, t + Math.min(0.052, durSec * 0.62));

    const lp2 = ctx.createBiquadFilter();
    lp2.type = "lowpass";
    lp2.Q.value = 1.3;
    lp2.frequency.setValueAtTime(peakCutoff * 1.08, t);
    lp2.frequency.exponentialRampToValueAtTime(175, t + Math.min(0.056, durSec * 0.68));

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.6 * velocity, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);

    osc.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(g);
    g.connect(bassBus);

    // Gritty rubbery mid layer (> 280 Hz)
    const midHp = ctx.createBiquadFilter();
    midHp.type = "highpass";
    midHp.frequency.value = 280;
    const midDrive = ctx.createWaveShaper();
    midDrive.curve = softClipCurve;
    const midG = ctx.createGain();
    midG.gain.value = 0.24;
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

  function triggerHat(t, open = false, velocity = 0.7, pan = 0) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = open ? "highpass" : "bandpass";
    filter.frequency.value = open ? 6500 : 10200;
    filter.Q.value = open ? 1.1 : 1.7;

    const dur = open ? 0.13 : 0.024;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((open ? 0.17 : 0.095) * velocity, t + 0.002);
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

  /**
   * Tribal tuned conga/tom hit — instant hip-shaking Futureprog groove!
   */
  function triggerConga(t, pitch = 220, velocity = 0.8, pan = 0) {
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(pitch * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(pitch, t + 0.028);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18 * velocity, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

    const p = createPanner(pan);
    osc.connect(g);
    g.connect(p);
    p.connect(masterFilter);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      p.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.11);
  }

  function triggerClap(t, velocity = 0.9) {
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(240, t);
    body.frequency.exponentialRampToValueAtTime(125, t + 0.048);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.2 * velocity, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    body.connect(bg);
    bg.connect(masterFilter);
    body.onended = () => {
      body.disconnect();
      bg.disconnect();
    };
    body.start(t);
    body.stop(t + 0.06);

    for (const [offset, gainMul] of [
      [0, 0.72],
      [0.01, 0.6],
      [0.021, 1.0],
    ]) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1750;
      bp.Q.value = 1.4;
      const g = ctx.createGain();
      const start = t + offset;
      const dur = offset > 0.018 ? 0.11 : 0.022;
      g.gain.setValueAtTime(0.16 * velocity * gainMul, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(masterFilter);
      if (offset > 0.018) g.connect(delaySend);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        g.disconnect();
      };
      src.start(start, Math.random() * 0.35, dur + 0.01);
    }
  }

  /**
   * Bright, playful festival pluck/marimba voice for the menu & melodic sparkles.
   */
  function triggerPluck(t, midiNote, velocity = 0.8, pan = 0) {
    const freq = mtof(midiNote);
    const oscA = ctx.createOscillator();
    oscA.type = "triangle";
    oscA.frequency.setValueAtTime(freq, t);
    const oscB = ctx.createOscillator();
    oscB.type = "sawtooth";
    oscB.frequency.setValueAtTime(freq * 2, t);
    const bGain = ctx.createGain();
    bGain.gain.value = 0.18;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 1.8;
    lp.frequency.setValueAtTime(4200, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + 0.14);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.2 * velocity, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

    const p = createPanner(pan);
    oscA.connect(lp);
    oscB.connect(bGain);
    bGain.connect(lp);
    lp.connect(g);
    g.connect(p);
    p.connect(synthSidechain);
    p.connect(delaySend);
    p.connect(tunnelSend);

    oscA.onended = () => {
      oscA.disconnect();
      oscB.disconnect();
      bGain.disconnect();
      lp.disconnect();
      g.disconnect();
      p.disconnect();
    };
    oscA.start(t);
    oscB.start(t);
    oscA.stop(t + 0.26);
    oscB.stop(t + 0.26);
  }

  /**
   * Joyful, soaring festival hook lead (3 detuned supersaws + warm sub-octave triangle body + scoop!).
   */
  function triggerHookLead(t, midiNote, steps = 1, scoop = false, accent = false, energy = 1.0) {
    const freq = mtof(midiNote);
    const isLong = steps >= 4;
    const dur = SIXTEENTH_SEC * steps * (isLong ? 0.98 : 0.9);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = accent ? 3.2 : 2.0;
    const peak = clamp(4200 + energy * 2600 + lastBoost * 2400, 2200, 11500);
    lp.frequency.setValueAtTime(peak, t);
    lp.frequency.exponentialRampToValueAtTime(
      Math.max(1500, peak * (isLong ? 0.62 : 0.42)),
      t + Math.min(0.28, dur),
    );

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime((accent ? 0.19 : 0.14) * (0.88 + energy * 0.18), t + 0.005);
    env.gain.setValueAtTime(
      (accent ? 0.145 : 0.1) * (0.88 + energy * 0.18),
      t + Math.min(0.09, dur * 0.5),
    );
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06);

    lp.connect(env);
    env.connect(synthSidechain);
    env.connect(delaySend);
    env.connect(tunnelSend);

    const oscs = [];
    for (const [detune, pan] of [
      [-13, -0.55],
      [0, 0],
      [13, 0.55],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      if (scoop) {
        osc.frequency.setValueAtTime(freq * 0.944, t);
        osc.frequency.exponentialRampToValueAtTime(freq, t + 0.028);
      } else {
        osc.frequency.setValueAtTime(freq, t);
      }
      osc.detune.value = detune;
      const p = createPanner(pan);
      osc.connect(p);
      p.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.08);
      oscs.push([osc, p]);
    }

    // Warm sub-octave triangle body gives the lead huge anthem weight!
    const sub = ctx.createOscillator();
    sub.type = "triangle";
    sub.frequency.setValueAtTime(freq * 0.5, t);
    const subG = ctx.createGain();
    subG.gain.value = 0.55;
    sub.connect(subG);
    subG.connect(lp);
    sub.start(t);
    sub.stop(t + dur + 0.08);

    oscs[0][0].onended = () => {
      for (const [osc, p] of oscs) {
        osc.disconnect();
        p.disconnect();
      }
      sub.disconnect();
      subG.disconnect();
      lp.disconnect();
      env.disconnect();
    };
  }

  /**
   * Playful Vini Vici / Mandragora vocal-formant "AH / HEY!" chord stab!
   */
  function triggerVocalChant(t, midiNote = 57, dur = 0.24) {
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(mtof(midiNote), t);

    // Parallel formant filters tuned to open bright "AH / EY" vowel
    const f1 = ctx.createBiquadFilter();
    f1.type = "bandpass";
    f1.frequency.setValueAtTime(760, t);
    f1.frequency.exponentialRampToValueAtTime(540, t + dur);
    f1.Q.value = 5.5;

    const f2 = ctx.createBiquadFilter();
    f2.type = "bandpass";
    f2.frequency.setValueAtTime(1420, t);
    f2.frequency.exponentialRampToValueAtTime(1880, t + dur);
    f2.Q.value = 6.0;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(f1);
    osc.connect(f2);
    f1.connect(g);
    f2.connect(g);
    g.connect(synthSidechain);
    g.connect(delaySend);
    g.connect(tunnelSend);

    osc.onended = () => {
      osc.disconnect();
      f1.disconnect();
      f2.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function triggerSquelch(t, midiNote, fmRatio = 3.0, pan = 0, energy = 0.9) {
    const f0 = mtof(midiNote);
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modG = ctx.createGain();
    car.type = "sawtooth";
    car.frequency.setValueAtTime(f0, t);
    car.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + 0.085);
    mod.type = "sine";
    mod.frequency.setValueAtTime(f0 * fmRatio, t);
    modG.gain.setValueAtTime(f0 * 2.2, t);
    modG.gain.exponentialRampToValueAtTime(f0 * 0.15, t + 0.08);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 7.5;
    bp.frequency.setValueAtTime(520, t);
    bp.frequency.exponentialRampToValueAtTime(3200, t + 0.09);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.14 * (0.75 + energy * 0.25), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 0.95);

    const p = createPanner(pan);
    mod.connect(modG);
    modG.connect(car.frequency);
    car.connect(bp);
    bp.connect(g);
    g.connect(p);
    p.connect(synthSidechain);
    p.connect(delaySend);
    car.onended = () => {
      mod.disconnect();
      modG.disconnect();
      car.disconnect();
      bp.disconnect();
      g.disconnect();
      p.disconnect();
    };
    car.start(t);
    mod.start(t);
    car.stop(t + SIXTEENTH_SEC * 1.05);
    mod.stop(t + SIXTEENTH_SEC * 1.05);
  }

  function triggerGatedPad(t, chordMidis, velocity = 0.65, openCutoff = 1400) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(openCutoff + lastBoost * 950, t);
    lp.Q.value = 1.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.055 * velocity, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 1.55);

    lp.connect(env);
    env.connect(synthSidechain);
    env.connect(tunnelSend);

    const oscs = chordMidis.map((midi, idx) => {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(mtof(midi), t);
      osc.detune.value = (idx - 1) * 10;
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + SIXTEENTH_SEC * 1.6);
      return osc;
    });

    oscs[0].onended = () => {
      for (const osc of oscs) osc.disconnect();
      lp.disconnect();
      env.disconnect();
    };
  }

  function triggerDropCrash(t) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(4500, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, t);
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
  }

  function triggerRiserStep(t, progress01) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(480 + progress01 * 5600, t);
    bp.Q.value = 3.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.045 + progress01 * 0.14, t);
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
  }

  /**
   * Dedicated bright, joyful, super catchy menu soundtrack (RRT4 meets sunrise Futureprog!)
   */
  function scheduleMenuStep(stepIndex, t) {
    const barIndex = Math.floor(stepIndex / STEPS_PER_BAR) % 8;
    const stepInBar = stepIndex % STEPS_PER_BAR;
    const stepInBeat = stepInBar % STEPS_PER_BEAT;
    const chord = CHORD_VOICINGS[barIndex];
    const rootMidi = BASS_CHORD_ROOTS[barIndex];

    // Warm bouncy light pulse kick
    if (stepInBeat === 0) triggerKick(t, 0.72);

    // Fun offbeat elastic Futureprog bass
    if (stepInBeat === 2) {
      triggerBass(t + 0.004, rootMidi, 0.8, SIXTEENTH_SEC * 1.1, false);
    } else if (stepInBar === 15) {
      triggerBass(t, rootMidi + 12, 0.65, SIXTEENTH_SEC * 0.85, false);
    }

    // Crisp swinging hats + tribal conga bounce
    if (stepInBeat === 2) triggerHat(t, true, 0.65, 0.2);
    else if (stepInBar % 2 === 1) triggerHat(t, false, 0.48, stepInBar % 4 === 1 ? -0.35 : 0.35);

    const conga = CONGA_PATTERN[stepInBar];
    if (conga) triggerConga(t, conga.pitch, conga.vel * 0.75, conga.pan);

    // Lush warm chord pad pulse on beats 1 & 3
    if (stepInBar % 4 === 0 || stepInBar % 4 === 2) {
      triggerGatedPad(t, chord, 0.88, 2200);
    }

    // Bright catchy marimba/pluck theme right up front!
    const pluckBar = MENU_PLUCK_BARS[barIndex % MENU_PLUCK_BARS.length];
    const note = pluckBar[stepInBar];
    if (note) {
      triggerPluck(t, note, stepInBeat === 0 ? 0.95 : 0.76, stepInBar % 2 === 0 ? -0.25 : 0.25);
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

    // Countdown: punchy triplet excitement building right into the race DROP!
    if (mode === "countdown") {
      const prog = (stepInBar % 8) / 8;
      if (stepInBeat === 0) {
        triggerKick(t, 0.85);
        // Galloping triplet bass hits right inside this beat!
        triggerBass(t + TRIPLET_SEC, 33, 0.78 + prog * 0.2, TRIPLET_SEC * 0.82, false);
        triggerBass(t + TRIPLET_SEC * 2, 33, 0.9 + prog * 0.1, TRIPLET_SEC * 0.82, false);
        if (stepInBar % 4 === 0) triggerVocalChant(t, 57, 0.18);
      }
      if (stepInBar % 2 === 0) triggerRiserStep(t, 0.45 + prog * 0.55);
      return;
    }

    const sec = getPsytranceSection(barIndex);
    const energy = sec.intensity;
    const chordIdx = barIndex % 8;
    const rootMidi = BASS_CHORD_ROOTS[chordIdx];
    const chord = CHORD_VOICINGS[chordIdx];

    if (sec.dropCrash && stepInBar === 0) {
      triggerDropCrash(t);
    }

    // 4-on-the-floor punchy A1 kick + bouncy double fill at end of phrases
    if (sec.kick && stepInBeat === 0) {
      triggerKick(t, 1.0);
    } else if (sec.kick && sec.localBar % 8 === 7 && (stepInBar === 14 || stepInBar === 15)) {
      triggerKick(t, stepInBar === 14 ? 0.75 : 0.92);
    }

    // Bass groove: switches between rolling 16ths (K-b-b-b) AND galloping Vini Vici triplets!
    if (sec.bass) {
      if (sec.tripletBass) {
        if (stepInBeat === 0) {
          const slide = sec.localBar % 4 === 3 && stepInBar === 12;
          triggerBass(t + TRIPLET_SEC, rootMidi, 0.88, TRIPLET_SEC * 0.84, false);
          triggerBass(
            t + TRIPLET_SEC * 2,
            slide ? rootMidi + 12 : rootMidi,
            1.0,
            TRIPLET_SEC * 0.84,
            slide,
          );
        }
      } else if (stepInBeat !== 0) {
        const isPop = sec.localBar % 2 === 1 && stepInBar === 15;
        const note = isPop ? rootMidi + 12 : rootMidi;
        const slide = sec.localBar % 4 === 3 && stepInBar === 14;
        const vel = BASS_STEP_VEL[stepInBeat] * (0.94 + (energy - 0.5) * 0.12);
        triggerBass(
          t + BASS_STEP_NUDGE[stepInBeat],
          note,
          clamp(vel, 0.62, 1.0),
          SIXTEENTH_SEC * 0.8,
          slide,
        );
      }
    }

    // Danceable stereo percussion: swinging shakers, crisp offbeat open hat, tribal congas!
    if (sec.hats) {
      const shakerVel = [0.4, 0.68, 0.98, 0.78][stepInBeat];
      triggerHat(t, false, shakerVel, stepInBar % 2 === 0 ? -0.35 : 0.35);
    }
    if (sec.openHat && stepInBeat === 2) {
      triggerHat(t, true, 1.0, 0.18);
    }
    if (sec.conga) {
      const conga = CONGA_PATTERN[stepInBar];
      if (conga) triggerConga(t, conga.pitch, conga.vel, conga.pan);
    }

    // Snappy clap on 2 & 4 + accelerating build snare roll
    if (sec.name === "build" && sec.localBar >= 11) {
      const rollDiv = sec.localBar >= 14 ? 1 : sec.localBar >= 12 ? 2 : 4;
      if (stepInBar % rollDiv === 0) {
        const buildProg = ((sec.localBar - 11) * 16 + stepInBar) / 80;
        triggerClap(t, 0.45 + buildProg * 0.7);
      }
    } else if (sec.clap && (stepInBar === 4 || stepInBar === 12)) {
      triggerClap(t, 0.94);
    }

    // Playful vocal-formant chant accent on drop downbeats & rhythmic hits
    if (sec.chant && (stepInBar === 0 || (sec.tripletBass && stepInBar === 8))) {
      triggerVocalChant(t, rootMidi + 24, 0.24);
    }

    // Bouncy FM squelch pockets (never overpowering the catchy hook!)
    if (sec.squelch && !sec.tripletBass) {
      const sq = SQUELCH_STEPS[stepInBar];
      if (sq) {
        triggerSquelch(t, sq.n, sq.ratio, stepInBar % 2 === 0 ? -0.58 : 0.58, energy);
      }
    }

    // Catchy, hummable 8-bar festival hook!
    if (sec.lead) {
      const hookBar = HOOK_BARS[barIndex % HOOK_BARS.length];
      const h = hookBar[stepInBar];
      if (h) {
        triggerHookLead(t, h.n, h.len, h.scoop, h.accent, energy);
      }
    }

    // Sparkling rhythmic pluck counter-melody (light pocket during lead so hook stays crystal clear!)
    if (sec.arp && (sec.name === "breakdown" || stepInBar === 2 || stepInBar === 10)) {
      const arpNote = chord[stepInBar % chord.length] + 12 + (lastBoost > 0.35 ? 12 : 0);
      triggerPluck(t, arpNote, 0.45, ((stepInBar % 4) - 1.5) * 0.45);
    }

    // Euphoric 16th-gated trance chords
    if (sec.pad && stepInBar % 2 === 0) {
      triggerGatedPad(t, chord, sec.name === "breakdown" ? 0.95 : 0.65, 1450 + energy * 1200);
    }

    // Build risers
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
    let cutoff = 18000;
    let q = 0.7;

    if (mode === "menu") {
      // Clear, bright, exciting start screen music (NOT muffled underwater!)
      gain = MUSIC_BASE_GAIN * 0.82;
      cutoff = 8500;
      q = 0.75;
    } else if (mode === "countdown") {
      gain = MUSIC_BASE_GAIN * 0.92;
      cutoff = 6000 + Math.sin(now * 2.0) * 1400;
      q = 1.2;
    } else if (mode === "paused") {
      gain = MUSIC_BASE_GAIN * 0.42;
      cutoff = 1300;
      q = 0.85;
    } else if (mode === "finished") {
      gain = MUSIC_BASE_GAIN * 0.78;
      cutoff = 6400;
      q = 0.8;
    } else {
      gain = MUSIC_BASE_GAIN * (0.95 + lastEnergy * 0.13 + lastBoost * 0.1);
      cutoff = 9200 + lastEnergy * 7000 + lastBoost * 3800;
      q = 0.7 + lastBoost * 0.6;
    }

    outputGain.gain.setTargetAtTime(gain, now, mode === "racing" ? 0.05 : 0.1);
    masterFilter.frequency.setTargetAtTime(clamp(cutoff, 480, 19500), now, 0.09);
    masterFilter.Q.setTargetAtTime(q, now, 0.1);
    tunnelSend.gain.setTargetAtTime(mode === "racing" ? lastTunnel * 0.35 : 0.06, now, 0.08);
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

    // Race start launches straight into the explosive peak drop (Bar 48)!
    if (mode === "racing" && (prevMode === "menu" || prevMode === "countdown")) {
      currentStep = 48 * STEPS_PER_BAR;
      nextNoteTime = now + 0.015;
    } else if (mode === "countdown" && prevMode !== "countdown") {
      currentStep = 0;
      nextNoteTime = now + 0.015;
    }
    prevMode = mode;

    const speed = Number.isFinite(car?.speed) ? car.speed : 0;
    lastEnergy = clamp(speed / 90, 0.3, 1.0);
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
