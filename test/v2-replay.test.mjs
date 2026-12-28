import { getDailyChallenge } from "../src/v2/config/daily.js";
import test from "node:test";
import assert from "node:assert/strict";
import { computeRivalInput } from "../src/v2/ai/driver.js";
import { createRaceSession } from "../src/v2/game/session.js";
import {
  REPLAY_FIXED_DT,
  RULES_VERSION,
  createReplayRecorder,
  decodeReplayFrames,
  encodeReplayFrames,
  packInput,
  unpackInput,
  verifyTimeTrialReplay,
} from "../src/v2/simulation/replay.js";
import { createTrack } from "../src/v2/tracks/index.js";
import {
  buildResultCardData,
  drawResultCard,
  renderResultCardToCanvas,
  sharePreparedCard,
  formatResultCardFilename,
  shareChallengeLink,
} from "../src/v2/ui/result-card.js";
import worker from "../worker/src/index.js";

function driveOneLapRecording(trackId, teamId = "apex", seed = 42, legacySurfacePhysics = false) {
  const track = createTrack(trackId);
  const session = createRaceSession({
    track,
    initialTeamId: teamId,
    initialMode: "time_trial",
    seed,
  });
  session.setLegacySurfacePhysics(legacySurfacePhysics);
  session.startCountdown();

  // Finish countdown
  for (let i = 0; i < 200 && session.getPhase() === "countdown"; i++) {
    session.stepFixed(
      { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" },
      REPLAY_FIXED_DT,
    );
  }
  assert.equal(session.getPhase(), "racing");

  const recorder = createReplayRecorder();
  const race = session.getRace();
  assert.equal(race.cars.length, 1, "Time Trial must be solo (no AI cars)");

  for (let tick = 0; tick < 60 * 100 && session.getPhase() === "racing"; tick++) {
    const raw = computeRivalInput(race.player, race.cars, track, race.rng);
    const packed = packInput(raw);
    const quantized = unpackInput(packed.steer, packed.flags);
    recorder.record(raw);
    session.stepFixed(quantized, REPLAY_FIXED_DT);
  }

  assert.equal(session.getPhase(), "finished", `Expected player to finish lap on ${trackId}`);
  return {
    trackId,
    teamId,
    seed,
    encodedInputs: recorder.encode(),
    clientLapMs: Math.round(race.player.bestLapTime * 1000),
    clientTotalMs: Math.round(race.player.totalTime * 1000),
    ticks: recorder.getTickCount(),
  };
}

function createMockD1() {
  const runs = new Map();
  const usedTokens = new Map();
  const rateLimits = new Map();

  function prepare(sql) {
    let args = [];
    const normalized = sql.replace(/\s+/g, " ").trim();
    const stmt = {
      bind(...values) {
        args = values;
        return stmt;
      },
      async first() {
        if (normalized.startsWith("SELECT count, reset_at FROM rate_limits")) {
          return rateLimits.get(args[0]) ?? null;
        }
        if (normalized.startsWith("SELECT run_id FROM used_tokens")) {
          return usedTokens.has(args[0]) ? { run_id: args[0] } : null;
        }
        if (normalized.startsWith("SELECT COUNT(*) + 1 AS rank FROM runs")) {
          const [trackId, mode, rulesVersion, weekKey, lapMs] = args;
          let faster = 0;
          for (const r of runs.values()) {
            if (
              r.track_id === trackId &&
              r.mode === mode &&
              r.rules_version === rulesVersion &&
              r.week_key === weekKey &&
              r.lap_ms < lapMs
            ) {
              faster += 1;
            }
          }
          return { rank: faster + 1 };
        }
        if (normalized.startsWith("SELECT id, track_id AS trackId")) {
          const r = runs.get(args[0]);
          if (!r) return null;
          return {
            id: r.id,
            trackId: r.track_id,
            name: r.player_name,
            teamId: r.team_id,
            seed: r.seed,
            lapMs: r.lap_ms,
            replayRle: r.replay_rle,
            rulesVersion: r.rules_version,
          };
        }
        return null;
      },
      async all() {
        if (normalized.includes("FROM runs") && normalized.includes("week_key = ?")) {
          const [trackId, mode, rulesVersion, weekKey, limit] = args;
          const rows = Array.from(runs.values())
            .filter(
              (r) =>
                r.track_id === trackId &&
                r.mode === mode &&
                r.rules_version === rulesVersion &&
                r.week_key === weekKey,
            )
            .sort((a, b) => a.lap_ms - b.lap_ms || a.created_at - b.created_at)
            .slice(0, limit)
            .map((r) => ({
              id: r.id,
              name: r.player_name,
              teamId: r.team_id,
              time: r.lap_ms,
              s1Ms: r.s1_ms,
              s2Ms: r.s2_ms,
              s3Ms: r.s3_ms,
              weekKey: r.week_key,
              createdAt: r.created_at,
            }));
          return { results: rows };
        }
        if (normalized.includes("FROM runs")) {
          const [trackId, rulesVersion, limit] = args;
          const rows = Array.from(runs.values())
            .filter(
              (r) =>
                r.track_id === trackId &&
                r.mode === "time_trial" &&
                r.rules_version === rulesVersion,
            )
            .sort((a, b) => a.lap_ms - b.lap_ms || a.created_at - b.created_at)
            .slice(0, limit)
            .map((r) => ({
              id: r.id,
              name: r.player_name,
              teamId: r.team_id,
              time: r.lap_ms,
              s1Ms: r.s1_ms,
              s2Ms: r.s2_ms,
              s3Ms: r.s3_ms,
              weekKey: r.week_key,
              createdAt: r.created_at,
            }));
          return { results: rows };
        }
        return { results: [] };
      },
      async run() {
        if (normalized.startsWith("INSERT OR REPLACE INTO rate_limits")) {
          rateLimits.set(args[0], { count: 1, reset_at: args[1] });
          return { success: true };
        }
        if (normalized.startsWith("UPDATE rate_limits SET count = count + 1")) {
          const cur = rateLimits.get(args[0]);
          if (cur) cur.count += 1;
          return { success: true };
        }
        if (normalized.startsWith("INSERT INTO used_tokens")) {
          usedTokens.set(args[0], args[1]);
          return { success: true };
        }
        if (normalized.startsWith("DELETE FROM used_tokens")) {
          for (const [k, exp] of usedTokens.entries()) {
            if (exp < args[0]) usedTokens.delete(k);
          }
          return { success: true };
        }
        if (normalized.startsWith("INSERT INTO runs")) {
          const [
            id,
            track_id,
            mode,
            rules_version,
            week_key,
            player_name,
            team_id,
            seed,
            lap_ms,
            s1_ms,
            s2_ms,
            s3_ms,
            replay_rle,
            created_at,
          ] = args;
          runs.set(id, {
            id,
            track_id,
            mode,
            rules_version,
            week_key,
            player_name,
            team_id,
            seed,
            lap_ms,
            s1_ms,
            s2_ms,
            s3_ms,
            replay_rle,
            created_at,
          });
          return { success: true };
        }
        return { success: true };
      },
    };
    return stmt;
  }

  return {
    prepare,
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

test("Replay RLE codec round-trips inputs and rejects corrupted payloads", () => {
  const frames = [
    packInput({ steering: 0, throttle: 1, brake: 0, boost: true, aeroMode: "X" }),
    packInput({ steering: 0, throttle: 1, brake: 0, boost: true, aeroMode: "X" }),
    packInput({ steering: -0.75, throttle: 0, brake: 1, boost: false, aeroMode: "Z" }),
    packInput({ steering: 0.5, throttle: 1, brake: 0, boost: false, aeroMode: "X" }),
  ];
  const encoded = encodeReplayFrames(frames);
  const decoded = decodeReplayFrames(encoded);
  assert.deepEqual(decoded, frames);
  assert.throws(() => decodeReplayFrames("bad!!!"));
  assert.throws(() => decodeReplayFrames(encoded, 2));
});

for (const trackId of [
  "aurora-prototype",
  "port-meridian",
  "hyperion-flats",
  "serra-apice",
  "helios-arena",
]) {
  test(`Time Trial replay matches client bit-for-bit on ${trackId}`, () => {
    const run = driveOneLapRecording(trackId, "apex", 42);
    assert.ok(
      run.encodedInputs.length < 16_000,
      `Expected compact replay, got ${run.encodedInputs.length} chars`,
    );

    const verified = verifyTimeTrialReplay({
      trackId: run.trackId,
      teamId: run.teamId,
      seed: run.seed,
      encodedInputs: run.encodedInputs,
      includeGhostSamples: true,
    });

    assert.equal(verified.valid, true, `Replay rejected: ${verified.reason}`);
    assert.equal(verified.lapMs, run.clientLapMs);
    assert.equal(verified.totalMs, run.clientTotalMs);
    assert.equal(verified.rulesVersion, RULES_VERSION);
    assert.ok(verified.ghostSamples.length > 10);
  });
}

test("ghosts recorded before the chassis collision change reproduce their original lap", () => {
  const run = driveOneLapRecording("aurora-prototype", "apex", 42, true);
  const verified = verifyTimeTrialReplay({
    trackId: run.trackId,
    teamId: run.teamId,
    seed: run.seed,
    encodedInputs: run.encodedInputs,
    rulesVersion: "2026.3",
    includeGhostSamples: true,
  });
  assert.equal(verified.valid, true);
  assert.equal(verified.lapMs, run.clientLapMs);
  assert.ok(verified.ghostSamples.length > 10);
});

test("verifyTimeTrialReplay rejects unfinished laps and invalid tracks", () => {
  const shortFrames = Array.from({ length: 120 }, () =>
    packInput({ steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" }),
  );
  const encoded = encodeReplayFrames(shortFrames);
  const unfinished = verifyTimeTrialReplay({
    trackId: "aurora-prototype",
    teamId: "apex",
    seed: 42,
    encodedInputs: encoded,
  });
  assert.equal(unfinished.valid, false);
  assert.equal(unfinished.reason, "lap_not_finished");

  const badTrack = verifyTimeTrialReplay({
    trackId: "unknown-track",
    teamId: "apex",
    seed: 42,
    encodedInputs: encoded,
  });
  assert.equal(badTrack.valid, false);
  assert.equal(badTrack.reason, "invalid_track");
});

test("Cloudflare Worker verifies replays, ignores fake claimed times, and serves Ghost", async () => {
  const env = {
    DB: createMockD1(),
    SIGNING_SECRET: "test-secret-key-with-at-least-32-bytes-123456",
    ALLOWED_ORIGINS: "https://danielcreeklear.github.io",
    DEFAULT_SEED: "42",
  };
  const ctx = { waitUntil() {} };

  const call = (path, init = {}) =>
    worker.fetch(
      new Request(`https://ranking.local${path}`, {
        headers: {
          "Content-Type": "application/json",
          Origin: "https://danielcreeklear.github.io",
          "CF-Connecting-IP": "1.2.3.4",
        },
        ...init,
      }),
      env,
      ctx,
    );

  // Health check
  const health = await call("/api/health");
  assert.equal(health.status, 200);
  assert.equal((await health.json()).rulesVersion, RULES_VERSION);

  // Prepare a genuine replay
  const run = driveOneLapRecording("aurora-prototype", "apex", 42);

  // Start run token
  const startRes = await call("/api/runs/start", {
    method: "POST",
    body: JSON.stringify({ trackId: "aurora-prototype" }),
  });
  assert.equal(startRes.status, 200);
  const { runToken, runId } = await startRes.json();

  // Submitting immediately (clock speedhack) must fail
  const fastSubmit = await call("/api/runs/submit", {
    method: "POST",
    body: JSON.stringify({
      runToken,
      name: "SPEED",
      teamId: "apex",
      inputs: run.encodedInputs,
      claimedLapMs: 1,
    }),
  });
  assert.equal(fastSubmit.status, 422);
  assert.equal((await fastSubmit.json()).error, "elapsed_too_fast");

  // Tampered token must fail
  const tampered = await call("/api/runs/submit", {
    method: "POST",
    body: JSON.stringify({
      runToken: `${runToken}x`,
      name: "HACK",
      teamId: "apex",
      inputs: run.encodedInputs,
      claimedLapMs: 1,
    }),
  });
  assert.equal(tampered.status, 403);

  // Advance clock past real run duration and submit with fake claimedLapMs = 1
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + run.clientTotalMs + 2000;
    const submitRes = await call("/api/runs/submit", {
      method: "POST",
      body: JSON.stringify({
        runToken,
        name: "<dan!>",
        teamId: "apex",
        inputs: run.encodedInputs,
        claimedLapMs: 1,
      }),
    });
    assert.equal(submitRes.status, 201);
    const saved = await submitRes.json();
    assert.equal(saved.name, "DAN");
    assert.equal(
      saved.lapMs,
      run.clientLapMs,
      "Server must store authoritative time, not claimedLapMs",
    );
    assert.equal(saved.weeklyRank, 1);

    // Reusing the same token must fail
    const replayTokenRes = await call("/api/runs/submit", {
      method: "POST",
      body: JSON.stringify({
        runToken,
        name: "DUP",
        teamId: "apex",
        inputs: run.encodedInputs,
        claimedLapMs: run.clientLapMs,
      }),
    });
    assert.equal(replayTokenRes.status, 409);

    // Leaderboard reflects verified run
    const boardRes = await call("/api/leaderboard?trackId=aurora-prototype&scope=weekly");
    assert.equal(boardRes.status, 200);
    const board = await boardRes.json();
    assert.equal(board.entries.length, 1);
    assert.equal(board.entries[0].id, runId);
    assert.equal(board.entries[0].time, run.clientLapMs);

    // Ghost endpoint returns verified samples
    const ghostRes = await call(`/api/runs/${runId}/ghost`);
    assert.equal(ghostRes.status, 200);
    const ghost = await ghostRes.json();
    assert.equal(ghost.id, runId);
    assert.ok(ghost.samples.length > 10);
  } finally {
    Date.now = realNow;
  }
});

test("daily ranking accepts the assigned track, isolates results and rotates at midnight UTC", async () => {
  const env = {
    DB: createMockD1(),
    SIGNING_SECRET: "test-secret-key-with-at-least-32-bytes-123456",
    DEFAULT_SEED: "42",
    RANKING_RULES_VERSION: "2026.3",
  };
  const call = (path, body) =>
    worker.fetch(
      new Request(
        `https://ranking.local${path}`,
        body ? { method: "POST", body: JSON.stringify(body) } : {},
      ),
      env,
    );
  const realNow = Date.now;
  let now = Date.UTC(2026, 11, 23, 12);
  Date.now = () => now;
  try {
    const daily = getDailyChallenge(now);
    const run = driveOneLapRecording(daily.trackId, "apex", 42, true);
    const board = async () => (await call("/api/leaderboard?scope=daily")).json();
    assert.equal((await board()).trackId, daily.trackId);
    const start = (trackId) => call("/api/runs/start", { trackId, dailyDate: daily.date });
    assert.equal(
      (await start(daily.trackId === "aurora-prototype" ? "port-meridian" : "aurora-prototype"))
        .status,
      409,
    );
    const token = await (await start(daily.trackId)).json();
    assert.equal(token.dailyDate, daily.date);
    assert.equal(token.rulesVersion, "2026.3");
    now += run.clientTotalMs + 2000;
    const result = await call("/api/runs/submit", {
      runToken: token.runToken,
      name: "DAN",
      teamId: "apex",
      inputs: run.encodedInputs,
    });
    assert.equal(result.status, 201);
    assert.equal((await result.json()).dailyRank, 1);
    assert.equal((await board()).entries[0].time, run.clientLapMs);
    assert.equal((await call(`/api/runs/${token.runId}/ghost`)).status, 200);
    for (const scope of ["weekly", "all"]) {
      const ordinary = await (
        await call(`/api/leaderboard?scope=${scope}&trackId=${daily.trackId}`)
      ).json();
      assert.deepEqual(ordinary.entries, []);
    }
    now = daily.endsAt - 1000;
    const lateToken = await (await start(daily.trackId)).json();
    assert.equal(lateToken.expiresAt, daily.endsAt);
    now = daily.endsAt;
    const expired = await call("/api/runs/submit", {
      runToken: lateToken.runToken,
      name: "DAN",
      inputs: run.encodedInputs,
    });
    assert.equal(expired.status, 403);
    const tomorrow = await board();
    assert.notEqual(tomorrow.trackId, daily.trackId);
    assert.deepEqual(tomorrow.entries, []);
    const tracks = new Set(
      Array.from({ length: 5 }, (_, day) => getDailyChallenge(now + day * 86400000).trackId),
    );
    assert.equal(tracks.size, 5);
  } finally {
    Date.now = realNow;
  }
});

test("Result card builder sanitizes pilot names, formats filenames, and renders on 2D context", () => {
  const track = createTrack("aurora-prototype");
  const data = buildResultCardData({
    mode: "time_trial",
    track,
    teamId: "apex",
    playerName: "<dan!>",
    bestLapMs: 39412,
    s1Ms: 12100,
    s2Ms: 13400,
    s3Ms: 13912,
    verified: true,
    weeklyRank: 1,
    weekKey: "2026-W51",
  });

  assert.equal(data.playerName, "DAN");
  assert.equal(data.hasCustomName, true);
  assert.equal(data.positionBadge, "P1");
  assert.equal(data.hookLine, "P1 NA SEMANA · BATE ESSE?");
  assert.equal(data.primaryTimeText, "00:39.412");
  assert.equal(data.sectors.length, 3);
  assert.equal(formatResultCardFilename(data), "sector26-aurora-prototype-00-39-412.png");

  // Without custom name, card must not duplicate "#11 ARDENT" on both lines
  const raceCard = buildResultCardData({
    mode: "race",
    track,
    teamId: "ardent",
    playerName: "",
    positionRank: 6,
    totalCars: 6,
    timeMs: 123383,
  });
  assert.equal(raceCard.hasCustomName, false);
  assert.equal(raceCard.playerName, "ARDENT");

  const texts = [];
  const noop = () => {};
  const mockCtx = {
    createLinearGradient: () => ({ addColorStop: noop }),
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    closePath: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    translate: noop,
    save: noop,
    restore: noop,
    measureText: (str) => ({ width: String(str).length * 20 }),
    fillText(str) {
      texts.push(str);
    },
  };
  drawResultCard(mockCtx, data, track);
  assert.ok(texts.includes("SECTOR 26"));
  assert.ok(texts.includes("REPLAY VERIFICADO"));
  assert.ok(texts.includes("00:39.412"));
  assert.ok(texts.includes("DAN"));
  assert.ok(texts.includes("P1 NA SEMANA · BATE ESSE?"));
  assert.ok(texts.includes("SETOR 1"));
});

test("challenge sharing uses the native share sheet when available", async () => {
  let shared;
  const navigatorRef = {
    share: async (data) => {
      shared = data;
    },
    clipboard: {
      writeText: async () => assert.fail("Should not copy when native sharing succeeds"),
    },
  };

  const result = await shareChallengeLink("https://sector26.example/?challenge=abc", navigatorRef);

  assert.deepEqual(result, { method: "shared" });
  assert.deepEqual(shared, {
    title: "SECTOR 26",
    text: "Topa bater meu tempo? Corre no SECTOR 26.",
    url: "https://sector26.example/?challenge=abc",
  });
});

test("challenge sharing falls back to copying and leaves cancelled shares untouched", async () => {
  const copied = [];
  const clipboardOnly = {
    clipboard: {
      writeText: async (url) => copied.push(url),
    },
  };
  const url = "https://sector26.example/?challenge=abc";

  assert.deepEqual(await shareChallengeLink(url, clipboardOnly), { method: "copied" });
  assert.deepEqual(copied, [url]);

  const failingNativeShare = {
    share: async () => {
      throw new Error("Native sharing failed");
    },
    clipboard: {
      writeText: async (sharedUrl) => copied.push(sharedUrl),
    },
  };
  assert.deepEqual(await shareChallengeLink(url, failingNativeShare), { method: "copied" });
  assert.deepEqual(copied, [url, url]);

  const unavailableNavigator = {
    clipboard: {
      writeText: async () => {
        throw new Error("Clipboard unavailable");
      },
    },
  };
  assert.deepEqual(await shareChallengeLink(url, unavailableNavigator), { method: "unavailable" });

  const cancelledNavigator = {
    share: async () => {
      throw new DOMException("Share dismissed", "AbortError");
    },
    clipboard: {
      writeText: async () => assert.fail("A cancelled share must not copy unexpectedly"),
    },
  };
  assert.deepEqual(await shareChallengeLink(url, cancelledNavigator), { method: "cancelled" });
});

test("result sharing copies the lap and invitation together with the link", async () => {
  const url = "https://sector26.example/";
  const message = "SECTOR 26 · Aurora · 00:34.650\nTopa bater meu tempo?";
  const text = `${message}\n${url}`;
  let copied;
  const navigatorRef = {
    clipboard: {
      writeText: async (value) => {
        copied = value;
      },
    },
  };
  assert.deepEqual(await shareChallengeLink(url, navigatorRef, message, text), {
    method: "copied",
  });
  assert.equal(copied, text);
});

test("Finishing a session snaps previous car pose and clears shake timers", () => {
  const track = createTrack("aurora-prototype");
  const session = createRaceSession({
    track,
    initialTeamId: "apex",
    initialMode: "time_trial",
    seed: 42,
  });
  session.startCountdown();
  for (let i = 0; i < 200 && session.getPhase() === "countdown"; i++) {
    session.stepFixed(
      { steering: 0, throttle: 1, brake: 0, boost: false, aeroMode: "Z" },
      REPLAY_FIXED_DT,
    );
  }
  const race = session.getRace();
  for (let tick = 0; tick < 60 * 100 && session.getPhase() === "racing"; tick++) {
    const raw = computeRivalInput(race.player, race.cars, track, race.rng);
    const p = packInput(raw);
    session.stepFixed(unpackInput(p.steer, p.flags), REPLAY_FIXED_DT);
  }
  assert.equal(session.getPhase(), "finished");
  assert.equal(race.player.prevX, race.player.x);
  assert.equal(race.player.prevZ, race.player.z);
  assert.equal(race.player.prevYaw, race.player.yaw);
  assert.equal(race.player.wallHitTimer, 0);
  assert.equal(race.player.carHitTimer, 0);
  assert.equal(race.player.kerbIntensity, 0);
  assert.equal(race.player.isBoosting, false);
});

test("both modes export a distinct vertical Story and retain 4:5 posters", () => {
  const noop = () => {};
  const ctx = new Proxy(
    { measureText: () => ({ width: 200 }) },
    { get: (obj, k) => obj[k] ?? noop },
  );
  const canvas = { getContext: () => ctx };
  for (const mode of ["time_trial", "race"]) {
    for (const format of ["story", "poster"]) {
      const data = renderResultCardToCanvas(canvas, { mode, format, timeMs: 65321 });
      assert.equal(canvas.width, 1080);
      assert.equal(canvas.height, format === "story" ? 1920 : 1350);
      assert.equal(formatResultCardFilename(data).endsWith("-story.png"), format === "story");
    }
  }
});

test("Stories share only a PNG and respect cancellation", async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      canShare: () => true,
      share: async (payload) => {
        assert.deepEqual(Object.keys(payload), ["files"]);
        assert.equal(payload.files[0].type, "image/png");
        throw new DOMException("cancel", "AbortError");
      },
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else delete globalThis.navigator;
  });
  const result = await sharePreparedCard({
    blob: new Blob(["png"]),
    filename: "story.png",
    data: buildResultCardData({ format: "story" }),
  });
  assert.equal(result.method, "cancelled");
});
