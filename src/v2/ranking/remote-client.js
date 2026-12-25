import { RULES_VERSION } from "../simulation/replay.js";

function normalizeBaseUrl(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  return trimmed.replace(/\/+$/, "");
}

function getConfiguredApiUrl() {
  try {
    return normalizeBaseUrl(import.meta.env?.VITE_RANKING_API_URL);
  } catch {
    return "";
  }
}

export function createRemoteRankingClient({
  baseUrl = getConfiguredApiUrl(),
  fetchImpl = globalThis.fetch,
} = {}) {
  const apiBase = normalizeBaseUrl(baseUrl);
  const configured = Boolean(apiBase && typeof fetchImpl === "function");

  async function requestJson(path, options = {}, timeoutMs = 10_000) {
    if (!configured) {
      return { ok: false, error: "not_configured" };
    }
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetchImpl(`${apiBase}${path}`, {
        ...options,
        signal: controller?.signal,
        headers: {
          "Content-Type": "application/json",
          ...(options.headers ?? {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, status: res.status, error: data?.error ?? `http_${res.status}` };
      }
      return { ok: true, status: res.status, data };
    } catch (err) {
      return {
        ok: false,
        error: err?.name === "AbortError" ? "timeout" : (err?.message ?? "network_error"),
      };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  return {
    isConfigured: () => configured,
    getBaseUrl: () => apiBase,
    getRulesVersion: () => RULES_VERSION,

    async startTimeTrial({ trackId, turnstileToken = null, dailyDate, timeoutMs } = {}) {
      return requestJson(
        "/api/runs/start",
        {
          method: "POST",
          body: JSON.stringify({ trackId, mode: "time_trial", turnstileToken, dailyDate }),
        },
        timeoutMs,
      );
    },

    async submitTimeTrial({ runToken, name, teamId, inputs, claimedLapMs } = {}) {
      return requestJson("/api/runs/submit", {
        method: "POST",
        body: JSON.stringify({ runToken, name, teamId, inputs, claimedLapMs }),
      });
    },

    async fetchLeaderboard({ trackId, scope = "weekly", limit = 50 } = {}) {
      const params = new URLSearchParams({
        trackId: String(trackId ?? "aurora-prototype"),
        scope: ["all", "daily"].includes(scope) ? scope : "weekly",
        limit: String(limit),
      });
      return requestJson(`/api/leaderboard?${params.toString()}`, { method: "GET" });
    },

    async fetchGhost(runId) {
      const safeId = encodeURIComponent(String(runId ?? ""));
      return requestJson(`/api/runs/${safeId}/ghost`, { method: "GET" });
    },
  };
}
