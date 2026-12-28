import { clamp, wrapDelta } from "../../utils/math.js";

const SIDE_CLEARANCE = 2.65;
const PASS_CLEARANCE = 7.5;
const BODY_GAP = 5.2;

function nearestAhead(neighbors, lane, clearance = SIDE_CLEARANCE) {
  return neighbors.find(({ gap, other }) => gap > 0 && Math.abs(other.d - lane) < clearance);
}

function laneIsClear(neighbors, lane, rivalSpeed, currentLane) {
  return neighbors.every(({ other, gap }) => {
    if (Math.abs(other.d - lane) >= SIDE_CLEARANCE) return true;
    const relativeSpeed = other.speed - rivalSpeed;
    const projectedGap = gap + relativeSpeed * 0.65;
    // Check the swept interval, including a car fast enough to close from behind.
    const staysAhead =
      Math.min(gap, projectedGap) > PASS_CLEARANCE + Math.max(0, -relativeSpeed) * 0.18;
    const staysBehind = Math.max(gap, projectedGap) < -PASS_CLEARANCE;
    // A car already following another in this lane may hold station, without crossing into it.
    return staysAhead || staysBehind || (gap > BODY_GAP && Math.abs(lane - currentLane) < 0.7);
  });
}

export function planRivalTraffic(car, cars, trackLength, halfLane, bend, racingLine) {
  const neighbors = [];
  for (const other of cars) {
    if (other.id === car.id) continue;
    const gap = wrapDelta(car.s, other.s, trackLength);
    if (gap > -44 && gap < 65) neighbors.push({ other, gap });
  }
  neighbors.sort((a, b) => a.gap - b.gap);
  const clampLane = (lane) => clamp(lane, -halfLane, halfLane);
  const clear = (lane) => laneIsClear(neighbors, lane, car.speed, car.d);
  const aggression = car.personality?.aggression ?? 0.7;
  const ahead = nearestAhead(neighbors, car.d);
  const sideThreat = neighbors.find(
    ({ other, gap }) =>
      Math.abs(gap) <= PASS_CLEARANCE && Math.abs(other.d - car.d) < SIDE_CLEARANCE,
  );
  const committed = car.aiPass && neighbors.find(({ other }) => other.id === car.aiPass.targetId);
  let lane = clampLane(racingLine);
  let mode = "cruise";

  if (
    committed &&
    committed.gap > -PASS_CLEARANCE &&
    committed.gap < 44 &&
    clear(clampLane(car.aiPass.lane))
  ) {
    lane = clampLane(car.aiPass.lane);
    mode = "attack";
  } else {
    car.aiPass = null;
    if (sideThreat) {
      const away = Math.sign(car.d - sideThreat.other.d) || (car.id < sideThreat.other.id ? -1 : 1);
      const yieldLane = clampLane(sideThreat.other.d + away * (SIDE_CLEARANCE + 0.3));
      lane = clear(yieldLane) ? yieldLane : clampLane(car.d);
      mode = "side_by_side";
    } else if (ahead && ahead.gap < 18 + aggression * 13 && car.speed > ahead.other.speed - 1.2) {
      const inside =
        Math.abs(bend) > 0.002 ? Math.sign(bend) : Math.sign(lane - ahead.other.d) || 1;
      for (const direction of [inside, -inside]) {
        const candidate = clampLane(ahead.other.d + direction * 3.15);
        if (Math.abs(candidate - ahead.other.d) < SIDE_CLEARANCE || !clear(candidate)) continue;
        lane = candidate;
        car.aiPass = { targetId: ahead.other.id, lane };
        mode = "attack";
        break;
      }
      if (mode !== "attack") {
        lane = clampLane(car.d);
        mode = "follow";
      }
    } else if (
      ahead &&
      ahead.gap < 42 &&
      ahead.gap > 18 &&
      car.speed >= ahead.other.speed - 1 &&
      Math.abs(bend) < 0.009 &&
      clear(clampLane(ahead.other.d))
    ) {
      lane = clampLane(ahead.other.d);
      mode = "draft";
    } else if (!clear(lane)) {
      lane = clampLane(car.d);
      mode = "side_by_side";
    }
  }

  // Until the car has actually cleared the blocker laterally, continue pacing it.
  const targetBlocker = nearestAhead(neighbors, lane);
  const blocker =
    ahead && (!targetBlocker || ahead.gap <= targetBlocker.gap) ? ahead : targetBlocker;
  const settledGap = BODY_GAP + car.speed * (0.16 - aggression * 0.055);
  const speedLimit = blocker
    ? Math.max(0, blocker.other.speed + (blocker.gap - settledGap) / 0.7)
    : Infinity;

  return { lane, mode, speedLimit };
}
