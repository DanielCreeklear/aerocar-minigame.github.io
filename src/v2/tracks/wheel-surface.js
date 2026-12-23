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

export function updateWheelSurface(car, track, projection) {
  const { sample } = projection;
  const heights = car.wheelRoadHeight;
  if (Math.abs(projection.d) < sample.width * 0.5 - 2.1) {
    heights.fill(0);
    return 0;
  }
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  const speedFactor = clamp(car.speed / 40, 0, 1);
  let kerbLoad = 0;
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
      kerbLoad += load;
    } else {
      const roughness = Math.sin(wheelS * (10 + i * 0.8) + i) * 0.024;
      heights[i] = edge > 0 ? roughness * speedFactor : 0;
    }
  }
  return kerbLoad / WHEEL_CONTACTS.length;
}
