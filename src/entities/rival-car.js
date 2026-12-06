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
const GRID_GAP = 80;
const GRID_LANES = [-58, 58, 0, -58, 58];

function createRivals(count = RIVAL_COUNT, track) {
  const rivals = [];
  const lapLength = track.lapLength;
  const speedMin = getPhysicsValue("RIVAL_SPEED_MIN", RIVAL_SPEED_MIN);
  const speedMax = getPhysicsValue("RIVAL_SPEED_MAX", RIVAL_SPEED_MAX);
  const speedRange = speedMax - speedMin;
  for (let i = 0; i < count; i++) {
    const startOffset = i === 0 ? GRID_GAP : -i * GRID_GAP;
    const startZ = (lapLength + startOffset) % lapLength;
    const paceOffset = (2 - i) * 0.04 * (speedRange / 4.5);
    const laneOffset = GRID_LANES[i % GRID_LANES.length];
    rivals.push({
      id: i,
      number: i + 1,
      currentZ: startZ,
      raceDistance: startOffset,
      speed: 0,
      paceOffset,
      laneOffset,
      lateralOffset: laneOffset,
      livery: RIVAL_LIVERIES[i % RIVAL_LIVERIES.length],
    });
  }
  return rivals;
}
export { createRivals };
