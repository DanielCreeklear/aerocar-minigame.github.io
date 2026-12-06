import {
  RIVAL_LATERAL_SWAY,
  COLLISION_RIVAL_Z,
  COLLISION_RIVAL_LATERAL,
  COLLISION_OBSTACLE_Z,
  COLLISION_OBSTACLE_LATERAL,
  COLLISION_RIVAL_SPEED_FACTOR,
  COLLISION_OBSTACLE_SPEED_FACTOR,
  COLLISION_COOLDOWN,
  OBSTACLE_RESET_TIME,
} from "../constants/index.js";
import { getPhysicsValue } from "../constants/physics-overrides.js";
import { wrapDelta } from "../utils/math.js";
const RIVAL_GAP_TARGET = 80;
const RIVAL_GAP_RANGE = 200;
const RIVAL_CATCH_UP_SPEED = 3;
const RIVAL_SPEED_ADVANTAGE = 3.5;
function updateRivals(gameState, track, dt) {
  const { rivals, obstacles } = gameState;
  if (!rivals || !obstacles) return;
  const lapLength = track.lapLength;
  const rivalMax = getPhysicsValue("RIVAL_SPEED_MAX", 18.0);
  if (gameState.collisionCooldown > 0) {
    gameState.collisionCooldown -= dt;
  }
  for (const rival of rivals) {
    const playerSpeed = gameState.speed || 0;
    const gap = rival.raceDistance - gameState.currentZ;
    const gapCorrection = Math.max(
      -1,
      Math.min(1, (gap - RIVAL_GAP_TARGET) / RIVAL_GAP_RANGE),
    ) * RIVAL_CATCH_UP_SPEED;
    // Rivals can match a boosting player, then ease off when they pull ahead.
    const speedLimit = Math.max(rivalMax, playerSpeed + RIVAL_SPEED_ADVANTAGE);
    const targetSpeed = Math.max(
      0,
      Math.min(speedLimit, playerSpeed + rival.paceOffset - gapCorrection),
    );
    rival.speed += (targetSpeed - rival.speed) * Math.min(1, dt * 0.3);
    rival.raceDistance += rival.speed * dt;
    rival.currentZ = rival.raceDistance % lapLength;
    if (rival.currentZ < 0) rival.currentZ += lapLength;
    rival.lateralOffset =
      rival.laneOffset +
      Math.sin(rival.currentZ * 0.0015 + rival.id * 1.3) * RIVAL_LATERAL_SWAY * 0.25;
  }
  gameState.racePosition =
    1 + rivals.filter((rival) => rival.raceDistance > gameState.currentZ).length;
  for (const obs of obstacles) {
    if (obs.hitTimer > 0) {
      obs.hitTimer -= dt;
      if (obs.hitTimer < 0) obs.hitTimer = 0;
    }
  }
  if (gameState.collisionCooldown > 0) return;
  const playerLapZ = gameState.currentZ % lapLength;
  const playerLateral = gameState.lateralOffset || 0;
  for (const rival of rivals) {
    const dZ = wrapDelta(playerLapZ, rival.currentZ, lapLength);
    const absZ = Math.abs(dZ);
    const dLat = Math.abs(playerLateral - rival.lateralOffset);
    if (absZ >= COLLISION_RIVAL_Z) continue;
    const lateralOverlap = Math.max(0, 1 - dLat / COLLISION_RIVAL_LATERAL);
    if (lateralOverlap <= 0) continue;
    const zOverlap = 1 - absZ / COLLISION_RIVAL_Z;
    const combinedOverlap = lateralOverlap * zOverlap;
    if (combinedOverlap > 0.05) {
      const rivalFactor = getPhysicsValue("COLLISION_RIVAL_SPEED_FACTOR", COLLISION_RIVAL_SPEED_FACTOR);
      const penaltyStrength =
        combinedOverlap * (1 - rivalFactor);
      gameState.speed = (gameState.speed || 0) * (1 - penaltyStrength);
    }
    const pushDir = playerLateral >= rival.lateralOffset ? 1 : -1;
    const pushForce = lateralOverlap * 12;
    gameState.lateralVelocity =
      (gameState.lateralVelocity || 0) + pushDir * pushForce;
    gameState.collisionCooldown =
      COLLISION_COOLDOWN * (0.2 + combinedOverlap * 0.8);
    break;
  }
  if (gameState.collisionCooldown > 0) return;
  for (const obs of obstacles) {
    if (obs.hitTimer > 0) continue;
    const dZ = wrapDelta(playerLapZ, obs.lapZ, lapLength);
    const dLat = Math.abs(playerLateral - obs.lateralOffset);
    if (
      Math.abs(dZ) < COLLISION_OBSTACLE_Z &&
      dLat < COLLISION_OBSTACLE_LATERAL
    ) {
      gameState.speed =
        (gameState.speed || 0) * getPhysicsValue("COLLISION_OBSTACLE_SPEED_FACTOR", COLLISION_OBSTACLE_SPEED_FACTOR);
      obs.hitTimer = OBSTACLE_RESET_TIME;
      gameState.collisionCooldown = COLLISION_COOLDOWN * 0.4;
      break;
    }
  }
}
export { updateRivals };
