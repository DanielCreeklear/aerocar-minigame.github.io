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

  for (const ca of circlesA) {
    for (const cb of circlesB) {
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
      }
    }
  }

  if (deepest <= 0) return false;

  const halfPush = deepest * 0.5;
  a.x -= bestNx * halfPush;
  a.z -= bestNz * halfPush;
  b.x += bestNx * halfPush;
  b.z += bestNz * halfPush;

  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const relNormalSpeed = rvx * bestNx + rvz * bestNz;

  if (relNormalSpeed < 0) {
    const restitution = 0.25;
    const impulse = -(1 + restitution) * relNormalSpeed * 0.5;
    a.vx -= bestNx * impulse;
    a.vz -= bestNz * impulse;
    b.vx += bestNx * impulse;
    b.vz += bestNz * impulse;

    if (Math.abs(relNormalSpeed) > 3.5) {
      a.carHitTimer = 0.25;
      b.carHitTimer = 0.25;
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
