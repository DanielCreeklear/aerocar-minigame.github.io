import {
  LATERAL_RENDER_SCALE,
  OFF_TRACK_RESCUE_FLASH_DURATION,
  OFF_TRACK_RESCUE_SPEED_FACTOR,
  STEER_RATE,
} from "../constants/index.js";
import { clamp } from "../utils/math.js";
import { updateCarPhysics } from "../systems/physics/index.js";
import { updateRivals } from "../systems/rival-physics.js";

const CURVE_LOOKAHEAD = 2200;
const MODE_LOOKAHEAD = 300;

class RaceController {
  constructor({ track, canvas, energyManager, telemetry }) {
    this.track = track;
    this.canvas = canvas;
    this.energyManager = energyManager;
    this.telemetry = telemetry;
  }

  update(gameState, dt) {
    this.updateTimers(gameState, dt);
    gameState.currentTime = Date.now() - gameState.startTime;
    this.energyManager.update(gameState, dt);
    gameState.battery = this.energyManager.getCurrentCharge();

    const trackPoint = this.track.getTrackPoint(gameState.currentZ);
    gameState.currentTrackPoint = trackPoint;
    gameState.currentCurvature = trackPoint.rawCurve ?? trackPoint.curve ?? 0;
    gameState.isInModeXZone = Boolean(trackPoint.isModeXZone);
    const upcomingCurve = this.getUpcomingCurve(gameState.currentZ);
    gameState.upcomingCurvature =
      upcomingCurve?.segment.curveStrength ?? gameState.currentCurvature;
    gameState.distanceToUpcomingCurve = upcomingCurve?.distanceAhead ?? Infinity;
    gameState.upcomingIsModeXZone = Boolean(
      this.track.getTrackPoint(gameState.currentZ + MODE_LOOKAHEAD).isModeXZone,
    );

    this.updateSteering(gameState, dt);
    const { lapCompleted, physicsTelemetry } = updateCarPhysics(
      gameState,
      this.track,
      dt,
      trackPoint,
    );

    gameState.currentTrackPoint = this.track.getTrackPoint(gameState.currentZ);
    gameState.currentCurvature =
      gameState.currentTrackPoint.rawCurve ?? gameState.currentTrackPoint.curve ?? 0;
    this.telemetry.log(gameState, physicsTelemetry);
    updateRivals(gameState, this.track, dt);
    this.startRescueIfNeeded(gameState);
    if (gameState.rescueInProgress) gameState.centrifugalDrift = 0;

    return lapCompleted;
  }

  updateTimers(gameState, dt) {
    gameState.lastLapFlashTimer = Math.max(0, (gameState.lastLapFlashTimer || 0) - dt);
    gameState.rescueFlashTimer = Math.max(0, (gameState.rescueFlashTimer || 0) - dt);
    gameState.collisionFlashTimer = Math.max(0, (gameState.collisionFlashTimer || 0) - dt);
  }

  updateSteering(gameState, dt) {
    const target = gameState.steerTarget || 0;
    const current = gameState.steerInput || 0;
    const next = current + Math.sign(target - current) * STEER_RATE * dt;
    gameState.steerInput = clamp(next, -1, 1);

    if (target === 0 && current !== 0 && gameState.steerInput * current < 0) {
      gameState.steerInput = 0;
    }
  }

  getUpcomingCurve(currentZ) {
    const features = this.track.getUpcomingFeatures(currentZ, CURVE_LOOKAHEAD);
    return features.find(
      (feature) =>
        feature.distanceAhead > 0 && feature.classification !== "straight",
    ) || null;
  }

  startRescueIfNeeded(gameState) {
    if (gameState.rescueInProgress || gameState.isTutorial) return;

    const limit = this.canvas.width / 2 / LATERAL_RENDER_SCALE;
    if (Math.abs(gameState.lateralOffset || 0) < limit) return;

    gameState.rescueInProgress = true;
    gameState.rescuePenaltySpeed =
      (gameState.speed || 0) * OFF_TRACK_RESCUE_SPEED_FACTOR;
    gameState.carHeading = 0;
    gameState.rescueFlashTimer = OFF_TRACK_RESCUE_FLASH_DURATION;
  }
}

export { RaceController };
