import { SCREENS } from "../constants/index.js";
import {
  isMobile,
  requiresMotionPermission,
  requiresOrientationPermission,
} from "../utils/platform.js";
import { setPhysicsValue } from "../constants/physics-overrides.js";

function changeLeaderboardPage(game, delta) {
  if (!game.gameState) return;

  const width = window.innerWidth;
  const height = window.innerHeight;
  const isPortrait = height > width;
  const pad = Math.max(20, width * 0.05);
  const titleSize = Math.max(18, Math.min(36, width * 0.06));
  const buttonHeight = isPortrait ? 24 : 18;
  const listTop = pad + titleSize + buttonHeight + 18;
  const availableHeight = height - listTop - 40 - pad;
  const minRowHeight = isPortrait ? 22 : 20;
  const maxRowHeight = isPortrait ? 44 : 40;
  const rowHeight = Math.max(
    minRowHeight,
    Math.min(maxRowHeight, Math.round(availableHeight / 8)),
  );
  const pageSize = Math.max(1, Math.floor(availableHeight / (rowHeight + 4)));
  const pageCount = Math.max(1, Math.ceil((game.gameState.rankings || []).length / pageSize));
  const currentPage = game.gameState.leaderboardPage || 0;

  game.gameState.leaderboardPage = Math.max(
    0,
    Math.min(pageCount - 1, currentPage + delta),
  );
}

function showGyroscopeWarning(game) {
  game._gyroscopeWarning = true;
  if (game.gameState) game.gameState.gyroscopeWarning = true;
}

function startRaceFromMenu(game) {
  if (!isMobile) return game._startRace();

  if (requiresMotionPermission || requiresOrientationPermission) {
    if (game._iosPermissionStatus === "granted") {
      if (game._justGrantedGyroPermission) {
        game._justGrantedGyroPermission = false;
        game._gyroscopeWarning = false;
        if (game.gameState) game.gameState.gyroscopeWarning = false;
        return;
      }
      return game._startRace();
    }

    try {
      game.input.requestOrientationPermission();
    } catch {
      showGyroscopeWarning(game);
    }
    return;
  }

  if (game.input?._gyroscopeActive) return game._startRace();

  try {
    if (requiresMotionPermission && game.input?._bindDeviceMotionEvent) {
      game.input._bindDeviceMotionEvent();
    } else {
      game.input?._bindDeviceOrientationEvent?.();
    }
  } catch {}
  showGyroscopeWarning(game);
}

function createStateDependencies(game) {
  return {
    getGameState: () => game.gameState,
    canvas: game.canvas,
    getHud: () => game.renderer?.hud,
    track: game.track,
    callbacks: {
      advance: () => game._advanceIntroScreen(),
      retry: () => game.reset(SCREENS.START),
      focusNameInput: () => game._nameInput.focus(),
      onRaceEnter: () => {},
      onRaceExit: () => {},
      openSettings: () => game._setScreen(SCREENS.SETTINGS),
      openTutorial: () => game._setScreen(SCREENS.TUTORIAL),
      openPhysicsSandbox: () => {
        game._prevScreenBeforeSandbox = game.gameState?.currentScreen || null;
        game._setScreen(SCREENS.PHYSICS_SANDBOX);
      },
      openLeaderboard: () => {
        if (game.gameState) game.gameState.leaderboardPage = 0;
        game._setScreen(SCREENS.LEADERBOARD);
      },
      changeLeaderboardPage: (delta) => changeLeaderboardPage(game, delta),
      backToMenu: () => {
        if (game.gameState?.isTutorial) return game.reset(SCREENS.START);
        const screen = game._prevScreenBeforeSandbox || SCREENS.START;
        game._prevScreenBeforeSandbox = null;
        game._setScreen(screen);
      },
      requestGyroPermission: () => game.input.requestOrientationPermission(),
      startRace: () => startRaceFromMenu(game),
      setDifficulty: (index) => {
        game._settingsDifficulty = index;
        game._applyDifficultyPreset(index);
        if (game.gameState) game.gameState.settingsDifficulty = index;
        game._saveSettings();
      },
      setGyroSensitivity: (value) => {
        game._settingsGyroSensitivity = value;
        if (game.gameState) game.gameState.settingsGyroSensitivity = value;
        game._saveSettings();
        setPhysicsValue("STEER_MAX_TILT_DEG", value);
      },
      onGyroActivated: () => {
        game._settingsGyroActive = true;
        if (game.gameState) game.gameState.settingsGyroActive = true;
        game._saveSettings();
      },
    },
  };
}

export { createStateDependencies };
