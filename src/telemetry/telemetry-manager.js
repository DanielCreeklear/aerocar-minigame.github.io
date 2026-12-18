import { isDevMode } from "../utils/platform.js";
import { drawTelemetryHud } from "./telemetry-hud.js";

const SAMPLE_INTERVAL_MS = 50;
const MAX_SAMPLES = 600;

class TelemetryManager {
  constructor() {
    this._enabled = isDevMode();
    this._buf = this._enabled ? new Array(MAX_SAMPLES).fill(null) : null;
    this._head = 0;
    this._count = 0;
    this._lastSampleMs = -Infinity;
    this._hudVisible = false;
  }
  reset() {
    if (!this._enabled) return;
    this._head = 0;
    this._count = 0;
    this._lastSampleMs = -Infinity;
  }
  log(gameState, physicsTelemetry = null) {
    if (!this._enabled) return;
    const now = gameState.currentTime;
    if (now - this._lastSampleMs < SAMPLE_INTERVAL_MS) return;
    this._lastSampleMs = now;
    const prev = this._count > 0 ? this._buf[(this._head - 1 + MAX_SAMPLES) % MAX_SAMPLES] : null;
    const sampleDt = prev ? Math.max((now - prev.t) / 1000, 0.001) : SAMPLE_INTERVAL_MS / 1000;
    const accel = prev ? (gameState.speed - prev.vz) / sampleDt : 0;
    const jerk = prev ? (accel - (prev.accel || 0)) / sampleDt : 0;
    const headingRate = prev ? ((gameState.carHeading || 0) - (prev.heading || 0)) / sampleDt : 0;
    const trackX = gameState.currentTrackPoint ? gameState.currentTrackPoint.x : 0;
    const trackYaw = gameState.currentTrackPoint ? gameState.currentTrackPoint.yaw : 0;
    this._buf[this._head] = {
      t: now,
      z: gameState.currentZ,
      x: gameState.lateralOffset,
      trackX,
      trackYaw,
      vz: gameState.speed,
      vx: gameState.lateralVelocity,
      curvature: gameState.currentCurvature,
      slip: gameState.currentSlip,

      vxDemand:
        physicsTelemetry && physicsTelemetry.lateral ? physicsTelemetry.lateral.vxDemand : 0,
      gripLimit:
        physicsTelemetry && physicsTelemetry.lateral ? physicsTelemetry.lateral.gripLimit : 0,
      gripRatio:
        physicsTelemetry && physicsTelemetry.lateral ? physicsTelemetry.lateral.gripRatio : 0,
      overDrivePhysics:
        physicsTelemetry && physicsTelemetry.lateral ? physicsTelemetry.lateral.overDriveFactor : 0,
      overDriveGame: gameState.overDriveFactor || 0,
      steerEffectiveness:
        physicsTelemetry && physicsTelemetry.lateral
          ? physicsTelemetry.lateral.steerEffectiveness
          : 0,
      driftValue: physicsTelemetry && physicsTelemetry.lateral ? physicsTelemetry.lateral.drift : 0,
      centrifugalForce: physicsTelemetry ? physicsTelemetry.centrifugalForce : 0,
      effectiveGrip: physicsTelemetry ? physicsTelemetry.effectiveGrip : 0,

      lateral: physicsTelemetry && physicsTelemetry.lateral ? physicsTelemetry.lateral : null,

      lateralWarning:
        physicsTelemetry && physicsTelemetry.lateralWarning
          ? physicsTelemetry.lateralWarning
          : null,
      aeroMode: gameState.aeroMode,
      battery: gameState.battery,
      isOffTrack: gameState.isOffTrack ? 1 : 0,

      accel,
      jerk,
      headingRate,
      throttle: gameState.isBoosting ? 1 : 0,
      brake: gameState.isBraking ? 1 : 0,
      steer: gameState.steerInput ?? 0,
      steerTarget: gameState.steerTarget ?? 0,
      heading: gameState.carHeading ?? 0,
      carVisualHeading: gameState.carVisualHeading || 0,
      visualOverDrive: gameState.visualOverDrive || 0,
      centrifugalDrift: gameState.centrifugalDrift || 0,
      isSpinning: gameState.isSpinning ? 1 : 0,
      rescueInProgress: gameState.rescueInProgress ? 1 : 0,
      rescuePenaltySpeed: gameState.rescuePenaltySpeed || 0,
      isDrifting: gameState.isDrifting ? 1 : 0,
      segmentIndex:
        typeof gameState.currentSegmentIndex === "number" ? gameState.currentSegmentIndex : -1,
      segmentProgress:
        typeof gameState.segmentProgress === "number" ? gameState.segmentProgress : 0,
      trackPhase: gameState.trackPhase || null,
      surfaceType: gameState.currentTrackPoint ? gameState.currentTrackPoint.type : null,
    };
    this._head = (this._head + 1) % MAX_SAMPLES;
    if (this._count < MAX_SAMPLES) this._count++;
  }
  exportJSON() {
    if (!this._enabled) return;
    const samples = this._getSamples();
    if (samples.length === 0) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            sampleCount: samples.length,
            sampleIntervalMs: SAMPLE_INTERVAL_MS,
            fields: [
              "t",
              "z",
              "x",
              "trackX",
              "trackYaw",
              "vz",
              "vx",
              "curvature",
              "slip",
              "centrifugalForce",
              "effectiveGrip",
              "lateralWarning",
              "aeroMode",
              "battery",
              "isOffTrack",
              "accel",
              "jerk",
              "headingRate",
              "throttle",
              "brake",
              "steer",
              "steerTarget",
              "heading",
              "carVisualHeading",
              "visualOverDrive",
              "centrifugalDrift",
              "isSpinning",
              "rescueInProgress",
              "rescuePenaltySpeed",
              "isDrifting",
              "segmentIndex",
              "segmentProgress",
              "trackPhase",
              "surfaceType",
            ],
            samples,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `telemetry_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  exportCSV() {
    const samples = this._getSamples();
    if (samples.length === 0) return;
    const fields = [
      "t",
      "z",
      "x",
      "trackX",
      "trackYaw",
      "vz",
      "vx",
      "curvature",
      "slip",
      "centrifugalForce",
      "effectiveGrip",
      "lateralWarning",
      "aeroMode",
      "battery",
      "isOffTrack",
      "accel",
      "jerk",
      "headingRate",
      "throttle",
      "brake",
      "steer",
      "steerTarget",
      "heading",
      "carVisualHeading",
      "visualOverDrive",
      "centrifugalDrift",
      "isSpinning",
      "rescueInProgress",
      "rescuePenaltySpeed",
      "isDrifting",
      "segmentIndex",
      "segmentProgress",
      "trackPhase",
      "surfaceType",
    ];
    const esc = (v) => (v === null || v === undefined ? "" : String(v));
    const rows = [fields.join(",")];
    for (const s of samples) {
      const row = fields.map((f) => {
        const v = s[f];

        const str = esc(v).replace(/"/g, '""');
        return `"${str}"`;
      });
      rows.push(row.join(","));
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `telemetry_${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  toggleHUD() {
    if (!this._enabled) return;
    this._hudVisible = !this._hudVisible;
  }
  drawHUD(ctx, width, height, isMobile = false) {
    if (!this._enabled || !this._hudVisible || isMobile) return;
    drawTelemetryHud(ctx, width, height, this._getLatest(), this._getLastN(80));
  }
  _getLatest() {
    if (!this._enabled || this._count === 0) return null;
    return this._buf[(this._head - 1 + MAX_SAMPLES) % MAX_SAMPLES];
  }
  _getLastN(n) {
    if (!this._enabled || this._count === 0) return [];
    const count = Math.min(n, this._count);
    const oldest = (this._head - count + MAX_SAMPLES) % MAX_SAMPLES;
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = this._buf[(oldest + i) % MAX_SAMPLES];
    }
    return out;
  }
  _getSamples() {
    if (!this._enabled || this._count === 0) return [];
    const oldest = this._count < MAX_SAMPLES ? 0 : this._head;
    const out = new Array(this._count);
    for (let i = 0; i < this._count; i++) {
      out[i] = this._buf[(oldest + i) % MAX_SAMPLES];
    }
    return out;
  }
}
export { TelemetryManager };
