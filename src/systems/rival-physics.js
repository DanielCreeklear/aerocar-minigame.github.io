import {
  COLLISION_OBSTACLE_LATERAL,
  COLLISION_OBSTACLE_SPEED_FACTOR,
  COLLISION_OBSTACLE_Z,
  COLLISION_COOLDOWN,
  COLLISION_RIVAL_LATERAL,
  COLLISION_RIVAL_SPEED_FACTOR,
  COLLISION_RIVAL_Z,
  OBSTACLE_RESET_TIME,
} from "../constants/index.js";
import { getPhysicsValue } from "../constants/physics-overrides.js";
import { clamp, wrapDelta } from "../utils/math.js";

const CONTACT_SPEED_LOSS = 0.12;
const CONTACT_PUSH = 18;
function advanceRivals(rivals, dt, track, player) {
  const { lapLength } = track;
  for (const rival of rivals) {
    const lookAhead = rival.currentZ + rival.speed * (12 + rival.id);
    const bend = Math.abs(track.getTrackPoint(lookAhead).rawCurve);
    const cornerSpeed = 20 - Math.max(0, bend - 4) * 0.86 + rival.id * 0.25;
    const targetSpeed = Math.min(rival.pace, cornerSpeed);
    const rate = rival.speed > targetSpeed ? 0.26 : 0.21;
    rival.speed += clamp(targetSpeed - rival.speed, -rate * dt, rate * dt);

    const line = track.getRacingLineTarget(lookAhead);
    let target = line * 0.65 + rival.laneOffset * 0.55;
    const gap = wrapDelta(rival.currentZ, player.currentZ % lapLength, lapLength);
    if (gap > 0 && gap < 320 && Math.abs(target - player.lateralOffset) < 32) {
      const side = player.lateralOffset > 55 ? -1 : player.lateralOffset < -55 ? 1
        : Math.sign(rival.lateralOffset - player.lateralOffset) || 1;
      target = player.lateralOffset + side * 38;
    }
    const step = Math.min(1.6, rival.speed * 0.095) * dt;
    rival.lateralOffset += clamp(target - rival.lateralOffset, -step, step);
    rival.raceDistance += rival.speed * dt;
    rival.currentZ = ((rival.raceDistance % lapLength) + lapLength) % lapLength;
  }
}

function resolvePlayerContacts(gameState, rivals, lapLength) {
  const factor = getPhysicsValue(
    "COLLISION_RIVAL_SPEED_FACTOR",
    COLLISION_RIVAL_SPEED_FACTOR,
  );
  for (const rival of rivals) {
    const dz = wrapDelta(gameState.currentZ % lapLength, rival.currentZ, lapLength);
    const dx = rival.lateralOffset - (gameState.lateralOffset || 0);
    if (Math.abs(dz) >= COLLISION_RIVAL_Z || Math.abs(dx) >= COLLISION_RIVAL_LATERAL) continue;

    const longitudinalOverlap = 1 - Math.abs(dz) / COLLISION_RIVAL_Z;
    const lateralOverlap = 1 - Math.abs(dx) / COLLISION_RIVAL_LATERAL;
    const overlap = Math.min(longitudinalOverlap, lateralOverlap);
    const side = dx === 0 ? (rival.id % 2 ? -1 : 1) : -Math.sign(dx);

    gameState.speed = (gameState.speed || 0) * (1 - CONTACT_SPEED_LOSS * overlap);
    gameState.collisionKick = (gameState.collisionKick || 0) + side * CONTACT_PUSH * overlap;
    rival.lateralOffset = clamp(rival.lateralOffset - side * 8 * overlap, -100, 100);
    rival.speed *= factor;
    gameState.collisionCooldown = COLLISION_COOLDOWN;
    gameState.collisionFlashTimer = 10;
    return true;
  }
  return false;
}

function separateRivals(rivals, lapLength) {
  for (let i = 0; i < rivals.length; i += 1) {
    for (let j = i + 1; j < rivals.length; j += 1) {
      const a = rivals[i];
      const b = rivals[j];
      const dz = wrapDelta(a.currentZ, b.currentZ, lapLength);
      const dx = b.lateralOffset - a.lateralOffset;
      if (Math.abs(dz) > 42 || Math.abs(dx) > COLLISION_RIVAL_LATERAL) continue;

      const side = dx === 0 ? (a.id % 2 ? -1 : 1) : Math.sign(dx);
      const push = Math.max(0, COLLISION_RIVAL_LATERAL - Math.abs(dx)) * 0.5;
      a.lateralOffset = clamp(a.lateralOffset - side * push, -100, 100);
      b.lateralOffset = clamp(b.lateralOffset + side * push, -100, 100);
    }
  }
}

function updateObstacles(obstacles, gameState, lapLength, dt) {
  for (const obstacle of obstacles) {
    obstacle.hitTimer = Math.max(0, (obstacle.hitTimer || 0) - dt);
    if (obstacle.hitTimer > 0) continue;

    const dz = wrapDelta(gameState.currentZ % lapLength, obstacle.lapZ, lapLength);
    const dx = obstacle.lateralOffset - (gameState.lateralOffset || 0);
    if (Math.abs(dz) >= COLLISION_OBSTACLE_Z || Math.abs(dx) >= COLLISION_OBSTACLE_LATERAL) continue;

    gameState.speed = (gameState.speed || 0) * getPhysicsValue(
      "COLLISION_OBSTACLE_SPEED_FACTOR",
      COLLISION_OBSTACLE_SPEED_FACTOR,
    );
    gameState.collisionKick = (gameState.collisionKick || 0) - Math.sign(dx || 1) * 8;
    gameState.collisionCooldown = COLLISION_COOLDOWN;
    gameState.collisionFlashTimer = 10;
    obstacle.hitTimer = OBSTACLE_RESET_TIME;
    return;
  }
}

function updateRaceOrder(gameState, rivals) {
  const playerDistance = gameState.currentZ;
  const ahead = rivals
    .filter((rival) => rival.raceDistance > playerDistance)
    .sort((a, b) => a.raceDistance - b.raceDistance)[0];

  gameState.racePosition = 1 + rivals.filter(
    (rival) => rival.raceDistance > playerDistance,
  ).length;
  gameState.gapToAheadSeconds = ahead
    ? (ahead.raceDistance - playerDistance) / Math.max(gameState.speed || 0, 1) / 60
    : null;
}

function updateRivals(gameState, track, dt) {
  const rivals = gameState.rivals || [];
  const obstacles = gameState.obstacles || [];
  if (!track.lapLength) return;

  gameState.collisionCooldown = Math.max(0, (gameState.collisionCooldown || 0) - dt);
  advanceRivals(rivals, dt, track, gameState);
  separateRivals(rivals, track.lapLength);
  updateRaceOrder(gameState, rivals);

  if (gameState.collisionCooldown === 0) {
    const hitRival = resolvePlayerContacts(gameState, rivals, track.lapLength);
    if (!hitRival) updateObstacles(obstacles, gameState, track.lapLength, dt);
  } else {
    for (const obstacle of obstacles) {
      obstacle.hitTimer = Math.max(0, (obstacle.hitTimer || 0) - dt);
    }
  }
}

export { updateRivals };
