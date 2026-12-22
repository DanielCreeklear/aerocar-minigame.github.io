/**
 * Self-contained AudioWorkletProcessor source modeling 6-cylinder exhaust pulses,
 * per-cylinder variance, intake induction noise, and a short exhaust pipe waveguide.
 */
export const ENGINE_WORKLET_SOURCE = `
class CombustionEngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "firingHz", defaultValue: 70, minValue: 20, maxValue: 700, automationRate: "k-rate" },
      { name: "throttle", defaultValue: 0.4, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "braking", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "boosting", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "limiter", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "shiftCut", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    this.phase = 0;
    this.interval = 1;
    this.cylIdx = 0;
    this.rng = 0x1234567;
    this.cylGains = [1.0, 0.93, 1.05, 0.95, 1.02, 0.91];
    this.pulses = Array.from({ length: 6 }, () => ({
      active: false,
      amp: 0,
      intakeAmp: 0,
      rise: 1,
      level: 1,
      riseFactor: 0,
      decayFactor: 0,
      intakeFactor: 0,
    }));
    this.pulseCursor = 0;

    this.pipeSize = 512;
    this.pipeBuf = new Float32Array(this.pipeSize);
    this.pipeWrite = 0;

    this.dcPrevX = 0;
    this.dcPrevY = 0;
    this.warmLpL = 0;
    this.warmLpR = 0;
    this.smoothHz = 70;
  }

  nextRand() {
    this.rng = (this.rng * 1664525 + 1013904223) | 0;
    return ((this.rng >>> 0) / 4294967296) * 2 - 1;
  }

  triggerCylinder(hz, throttle, braking, boosting, limiter, shiftCut) {
    const cylinder = this.cylIdx;
    this.cylIdx = (cylinder + 1) % 6;
    // Alternating header lengths and small cycle variations at light load.
    const bank = cylinder % 2 ? 1 : -1;
    this.interval = 1 + bank * 0.055 + this.nextRand() * (0.04 - throttle * 0.033);
    if (shiftCut > 0.5) return;
    if (limiter > 0.5 && this.nextRand() > -0.15) return;

    const p = this.pulses[this.pulseCursor];
    this.pulseCursor = (this.pulseCursor + 1) % this.pulses.length;

    const cylVariance = this.cylGains[cylinder];

    const load = clampVal(0.28 + throttle * 0.72 + boosting * 0.18 - braking * 0.28, 0.16, 1.15);
    const periodSamples = Math.max(48, sampleRate / Math.max(20, hz));

    p.active = true;
    p.amp = cylVariance * load * (1 + this.nextRand() * 0.025);
    p.intakeAmp = (0.018 + throttle * 0.055 + boosting * 0.022) * cylVariance;
    // Compute envelope coefficients once per ignition, outside the sample loop.
    // Slightly gentler attack/decay removes harsh digital buzzing while keeping V6 warmth.
    p.rise = 1;
    p.level = 1;
    p.riseFactor = Math.exp(-1 / Math.max(8, periodSamples * (0.22 - throttle * 0.08)));
    p.decayFactor = Math.exp(-1 / (periodSamples * (0.52 + bank * 0.07)));
    p.intakeFactor = Math.exp(-1 / (periodSamples * 0.28));
  }

  process(_inputs, outputs, parameters) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const chL = out[0];
    const chR = out[1] || chL;

    const targetHz = parameters.firingHz[0];
    const throttle = parameters.throttle[0];
    const braking = parameters.braking[0];
    const boosting = parameters.boosting[0];
    const limiter = parameters.limiter[0];
    const shiftCut = parameters.shiftCut[0];

    const sr = sampleRate;
    const pipeMask = this.pipeSize - 1;
    const tapHeader = Math.min(this.pipeSize - 2, Math.round(sr * 0.0024));
    const tapTail = Math.min(this.pipeSize - 2, Math.round(sr * 0.0049));
    const tapSide = Math.min(this.pipeSize - 2, Math.round(sr * 0.0033));
    const lpCoeff = braking > 0.5 ? 0.11 : 0.15 + throttle * 0.13;

    for (let i = 0; i < chL.length; i++) {
      this.smoothHz += (targetHz - this.smoothHz) * 0.012;
      this.phase += this.smoothHz / sr;
      if (this.phase >= this.interval) {
        this.phase -= this.interval;
        this.triggerCylinder(this.smoothHz, throttle, braking, boosting, limiter, shiftCut);
      }

      let cylSum = 0;
      let intakeSum = 0;
      const noise = this.nextRand();

      for (let k = 0; k < this.pulses.length; k++) {
        const p = this.pulses[k];
        if (!p.active) continue;
        p.rise *= p.riseFactor;
        p.level *= p.decayFactor;
        p.intakeAmp *= p.intakeFactor;
        cylSum += p.amp * (1 - p.rise) * p.level;
        intakeSum += p.intakeAmp * noise;
        if (p.level < 0.0025) p.active = false;
      }

      const raw = cylSum + intakeSum * 0.24;

      const dcOut = raw - this.dcPrevX + 0.995 * this.dcPrevY;
      this.dcPrevX = raw;
      this.dcPrevY = dcOut;

      const rHeader = this.pipeBuf[(this.pipeWrite - tapHeader) & pipeMask];
      const rTail = this.pipeBuf[(this.pipeWrite - tapTail) & pipeMask];
      const rSide = this.pipeBuf[(this.pipeWrite - tapSide) & pipeMask];
      const pipeSample = dcOut + rHeader * 0.16 - rTail * 0.1;

      this.pipeBuf[this.pipeWrite] = Math.tanh(pipeSample * 0.78);
      this.pipeWrite = (this.pipeWrite + 1) & pipeMask;

      const drive = 0.92 + throttle * 0.34 + boosting * 0.14;
      const satL = Math.tanh((pipeSample + rSide * 0.08) * drive);
      const satR = Math.tanh((pipeSample - rSide * 0.08) * drive);

      this.warmLpL += lpCoeff * (satL - this.warmLpL);
      this.warmLpR += lpCoeff * (satR - this.warmLpR);

      chL[i] = this.warmLpL * 0.85;
      if (chR !== chL) chR[i] = this.warmLpR * 0.85;
    }

    return true;
  }
}

function clampVal(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

registerProcessor("combustion-engine-processor", CombustionEngineProcessor);
`;
