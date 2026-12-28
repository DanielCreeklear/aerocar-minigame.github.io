import { clamp, wrapAngle } from "../../utils/math.js";
import { VEHICLE_SPEC } from "../config/rules.js";
import { classifyLateralSurface, sampleTrackAtS } from "../tracks/geometry.js";

// In metres, relative to the chassis centre. Front wing, tyres and rear wing
// occupy different widths, so contact changes with the angle of the car.
const HULL = [
  [-0.68, 2.58],
  [0.68, 2.58],
  [-0.98, 1.5],
  [0.98, 1.5],
  [-0.98, -1.52],
  [0.98, -1.52],
  [-0.62, -2.26],
  [0.62, -2.26],
];

function findContact(car, projection) {
  const minClear = Math.min(
    projection.wallHalfRight - projection.d,
    projection.wallHalfLeft + projection.d,
  );
  // Do not early-out when approaching a narrower tunnel portal from a wide runoff zone.
  if (minClear > 6.8 && Math.abs(projection.d) < 7.2) {
    return null;
  }

  const forwardX = Math.sin(car.yaw);
  const forwardZ = -Math.cos(car.yaw);
  const rightX = -forwardZ;
  const rightZ = forwardX;
  const { sample: centre, track } = projection;
  let contact = null;
  for (const [lateral, longitudinal] of HULL) {
    const dx = forwardX * longitudinal + rightX * lateral;
    const dz = forwardZ * longitudinal + rightZ * lateral;
    const sample = track
      ? sampleTrackAtS(track, projection.s + dx * centre.tangent.x + dz * centre.tangent.z)
      : centre;
    const sampleShiftX = sample.position.x - centre.position.x;
    const sampleShiftZ = sample.position.z - centre.position.z;
    const x = centre.right.x * projection.d + dx - sampleShiftX;
    const z = centre.right.z * projection.d + dz - sampleShiftZ;
    const d = x * sample.right.x + z * sample.right.z;
    const bounds = track ? classifyLateralSurface(sample, d) : projection;
    const side = Math.sign(d);
    const depth = Math.abs(d) - (side < 0 ? bounds.wallHalfLeft : bounds.wallHalfRight);
    if (depth <= 0 || depth <= (contact?.depth ?? 0)) continue;
    contact = { depth, side, sample, dx, dz, longitudinal };
  }
  return contact;
}

export function resolveChassisBarrier(car, projection, emitImpact, recordImpact) {
  const contact = findContact(car, projection);
  if (!contact) return false;
  const { side, sample, depth, dx, dz, longitudinal } = contact;
  const normalLength = Math.hypot(sample.right.x, sample.right.z);
  const nx = (-side * sample.right.x) / normalLength;
  const nz = (-side * sample.right.z) / normalLength;
  const push = (depth + 0.012) / normalLength;
  car.x += nx * push;
  car.z += nz * push;

  const x = car.x + dx;
  const z = car.z + dz;
  const y = car.y + 0.38;
  car.hitSide = side;
  car.hitContactX = x;
  car.hitContactY = y;
  car.hitContactZ = z;

  const inwardSpeed = car.vx * nx + car.vz * nz;
  const impactSpeed = Math.max(0, -inwardSpeed);
  const slideX = car.vx - nx * inwardSpeed;
  const slideZ = car.vz - nz * inwardSpeed;
  const slideSpeed = Math.hypot(slideX, slideZ);
  const directness = impactSpeed / Math.max(1, Math.hypot(impactSpeed, slideSpeed));
  const retain = impactSpeed > 0 ? 0.984 - 0.42 * directness : 1;
  const rebound =
    impactSpeed > 0 ? Math.min(5.8, impactSpeed * (0.035 + directness * 0.13)) : inwardSpeed;
  car.vx = slideX * retain + nx * rebound;
  car.vz = slideZ * retain + nz * rebound;

  const trackYaw = Math.atan2(sample.tangent.x, -sample.tangent.z);
  const headingError = wrapAngle(car.yaw - trackYaw);
  const reverse = Math.abs(headingError) > Math.PI / 2;
  const exitYaw = trackYaw + (reverse ? Math.PI : 0) - side * (reverse ? -0.1 : 0.1);
  if (impactSpeed > 0) {
    const turnLimit = 0.045 + directness * 0.32;
    car.yaw = wrapAngle(car.yaw + clamp(wrapAngle(exitYaw - car.yaw), -turnLimit, turnLimit));
  }

  // Re-verify all hull corners against the real post-push/post-rotation coordinates (up to 2 passes)
  // so no corner or rival shove can ever leave the car clipping into a tunnel wall.
  for (let pass = 0; pass < 2; pass++) {
    const cx = car.x - projection.sample.position.x;
    const cz = car.z - projection.sample.position.z;
    const updatedD = cx * projection.sample.right.x + cz * projection.sample.right.z;
    const updated = { ...projection, d: updatedD };
    const remainder = findContact(car, updated);
    if (!remainder) break;
    const remNormLen = Math.hypot(remainder.sample.right.x, remainder.sample.right.z) || 1;
    const remPush = (remainder.depth + 0.014) / remNormLen;
    car.x -= remainder.side * remainder.sample.right.x * remPush;
    car.z -= remainder.side * remainder.sample.right.z * remPush;
  }

  if (!emitImpact) return true;
  if (slideSpeed > 5 && directness < 0.48) {
    car.isWallScraping = true;
    car.wallScrapeTimer = 0.12;
    car.wallScrapeIntensity = clamp(slideSpeed / 45, 0.18, 1);
  }
  if (impactSpeed <= 2.6 || car.hitCooldown > 0) return true;

  const severity = clamp((impactSpeed - 1.1) / 32, 0.12, 1);
  car.wallHitTimer = 0.15 + severity * 0.31;
  car.hitRollImpulse = side * severity * 0.075;
  car.hitPitchImpulse = -severity * directness * 0.065;
  car.hitYawVel = clamp(
    car.hitYawVel - ((side * longitudinal) / VEHICLE_SPEC.wheelbase) * severity * 0.85,
    -1.6,
    1.6,
  );
  recordImpact(car, "wall", severity, x, y, z, nx, nz);
  car.hitCooldown = 0.22;
  return "impact";
}
