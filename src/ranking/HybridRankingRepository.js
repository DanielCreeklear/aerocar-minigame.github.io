export class HybridRankingRepository {
  constructor(localRepo, firebaseRepo) {
    this._local = localRepo;
    this._firebase = firebaseRepo;
  }
  getMinTimeMs() {
    return this._local?.getMinTimeMs?.() ?? this._firebase?.getMinTimeMs?.();
  }
  getMaxTimeMs() {
    return this._local?.getMaxTimeMs?.() ?? this._firebase?.getMaxTimeMs?.();
  }
  async fetchAll() {
    if (this._firebase.isConfigured()) {
      const remote = await this._firebase.fetchAll();
      if (remote.length > 0) {
        await this._local.saveAll(remote);
        return remote;
      }
    }
    return this._local.fetchAll();
  }
  async saveAll(entries) {
    const localResult = await this._local.saveAll(entries);
    if (!this._firebase.isConfigured()) {
      return {
        local: localResult ?? { ok: true },
        remote: { ok: false, reason: "not_configured" },
      };
    }
    let timerId = null;
    const timeout = new Promise((_, reject) => {
      timerId = setTimeout(() => reject(new Error("Firebase save timed out after 8s")), 8000);
    });
    try {
      const remoteResult = await Promise.race([this._firebase.saveAll(entries), timeout]);
      return { local: localResult ?? { ok: true }, remote: remoteResult ?? { ok: true } };
    } catch (err) {
      console.warn("[Firebase] Background sync failed:", err?.message ?? err);
      return {
        local: localResult ?? { ok: true },
        remote: { ok: false, error: err?.message ?? String(err) },
      };
    } finally {
      if (timerId !== null) clearTimeout(timerId);
    }
  }
}
