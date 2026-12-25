import { LEGACY_SURFACE_RULES } from "../../src/v2/config/rules.js";
import { getDailyChallenge } from "../../src/v2/config/daily.js";
import { RULES_VERSION, verifyTimeTrialReplay } from "../../src/v2/simulation/replay.js";
import { TRACK_CATALOG } from "../../src/v2/tracks/index.js";
import { buildGameLink } from "../../src/v2/config/community.js";

const VALID_TRACK_IDS = new Set(TRACK_CATALOG.map((t) => t.id));
const TOKEN_TTL_MS = 5 * 60 * 1000;
const REALTIME_TOLERANCE_MS = 1500;
const MAX_BODY_BYTES = 96 * 1024;
const BLOCKED_NAMES = new Set(["HITLER", "NAZI", "FDP", "PUTA", "CARALHO", "MERDA", "PORRA"]);

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function getAllowedOrigins(env) {
  return String(env?.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") ?? "";
  const allowed = getAllowedOrigins(env);
  const allowOrigin = allowed.includes(origin) ? origin : (allowed[0] ?? "*");
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(request, env, payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": status === 200 ? "public, max-age=10" : "no-store",
      ...corsHeaders(request, env),
    },
  });
}

function toBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const base64 = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signToken(payload, secret) {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)));
  return `${body}.${toBase64Url(sig)}`;
}

async function verifyToken(token, secret) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sigStr] = parts;
  let sigBytes;
  try {
    sigBytes = fromBase64Url(sigStr);
  } catch {
    return null;
  }
  const key = await importHmacKey(secret);
  const ok = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(body));
  if (!ok) return null;
  try {
    return JSON.parse(decoder.decode(fromBase64Url(body)));
  } catch {
    return null;
  }
}

export function getIsoWeekKey(dateMs = Date.now()) {
  const d = new Date(dateMs);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc - yearStart) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function sanitizePlayerName(raw) {
  const clean = String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  if (!clean) return "ACE";
  if (BLOCKED_NAMES.has(clean)) return "DRIVER";
  return clean;
}

async function sha256Hex(text) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function checkRateLimit(db, action, ip, maxRequests, windowMs = 60_000) {
  const now = Date.now();
  const bucketKey = `${action}:${await sha256Hex(ip)}`;
  const row = await db
    .prepare("SELECT count, reset_at FROM rate_limits WHERE bucket_key = ?")
    .bind(bucketKey)
    .first();

  if (!row || row.reset_at <= now) {
    await db
      .prepare("INSERT OR REPLACE INTO rate_limits (bucket_key, count, reset_at) VALUES (?, 1, ?)")
      .bind(bucketKey, now + windowMs)
      .run();
    return true;
  }

  if (row.count >= maxRequests) return false;

  await db
    .prepare("UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?")
    .bind(bucketKey)
    .run();
  return true;
}

async function verifyTurnstile(token, ip, secret) {
  if (!secret) return true;
  if (!token || typeof token !== "string") return false;
  const form = new URLSearchParams();
  form.set("secret", secret);
  form.set("response", token);
  if (ip) form.set("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  if (!res.ok) return false;
  const data = await res.json();
  return Boolean(data.success);
}

async function readJsonBody(request) {
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    throw new Error("payload_too_large");
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new Error("payload_too_large");
  }
  return JSON.parse(text);
}

function formatLapMs(ms) {
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  const millis = ms % 1000;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

async function notifyDiscordTop3(env, { playerName, trackId, teamId, lapMs, weeklyRank, runId }) {
  if (!env.DISCORD_WEBHOOK_URL || weeklyRank > 3) return;
  const trackDef = TRACK_CATALOG.find((t) => t.id === trackId);
  const trackName = trackDef?.name ?? trackId;
  const content =
    `**[SECTOR 26 · P${weeklyRank} DA SEMANA]** ` +
    `\`${playerName}\` marcou **${formatLapMs(lapMs)}** em **${trackName}** (${teamId.toUpperCase()})` +
    ` · Desafiar: ${buildGameLink({ challengeId: runId })}`;
  await fetch(env.DISCORD_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  }).catch(() => {});
}

export default {
  async fetch(request, env, ctx) {
    const rulesVersion =
      env.RANKING_RULES_VERSION === LEGACY_SURFACE_RULES ? LEGACY_SURFACE_RULES : RULES_VERSION;
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    if (pathname === "/api/health" && request.method === "GET") {
      return jsonResponse(request, env, {
        ok: true,
        rulesVersion,
        tracks: TRACK_CATALOG.map((t) => t.id),
      });
    }

    const secret = env.SIGNING_SECRET;
    if (!secret && (pathname === "/api/runs/start" || pathname === "/api/runs/submit")) {
      return jsonResponse(request, env, { error: "server_misconfigured" }, 500);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "0.0.0.0";

    if (pathname === "/api/runs/start" && request.method === "POST") {
      const allowed = await checkRateLimit(env.DB, "start", ip, 25);
      if (!allowed) return jsonResponse(request, env, { error: "rate_limited" }, 429);

      let body;
      try {
        body = await readJsonBody(request);
      } catch {
        return jsonResponse(request, env, { error: "invalid_json" }, 400);
      }

      const trackId = String(body?.trackId ?? "aurora-prototype");
      if (!VALID_TRACK_IDS.has(trackId)) {
        return jsonResponse(request, env, { error: "invalid_track" }, 400);
      }

      const turnstileOk = await verifyTurnstile(body?.turnstileToken, ip, env.TURNSTILE_SECRET);
      if (!turnstileOk) {
        return jsonResponse(request, env, { error: "captcha_failed" }, 403);
      }

      const now = Date.now();
      const daily = body?.dailyDate == null ? null : getDailyChallenge(now);
      if (daily && (body.dailyDate !== daily.date || trackId !== daily.trackId)) {
        return jsonResponse(request, env, { error: "daily_changed" }, 409);
      }
      const seed = Number.parseInt(env.DEFAULT_SEED ?? "42", 10) || 42;
      const payload = {
        runId: crypto.randomUUID(),
        trackId,
        mode: "time_trial",
        rulesVersion,
        seed,
        issuedAt: now,
        expiresAt: Math.min(now + TOKEN_TTL_MS, daily?.endsAt ?? Infinity),
        ...(daily ? { dailyDate: daily.date } : {}),
      };
      const runToken = await signToken(payload, secret);
      return jsonResponse(request, env, {
        runToken,
        runId: payload.runId,
        seed,
        rulesVersion,
        expiresAt: payload.expiresAt,
        ...(daily ? { dailyDate: daily.date } : {}),
      });
    }

    if (pathname === "/api/runs/submit" && request.method === "POST") {
      const allowed = await checkRateLimit(env.DB, "submit", ip, 12);
      if (!allowed) return jsonResponse(request, env, { error: "rate_limited" }, 429);

      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        const status = err?.message === "payload_too_large" ? 413 : 400;
        return jsonResponse(request, env, { error: err?.message ?? "invalid_json" }, status);
      }

      const tokenPayload = await verifyToken(body?.runToken, secret);
      const now = Date.now();
      if (!tokenPayload || tokenPayload.expiresAt <= now || tokenPayload.mode !== "time_trial") {
        return jsonResponse(request, env, { error: "invalid_or_expired_token" }, 403);
      }
      if (tokenPayload.rulesVersion !== rulesVersion) {
        return jsonResponse(request, env, { error: "rules_version_mismatch" }, 409);
      }

      // Single-use token check (anti-replay)
      const used = await env.DB.prepare("SELECT run_id FROM used_tokens WHERE run_id = ?")
        .bind(tokenPayload.runId)
        .first();
      if (used) {
        return jsonResponse(request, env, { error: "token_already_used" }, 409);
      }

      const verification = verifyTimeTrialReplay({
        rulesVersion,
        trackId: tokenPayload.trackId,
        teamId: String(body?.teamId ?? "apex"),
        seed: tokenPayload.seed,
        encodedInputs: body?.inputs,
      });

      if (!verification.valid) {
        return jsonResponse(request, env, { error: verification.reason }, 422);
      }

      // Real-time elapsed check (prevents clock speedhacks)
      if (now - tokenPayload.issuedAt < verification.totalMs - REALTIME_TOLERANCE_MS) {
        return jsonResponse(request, env, { error: "elapsed_too_fast" }, 422);
      }

      const playerName = sanitizePlayerName(body?.name);
      const dailyDate = tokenPayload.dailyDate ?? null;
      const mode = dailyDate ? "daily" : "time_trial";
      const weekKey = dailyDate ?? getIsoWeekKey(now);

      await env.DB.batch([
        env.DB.prepare("INSERT INTO used_tokens (run_id, expires_at) VALUES (?, ?)").bind(
          tokenPayload.runId,
          tokenPayload.expiresAt,
        ),
        env.DB.prepare(
          `INSERT INTO runs
            (id, track_id, mode, rules_version, week_key, player_name, team_id, seed, lap_ms, s1_ms, s2_ms, s3_ms, replay_rle, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          tokenPayload.runId,
          verification.trackId,
          mode,
          rulesVersion,
          weekKey,
          playerName,
          verification.teamId,
          verification.seed,
          verification.lapMs,
          verification.s1Ms,
          verification.s2Ms,
          verification.s3Ms,
          body.inputs,
          now,
        ),
        env.DB.prepare("DELETE FROM used_tokens WHERE expires_at < ?").bind(now),
      ]);

      const rankRow = await env.DB.prepare(
        `SELECT COUNT(*) + 1 AS rank FROM runs
         WHERE track_id = ? AND mode = ? AND rules_version = ? AND week_key = ? AND lap_ms < ?`,
      )
        .bind(verification.trackId, mode, rulesVersion, weekKey, verification.lapMs)
        .first();
      const weeklyRank = rankRow?.rank ?? 1;

      if (!dailyDate && ctx?.waitUntil) {
        ctx.waitUntil(
          notifyDiscordTop3(env, {
            playerName,
            trackId: verification.trackId,
            teamId: verification.teamId,
            lapMs: verification.lapMs,
            weeklyRank,
            runId: tokenPayload.runId,
          }),
        );
      }

      return jsonResponse(
        request,
        env,
        {
          ok: true,
          runId: tokenPayload.runId,
          name: playerName,
          trackId: verification.trackId,
          teamId: verification.teamId,
          lapMs: verification.lapMs,
          s1Ms: verification.s1Ms,
          s2Ms: verification.s2Ms,
          s3Ms: verification.s3Ms,
          ...(dailyDate ? { dailyDate, dailyRank: weeklyRank } : { weeklyRank }),
          weekKey,
          rulesVersion,
        },
        201,
      );
    }

    if (pathname === "/api/leaderboard" && request.method === "GET") {
      const requestedScope = url.searchParams.get("scope");
      const scope = ["all", "daily"].includes(requestedScope) ? requestedScope : "weekly";
      const daily = scope === "daily" ? getDailyChallenge() : null;
      const trackId = daily?.trackId ?? (url.searchParams.get("trackId") || "aurora-prototype");
      if (!VALID_TRACK_IDS.has(trackId)) {
        return jsonResponse(request, env, { error: "invalid_track" }, 400);
      }
      const limit = Math.max(
        1,
        Math.min(50, Number.parseInt(url.searchParams.get("limit") || "50", 10) || 50),
      );
      const weekKey = daily?.date ?? getIsoWeekKey();

      const stmt =
        scope !== "all"
          ? env.DB.prepare(
              `SELECT id, player_name AS name, team_id AS teamId, lap_ms AS time, s1_ms AS s1Ms, s2_ms AS s2Ms, s3_ms AS s3Ms, week_key AS weekKey, created_at AS createdAt
               FROM runs
               WHERE track_id = ? AND mode = ? AND rules_version = ? AND week_key = ?
               ORDER BY lap_ms ASC, created_at ASC
               LIMIT ?`,
            ).bind(trackId, daily ? "daily" : "time_trial", rulesVersion, weekKey, limit)
          : env.DB.prepare(
              `SELECT id, player_name AS name, team_id AS teamId, lap_ms AS time, s1_ms AS s1Ms, s2_ms AS s2Ms, s3_ms AS s3Ms, week_key AS weekKey, created_at AS createdAt
               FROM runs
               WHERE track_id = ? AND mode = 'time_trial' AND rules_version = ?
               ORDER BY lap_ms ASC, created_at ASC
               LIMIT ?`,
            ).bind(trackId, rulesVersion, limit);

      const { results } = await stmt.all();
      return jsonResponse(request, env, {
        trackId,
        scope,
        ...(daily ? { dailyDate: daily.date, endsAt: daily.endsAt } : {}),
        weekKey,
        rulesVersion,
        entries: (results ?? []).map((r) => ({
          id: r.id,
          name: r.name,
          teamId: r.teamId,
          time: r.time,
          s1Ms: r.s1Ms,
          s2Ms: r.s2Ms,
          s3Ms: r.s3Ms,
          weekKey: r.weekKey,
          date: new Date(r.createdAt).toISOString().slice(0, 10),
        })),
      });
    }

    const ghostMatch = pathname.match(/^\/api\/runs\/([a-f0-9-]+)\/ghost$/i);
    if (ghostMatch && request.method === "GET") {
      const runId = ghostMatch[1];
      const row = await env.DB.prepare(
        `SELECT id, track_id AS trackId, player_name AS name, team_id AS teamId, seed, lap_ms AS lapMs, replay_rle AS replayRle, rules_version AS rulesVersion
         FROM runs WHERE id = ?`,
      )
        .bind(runId)
        .first();
      if (!row) return jsonResponse(request, env, { error: "run_not_found" }, 404);

      const verified = verifyTimeTrialReplay({
        trackId: row.trackId,
        teamId: row.teamId,
        seed: row.seed,
        encodedInputs: row.replayRle,
        rulesVersion: row.rulesVersion,
        includeGhostSamples: true,
      });
      if (!verified.valid) {
        return jsonResponse(request, env, { error: "ghost_unavailable" }, 500);
      }

      return jsonResponse(request, env, {
        id: row.id,
        name: row.name,
        trackId: row.trackId,
        teamId: row.teamId,
        lapMs: row.lapMs,
        samples: verified.ghostSamples,
      });
    }

    return jsonResponse(request, env, { error: "not_found" }, 404);
  },
};
