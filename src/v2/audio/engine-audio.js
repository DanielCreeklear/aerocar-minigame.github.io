import { clamp } from "../../utils/math.js";
import { createSfxPlayer } from "./audio-sfx.js";
import { ENGINE_WORKLET_SOURCE } from "./combustion-worklet.js";
import { createModeSfx } from "./mode-sfx.js";
import { createPsytranceMusic } from "./psytrance-music.js";

const MASTER_VOLUME = 0.48;

function createSaturationCurve(drive = 2.4) {
  const samples = 256;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = clamp(Math.tanh(x * drive) + 0.09 * x * x, -1, 1);
  }
  return curve;
}

function createNoiseBuffer(ctx) {
  const bufferSize = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/**
 * Paul Kellet-style warm pink-tilted noise buffer so wind, tire slip, and gravel
 * feel organic and natural instead of harsh digital white-noise static.
 */
function createWarmNoiseBuffer(ctx) {
  const bufferSize = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    data[i] = clamp((b0 + b1 + b2 + white * 0.18) * 1.45, -1, 1);
  }
  return buffer;
}

/**
 * Lightweight stereo plate/pit-lane impulse response so chimes, shifts, aero flaps,
 * and impacts occupy a cohesive warm acoustic space instead of sounding bone-dry.
 */
function createSfxBus(ctx, masterGain) {
  const input = ctx.createGain();
  input.gain.value = 1.0;

  const warmRollOff = ctx.createBiquadFilter();
  warmRollOff.type = "lowpass";
  warmRollOff.frequency.value = 7800;
  warmRollOff.Q.value = 0.55;

  const dryGain = ctx.createGain();
  dryGain.gain.value = 0.96;

  input.connect(warmRollOff);
  warmRollOff.connect(dryGain);
  dryGain.connect(masterGain);

  if (typeof ctx.createConvolver === "function") {
    const len = Math.floor(ctx.sampleRate * 0.46);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    const earlyTaps = [0.011, 0.023, 0.039, 0.061];
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, 2.8);
        const w = (Math.random() * 2 - 1) * env;
        lp += 0.34 * (w - lp);
        data[i] = lp * 0.65;
      }
      earlyTaps.forEach((tapSec, idx) => {
        const pos = Math.min(len - 1, Math.round((tapSec + (ch ? 0.004 : 0)) * ctx.sampleRate));
        data[pos] += 0.24 * Math.pow(0.68, idx) * (ch ? -1 : 1);
      });
    }

    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.21;
    warmRollOff.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(masterGain);
  }

  return input;
}

function createCombustionWaves(ctx) {
  if (typeof ctx.createPeriodicWave !== "function") {
    return { onLoadWave: null, offLoadWave: null };
  }
  const onReal = new Float32Array([0, 0.95, 0.72, 0.56, 0.44, 0.31, 0.24, 0.16, 0.11, 0.07, 0.04]);
  const onImag = new Float32Array([0, 0.2, -0.35, 0.28, -0.18, 0.14, -0.09, 0.06, -0.04, 0.02, 0]);
  const offReal = new Float32Array([0, 0.8, 0.28, 0.48, 0.18, 0.26, 0.1, 0.12, 0.05, 0.04, 0.02]);
  const offImag = new Float32Array([0, 0.1, -0.12, 0.1, -0.08, 0.06, -0.03, 0.02, 0, 0, 0]);

  return {
    onLoadWave: ctx.createPeriodicWave(onReal, onImag, { disableNormalization: false }),
    offLoadWave: ctx.createPeriodicWave(offReal, offImag, { disableNormalization: false }),
  };
}

function safeNum(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function isOverlayBlockingAudio() {
  if (typeof document === "undefined") return false;
  for (const id of ["start-overlay", "pause-overlay", "results-overlay"]) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains("hidden")) return true;
  }
  return false;
}

function setupTunnelBus(ctx, sourceNode, destinationNode) {
  const dryGain = ctx.createGain();
  dryGain.gain.value = 1.0;
  sourceNode.connect(dryGain);
  dryGain.connect(destinationNode);

  const tunnelSend = ctx.createGain();
  tunnelSend.gain.value = 0;

  const delayL = ctx.createDelay(0.1);
  delayL.delayTime.value = 0.021;
  const delayR = ctx.createDelay(0.1);
  delayR.delayTime.value = 0.034;

  const feedback = ctx.createGain();
  feedback.gain.value = 0.3;

  const dampFilter = ctx.createBiquadFilter();
  dampFilter.type = "lowpass";
  dampFilter.frequency.value = 1850;

  const merger = ctx.createChannelMerger(2);
  sourceNode.connect(tunnelSend);
  tunnelSend.connect(delayL);
  tunnelSend.connect(delayR);
  delayR.connect(feedback);
  feedback.connect(delayL);
  delayL.connect(merger, 0, 0);
  delayR.connect(merger, 0, 1);
  merger.connect(dampFilter);
  dampFilter.connect(destinationNode);

  return tunnelSend;
}

function buildFallbackEngine(ctx, noiseSrc, engineGain) {
  const { onLoadWave, offLoadWave } = createCombustionWaves(ctx);

  const jitterFilter = ctx.createBiquadFilter();
  jitterFilter.type = "lowpass";
  jitterFilter.frequency.value = 58;
  const jitterGain = ctx.createGain();
  jitterGain.gain.value = 4.5;
  noiseSrc.connect(jitterFilter);
  jitterFilter.connect(jitterGain);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createSaturationCurve(2.2);
  shaper.oversample = "none";

  const formantHeader = ctx.createBiquadFilter();
  formantHeader.type = "peaking";
  formantHeader.frequency.value = 190;
  formantHeader.Q.value = 1.2;
  formantHeader.gain.value = 4.0;

  const formantTailpipe = ctx.createBiquadFilter();
  formantTailpipe.type = "peaking";
  formantTailpipe.frequency.value = 780;
  formantTailpipe.Q.value = 1.4;
  formantTailpipe.gain.value = 2.0;

  const throttleCutoff = ctx.createBiquadFilter();
  throttleCutoff.type = "lowpass";
  throttleCutoff.frequency.value = 950;
  throttleCutoff.Q.value = 0.7;

  const fallbackGain = ctx.createGain();
  fallbackGain.gain.value = 1.0;
  const onLoadGain = ctx.createGain();
  onLoadGain.gain.value = 0.72;
  const offLoadGain = ctx.createGain();
  offLoadGain.gain.value = 0.15;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.42;
  const harmonicGain = ctx.createGain();
  harmonicGain.gain.value = 0.34;

  const oscSub = ctx.createOscillator();
  oscSub.type = "triangle";
  const oscOnLoad = ctx.createOscillator();
  const oscOnHarmonic = ctx.createOscillator();
  const oscOffLoad = ctx.createOscillator();
  if (onLoadWave && offLoadWave) {
    oscOnLoad.setPeriodicWave(onLoadWave);
    oscOnHarmonic.setPeriodicWave(onLoadWave);
    oscOffLoad.setPeriodicWave(offLoadWave);
  } else {
    oscOnLoad.type = "sawtooth";
    oscOnHarmonic.type = "sawtooth";
    oscOffLoad.type = "triangle";
  }

  jitterGain.connect(oscOnLoad.frequency);
  jitterGain.connect(oscOnHarmonic.frequency);
  jitterGain.connect(oscOffLoad.frequency);

  oscSub.connect(subGain);
  oscOnLoad.connect(onLoadGain);
  oscOnHarmonic.connect(harmonicGain);
  harmonicGain.connect(onLoadGain);
  oscOffLoad.connect(offLoadGain);

  subGain.connect(shaper);
  onLoadGain.connect(shaper);
  offLoadGain.connect(shaper);

  shaper.connect(formantHeader);
  formantHeader.connect(formantTailpipe);
  formantTailpipe.connect(throttleCutoff);
  throttleCutoff.connect(fallbackGain);
  fallbackGain.connect(engineGain);

  oscSub.start();
  oscOnLoad.start();
  oscOnHarmonic.start();
  oscOffLoad.start();

  return {
    fallbackGain,
    onLoadGain,
    offLoadGain,
    jitterGain,
    formantHeader,
    formantTailpipe,
    throttleCutoff,
    oscSub,
    oscOnLoad,
    oscOnHarmonic,
    oscOffLoad,
  };
}

function buildAuxiliaryLayers(ctx, noiseSrc, engineMix, masterGain) {
  const oscGearWhine = ctx.createOscillator();
  oscGearWhine.type = "triangle";
  const gearFilter = ctx.createBiquadFilter();
  gearFilter.type = "bandpass";
  gearFilter.frequency.value = 950;
  gearFilter.Q.value = 2.4;
  const gearWhineGain = ctx.createGain();
  gearWhineGain.gain.value = 0;
  oscGearWhine.connect(gearFilter);
  gearFilter.connect(gearWhineGain);
  gearWhineGain.connect(engineMix);

  const turboFilter = ctx.createBiquadFilter();
  turboFilter.type = "bandpass";
  turboFilter.frequency.value = 2600;
  turboFilter.Q.value = 4.2;
  const turboGain = ctx.createGain();
  turboGain.gain.value = 0;
  noiseSrc.connect(turboFilter);
  turboFilter.connect(turboGain);
  turboGain.connect(engineMix);

  const oscMgukA = ctx.createOscillator();
  oscMgukA.type = "triangle";
  const oscMgukB = ctx.createOscillator();
  oscMgukB.type = "sine";
  const mgukBVol = ctx.createGain();
  mgukBVol.gain.value = 0.38;
  const mgukFilter = ctx.createBiquadFilter();
  mgukFilter.type = "bandpass";
  mgukFilter.frequency.value = 950;
  mgukFilter.Q.value = 1.4;
  const mgukGain = ctx.createGain();
  mgukGain.gain.value = 0;
  oscMgukA.connect(mgukFilter);
  oscMgukB.connect(mgukBVol);
  mgukBVol.connect(mgukFilter);
  mgukFilter.connect(mgukGain);
  mgukGain.connect(masterGain);

  const tireFilterA = ctx.createBiquadFilter();
  tireFilterA.type = "bandpass";
  tireFilterA.frequency.value = 960;
  tireFilterA.Q.value = 5.2;
  const tireFilterB = ctx.createBiquadFilter();
  tireFilterB.type = "bandpass";
  tireFilterB.frequency.value = 1740;
  tireFilterB.Q.value = 6.0;
  const tireGain = ctx.createGain();
  tireGain.gain.value = 0;
  const tireBSub = ctx.createGain();
  tireBSub.gain.value = 0.55;
  noiseSrc.connect(tireFilterA);
  noiseSrc.connect(tireFilterB);
  tireFilterA.connect(tireGain);
  tireFilterB.connect(tireBSub);
  tireBSub.connect(tireGain);
  tireGain.connect(masterGain);

  const oscKerb = ctx.createOscillator();
  oscKerb.type = "sawtooth";
  oscKerb.frequency.value = 28;
  const kerbFilter = ctx.createBiquadFilter();
  kerbFilter.type = "lowpass";
  kerbFilter.frequency.value = 155;
  const kerbGain = ctx.createGain();
  kerbGain.gain.value = 0;
  oscKerb.connect(kerbFilter);
  kerbFilter.connect(kerbGain);
  kerbGain.connect(masterGain);

  const gravelFilter = ctx.createBiquadFilter();
  gravelFilter.type = "bandpass";
  gravelFilter.frequency.value = 680;
  gravelFilter.Q.value = 1.1;
  const gravelGain = ctx.createGain();
  gravelGain.gain.value = 0;
  noiseSrc.connect(gravelFilter);
  gravelFilter.connect(gravelGain);
  gravelGain.connect(masterGain);

  const windFilter = ctx.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.frequency.value = 460;
  windFilter.Q.value = 0.85;
  const windGain = ctx.createGain();
  windGain.gain.value = 0;
  noiseSrc.connect(windFilter);
  windFilter.connect(windGain);
  windGain.connect(masterGain);

  const scrapeFilter = ctx.createBiquadFilter();
  scrapeFilter.type = "bandpass";
  scrapeFilter.frequency.value = 2100;
  scrapeFilter.Q.value = 2.6;
  const scrapeGain = ctx.createGain();
  scrapeGain.gain.value = 0;
  noiseSrc.connect(scrapeFilter);
  scrapeFilter.connect(scrapeGain);
  scrapeGain.connect(masterGain);

  oscGearWhine.start();
  oscMgukA.start();
  oscMgukB.start();
  oscKerb.start();

  return {
    oscGearWhine,
    gearFilter,
    gearWhineGain,
    turboFilter,
    turboGain,
    oscMgukA,
    oscMgukB,
    mgukFilter,
    mgukGain,
    tireFilterA,
    tireFilterB,
    tireGain,
    oscKerb,
    kerbGain,
    gravelFilter,
    gravelGain,
    windFilter,
    windGain,
    scrapeFilter,
    scrapeGain,
  };
}

/**
 * Web Audio vehicle soundscape: AudioWorklet combustion & exhaust waveguide (with
 * PeriodicWave fallback), sequential gearbox whine, MGU-K inverter, tunnel acoustics,
 * surface feedback, and one-shot racing chimes.
 */
export function createEngineAudio({ initialMuted = false, initialMusicEnabled = true } = {}) {
  let ctx = null;
  let masterGain = null;
  let sfxBus = null;
  let noiseBuffer = null;
  let tunnelSend = null;
  let engineGain = null;
  let workletSilkFilter = null;
  let fallback = null;
  let aux = null;
  let workletNode = null;
  let workletReady = false;
  let workletBlobUrl = null;

  let muted = initialMuted;
  let engineSilent = false;
  let started = false;
  let shouldResumeAfterHidden = false;
  let lastResumeTryMs = 0;
  let lastGear = 1;
  let lastAeroMode = "Z";
  let lastHitBurstSeq = 0;
  let lastCollisionAudioAt = 0;
  let lastDownshiftTimer = 0;
  let lastNearMissTimer = 0;
  let lastNearMissChimeAt = -99;
  let lastOverdriveTimer = 0;
  let lastDuelWinTimer = 0;
  let lastOvertakeReady = false;
  let lastOvertakeChimeAt = -99;
  let lastLap = 0;
  let lastFinished = false;
  let shiftCutUntil = 0;
  let downshiftBlipUntil = 0;
  let nextCrackleAt = 0;

  const modeSfx = createModeSfx({
    getContext: () => ctx,
    getBus: () => sfxBus,
    isMuted: () => muted,
  });

  const sfx = createSfxPlayer({
    getContext: () => ctx,
    getMasterGain: () => masterGain,
    getSfxBus: () => sfxBus,
    getNoiseBuffer: () => noiseBuffer,
    isMuted: () => muted,
  });

  const music = createPsytranceMusic({
    getContext: () => ctx,
    getNoiseBuffer: () => noiseBuffer,
    initialEnabled: initialMusicEnabled,
    initialMuted: muted,
  });

  function initAudioWorkletEngine() {
    if (
      !ctx?.audioWorklet ||
      typeof AudioWorkletNode === "undefined" ||
      typeof Blob === "undefined" ||
      typeof URL?.createObjectURL !== "function"
    ) {
      return;
    }

    const blob = new Blob([ENGINE_WORKLET_SOURCE], { type: "application/javascript" });
    workletBlobUrl = URL.createObjectURL(blob);

    ctx.audioWorklet
      .addModule(workletBlobUrl)
      .then(() => {
        if (!ctx || ctx.state === "closed" || !engineGain) return;
        const node = new AudioWorkletNode(ctx, "combustion-engine-processor", {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });

        const warmthShelf = ctx.createBiquadFilter();
        warmthShelf.type = "lowshelf";
        warmthShelf.frequency.value = 140;
        warmthShelf.gain.value = 5.2;

        const silkRolloff = ctx.createBiquadFilter();
        silkRolloff.type = "lowpass";
        silkRolloff.frequency.value = 2150;
        silkRolloff.Q.value = 0.65;
        workletSilkFilter = silkRolloff;

        const workletGain = ctx.createGain();
        workletGain.gain.value = 0;

        node.onprocessorerror = () => {
          workletReady = false;
          if (ctx && ctx.state !== "closed") {
            const t = ctx.currentTime;
            workletGain.gain.setTargetAtTime(0, t, 0.03);
            fallback?.fallbackGain.gain.setTargetAtTime(1.0, t, 0.03);
          }
        };

        node.connect(warmthShelf);
        warmthShelf.connect(silkRolloff);
        silkRolloff.connect(workletGain);
        workletGain.connect(engineGain);

        workletNode = node;
        workletReady = true;

        const now = ctx.currentTime;
        workletGain.gain.setTargetAtTime(1.25, now, 0.06);
        fallback?.fallbackGain.gain.setTargetAtTime(0, now, 0.06);
      })
      .catch(() => {
        workletReady = false;
      });
  }

  function playSilentUnlockBuffer() {
    if (!ctx || ctx.state === "closed") return;
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore unlock quirk errors
    }
  }

  function resumeContext() {
    if (!ctx) return Promise.resolve(false);
    if (ctx.state === "closed") {
      workletNode = null;
      workletReady = false;
      started = false;
      return init();
    }
    if (ctx.state === "suspended" || ctx.state === "interrupted") {
      playSilentUnlockBuffer();
      return ctx
        .resume()
        .then(() => ctx?.state === "running")
        .catch((error) => {
          console.error("[Audio] Failed to resume AudioContext:", error);
          return false;
        });
    }
    return Promise.resolve(ctx.state === "running");
  }

  function init() {
    if (started) {
      return resumeContext();
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return Promise.resolve(false);

    // Safari's default ambient session is silenced by the iPhone Silent switch.
    const audioSession = globalThis.navigator?.audioSession;
    if (audioSession) {
      audioSession.type = "playback";
    }

    ctx = new AudioCtx();
    noiseBuffer = createNoiseBuffer(ctx);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 12;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.12;
    limiter.connect(ctx.destination);

    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : MASTER_VOLUME;
    masterGain.connect(limiter);
    sfxBus = createSfxBus(ctx, masterGain);

    const engineMix = ctx.createGain();
    engineMix.gain.value = 1.0;
    tunnelSend = setupTunnelBus(ctx, engineMix, masterGain);

    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineGain.connect(engineMix);

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    const warmNoiseSrc = ctx.createBufferSource();
    warmNoiseSrc.buffer = createWarmNoiseBuffer(ctx);
    warmNoiseSrc.loop = true;

    fallback = buildFallbackEngine(ctx, noiseSrc, engineGain);
    aux = buildAuxiliaryLayers(ctx, warmNoiseSrc, engineMix, masterGain);
    initAudioWorkletEngine();

    noiseSrc.start();
    warmNoiseSrc.start();
    started = true;
    if (!muted && music.isEnabled()) {
      music.unlock();
    }
    return resumeContext();
  }

  function onGlobalResumeGesture() {
    if (!started) return;
    if (ctx && ctx.state !== "running") {
      resumeContext();
    }
  }

  function onVisibilityOrPageShow() {
    if (!started || !ctx) return;
    if (globalThis.document?.hidden) {
      if (ctx.state === "running" && !shouldResumeAfterHidden) {
        shouldResumeAfterHidden = true;
        ctx.suspend().catch((error) => {
          console.error("[Audio] Failed to suspend audio while the page is hidden:", error);
        });
      }
      return;
    }
    if (shouldResumeAfterHidden) {
      shouldResumeAfterHidden = false;
      resumeContext();
      return;
    }
    if (ctx.state !== "running") {
      resumeContext();
    }
  }

  const RESUME_EVENTS = ["touchstart", "touchend", "pointerdown", "click"];
  for (const ev of RESUME_EVENTS) {
    globalThis.document?.addEventListener(ev, onGlobalResumeGesture, {
      capture: true,
      passive: true,
    });
  }
  globalThis.document?.addEventListener("visibilitychange", onVisibilityOrPageShow);
  globalThis.window?.addEventListener("pageshow", onVisibilityOrPageShow);
  globalThis.window?.addEventListener("focus", onVisibilityOrPageShow);

  function silenceContinuousLayers(now) {
    engineGain.gain.setTargetAtTime(0, now, 0.04);
    aux.gearWhineGain.gain.setTargetAtTime(0, now, 0.04);
    aux.turboGain.gain.setTargetAtTime(0, now, 0.04);
    aux.mgukGain.gain.setTargetAtTime(0, now, 0.04);
    aux.tireGain.gain.setTargetAtTime(0, now, 0.04);
    aux.kerbGain.gain.setTargetAtTime(0, now, 0.04);
    aux.gravelGain.gain.setTargetAtTime(0, now, 0.04);
    aux.windGain.gain.setTargetAtTime(0, now, 0.04);
    aux.scrapeGain.gain.setTargetAtTime(0, now, 0.04);
    tunnelSend.gain.setTargetAtTime(0, now, 0.05);
  }

  function syncTrackers(car) {
    lastGear = car.gear || 1;
    lastLap = car.lap || 0;
    lastAeroMode = car.aeroMode || "Z";
    lastHitBurstSeq = car.hitBurstSeq || 0;
    lastDownshiftTimer = car.downshiftPopTimer || 0;
    lastNearMissTimer = car.nearMissTimer || 0;
    lastOverdriveTimer = car.overdriveTimer || 0;
    lastDuelWinTimer = car.duelWinTimer || 0;
    lastOvertakeReady = Boolean(car.overtakeReady);
  }

  function triggerEventSounds(car, now) {
    if (car.gear > lastGear && car.speed > 15) {
      shiftCutUntil = now + 0.052;
      sfx.playUpshift(car.gear);
      if (car.gear >= 3) {
        sfx.playWastegateChirp();
        music.triggerEvent("shift");
      }
    } else if (
      (car.gear < lastGear && car.speed > 12) ||
      (car.downshiftPopTimer > lastDownshiftTimer + 0.02 && car.speed > 12)
    ) {
      downshiftBlipUntil = now + 0.09;
      if (now >= nextCrackleAt) {
        sfx.playOverrunCrackles();
        nextCrackleAt = now + 0.14;
      }
    }
    lastGear = car.gear;
    lastDownshiftTimer = car.downshiftPopTimer || 0;

    if (car.aeroMode && car.aeroMode !== lastAeroMode) {
      if (car.speed > 5) {
        sfx.playAeroActuator(car.aeroMode);
        music.triggerEvent(car.aeroMode === "X" ? "aero_x" : "aero_z");
      }
      lastAeroMode = car.aeroMode;
    }

    const nearMiss = car.nearMissTimer || 0;
    if (
      nearMiss > lastNearMissTimer + 0.25 &&
      car.speed > 18 &&
      now - lastNearMissChimeAt >= 0.55
    ) {
      sfx.playChime("near_miss");
      lastNearMissChimeAt = now;
    }
    lastNearMissTimer = nearMiss;

    const odTimer = car.overdriveTimer || 0;
    if (odTimer > lastOverdriveTimer + 0.5 && car.speed > 10) {
      sfx.playOverdriveIgnite();
    }
    lastOverdriveTimer = odTimer;

    const dwTimer = car.duelWinTimer || 0;
    if (dwTimer > lastDuelWinTimer + 0.5 && car.speed > 15) {
      sfx.playDuelWin();
    }
    lastDuelWinTimer = dwTimer;

    const burstSeq = car.hitBurstSeq || 0;
    if (burstSeq === 0 && lastHitBurstSeq !== 0) {
      lastHitBurstSeq = 0;
    } else if (burstSeq !== lastHitBurstSeq) {
      lastHitBurstSeq = burstSeq;
      if (now - lastCollisionAudioAt >= 0.07) {
        lastCollisionAudioAt = now;
        const sev = clamp(car.hitBurstSeverity || 0.5, 0.25, 1.0);
        const kind = car.hitBurstKind === "car" ? "car" : "wall";
        sfx.playCollision(sev, kind, car.trackSurface === "tunnel");
        if (sev > 0.35) {
          music.triggerEvent("collision");
        }
      }
    }

    if (
      car.overtakeReady &&
      !lastOvertakeReady &&
      car.speed > 15 &&
      now - lastOvertakeChimeAt >= 5.0
    ) {
      sfx.playChime("overtake_ready");
      lastOvertakeChimeAt = now;
    }
    lastOvertakeReady = Boolean(car.overtakeReady);

    const lap = car.lap || 0;
    if (lastLap >= 1 && lap > lastLap) {
      sfx.playChime("lap");
      music.triggerEvent("lap");
    }
    lastLap = lap;
  }

  function updateEngineVoice(car, rpm, speed, now) {
    const isIdle = speed < 4.5 && !car.isBraking;
    const blip = clamp((downshiftBlipUntil - now) / 0.09, 0, 1);
    const throttle = isIdle
      ? 0.15
      : Math.max(blip, car.isBraking ? 0.05 : (car.throttleInput ?? 1));
    const onLimiter = rpm > 0.965 && !car.isBraking && speed > 65;
    const limiterBounce = onLimiter ? Math.sin(now * 145) * 6 : 0;
    const firingHz = 42 + rpm * 250 + blip * 30 + limiterBounce;
    const shiftGainFactor = now < shiftCutUntil ? 0.18 : 1.0;

    if (workletReady && workletNode) {
      const p = workletNode.parameters;
      p.get("firingHz")?.setTargetAtTime(firingHz, now, 0.018);
      p.get("throttle")?.setTargetAtTime(throttle, now, 0.03);
      p.get("braking")?.setTargetAtTime(car.isBraking ? 1 : 0, now, 0.025);
      p.get("boosting")?.setTargetAtTime(car.isBoosting ? 1 : 0, now, 0.025);
      p.get("limiter")?.setTargetAtTime(onLimiter ? 1 : 0, now, 0.015);
      p.get("shiftCut")?.setTargetAtTime(now < shiftCutUntil ? 1 : 0, now, 0.008);
      if (workletSilkFilter) {
        const targetCutoff = car.isBraking
          ? 1680
          : 2050 + rpm * 520 + (car.isBoosting ? 360 : 0) + (car.aeroMode === "X" ? 180 : 0);
        workletSilkFilter.frequency.setTargetAtTime(clamp(targetCutoff, 1600, 3150), now, 0.05);
      }
    } else if (fallback) {
      fallback.oscSub.frequency.setTargetAtTime(firingHz * 0.5, now, 0.022);
      fallback.oscOnLoad.frequency.setTargetAtTime(firingHz, now, 0.022);
      fallback.oscOnHarmonic.frequency.setTargetAtTime(firingHz * 1.498, now, 0.022);
      fallback.oscOffLoad.frequency.setTargetAtTime(firingHz, now, 0.022);
      fallback.onLoadGain.gain.setTargetAtTime(0.22 + throttle * 0.56, now, 0.04);
      fallback.offLoadGain.gain.setTargetAtTime(0.68 - throttle * 0.56, now, 0.04);
      fallback.jitterGain.gain.setTargetAtTime(isIdle ? 2.6 : 1.5 + rpm * 1.8, now, 0.05);
      fallback.formantHeader.frequency.setTargetAtTime(175 + rpm * 60, now, 0.05);
      fallback.formantTailpipe.frequency.setTargetAtTime(
        680 + rpm * 240 + (car.isBoosting ? 90 : 0),
        now,
        0.05,
      );
      const cutoff = clamp(
        420 + rpm * 1150 + (car.isBoosting ? 240 : 0) - (car.isBraking ? 380 : 0),
        360,
        1850,
      );
      fallback.throttleCutoff.frequency.setTargetAtTime(cutoff, now, 0.04);
    }

    const baseLevel = isIdle ? 0.22 : car.isBraking ? 0.26 : 0.34;
    engineGain.gain.setTargetAtTime(engineSilent ? 0 : baseLevel * shiftGainFactor, now, 0.025);
    return shiftGainFactor;
  }

  function updateAuxAndSurfaces(car, rpm, speed, shiftGainFactor, now) {
    tunnelSend.gain.setTargetAtTime(car.trackSurface === "tunnel" ? 0.42 : 0, now, 0.06);

    const gearWhineHz = clamp(320 + speed * 14.5, 320, 1650);
    const gearWhineVol =
      speed > 12 ? clamp((speed - 12) / 70, 0, 1) * (car.isBraking ? 0.009 : 0.014) : 0;
    aux.oscGearWhine.frequency.setTargetAtTime(gearWhineHz, now, 0.03);
    aux.gearFilter.frequency.setTargetAtTime(gearWhineHz * 1.05, now, 0.03);
    aux.gearWhineGain.gain.setTargetAtTime(gearWhineVol * shiftGainFactor, now, 0.04);

    const turboLevel =
      rpm > 0.62 && !car.isBraking ? ((rpm - 0.62) / 0.38) * 0.014 * shiftGainFactor : 0;
    aux.turboFilter.frequency.setTargetAtTime(1900 + rpm * 1200, now, 0.04);
    aux.turboGain.gain.setTargetAtTime(turboLevel, now, 0.04);

    const mgukActive = Math.abs(car.mgukLoad || 0);
    const mgukFreq =
      car.mgukLoad < 0 ? 620 - rpm * 180 : 380 + rpm * 300 + (car.overtakeReady ? 65 : 0);
    aux.oscMgukA.frequency.setTargetAtTime(mgukFreq, now, 0.04);
    aux.oscMgukB.frequency.setTargetAtTime(mgukFreq * 1.5, now, 0.04);
    aux.mgukFilter.frequency.setTargetAtTime(mgukFreq * 1.15, now, 0.04);
    aux.mgukGain.gain.setTargetAtTime(speed > 10 ? mgukActive * 0.0045 : 0, now, 0.04);

    const slipMag = clamp((Math.abs(car.slipAngle || 0) - 0.085) * 3.8, 0, 1);
    const tireVol = speed > 8 && car.surfaceType !== "runoff" ? slipMag * 0.075 : 0;
    aux.tireFilterA.frequency.setTargetAtTime(920 + slipMag * 190, now, 0.03);
    aux.tireFilterB.frequency.setTargetAtTime(1680 + slipMag * 280, now, 0.03);
    aux.tireGain.gain.setTargetAtTime(tireVol, now, 0.03);

    const kerbMag = car.kerbIntensity || 0;
    aux.oscKerb.frequency.setTargetAtTime(20 + clamp(speed * 0.35, 0, 26), now, 0.03);
    aux.kerbGain.gain.setTargetAtTime(speed > 6 ? kerbMag * 0.15 : 0, now, 0.025);

    const isRunoff = car.surfaceType === "runoff" && speed > 5;
    const gravelLevel = isRunoff ? clamp(speed / 35, 0.25, 1) * 0.16 : 0;
    aux.gravelFilter.frequency.setTargetAtTime(520 + clamp(speed * 10, 0, 420), now, 0.04);
    aux.gravelGain.gain.setTargetAtTime(gravelLevel, now, 0.03);

    const aeroRatio = clamp(speed / 85, 0, 1);
    const modeXWindBoost = car.aeroMode === "X" ? 1.45 : 0.85;
    const slipWindBoost = car.slipstreamActive ? 1.2 : 1.0;
    aux.windFilter.frequency.setTargetAtTime(300 + aeroRatio * 740 * modeXWindBoost, now, 0.05);
    aux.windGain.gain.setTargetAtTime(
      aeroRatio * aeroRatio * 0.055 * modeXWindBoost * slipWindBoost,
      now,
      0.05,
    );

    const scrapeLevel = car.isWallScraping ? clamp(car.wallScrapeIntensity || 0.4, 0.2, 1.0) : 0;
    const inTunnel = car.trackSurface === "tunnel";
    aux.scrapeFilter.frequency.setTargetAtTime(
      (inTunnel ? 2450 : 1850) + scrapeLevel * 1200,
      now,
      0.03,
    );
    aux.scrapeGain.gain.setTargetAtTime(scrapeLevel * (inTunnel ? 0.14 : 0.1), now, 0.025);
  }

  function update(car, uiState = null) {
    if (!started || !ctx || !car) return;
    if (ctx.state !== "running") {
      if (
        !globalThis.document?.hidden &&
        (ctx.state === "interrupted" || ctx.state === "suspended")
      ) {
        const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (nowMs - lastResumeTryMs > 1200) {
          lastResumeTryMs = nowMs;
          ctx.resume().catch(() => {});
        }
      }
      return;
    }
    const now = ctx.currentTime;

    const phase = uiState?.phase;
    const isFinished = Boolean(car.finished) || phase === "finished";
    if (isFinished && !lastFinished) {
      sfx.playChime("finish");
      music.triggerEvent("finish");
    }
    lastFinished = isFinished;

    music.update(car, uiState);

    const blockedByUi =
      isFinished || phase === "menu" || phase === "paused" || (!phase && isOverlayBlockingAudio());
    if (blockedByUi) {
      syncTrackers(car);
      silenceContinuousLayers(now);
      return;
    }

    triggerEventSounds(car, now);

    const rpm = clamp(safeNum(car.rpmRatio, 0.25), 0.18, 1.0);
    const speed = safeNum(car.speed, 0);
    const shiftGainFactor = updateEngineVoice(car, rpm, speed, now);
    updateAuxAndSurfaces(car, rpm, speed, shiftGainFactor, now);
  }

  function toggleMute() {
    muted = !muted;
    if (!muted) init();
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, ctx.currentTime, 0.02);
    }
    music.setMuted(muted);
    return muted;
  }

  function toggleMusic() {
    const next = music.setEnabled(!music.isEnabled());
    if (next && !muted) init();
    return next;
  }

  function setMusicEnabled(enabled) {
    const next = music.setEnabled(enabled);
    if (next && !muted) init();
    return next;
  }

  function playChime(kind) {
    if (!muted && started && ctx && ctx.state !== "running") {
      resumeContext();
    }
    sfx.playChime(kind);
    if (kind === "radio" || kind === "lesson") return;
    music.triggerEvent(kind === "menu_modes" ? "menu_confirm" : kind);
  }

  function triggerMusicEvent(kind, meta = null) {
    if (!muted && started && ctx && ctx.state !== "running") {
      resumeContext();
    }
    music.triggerEvent(kind, meta);
  }

  function destroy() {
    music.destroy();
    for (const ev of RESUME_EVENTS) {
      globalThis.document?.removeEventListener(ev, onGlobalResumeGesture, { capture: true });
    }
    globalThis.document?.removeEventListener("visibilitychange", onVisibilityOrPageShow);
    globalThis.window?.removeEventListener("pageshow", onVisibilityOrPageShow);
    globalThis.window?.removeEventListener("focus", onVisibilityOrPageShow);
    if (workletBlobUrl && typeof URL?.revokeObjectURL === "function") {
      URL.revokeObjectURL(workletBlobUrl);
      workletBlobUrl = null;
    }
    workletNode = null;
    workletSilkFilter = null;
    workletReady = false;
    sfxBus = null;
    modeSfx.dispose();
    if (ctx && ctx.state !== "closed") {
      ctx.close().catch(() => {});
    }
    ctx = null;
    started = false;
  }

  return {
    unlock: init,
    update,
    playChime,
    triggerMusicEvent,
    toggleMute,
    toggleMusic,
    setMusicEnabled,
    setEngineSilent: (silent) => {
      engineSilent = Boolean(silent);
    },
    modeSfx,
    nextTrack: () => music.nextTrack(),
    getTrackInfo: () => music.getTrackInfo(),
    isMusicEnabled: () => music.isEnabled(),
    destroy,
    isMuted: () => muted,
  };
}
