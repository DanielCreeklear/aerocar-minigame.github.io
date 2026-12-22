import { clamp } from "../../utils/math.js";

// 152 BPM F# Phrygian — Polished, addictive, rave-ready Tech-Psy / Warehouse Racing Anthem
// Instant hook from bar 0, studio-style mastering EQ (warm sub, de-mudded mids, glossy air),
// and deep beat-locked interactions with braking, kerb apexes, tire slip, Aero X, ERS, teams & tracks!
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
const MUSIC_BASE_GAIN = 0.84;

function mtof(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Base root F#1 = 30 (46.25 Hz); shifts per circuit (Aurora = F#, Port Meridian = G)
const BASE_ROOT_FS1 = 30;

// Four distinct complete compositions with independent BPM, key, drums, bass, lead, acid & chords.
export const MUSIC_TRACKS = [
  {
    id: "aurora-protocol",
    name: "Aurora Protocol",
    bpm: 152,
    key: "F# Phrygian",
    rootOffset: 0,
    kickSteps: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    clapSteps: [4, 12],
    cowbellSteps: [0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 1, 0],
    bassBarOffsets: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, -2, -2, 1, 0],
    bassStepVel: [0, 0.78, 1.06, 0.91],
    bassOctaveSteps: [15],
    useSignatureRiff: true,
    sound: {
      kickStartHz: 242,
      kickMidHz: 104,
      kickDecay: 0.112,
      kickSnap: 0.42,
      bassWave: "sawtooth",
      bassQ: 3.2,
      bassCutoffBase: 2650,
      bassDrive: 0.35,
      leadWave: "sawtooth",
      leadDetune: 16,
      leadQ: 4.0,
      leadCutoffBase: 2900,
    },
    hookBars: null,
    hookRhythm: null,
    acidA: null,
    acidB: null,
    stabOffsets: null,
  },
  {
    id: "midnight-velocity",
    name: "Midnight Velocity",
    bpm: 138,
    key: "D Minor",
    rootOffset: -4,
    kickSteps: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    clapSteps: [4, 12],
    cowbellSteps: [0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0],
    bassBarOffsets: [0, 0, 0, 0, 3, 3, 2, 2, 0, 0, 0, 0, 5, 5, 7, 3],
    bassStepVel: [0, 0.92, 0.65, 1.04],
    bassOctaveSteps: [7, 11, 15],
    useSignatureRiff: false,
    sound: {
      kickStartHz: 165,
      kickMidHz: 68,
      kickDecay: 0.21,
      kickSnap: 0.18,
      bassWave: "triangle",
      bassQ: 1.6,
      bassCutoffBase: 1150,
      bassDrive: 0.16,
      leadWave: "square",
      leadDetune: 6,
      leadQ: 2.2,
      leadCutoffBase: 1550,
    },
    hookBars: [
      [0, 3, 7, 10],
      [7, 5, 3, 2],
      [0, 7, 12, 10],
      [8, 7, 3, 0],
    ],
    hookRhythm: [0, 3, 6, 12],
    acidA: [
      { o: 0, a: 1, s: 0 },
      null,
      { o: 12, a: 0, s: 0 },
      { o: 7, a: 1, s: 1 },
      null,
      { o: 3, a: 0, s: 0 },
      { o: 5, a: 0, s: 0 },
      null,
      { o: 0, a: 1, s: 0 },
      { o: 7, a: 0, s: 1 },
      null,
      { o: 10, a: 1, s: 0 },
      { o: 7, a: 0, s: 0 },
      null,
      { o: 3, a: 1, s: 1 },
      null,
    ],
    acidB: [
      { o: 3, a: 1, s: 0 },
      null,
      { o: 7, a: 0, s: 0 },
      { o: 10, a: 1, s: 1 },
      null,
      { o: 12, a: 0, s: 0 },
      { o: 10, a: 1, s: 0 },
      null,
      { o: 7, a: 0, s: 0 },
      { o: 5, a: 1, s: 1 },
      null,
      { o: 3, a: 0, s: 0 },
      { o: 2, a: 1, s: 0 },
      null,
      { o: 0, a: 1, s: 1 },
      null,
    ],
    stabOffsets: [
      [0, 3, 7, 10],
      [3, 7, 10, 14],
      [5, 8, 12, 15],
      [7, 10, 14, 17],
    ],
  },
  {
    id: "carbon-drift",
    name: "Carbon Drift",
    bpm: 144,
    key: "E Dorian",
    rootOffset: -2,
    kickSteps: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0],
    clapSteps: [4, 12, 15],
    cowbellSteps: [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1],
    bassBarOffsets: [0, 0, 2, 2, 5, 5, 3, 3, 0, 0, 7, 7, 5, 3, 2, 0],
    bassStepVel: [0.85, 0.72, 1.08, 0.8],
    bassOctaveSteps: [2, 6, 10, 14],
    useSignatureRiff: false,
    sound: {
      kickStartHz: 290,
      kickMidHz: 118,
      kickDecay: 0.088,
      kickSnap: 0.62,
      bassWave: "square",
      bassQ: 4.5,
      bassCutoffBase: 2100,
      bassDrive: 0.48,
      leadWave: "triangle",
      leadDetune: 24,
      leadQ: 5.0,
      leadCutoffBase: 3600,
    },
    hookBars: [
      [0, 7, 12, 9],
      [10, 12, 14, 7],
      [5, 9, 12, 16],
      [14, 12, 9, 7],
    ],
    hookRhythm: [0, 4, 8, 11],
    acidA: [
      { o: 0, a: 1, s: 0 },
      { o: 7, a: 0, s: 1 },
      null,
      { o: 12, a: 1, s: 0 },
      null,
      { o: 9, a: 1, s: 1 },
      { o: 7, a: 0, s: 0 },
      null,
      { o: 2, a: 1, s: 0 },
      null,
      { o: 12, a: 0, s: 1 },
      { o: 14, a: 1, s: 0 },
      null,
      { o: 9, a: 0, s: 0 },
      { o: 7, a: 1, s: 1 },
      null,
    ],
    acidB: [
      { o: 5, a: 1, s: 0 },
      null,
      { o: 9, a: 0, s: 1 },
      { o: 12, a: 1, s: 0 },
      { o: 14, a: 0, s: 0 },
      null,
      { o: 12, a: 1, s: 1 },
      null,
      { o: 3, a: 1, s: 0 },
      { o: 7, a: 0, s: 0 },
      null,
      { o: 10, a: 1, s: 1 },
      { o: 7, a: 0, s: 0 },
      null,
      { o: 2, a: 1, s: 0 },
      null,
    ],
    stabOffsets: [
      [0, 3, 7, 9],
      [2, 5, 9, 12],
      [5, 9, 12, 14],
      [7, 10, 14, 16],
    ],
  },
  {
    id: "solar-overdrive",
    name: "Solar Overdrive",
    bpm: 128,
    key: "A Minor",
    rootOffset: 3,
    kickSteps: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    clapSteps: [4, 12],
    cowbellSteps: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
    bassBarOffsets: [0, 0, 0, 0, -4, -4, -4, -4, -2, -2, -2, -2, -5, -5, -5, -5],
    bassStepVel: [0, 0.85, 1.12, 0.78],
    bassOctaveSteps: [2, 6, 10, 14],
    useSignatureRiff: false,
    sound: {
      kickStartHz: 195,
      kickMidHz: 82,
      kickDecay: 0.165,
      kickSnap: 0.28,
      bassWave: "sawtooth",
      bassQ: 1.9,
      bassCutoffBase: 1800,
      bassDrive: 0.12,
      leadWave: "sawtooth",
      leadDetune: 28,
      leadQ: 1.8,
      leadCutoffBase: 4100,
    },
    hookBars: [
      [12, 11, 7, 12],
      [14, 12, 9, 7],
      [12, 15, 14, 12],
      [9, 7, 5, 7],
    ],
    hookRhythm: [0, 2, 6, 10],
    acidA: [
      { o: 0, a: 1, s: 0 },
      { o: 12, a: 1, s: 0 },
      { o: 7, a: 0, s: 0 },
      { o: 12, a: 0, s: 0 },
      { o: 3, a: 1, s: 1 },
      { o: 12, a: 0, s: 0 },
      { o: 7, a: 0, s: 0 },
      { o: 10, a: 1, s: 0 },
      { o: 0, a: 1, s: 0 },
      { o: 12, a: 0, s: 0 },
      { o: 7, a: 1, s: 1 },
      { o: 12, a: 0, s: 0 },
      { o: 5, a: 1, s: 0 },
      { o: 12, a: 0, s: 0 },
      { o: 3, a: 1, s: 0 },
      { o: 12, a: 0, s: 0 },
    ],
    acidB: [
      { o: 8, a: 1, s: 0 },
      { o: 15, a: 0, s: 0 },
      { o: 12, a: 1, s: 0 },
      { o: 15, a: 0, s: 0 },
      { o: 10, a: 1, s: 1 },
      { o: 15, a: 0, s: 0 },
      { o: 12, a: 0, s: 0 },
      { o: 14, a: 1, s: 0 },
      { o: 7, a: 1, s: 0 },
      { o: 14, a: 0, s: 0 },
      { o: 10, a: 1, s: 1 },
      { o: 14, a: 0, s: 0 },
      { o: 5, a: 1, s: 0 },
      { o: 12, a: 0, s: 0 },
      { o: 7, a: 1, s: 0 },
      { o: 12, a: 0, s: 0 },
    ],
    stabOffsets: [
      [0, 4, 7, 12],
      [-4, 0, 3, 7],
      [-2, 2, 5, 10],
      [-5, -1, 2, 7],
    ],
  },
];

const PLAYLIST_ROOTS = MUSIC_TRACKS.map((t) => t.rootOffset);

function activeTrack(index) {
  return MUSIC_TRACKS[((index % MUSIC_TRACKS.length) + MUSIC_TRACKS.length) % MUSIC_TRACKS.length];
}

function playlistHook(index, bar, step) {
  const track = activeTrack(index);
  if (track.useSignatureRiff || !track.hookBars) {
    return SIGNATURE_RIFF[bar % SIGNATURE_RIFF.length][step];
  }
  const rhythm = track.hookRhythm || [0, 4, 8, 12];
  const note = rhythm.indexOf(step);
  if (note < 0) return null;
  return {
    o: track.hookBars[bar % track.hookBars.length][note],
    len: index === 2 ? 3 : 2,
    a: note === 0 || note === 2,
    throw: note === 3,
  };
}
const BASS_BAR_OFFSETS = [
  0,
  0,
  0,
  0, // relentless hypnotic root drive
  0,
  0,
  1,
  0, // menacing bII Phrygian snap -> root
  0,
  0,
  0,
  0,
  -2,
  -2,
  1,
  0, // bVII -> bII -> root turnaround
];

// Bouncy rave bass pocket (K - b1 - B2! - b3) with fierce offbeat step 2 lift!
const BASS_STEP_VEL = [0, 0.78, 1.06, 0.91];
const BASS_STEP_NUDGE = [0, 0.006, 0.001, 0];

// SIGNATURE 4-BAR ANTHEM RIFF (hits hard from beat 1, second 0.0!)
// Dark, hypnotic, unforgettable — like Prodigy / Boris Brejcha / Blastoyz "Mandala" (zero cheese!)
// { o: semitone offset from root+12 (F#2), len: steps, a: accent, throw?: bool (delay throw!) }
const SIGNATURE_RIFF = [
  // Bar 0: F#  .  .  F#  .  .  A  .  |  G  .  .  F#  .  C#  .  .
  [
    { o: 0, len: 2, a: true },
    null,
    null,
    { o: 0, len: 2, a: true },
    null,
    null,
    { o: 3, len: 2, a: true },
    null,
    { o: 1, len: 2, a: true },
    null,
    null,
    { o: 0, len: 2, a: false },
    null,
    { o: 7, len: 2, a: true },
    null,
    null,
  ],
  // Bar 1: F#  .  F#' .  .  A  .  .  |  G  .  .  F#  (big hold -> bounce!)
  [
    { o: 0, len: 2, a: true },
    null,
    { o: 12, len: 1, a: true },
    null,
    null,
    { o: 3, len: 2, a: true },
    null,
    null,
    { o: 1, len: 2, a: true },
    null,
    null,
    { o: 0, len: 4, a: true, throw: true },
    null,
    null,
    null,
    null,
  ],
  // Bar 2: Same hypnotic cell lifted up! F#' . . F#' . . G' . | E' . . C#' . A . .
  [
    { o: 12, len: 2, a: true },
    null,
    null,
    { o: 12, len: 2, a: true },
    null,
    null,
    { o: 13, len: 2, a: true },
    null,
    { o: 10, len: 2, a: true },
    null,
    null,
    { o: 7, len: 2, a: false },
    null,
    { o: 3, len: 2, a: true },
    null,
    null,
  ],
  // Bar 3: Dramatic call back home! G  .  .  A  .  .  G  .  |  F# (massive throw echo!)
  [
    { o: 1, len: 2, a: true },
    null,
    null,
    { o: 3, len: 2, a: true },
    null,
    null,
    { o: 1, len: 2, a: true },
    null,
    { o: 0, len: 2, a: true },
    null,
    { o: 7, len: 2, a: true },
    null,
    { o: 12, len: 3, a: true, throw: true },
    null,
    null,
    null,
  ],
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

// Metallic rave cowbell / rimshot syncopation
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
      cowbell: localBar >= 4,
      clap: localBar >= 8,
      tom: true,
      fm: localBar >= 4,
      acid: localBar >= 8,
      stab: true, // Hook hits from bar 0!
      arp: false,
      riser: localBar >= 14,
      dropCrash: localBar === 0,
      intensity: 0.78 + (localBar / 16) * 0.2,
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
      intensity: 0.96 + (localBar / 16) * 0.04,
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
      intensity: inBuild ? 0.8 + ((localBar - 8) / 8) * 0.2 : 0.68,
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
 * Pure Web Audio API procedural 152 BPM Spotify-polished interactive Tech-Psy engine.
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
  let throwSend = null;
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
  let lastEnergy = 0.7;
  let lastBoost = 0;
  let lastTunnel = 0;
  let lastAeroX = 0;
  let lastOvertakeReady = 0;
  let lastBraking = false;
  let lastSlip = 0;
  let lastKerb = 0;
  let brakeTension = 0;

  // Dynamic beat-synced interactive state
  let keyTranspose = 0; // Aurora = 0 (F#), Port Meridian = +1 (G)
  let playlistIndex = 0;
  let teamBiteOffset = 0;
  let teamDetuneBoost = 0;
  let teamHookInterval = 12; // subtle team personality on accent octave/fifth
  let hypeBoost = 0;
  let menuPulse = 0;
  let menuHoverMode = null; // e.g. "race" | "timetrial" | "team" | "ranking" | "settings" | null
  let impactDip = 0;
  let finalLapMode = false;
  let lastEventDecayTime = 0;
  let pendingQuantizedEvents = [];
  let hasPlayedWelcome = false;

  function currentRoot() {
    return BASE_ROOT_FS1 + keyTranspose + PLAYLIST_ROOTS[Math.max(0, playlistIndex)];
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

    // Studio-style mastering chain: warm sub shelf -> de-mud mid dip -> glossy air shelf -> glue compressor
    const masterLow = ctx.createBiquadFilter();
    masterLow.type = "lowshelf";
    masterLow.frequency.value = 95;
    masterLow.gain.value = 2.4;

    const masterMud = ctx.createBiquadFilter();
    masterMud.type = "peaking";
    masterMud.frequency.value = 410;
    masterMud.Q.value = 1.1;
    masterMud.gain.value = -2.2;

    const masterAir = ctx.createBiquadFilter();
    masterAir.type = "highshelf";
    masterAir.frequency.value = 9000;
    masterAir.gain.value = 2.8;

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -6.5;
    compressor.knee.value = 8;
    compressor.ratio.value = 3.5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.1;

    masterLow.connect(masterMud);
    masterMud.connect(masterAir);
    masterAir.connect(compressor);
    compressor.connect(ctx.destination);

    outputGain = ctx.createGain();
    outputGain.gain.value = enabled && !muted ? MUSIC_BASE_GAIN * 0.88 : 0;
    outputGain.connect(masterLow);

    masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.value = 7200;
    masterFilter.Q.value = 0.8;
    masterFilter.connect(outputGain);

    brakeHighpass = ctx.createBiquadFilter();
    brakeHighpass.type = "highpass";
    brakeHighpass.frequency.value = 28;
    brakeHighpass.Q.value = 1.5;
    brakeHighpass.connect(masterFilter);

    const kickShaper = ctx.createWaveShaper();
    kickShaper.curve = softClipCurve;
    kickShaper.oversample = "none";
    kickBus = ctx.createGain();
    kickBus.gain.value = 1.16;
    kickBus.connect(kickShaper);
    kickShaper.connect(brakeHighpass);

    const bassHp = ctx.createBiquadFilter();
    bassHp.type = "highpass";
    bassHp.frequency.value = 36;
    bassBus = ctx.createGain();
    bassBus.gain.value = 1.08;
    bassBus.connect(bassHp);
    bassHp.connect(brakeHighpass);

    synthSidechain = ctx.createGain();
    synthSidechain.gain.value = 1.0;
    synthSidechain.connect(brakeHighpass);

    // Main dotted-eighth stereo ping-pong delay (glues groove!)
    delaySend = ctx.createGain();
    delaySend.gain.value = 0.44;
    const delayHp = ctx.createBiquadFilter();
    delayHp.type = "highpass";
    delayHp.frequency.value = 340;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = "lowpass";
    delayLp.frequency.value = 4800;
    const delayL = ctx.createDelay(1.0);
    delayL.delayTime.value = DOTTED_EIGHTH_SEC;
    const delayR = ctx.createDelay(1.0);
    delayR.delayTime.value = DOTTED_EIGHTH_SEC;
    const fbL = ctx.createGain();
    fbL.gain.value = 0.44;
    const fbR = ctx.createGain();
    fbR.gain.value = 0.42;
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

    // Lush quarter-note "throw" delay for the end of signature 2-bar & 4-bar phrases!
    throwSend = ctx.createGain();
    throwSend.gain.value = 0.65;
    const thDelayL = ctx.createDelay(1.0);
    thDelayL.delayTime.value = BEAT_SEC * 0.75;
    const thDelayR = ctx.createDelay(1.0);
    thDelayR.delayTime.value = BEAT_SEC;
    const thFbL = ctx.createGain();
    thFbL.gain.value = 0.56;
    const thFbR = ctx.createGain();
    thFbR.gain.value = 0.52;
    const thLp = ctx.createBiquadFilter();
    thLp.type = "lowpass";
    thLp.frequency.value = 3600;
    const thMerge = ctx.createChannelMerger(2);
    throwSend.connect(thLp);
    thLp.connect(thDelayL);
    thLp.connect(thDelayR);
    thDelayL.connect(thFbL);
    thFbL.connect(thDelayR);
    thDelayR.connect(thFbR);
    thFbR.connect(thDelayL);
    thDelayL.connect(thMerge, 0, 0);
    thDelayR.connect(thMerge, 0, 1);
    thMerge.connect(synthSidechain);

    // Cavernous warehouse/tunnel echo bus
    tunnelSend = ctx.createGain();
    tunnelSend.gain.value = 0;
    const tunDelay = ctx.createDelay(0.4);
    tunDelay.delayTime.value = 0.082;
    const tunFb = ctx.createGain();
    tunFb.gain.value = 0.48;
    const tunLp = ctx.createBiquadFilter();
    tunLp.type = "lowpass";
    tunLp.frequency.value = 1950;
    tunnelSend.connect(tunDelay);
    tunDelay.connect(tunFb);
    tunFb.connect(tunDelay);
    tunDelay.connect(tunLp);
    tunLp.connect(outputGain);

    initialized = true;
    nextNoteTime = ctx.currentTime + 0.03;
    lastEventDecayTime = ctx.currentTime;
    return true;
  }

  function triggerSidechain(t, depth = 0.16) {
    if (!synthSidechain) return;
    synthSidechain.gain.cancelScheduledValues(t);
    synthSidechain.gain.setValueAtTime(depth, t);
    synthSidechain.gain.exponentialRampToValueAtTime(1.0, t + 0.11);
  }

  function triggerKick(t, gainScale = 1.0) {
    const snd = activeTrack(Math.max(0, playlistIndex)).sound;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(snd.kickStartHz, t);
    osc.frequency.exponentialRampToValueAtTime(snd.kickMidHz, t + 0.011);
    osc.frequency.exponentialRampToValueAtTime(mtof(currentRoot()), t + 0.075);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1.0 * gainScale, t + 0.002);
    g.gain.setValueAtTime(0.94 * gainScale, t + Math.min(0.044, snd.kickDecay * 0.42));
    g.gain.exponentialRampToValueAtTime(0.0001, t + snd.kickDecay);

    osc.connect(g);
    g.connect(kickBus);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + snd.kickDecay + 0.015);

    const snap = ctx.createOscillator();
    snap.type = "triangle";
    snap.frequency.setValueAtTime(1060, t);
    snap.frequency.exponentialRampToValueAtTime(175, t + 0.01);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(snd.kickSnap * gainScale, t);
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

    triggerSidechain(t, mode === "menu" ? 0.28 : 0.16);
  }

  function triggerBass(t, midiNote, velocity = 0.94, durSec = SIXTEENTH_SEC * 0.8) {
    const snd = activeTrack(Math.max(0, playlistIndex)).sound;
    const freq = mtof(midiNote);
    const osc = ctx.createOscillator();
    osc.type = snd.bassWave;
    osc.frequency.setValueAtTime(freq, t);

    const peakCutoff = clamp(
      snd.bassCutoffBase +
        velocity * 2050 +
        lastBoost * 1300 +
        hypeBoost * 1200 +
        lastSlip * 1400 +
        teamBiteOffset,
      700,
      7800,
    );
    const lp1 = ctx.createBiquadFilter();
    lp1.type = "lowpass";
    lp1.Q.value = snd.bassQ;
    lp1.frequency.setValueAtTime(peakCutoff, t);
    lp1.frequency.exponentialRampToValueAtTime(145, t + Math.min(0.042, durSec * 0.56));

    const lp2 = ctx.createBiquadFilter();
    lp2.type = "lowpass";
    lp2.Q.value = 1.5;
    lp2.frequency.setValueAtTime(peakCutoff * 1.1, t);
    lp2.frequency.exponentialRampToValueAtTime(160, t + Math.min(0.046, durSec * 0.62));

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.75 * velocity, t + 0.002);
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
    midG.gain.value = snd.bassDrive;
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
   * Signature dual-layer Anthem Rave Lead: fat wide Hoover saws + crisp punchy brass/pluck transient
   * + sub-octave body. Hits like a finished Spotify track right from bar 0!
   */
  function triggerSignatureHook(
    t,
    midiNote,
    steps = 2,
    accent = true,
    energy = 1.0,
    isThrow = false,
  ) {
    const snd = activeTrack(Math.max(0, playlistIndex)).sound;
    const freq = mtof(midiNote);
    const dur = SIXTEENTH_SEC * steps * (isThrow ? 0.96 : 0.88);
    const detuneSpread = snd.leadDetune + teamDetuneBoost + lastBoost * 8;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = accent ? snd.leadQ : Math.max(1.2, snd.leadQ * 0.65);
    const fPeak = clamp(
      snd.leadCutoffBase +
        energy * 2400 +
        lastBoost * 2200 +
        hypeBoost * 1800 +
        lastSlip * 1600 +
        teamBiteOffset,
      900,
      11500,
    );
    lp.frequency.setValueAtTime(fPeak, t);
    lp.frequency.exponentialRampToValueAtTime(isThrow ? 620 : 380, t + dur);

    const drive = ctx.createWaveShaper();
    drive.curve = softClipCurve;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime((accent ? 0.22 : 0.155) * (0.85 + energy * 0.22), t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.035);

    lp.connect(drive);
    drive.connect(env);
    env.connect(synthSidechain);
    env.connect(delaySend);
    env.connect(tunnelSend);
    if (isThrow) env.connect(throwSend);

    // Stereo-spread detuned hoover saws + subtle upper octave rave shimmer
    const oscs = [];
    for (const [det, mul, pan] of [
      [-detuneSpread, 1, -0.68],
      [0, 1, 0],
      [detuneSpread, 1, 0.68],
      [-detuneSpread * 0.45, 2, -0.35],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = snd.leadWave;
      osc.frequency.setValueAtTime(freq * mul * (accent ? 1.028 : 1.0), t);
      if (accent) {
        osc.frequency.exponentialRampToValueAtTime(freq * mul, t + 0.022);
      }
      osc.detune.value = det;
      const p = createPanner(pan);
      osc.connect(p);
      p.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.06);
      oscs.push([osc, p]);
    }

    // Crisp transient brass/pluck punch + warm sub-octave body for undeniable presence
    const sub = ctx.createOscillator();
    sub.type = "triangle";
    sub.frequency.setValueAtTime(freq * 0.5, t);
    const subG = ctx.createGain();
    subG.gain.value = 0.55;
    sub.connect(subG);
    subG.connect(lp);
    sub.start(t);
    sub.stop(t + dur + 0.06);

    oscs[0][0].onended = () => {
      for (const [osc, p] of oscs) {
        osc.disconnect();
        p.disconnect();
      }
      sub.disconnect();
      subG.disconnect();
      lp.disconnect();
      drive.disconnect();
      env.disconnect();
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
      baseVol = 0.185;
    } else if (kind === "air") {
      filter.type = "highpass";
      filter.frequency.value = 11800;
      dur = 0.04;
      baseVol = 0.11;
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

  function triggerCowbell(t, velocity = 0.8, pan = 0) {
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = "square";
    oscB.type = "square";
    oscA.frequency.value = 545;
    oscB.frequency.value = 812;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1180;
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.115 * velocity, t + 0.002);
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
    g.gain.linearRampToValueAtTime(0.28 * velocity, t + 0.003);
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
    filter.Q.value = clamp(
      (accented ? 13.8 : 9.2) + lastBoost * 2.4 + hypeBoost * 2.0 + lastSlip * 4.5,
      6,
      21,
    );
    const fStart = clamp(
      (accented ? 3300 : 1800) +
        energy * 1900 +
        lastBoost * 1600 +
        hypeBoost * 1700 +
        lastSlip * 2600 +
        teamBiteOffset,
      540,
      9600,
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

  function triggerDarkStab(t, chordMidis, durSec = 0.52, gainScale = 1.0, sendThrow = false) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 3.2;
    lp.frequency.setValueAtTime(2800 + lastBoost * 1600 + hypeBoost * 1600, t);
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
    if (sendThrow) g.connect(throwSend);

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
    boom.frequency.setValueAtTime(132, t);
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

  function flushQuantizedEvents(t) {
    if (pendingQuantizedEvents.length === 0) return;
    const root = currentRoot() + 12;
    const batch = pendingQuantizedEvents.splice(0, pendingQuantizedEvents.length);

    for (const ev of batch) {
      if (ev.kind === "menu_tab") {
        triggerClap(t, 0.9);
        triggerSignatureHook(t, root + 7, 2, true, 1.0, true);
      } else if (ev.kind === "menu_confirm") {
        triggerAcid(t, root + 12, true, true, 1.0, 0);
        triggerSignatureHook(t, root, 2, true, 1.0, false);
      } else if (ev.kind === "team_switch") {
        // Each team plays its own signature 2-hit interval riff!
        triggerSignatureHook(t, root, 1, true, 1.05, false);
        triggerSignatureHook(t + SIXTEENTH_SEC, root + teamHookInterval, 2, true, 1.15, true);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[1].map((o) => root + o),
          0.38,
          1.1,
        );
      } else if (ev.kind === "track_switch") {
        triggerDropCrash(t, 0.38);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          0.6,
          1.35,
          true,
        );
      } else if (ev.kind === "overtake") {
        triggerDropCrash(t, 0.3);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[3].map((o) => root + o),
          0.5,
          1.38,
          true,
        );
        triggerSignatureHook(t, root + 12, 3, true, 1.25, true);
      } else if (ev.kind === "apex_x") {
        triggerFmStab(t, root + 12, 3.5, -0.5, 1.15);
        triggerSignatureHook(t, root + 7, 2, true, 1.2, true);
      } else if (ev.kind === "corner_exit_drop") {
        triggerSubImpact(t, 0.44, 0.32);
        triggerSignatureHook(t, root, 2, true, 1.2, false);
      } else if (ev.kind === "lap") {
        triggerDropCrash(t, 0.38);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[1].map((o) => root + o),
          0.65,
          1.32,
          true,
        );
      } else if (ev.kind === "final_lap") {
        triggerDropCrash(t, 0.46);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o + 12),
          0.72,
          1.45,
          true,
        );
      } else if (ev.kind === "launch_perfect") {
        triggerDropCrash(t, 0.44);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          0.68,
          1.42,
          true,
        );
      }
    }
  }

  function triggerEvent(kind, meta = null) {
    if (!enabled || muted) return;
    if (!initialized || !ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const root = currentRoot() + 12;

    if (kind === "track_switch") {
      keyTranspose = meta === "port-meridian" ? 1 : 0;
      menuPulse = 1.0;
      hypeBoost = Math.min(1.5, hypeBoost + 0.8);
      triggerLaserSweep(t, 2800, 180, 0.14, 0, 0.17);
      pendingQuantizedEvents.push({ kind });
      return;
    }

    if (kind === "team_switch") {
      const str = String(meta || "");
      let h = 0;
      for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
      const hash = Math.abs(h);
      teamBiteOffset = (hash % 9) * 115 - 340;
      teamDetuneBoost = (hash % 5) * 4;
      teamHookInterval = [3, 7, 10, 12, 13][hash % 5];
      menuPulse = 1.0;
      hypeBoost = Math.min(1.4, hypeBoost + 0.5);
      pendingQuantizedEvents.push({ kind });
      return;
    }

    switch (kind) {
      case "menu_move":
        menuPulse = Math.max(menuPulse, 0.56);
        triggerHat(t, "air", 0.72, (Math.random() - 0.5) * 0.75);
        break;
      case "menu_hover": {
        const info = meta && typeof meta === "object" ? meta : {};
        const id = String(info.id || "");
        const idx = Number.isFinite(info.index) ? info.index : 0;
        const scale = [0, 1, 3, 5, 7, 8, 10, 12]; // F# Phrygian scale offsets
        const noteOff = scale[Math.abs(idx) % scale.length];
        const pan = clamp(((Math.abs(idx) % 5) - 2) * 0.28, -0.6, 0.6);

        if (id === "btn-menu-race" || id === "btn-start-race") {
          menuHoverMode = "race";
          menuPulse = 1.0;
          hypeBoost = Math.min(1.4, hypeBoost + 0.55);
          triggerDarkStab(
            t,
            DARK_STAB_OFFSETS[0].map((o) => root + o),
            0.34,
            1.15,
            true,
          );
          triggerLaserSweep(t, 280, 2800, 0.14, 0, 0.16);
        } else if (id === "btn-start-timetrial") {
          menuHoverMode = "timetrial";
          menuPulse = Math.max(menuPulse, 0.88);
          triggerAcid(t, root + 12, true, true, 1.0, 0.25);
          triggerHat(t, "open", 0.8, -0.25);
        } else if (id === "btn-menu-team") {
          menuHoverMode = "team";
          menuPulse = Math.max(menuPulse, 0.82);
          triggerFmStab(t, root + 7, 3.0, -0.35, 1.0);
        } else if (id === "btn-menu-ranking") {
          menuHoverMode = "ranking";
          menuPulse = Math.max(menuPulse, 0.82);
          triggerSignatureHook(t, root + 7, 2, true, 1.0, true);
          triggerSignatureHook(t + SIXTEENTH_SEC * 0.75, root + 12, 2, false, 0.95, true);
        } else if (id === "btn-menu-settings") {
          menuHoverMode = "settings";
          menuPulse = Math.max(menuPulse, 0.68);
          triggerCowbell(t, 0.85, 0.35);
          triggerTom(t, 124, 0.72, -0.35);
        } else if (id === "btn-cycle-track") {
          menuHoverMode = "track";
          menuPulse = Math.max(menuPulse, 0.9);
          triggerSubImpact(t, 0.28, 0.22);
          triggerHat(t, "open", 0.85, 0.2);
        } else if (info.teamId) {
          // Live preview team synth flavor just by hovering over the team card!
          const str = String(info.teamId);
          let h = 0;
          for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
          const hash = Math.abs(h);
          teamBiteOffset = (hash % 9) * 115 - 340;
          teamDetuneBoost = (hash % 5) * 4;
          menuPulse = Math.max(menuPulse, 0.85);
          triggerSignatureHook(t, root + noteOff, 2, true, 0.98, true);
        } else if (id === "btn-sub-back") {
          menuHoverMode = null;
          menuPulse = Math.max(menuPulse, 0.52);
          triggerLaserSweep(t, 1900, 320, 0.09, -0.2, 0.11);
        } else {
          // Sliding over tabs / rows / buttons arpeggiates smoothly in key with the track!
          menuPulse = Math.max(menuPulse, 0.68);
          triggerSignatureHook(t, root + noteOff, 1, false, 0.86, false);
          triggerHat(t, "air", 0.58, pan);
        }
        break;
      }
      case "menu_blur":
        menuHoverMode = null;
        break;
      case "menu_tab":
        menuPulse = Math.max(menuPulse, 0.92);
        hypeBoost = Math.min(1.3, hypeBoost + 0.35);
        pendingQuantizedEvents.push({ kind });
        break;
      case "menu_confirm":
        menuPulse = 1.0;
        hypeBoost = Math.min(1.4, hypeBoost + 0.48);
        pendingQuantizedEvents.push({ kind });
        break;
      case "menu_back":
        menuPulse = Math.max(menuPulse, 0.6);
        triggerLaserSweep(t, 2400, 260, 0.12, -0.25, 0.14);
        break;
      case "menu_start":
        menuPulse = 1.0;
        hypeBoost = 1.35;
        // Dramatic 3-hit accelerating DJ launch roll into countdown!
        triggerClap(t, 0.65);
        triggerClap(t + SIXTEENTH_SEC, 0.82);
        triggerClap(t + SIXTEENTH_SEC * 2, 1.0);
        triggerLaserSweep(t, 200, 4400, 0.34, 0, 0.24);
        triggerDarkStab(
          t,
          DARK_STAB_OFFSETS[0].map((o) => root + o),
          0.45,
          1.3,
          true,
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
        hypeBoost = Math.min(1.5, hypeBoost + 1.0);
        triggerLaserSweep(t, 380, 3800, 0.14, 0.4, 0.2);
        pendingQuantizedEvents.push({ kind });
        break;
      case "apex_x":
        hypeBoost = Math.min(1.5, hypeBoost + 0.9);
        pendingQuantizedEvents.push({ kind });
        break;
      case "collision":
        impactDip = Math.max(impactDip, 0.88);
        triggerSubImpact(t, 0.44, 0.24);
        break;
      case "aero_x":
        hypeBoost = Math.min(1.5, hypeBoost + 0.42);
        triggerLaserSweep(t, 720, 2900, 0.08, 0, 0.12);
        break;
      case "aero_z":
        triggerLaserSweep(t, 1800, 420, 0.07, 0, 0.08);
        break;
      case "shift":
        hypeBoost = Math.min(1.5, hypeBoost + 0.16);
        break;
      case "lap":
        hypeBoost = Math.min(1.5, hypeBoost + 1.0);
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
          1.4,
          1.4,
          true,
        );
        break;
      default:
        break;
    }
  }

  /**
   * Hooks the listener from SECOND 0.0 with the full signature riff & polished rave groove!
   */
  function scheduleMenuStep(stepIndex, t) {
    const track = activeTrack(Math.max(0, playlistIndex));
    const stepSec = 60 / track.bpm / STEPS_PER_BEAT;
    const barIndex = Math.floor(stepIndex / STEPS_PER_BAR) % 8;
    const stepInBar = stepIndex % STEPS_PER_BAR;
    const stepInBeat = stepInBar % STEPS_PER_BEAT;
    const bassBars = track.bassBarOffsets || BASS_BAR_OFFSETS;
    const bassVel = track.bassStepVel || BASS_STEP_VEL;
    const rootMidi = currentRoot() + bassBars[barIndex % bassBars.length];

    if (track.kickSteps[stepInBar]) triggerKick(t, 0.96 + menuPulse * 0.1);

    if (bassVel[stepInBeat] > 0) {
      const oct = track.bassOctaveSteps?.includes(stepInBar) ? 12 : 0;
      triggerBass(
        t + BASS_STEP_NUDGE[stepInBeat],
        rootMidi + oct,
        bassVel[stepInBeat] * 0.98,
        stepSec * 0.8,
      );
    }

    if (stepInBeat === 2) triggerHat(t, "open", 0.92 + menuPulse * 0.16, 0.22);
    else if (stepInBar % 2 === 1 || menuPulse > 0.35) {
      triggerHat(t, "closed", 0.62 + menuPulse * 0.26, stepInBar % 4 === 1 ? -0.4 : 0.4);
    }
    if ((track.cowbellSteps || COWBELL_STEPS)[stepInBar]) {
      triggerCowbell(t, 0.6 + menuPulse * 0.32, stepInBar % 2 === 0 ? -0.35 : 0.35);
    }
    // Extra rave energy while hovering over CORRER or TIME TRIAL!
    if (menuHoverMode === "race" && stepInBar % 2 === 0) {
      triggerHat(t, "ride", stepInBeat === 2 ? 0.9 : 0.62, -0.22);
    } else if (menuHoverMode === "timetrial" && stepInBar % 4 === 2) {
      triggerCowbell(t, 0.8, 0.45);
    }
    if ((track.clapSteps || [4, 12]).includes(stepInBar)) {
      triggerClap(t, 0.72 + menuPulse * 0.25);
    }

    const tom = TOM_PATTERN[stepInBar];
    if (tom) triggerTom(t, tom.pitch, tom.vel * (0.86 + menuPulse * 0.2), tom.pan);

    // Signature riff hits RIGHT FROM BAR 0 — instant addiction on the start screen!
    const hook = playlistHook(Math.max(0, playlistIndex), barIndex, stepInBar);
    if (hook) {
      triggerSignatureHook(
        t,
        currentRoot() + 12 + hook.o,
        hook.len,
        hook.a,
        0.92 + menuPulse * 0.32,
        Boolean(hook.throw),
      );
    }

    const acidPoolA = track.acidA || ACID_RIFF_A;
    const acidPoolB = track.acidB || ACID_RIFF_B;
    const acidStep = (barIndex % 4 < 2 ? acidPoolA : acidPoolB)[stepInBar];
    if (acidStep) {
      const oct = menuPulse > 0.72 && acidStep.a ? 12 : 0;
      triggerAcid(
        t,
        currentRoot() + 12 + acidStep.o + oct,
        acidStep.a,
        acidStep.s,
        0.82 + menuPulse * 0.32,
        acidStep.a ? 0.42 : -0.42,
      );
    }

    const stabs = track.stabOffsets || DARK_STAB_OFFSETS;
    if (stepInBar === 0 && barIndex % 4 === 0) {
      const chord = stabs[barIndex % stabs.length].map((o) => currentRoot() + 12 + o);
      triggerDarkStab(t, chord, 0.66, 1.05 + menuPulse * 0.25, true);
    }
  }

  function scheduleStep(stepIndex, t) {
    const totalSteps = TOTAL_BARS * STEPS_PER_BAR;
    const wrapped = stepIndex % totalSteps;
    const barIndex = Math.floor(wrapped / STEPS_PER_BAR);
    const stepInBar = wrapped % STEPS_PER_BAR;
    const stepInBeat = stepInBar % STEPS_PER_BEAT;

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
          0.38,
          1.25,
          true,
        );
      }
      if (stepInBar % 2 === 0) triggerRiserStep(t, 0.48 + prog * 0.52);
      return;
    }

    const track = activeTrack(Math.max(0, playlistIndex));
    const stepSec = 60 / track.bpm / STEPS_PER_BEAT;
    const tripletSec = 60 / track.bpm / 3;
    const bassBars = track.bassBarOffsets || BASS_BAR_OFFSETS;
    const bassVel = track.bassStepVel || BASS_STEP_VEL;
    const cowbells = track.cowbellSteps || COWBELL_STEPS;
    const claps = track.clapSteps || [4, 12];

    const sec = getPsytranceSection(barIndex);
    const energy = clamp(
      sec.intensity + (finalLapMode ? 0.25 : 0) + hypeBoost * 0.18 + lastEnergy * 0.14,
      0.6,
      1.45,
    );
    const rootMidi = baseRoot + bassBars[sec.localBar % bassBars.length];
    const inMiniFillCut =
      sec.name !== "build" && sec.localBar % 8 === 7 && stepInBar >= 12 && !lastBraking;

    if (sec.dropCrash && stepInBar === 0) {
      triggerDropCrash(t);
    }

    if (sec.kick && track.kickSteps[stepInBar] && !inMiniFillCut) {
      triggerKick(t, 1.0);
    }

    if (inMiniFillCut) {
      triggerClap(t, 0.68 + (stepInBar - 12) * 0.12);
      triggerRiserStep(t, 0.52 + (stepInBar - 12) * 0.16);
    }

    if (sec.bass && !inMiniFillCut) {
      if (sec.tripletBass && track.id === "aurora-protocol") {
        if (stepInBeat === 0) {
          const oct = (sec.localBar % 4 === 3 || finalLapMode) && stepInBar === 12 ? 12 : 0;
          triggerBass(t + tripletSec, rootMidi, 0.94, tripletSec * 0.82);
          triggerBass(t + tripletSec * 2, rootMidi + oct, 1.02, tripletSec * 0.82);
        }
      } else if (bassVel[stepInBeat] > 0) {
        const oct =
          track.bassOctaveSteps?.includes(stepInBar) ||
          ((sec.name === "peak" || finalLapMode) && stepInBar === 15)
            ? 12
            : 0;
        triggerBass(
          t + BASS_STEP_NUDGE[stepInBeat],
          rootMidi + oct,
          bassVel[stepInBeat],
          stepSec * 0.8,
        );
      }
    }

    // Relentless jumping rave percussion + speed air-hat layer!
    if (sec.hats && (lastEnergy > 0.35 || sec.name === "peak")) {
      const shakerVel = [0.46, 0.72, 1.0, 0.86][stepInBeat];
      triggerHat(t, "closed", shakerVel, stepInBar % 2 === 0 ? -0.35 : 0.35);
    }
    if (lastEnergy > 0.72 && stepInBar % 2 === 1 && !inMiniFillCut) {
      triggerHat(t, "air", 0.55 + lastBoost * 0.4, stepInBar % 4 === 1 ? -0.55 : 0.55);
    }
    if (sec.openHat && stepInBeat === 2 && !inMiniFillCut) {
      triggerHat(t, "open", 1.0, 0.18);
    }
    const rideDouble = finalLapMode || lastAeroX > 0.5 || lastBoost > 0.45;
    if ((sec.ride || rideDouble) && (rideDouble ? stepInBar % 2 === 0 : stepInBeat === 2)) {
      triggerHat(t, "ride", stepInBeat === 2 ? 0.98 : 0.7, -0.22);
    }
    // Slipstream heartbeat OR kerb apex musical accent!
    if (lastOvertakeReady > 0.5 && stepInBeat === 3) {
      triggerCowbell(t, 0.82, 0.52);
    } else if (lastKerb > 0.25 && stepInBar % 2 === 0) {
      triggerTom(t, 138, 0.55 + lastKerb * 0.35, stepInBar % 4 === 0 ? -0.5 : 0.5);
    } else if ((sec.cowbell || finalLapMode) && cowbells[stepInBar]) {
      triggerCowbell(t, finalLapMode ? 0.95 : 0.75, stepInBar % 2 === 0 ? -0.38 : 0.38);
    }
    if (sec.tom && !inMiniFillCut) {
      const tom = TOM_PATTERN[stepInBar];
      if (tom) triggerTom(t, tom.pitch, tom.vel, tom.pan);
    }

    if (sec.name === "build" && sec.localBar >= 11) {
      const rollDiv = sec.localBar >= 14 ? 1 : sec.localBar >= 12 ? 2 : 4;
      if (stepInBar % rollDiv === 0) {
        const buildProg = ((sec.localBar - 11) * 16 + stepInBar) / 80;
        triggerClap(t, 0.52 + buildProg * 0.72);
      }
    } else if (sec.clap && claps.includes(stepInBar) && !inMiniFillCut) {
      triggerClap(t, 1.0);
    }

    // SIGNATURE 4-BAR RAVE HOOK (with dramatic quarter-note throw delays on phrase ends!)
    if (sec.stab && !inMiniFillCut) {
      const hook = playlistHook(Math.max(0, playlistIndex), barIndex, stepInBar);
      if (hook) {
        const oct = finalLapMode && hook.a ? 12 : 0;
        triggerSignatureHook(
          t,
          baseRoot + 12 + hook.o + oct,
          hook.len,
          hook.a,
          energy,
          Boolean(hook.throw),
        );
      }
    }

    // Screaming low-register TB-303 acid line (goes wild during drifts, Aero X, ERS & Final Lap!)
    if (sec.acid && !inMiniFillCut) {
      const poolA = track.acidA || ACID_RIFF_A;
      const poolB = track.acidB || ACID_RIFF_B;
      const riff = barIndex % 8 < 4 ? poolA : poolB;
      const step = riff[stepInBar];
      if (step) {
        const oct =
          (finalLapMode ||
            lastAeroX > 0.5 ||
            lastSlip > 0.5 ||
            (sec.name === "peak" && sec.localBar >= 12)) &&
          step.a
            ? 12
            : 0;
        triggerAcid(t, baseRoot + 12 + step.o + oct, step.a, step.s, energy, step.a ? 0.46 : -0.46);
      }
    }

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
      const track = activeTrack(Math.max(0, playlistIndex));
      nextNoteTime += 60 / track.bpm / STEPS_PER_BEAT;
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
    hypeBoost = Math.max(0, hypeBoost - dt * 0.66);
    menuPulse = Math.max(0, menuPulse - dt * 1.4);
    impactDip = Math.max(0, impactDip - dt * 4.8);

    if (mode === "racing" && lastBraking) {
      brakeTension = Math.min(1, brakeTension + dt * 2.5);
    } else {
      brakeTension = Math.max(0, brakeTension - dt * 7.0);
    }

    let gain = MUSIC_BASE_GAIN;
    let cutoff = 19000;
    let q = 0.8;
    let hpFreq = 28;

    if (mode === "menu") {
      // Bright, punchy, instant-conviction Spotify-grade start screen mix!
      const raceRev = menuHoverMode === "race" ? 1 : 0;
      gain = MUSIC_BASE_GAIN * (0.88 + menuPulse * 0.14 + raceRev * 0.08);
      cutoff =
        7200 + Math.sin(now * 0.65) * 900 + menuPulse * 7800 + hypeBoost * 2400 + raceRev * 4200;
      q = 1.0 + menuPulse * 1.0 + raceRev * 0.45;
    } else if (mode === "countdown") {
      gain = MUSIC_BASE_GAIN * 1.0;
      cutoff = 7800 + Math.sin(now * 2.5) * 1800 + hypeBoost * 3200;
      q = 1.4;
    } else if (mode === "paused") {
      gain = MUSIC_BASE_GAIN * 0.42;
      cutoff = 1050;
      q = 0.9;
    } else if (mode === "finished") {
      gain = MUSIC_BASE_GAIN * 0.84;
      cutoff = 6200 + hypeBoost * 3600;
      q = 0.9;
    } else {
      const lapBoost = finalLapMode ? 0.12 : 0;
      gain =
        MUSIC_BASE_GAIN *
        (1.0 + lastEnergy * 0.1 + lastBoost * 0.1 + lapBoost + Math.min(0.14, hypeBoost * 0.09));
      cutoff =
        10200 + lastEnergy * 6800 + lastBoost * 4200 + hypeBoost * 3200 + (finalLapMode ? 2400 : 0);
      q = 0.8 + lastBoost * 0.8 + lastSlip * 1.2 + Math.min(1.0, hypeBoost * 0.5);
      hpFreq = 28 + brakeTension * 410;
    }

    if (impactDip > 0.02) {
      cutoff = 380 + (1 - impactDip) * (cutoff - 380);
      gain *= 0.78 + (1 - impactDip) * 0.22;
    }

    outputGain.gain.setTargetAtTime(gain, now, mode === "racing" ? 0.045 : 0.09);
    masterFilter.frequency.setTargetAtTime(clamp(cutoff, 360, 20000), now, 0.055);
    masterFilter.Q.setTargetAtTime(q, now, 0.08);
    brakeHighpass.frequency.setTargetAtTime(hpFreq, now, lastBraking ? 0.07 : 0.032);
    tunnelSend.gain.setTargetAtTime(mode === "racing" ? lastTunnel * 0.48 : 0.08, now, 0.08);
  }

  function ensureStarted() {
    if (!initialized) {
      if (!buildAudioGraph()) return;
    }
    startScheduler();
    // Start the welcome sound in the unlocking gesture, even if resume is still pending.
    if (!hasPlayedWelcome && ctx && enabled && !muted) {
      hasPlayedWelcome = true;
      const t = ctx.currentTime;
      triggerSubImpact(t, 0.34, 0.35);
      triggerDarkStab(
        t,
        DARK_STAB_OFFSETS[0].map((o) => currentRoot() + 12 + o),
        0.55,
        1.1,
        true,
      );
    }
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
      playlistIndex = (playlistIndex + 1) % PLAYLIST_ROOTS.length;
      currentStep = 48 * STEPS_PER_BAR;
      nextNoteTime = now + 0.015;
      finalLapMode = false;
      menuHoverMode = null;
      hypeBoost = 1.2;
    } else if (mode === "countdown" && prevMode !== "countdown") {
      currentStep = 0;
      nextNoteTime = now + 0.015;
      finalLapMode = false;
      menuHoverMode = null;
    }
    prevMode = mode;

    const brakingNow = Boolean(car?.isBraking) && mode === "racing";
    if (lastBraking && !brakingNow && brakeTension > 0.32 && (car?.speed || 0) > 15) {
      hypeBoost = Math.min(1.5, hypeBoost + 0.72);
      pendingQuantizedEvents.push({ kind: "corner_exit_drop" });
    }
    lastBraking = brakingNow;

    const speed = Number.isFinite(car?.speed) ? car.speed : 0;
    lastEnergy = clamp(speed / 84, 0.35, 1.0);
    lastAeroX = car?.aeroMode === "X" ? 1 : 0;
    const ers = car?.isBoosting ? 0.85 : 0;
    lastBoost = clamp(lastAeroX * 0.45 + ers, 0, 1);
    lastOvertakeReady = car?.overtakeReady ? 1 : 0;
    lastSlip = clamp((Math.abs(car?.slipAngle || 0) - 0.1) * 4.5, 0, 1);
    lastKerb = clamp(car?.kerbIntensity || 0, 0, 1);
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
    hasPlayedWelcome = false;
    initialized = false;
    ctx = null;
    noiseBuf = null;
  }

  function nextTrack() {
    playlistIndex = (playlistIndex + 1) % MUSIC_TRACKS.length;
    currentStep = mode === "racing" ? 48 * STEPS_PER_BAR : 0;
    if (ctx) nextNoteTime = ctx.currentTime + 0.02;
    return getTrackInfo();
  }

  function getTrackInfo() {
    const t = activeTrack(Math.max(0, playlistIndex));
    return { index: Math.max(0, playlistIndex), id: t.id, name: t.name, bpm: t.bpm, key: t.key };
  }

  return {
    unlock: ensureStarted,
    update,
    triggerEvent,
    setEnabled,
    setMuted,
    nextTrack,
    getTrackInfo,
    isEnabled: () => enabled,
    getMode: () => mode,
    destroy,
  };
}
