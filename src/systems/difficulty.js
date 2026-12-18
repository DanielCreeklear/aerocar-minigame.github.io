import { setPhysicsValue } from "../constants/physics-overrides.js";

export function applyDifficulty(index) {
  const presets = [
    {
      RIVAL_SPEED_MIN: 11.0,
      RIVAL_SPEED_MAX: 15.0,
      COLLISION_RIVAL_SPEED_FACTOR: 0.96,
      COLLISION_OBSTACLE_SPEED_FACTOR: 0.86,
    },
    {
      RIVAL_SPEED_MIN: 15.5,
      RIVAL_SPEED_MAX: 20.0,
      COLLISION_RIVAL_SPEED_FACTOR: 0.92,
      COLLISION_OBSTACLE_SPEED_FACTOR: 0.78,
    },
    {
      RIVAL_SPEED_MIN: 17.0,
      RIVAL_SPEED_MAX: 21.6,
      COLLISION_RIVAL_SPEED_FACTOR: 0.86,
      COLLISION_OBSTACLE_SPEED_FACTOR: 0.68,
    },
  ];
  const p = presets[index] ?? presets[1];
  for (const [key, val] of Object.entries(p)) setPhysicsValue(key, val);
}
