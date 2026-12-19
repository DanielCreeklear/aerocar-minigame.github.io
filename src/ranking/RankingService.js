import {
  DEFAULT_MIN_RANKING_TIME_MS,
  MAX_RANKING_TIME_MS,
  isValidRankingTime,
  sanitizeRankingEntry,
  sanitizeRankingName,
} from "./validation.js";

function _sortAndTrim(entries) {
  return [...entries].sort((a, b) => a.time - b.time);
}

export class RankingService {
  constructor(repository) {
    this._repo = repository;
    this._bounds = {
      minMs: repository?.getMinTimeMs?.() ?? DEFAULT_MIN_RANKING_TIME_MS,
      maxMs: repository?.getMaxTimeMs?.() ?? MAX_RANKING_TIME_MS,
    };
  }
  async load() {
    const raw = await this._repo.fetchAll();
    const clean = [];
    for (const item of raw) {
      const sanitized = sanitizeRankingEntry(item, this._bounds);
      if (sanitized) clean.push(sanitized);
    }
    return _sortAndTrim(clean);
  }
  async save(rawName, timeMs) {
    if (!isValidRankingTime(timeMs, this._bounds)) {
      throw new Error(`Invalid ranking time: ${timeMs}`);
    }
    const name = sanitizeRankingName(rawName);
    const entry = {
      name,
      time: Math.round(timeMs),
      date: new Date().toISOString().slice(0, 10),
    };
    const current = await this._repo.fetchAll();
    const validCurrent = [];
    for (const item of current) {
      const sanitized = sanitizeRankingEntry(item, this._bounds);
      if (sanitized) validCurrent.push(sanitized);
    }
    const next = _sortAndTrim([...validCurrent, entry]);
    const saveStatus = await this._repo.saveAll(next);
    const newEntryIndex = next.findIndex((r) => r.time === entry.time && r.name === entry.name);
    return { rankings: next, newEntryIndex, saveStatus };
  }
}
