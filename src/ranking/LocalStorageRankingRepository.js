const STORAGE_KEY = "apexz_rankings";

function isValidEntry(e) {
  return (
    Boolean(e) &&
    typeof e.name === "string" &&
    e.name.trim().length > 0 &&
    typeof e.time === "number" &&
    Number.isFinite(e.time) &&
    e.time > 0
  );
}

export class LocalStorageRankingRepository {
  fetchAll() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return Promise.resolve([]);
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return Promise.resolve([]);
      return Promise.resolve(parsed.filter(isValidEntry));
    } catch (err) {
      console.warn("[Ranking] Failed to read local rankings:", err?.message ?? err);
      return Promise.resolve([]);
    }
  }
  saveAll(entries) {
    const clean = Array.isArray(entries) ? entries.filter(isValidEntry) : [];
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      return Promise.resolve({ ok: true });
    } catch (err) {
      console.warn("[Ranking] Failed to persist local rankings:", err?.message ?? err);
      return Promise.resolve({ ok: false, error: err?.message ?? String(err) });
    }
  }
}
