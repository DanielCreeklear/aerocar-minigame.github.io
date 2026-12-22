import test from "node:test";
import assert from "node:assert/strict";
import { createRecordsRepository } from "../src/v2/storage/repositories.js";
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
