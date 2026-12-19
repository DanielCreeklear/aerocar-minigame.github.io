const CIRCLE_OFFSET = 1.15;
const CIRCLE_RADIUS = 1.08;
const MIN_SEPARATION = CIRCLE_RADIUS * 2;

function getCarCircles(car) {
  const fx = Math.sin(car.yaw) * CIRCLE_OFFSET;
  const fz = -Math.cos(car.yaw) * CIRCLE_OFFSET;
  return [
    { x: car.x + fx, z: car.z + fz },
    { x: car.x - fx, z: car.z - fz },
  ];
}

function resolvePair(a, b) {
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
      }
    }
  }

  if (deepest <= 0) return false;

  const sepPush = deepest * 0.58;
  a.x -= bestNx * sepPush;
  a.z -= bestNz * sepPush;
  b.x += bestNx * sepPush;
  b.z += bestNz * sepPush;

  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const relNormalSpeed = rvx * bestNx + rvz * bestNz;

  // Light tangential wheel-to-wheel rub friction (kept low so cars don't weld velocities together)
  const tx = -bestNz;
  const tz = bestNx;
  const relTangentSpeed = rvx * tx + rvz * tz;
  const rubImpulse = relTangentSpeed * 0.045;
  a.vx += tx * rubImpulse;
  a.vz += tz * rubImpulse;
  b.vx -= tx * rubImpulse;
  b.vz -= tz * rubImpulse;

  // Anti-stick lateral peel impulse when two cars hover side-by-side at matched speed
  if (deepest > 0.015 && relNormalSpeed < 2.6) {
    const peel = Math.min(2.6, 0.55 + deepest * 3.8);
    const needed = (peel - Math.max(0, relNormalSpeed)) * 0.5;
    if (needed > 0) {
      a.vx -= bestNx * needed;
      a.vz -= bestNz * needed;
      b.vx += bestNx * needed;
      b.vz += bestNz * needed;
    }
  }

  if (relNormalSpeed < 0) {
    const restitution = 0.28;
    const impulse = -(1 + restitution) * relNormalSpeed * 0.5;
    a.vx -= bestNx * impulse;
    a.vz -= bestNz * impulse;
    b.vx += bestNx * impulse;
    b.vz += bestNz * impulse;

    const absRel = Math.abs(relNormalSpeed);
    if (absRel > 2.2) {
      const sev = Math.min(1, absRel / 18);
      a.carHitTimer = Math.max(a.carHitTimer || 0, 0.22 + sev * 0.14);
      b.carHitTimer = Math.max(b.carHitTimer || 0, 0.22 + sev * 0.14);

      const aRightX = Math.cos(a.yaw);
      const aRightZ = Math.sin(a.yaw);
      const aFwdX = Math.sin(a.yaw);
      const aFwdZ = -Math.cos(a.yaw);
      const latSignA = Math.sign(bestNx * aRightX + bestNz * aRightZ) || 1;
      const longSignA = Math.sign(bestNx * aFwdX + bestNz * aFwdZ) || 0;
      a.hitRollImpulse = latSignA * sev * 0.048;
      a.hitPitchImpulse = -longSignA * sev * 0.032;
      a.hitSide = latSignA;
      // Subtle physical yaw kick based on which axle took the hit
      a.yaw -= latSignA * hitOffsetA * sev * 0.028;

      const bRightX = Math.cos(b.yaw);
      const bRightZ = Math.sin(b.yaw);
      const bFwdX = Math.sin(b.yaw);
      const bFwdZ = -Math.cos(b.yaw);
      const latSignB = -Math.sign(bestNx * bRightX + bestNz * bRightZ) || -1;
      const longSignB = -Math.sign(bestNx * bFwdX + bestNz * bFwdZ) || 0;
      b.hitRollImpulse = latSignB * sev * 0.048;
      b.hitPitchImpulse = -longSignB * sev * 0.032;
      b.hitSide = latSignB;
      b.yaw -= latSignB * hitOffsetB * sev * 0.028;
    }
  }

  return true;
}

export function resolveCarCollisions(cars) {
  let contacts = 0;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      if (resolvePair(cars[i], cars[j])) {
        contacts += 1;
      }
    }
  }
  return contacts;
}
