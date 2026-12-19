import { initializeApp, getApps } from "firebase/app";
import { getFirestore, doc, getDoc, runTransaction } from "firebase/firestore";
import { firebaseConfig, RANKINGS_COLLECTION, RANKINGS_DOC } from "./firebase-config.js";
import {
  DEFAULT_MIN_RANKING_TIME_MS,
  MAX_RANKING_TIME_MS,
  sanitizeRankingEntry,
} from "./validation.js";

const MAX_REMOTE_ENTRIES = 50;

function mergeRankingEntries(existing, incoming, bounds) {
  const seen = new Set();
  const combined = [];
  for (const rawItem of [...existing, ...incoming]) {
    const item = sanitizeRankingEntry(rawItem, bounds);
    if (!item) continue;
    const key = `${item.name}|${item.time}|${item.date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
  }
  combined.sort((a, b) => a.time - b.time);
  return combined.slice(0, MAX_REMOTE_ENTRIES);
}

function _isConfigured(cfg) {
  return Boolean(cfg.apiKey && cfg.projectId);
}

export class FirebaseRankingRepository {
  constructor({
    minTimeMs = DEFAULT_MIN_RANKING_TIME_MS,
    maxTimeMs = MAX_RANKING_TIME_MS,
  } = {}) {
    this._minTimeMs = minTimeMs;
    this._maxTimeMs = maxTimeMs;
    this._configured = _isConfigured(firebaseConfig);
    this._db = null;
    if (this._configured) {
      console.info("[Firebase] Ranking repository configured — remote sync enabled.");
    } else {
      console.warn(
        "[Firebase] VITE_FIREBASE_API_KEY is missing or project not set — rankings will only be saved locally.",
      );
    }
  }

  _getBounds() {
    return { minMs: this._minTimeMs, maxMs: this._maxTimeMs };
  }

  getMinTimeMs() {
    return this._minTimeMs;
  }

  getMaxTimeMs() {
    return this._maxTimeMs;
  }

  _getDb() {
    if (!this._db) {
      const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
      this._db = getFirestore(app);
    }
    return this._db;
  }

  isConfigured() {
    return this._configured;
  }

  async fetchAll() {
    if (!this._configured) {
      console.info("[RankingService] Firebase not configured — using local rankings.");
      return [];
    }
    try {
      const ref = doc(this._getDb(), RANKINGS_COLLECTION, RANKINGS_DOC);
      const snap = await getDoc(ref);
      if (!snap.exists()) return [];
      const data = snap.data();
      if (!Array.isArray(data.entries)) return [];
      return mergeRankingEntries([], data.entries, this._getBounds());
    } catch (err) {
      console.warn("[RankingService] Firebase fetchAll failed:", err.message);
      return [];
    }
  }

  async saveAll(entries) {
    if (!this._configured) return { ok: false, reason: "not_configured" };
    try {
      const db = this._getDb();
      const ref = doc(db, RANKINGS_COLLECTION, RANKINGS_DOC);
      const bounds = this._getBounds();
      const merged = await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const existing =
          snap.exists() && Array.isArray(snap.data()?.entries) ? snap.data().entries : [];
        const next = mergeRankingEntries(existing, entries, bounds);
        tx.set(ref, { entries: next });
        return next;
      });
      console.info(`[Firebase] Rankings merged & saved (${merged.length} entries).`);
      return { ok: true, count: merged.length };
    } catch (err) {
      console.error("[Firebase] saveAll transaction failed:", err.code ?? err.message, err);
      throw err;
    }
  }
}
