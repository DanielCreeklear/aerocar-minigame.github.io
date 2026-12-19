export const LEGACY_2D_RANKING_KEY = "apexz_rankings";
export const V2_3D_RANKING_KEY = "apex_v2_rankings";

// 2D track (seed 20260306, 10 segments, 3 laps) has lapLength ~18068.77 units.
// Even an impossible straight line at max boost (25.3 u/frame) takes 35.71s.
export const DEFAULT_MIN_RANKING_TIME_MS = 30_000;
// 3D Circuito Aurora is 1947.02m; even straight-line at 100.5 m/s takes ~19.37s/lap.
export const V2_MIN_LAP_TIME_MS = 19_000;
export const MAX_RANKING_TIME_MS = 3_600_000;
export const MAX_RANKING_NAME_LENGTH = 8;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeRankingName(raw) {
  if (typeof raw !== "string") return "ACE";
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, MAX_RANKING_NAME_LENGTH);
  return cleaned || "ACE";
}

export function sanitizeRankingDate(raw) {
  if (typeof raw === "string" && DATE_RE.test(raw)) return raw;
  return "";
}

export function isValidRankingTime(
  timeMs,
  { minMs = DEFAULT_MIN_RANKING_TIME_MS, maxMs = MAX_RANKING_TIME_MS } = {},
) {
  return typeof timeMs === "number" && Number.isFinite(timeMs) && timeMs >= minMs && timeMs <= maxMs;
}

export function sanitizeRankingEntry(
  raw,
  { minMs = DEFAULT_MIN_RANKING_TIME_MS, maxMs = MAX_RANKING_TIME_MS } = {},
) {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.name !== "string" || raw.name.trim().length === 0) return null;
  if (!isValidRankingTime(raw.time, { minMs, maxMs })) return null;
  return {
    name: sanitizeRankingName(raw.name),
    time: Math.round(raw.time),
    date: sanitizeRankingDate(raw.date),
  };
}
