import { clamp } from "../../utils/math.js";

export const CLIP_ZONE_MIN_CURVATURE = 0.013;

export function getClipZoneSide(curvature) {
  if (Math.abs(curvature) <= CLIP_ZONE_MIN_CURVATURE) return 0;
  return curvature > 0 ? 1 : -1;
}

function catmullRomValue(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function evaluateClosedSpline(points, index, t) {
  const n = points.length;
  const p0 = points[(index - 1 + n) % n];
  const p1 = points[index % n];
  const p2 = points[(index + 1) % n];
  const p3 = points[(index + 2) % n];
  return {
    x: catmullRomValue(p0.x, p1.x, p2.x, p3.x, t),
    y: catmullRomValue(p0.y, p1.y, p2.y, p3.y, t),
    z: catmullRomValue(p0.z, p1.z, p2.z, p3.z, t),
    banking: catmullRomValue(p0.banking ?? 0, p1.banking ?? 0, p2.banking ?? 0, p3.banking ?? 0, t),
    width: catmullRomValue(
      p0.width ?? 13.5,
      p1.width ?? 13.5,
      p2.width ?? 13.5,
      p3.width ?? 13.5,
      t,
    ),
    runoff: catmullRomValue(
      p0.runoff ?? 5.5,
      p1.runoff ?? 5.5,
      p2.runoff ?? 5.5,
      p3.runoff ?? 5.5,
      t,
    ),
  };
}

function normalize3(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross3(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function buildDenseRawPath(controlPoints, subdivisionsPerSegment) {
  const raw = [];
  let totalLength = 0;
  let prev = null;

  for (let i = 0; i < controlPoints.length; i++) {
    for (let step = 0; step < subdivisionsPerSegment; step++) {
      const t = step / subdivisionsPerSegment;
      const pt = evaluateClosedSpline(controlPoints, i, t);
      if (prev) {
        totalLength += Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z);
      }
      raw.push({ ...pt, s: totalLength, controlIndex: i + t });
      prev = pt;
    }
  }

  const first = raw[0];
  totalLength += Math.hypot(first.x - prev.x, first.y - prev.y, first.z - prev.z);
  return { raw, totalLength };
}

function interpolateRawAtS(raw, totalLength, targetS) {
  let s = targetS % totalLength;
  if (s < 0) s += totalLength;

  let lo = 0;
  let hi = raw.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (raw[mid].s <= s) lo = mid;
    else hi = mid - 1;
  }

  const a = raw[lo];
  const b = raw[(lo + 1) % raw.length];
  const segLen = lo === raw.length - 1 ? totalLength - a.s : b.s - a.s;
  const alpha = segLen > 1e-6 ? clamp((s - a.s) / segLen, 0, 1) : 0;

  return {
    s,
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    banking: a.banking + (b.banking - a.banking) * alpha,
    width: a.width + (b.width - a.width) * alpha,
    runoff: a.runoff + (b.runoff - a.runoff) * alpha,
  };
}

function computeFramesAndCurvature(samples, totalLength, resolveMetadata) {
  const n = samples.length;
  const worldUp = { x: 0, y: 1, z: 0 };
  const rawCurvature = new Array(n);

  for (let i = 0; i < n; i++) {
    const prev = samples[(i - 1 + n) % n];
    const curr = samples[i];
    const next = samples[(i + 1) % n];

    const tangent = normalize3({
      x: next.x - prev.x,
      y: next.y - prev.y,
      z: next.z - prev.z,
    });
    const baseRight = normalize3(cross3(tangent, worldUp));
    const baseNormal = normalize3(cross3(baseRight, tangent));

    const bank = curr.banking || 0;
    const cosB = Math.cos(bank);
    const sinB = Math.sin(bank);
    const right = {
      x: baseRight.x * cosB - baseNormal.x * sinB,
      y: baseRight.y * cosB - baseNormal.y * sinB,
      z: baseRight.z * cosB - baseNormal.z * sinB,
    };
    const normal = normalize3(cross3(right, tangent));

    const yawCurr = Math.atan2(next.x - curr.x, -(next.z - curr.z));
    const yawPrev = Math.atan2(curr.x - prev.x, -(curr.z - prev.z));
    let dYaw = yawCurr - yawPrev;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const ds = totalLength / n;
    rawCurvature[i] = dYaw / ds;

    curr.position = { x: curr.x, y: curr.y, z: curr.z };
    curr.tangent = tangent;
    curr.right = right;
    curr.normal = normal;
  }

  // Smooth discrete Catmull-Rom junction spikes so AI, kerbs, and assists read true corner radius.
  for (let i = 0; i < n; i++) {
    const curr = samples[i];
    const curvature =
      (rawCurvature[(i - 2 + n) % n] +
        rawCurvature[(i - 1 + n) % n] * 2 +
        rawCurvature[i] * 3 +
        rawCurvature[(i + 1) % n] * 2 +
        rawCurvature[(i + 2) % n]) /
      9;

    const meta = resolveMetadata ? resolveMetadata(curr.s, totalLength, curvature) : {};
    const absCurv = Math.abs(curvature);
    const autoKerbLeft = curvature > 0.0045 || absCurv > 0.011 ? 1.4 : 0;
    const autoKerbRight = curvature < -0.0045 || absCurv > 0.011 ? 1.4 : 0;

    curr.curvature = curvature;
    curr.kerbLeft = meta.kerbLeft ?? autoKerbLeft;
    curr.kerbRight = meta.kerbRight ?? autoKerbRight;
    curr.runoffLeft = meta.runoffLeft ?? curr.runoff;
    curr.runoffRight = meta.runoffRight ?? curr.runoff;
    curr.surface = meta.surface ?? "asphalt";
    curr.sector = meta.sector ?? 1;
    curr.isBrakingMarkerZone = Boolean(meta.isBrakingMarkerZone);
  }

  // Taper kerb widths at entry/exit over 2 samples so kerb ribbons don't snap abruptly.
  const rawLeft = samples.map((s) => s.kerbLeft);
  const rawRight = samples.map((s) => s.kerbRight);
  for (let i = 0; i < n; i++) {
    const prevL = rawLeft[(i - 1 + n) % n];
    const nextL = rawLeft[(i + 1) % n];
    if (rawLeft[i] > 0 && (prevL === 0 || nextL === 0)) {
      samples[i].kerbLeft = rawLeft[i] * 0.45;
    }
    const prevR = rawRight[(i - 1 + n) % n];
    const nextR = rawRight[(i + 1) % n];
    if (rawRight[i] > 0 && (prevR === 0 || nextR === 0)) {
      samples[i].kerbRight = rawRight[i] * 0.45;
    }
  }
}

export function buildTrackGeometry({
  id,
  name,
  controlPoints,
  sampleSpacing = 2.0,
  subdivisionsPerSegment = 24,
  resolveMetadata = null,
}) {
  const { raw, totalLength } = buildDenseRawPath(controlPoints, subdivisionsPerSegment);
  const sampleCount = Math.max(32, Math.round(totalLength / sampleSpacing));
  const spacing = totalLength / sampleCount;
  const samples = [];

  for (let i = 0; i < sampleCount; i++) {
    samples.push(interpolateRawAtS(raw, totalLength, i * spacing));
  }

  computeFramesAndCurvature(samples, totalLength, resolveMetadata);

  return {
    id,
    name,
    length: totalLength,
    spacing,
    samples,
  };
}

function wrapDistance(distance, length) {
  const remainder = distance % length;
  return remainder < 0 ? remainder + length : remainder;
}

// The callback consumes two adjacent samples without allocating a lookup object.
function interpolateTrack(track, rawS, interpolate) {
  const s = wrapDistance(rawS, track.length);
  const exactIndex = s / track.spacing;
  const base = Math.floor(exactIndex);
  const n = track.samples.length;
  const idx0 = base % n;
  return interpolate(
    track.samples[idx0],
    track.samples[(idx0 + 1) % n],
    exactIndex - base,
    s,
    idx0,
  );
}

function interpolateCurvature(a, b, alpha) {
  return a.curvature + (b.curvature - a.curvature) * alpha;
}

export function sampleCurvatureAtS(track, rawS) {
  return interpolateTrack(track, rawS, interpolateCurvature);
}

export function sampleTrackAtS(track, rawS) {
  return interpolateTrack(track, rawS, interpolateFrame);
}

function interpolateFrame(a, b, alpha, s, idx0) {
  const tangent = normalize3({
    x: a.tangent.x + (b.tangent.x - a.tangent.x) * alpha,
    y: a.tangent.y + (b.tangent.y - a.tangent.y) * alpha,
    z: a.tangent.z + (b.tangent.z - a.tangent.z) * alpha,
  });
  const right = normalize3({
    x: a.right.x + (b.right.x - a.right.x) * alpha,
    y: a.right.y + (b.right.y - a.right.y) * alpha,
    z: a.right.z + (b.right.z - a.right.z) * alpha,
  });
  const normal = normalize3(cross3(right, tangent));

  return {
    s,
    index: idx0,
    position: {
      x: a.position.x + (b.position.x - a.position.x) * alpha,
      y: a.position.y + (b.position.y - a.position.y) * alpha,
      z: a.position.z + (b.position.z - a.position.z) * alpha,
    },
    tangent,
    right,
    normal,
    curvature: interpolateCurvature(a, b, alpha),
    width: a.width + (b.width - a.width) * alpha,
    kerbLeft: alpha < 0.5 ? a.kerbLeft : b.kerbLeft,
    kerbRight: alpha < 0.5 ? a.kerbRight : b.kerbRight,
    runoffLeft: a.runoffLeft + (b.runoffLeft - a.runoffLeft) * alpha,
    runoffRight: a.runoffRight + (b.runoffRight - a.runoffRight) * alpha,
    surface: alpha < 0.5 ? a.surface : b.surface,
    sector: alpha < 0.5 ? a.sector : b.sector,
  };
}

function findClosestSampleIndex(samples, x, z, hintIndex) {
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (Number.isInteger(hintIndex) && hintIndex >= 0 && hintIndex < n) {
    for (let offset = -14; offset <= 22; offset++) {
      const idx = (hintIndex + offset + n) % n;
      const p = samples[idx].position;
      const dx = x - p.x;
      const dz = z - p.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIdx = idx;
      }
    }
    if (bestDistSq < 1600) return bestIdx;
  }

  bestDistSq = Infinity;
  for (let i = 0; i < n; i++) {
    const p = samples[i].position;
    const dx = x - p.x;
    const dz = z - p.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

// Matches the inner face of the 3D tunnel walls in circuit-3d.js (center ±10.5, thickness 0.8 -> ±10.1).
const TUNNEL_INNER_HALF_WIDTH = 10.1;

export function classifyLateralSurface(sample, d) {
  const halfWidth = sample.width * 0.5;
  const maxKerbMargin = 1.4;
  let wallHalfLeft = halfWidth + maxKerbMargin + sample.runoffLeft;
  let wallHalfRight = halfWidth + maxKerbMargin + sample.runoffRight;

  if (sample.surface === "tunnel") {
    wallHalfLeft = Math.min(wallHalfLeft, TUNNEL_INNER_HALF_WIDTH);
    wallHalfRight = Math.min(wallHalfRight, TUNNEL_INNER_HALF_WIDTH);
  }

  if (Math.abs(d) <= halfWidth) {
    return { surfaceType: "asphalt", wallHalfLeft, wallHalfRight };
  }
  if (d < 0 && Math.abs(d) <= halfWidth + sample.kerbLeft) {
    return { surfaceType: "kerb", wallHalfLeft, wallHalfRight };
  }
  if (d > 0 && d <= halfWidth + sample.kerbRight) {
    return { surfaceType: "kerb", wallHalfLeft, wallHalfRight };
  }
  return { surfaceType: "runoff", wallHalfLeft, wallHalfRight };
}

export function projectOntoTrack(track, x, z, hintIndex = null) {
  const n = track.samples.length;
  const idx = findClosestSampleIndex(track.samples, x, z, hintIndex);
  const base = track.samples[idx];

  const dx = x - base.position.x;
  const dz = z - base.position.z;
  const forwardOffset = dx * base.tangent.x + dz * base.tangent.z;
  const refinedS = (((base.s + forwardOffset) % track.length) + track.length) % track.length;
  const sample = sampleTrackAtS(track, refinedS);

  const rx = x - sample.position.x;
  const rz = z - sample.position.z;
  const d = rx * sample.right.x + rz * sample.right.z;
  const { surfaceType, wallHalfLeft, wallHalfRight } = classifyLateralSurface(sample, d);

  return {
    track,
    index: Math.floor(refinedS / track.spacing) % n,
    s: refinedS,
    d,
    sample,
    surfaceType,
    wallHalfLeft,
    wallHalfRight,
  };
}

export function trackCoordsToWorld(track, s, d, heightOffset = 0) {
  const sample = sampleTrackAtS(track, s);
  return {
    x: sample.position.x + sample.right.x * d + sample.normal.x * heightOffset,
    y: sample.position.y + sample.right.y * d + sample.normal.y * heightOffset,
    z: sample.position.z + sample.right.z * d + sample.normal.z * heightOffset,
    yaw: Math.atan2(sample.tangent.x, -sample.tangent.z),
    sample,
  };
}
