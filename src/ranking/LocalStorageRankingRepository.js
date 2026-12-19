import {
  DEFAULT_MIN_RANKING_TIME_MS,
  LEGACY_2D_RANKING_KEY,
  MAX_RANKING_TIME_MS,
  sanitizeRankingEntry,
} from "./validation.js";

export class LocalStorageRankingRepository {
  constructor({
    storageKey = LEGACY_2D_RANKING_KEY,
    minTimeMs = DEFAULT_MIN_RANKING_TIME_MS,
    maxTimeMs = MAX_RANKING_TIME_MS,
  } = {}) {
    this._storageKey = storageKey;
    this._minTimeMs = minTimeMs;
    this._maxTimeMs = maxTimeMs;
  }

  getMinTimeMs() {
    return this._minTimeMs;
  }

  getMaxTimeMs() {
    return this._maxTimeMs;
  }

  _sanitizeList(entries) {
    if (!Array.isArray(entries)) return [];
    const bounds = { minMs: this._minTimeMs, maxMs: this._maxTimeMs };
    const clean = [];
    for (const item of entries) {
      const sanitized = sanitizeRankingEntry(item, bounds);
      if (sanitized) clean.push(sanitized);
    }
    return clean;
  }

  fetchAll() {
    try {
      const raw = localStorage.getItem(this._storageKey);
      if (!raw) return Promise.resolve([]);
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return Promise.resolve([]);
      return Promise.resolve(this._sanitizeList(parsed));
    } catch (err) {
      console.warn("[Ranking] Failed to read local rankings:", err?.message ?? err);
      return Promise.resolve([]);
    }
  }
  saveAll(entries) {
    const clean = this._sanitizeList(entries);
    try {
      localStorage.setItem(this._storageKey, JSON.stringify(clean));
      return Promise.resolve({ ok: true });
    } catch (err) {
      console.warn("[Ranking] Failed to persist local rankings:", err?.message ?? err);
      return Promise.resolve({ ok: false, error: err?.message ?? String(err) });
    }
  }
}
