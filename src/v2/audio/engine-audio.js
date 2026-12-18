import { clamp } from "../../utils/math.js";

export function createEngineAudio({ initialMuted = false } = {}) {
  let ctx = null;
  let masterGain = null;
  let oscMain = null;
  let oscSub = null;
  let engineFilter = null;
  let engineGain = null;
  let tireGain = null;
  let tireFilter = null;
  let muted = initialMuted;
  let started = false;

  function init() {
    if (started) {
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.22;
    masterGain.connect(ctx.destination);

    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 600;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;

    oscMain = ctx.createOscillator();
    oscMain.type = "sawtooth";
    oscMain.frequency.value = 90;

    oscSub = ctx.createOscillator();
    oscSub.type = "triangle";
    oscSub.frequency.value = 45;

    oscMain.connect(engineFilter);
    oscSub.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(masterGain);

    const bufferSize = ctx.sampleRate;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    tireFilter = ctx.createBiquadFilter();
    tireFilter.type = "bandpass";
    tireFilter.frequency.value = 1150;
    tireFilter.Q.value = 2.5;

    tireGain = ctx.createGain();
    tireGain.gain.value = 0;

    noiseSrc.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(masterGain);

    oscMain.start();
    oscSub.start();
    noiseSrc.start();
    started = true;
  }

  function update(car) {
    if (!started || !ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;

    const baseFreq = 68 + car.rpmRatio * 145 + (car.isBoosting ? 24 : 0);
    oscMain.frequency.setTargetAtTime(baseFreq, now, 0.03);
    oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.03);
    engineFilter.frequency.setTargetAtTime(380 + car.rpmRatio * 1100, now, 0.04);
    engineGain.gain.setTargetAtTime(car.isBraking ? 0.14 : 0.24, now, 0.04);

    const slipMag = clamp((Math.abs(car.slipAngle) - 0.06) * 4.0, 0, 1);
    const kerbBump = car.kerbIntensity * 0.35;
    const scrubVol = clamp(slipMag * 0.18 + kerbBump * 0.12, 0, 0.22);
    tireGain.gain.setTargetAtTime(car.speed > 8 ? scrubVol : 0, now, 0.03);
    tireFilter.frequency.setTargetAtTime(car.kerbIntensity > 0 ? 220 : 1250, now, 0.03);
  }

  function toggleMute() {
    muted = !muted;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.22, ctx.currentTime, 0.02);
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
    toggleMute,
    destroy,
    isMuted: () => muted,
  };
}
