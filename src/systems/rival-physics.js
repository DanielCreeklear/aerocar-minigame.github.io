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
const RIVAL_SWAY = 5;

function advanceRivals(rivals, dt, lapLength) {
  for (const rival of rivals) {
    const targetSpeed = rival.pace;
    rival.speed += (targetSpeed - rival.speed) * Math.min(1, dt * 0.08);
    rival.raceDistance += rival.speed * dt;
    rival.currentZ = ((rival.raceDistance % lapLength) + lapLength) % lapLength;
    rival.lateralOffset =
      rival.laneOffset + Math.sin(rival.raceDistance * 0.0008 + rival.id) * RIVAL_SWAY;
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
    rival.laneOffset = clamp(rival.laneOffset - side * 8 * overlap, -100, 100);
    rival.lateralOffset = rival.laneOffset;
    rival.speed *= factor;
    gameState.collisionCooldown = COLLISION_COOLDOWN;
    gameState.collisionFlashTimer = 0.22;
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
      const push = Math.max(0, COLLISION_RIVAL_LATERAL - Math.abs(dx)) * 0.28;
      a.laneOffset = clamp(a.laneOffset - side * push, -100, 100);
      b.laneOffset = clamp(b.laneOffset + side * push, -100, 100);
      a.lateralOffset = a.laneOffset;
      b.lateralOffset = b.laneOffset;
      a.speed *= 0.995;
      b.speed *= 0.995;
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
    gameState.collisionFlashTimer = 0.22;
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
  advanceRivals(rivals, dt, track.lapLength);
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
