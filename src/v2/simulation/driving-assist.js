import { clamp, wrapAngle } from "../../utils/math.js";
import { trackCoordsToWorld } from "../tracks/geometry.js";

const ASSIST_STRENGTH = {
  easy: 0.32,
  guided: 0.16,
  pro: 0,
};

export function applyDrivingAssist(controls, car, track, difficulty) {
  const strength = ASSIST_STRENGTH[difficulty] ?? 0;
  if (strength === 0) return controls;

  const assisted = { ...controls, collisionAssist: strength };
  if (car.surfaceType !== "runoff" || car.speed < 8 || Math.abs(car.d) <= 4.4) return assisted;

  const lookahead = clamp(car.speed * 0.25, 12, 28);
  const recoveryOffset = clamp(car.d * 0.35, -3.5, 3.5);
  const target = trackCoordsToWorld(track, car.s + lookahead, recoveryOffset, 0);
  const targetYaw = Math.atan2(target.x - car.x, -(target.z - car.z));
  const yawError = wrapAngle(targetYaw - car.yaw);
  const recoverySteering = clamp(yawError * 2.5, -1, 1);
  const blend = strength * clamp((Math.abs(car.d) - 4.4) / 2, 0, 1);

  assisted.steering = clamp(controls.steering * (1 - blend) + recoverySteering * blend, -1, 1);
  return assisted;
}
