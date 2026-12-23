import { clamp } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";
import {
  CURRENT_RULES_VERSION,
  F1_2026_RULES,
  LEGACY_SURFACE_RULES,
  RACE_DEFAULTS,
  VEHICLE_SPEC,
} from "../config/rules.js";
import { TRACK_CATALOG, createTrack } from "../tracks/index.js";
import { createRace, stepRace } from "./race.js";

export const RULES_VERSION = CURRENT_RULES_VERSION;
export const REPLAY_FIXED_DT = 1 / 60;
export const MAX_TIME_TRIAL_TICKS = 60 * 180; // 3 minutes at 60 Hz
export const MAX_ENCODED_REPLAY_CHARS = 64 * 1024;
export const GHOST_SAMPLE_STEP_TICKS = 6; // 10 Hz sparse ghost frames

const FLAG_THROTTLE = 1;
const FLAG_BRAKE = 2;
const FLAG_BOOST = 4;
const FLAG_AERO_X = 8;

const REPLAY_MAGIC = 0x53; // 'S'
const REPLAY_FORMAT_VERSION = 1;

const VALID_TRACK_IDS = new Set(TRACK_CATALOG.map((t) => t.id));
const VALID_TEAM_IDS = new Set(TEAMS.map((t) => t.id));

function quantizeSteer(value) {
  return Math.round(clamp(Number(value) || 0, -1, 1) * 127);
}

export function packInput(input) {
  const steer = quantizeSteer(input?.steering);
  const throttleOn = (input?.throttle ?? 1) > 0.25;
  const brakeOn = (input?.brake ?? 0) > 0.25;
  const boostOn = Boolean(input?.boost);
  const aeroX = input?.aeroMode === "X";

  let flags = 0;
  if (throttleOn) flags |= FLAG_THROTTLE;
  if (brakeOn) flags |= FLAG_BRAKE;
  if (boostOn) flags |= FLAG_BOOST;
  if (aeroX) flags |= FLAG_AERO_X;

  return { steer, flags };
}

export function unpackInput(steer, flags) {
  return {
    steering: clamp(steer / 127, -1, 1),
    throttle: flags & FLAG_THROTTLE ? 1 : 0,
    brake: flags & FLAG_BRAKE ? 1 : 0,
    boost: Boolean(flags & FLAG_BOOST),
    aeroMode: flags & FLAG_AERO_X ? "X" : "Z",
  };
}

function bytesToBase64Url(bytes) {
  let binary = "";
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(encoded) {
  if (typeof encoded !== "string" || encoded.length === 0) {
    throw new Error("empty_replay");
  }
  if (encoded.length > MAX_ENCODED_REPLAY_CHARS) {
    throw new Error("replay_too_large");
  }
  if (!/^[A-Za-z0-9\-_]+$/.test(encoded)) {
    throw new Error("invalid_replay_encoding");
  }
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const base64 = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encodes quantized 60 Hz frames using simple Run-Length Encoding (RLE).
 * Header: [magic, version, tickCount u24 BE]
 * Run:    [steer int8->u8, flags u8, count u8 (1..255)]
 */
export function encodeReplayFrames(frames) {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error("empty_frames");
  }
  const totalTicks = frames.length;
  if (totalTicks > MAX_TIME_TRIAL_TICKS) {
    throw new Error("replay_too_long");
  }

  const out = [
    REPLAY_MAGIC,
    REPLAY_FORMAT_VERSION,
    (totalTicks >>> 16) & 0xff,
    (totalTicks >>> 8) & 0xff,
    totalTicks & 0xff,
  ];

  let i = 0;
  while (i < totalTicks) {
    const cur = frames[i];
    const steerByte = (cur.steer | 0) & 0xff;
    const flagsByte = (cur.flags | 0) & 0xff;
    let count = 1;
    while (
      i + count < totalTicks &&
      count < 255 &&
      ((frames[i + count].steer | 0) & 0xff) === steerByte &&
      ((frames[i + count].flags | 0) & 0xff) === flagsByte
    ) {
      count += 1;
    }
    out.push(steerByte, flagsByte, count);
    i += count;
  }

  return bytesToBase64Url(new Uint8Array(out));
}

export function decodeReplayFrames(encoded, maxTicks = MAX_TIME_TRIAL_TICKS) {
  const bytes = base64UrlToBytes(encoded);
  if (bytes.length < 8) {
    throw new Error("replay_truncated");
  }
  if (bytes[0] !== REPLAY_MAGIC || bytes[1] !== REPLAY_FORMAT_VERSION) {
    throw new Error("unsupported_replay_version");
  }
  const expectedTicks = (bytes[2] << 16) | (bytes[3] << 8) | bytes[4];
  if (expectedTicks <= 0 || expectedTicks > maxTicks) {
    throw new Error("invalid_tick_count");
  }

  const frames = [];
  let offset = 5;
  while (offset < bytes.length) {
    if (offset + 2 >= bytes.length) {
      throw new Error("replay_corrupt_run");
    }
    const rawSteer = bytes[offset];
    const steer = rawSteer > 127 ? rawSteer - 256 : rawSteer;
    const flags = bytes[offset + 1];
    const count = bytes[offset + 2];
    if (count === 0) {
      throw new Error("replay_zero_run");
    }
    if (frames.length + count > expectedTicks) {
      throw new Error("replay_tick_overflow");
    }
    for (let k = 0; k < count; k++) {
      frames.push({ steer, flags });
    }
    offset += 3;
  }

  if (frames.length !== expectedTicks) {
    throw new Error("replay_tick_mismatch");
  }
  return frames;
}

export function createReplayRecorder({ maxTicks = MAX_TIME_TRIAL_TICKS } = {}) {
  let frames = [];

  return {
    record(input) {
      if (frames.length >= maxTicks) return false;
      frames.push(packInput(input));
      return true;
    },
    getTickCount: () => frames.length,
    getFrames: () => frames,
    encode: () => encodeReplayFrames(frames),
    reset() {
      frames = [];
    },
  };
}

export function computeTrackFloorLapMs(track) {
  const absoluteMaxSpeed = VEHICLE_SPEC.maxSpeedX + F1_2026_RULES.standardBoostCeiling;
  return Math.floor((track.length / absoluteMaxSpeed) * 1000 * 0.95);
}

/**
 * Re-simulates a solo Time Trial replay deterministically at 60 Hz.
 * Returns authoritative server time, sector splits, and compact ghost samples.
 */
export function verifyTimeTrialReplay({
  trackId = RACE_DEFAULTS.trackId,
  teamId = RACE_DEFAULTS.teamId,
  seed = RACE_DEFAULTS.seed,
  encodedInputs,
  maxTicks = MAX_TIME_TRIAL_TICKS,
  includeGhostSamples = false,
  rulesVersion = RULES_VERSION,
} = {}) {
  if (rulesVersion !== RULES_VERSION && rulesVersion !== LEGACY_SURFACE_RULES) {
    return { valid: false, reason: "unsupported_rules_version" };
  }
  if (!VALID_TRACK_IDS.has(trackId)) {
    return { valid: false, reason: "invalid_track" };
  }
  if (!VALID_TEAM_IDS.has(teamId)) {
    return { valid: false, reason: "invalid_team" };
  }
  if (!Number.isInteger(seed)) {
    return { valid: false, reason: "invalid_seed" };
  }

  let frames;
  try {
    frames = decodeReplayFrames(encodedInputs, maxTicks);
  } catch (err) {
    return { valid: false, reason: err?.message ?? "decode_failed" };
  }

  const track = createTrack(trackId);
  const race = createRace({
    track,
    playerTeamId: teamId,
    rivalCount: 0,
    totalLaps: 1,
    seed,
    legacySurfacePhysics: rulesVersion === LEGACY_SURFACE_RULES,
  });

  const sectorMs = [null, null, null];
  const ghostSamples = includeGhostSamples ? [] : null;
  let ticksUsed = 0;

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const input = unpackInput(f.steer, f.flags);
    stepRace(race, input, REPLAY_FIXED_DT);
    ticksUsed += 1;

    for (const ev of race.events) {
      if (ev.type === "sector_split" && ev.sector >= 1 && ev.sector <= 3) {
        sectorMs[ev.sector - 1] = Math.round(ev.time * 1000);
      }
    }

    if (includeGhostSamples && race.player.lap >= 1 && !race.player.finished) {
      if (i % GHOST_SAMPLE_STEP_TICKS === 0) {
        const p = race.player;
        const t = Number((race.elapsedTime - p.lapStartTime).toFixed(3));
        ghostSamples.push({
          t,
          x: Number(p.x.toFixed(2)),
          y: Number(p.y.toFixed(2)),
          z: Number(p.z.toFixed(2)),
          yaw: Number(p.yaw.toFixed(3)),
          s: Number(p.s.toFixed(1)),
        });
      }
    }

    if (race.player.finished) break;
  }

  const p = race.player;
  if (!p.finished || p.bestLapTime === null || !Number.isFinite(p.bestLapTime)) {
    return { valid: false, reason: "lap_not_finished", ticks: ticksUsed };
  }

  const lapMs = Math.round(p.bestLapTime * 1000);
  const totalMs = Math.round(p.totalTime * 1000);
  const minLapMs = computeTrackFloorLapMs(track);

  if (lapMs < minLapMs) {
    return { valid: false, reason: "below_physical_minimum", lapMs, minLapMs };
  }

  return {
    valid: true,
    reason: null,
    rulesVersion,
    trackId,
    teamId,
    seed,
    lapMs,
    totalMs,
    s1Ms: sectorMs[0],
    s2Ms: sectorMs[1],
    s3Ms: sectorMs[2],
    ticks: ticksUsed,
    ...(includeGhostSamples ? { ghostSamples } : {}),
  };
}
