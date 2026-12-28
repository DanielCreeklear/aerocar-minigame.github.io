import { mergePaceHistory } from "../ai/adaptive-pace.js";
import { CURRENT_RULES_VERSION } from "../config/rules.js";
import { TEAMS } from "../config/palette.js";
import { TRACK_CATALOG } from "../tracks/index.js";

const SETTINGS_KEY = "apex_v2_settings";
const RECORDS_KEY = "apex_v2_records";
const CONTEXT_RECORDS_KEY = "sector26.best_laps.v1";
const VALID_TEAM_IDS = new Set(TEAMS.map((t) => t.id));
const VALID_TRACK_IDS = new Set(TRACK_CATALOG.map((t) => t.id));

function resolveStorage(customStorage) {
  if (customStorage !== undefined) return customStorage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readJson(storage, key) {
  if (!storage) {
    return { ok: false, data: null, error: "storage_unavailable" };
  }
  try {
    const raw = storage.getItem(key);
    if (!raw) return { ok: true, data: null, error: null };
    return { ok: true, data: JSON.parse(raw), error: null };
  } catch (err) {
    console.warn(`[Storage] Failed to read ${key}:`, err?.message ?? err);
    return { ok: false, data: null, error: err?.message ?? "read_failed" };
  }
}

function writeJson(storage, key, value) {
  if (!storage) {
    return { ok: false, persisted: false, error: "storage_unavailable" };
  }
  try {
    storage.setItem(key, JSON.stringify(value));
    return { ok: true, persisted: true, error: null };
  } catch (err) {
    console.warn(`[Storage] Failed to write ${key}:`, err?.message ?? err);
    return { ok: false, persisted: false, error: err?.message ?? "write_failed" };
  }
}

const VALID_TOUCH_MODES = new Set(["auto", "on", "off"]);
const VALID_STEERING_MODES = new Set(["analog", "touch", "tilt"]);
const VALID_TILT_SENSITIVITIES = new Set(["low", "medium", "high"]);
const VALID_DIFFICULTIES = new Set(["easy", "guided", "pro"]);

export function sanitizeSettings(raw) {
  const obj = raw && typeof raw === "object" ? raw : {};
  return {
    teamId: VALID_TEAM_IDS.has(obj.teamId) ? obj.teamId : "apex",
    trackId: VALID_TRACK_IDS.has(obj.trackId) ? obj.trackId : "aurora-prototype",
    showFps: obj.showFps === true,
    muted: typeof obj.muted === "boolean" ? obj.muted : false,
    musicEnabled: typeof obj.musicEnabled === "boolean" ? obj.musicEnabled : true,
    cameraMode: obj.cameraMode === "hood" ? "hood" : "chase",
    touchControls: VALID_TOUCH_MODES.has(obj.touchControls) ? obj.touchControls : "auto",
    steeringMode: VALID_STEERING_MODES.has(obj.steeringMode) ? obj.steeringMode : "touch",
    tiltSensitivity: VALID_TILT_SENSITIVITIES.has(obj.tiltSensitivity)
      ? obj.tiltSensitivity
      : "medium",
    difficulty: VALID_DIFFICULTIES.has(obj.difficulty) ? obj.difficulty : "easy",
  };
}

export function sanitizeRecords(raw) {
  const obj = raw && typeof raw === "object" ? raw : {};
  const bestLap =
    typeof obj.bestLapSeconds === "number" &&
    Number.isFinite(obj.bestLapSeconds) &&
    obj.bestLapSeconds > 0 &&
    obj.bestLapSeconds < 3600
      ? obj.bestLapSeconds
      : null;

  const racesCompleted =
    typeof obj.racesCompleted === "number" &&
    Number.isInteger(obj.racesCompleted) &&
    obj.racesCompleted >= 0
      ? obj.racesCompleted
      : 0;

  const wins =
    typeof obj.wins === "number" && Number.isInteger(obj.wins) && obj.wins >= 0
      ? Math.min(obj.wins, racesCompleted)
      : 0;

  return {
    bestLapSeconds: bestLap,
    racesCompleted,
    wins,
  };
}

export function createSettingsRepository(customStorage) {
  const storage = resolveStorage(customStorage);

  function load() {
    const res = readJson(storage, SETTINGS_KEY);
    return {
      ok: res.ok,
      error: res.error,
      data: sanitizeSettings(res.data),
    };
  }

  function save(partial) {
    const current = load().data;
    const next = sanitizeSettings({ ...current, ...partial });
    const write = writeJson(storage, SETTINGS_KEY, next);
    return { ...write, data: next };
  }

  return { load, save };
}

export function createAdaptivePaceRepository(customStorage) {
  const storage = resolveStorage(customStorage);
  const key = `sector26.adaptive-pace.v1.${CURRENT_RULES_VERSION}`;
  const context = (trackId, difficulty) => `${trackId}:${difficulty}`;

  function load(trackId, difficulty) {
    return mergePaceHistory(readJson(storage, key).data?.[context(trackId, difficulty)]);
  }

  function record(trackId, difficulty, samples) {
    if (!VALID_TRACK_IDS.has(trackId) || !VALID_DIFFICULTIES.has(difficulty) || !samples.length)
      return;
    const saved = readJson(storage, key).data;
    const id = context(trackId, difficulty);
    return writeJson(storage, key, { ...saved, [id]: mergePaceHistory(saved?.[id], samples) });
  }

  return { load, record };
}

export function createRecordsRepository(customStorage) {
  const storage = resolveStorage(customStorage);

  function load() {
    const res = readJson(storage, RECORDS_KEY);
    return {
      ok: res.ok,
      error: res.error,
      data: sanitizeRecords(res.data),
    };
  }

  function readContextRecords() {
    const { data } = readJson(storage, CONTEXT_RECORDS_KEY);
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  }

  function getContextBestLap(trackId, mode, difficulty) {
    const key = JSON.stringify([trackId, mode, mode === "time_trial" ? "pro" : difficulty]);
    const seconds = readContextRecords()[key];
    return Number.isFinite(seconds) && seconds > 0 && seconds < 3600 ? seconds : null;
  }

  function recordFinish({ bestLapSeconds = null, won = false, trackId, mode, difficulty } = {}) {
    const current = load().data;
    const validLap =
      typeof bestLapSeconds === "number" && Number.isFinite(bestLapSeconds) && bestLapSeconds > 0
        ? bestLapSeconds
        : null;

    const improvedBest =
      validLap !== null && (current.bestLapSeconds === null || validLap < current.bestLapSeconds);

    const next = sanitizeRecords({
      bestLapSeconds: improvedBest ? validLap : current.bestLapSeconds,
      racesCompleted: current.racesCompleted + 1,
      wins: current.wins + (won ? 1 : 0),
    });

    const write = writeJson(storage, RECORDS_KEY, next);
    let previousContextBest = null;
    let contextPersisted = false;
    if (
      validLap !== null &&
      VALID_TRACK_IDS.has(trackId) &&
      (mode === "race" || mode === "time_trial")
    ) {
      const key = JSON.stringify([trackId, mode, mode === "time_trial" ? "pro" : difficulty]);
      const records = readContextRecords();
      const oldBest = records[key];
      if (Number.isFinite(oldBest) && oldBest > 0 && oldBest < 3600) previousContextBest = oldBest;
      records[key] =
        previousContextBest === null ? validLap : Math.min(previousContextBest, validLap);
      contextPersisted = writeJson(storage, CONTEXT_RECORDS_KEY, records).persisted;
    }
    return {
      ...write,
      data: next,
      isNewPersonalBest: improvedBest,
      previousContextBest,
      contextPersisted,
    };
  }

  return { load, recordFinish, getContextBestLap };
}
