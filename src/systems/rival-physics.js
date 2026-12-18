import {
  COLLISION_COOLDOWN,
  COLLISION_RIVAL_LATERAL,
  COLLISION_RIVAL_SPEED_FACTOR,
  COLLISION_RIVAL_Z,
} from "../constants/index.js";
import { getPhysicsValue } from "../constants/physics-overrides.js";
import { clamp, wrapDelta } from "../utils/math.js";

const CONTACT_SPEED_LOSS = 0.12;
const CONTACT_PUSH = 5;
function advanceRivals(rivals, dt, track, player) {
  const { lapLength } = track;
  for (const rival of rivals) {
    const lookAhead = rival.currentZ + rival.speed * (10 + rival.id * 2);
    const bend = Math.abs(track.getTrackPoint(lookAhead).rawCurve);
    const lap = Math.floor(rival.raceDistance / lapLength);
    const mistake = lap === rival.id % 3 && bend > 9 && rival.currentZ < lapLength * 0.56;
    const cornerSpeed = 20.6 - Math.max(0, bend - 4) * 0.79 + rival.id * 0.12;
    const targetSpeed =
      Math.min(rival.pace, bend > 0 ? cornerSpeed : rival.pace) - (mistake ? 1.25 : 0);
    const rate = rival.speed > targetSpeed ? 0.27 : 0.215;
    rival.speed += clamp(targetSpeed - rival.speed, -rate * dt, rate * dt);

    const line = track.getRacingLineTarget(lookAhead);
    let target = line * 0.66 + rival.laneOffset * 0.48;
    const gap = wrapDelta(rival.currentZ, player.currentZ % lapLength, lapLength);
    if (gap < -90 && gap > -430 && bend < 4) {
      target += clamp(player.lateralOffset - target, -20, 20);
    }
    if (gap > 0 && gap < 320 && Math.abs(target - player.lateralOffset) < 32) {
      const side =
        player.lateralOffset > 55
          ? -1
          : player.lateralOffset < -55
            ? 1
            : Math.sign(rival.lateralOffset - player.lateralOffset) || 1;
      target = player.lateralOffset + side * 38;
    }
    const step = Math.min(1.6, rival.speed * 0.095) * dt;
    rival.lateralOffset += clamp(target - rival.lateralOffset, -step, step);
    rival.raceDistance += rival.speed * dt;
    if (rival.finishTime == null && rival.raceDistance >= player.targetLaps * lapLength) {
      rival.finishTime = player.currentTime;
    }
    rival.currentZ = ((rival.raceDistance % lapLength) + lapLength) % lapLength;
  }
}

function resolvePlayerContacts(gameState, rivals, lapLength) {
  const factor = getPhysicsValue("COLLISION_RIVAL_SPEED_FACTOR", COLLISION_RIVAL_SPEED_FACTOR);
  for (const rival of rivals) {
    const dz = wrapDelta(gameState.currentZ % lapLength, rival.currentZ, lapLength);
    const dx = rival.lateralOffset - (gameState.lateralOffset || 0);
    if (Math.abs(dz) >= COLLISION_RIVAL_Z || Math.abs(dx) >= COLLISION_RIVAL_LATERAL) continue;

    const longitudinalOverlap = 1 - Math.abs(dz) / COLLISION_RIVAL_Z;
    const lateralOverlap = 1 - Math.abs(dx) / COLLISION_RIVAL_LATERAL;
    const overlap = Math.max(0.25, Math.min(longitudinalOverlap, lateralOverlap));
    const side = dx === 0 ? (rival.id % 2 ? -1 : 1) : -Math.sign(dx);

    gameState.speed = (gameState.speed || 0) * (1 - CONTACT_SPEED_LOSS * overlap);
    gameState.collisionKick = (gameState.collisionKick || 0) + side * CONTACT_PUSH * overlap;
    rival.lateralOffset = clamp(
      rival.lateralOffset - side * (COLLISION_RIVAL_LATERAL - Math.abs(dx)),
      -100,
      100,
    );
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

function updateRaceOrder(gameState, rivals) {
  const playerDistance = gameState.currentZ;
  const order = [...rivals].sort((a, b) => b.raceDistance - a.raceDistance);
  const ahead = order.filter((r) => r.raceDistance > playerDistance);
  const front = ahead.at(-1);
  const behind = order[ahead.length];
  gameState.racePosition = 1 + ahead.length;
  gameState.gapToAheadSeconds = front
    ? (front.raceDistance - playerDistance) / Math.max(8, front.speed) / 60
    : null;
  gameState.gapBehind = behind
    ? (playerDistance - behind.raceDistance) / Math.max(8, behind.speed) / 60
    : null;
  gameState.rivalNumber = front?.number ?? behind?.number;
  gameState.inSlipstream = ahead.some(
    (r) =>
      r.raceDistance - playerDistance < 460 &&
      r.raceDistance - playerDistance > 75 &&
      Math.abs(r.lateralOffset - gameState.lateralOffset) < 24,
  );
}

function updateRivals(gameState, track, dt) {
  const rivals = gameState.rivals || [];
  if (!track.lapLength) return;

  gameState.collisionCooldown = Math.max(0, (gameState.collisionCooldown || 0) - dt);
  advanceRivals(rivals, dt, track, gameState);
  separateRivals(rivals, track.lapLength);
  updateRaceOrder(gameState, rivals);

  if (gameState.collisionCooldown === 0) {
    resolvePlayerContacts(gameState, rivals, track.lapLength);
  }
}

export { updateRivals };
