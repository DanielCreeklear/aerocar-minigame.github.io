import { clamp, wrapAngle } from "../../utils/math.js";
import { recordImpactBurst } from "./vehicle.js";

const CIRCLE_OFFSET = 1.15;
const CIRCLE_RADIUS = 1.08;
const MIN_SEPARATION = CIRCLE_RADIUS * 2;
const SOLVER_ITERATIONS = 2;

function getCarCircles(car) {
  const fx = Math.sin(car.yaw) * CIRCLE_OFFSET;
  const fz = -Math.cos(car.yaw) * CIRCLE_OFFSET;
  return [
    { x: car.x + fx, z: car.z + fz },
    { x: car.x - fx, z: car.z - fz },
  ];
}

function applyCarImpactFeedback(car, signLat, signLong, hitOffset, sev, nx, nz, cx, cy, cz) {
  car.carHitTimer = Math.max(car.carHitTimer || 0, 0.14 + sev * 0.24);
  car.hitRollImpulse = signLat * sev * 0.052;
  car.hitPitchImpulse = -signLong * sev * 0.036;
  car.hitSide = signLat;
  car.hitContactX = cx;
  car.hitContactY = cy;
  car.hitContactZ = cz;
  // Immediate subtle torque kick + smooth decaying angular velocity follow-through.
  car.yaw -= signLat * hitOffset * sev * 0.012;
  car.hitYawVel = clamp((car.hitYawVel || 0) - signLat * hitOffset * sev * 0.45, -1.8, 1.8);

  if ((car.hitCooldown || 0) <= 0) {
    recordImpactBurst(car, "car", sev, cx, cy, cz, nx, nz);
    car.hitCooldown = 0.09;
    return true;
  }
  return false;
}

function resolvePair(a, b, pass, outEvents, touchedCars, playerImpactAssist) {
  const dxCenter = b.x - a.x;
  const dzCenter = b.z - a.z;
  if (dxCenter * dxCenter + dzCenter * dzCenter > 25) return false;

  const circlesA = getCarCircles(a);
  const circlesB = getCarCircles(b);

  let deepest = 0;
  let bestNx = 0;
  let bestNz = 0;
  let hitOffsetA = 0;
  let hitOffsetB = 0;
  let contactX = (a.x + b.x) * 0.5;
  let contactZ = (a.z + b.z) * 0.5;

  for (let i = 0; i < circlesA.length; i++) {
    const ca = circlesA[i];
    for (let j = 0; j < circlesB.length; j++) {
      const cb = circlesB[j];
      const dx = cb.x - ca.x;
      const dz = cb.z - ca.z;
      const distSq = dx * dx + dz * dz;
      if (distSq >= MIN_SEPARATION * MIN_SEPARATION || distSq < 1e-8) continue;
      const dist = Math.sqrt(distSq);
      const overlap = MIN_SEPARATION - dist;
      if (overlap > deepest) {
        deepest = overlap;
        bestNx = dx / dist;
        bestNz = dz / dist;
        hitOffsetA = i === 0 ? 1 : -1;
        hitOffsetB = j === 0 ? 1 : -1;
        contactX = ca.x + bestNx * (CIRCLE_RADIUS - overlap * 0.5);
        contactZ = ca.z + bestNz * (CIRCLE_RADIUS - overlap * 0.5);
      }
    }
  }

  if (deepest <= 0) return false;

  const initialA =
    playerImpactAssist > 0 && a.isPlayer
      ? {
          vx: a.vx,
          vz: a.vz,
          yaw: a.yaw,
          hitYawVel: a.hitYawVel,
          hitRollImpulse: a.hitRollImpulse,
          hitPitchImpulse: a.hitPitchImpulse,
        }
      : null;
  const initialB =
    playerImpactAssist > 0 && b.isPlayer
      ? {
          vx: b.vx,
          vz: b.vz,
          yaw: b.yaw,
          hitYawVel: b.hitYawVel,
          hitRollImpulse: b.hitRollImpulse,
          hitPitchImpulse: b.hitPitchImpulse,
        }
      : null;
  const contactY = (a.y + b.y) * 0.5 + 0.44;
  touchedCars?.add(a);
  touchedCars?.add(b);

  const sepPush = deepest * (pass === 0 ? 0.56 : 0.52);
  a.x -= bestNx * sepPush;
  a.z -= bestNz * sepPush;
  b.x += bestNx * sepPush;
  b.z += bestNz * sepPush;

  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const relNormalSpeed = rvx * bestNx + rvz * bestNz;

  const aFwdX = Math.sin(a.yaw);
  const aFwdZ = -Math.cos(a.yaw);
  const aRightX = Math.cos(a.yaw);
  const aRightZ = Math.sin(a.yaw);
  const bFwdX = Math.sin(b.yaw);
  const bFwdZ = -Math.cos(b.yaw);
  const bRightX = Math.cos(b.yaw);
  const bRightZ = Math.sin(b.yaw);

  const fwdDot = bestNx * aFwdX + bestNz * aFwdZ;
  const fwdAlign = Math.abs(fwdDot);
  const isSideRub = fwdAlign < 0.42;
  const isRearEnd = fwdAlign > 0.68;

  // Tangential wheel-to-wheel rub friction (slightly stronger during side-by-side battles).
  const tx = -bestNz;
  const tz = bestNx;
  const relTangentSpeed = rvx * tx + rvz * tz;
  const rubFactor = isSideRub ? 0.065 : 0.04;
  const rubImpulse = relTangentSpeed * rubFactor;
  a.vx += tx * rubImpulse;
  a.vz += tz * rubImpulse;
  b.vx -= tx * rubImpulse;
  b.vz -= tz * rubImpulse;

  // Anti-stick lateral peel impulse when two cars hover side-by-side at matched speed.
  if (deepest > 0.015 && relNormalSpeed < 2.6) {
    const peel = Math.min(2.8, 0.55 + deepest * 4.0);
    const needed = (peel - Math.max(0, relNormalSpeed)) * 0.5;
    if (needed > 0) {
      a.vx -= bestNx * needed;
      a.vz -= bestNz * needed;
      b.vx += bestNx * needed;
      b.vz += bestNz * needed;
    }
  }

  if (relNormalSpeed < 0) {
    const absRel = Math.abs(relNormalSpeed);
    // Arcade restitution: softer on side rubs, punchy on slams, generous bump-draft on rear taps.
    const restitution = isSideRub ? 0.22 : isRearEnd ? 0.34 : 0.3;
    const impulse = -(1 + restitution) * relNormalSpeed * 0.5;

    // On gentle rear-end bump-drafts, transfer slightly more forward push to whichever car is ahead
    // regardless of array ordering so both cars feel alive instead of stalling awkwardly.
    const bIsAhead = fwdDot >= 0;
    const aScale = isRearEnd && absRel < 10 ? (bIsAhead ? 0.85 : 1.15) : 1.0;
    const bScale = isRearEnd && absRel < 10 ? (bIsAhead ? 1.15 : 0.85) : 1.0;
    a.vx -= bestNx * impulse * aScale;
    a.vz -= bestNz * impulse * aScale;
    b.vx += bestNx * impulse * bScale;
    b.vz += bestNz * impulse * bScale;

    if (absRel > 1.8) {
      const sev = clamp((absRel - 1.4) / 16, 0.16, 1.0);
      const latSignA = Math.sign(bestNx * aRightX + bestNz * aRightZ) || 1;
      const longSignA = Math.sign(fwdDot) || 0;
      const latSignB = -Math.sign(bestNx * bRightX + bestNz * bRightZ) || -1;
      const longSignB = -Math.sign(bestNx * bFwdX + bestNz * bFwdZ) || 0;
      const impactSeverityA = sev * (a.isPlayer ? 1 - playerImpactAssist : 1);
      const impactSeverityB = sev * (b.isPlayer ? 1 - playerImpactAssist : 1);

      const burstA = applyCarImpactFeedback(
        a,
        latSignA,
        longSignA,
        hitOffsetA,
        a.isPlayer ? sev : impactSeverityA,
        -bestNx,
        -bestNz,
        contactX,
        contactY,
        contactZ,
      );
      const burstB = applyCarImpactFeedback(
        b,
        latSignB,
        longSignB,
        hitOffsetB,
        b.isPlayer ? sev : impactSeverityB,
        bestNx,
        bestNz,
        contactX,
        contactY,
        contactZ,
      );

      if ((burstA || burstB) && outEvents) {
        outEvents.push({
          type: "car_hit",
          carAId: a.id,
          carBId: b.id,
          isPlayer: Boolean(a.isPlayer || b.isPlayer),
          kind: isRearEnd ? "rear_end" : isSideRub ? "side_rub" : "slam",
          severity: a.isPlayer
            ? impactSeverityA
            : b.isPlayer
              ? impactSeverityB
              : sev,
          relSpeed: absRel,
          x: contactX,
          y: contactY,
          z: contactZ,
        });
      }
    }
  }

  for (const [car, initial] of [
    [a, initialA],
    [b, initialB],
  ]) {
    if (!initial) continue;
    car.vx = initial.vx + (car.vx - initial.vx) * (1 - playerImpactAssist);
    car.vz = initial.vz + (car.vz - initial.vz) * (1 - playerImpactAssist);
    car.yaw = initial.yaw + wrapAngle(car.yaw - initial.yaw) * (1 - playerImpactAssist);
    car.hitYawVel =
      initial.hitYawVel + (car.hitYawVel - initial.hitYawVel) * (1 - playerImpactAssist);
    car.hitRollImpulse =
      initial.hitRollImpulse + (car.hitRollImpulse - initial.hitRollImpulse) * (1 - playerImpactAssist);
    car.hitPitchImpulse =
      initial.hitPitchImpulse +
      (car.hitPitchImpulse - initial.hitPitchImpulse) * (1 - playerImpactAssist);
  }

  return true;
}

export function resolveCarCollisions(
  cars,
  { outEvents = null, touchedCars = null, playerImpactAssist = 0 } = {},
) {
  const impactAssist = clamp(playerImpactAssist, 0, 0.5);
  let contacts = 0;
  for (let pass = 0; pass < SOLVER_ITERATIONS; pass++) {
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        if (
          resolvePair(cars[i], cars[j], pass, outEvents, touchedCars, impactAssist) &&
          pass === 0
        ) {
          contacts += 1;
        }
      }
    }
  }
  return contacts;
}
