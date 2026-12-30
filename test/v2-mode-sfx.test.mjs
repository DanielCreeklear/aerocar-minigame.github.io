import test from "node:test";
import assert from "node:assert/strict";
import { createModeSfx } from "../src/v2/audio/mode-sfx.js";

function createMockParam(initialValue = 0) {
  const events = [];
  return {
    value: initialValue,
    events,
    setValueAtTime(value, time) {
      events.push({ kind: "set", value, time });
      this.value = value;
    },
    linearRampToValueAtTime(value, time) {
      events.push({ kind: "linear", value, time });
      this.value = value;
    },
    exponentialRampToValueAtTime(value, time) {
      events.push({ kind: "exp", value, time });
      this.value = value;
    },
  };
}

function createMockAudioEnv({ currentTime = 1.5, state = "running", sampleRate = 44100 } = {}) {
  const oscillators = [];
  const bufferSources = [];
  const gains = [];
  const filters = [];
  const buffers = [];
  const busConnections = [];
  const destinationConnections = [];

  const bus = {
    name: "sfx-bus",
    connect() {},
    disconnect() {},
  };

  const destination = {
    name: "destination",
    connect() {},
    disconnect() {},
  };

  function makeNodeBase(kind) {
    const node = {
      kind,
      connections: [],
      disconnected: false,
      connect(target) {
        this.connections.push(target);
        if (target === bus) busConnections.push(this);
        if (target === destination) destinationConnections.push(this);
        return target;
      },
      disconnect() {
        this.disconnected = true;
      },
    };
    return node;
  }

  const context = {
    currentTime,
    state,
    sampleRate,
    destination,
    createOscillator() {
      const osc = {
        ...makeNodeBase("oscillator"),
        type: "sine",
        frequency: createMockParam(440),
        detune: createMockParam(0),
        startCalls: [],
        stopCalls: [],
        onended: null,
        start(when = 0) {
          this.startCalls.push({ when });
        },
        stop(when) {
          this.stopCalls.push({ when });
        },
      };
      oscillators.push(osc);
      return osc;
    },
    createBufferSource() {
      const src = {
        ...makeNodeBase("bufferSource"),
        buffer: null,
        loop: false,
        startCalls: [],
        stopCalls: [],
        onended: null,
        start(when = 0, offset, duration) {
          this.startCalls.push({ when, offset, duration });
        },
        stop(when) {
          this.stopCalls.push({ when });
        },
      };
      bufferSources.push(src);
      return src;
    },
    createGain() {
      const gain = {
        ...makeNodeBase("gain"),
        gain: createMockParam(1),
      };
      gains.push(gain);
      return gain;
    },
    createBiquadFilter() {
      const filter = {
        ...makeNodeBase("filter"),
        type: "lowpass",
        frequency: createMockParam(350),
        Q: createMockParam(1),
      };
      filters.push(filter);
      return filter;
    },
    createBuffer(channels, length, sr) {
      const channelData = Array.from({ length: channels }, () => new Float32Array(length));
      const buf = {
        numberOfChannels: channels,
        length,
        sampleRate: sr,
        duration: length / sr,
        getChannelData(index) {
          return channelData[index];
        },
      };
      buffers.push(buf);
      return buf;
    },
  };

  return {
    context,
    bus,
    destination,
    oscillators,
    bufferSources,
    gains,
    filters,
    buffers,
    busConnections,
    destinationConnections,
  };
}

const ALL_CUES = [
  ["playCutCountdownTick(5)", (sfx) => sfx.playCutCountdownTick(5)],
  ["playCutCountdownTick(1)", (sfx) => sfx.playCutCountdownTick(1)],
  ["playTargetSwapped", (sfx) => sfx.playTargetSwapped()],
  ["playRivalEliminated", (sfx) => sfx.playRivalEliminated()],
  ["playAudienceRecharge(apex_x)", (sfx) => sfx.playAudienceRecharge("apex_x")],
  ["playAudienceRecharge(duel_won)", (sfx) => sfx.playAudienceRecharge("duel_won")],
  ["playSignalLost", (sfx) => sfx.playSignalLost()],
  ["playSpKo", (sfx) => sfx.playSpKo()],
  ["playVolta8Correct", (sfx) => sfx.playVolta8Correct()],
  ["playVolta8Reset", (sfx) => sfx.playVolta8Reset()],
  ["playHeartbeatPulse", (sfx) => sfx.playHeartbeatPulse(1)],
];

function maxGainOf(gainNode) {
  return Math.max(...gainNode.gain.events.map((e) => e.value));
}

test("all cues and dispose safely no-op when context is null", () => {
  const sfx = createModeSfx({
    getContext: () => null,
    getBus: () => null,
    isMuted: () => false,
  });

  for (const [, invoke] of ALL_CUES) {
    assert.doesNotThrow(() => invoke(sfx));
  }
  assert.doesNotThrow(() => sfx.dispose());
});

test("all cues safely no-op when muted or bus is missing or context is closed", () => {
  const mutedEnv = createMockAudioEnv();
  const mutedSfx = createModeSfx({
    getContext: () => mutedEnv.context,
    getBus: () => mutedEnv.bus,
    isMuted: () => true,
  });

  for (const [, invoke] of ALL_CUES) invoke(mutedSfx);
  assert.equal(mutedEnv.oscillators.length, 0);
  assert.equal(mutedEnv.bufferSources.length, 0);
  assert.equal(mutedEnv.gains.length, 0);

  const noBusEnv = createMockAudioEnv();
  const noBusSfx = createModeSfx({
    getContext: () => noBusEnv.context,
    getBus: () => null,
    isMuted: () => false,
  });

  for (const [, invoke] of ALL_CUES) invoke(noBusSfx);
  assert.equal(noBusEnv.oscillators.length, 0);
  assert.equal(noBusEnv.bufferSources.length, 0);
  assert.equal(noBusEnv.destinationConnections.length, 0);

  const closedEnv = createMockAudioEnv({ state: "closed" });
  const closedSfx = createModeSfx({
    getContext: () => closedEnv.context,
    getBus: () => closedEnv.bus,
    isMuted: () => false,
  });

  for (const [, invoke] of ALL_CUES) invoke(closedSfx);
  assert.equal(closedEnv.oscillators.length, 0);
  assert.equal(closedEnv.bufferSources.length, 0);
});

test("every cue schedules valid enveloped voices with finite stop() routed to getBus()", () => {
  for (const [name, invoke] of ALL_CUES) {
    const env = createMockAudioEnv({ currentTime: 2.0 });
    const sfx = createModeSfx({
      getContext: () => env.context,
      getBus: () => env.bus,
      isMuted: () => false,
    });

    invoke(sfx);

    const sources = [...env.oscillators, ...env.bufferSources];
    assert.ok(sources.length > 0, `${name} should schedule at least one source node`);
    assert.equal(env.destinationConnections.length, 0, `${name} must not bypass getBus()`);
    assert.ok(env.busConnections.length > 0, `${name} must route output through getBus()`);

    for (const src of sources) {
      assert.equal(src.startCalls.length, 1, `${name} source must call start() once`);
      assert.equal(src.stopCalls.length, 1, `${name} source must call stop() once`);
      const startAt = src.startCalls[0].when;
      const stopAt = src.stopCalls[0].when;
      assert.ok(Number.isFinite(startAt) && startAt >= env.context.currentTime);
      assert.ok(
        Number.isFinite(stopAt) && stopAt > startAt,
        `${name} stop() must be finite > start`,
      );
    }

    for (const gain of env.gains) {
      const { events } = gain.gain;
      assert.ok(events.length >= 3, `${name} gain must have attack + release envelope`);
      assert.ok(
        events[0].value > 0 && events[0].value <= 0.001,
        `${name} envelope starts near zero`,
      );
      const peak = maxGainOf(gain);
      assert.ok(peak > events[0].value && peak <= 0.35, `${name} peak gain must be restrained`);
      const last = events[events.length - 1];
      assert.ok(last.value > 0 && last.value <= 0.001, `${name} envelope decays near zero`);
      assert.ok(last.time > events[0].time, `${name} envelope duration must be positive`);
    }

    // Trigger natural completion cleanup on every source
    for (const src of sources) {
      assert.equal(typeof src.onended, "function");
      src.onended();
      assert.equal(src.disconnected, true, `${name} source should disconnect onended`);
    }
    sfx.dispose();
  }
});

test("playCutCountdownTick rises monotonically in frequency from 5 to 1", () => {
  const startFreqs = [];

  for (const sec of [5, 4, 3, 2, 1]) {
    const env = createMockAudioEnv();
    const sfx = createModeSfx({
      getContext: () => env.context,
      getBus: () => env.bus,
      isMuted: () => false,
    });
    sfx.playCutCountdownTick(sec);
    assert.ok(env.oscillators.length >= 1);
    const primaryFreq = env.oscillators[0].frequency.events[0].value;
    startFreqs.push(primaryFreq);
  }

  for (let i = 1; i < startFreqs.length; i += 1) {
    assert.ok(
      startFreqs[i] > startFreqs[i - 1],
      `Expected tick ${5 - i} (${startFreqs[i]}Hz) > tick ${6 - i} (${startFreqs[i - 1]}Hz)`,
    );
  }
  assert.ok(startFreqs[4] > startFreqs[0], "tick(1) must be higher pitch than tick(5)");
});

test("playAudienceRecharge scales presence by source (duel_won > apex_x)", () => {
  const apexEnv = createMockAudioEnv();
  const apexSfx = createModeSfx({
    getContext: () => apexEnv.context,
    getBus: () => apexEnv.bus,
    isMuted: () => false,
  });
  apexSfx.playAudienceRecharge("apex_x");

  const duelEnv = createMockAudioEnv();
  const duelSfx = createModeSfx({
    getContext: () => duelEnv.context,
    getBus: () => duelEnv.bus,
    isMuted: () => false,
  });
  duelSfx.playAudienceRecharge("duel_won");

  const fallbackEnv = createMockAudioEnv();
  const fallbackSfx = createModeSfx({
    getContext: () => fallbackEnv.context,
    getBus: () => fallbackEnv.bus,
    isMuted: () => false,
  });
  fallbackSfx.playAudienceRecharge("unknown_source");

  const apexPeak = Math.max(...apexEnv.gains.map(maxGainOf));
  const duelPeak = Math.max(...duelEnv.gains.map(maxGainOf));
  assert.ok(duelPeak > apexPeak, `duel_won peak (${duelPeak}) should exceed apex_x (${apexPeak})`);
  assert.ok(duelEnv.oscillators.length > apexEnv.oscillators.length);
  assert.ok(fallbackEnv.oscillators.length > 0);
});

test("playSignalLost is <= 0.45s and playVolta8Reset is ~0.35s", () => {
  const sigEnv = createMockAudioEnv({ currentTime: 10.0 });
  const sigSfx = createModeSfx({
    getContext: () => sigEnv.context,
    getBus: () => sigEnv.bus,
    isMuted: () => false,
  });
  sigSfx.playSignalLost();
  const sigMaxStop = Math.max(
    ...[...sigEnv.oscillators, ...sigEnv.bufferSources].map((s) => s.stopCalls[0].when),
  );
  assert.ok(
    sigMaxStop - 10.0 <= 0.45,
    `playSignalLost duration ${sigMaxStop - 10.0}s exceeds 0.45s`,
  );
  assert.ok(sigEnv.bufferSources.length > 0, "playSignalLost should include filtered static burst");

  const resetEnv = createMockAudioEnv({ currentTime: 5.0 });
  const resetSfx = createModeSfx({
    getContext: () => resetEnv.context,
    getBus: () => resetEnv.bus,
    isMuted: () => false,
  });
  resetSfx.playVolta8Reset();
  const resetMaxStop = Math.max(
    ...[...resetEnv.oscillators, ...resetEnv.bufferSources].map((s) => s.stopCalls[0].when),
  );
  const resetDur = resetMaxStop - 5.0;
  assert.ok(
    resetDur >= 0.3 && resetDur <= 0.4,
    `playVolta8Reset duration ${resetDur}s should be ~0.35s`,
  );
  assert.ok(resetEnv.bufferSources.length > 0, "playVolta8Reset should include tape static noise");
});

test("playHeartbeatPulse schedules lub-dub pair and clamps intensity", () => {
  const env = createMockAudioEnv({ currentTime: 3.0 });
  const sfx = createModeSfx({
    getContext: () => env.context,
    getBus: () => env.bus,
    isMuted: () => false,
  });
  sfx.playHeartbeatPulse(10); // extreme input must still stay clamped

  const startOffsets = env.oscillators.map((osc) => osc.startCalls[0].when - 3.0);
  assert.ok(
    startOffsets.some((t) => Math.abs(t) < 0.01),
    "lub pulse starts immediately",
  );
  assert.ok(
    startOffsets.some((t) => t >= 0.18 && t <= 0.25),
    "dub pulse follows lub",
  );
  for (const gain of env.gains) {
    assert.ok(maxGainOf(gain) <= 0.35, "extreme intensity must not clip");
  }
});

test("dispose stops and disconnects active voices and blocks subsequent cues", () => {
  const env = createMockAudioEnv({ currentTime: 0.5 });
  const sfx = createModeSfx({
    getContext: () => env.context,
    getBus: () => env.bus,
    isMuted: () => false,
  });

  sfx.playSpKo();
  const createdBefore = env.oscillators.length + env.bufferSources.length;
  assert.ok(createdBefore > 0);

  sfx.dispose();

  for (const node of [...env.oscillators, ...env.bufferSources]) {
    assert.equal(node.disconnected, true);
    assert.ok(node.stopCalls.length >= 2, "dispose should invoke stop() on active sources");
  }

  sfx.playTargetSwapped();
  assert.equal(env.oscillators.length + env.bufferSources.length, createdBefore);
});
