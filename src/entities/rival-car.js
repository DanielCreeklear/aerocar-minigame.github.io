import {
  RIVAL_COUNT,
  RIVAL_SPEED_MIN,
  RIVAL_SPEED_MAX,
} from "../constants/index.js";
import { getPhysicsValue } from "../constants/physics-overrides.js";
const RIVAL_LIVERIES = [
  { body: "#C0C0C0", accent: "#1A1A1A" },
  { body: "#1E3A8A", accent: "#CC0000" },
  { body: "#E8002D", accent: "#FFD700" },
  { body: "#FF8000", accent: "#1A1A1A" },
  { body: "#00665E", accent: "#E8E8E8" },
];
const GRID_GAP = 86;
const GRID_LANE = 68;

function createRivals(count = RIVAL_COUNT, track) {
  const rivals = [];
  const lapLength = track.lapLength;
  const speedMin = getPhysicsValue("RIVAL_SPEED_MIN", RIVAL_SPEED_MIN);
  const speedMax = getPhysicsValue("RIVAL_SPEED_MAX", RIVAL_SPEED_MAX);
  const speedRange = speedMax - speedMin;
  for (let i = 0; i < count; i++) {
    const startOffset = GRID_GAP - i * GRID_GAP;
    const startZ = (lapLength + startOffset) % lapLength;
    const paceFraction = 0.81 - i * 0.065;
    const pace = speedMin + speedRange * paceFraction;
    const laneOffset = i % 2 === 0 ? -GRID_LANE : GRID_LANE;
    rivals.push({
      id: i,
      number: i + 1,
      currentZ: startZ,
      raceDistance: startOffset,
      speed: 0,
      pace,
      laneOffset,
      lateralOffset: laneOffset,
      livery: RIVAL_LIVERIES[i % RIVAL_LIVERIES.length],
    });
  }
  return rivals;
}
export { createRivals };
