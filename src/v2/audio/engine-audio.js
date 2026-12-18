import { clamp } from "../../utils/math.js";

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

function safeNum(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function createCombustionWaves(ctx) {
  if (typeof ctx.createPeriodicWave !== "function") {
    return { onLoadWave: null, offLoadWave: null };
  }
  // Asymmetric sharp exhaust pulse harmonics for on-load F1 combustion bark
  const onReal = new Float32Array([0, 0.95, 0.72, 0.56, 0.44, 0.31, 0.24, 0.16, 0.11, 0.07, 0.04]);
  const onImag = new Float32Array([0, 0.2, -0.35, 0.28, -0.18, 0.14, -0.09, 0.06, -0.04, 0.02, 0]);

  // Hollower overrun/coasting pulse (stronger odd harmonics, softer top end)
  const offReal = new Float32Array([0, 0.8, 0.28, 0.48, 0.18, 0.26, 0.1, 0.12, 0.05, 0.04, 0.02]);
  const offImag = new Float32Array([0, 0.1, -0.12, 0.1, -0.08, 0.06, -0.03, 0.02, 0, 0, 0]);

  return {
    onLoadWave: ctx.createPeriodicWave(onReal, onImag, { disableNormalization: false }),
    offLoadWave: ctx.createPeriodicWave(offReal, offImag, { disableNormalization: false }),
  };
}

function isOverlayBlockingAudio() {
  if (typeof document === "undefined") return false;
  const startEl = document.getElementById("start-overlay");
  const pauseEl = document.getElementById("pause-overlay");
  const startVisible = startEl && !startEl.classList.contains("hidden");
  const pauseVisible = pauseEl && !pauseEl.classList.contains("hidden");
  return Boolean(startVisible || pauseVisible);
}

export function createEngineAudio({ initialMuted = false } = {}) {
  let ctx = null;
  let masterGain = null;
  let noiseBuffer = null;

  let engineMix = null;
  let tunnelSend = null;
  let throttleCutoff = null;
  let formantHeader = null;
  let formantTailpipe = null;
  let formantAirbox = null;
  let engineGain = null;
  let onLoadGain = null;
  let offLoadGain = null;
  let limiterDepthGain = null;

  let oscSub = null;
  let oscOnLoad = null;
  let oscOnHarmonic = null;
  let oscOffLoad = null;
  let jitterGain = null;
  let exhaustGasGain = null;

  let oscGearWhine = null;
  let gearFilter = null;
  let gearWhineGain = null;

  let turboFilter = null;
  let turboGain = null;

  let oscMgukA = null;
  let oscMgukB = null;
  let mgukFilter = null;
  let mgukGain = null;

  let tireFilterA = null;
  let tireFilterB = null;
  let tireGain = null;
  let oscKerb = null;
  let kerbGain = null;
  let gravelFilter = null;
  let gravelGain = null;
  let windFilter = null;
  let windGain = null;

  let muted = initialMuted;
  let started = false;
  let lastGear = 1;
  let lastAeroMode = "Z";
  let lastWallTimer = 0;
  let lastCarTimer = 0;
  let lastDownshiftTimer = 0;
  let lastOvertakeReady = false;
  let lastLap = 0;
  let shiftCutUntil = 0;
  let downshiftBlipUntil = 0;
  let nextCrackleAt = 0;

  function playNoiseBurst(centerFreq, q, duration, volume, filterType = "bandpass", delay = 0) {
    if (!ctx || !noiseBuffer || !masterGain || muted) return;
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
    if (!ctx || !masterGain || muted) return;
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
    if (!started || !ctx || ctx.state !== "running" || muted) return;
    if (kind === "overtake") {
      playTone(587, 587, 0.05, 0.04, "triangle", 0);
      playTone(880, 880, 0.05, 0.04, "triangle", 0.045);
      playTone(1175, 1175, 0.09, 0.05, "triangle", 0.09);
    } else if (kind === "apex_x") {
      playTone(880, 920, 0.06, 0.05, "triangle", 0);
      playTone(1320, 1340, 0.08, 0.05, "triangle", 0.055);
    } else if (kind === "final_lap") {
      playTone(784, 784, 0.065, 0.045, "triangle", 0);
      playTone(988, 988, 0.065, 0.045, "triangle", 0.065);
      playTone(1318, 1318, 0.14, 0.06, "triangle", 0.13);
    } else {
      playTone(1046, 1120, 0.07, 0.04, "triangle", 0);
    }
  }

  function playWastegateChirp() {
    playNoiseBurst(2950, 3.4, 0.065, 0.055);
    playTone(2400, 1180, 0.06, 0.028, "triangle");
  }

  function playOverrunCrackles() {
    playNoiseBurst(310, 1.5, 0.055, 0.12, "bandpass", 0);
    playNoiseBurst(1650, 2.2, 0.035, 0.065, "bandpass", 0.028);
    if (Math.random() > 0.35) {
      playNoiseBurst(420, 1.8, 0.045, 0.09, "bandpass", 0.085);
    }
  }

  function playAeroActuatorSound(nextMode) {
    if (nextMode === "X") {
      playNoiseBurst(1350, 1.8, 0.09, 0.13);
      playTone(620, 1180, 0.075, 0.045, "triangle");
    } else {
      playNoiseBurst(620, 2.2, 0.07, 0.11);
      playTone(480, 210, 0.065, 0.055, "triangle");
    }
  }

  function playCollisionSound(severity = 1) {
    const s = clamp(severity, 0.4, 1.2);
    playTone(118, 34, 0.15, 0.24 * s, "triangle");
    playNoiseBurst(2100, 1.1, 0.12, 0.16 * s);
  }

  function setupTunnelBus(ctxRef, sourceNode, destinationNode) {
    const dryGain = ctxRef.createGain();
    dryGain.gain.value = 1.0;
    sourceNode.connect(dryGain);
    dryGain.connect(destinationNode);

    tunnelSend = ctxRef.createGain();
    tunnelSend.gain.value = 0;

    const delayL = ctxRef.createDelay(0.1);
    delayL.delayTime.value = 0.021;
    const delayR = ctxRef.createDelay(0.1);
    delayR.delayTime.value = 0.034;

    const feedback = ctxRef.createGain();
    feedback.gain.value = 0.3;

    const dampFilter = ctxRef.createBiquadFilter();
    dampFilter.type = "lowpass";
    dampFilter.frequency.value = 1850;

    const merger = ctxRef.createChannelMerger(2);

    sourceNode.connect(tunnelSend);
    tunnelSend.connect(delayL);
    tunnelSend.connect(delayR);

    delayR.connect(feedback);
    feedback.connect(delayL);

    delayL.connect(merger, 0, 0);
    delayR.connect(merger, 0, 1);
    merger.connect(dampFilter);
    dampFilter.connect(destinationNode);
  }

  function init() {
    if (started) {
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    noiseBuffer = createNoiseBuffer(ctx);
    const { onLoadWave, offLoadWave } = createCombustionWaves(ctx);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 12;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.12;
    limiter.connect(ctx.destination);

    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.28;
    masterGain.connect(limiter);

    engineMix = ctx.createGain();
    engineMix.gain.value = 1.0;
    setupTunnelBus(ctx, engineMix, masterGain);

    // Shared looping noise source across engine turbulence, turbo, tires, gravel, wind
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    // Micro-FM combustion jitter removes robotic synthesizer periodicity
    const jitterFilter = ctx.createBiquadFilter();
    jitterFilter.type = "lowpass";
    jitterFilter.frequency.value = 58;
    jitterGain = ctx.createGain();
    jitterGain.gain.value = 4.5;
    noiseSrc.connect(jitterFilter);
    jitterFilter.connect(jitterGain);

    // Pre-shaper turbulent exhaust gas noise (intermodulates with cylinder waves!)
    const exhaustGasFilter = ctx.createBiquadFilter();
    exhaustGasFilter.type = "bandpass";
    exhaustGasFilter.frequency.value = 280;
    exhaustGasFilter.Q.value = 0.9;
    exhaustGasGain = ctx.createGain();
    exhaustGasGain.gain.value = 0.14;
    noiseSrc.connect(exhaustGasFilter);
    exhaustGasFilter.connect(exhaustGasGain);

    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(2.4);
    shaper.oversample = "none";

    // Physical exhaust pipe & airbox acoustic formants
    formantHeader = ctx.createBiquadFilter();
    formantHeader.type = "peaking";
    formantHeader.frequency.value = 270;
    formantHeader.Q.value = 2.5;
    formantHeader.gain.value = 6.5;

    formantTailpipe = ctx.createBiquadFilter();
    formantTailpipe.type = "peaking";
    formantTailpipe.frequency.value = 1120;
    formantTailpipe.Q.value = 3.0;
    formantTailpipe.gain.value = 7.5;

    formantAirbox = ctx.createBiquadFilter();
    formantAirbox.type = "peaking";
    formantAirbox.frequency.value = 2650;
    formantAirbox.Q.value = 2.2;
    formantAirbox.gain.value = 4.0;

    throttleCutoff = ctx.createBiquadFilter();
    throttleCutoff.type = "lowpass";
    throttleCutoff.frequency.value = 1200;
    throttleCutoff.Q.value = 1.2;

    const limiterGate = ctx.createGain();
    limiterGate.gain.value = 1.0;
    const limiterLfo = ctx.createOscillator();
    limiterLfo.type = "square";
    limiterLfo.frequency.value = 24;
    limiterDepthGain = ctx.createGain();
    limiterDepthGain.gain.value = 0;
    limiterLfo.connect(limiterDepthGain);
    limiterDepthGain.connect(limiterGate.gain);

    engineGain = ctx.createGain();
    engineGain.gain.value = 0;

    onLoadGain = ctx.createGain();
    onLoadGain.gain.value = 0.72;
    offLoadGain = ctx.createGain();
    offLoadGain.gain.value = 0.15;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.42;
    const harmonicGain = ctx.createGain();
    harmonicGain.gain.value = 0.36;

    oscSub = ctx.createOscillator();
    oscSub.type = "triangle";

    oscOnLoad = ctx.createOscillator();
    oscOnHarmonic = ctx.createOscillator();
    oscOffLoad = ctx.createOscillator();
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
    exhaustGasGain.connect(shaper);

    shaper.connect(formantHeader);
    formantHeader.connect(formantTailpipe);
    formantTailpipe.connect(formantAirbox);
    formantAirbox.connect(throttleCutoff);
    throttleCutoff.connect(limiterGate);
    limiterGate.connect(engineGain);
    engineGain.connect(engineMix);

    // Straight-cut sequential racing gearbox whine (tracks vehicle speed!)
    oscGearWhine = ctx.createOscillator();
    oscGearWhine.type = "triangle";
    gearFilter = ctx.createBiquadFilter();
    gearFilter.type = "bandpass";
    gearFilter.frequency.value = 950;
    gearFilter.Q.value = 2.6;
    gearWhineGain = ctx.createGain();
    gearWhineGain.gain.value = 0;
    oscGearWhine.connect(gearFilter);
    gearFilter.connect(gearWhineGain);
    gearWhineGain.connect(engineMix);

    // Turbo spool intake air layer
    turboFilter = ctx.createBiquadFilter();
    turboFilter.type = "bandpass";
    turboFilter.frequency.value = 2600;
    turboFilter.Q.value = 4.6;
    turboGain = ctx.createGain();
    turboGain.gain.value = 0;
    noiseSrc.connect(turboFilter);
    turboFilter.connect(turboGain);
    turboGain.connect(engineMix);

    // F1 2026 MGU-K hybrid electric inverter
    oscMgukA = ctx.createOscillator();
    oscMgukA.type = "triangle";
    oscMgukB = ctx.createOscillator();
    oscMgukB.type = "sine";
    const mgukBVol = ctx.createGain();
    mgukBVol.gain.value = 0.4;
    mgukFilter = ctx.createBiquadFilter();
    mgukFilter.type = "bandpass";
    mgukFilter.frequency.value = 950;
    mgukFilter.Q.value = 1.5;
    mgukGain = ctx.createGain();
    mgukGain.gain.value = 0;
    oscMgukA.connect(mgukFilter);
    oscMgukB.connect(mgukBVol);
    mgukBVol.connect(mgukFilter);
    mgukFilter.connect(mgukGain);
    mgukGain.connect(masterGain);

    // Dual-formant singing rubber tire howl (much more realistic than flat bandpass hiss)
    tireFilterA = ctx.createBiquadFilter();
    tireFilterA.type = "bandpass";
    tireFilterA.frequency.value = 960;
    tireFilterA.Q.value = 5.2;
    tireFilterB = ctx.createBiquadFilter();
    tireFilterB.type = "bandpass";
    tireFilterB.frequency.value = 1740;
    tireFilterB.Q.value = 6.0;
    tireGain = ctx.createGain();
    tireGain.gain.value = 0;
    const tireBSub = ctx.createGain();
    tireBSub.gain.value = 0.55;
    noiseSrc.connect(tireFilterA);
    noiseSrc.connect(tireFilterB);
    tireFilterA.connect(tireGain);
    tireFilterB.connect(tireBSub);
    tireBSub.connect(tireGain);
    tireGain.connect(masterGain);

    // Dedicated rhythmic kerb rumble
    oscKerb = ctx.createOscillator();
    oscKerb.type = "sawtooth";
    oscKerb.frequency.value = 28;
    const kerbFilter = ctx.createBiquadFilter();
    kerbFilter.type = "lowpass";
    kerbFilter.frequency.value = 155;
    kerbGain = ctx.createGain();
    kerbGain.gain.value = 0;
    oscKerb.connect(kerbFilter);
    kerbFilter.connect(kerbGain);
    kerbGain.connect(masterGain);

    // Runoff gravel crunch
    gravelFilter = ctx.createBiquadFilter();
    gravelFilter.type = "bandpass";
    gravelFilter.frequency.value = 680;
    gravelFilter.Q.value = 1.1;
    gravelGain = ctx.createGain();
    gravelGain.gain.value = 0;
    noiseSrc.connect(gravelFilter);
    gravelFilter.connect(gravelGain);
    gravelGain.connect(masterGain);

    // Aero wind rush
    windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 460;
    windFilter.Q.value = 0.85;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noiseSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);

    oscSub.start();
    oscOnLoad.start();
    oscOnHarmonic.start();
    oscOffLoad.start();
    limiterLfo.start();
    oscGearWhine.start();
    oscMgukA.start();
    oscMgukB.start();
    oscKerb.start();
    noiseSrc.start();
    started = true;
  }

  function silenceContinuousLayers(now) {
    engineGain.gain.setTargetAtTime(0, now, 0.04);
    limiterDepthGain.gain.setTargetAtTime(0, now, 0.03);
    gearWhineGain.gain.setTargetAtTime(0, now, 0.04);
    turboGain.gain.setTargetAtTime(0, now, 0.04);
    mgukGain.gain.setTargetAtTime(0, now, 0.04);
    tireGain.gain.setTargetAtTime(0, now, 0.04);
    kerbGain.gain.setTargetAtTime(0, now, 0.04);
    gravelGain.gain.setTargetAtTime(0, now, 0.04);
    windGain.gain.setTargetAtTime(0, now, 0.04);
    tunnelSend.gain.setTargetAtTime(0, now, 0.05);
  }

  function triggerEventSounds(car, now) {
    if (car.gear > lastGear && car.speed > 15) {
      shiftCutUntil = now + 0.046;
      playNoiseBurst(160, 1.4, 0.055, 0.14, "lowpass");
      if (car.gear >= 3) playWastegateChirp();
    } else if (
      (car.gear < lastGear && car.speed > 12) ||
      (car.downshiftPopTimer > lastDownshiftTimer + 0.02 && car.speed > 12)
    ) {
      downshiftBlipUntil = now + 0.085;
      if (now >= nextCrackleAt) {
        playOverrunCrackles();
        nextCrackleAt = now + 0.14;
      }
    }
    lastGear = car.gear;
    lastDownshiftTimer = car.downshiftPopTimer || 0;

    if (car.aeroMode && car.aeroMode !== lastAeroMode) {
      if (car.speed > 5) playAeroActuatorSound(car.aeroMode);
      lastAeroMode = car.aeroMode;
    }

    if ((car.wallHitTimer || 0) > lastWallTimer + 0.08) {
      playCollisionSound(1.0);
    } else if ((car.carHitTimer || 0) > lastCarTimer + 0.08) {
      playCollisionSound(0.7);
    }
    lastWallTimer = car.wallHitTimer || 0;
    lastCarTimer = car.carHitTimer || 0;

    if (car.overtakeReady && !lastOvertakeReady && car.speed > 15) {
      playTone(1160, 1160, 0.035, 0.04, "triangle", 0);
      playTone(1480, 1480, 0.045, 0.045, "triangle", 0.055);
    }
    lastOvertakeReady = Boolean(car.overtakeReady);

    const lap = car.lap || 0;
    if (lastLap >= 1 && lap > lastLap) {
      playTone(784, 784, 0.07, 0.045, "triangle", 0);
      playTone(1046, 1046, 0.14, 0.055, "triangle", 0.075);
    }
    lastLap = lap;
  }

  function update(car, uiState = null) {
    if (!started || !ctx || ctx.state !== "running" || !car) return;
    const now = ctx.currentTime;

    const phase = uiState?.phase;
    const blockedByUi =
      phase === "menu" || phase === "paused" || (!phase && isOverlayBlockingAudio());
    if (blockedByUi) {
      lastLap = car.lap || 0;
      lastAeroMode = car.aeroMode || "Z";
      silenceContinuousLayers(now);
      return;
    }

    triggerEventSounds(car, now);

    const rpm = clamp(safeNum(car.rpmRatio, 0.25), 0.18, 1.0);
    const speed = safeNum(car.speed, 0);
    const isIdle = speed < 4.5 && !car.isBraking;
    const blipOffset = now < downshiftBlipUntil ? 40 : 0;
    const onLimiter = rpm > 0.965 && !car.isBraking && speed > 65;
    const limiterBounce = onLimiter ? Math.sin(now * 145) * 6 : 0;
    const firingHz = 56 + rpm * 168 + blipOffset + (car.isBoosting ? 14 : 0) + limiterBounce;
    const shiftGainFactor = now < shiftCutUntil ? 0.18 : 1.0;

    oscSub.frequency.setTargetAtTime(firingHz * 0.5, now, 0.022);
    oscOnLoad.frequency.setTargetAtTime(firingHz, now, 0.022);
    oscOnHarmonic.frequency.setTargetAtTime(firingHz * 1.498, now, 0.022);
    oscOffLoad.frequency.setTargetAtTime(firingHz, now, 0.022);

    // Load-based timbre morphing: rich punchy bark on throttle vs hollow vacuum overrun on brake
    const onWeight = car.isBraking ? 0.22 : 0.78;
    const offWeight = car.isBraking ? 0.68 : 0.12;
    onLoadGain.gain.setTargetAtTime(onWeight, now, 0.04);
    offLoadGain.gain.setTargetAtTime(offWeight, now, 0.04);

    // Cycle-to-cycle combustion irregularity (more pronounced at idle and redline)
    jitterGain.gain.setTargetAtTime(isIdle ? 5.8 : 3.2 + rpm * 3.8, now, 0.05);
    exhaustGasGain.gain.setTargetAtTime(car.isBraking ? 0.08 : 0.12 + rpm * 0.1, now, 0.04);

    // Exhaust pipe formant tracking
    formantHeader.frequency.setTargetAtTime(250 + rpm * 75, now, 0.05);
    formantTailpipe.frequency.setTargetAtTime(
      1020 + rpm * 360 + (car.isBoosting ? 140 : 0),
      now,
      0.05,
    );
    const cutoff = clamp(
      620 + rpm * 2900 + (car.isBoosting ? 550 : 0) - (car.isBraking ? 1100 : 0),
      460,
      4400,
    );
    throttleCutoff.frequency.setTargetAtTime(cutoff, now, 0.035);

    const baseLevel = isIdle ? 0.11 : car.isBraking ? 0.14 : 0.25;
    engineGain.gain.setTargetAtTime(baseLevel * shiftGainFactor, now, 0.022);
    limiterDepthGain.gain.setTargetAtTime(onLimiter ? 0.42 : 0, now, 0.02);

    // Tunnel acoustic slapback
    const inTunnel = car.trackSurface === "tunnel" ? 0.46 : 0;
    tunnelSend.gain.setTargetAtTime(inTunnel, now, 0.06);

    // Straight-cut sequential gearbox whine (continuous with speed, load-gated)
    const gearWhineHz = clamp(390 + speed * 21.5, 390, 2450);
    const gearWhineVol =
      speed > 10 ? clamp((speed - 10) / 70, 0, 1) * (car.isBraking ? 0.024 : 0.036) : 0;
    oscGearWhine.frequency.setTargetAtTime(gearWhineHz, now, 0.03);
    gearFilter.frequency.setTargetAtTime(gearWhineHz * 1.05, now, 0.03);
    gearWhineGain.gain.setTargetAtTime(gearWhineVol * shiftGainFactor, now, 0.04);

    // Turbo spool
    const turboLevel =
      rpm > 0.56 && !car.isBraking ? ((rpm - 0.56) / 0.44) * 0.028 * shiftGainFactor : 0;
    turboFilter.frequency.setTargetAtTime(2400 + rpm * 2100, now, 0.04);
    turboGain.gain.setTargetAtTime(turboLevel, now, 0.04);

    // F1 2026 MGU-K hybrid inverter
    const mgukActive = Math.abs(car.mgukLoad || 0);
    const mgukFreq =
      car.mgukLoad < 0 ? 780 - rpm * 240 : 480 + rpm * 460 + (car.overtakeReady ? 90 : 0);
    oscMgukA.frequency.setTargetAtTime(mgukFreq, now, 0.04);
    oscMgukB.frequency.setTargetAtTime(mgukFreq * 1.5, now, 0.04);
    mgukFilter.frequency.setTargetAtTime(mgukFreq * 1.15, now, 0.04);
    mgukGain.gain.setTargetAtTime(speed > 8 ? mgukActive * 0.032 : 0, now, 0.04);

    // Dual-formant singing tire squeal
    const absSlip = Math.abs(car.slipAngle || 0);
    const slipMag = clamp((absSlip - 0.075) * 4.2, 0, 1);
    const tireVol = speed > 8 && car.surfaceType !== "runoff" ? slipMag * 0.14 : 0;
    tireFilterA.frequency.setTargetAtTime(920 + slipMag * 190, now, 0.03);
    tireFilterB.frequency.setTargetAtTime(1680 + slipMag * 280, now, 0.03);
    tireGain.gain.setTargetAtTime(tireVol, now, 0.03);

    // Kerb rumble
    const kerbMag = car.kerbIntensity || 0;
    oscKerb.frequency.setTargetAtTime(20 + clamp(speed * 0.35, 0, 26), now, 0.03);
    kerbGain.gain.setTargetAtTime(speed > 6 ? kerbMag * 0.15 : 0, now, 0.025);

    // Runoff gravel crunch
    const isRunoff = car.surfaceType === "runoff" && speed > 5;
    const gravelLevel = isRunoff ? clamp(speed / 35, 0.25, 1) * 0.16 : 0;
    gravelFilter.frequency.setTargetAtTime(520 + clamp(speed * 10, 0, 420), now, 0.04);
    gravelGain.gain.setTargetAtTime(gravelLevel, now, 0.03);

    // Aero wind rush
    const aeroRatio = clamp(speed / 85, 0, 1);
    const modeXWindBoost = car.aeroMode === "X" ? 1.45 : 0.85;
    const slipWindBoost = car.slipstreamActive ? 1.2 : 1.0;
    windFilter.frequency.setTargetAtTime(300 + aeroRatio * 740 * modeXWindBoost, now, 0.05);
    windGain.gain.setTargetAtTime(
      aeroRatio * aeroRatio * 0.06 * modeXWindBoost * slipWindBoost,
      now,
      0.05,
    );
  }

  function toggleMute() {
    muted = !muted;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.28, ctx.currentTime, 0.02);
    }
    return muted;
  }

  function destroy() {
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
    toggleMute,
    destroy,
    isMuted: () => muted,
  };
}
