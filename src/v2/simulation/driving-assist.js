import { clamp, wrapAngle } from "../../utils/math.js";
import { sampleTrackAtS, trackCoordsToWorld } from "../tracks/geometry.js";

const profiles = {
  easy: { collision: 0.32, margin: 1.3, lookTime: 0.48, steering: 0.66 },
  guided: { collision: 0.16, margin: 0.45, lookTime: 0.23, steering: 0.27 },
};

// Runs on the fixed simulation step for touch, tilt, gamepad and keyboard alike.
export function applyDrivingAssist(controls, car, track, difficulty) {
  const profile = profiles[difficulty];
  if (!profile) return controls;

  const assisted = { ...controls, collisionAssist: profile.collision };
  if (car.speed < 8 || !Number.isFinite(car.d)) return assisted;

  const frame = sampleTrackAtS(track, car.s);
  const edge = frame.width * 0.5 - profile.margin;
  const lateralSpeed = (car.vx ?? 0) * frame.right.x + (car.vz ?? 0) * frame.right.z;
  const trackYaw = Math.atan2(frame.tangent.x, -frame.tangent.z);
  const headingError = wrapAngle(car.yaw - trackYaw);
  const signedSteering = controls.steering || 0;
  const lookahead = clamp(car.speed * 0.34, 10, 26);
  const upcoming = sampleTrackAtS(track, car.s + lookahead);
  const upcomingYaw = Math.atan2(upcoming.tangent.x, -upcoming.tangent.z);
  const turn = wrapAngle(upcomingYaw - trackYaw);
  const predictedTurnDrift = 0.5 * turn * lookahead;
  const projected =
    car.d + lateralSpeed * profile.lookTime + signedSteering * 1.6 - predictedTurnDrift;
  const runoff = car.surfaceType === "runoff";
  const outward = runoff ? Math.sign(car.d) : Math.sign(projected);
  const risk = runoff
    ? clamp(0.48 + (Math.abs(car.d) - edge) / 4, 0.48, 1)
    : clamp((Math.abs(projected) - edge) / 2.4, 0, 1);

  if (risk === 0 || Math.abs(headingError) > 1.15 || signedSteering * outward < -0.52) {
    return assisted;
  }

  // Aim safely inside the edge, keeping the current lane and respecting a manual correction.
  const safeOffset = clamp(car.d, -edge + 1, edge - 1);
  const target = trackCoordsToWorld(track, car.s + lookahead, safeOffset, 0);
  const targetYaw = Math.atan2(target.x - car.x, -(target.z - car.z));
  const correction = clamp(wrapAngle(targetYaw - car.yaw) * 2.6, -1, 1);
  const blend = profile.steering * risk;
  assisted.steering = clamp(signedSteering + (correction - signedSteering) * blend, -1, 1);
  return assisted;
}
