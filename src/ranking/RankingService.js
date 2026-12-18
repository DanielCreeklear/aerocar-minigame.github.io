function _validateEntry(e) {
  return (
    Boolean(e) &&
    typeof e.name === "string" &&
    e.name.trim().length > 0 &&
    typeof e.time === "number" &&
    Number.isFinite(e.time) &&
    e.time > 0
  );
}
function _sanitizeName(raw) {
  return (
    (raw ?? "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 8) || "ACE"
  );
}
function _sortAndTrim(entries) {
  return [...entries].sort((a, b) => a.time - b.time);
}
export class RankingService {
  constructor(repository) {
    this._repo = repository;
  }
  async load() {
    const raw = await this._repo.fetchAll();
    return _sortAndTrim(raw.filter(_validateEntry));
  }
  async save(rawName, timeMs) {
    if (!Number.isFinite(timeMs) || timeMs <= 0) {
      throw new Error(`Invalid ranking time: ${timeMs}`);
    }
    const name = _sanitizeName(rawName);
    const entry = {
      name,
      time: Math.round(timeMs),
      date: new Date().toISOString().slice(0, 10),
    };
    const current = await this._repo.fetchAll();
    const next = _sortAndTrim([...current.filter(_validateEntry), entry]);
    const saveStatus = await this._repo.saveAll(next);
    const newEntryIndex = next.findIndex((r) => r.time === entry.time && r.name === entry.name);
    return { rankings: next, newEntryIndex, saveStatus };
  }
}
