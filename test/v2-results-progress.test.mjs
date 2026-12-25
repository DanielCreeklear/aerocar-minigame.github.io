import test from "node:test";
import assert from "node:assert/strict";
import { createRecordsRepository } from "../src/v2/storage/repositories.js";
import { getMedalProgress } from "../src/v2/ui/medals.js";
import { buildGameLink } from "../src/v2/config/community.js";
import { getResultProgress } from "../src/v2/ui/race-results.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("personal best comparisons stay within track, mode and assistance", () => {
  const repo = createRecordsRepository(memoryStorage());
  const base = { trackId: "aurora-prototype", mode: "race", difficulty: "easy" };
  const first = repo.recordFinish({ ...base, bestLapSeconds: 60 });
  assert.equal(first.previousContextBest, null);
  assert.equal(first.contextPersisted, true);
  const faster = repo.recordFinish({ ...base, bestLapSeconds: 58 });
  assert.equal(faster.previousContextBest, 60);
  assert.equal(repo.recordFinish({ ...base, bestLapSeconds: 62 }).previousContextBest, 58);
  assert.equal(
    repo.recordFinish({ ...base, difficulty: "pro", bestLapSeconds: 40 }).previousContextBest,
    null,
  );
  assert.equal(
    repo.recordFinish({ ...base, mode: "time_trial", bestLapSeconds: 40 }).previousContextBest,
    null,
  );
  assert.equal(
    repo.recordFinish({ ...base, trackId: "port-meridian", bestLapSeconds: 40 })
      .previousContextBest,
    null,
  );
});

test("result feedback distinguishes first mark, progress, slower runs and unavailable storage", () => {
  const race = { player: { bestLapTime: 58.5 }, personalBestSectors: [10, null, 20.5] };
  const first = getResultProgress(race, { contextPersisted: true, previousContextBest: null });
  assert.match(first.comparison, /PRIMEIRA MARCA/);
  assert.match(first.goal, /00:58\.500/);
  assert.match(first.sectors, /S1 10,000s.*S3 20,500s/);
  assert.match(
    getResultProgress(race, { contextPersisted: true, previousContextBest: 60 }).comparison,
    /1,500 s MAIS RÁPIDO/,
  );
  const slower = getResultProgress(race, { contextPersisted: true, previousContextBest: 57 });
  assert.match(slower.comparison, /1,500 s ACIMA/);
  assert.match(slower.goal, /00:57\.000/);
  assert.match(getResultProgress(race, { contextPersisted: false }).comparison, /DESTA SESSÃO/);
  assert.equal(getResultProgress({ player: { bestLapTime: null } }, null), null);
});

test("pilot medals use a circuit's time-trial best and exact time thresholds", () => {
  const trackId = "aurora-prototype";
  const repo = createRecordsRepository(memoryStorage());
  repo.recordFinish({ trackId, mode: "race", difficulty: "easy", bestLapSeconds: 30 });
  assert.match(
    getMedalProgress(trackId, repo.getContextBestLap(trackId, "time_trial")).goal,
    /Primeira meta · Bronze/,
  );
  repo.recordFinish({ trackId, mode: "time_trial", difficulty: "easy", bestLapSeconds: 36.42 });
  const best = repo.getContextBestLap(trackId, "time_trial", "pro");
  assert.equal(
    getMedalProgress(trackId, best).goal,
    "Medalha de bronze · Faltam 0,420 s para a prata",
  );
  assert.match(getMedalProgress(trackId, 36).goal, /Medalha de prata/);
  assert.doesNotMatch(getMedalProgress(trackId, 32.501).targets, /Platina/);
  assert.match(getMedalProgress(trackId, 32.5).goal, /2,000 s para a platina/);
  assert.match(getMedalProgress(trackId, 30.5).goal, /Todas as medalhas conquistadas/);
  assert.match(getMedalProgress("port-meridian", 30).goal, /Medalha de prata/);
  for (const id of ["port-meridian", "hyperion-flats", "serra-apice", "helios-arena"]) {
    assert.match(getMedalProgress(id, null).targets, /Bronze.*Prata.*Ouro/);
    assert.doesNotMatch(getMedalProgress(id, 20).targets, /Platina/);
  }
  assert.equal(getMedalProgress("unknown", 30), null);
});

test("compact challenge links omit the track and ordinary result links still select it", () => {
  const invitation = new URL(buildGameLink({ challengeId: "abc", trackId: "port-meridian" }));
  const result = new URL(buildGameLink({ trackId: "port-meridian" }));
  assert.equal(invitation.pathname + "race/", result.pathname);
  assert.equal(invitation.search, "?c=abc");
  assert.equal(result.search, "?track=port-meridian");
});
