import { GameState } from "../GameState.js";
import { Button } from "../Button.js";
import { drawGameOverScreen } from "../../rendering/screen-renderer.js";
export class GameOverState extends GameState {
  constructor(deps) {
    super();
    this._deps = deps;
    this._retryBtn = new Button();
    this._nameEntryBtn = new Button();
  }
  render(ctx, w, h) {
    const gs = this._deps.getGameState();
    drawGameOverScreen(ctx, w, h, gs);
    const isPortrait = h > w;
    const footerH = 40;
    this._retryBtn.setRect(w * 0.5, h - footerH, w * 0.5, footerH);
    if (isPortrait) {
      const pad = Math.max(20, w * 0.05);
      const rankingY = h * 0.36;
      const availableHeight = h - 40 - (rankingY + 14) - 8;
      const rowH = Math.max(24, Math.min(34, availableHeight / 5 - 4));
      const rowY = rankingY + 14 + 4 * (rowH + 4);
      this._nameEntryBtn.setRect(pad + 34, rowY, w - pad * 2 - 34, rowH);
    } else {
      const pad = Math.max(20, w * 0.05);
      const availableHeight = h - 40 - (pad + 22) - 8;
      const rowH = Math.max(24, Math.min(42, availableHeight / 5 - 4));
      const rightX = Math.round(w * 0.5) + 20;
      const rowY = pad + 22 + 4 * (rowH + 4);
      this._nameEntryBtn.setRect(rightX + 34, rowY, w - rightX - pad - 34, rowH);
    }
    if (gs.rankingPhase === "results") {
      this._retryBtn.renderPressOverlay(ctx);
    }
  }
  onPointerDown(x, y) {
    const gs = this._deps.getGameState();
    if (gs.rankingPhase === "entering") {
      if (this._retryBtn.isHit(x, y)) {
        this._retryBtn.pressed = true;
        requestAnimationFrame(() => this._deps.callbacks.retry());
      } else if (this._nameEntryBtn.isHit(x, y) || y >= this._retryBtn.y) {
        this._deps.callbacks.focusNameInput();
      }
      return;
    }
    if (gs.rankingPhase === "results") {
      if (this._retryBtn.isHit(x, y)) {
        this._retryBtn.pressed = true;
        requestAnimationFrame(() => this._deps.callbacks.retry());
      }
    }
  }
  onPointerUp(_x, _y) {
    this._retryBtn.pressed = false;
  }
}