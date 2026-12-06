import { resizeCanvas } from "../utils/canvas.js";
import { Track } from "../entities/track.js";
import { InputController } from "../systems/input.js";
import { Renderer } from "../rendering/renderer.js";
import {
  createCarStateFields,
  toggleCarMode,
  setCarBoost,
  setCarBrake,
} from "../entities/car.js";
import { EnergyManager } from "../systems/energy.js";
import { GameLoop } from "./game-loop.js";
import { RaceController } from "./race-controller.js";
import { TelemetryManager } from "../telemetry/telemetry-manager.js";
import {
  SCREENS,
  TARGET_LAPS,
  RIVAL_COUNT,
  TOTAL_SEGMENTS,
  TRACK_SEED,
} from "../constants/index.js";
import { isMobile, requiresOrientationPermission } from "../utils/platform.js";
import { createRankingService } from "../ranking/index.js";
import { createRivals } from "../entities/rival-car.js";
import { createObstacles } from "../entities/obstacle.js";
import { StateManager } from "../menu/StateManager.js";
import { TrackPreviewState } from "../menu/states/TrackPreviewState.js";
import { StartMenuState } from "../menu/states/StartMenuState.js";
import { TutorialState } from "../menu/states/TutorialState.js";
import { LeaderboardState } from "../menu/states/LeaderboardState.js";
import { RaceState } from "../menu/states/RaceState.js";
import { GameOverState } from "../menu/states/GameOverState.js";
import { SettingsState } from "../menu/states/SettingsState.js";
import PhysicsSandboxState from "../menu/states/PhysicsSandboxState.js";
import { setPhysicsValue } from "../constants/physics-overrides.js";
import { createStateDependencies } from "./state-dependencies.js";
import { RankingNameInput } from "../ui/ranking-name-input.js";
const ORIENTATION_POLL_INTERVAL = 50;
const ORIENTATION_POLL_MAX_MS = 500;
const STATE_CLASSES = {
  [SCREENS.PREVIEW]: TrackPreviewState,
  [SCREENS.START]: StartMenuState,
  [SCREENS.TUTORIAL]: TutorialState,
  [SCREENS.RACE]: RaceState,
  [SCREENS.GAME_OVER]: GameOverState,
  [SCREENS.LEADERBOARD]: LeaderboardState,
  [SCREENS.SETTINGS]: SettingsState,
  [SCREENS.PHYSICS_SANDBOX]: PhysicsSandboxState,
};

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.track = new Track();
    this.renderer = new Renderer(this.canvas, this.ctx);
    this.energyManager = new EnergyManager();
    this.gameLoop = new GameLoop();
    this.telemetry = new TelemetryManager();
    this.raceController = new RaceController({
      track: this.track,
      canvas: this.canvas,
      energyManager: this.energyManager,
      telemetry: this.telemetry,
    });

    window.__AEROCAR_GAME__ = this;

    this._prevScreenBeforeSandbox = null;
    this.trackSeed = TRACK_SEED;
    this.totalSegments = TOTAL_SEGMENTS;
    this.track.init(this.totalSegments, this.trackSeed);
    this._screenChangeTime = Date.now();
    this._gyroscopeWarning = false;
    this._iosPermissionStatus = isMobile && requiresOrientationPermission ? "prompt" : null;

    this._justGrantedGyroPermission = false;

    try {
      this._settingsDifficulty = parseInt(localStorage.getItem("cfg_difficulty") ?? "1", 10);
      this._settingsGyroSensitivity = parseFloat(localStorage.getItem("cfg_gyro_sens") ?? "17");
      this._settingsGyroActive = localStorage.getItem("cfg_gyro_active") === "1";
    } catch (_) {
      this._settingsDifficulty = 1;
      this._settingsGyroSensitivity = 17;
      this._settingsGyroActive = false;
    }
    this._applyDifficultyPreset(this._settingsDifficulty);
    this.rankingService = createRankingService();
    this.rankings = [];
    this.rankingService
      .load()
      .then((entries) => {
        this.rankings = entries;
        if (this.gameState) this.gameState.rankings = entries;
      })
      .catch(() => {});
    this.nameInput = new RankingNameInput(this.canvas, (name) => this._saveRankingEntry(name));
    this.input = new InputController(canvas, {
      onBrakeChange: (active) => {
        if (this.gameState.currentScreen === SCREENS.RACE) {
          setCarBrake(this.gameState, active);
        } else if (!active) {
          setCarBrake(this.gameState, false);
        }
      },
      onBoostChange: (active) => {
        if (this.gameState.currentScreen === SCREENS.RACE) {
          setCarBoost(this.gameState, active);
        } else if (!active) {
          setCarBoost(this.gameState, false);
        }
      },
      onModeToggle: () => {
        if (this.gameState.currentScreen === SCREENS.RACE) {
          toggleCarMode(this.gameState);
        }
      },
      onScreenTap: (x, y) => {
        this.handleScreenTap(x, y);
      },
      onPointerDown: (x, y) => {
        this.stateManager?.onPointerDown(x, y);
      },
      onPointerUp: (x, y) => {
        this.stateManager?.onPointerUp(x, y);
      },
      onPointerMove: (x, y) => {
        this.stateManager?.onPointerMove(x, y);
      },
      onSteerChange: (v) => {
        this.gameState.steerTarget = v;
      },
      onTelemetryExport: () => this.telemetry.exportJSON(),
      onTelemetryExportCSV: () => this.telemetry.exportCSV(),
      onTelemetryHudToggle: () => this.telemetry.toggleHUD(),
      isRaceActive: () => this.gameState.currentScreen === SCREENS.RACE,
      onBackToMenu: () => {
        if (this.gameState.currentScreen === SCREENS.RACE) {
          this._setScreen(SCREENS.START);
        }
      },
      onGyroscopeUnavailable: () => {
        this._gyroscopeWarning = true;
      },
      onGyroPermissionChange: (status) => {
        this._iosPermissionStatus = status;
        if (this.gameState) this.gameState.iosPermissionStatus = status;
        if (status === "granted") {
          this._settingsGyroActive = true;
          if (this.gameState) this.gameState.settingsGyroActive = true;
          this._saveSettings();
        }
        this._updateIosTapOverlay();
      },
    });
    this._iosTapOverlay = document.createElement("button");
    this._iosTapOverlay.type = "button";
    this._iosTapOverlay.setAttribute("aria-hidden", "true");
    Object.assign(this._iosTapOverlay.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "100%",
      height: "100%",
      background: "transparent",
      border: "none",
      outline: "none",
      padding: "0",
      margin: "0",
      cursor: "pointer",
      display: "none",
      zIndex: "5",
      WebkitTapHighlightColor: "transparent",
    });
    document.body.appendChild(this._iosTapOverlay);
    this._iosTapOverlay.addEventListener("click", (e) =>
      this._handleIosTapOverlayClick(e),
    );
    this._handleViewportResize = this._handleViewportResize.bind(this);
    window.addEventListener("resize", this._handleViewportResize);
    window.addEventListener("orientationchange", () => {
      const deadline = Date.now() + ORIENTATION_POLL_MAX_MS;
      const poll = () => {
        this._handleViewportResize();
        if (Date.now() < deadline) {
          setTimeout(poll, ORIENTATION_POLL_INTERVAL);
        }
      };
      setTimeout(poll, ORIENTATION_POLL_INTERVAL);
    });
    if (typeof window !== "undefined" && window.visualViewport) {
      window.visualViewport.addEventListener(
        "resize",
        this._handleViewportResize,
      );
    }
    this._handleViewportResize();
    this.reset(SCREENS.START);
    this._initStateManager();

    try {
      const seen = localStorage.getItem('aerocar_tutorial_done');
      if (!seen) {
        this._setScreen(SCREENS.TUTORIAL);
      }
    } catch (e) {}
  }
  _makeStateDeps() {
    return createStateDependencies(this);
  }
  _createState(screen) {
    const deps = this._makeStateDeps();
    const StateClass = STATE_CLASSES[screen];
    return StateClass ? new StateClass(deps) : null;
  }
  _initStateManager() {
    this.stateManager = new StateManager();
    this.stateManager.transition(
      this._createState(this.gameState.currentScreen),
    );
  }
  _handleViewportResize() {
    const vv = typeof window !== "undefined" && window.visualViewport;
    if (vv && this.nameInput.isVisible) {
      const keyboardVisible = window.innerHeight - vv.height > 100;
      if (keyboardVisible) {
        this.canvas.style.width = `${this.canvas.width}px`;
        this.canvas.style.height = `${this.canvas.height}px`;
        return;
      }
    }
    this.canvas.style.width = "";
    this.canvas.style.height = "";
    resizeCanvas(this.canvas);
    if (this.nameInput.isVisible) {
      this._showNameInput();
    }
  }
  _setScreen(screen) {
    this.gameState.currentScreen = screen;
    this.gameState.isWaitingToStart = screen === SCREENS.START;
    this.gameState.isRunning = screen === SCREENS.RACE;
    this.gameState.isGameOver = screen === SCREENS.GAME_OVER;
    this._screenChangeTime = Date.now();
    if (screen !== SCREENS.GAME_OVER) {
      this._hideNameInput();
    }
    this.input?.resetInputState();
    this.stateManager?.transition(this._createState(screen));
    this._updateIosTapOverlay();
  }
  _updateIosTapOverlay() {
    if (!this._iosTapOverlay) return;
    const show =
      this._iosPermissionStatus === "prompt" &&
      this.gameState?.currentScreen === SCREENS.START;
    this._iosTapOverlay.style.display = show ? "block" : "none";
  }
  _handleIosTapOverlayClick(e) {
    this._iosTapOverlay.style.display = "none";
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = rect.width ? this.canvas.width / rect.width : 1;
    const scaleY = rect.height ? this.canvas.height / rect.height : 1;
    const cx = Math.max(
      0,
      Math.min(this.canvas.width, (e.clientX - rect.left) * scaleX),
    );
    const cy = Math.max(
      0,
      Math.min(this.canvas.height, (e.clientY - rect.top) * scaleY),
    );
    const forwardClick = () => {
      this.stateManager?.onPointerDown(cx, cy);
      requestAnimationFrame(() => this.stateManager?.onPointerUp(cx, cy));
    };
    if (requiresMotionPermission) {
      DeviceMotionEvent.requestPermission()
        .then((state) => {
          if (state === "granted") this._justGrantedGyroPermission = true;
          const status = state === "granted" ? "granted" : "denied";
          this._iosPermissionStatus = status;
          if (this.gameState) this.gameState.iosPermissionStatus = status;
          if (state === "granted") this.input._bindDeviceMotionEvent();
          forwardClick();
        })
        .catch(() => {
          this._iosPermissionStatus = "denied";
          if (this.gameState) this.gameState.iosPermissionStatus = "denied";
          forwardClick();
        });
    } else if (requiresOrientationPermission) {
      DeviceOrientationEvent.requestPermission()
        .then((state) => {
          if (state === "granted") this._justGrantedGyroPermission = true;
          const status = state === "granted" ? "granted" : "denied";
          this._iosPermissionStatus = status;
          if (this.gameState) this.gameState.iosPermissionStatus = status;
          if (state === "granted") this.input._bindDeviceOrientationEvent();
          forwardClick();
        })
        .catch(() => {
          this._iosPermissionStatus = "denied";
          if (this.gameState) this.gameState.iosPermissionStatus = "denied";
          forwardClick();
        });
    } else {
      forwardClick();
    }
  }
  reset(initialScreen = SCREENS.START) {
    this._screenChangeTime = Date.now();
    this._hideNameInput();
    const carState = createCarStateFields();
    this.gameState = {
      currentScreen: initialScreen,
      isWaitingToStart: initialScreen === SCREENS.START,
      isRunning: initialScreen === SCREENS.RACE,
      isGameOver: false,
      ...carState,
      segments: [],
      trackData: [],
      totalDistance: 0,
      lapCount: 0,
      targetLaps: TARGET_LAPS,
      totalSegments: this.track.segments.length || this.totalSegments,
      startTime: Date.now(),
      currentTime: 0,
      finalTime: 0,
      bestLapTime: Infinity,
      lastLapTime: null,
      lastLapFlashTimer: 0,
      lapStartTime: Date.now(),
      rankingPhase: null,
      rankings: this.rankings,
      leaderboardPage: 0,
      newEntryIndex: -1,
      racePosition: 1,
      finalPosition: null,
      screenAge: 0,
      pendingName: "",
      gyroscopeWarning: this._gyroscopeWarning,
      iosPermissionStatus: this._iosPermissionStatus,
      settingsDifficulty: this._settingsDifficulty ?? 1,
      settingsGyroSensitivity: this._settingsGyroSensitivity ?? 17,
      settingsGyroActive: this._settingsGyroActive ?? false,
      rivals: createRivals(RIVAL_COUNT, this.track),
      obstacles: createObstacles(this.track),
      collisionCooldown: 0,
    };
    this.energyManager.reset();
    this.telemetry.reset();
    this.gameState.battery = this.energyManager.getCurrentCharge();
    this._setScreen(initialScreen);
    this.renderer.resetHud();
  }
  _advanceIntroScreen() {
    if (this.gameState.currentScreen === SCREENS.PREVIEW) {
      this._setScreen(SCREENS.START);
    }
  }
  _applyDifficultyPreset(index) {

    const presets = [
      { RIVAL_SPEED_MIN: 11.0, RIVAL_SPEED_MAX: 15.0, COLLISION_RIVAL_SPEED_FACTOR: 0.96, COLLISION_OBSTACLE_SPEED_FACTOR: 0.86 },
      { RIVAL_SPEED_MIN: 13.5, RIVAL_SPEED_MAX: 18.0, COLLISION_RIVAL_SPEED_FACTOR: 0.92, COLLISION_OBSTACLE_SPEED_FACTOR: 0.78 },
      { RIVAL_SPEED_MIN: 16.0, RIVAL_SPEED_MAX: 21.5, COLLISION_RIVAL_SPEED_FACTOR: 0.86, COLLISION_OBSTACLE_SPEED_FACTOR: 0.68 },
    ];
    const p = presets[index] ?? presets[1];
    for (const [key, val] of Object.entries(p)) setPhysicsValue(key, val);
  }
  _saveSettings() {
    try {
      localStorage.setItem("cfg_difficulty", String(this._settingsDifficulty));
      localStorage.setItem("cfg_gyro_sens", String(this._settingsGyroSensitivity));
      localStorage.setItem("cfg_gyro_active", this._settingsGyroActive ? "1" : "0");
    } catch (_) {}
  }
  _startRace() {
    if (this.gameState.currentScreen === SCREENS.START) {

      this.gameState.rivals = createRivals(RIVAL_COUNT, this.track);
      this._setScreen(SCREENS.RACE);
      this.gameState.startTime = Date.now();
      this.gameState.lapStartTime = Date.now();
    }
  }
  handleScreenTap(x, y) {
    this.stateManager?.onPointerDown(x, y);
  }
  update(dt) {
    this.gameState.screenAge = (Date.now() - this._screenChangeTime) / 1000;
    this.gameState.pendingName = this.nameInput.value.toUpperCase();

    this.stateManager?.update(dt);
    if (this.gameState.currentScreen !== SCREENS.RACE) return;
    const lapCompleted = this.raceController.update(this.gameState, dt);
    if (lapCompleted && !this.gameState.isTutorial) {
      const now = Date.now();
      const lapTime = now - this.gameState.lapStartTime;
      this.gameState.lapStartTime = now;
      if (lapTime < this.gameState.bestLapTime) {
        this.gameState.bestLapTime = lapTime;
      }
      this.gameState.lastLapTime = lapTime;
      this.gameState.lastLapFlashTimer = 3.0;
      this.gameState.lapCount += 1;
      if (this.gameState.lapCount >= this.gameState.targetLaps) {
        this.gameState.finalPosition = this.gameState.racePosition;
        this._setScreen(SCREENS.GAME_OVER);
        this.gameState.finalTime = this.gameState.currentTime;
        this.gameState.speed = 0;
        this.gameState.rankingPhase = "entering";
        this._showNameInput();
      }
    }
  }
  _showNameInput() {
    this.nameInput.show();
  }
  _hideNameInput() {
    this.nameInput.hide();
    this.canvas.style.width = "";
    this.canvas.style.height = "";
  }
  _saveRankingEntry(name) {
    this.gameState.rankingPhase = "results";
    this.rankingService
      .save(name, this.gameState.finalTime)
      .then(({ rankings, newEntryIndex }) => {
        this.rankings = rankings;
        this.gameState.rankings = rankings;
        this.gameState.newEntryIndex = newEntryIndex;
      })
      .catch((error) => {
        console.error("[Ranking] Failed to save entry:", error);
      });
  }
  start() {
    this.gameLoop.start((dt) => {
      this.update(dt);
      this.renderer.draw(
        this.gameState,
        this.track,
        this.telemetry,
        dt,
        this.stateManager,
      );
    });
  }
}
export { Game };
