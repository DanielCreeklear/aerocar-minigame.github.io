import { clamp } from "../../utils/math.js";
import { sampleTrackAtS } from "./geometry.js";

// Match the width and height of the mesh used for solid kerbs.
export const KERB_PROFILE = [
  [0, 0.015],
  [0.24, 0.092],
  [0.86, 0.084],
  [1.05, -0.008],
];

export const WHEEL_CONTACTS = [
  [-0.81, 1.48],
  [0.81, 1.48],
  [-0.82, -1.52],
  [0.82, -1.52],
];

function kerbHeight(fraction) {
  for (let i = 1; i < KERB_PROFILE.length; i++) {
    const [end, endHeight] = KERB_PROFILE[i];
    if (fraction <= end) {
      const [start, startHeight] = KERB_PROFILE[i - 1];
      return startHeight + ((endHeight - startHeight) * (fraction - start)) / (end - start);
    }
  }
  return 0;
}

const TRACK_ROUGHNESS = {
  "aurora-prototype": 1.0,
  "port-meridian": 1.35,
  "hyperion-flats": 0.72,
  "serra-apice": 1.45,
  "helios-arena": 0.65,
};

function sampleAsphaltHeight(trackId, wheelS, offset, halfWidth, speedFactor) {
  const rough = TRACK_ROUGHNESS[trackId] ?? 1.0;
  // Subtle drainage crown: center sits ~0.008m higher than edges
  const crownRatio = clamp(Math.abs(offset) / Math.max(1, halfWidth), 0, 1);
  const crown = (1 - crownRatio * crownRatio) * 0.008;
  // Deterministic low-amplitude tarmac undulations + periodic paving joints (~16m)
  const undulation =
    (Math.sin(wheelS * 0.42) * 0.55 + Math.sin(wheelS * 1.13 + offset * 0.35) * 0.45) * 0.007;
  const jointPhase = ((wheelS % 16) + 16) % 16;
  const joint = jointPhase < 0.45 ? -0.009 * Math.sin((jointPhase / 0.45) * Math.PI) : 0;
  return crown + (undulation + joint) * rough * speedFactor;
}

export function updateWheelSurface(car, track, projection) {
  const { sample } = projection;
  const heights = car.wheelRoadHeight;
  const visual = car.wheelVisualBump ?? (car.wheelVisualBump = [0, 0, 0, 0]);
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  const speedFactor = clamp(car.speed / 40, 0, 1);
  const nearEdge = Math.abs(projection.d) >= sample.width * 0.5 - 2.1;

  if (!nearEdge) {
    heights.fill(0);
    if (car.legacySurfacePhysics) {
      visual.fill(0);
      car.roadVibration = 0;
      return 0;
    }
    let sumAbs = 0;
    for (let i = 0; i < WHEEL_CONTACTS.length; i++) {
      const [lateral, longitudinal] = WHEEL_CONTACTS[i];
      const dx = longitudinal * sin + lateral * cos;
      const dz = -longitudinal * cos + lateral * sin;
      const wheelS = projection.s + sample.tangent.x * dx + sample.tangent.z * dz;
      const h = sampleAsphaltHeight(track.id, wheelS, projection.d + lateral, sample.width * 0.5, speedFactor);
      visual[i] = h;
      sumAbs += Math.abs(h);
    }
    car.roadVibration = clamp((sumAbs / WHEEL_CONTACTS.length) * 32 * speedFactor, 0, 1);
    return 0;
  }

  let kerbLoad = 0;
  let sumAbs = 0;
  for (let i = 0; i < WHEEL_CONTACTS.length; i++) {
    const [lateral, longitudinal] = WHEEL_CONTACTS[i];
    const dx = longitudinal * sin + lateral * cos;
    const dz = -longitudinal * cos + lateral * sin;
    const wheelS = projection.s + sample.tangent.x * dx + sample.tangent.z * dz;
    const road = sampleTrackAtS(track, wheelS);
    const offset =
      (car.x + dx - road.position.x) * road.right.x + (car.z + dz - road.position.z) * road.right.z;
    const edge = Math.abs(offset) - road.width * 0.5;
    const width = offset < 0 ? road.kerbLeft : road.kerbRight;
    const fraction = width > 0.08 ? (edge + 0.05) / width : Infinity;
    if (fraction >= 0 && fraction <= 1.05) {
      const load = clamp(kerbHeight(fraction) / 0.092, 0, 1);
      const blocks = (Math.sin(wheelS * 9.5) + 1) * 0.5;
      heights[i] = Math.max(0, kerbHeight(fraction)) + blocks * load * speedFactor * 0.033;
      visual[i] = heights[i];
      kerbLoad += load;
    } else if (edge > 0) {
      const roughness = Math.sin(wheelS * (10 + i * 0.8) + i) * 0.024;
      heights[i] = roughness * speedFactor;
      visual[i] = heights[i];
    } else {
      heights[i] = 0;
      visual[i] = car.legacySurfacePhysics
        ? 0
        : sampleAsphaltHeight(track.id, wheelS, offset, road.width * 0.5, speedFactor);
    }
    sumAbs += Math.abs(visual[i]);
  }
  car.roadVibration = clamp((sumAbs / WHEEL_CONTACTS.length) * 32 * speedFactor, 0, 1);
  return kerbLoad / WHEEL_CONTACTS.length;
}
