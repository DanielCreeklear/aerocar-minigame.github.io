import { clamp } from "../../utils/math.js";

// 146 BPM G Phrygian Dominant — high-energy, danceable Full-On racing psytrance
const BPM = 146;
const STEPS_PER_BEAT = 4;
const BEATS_PER_BAR = 4;
const STEPS_PER_BAR = STEPS_PER_BEAT * BEATS_PER_BAR;
const TOTAL_BARS = 64;
const SIXTEENTH_SEC = 60 / BPM / STEPS_PER_BEAT; // ~0.1027s
const DOTTED_EIGHTH_SEC = SIXTEENTH_SEC * 3; // ~0.3082s
const LOOKAHEAD_MS = 22;
const SCHEDULE_AHEAD_SEC = 0.14;
const MUSIC_BASE_GAIN = 0.44;

function mtof(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Key of G Phrygian Dominant: G, Ab, B, C, D, Eb, F
// Fundamental G1 = 49.0 Hz (punches much harder on headphones & laptop speakers than F1)
const BASS_ROOT_G1 = 31;
// 16-bar bassline movement for exciting drive: G -> G -> Ab -> G -> G -> Eb -> F -> G
const BASS_BAR_NOTES = [
  31,
  31,
  31,
  31, // G1 (locked hypnotic drive)
  32,
  32,
  31,
  31, // Ab1 -> G1 (classic Phrygian tension release)
  31,
  31,
  31,
  31, // G1
  27,
  27,
  29,
  31, // Eb1 -> F1 -> G1 (heroic racing lift)
];

// Kick-bass micro-gap velocity shape on each 4-step beat (K - b1 - b2 - b3)
// Dipping the 1st offbeat slightly prevents phase collision with kick tail and creates the "DOOF-da-DA-da" roll
const BASS_STEP_VEL = [0, 0.78, 1.0, 0.92];
// Slight forward timing offset (in sec) on b1 so the kick transient stays 100% uncontested
const BASS_STEP_NUDGE = [0, 0.008, 0.002, 0.0];

// Catchy 2-bar anthemic racing supersaw riff in G Phrygian Dominant (G4 = 67)
const LEAD_PHRASE_A = [
  { n: 67, len: 2, accent: true },
  null,
  { n: 68, len: 1, accent: false },
  { n: 71, len: 2, accent: true },
  null,
  { n: 74, len: 2, accent: true },
  null,
  { n: 72, len: 1, accent: false },
  { n: 71, len: 1, accent: false },
  { n: 68, len: 1, accent: true },
  { n: 67, len: 1, accent: false },
  null,
  { n: 74, len: 2, accent: true },
  null,
  { n: 75, len: 1, accent: false },
  { n: 74, len: 1, accent: true },
];

const LEAD_PHRASE_B = [
  { n: 79, len: 2, accent: true },
  null,
  { n: 77, len: 1, accent: false },
  { n: 75, len: 1, accent: true },
  { n: 74, len: 2, accent: true },
  null,
  { n: 71, len: 1, accent: false },
  null,
  { n: 72, len: 2, accent: true },
  null,
  { n: 74, len: 1, accent: true },
  { n: 71, len: 1, accent: false },
  { n: 68, len: 1, accent: false },
  { n: 67, len: 2, accent: true },
  null,
  { n: 74, len: 1, accent: true },
];

// Syncopated FM squelch grid (Call: steps 3, 6, 11, 14) — robotic metallic psy stabs
const SQUELCH_GRID_A = [
  null,
  null,
  null,
  { n: 55, ratio: 3.0, q: 7.5 },
  null,
  null,
  { n: 56, ratio: 2.5, q: 9.0 },
  null,
  null,
  null,
  null,
  { n: 59, ratio: 4.0, q: 8.0 },
  null,
  null,
  { n: 55, ratio: 3.5, q: 9.5 },
  null,
];

const SQUELCH_GRID_B = [
  null,
  { n: 67, ratio: 2.5, q: 8.0 },
  null,
  null,
  null,
  { n: 59, ratio: 3.0, q: 9.0 },
  null,
  null,
  null,
  { n: 62, ratio: 4.0, q: 8.5 },
  null,
  { n: 60, ratio: 3.0, q: 7.5 },
  null,
  null,
  { n: 63, ratio: 3.5, q: 9.5 },
  { n: 67, ratio: 2.0, q: 8.0 },
];

// Acid TB-303 answer riff (Response)
const ACID_RIFF_A = [
  null,
  { n: 55, a: true },
  null,
  { n: 56, a: false },
  { n: 59, a: true },
  null,
  { n: 55, a: false },
  { n: 62, a: true },
  null,
  { n: 56, a: false },
  { n: 59, a: true },
  null,
  { n: 63, a: true },
  null,
  { n: 62, a: false },
  { n: 59, a: true },
];

const ACID_RIFF_B = [
  { n: 55, a: true },
  { n: 67, a: true },
  null,
  { n: 56, a: false },
  null,
  { n: 59, a: true },
  { n: 62, a: false },
  null,
  { n: 63, a: true },
  null,
  { n: 62, a: true },
  { n: 59, a: false },
  { n: 67, a: true },
  null,
  { n: 65, a: false },
  { n: 68, a: true },
];

// Fast 16th psychedelic arp for breakdowns & peak lift
const ARP_PATTERN = [67, 71, 74, 79, 68, 72, 75, 79, 67, 71, 74, 77, 74, 71, 68, 67];

// Trance gate chord degrees per bar (Phrygian Dominant stabs)
const PAD_CHORDS = [
  [55, 59, 62], // G major (dominant)
  [55, 59, 62],
  [56, 60, 63], // Ab major (Phrygian bII!)
  [55, 59, 62],
  [51, 55, 58], // Eb major
  [53, 57, 60], // F minor-ish / F major lift
  [56, 60, 63], // Ab
  [55, 59, 62], // G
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
      hats: localBar >= 2,
      openHat: true,
      clap: localBar >= 8,
      squelch: localBar >= 4,
      acid: localBar >= 8,
      lead: false,
      arp: localBar >= 12,
      pad: true,
      riser: localBar >= 14,
      dropCrash: localBar === 0,
      intensity: 0.62 + (localBar / 16) * 0.24,
    };
  }
  if (bar < 32) {
    return {
      name: "groove",
      bar,
      localBar,
      kick: true,
      bass: true,
      hats: true,
      openHat: true,
      clap: true,
      squelch: true,
      acid: true,
      lead: localBar >= 8,
      arp: localBar >= 4,
      pad: localBar < 8,
      riser: localBar === 15,
      dropCrash: localBar === 0,
      intensity: 0.88 + (localBar / 16) * 0.12,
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
      hats: inBuild,
      openHat: inBuild && !isDropBreath,
      clap: inBuild,
      squelch: inBuild && !isDropBreath,
      acid: localBar >= 4 && !isDropBreath,
      lead: localBar >= 4 && !isDropBreath,
      arp: true,
      pad: true,
      riser: localBar >= 9,
      dropCrash: false,
      intensity: inBuild ? 0.7 + ((localBar - 8) / 8) * 0.3 : 0.5,
    };
  }
  return {
    name: "peak",
    bar,
    localBar,
    kick: true,
    bass: true,
    hats: true,
    openHat: true,
    clap: true,
    squelch: true,
    acid: true,
    lead: true,
    arp: true,
    pad: localBar >= 8,
    riser: localBar >= 14,
    dropCrash: localBar === 0,
    intensity: 1.0,
  };
}

/**
 * Pure Web Audio API procedural 146 BPM Full-On racing psytrance engine.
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

    softClipCurve = createWaveshaperCurve(1.55);
    hardClipCurve = createWaveshaperCurve(2.8);

    // Master glue compressor keeps kick, rolling bass, leads, and game engine clean together
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -11;
    compressor.knee.value = 8;
    compressor.ratio.value = 4.5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.11;
    compressor.connect(ctx.destination);

    outputGain = ctx.createGain();
    outputGain.gain.value = enabled && !muted ? MUSIC_BASE_GAIN * 0.45 : 0;
    outputGain.connect(compressor);

    masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.value = 720;
    masterFilter.Q.value = 0.75;
    masterFilter.connect(outputGain);

    // Dedicated kick bus with tight punch saturation (never ducked)
    const kickShaper = ctx.createWaveShaper();
    kickShaper.curve = softClipCurve;
    kickShaper.oversample = "none";
    kickBus = ctx.createGain();
    kickBus.gain.value = 1.05;
    kickBus.connect(kickShaper);
    kickShaper.connect(masterFilter);

    // Dedicated mono bass bus with gentle sub-cleanup highpass (keeps sub strictly centered!)
    const bassHp = ctx.createBiquadFilter();
    bassHp.type = "highpass";
    bassHp.frequency.value = 36;
    bassBus = ctx.createGain();
    bassBus.gain.value = 1.0;
    bassBus.connect(bassHp);
    bassHp.connect(masterFilter);

    // Sidechain ducking bus for leads, acid, squelch, arp, and gated pads
    synthSidechain = ctx.createGain();
    synthSidechain.gain.value = 1.0;
    synthSidechain.connect(masterFilter);

    // Stereo dotted-eighth ping-pong delay (signature swirly psytrance space!)
    delaySend = ctx.createGain();
    delaySend.gain.value = 0.4;
    const delayHp = ctx.createBiquadFilter();
    delayHp.type = "highpass";
    delayHp.frequency.value = 380;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = "lowpass";
    delayLp.frequency.value = 4800;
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

    // Extra cavernous wash inside tunnels
    tunnelSend = ctx.createGain();
    tunnelSend.gain.value = 0;
    const tunDelay = ctx.createDelay(0.4);
    tunDelay.delayTime.value = 0.085;
    const tunFb = ctx.createGain();
    tunFb.gain.value = 0.36;
    const tunLp = ctx.createBiquadFilter();
    tunLp.type = "lowpass";
    tunLp.frequency.value = 1800;
    tunnelSend.connect(tunDelay);
    tunDelay.connect(tunFb);
    tunFb.connect(tunDelay);
    tunDelay.connect(tunLp);
    tunLp.connect(outputGain);

    initialized = true;
    nextNoteTime = ctx.currentTime + 0.05;
    return true;
  }

  function triggerSidechain(t) {
    if (!synthSidechain) return;
    synthSidechain.gain.cancelScheduledValues(t);
    synthSidechain.gain.setValueAtTime(0.32, t);
    synthSidechain.gain.exponentialRampToValueAtTime(1.0, t + 0.082);
  }

  /**
   * Short, ultra-tight, punchy Full-On psytrance kick tuned strictly to G1 (49 Hz).
   * Ends cleanly before the first rolling bass note hits to prevent phase mud!
   */
  function triggerKick(t, gainScale = 1.0) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(215, t);
    osc.frequency.exponentialRampToValueAtTime(98, t + 0.012);
    osc.frequency.exponentialRampToValueAtTime(mtof(BASS_ROOT_G1), t + 0.088);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.95 * gainScale, t + 0.002);
    g.gain.setValueAtTime(0.88 * gainScale, t + 0.045);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.118);

    osc.connect(g);
    g.connect(kickBus);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.125);

    // Sharp beater snap transient (cuts through mix & phone speakers)
    const snap = ctx.createOscillator();
    snap.type = "triangle";
    snap.frequency.setValueAtTime(980, t);
    snap.frequency.exponentialRampToValueAtTime(180, t + 0.009);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.32 * gainScale, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.011);
    snap.connect(sg);
    sg.connect(kickBus);
    snap.onended = () => {
      snap.disconnect();
      sg.disconnect();
    };
    snap.start(t);
    snap.stop(t + 0.013);

    const click = ctx.createBufferSource();
    click.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 3900;
    bp.Q.value = 1.6;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.24 * gainScale, t);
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

    triggerSidechain(t);
  }

  /**
   * Signature Full-On rolling 16th bass: phase-reset sawtooth through a 24dB/oct
   * (double-cascaded) resonant lowpass pluck + gritty mid growl layer above 220 Hz.
   */
  function triggerBass(t, midiNote, velocity = 0.9, energy = 0.9) {
    const freq = mtof(midiNote);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);

    // Dual cascaded 12dB lowpass = authentic snappy 24dB/oct ladder filter chirp!
    const peakCutoff = clamp(1950 + velocity * 1450 + energy * 850 + lastBoost * 950, 900, 5800);
    const lp1 = ctx.createBiquadFilter();
    lp1.type = "lowpass";
    lp1.Q.value = 2.4 + energy * 0.9;
    lp1.frequency.setValueAtTime(peakCutoff, t);
    lp1.frequency.exponentialRampToValueAtTime(145, t + 0.044);

    const lp2 = ctx.createBiquadFilter();
    lp2.type = "lowpass";
    lp2.Q.value = 1.4;
    lp2.frequency.setValueAtTime(peakCutoff * 1.1, t);
    lp2.frequency.exponentialRampToValueAtTime(160, t + 0.048);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.62 * velocity, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 0.78);

    osc.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(g);
    g.connect(bassBus);

    // Mid-range growl harmonic (> 220 Hz) so the rolling bass jumps out on every speaker
    const midHp = ctx.createBiquadFilter();
    midHp.type = "highpass";
    midHp.frequency.value = 260;
    const midDrive = ctx.createWaveShaper();
    midDrive.curve = softClipCurve;
    const midG = ctx.createGain();
    midG.gain.value = 0.22;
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
    osc.stop(t + SIXTEENTH_SEC * 0.84);
  }

  function triggerHat(t, open = false, velocity = 0.7, pan = 0) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = open ? "highpass" : "bandpass";
    filter.frequency.value = open ? 6600 : 9800;
    filter.Q.value = open ? 1.1 : 1.8;

    const dur = open ? 0.125 : 0.025;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((open ? 0.16 : 0.1) * velocity, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const panner = createPanner(pan);
    src.connect(filter);
    filter.connect(g);
    g.connect(panner);
    panner.connect(masterFilter);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
      panner.disconnect();
    };
    src.start(t, Math.random() * 0.4, dur + 0.01);
  }

  function triggerClap(t, velocity = 0.9) {
    // Punchy body thump + crisp multi-burst clap for huge dancefloor snap on 2 & 4
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(220, t);
    body.frequency.exponentialRampToValueAtTime(115, t + 0.05);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.22 * velocity, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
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
      [0.01, 0.6],
      [0.021, 1.0],
    ]) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1650;
      bp.Q.value = 1.4;
      const g = ctx.createGain();
      const start = t + offset;
      const dur = offset > 0.018 ? 0.115 : 0.024;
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
   * Call voice: aggressive FM robotic squelch through wavefolder/clipper & resonant bandpass sweep.
   */
  function triggerSquelch(t, midiNote, fmRatio = 3.0, q = 8.0, pan = 0, energy = 0.9) {
    const f0 = mtof(midiNote);
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modG = ctx.createGain();

    car.type = "sawtooth";
    car.frequency.setValueAtTime(f0, t);
    car.frequency.exponentialRampToValueAtTime(f0 * 0.75, t + 0.09);

    mod.type = "sine";
    mod.frequency.setValueAtTime(f0 * fmRatio, t);
    modG.gain.setValueAtTime(f0 * (2.6 + lastBoost * 1.4), t);
    modG.gain.exponentialRampToValueAtTime(f0 * 0.15, t + 0.085);

    const drive = ctx.createWaveShaper();
    drive.curve = hardClipCurve;
    drive.oversample = "none";

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = q;
    const sweepUp = energy + lastBoost > 1.1;
    bp.frequency.setValueAtTime(sweepUp ? 380 : 3200, t);
    bp.frequency.exponentialRampToValueAtTime(sweepUp ? 3400 : 420, t + 0.095);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.2 * (0.75 + energy * 0.3), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 1.05);

    const panner = createPanner(pan);
    mod.connect(modG);
    modG.connect(car.frequency);
    car.connect(drive);
    drive.connect(bp);
    bp.connect(g);
    g.connect(panner);
    panner.connect(synthSidechain);
    panner.connect(delaySend);
    panner.connect(tunnelSend);

    car.onended = () => {
      mod.disconnect();
      modG.disconnect();
      car.disconnect();
      drive.disconnect();
      bp.disconnect();
      g.disconnect();
      panner.disconnect();
    };
    car.start(t);
    mod.start(t);
    car.stop(t + SIXTEENTH_SEC * 1.12);
    mod.stop(t + SIXTEENTH_SEC * 1.12);
  }

  /**
   * Response voice: screaming TB-303 style resonant sawtooth with drive.
   */
  function triggerAcid(t, midiNote, accented = false, energy = 0.9, pan = 0) {
    const freq = mtof(midiNote);
    const osc = ctx.createOscillator();
    osc.type = accented ? "sawtooth" : "square";
    osc.frequency.setValueAtTime(freq, t);
    if (accented) {
      osc.frequency.exponentialRampToValueAtTime(freq * 1.01, t + 0.025);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = (accented ? 12.5 : 8.5) + lastBoost * 2.5;
    const fStart = clamp((accented ? 2700 : 1550) + energy * 1500 + lastBoost * 1200, 500, 6800);
    filter.frequency.setValueAtTime(fStart, t);
    filter.frequency.exponentialRampToValueAtTime(280, t + (accented ? 0.12 : 0.08));

    const drive = ctx.createWaveShaper();
    drive.curve = softClipCurve;
    drive.oversample = "none";

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((accented ? 0.17 : 0.11) * (0.75 + energy * 0.35), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * (accented ? 1.2 : 0.85));

    const panner = createPanner(pan);
    osc.connect(filter);
    filter.connect(drive);
    drive.connect(g);
    g.connect(panner);
    panner.connect(synthSidechain);
    panner.connect(delaySend);
    panner.connect(tunnelSend);

    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      drive.disconnect();
      g.disconnect();
      panner.disconnect();
    };
    osc.start(t);
    osc.stop(t + SIXTEENTH_SEC * 1.3);
  }

  /**
   * Euphoric racing supersaw lead (3 detuned saws panned L/C/R through bright filter).
   */
  function triggerSupersawLead(t, midiNote, steps = 1, accented = false, energy = 1.0) {
    const freq = mtof(midiNote);
    const dur = SIXTEENTH_SEC * steps * 0.96;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = accented ? 3.2 : 2.0;
    const peak = clamp(2400 + energy * 2400 + lastBoost * 2400, 1200, 9200);
    filter.frequency.setValueAtTime(peak, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(950, peak * 0.42), t + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime((accented ? 0.115 : 0.082) * (0.8 + energy * 0.25), t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);

    filter.connect(env);
    env.connect(synthSidechain);
    env.connect(delaySend);
    env.connect(tunnelSend);

    const oscs = [];
    for (const [detune, pan] of [
      [-14, -0.55],
      [0, 0],
      [14, 0.55],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, t);
      osc.detune.value = detune;
      const p = createPanner(pan);
      osc.connect(p);
      p.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.06);
      oscs.push([osc, p]);
    }

    oscs[0][0].onended = () => {
      for (const [osc, p] of oscs) {
        osc.disconnect();
        p.disconnect();
      }
      filter.disconnect();
      env.disconnect();
    };
  }

  function triggerArp(t, midiNote, energy = 0.9, pan = 0) {
    const freq = mtof(midiNote);
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modG = ctx.createGain();

    car.type = "triangle";
    car.frequency.setValueAtTime(freq, t);
    mod.type = "sine";
    mod.frequency.setValueAtTime(freq * 2.0, t);
    modG.gain.setValueAtTime(freq * (1.1 + energy * 0.8), t);
    modG.gain.exponentialRampToValueAtTime(12, t + 0.058);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.08 * (0.7 + energy * 0.35), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 0.95);

    const p = createPanner(pan);
    mod.connect(modG);
    modG.connect(car.frequency);
    car.connect(g);
    g.connect(p);
    p.connect(synthSidechain);
    p.connect(delaySend);
    p.connect(tunnelSend);
    car.onended = () => {
      mod.disconnect();
      modG.disconnect();
      car.disconnect();
      g.disconnect();
      p.disconnect();
    };
    car.start(t);
    mod.start(t);
    car.stop(t + SIXTEENTH_SEC * 1.05);
    mod.stop(t + SIXTEENTH_SEC * 1.05);
  }

  /**
   * Rhythmic 16th-gated chord stab pad — gives euphoric pumping lift during breakdowns & peak!
   */
  function triggerGatedPadStab(t, chordMidis, velocity = 0.65) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(950 + lastBoost * 1100, t);
    lp.Q.value = 1.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.055 * velocity, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 1.4);

    lp.connect(env);
    env.connect(synthSidechain);
    env.connect(tunnelSend);

    const oscs = chordMidis.map((midi, idx) => {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(mtof(midi), t);
      osc.detune.value = (idx - 1) * 9;
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + SIXTEENTH_SEC * 1.48);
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
    hp.frequency.setValueAtTime(4600, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    src.connect(hp);
    hp.connect(g);
    g.connect(synthSidechain);
    src.onended = () => {
      src.disconnect();
      hp.disconnect();
      g.disconnect();
    };
    src.start(t, 0, 0.95);

    // Sub impact boom
    const boom = ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(110, t);
    boom.frequency.exponentialRampToValueAtTime(38, t + 0.45);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.35, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
    boom.connect(bg);
    bg.connect(masterFilter);
    boom.onended = () => {
      boom.disconnect();
      bg.disconnect();
    };
    boom.start(t);
    boom.stop(t + 0.52);
  }

  function triggerRiserStep(t, progress01) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(420 + progress01 * 5600, t);
    bp.Q.value = 3.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05 + progress01 * 0.14, t);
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

    // Subtle rising pitch synth siren during final build steps
    if (progress01 > 0.35) {
      const tone = ctx.createOscillator();
      tone.type = "sawtooth";
      const f = 220 + progress01 * 880;
      tone.frequency.setValueAtTime(f, t);
      tone.frequency.exponentialRampToValueAtTime(f * 1.09, t + SIXTEENTH_SEC);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.045 * progress01, t);
      tg.gain.exponentialRampToValueAtTime(0.0001, t + SIXTEENTH_SEC * 1.05);
      tone.connect(tg);
      tg.connect(delaySend);
      tone.onended = () => {
        tone.disconnect();
        tg.disconnect();
      };
      tone.start(t);
      tone.stop(t + SIXTEENTH_SEC * 1.1);
    }
  }

  function scheduleStep(stepIndex, t) {
    const totalSteps = TOTAL_BARS * STEPS_PER_BAR;
    const wrapped = stepIndex % totalSteps;
    const barIndex = Math.floor(wrapped / STEPS_PER_BAR);
    const stepInBar = wrapped % STEPS_PER_BAR;
    const stepInBeat = stepInBar % STEPS_PER_BEAT;
    const sec = getPsytranceSection(barIndex);
    const energy = sec.intensity;

    if (sec.dropCrash && stepInBar === 0 && mode === "racing") {
      triggerDropCrash(t);
    }

    // Countdown: accelerating tension pulse + pitch riser straight into the race drop!
    if (mode === "countdown") {
      const prog = (stepInBar % 8) / 8;
      if (stepInBeat === 0) triggerKick(t, 0.72 + prog * 0.28);
      if (stepInBar % 2 === 0) triggerRiserStep(t, 0.4 + prog * 0.6);
      if (stepInBeat !== 0) {
        triggerBass(t + BASS_STEP_NUDGE[stepInBeat], BASS_ROOT_G1, 0.6 + prog * 0.35, 0.75);
      }
      return;
    }

    // 4-on-the-floor ultra-tight G1 psy kick + danceable fill doubles every 8 bars
    if (sec.kick && stepInBeat === 0) {
      triggerKick(t, 1.0);
    } else if (sec.kick && sec.localBar % 8 === 7 && (stepInBar === 14 || stepInBar === 15)) {
      triggerKick(t, stepInBar === 14 ? 0.72 : 0.88);
    }

    // Phase-aligned rolling 16th K-b-b-b bassline with harmonic movement & octave pops
    if (sec.bass && stepInBeat !== 0) {
      let note = BASS_BAR_NOTES[sec.localBar % BASS_BAR_NOTES.length];
      if (sec.localBar % 4 === 3 && stepInBar === 15) {
        note += 12; // Classic octave turnaround jump!
      } else if (sec.name === "peak" && sec.localBar % 2 === 1 && stepInBar === 14) {
        note += 12;
      }
      const vel = BASS_STEP_VEL[stepInBeat] * (0.92 + (energy - 0.5) * 0.14);
      triggerBass(t + BASS_STEP_NUDGE[stepInBeat], note, clamp(vel, 0.55, 1.0), energy);
    }

    // Danceable stereo percussion: 16th shaker groove + crisp offbeat open hi-hat
    if (sec.hats) {
      const shakerVel = [0.42, 0.68, 0.96, 0.78][stepInBeat];
      const shakerPan = stepInBar % 2 === 0 ? -0.35 : 0.35;
      triggerHat(t, false, shakerVel, shakerPan);
    }
    if (sec.openHat && stepInBeat === 2) {
      triggerHat(t, true, 1.0, 0.18);
    }

    // Clap on 2 & 4 + accelerating snare roll build
    if (sec.name === "build" && sec.localBar >= 11) {
      const rollDiv = sec.localBar >= 14 ? 1 : sec.localBar >= 12 ? 2 : 4;
      if (stepInBar % rollDiv === 0) {
        const buildProg = ((sec.localBar - 11) * 16 + stepInBar) / 80;
        triggerClap(t, 0.4 + buildProg * 0.75);
      }
    } else if (sec.clap && (stepInBar === 4 || stepInBar === 12)) {
      triggerClap(t, 0.92);
    }

    // Call & Response: FM Squelch Grid (left/right panning bounce!)
    if (sec.squelch) {
      const grid = barIndex % 4 < 2 ? SQUELCH_GRID_A : SQUELCH_GRID_B;
      const sq = grid[stepInBar];
      if (sq) {
        const pan = stepInBar % 2 === 0 ? -0.62 : 0.62;
        triggerSquelch(t, sq.n, sq.ratio, sq.q, pan, energy);
      }
    }

    // Acid TB-303 response line
    if (sec.acid) {
      const riff = barIndex % 8 < 4 ? ACID_RIFF_A : ACID_RIFF_B;
      const step = riff[stepInBar];
      if (step) {
        const transpose = sec.name === "peak" && sec.localBar >= 12 && step.a ? 12 : 0;
        const pan = step.a ? 0.38 : -0.38;
        triggerAcid(t, step.n + transpose, step.a, energy, pan);
      }
    }

    // Heroic euphoric racing supersaw lead
    if (sec.lead) {
      const phrase = sec.localBar % 4 < 2 ? LEAD_PHRASE_A : LEAD_PHRASE_B;
      const note = phrase[stepInBar];
      if (note) {
        triggerSupersawLead(t, note.n, note.len, note.accent, energy);
      }
    }

    // Shimmering FM psy arp for extra motion & speed sensation
    if (sec.arp) {
      const activeStep = sec.name === "peak" || sec.name === "breakdown" || stepInBar % 2 === 0;
      if (activeStep) {
        const octave = sec.name === "peak" && lastBoost > 0.35 ? 12 : 0;
        const pan = ((stepInBar % 4) - 1.5) * 0.4;
        triggerArp(t, ARP_PATTERN[stepInBar] + octave, energy, pan);
      }
    }

    // Rhythmic 16th-gated chord pad stabs (euphoric driving lift!)
    if (sec.pad && (stepInBar % 2 === 0 || sec.name === "breakdown")) {
      const chord = PAD_CHORDS[barIndex % PAD_CHORDS.length];
      triggerGatedPadStab(t, chord, sec.name === "breakdown" ? 0.95 : 0.6);
    }

    // Noise + pitch riser sweeping into drops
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
    let q = 0.75;

    if (mode === "menu") {
      gain = MUSIC_BASE_GAIN * 0.5;
      cutoff = 920 + Math.sin(now * 0.5) * 260;
      q = 1.4;
    } else if (mode === "countdown") {
      gain = MUSIC_BASE_GAIN * 0.76;
      cutoff = 1600 + Math.sin(now * 1.8) * 500;
      q = 1.9;
    } else if (mode === "paused") {
      gain = MUSIC_BASE_GAIN * 0.3;
      cutoff = 520;
      q = 1.1;
    } else if (mode === "finished") {
      gain = MUSIC_BASE_GAIN * 0.42;
      cutoff = 950;
      q = 1.1;
    } else {
      // Racing: wide open bright Full-On energy, surges even harder with Aero X / ERS!
      gain = MUSIC_BASE_GAIN * (0.84 + lastEnergy * 0.16 + lastBoost * 0.1);
      cutoff = 7200 + lastEnergy * 7800 + lastBoost * 4500;
      q = 0.75 + lastBoost * 0.85;
    }

    outputGain.gain.setTargetAtTime(gain, now, mode === "racing" ? 0.05 : 0.12);
    masterFilter.frequency.setTargetAtTime(clamp(cutoff, 320, 19000), now, 0.1);
    masterFilter.Q.setTargetAtTime(q, now, 0.1);
    tunnelSend.gain.setTargetAtTime(mode === "racing" ? lastTunnel * 0.38 : 0.05, now, 0.08);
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

    // Entering a race launches straight into the explosive peak drop (Bar 48)
    if (mode === "racing" && (prevMode === "menu" || prevMode === "countdown")) {
      currentStep = 48 * STEPS_PER_BAR;
      nextNoteTime = now + 0.015;
    } else if (mode === "countdown" && prevMode !== "countdown") {
      currentStep = 0;
      nextNoteTime = now + 0.015;
    }
    prevMode = mode;

    const speed = Number.isFinite(car?.speed) ? car.speed : 0;
    lastEnergy = clamp(speed / 90, 0.25, 1.0);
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
