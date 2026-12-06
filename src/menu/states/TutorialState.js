import { GameState } from "../GameState.js";
import { TutorialManager } from "../../systems/tutorial-manager.js";
import { drawTutorialOverlay, getContinuarButtonRect, getSkipButtonRect } from "../../rendering/hud/tutorial-overlay.js";
import { SCREENS } from "../../constants/index.js";

export class TutorialState extends GameState {
  constructor(deps) {
    super();
    this._deps = deps;
    this._tm = null;
    this._lastW = 0;
    this._lastH = 0;
    this._skipHitRect = null;
    this._continuarHitRect = null;
  }

  onEnter() {
    const gs = this._deps.getGameState();
    gs.currentScreen   = SCREENS.RACE;
    gs.isRunning       = true;
    gs.isWaitingToStart = false;
    gs.isGameOver      = false;
    gs.isTutorial      = true;
    gs.startTime       = Date.now();
    gs.lapStartTime    = Date.now();
    gs.lapCount        = 0;
    gs.currentZ        = 0;
    gs.speed           = 0;
    gs.lateralOffset   = 0;
    gs.lateralVelocity = 0;
    gs.carHeading      = 0;
    gs.rivals          = [];
    gs.obstacles       = [];

    this._tm = new TutorialManager(gs);
    gs.tutorial = this._tm;
  }

  onExit() {
    const gs = this._deps.getGameState();
    if (gs) {
      gs.isTutorial = false;
      gs.tutorial   = null;
      gs.isRunning  = false;
      gs.rivals     = [];
      gs.obstacles  = [];
    }
  }

  render(ctx, w, h) {
    this._lastW = w;
    this._lastH = h;

    const step = this._tm ? this._tm.getStep() : null;
    drawTutorialOverlay(ctx, step, w, h, (highlight) => {
      const gs = this._deps.getGameState();
      if (gs) gs._tutorialHighlight = highlight;
    });

    this._skipHitRect     = getSkipButtonRect(w, h);
    this._continuarHitRect = getContinuarButtonRect(step, w, h);
  }

  onPointerDown(x, y) {

    if (this._skipHitRect) {
      const r = this._skipHitRect;
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        this._tm.markComplete();
        this._deps.callbacks?.backToMenu?.();
        return;
      }
    }

    if (this._continuarHitRect) {
      const r = this._continuarHitRect;
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        this._tm?.advance();
        return;
      }
    }

  }

  update(dt) {
    if (!this._tm) return;
    this._tm.update(dt);
    if (this._tm.finished) {

      const gs = this._deps.getGameState();
      if (gs) gs.currentScreen = SCREENS.START;
      this._deps.callbacks?.backToMenu?.();
    }
  }
}
