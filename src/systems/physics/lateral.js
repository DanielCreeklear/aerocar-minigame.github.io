import { clamp } from "../../utils/math.js";
import {
  MAX_STEER_HEADING,
  HEADING_ALIGNMENT_RATE,
  SLIP_PENALTY_THRESHOLD,
  MAX_LATERAL_VX,
  OFF_TRACK_VZ_DRAG,
  OFF_TRACK_MAX_SPEED,
  OFF_TRACK_MAX_OFFSET_MARGIN,
  OFF_TRACK_RESCUE_THRESHOLD,
  OFF_TRACK_RESCUE_SPEED_FACTOR,
  OFF_TRACK_RESCUE_FLASH_DURATION,
  OFF_TRACK_RESCUE_RETURN_SPEED,
  OFF_TRACK_DUST_FRAMES,
  CURB_VZ_DRAG,
  CURB_GRIP_FACTOR,
  CURB_HALF,
  SURFACE_TYPES,
  CENTRIFUGAL_FACTOR,
  CENTRIFUGAL_SLIDE_CURVE_THRESHOLD,
  CENTRIFUGAL_SLIDE_DURATION,
  OFF_TRACK_LATERAL_FRICTION,
  DRIFT_RECOVERY_RATE,
  CENTRIFUGAL_DRIFT_BUILD_RATE,
  UNDERSTEER_FACTOR,

  DRIFT_ERS_MIN_SLIP,
  DRIFT_REWARD_DELAY_S,
  MAX_OVERDRIVE_FACTOR,
} from "../../constants/index.js";
import { getPhysicsValue } from "../../constants/physics-overrides.js";
import { getCorneringLoad } from "../corner-load.js";
function updateHeadingAndLateral(
  gameState,
  curvature,
  vz,
  dt,
  lateralFriction,
  aeroGripFactor,
  understeerFactor,
) {
  const steerInput = gameState.steerInput || 0;
  let theta = gameState.carHeading || 0;
  const targetTheta = steerInput * MAX_STEER_HEADING;
  const centrifugalFactorRuntime = getPhysicsValue("CENTRIFUGAL_FACTOR", CENTRIFUGAL_FACTOR);
  const vxDemand = getCorneringLoad(curvature, vz, centrifugalFactorRuntime);

  const baseGrip = lateralFriction + (aeroGripFactor || 0) * vz;
  const safeBaseGrip = Math.max(0.001, Number.isFinite(baseGrip) ? baseGrip : 0.001);
  const gripRatio = Number.isFinite(vxDemand) ? Math.abs(vxDemand) / safeBaseGrip : 0;
  const overDriveFactor = Math.max(0, gripRatio - 1);

  gameState.overDriveFactor = overDriveFactor;

  const usedOverDrive = Math.min(overDriveFactor, MAX_OVERDRIVE_FACTOR);
  const usf = understeerFactor ?? getPhysicsValue("UNDERSTEER_FACTOR", UNDERSTEER_FACTOR);
  const steerEffectiveness = 1 / (1 + usedOverDrive * usf);
  theta += (targetTheta - theta) * (1 - Math.pow(1 - HEADING_ALIGNMENT_RATE, dt));
  gameState.carHeading = clamp(theta, -Math.PI / 2, Math.PI / 2);
  let drift = gameState.centrifugalDrift || 0;

  // Steering must follow the road even below the grip limit. Excess load
  // opens the line progressively, and braking restores lateral authority.
  const turn = Math.min(Math.abs(vxDemand), safeBaseGrip);
  const excess = Math.max(0, Math.abs(vxDemand) - safeBaseGrip);
  const demand = Math.sign(curvature) * (turn * 0.64 + excess * 0.93);
  const rate = Math.abs(demand) > Math.abs(drift)
    ? getPhysicsValue("CENTRIFUGAL_DRIFT_BUILD_RATE", CENTRIFUGAL_DRIFT_BUILD_RATE)
    : 1 - getPhysicsValue("DRIFT_RECOVERY_RATE", DRIFT_RECOVERY_RATE);
  drift += (demand - drift) * (1 - Math.pow(1 - clamp(rate, 0, 1), dt));
  gameState.centrifugalDrift = drift;
  const vx = vz * Math.sin(theta) * steerEffectiveness - drift;
  const x = (gameState.lateralOffset || 0) + vx * dt;

  return {
    x,
    vx,
    diag: {
      vxDemand,
      gripLimit: safeBaseGrip,
      gripRatio,
      overDriveFactor,
      steerEffectiveness,
      drift,

      runtime: { usedOverDrive },
    },
  };
}
function applyOffTrackPenalties(gameState, x, vz, surfaceType, dt, curvature) {
  const isOffTrack = surfaceType === SURFACE_TYPES.GRASS;
  const isOnCurb = surfaceType === SURFACE_TYPES.CURB;
  let nextVz = vz;
  if (isOffTrack) {
    gameState.wasOnCurb = false;
    const depth = clamp((Math.abs(x) - CURB_HALF) / 15, 0, 1);
    const cap = OFF_TRACK_MAX_SPEED - 3 * depth;
    nextVz = Math.min(vz, Math.max(cap, vz * Math.pow(OFF_TRACK_VZ_DRAG, dt)));
    gameState.offTrackDustTimer = OFF_TRACK_DUST_FRAMES;
    if (Math.abs(curvature) >= CENTRIFUGAL_SLIDE_CURVE_THRESHOLD) {
      gameState.centrifugalSlideTimer = CENTRIFUGAL_SLIDE_DURATION;
    }
  } else if (isOnCurb) {
    nextVz *= Math.pow(CURB_VZ_DRAG, dt);
    gameState.isSpinning = false;
    if (!gameState.wasOnCurb) gameState.curbHitTimer = 8;
    gameState.wasOnCurb = true;
    gameState.offTrackDustTimer = Math.max(
      0,
      (gameState.offTrackDustTimer || 0) - dt,
    );
  } else {
    gameState.isSpinning = false;
    gameState.wasOnCurb = false;
    gameState.offTrackDustTimer = Math.max(
      0,
      (gameState.offTrackDustTimer || 0) - dt,
    );
  }
  if (!isOffTrack) {
    gameState.centrifugalSlideTimer = Math.max(
      0,
      (gameState.centrifugalSlideTimer || 0) - dt,
    );
  }
  return { nextVz, isOffTrack };
}
function integrateLateralState(
  gameState,
  curvature,
  vz,
  dt,
  strategy,
  surfaceType,
) {
  const lateralFriction =
    surfaceType === SURFACE_TYPES.GRASS
      ? OFF_TRACK_LATERAL_FRICTION
      : strategy.lateralFriction *
        (surfaceType === SURFACE_TYPES.CURB ? CURB_GRIP_FACTOR : 1);
  const offTrack = surfaceType === SURFACE_TYPES.GRASS;
  const effectiveCurvatureForLateral = offTrack ? 0 : curvature;
  if (offTrack) {
    gameState.centrifugalDrift =
      (gameState.centrifugalDrift || 0) * Math.pow(0.12, dt);
  }
  let { x: rawX, vx: rawVx, diag } = updateHeadingAndLateral(
    gameState,
    effectiveCurvatureForLateral,
    vz,
    dt,
    lateralFriction,
    offTrack ? 0 : strategy.aeroGripFactor,
    offTrack ? 0 : strategy.understeerFactor,
  );
  // A brief excursion is recoverable by steering. Prolonged runoff costs speed.
  gameState.runoffFrames = offTrack ? (gameState.runoffFrames || 0) + dt : 0;
  if (gameState.runoffFrames > 48 && !gameState.steerInput) {
    rawX -= Math.sign(rawX) * 0.85 * dt;
  }
  const contactKick = gameState.collisionKick || 0;
  if (contactKick) {
    rawVx += contactKick;
    rawX += contactKick * dt;
    gameState.collisionKick = 0;
  }
  const { nextVz: vzAfterOffTrack, isOffTrack } = applyOffTrackPenalties(
    gameState,
    rawX,
    vz,
    surfaceType,
    dt,
    curvature,
  );

  // Sliding front tyres stay hot into the exit. Braking before turn-in
  // avoids that scrub and leaves full traction for acceleration.
  const entering = Math.abs(curvature) > Math.abs(gameState.previousCurvature || 0);
  const overload = Math.max(0, diag.gripRatio - 2.05);
  const heat = entering && !gameState.isBraking ? overload * 0.38 : 0;
  gameState.scrub = clamp((gameState.scrub || 0) + (heat - 0.009) * dt, 0, 1);
  const nextVz = vzAfterOffTrack * Math.pow(1 - gameState.scrub * 0.025, dt);
  const wall = CURB_HALF + OFF_TRACK_MAX_OFFSET_MARGIN;
  let x = rawX;
  if (x > wall) {
    x = wall;
  } else if (x < -wall) {
    x = -wall;
  }
  let rescuedVz = nextVz;
  if (gameState.rescueInProgress) {
    const step = OFF_TRACK_RESCUE_RETURN_SPEED * dt;
    if (Math.abs(x) <= step) {
      x = 0;
      gameState.rescueInProgress = false;
      gameState.lateralVelocity = 0;
      gameState.centrifugalDrift = 0;
    } else {
      x = x - Math.sign(x) * step;
    }
    rescuedVz = Math.min(nextVz, gameState.rescuePenaltySpeed || nextVz);
  } else if (Math.abs(x) > OFF_TRACK_RESCUE_THRESHOLD) {
    gameState.rescueInProgress = true;
    gameState.rescuePenaltySpeed = nextVz * OFF_TRACK_RESCUE_SPEED_FACTOR;
    gameState.carHeading = 0;
    gameState.centrifugalDrift = 0;
    rescuedVz = gameState.rescuePenaltySpeed;
    gameState.rescueFlashTimer = OFF_TRACK_RESCUE_FLASH_DURATION;
  }
  gameState.currentSlip = clamp(Math.abs(rawVx) / MAX_LATERAL_VX, 0, 1);
  gameState.isPenalized = gameState.currentSlip > SLIP_PENALTY_THRESHOLD;
  gameState.lateralOffset = x;
  gameState.lateralVelocity = rawVx;
  gameState.isOffTrack = isOffTrack;

  if (!gameState.isSpinning && gameState.currentSlip >= DRIFT_ERS_MIN_SLIP && (gameState.overDriveFactor || 0) > 0) {
    gameState.driftTimer = (gameState.driftTimer || 0) + dt;
  } else {
    gameState.driftTimer = 0;
  }
  gameState.isDrifting = !gameState.isSpinning && (gameState.driftTimer || 0) >= DRIFT_REWARD_DELAY_S && gameState.currentSlip >= DRIFT_ERS_MIN_SLIP;

  const effectiveGripReported = diag && Number.isFinite(diag.gripLimit)
    ? diag.gripLimit
    : strategy.lateralFriction + (strategy.aeroGripFactor || 0) * vz;

  const forces = {
    effectiveGrip: effectiveGripReported,

    centrifugalForce: diag && Number.isFinite(diag.vxDemand) ? Math.abs(diag.vxDemand) : 0,
  };

  return {
    nextVz: rescuedVz,
    forces,
    diag: diag || null,
  };
}
export {
  updateHeadingAndLateral,
  applyOffTrackPenalties,
  integrateLateralState,
};
