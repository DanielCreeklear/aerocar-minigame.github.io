import { GameState } from "../GameState.js";
import { Button } from "../Button.js";
import { drawLeaderboardScreen, getLeaderboardLayout } from "../../rendering/screen-renderer.js";

export class LeaderboardState extends GameState {
  constructor(deps) {
    super();
    this._deps = deps;
    this._backBtn = new Button();
    this._prevBtn = new Button();
    this._nextBtn = new Button();
  }

  render(ctx, w, h) {
    drawLeaderboardScreen(ctx, w, h, this._deps.getGameState(), this._deps.track);

    const footerH = 40;
    this._backBtn.setRect(0, h - footerH, w, footerH);
    this._backBtn.renderPressOverlay(ctx);

    const rankings = (this._deps.getGameState() && this._deps.getGameState().rankings) || [];
    const layout = getLeaderboardLayout(w, h, rankings.length);
    const { prevBtnX, nextBtnX, ctrlBtnY, ctrlBtnW, ctrlBtnH } = layout;
    const showPagingControls = rankings.length > layout.pageSize;
    if (showPagingControls) {
      this._prevBtn.setRect(
        Math.round(prevBtnX),
        Math.round(ctrlBtnY),
        Math.round(ctrlBtnW),
        Math.round(ctrlBtnH),
      );
      this._nextBtn.setRect(
        Math.round(nextBtnX),
        Math.round(ctrlBtnY),
        Math.round(ctrlBtnW),
        Math.round(ctrlBtnH),
      );
      this._prevBtn.renderPressOverlay(ctx);
      this._nextBtn.renderPressOverlay(ctx);
    } else {
      this._prevBtn.setRect(0, 0, 0, 0);
      this._nextBtn.setRect(0, 0, 0, 0);
    }
  }

  onPointerDown(x, y) {
    if (this._backBtn.isHit(x, y)) {
      this._backBtn.pressed = true;
      requestAnimationFrame(() => this._deps.callbacks.backToMenu());
      return;
    }
    if (this._prevBtn.isHit(x, y)) {
      this._prevBtn.pressed = true;
      requestAnimationFrame(() => this._deps.callbacks.changeLeaderboardPage(-1));
      return;
    }
    if (this._nextBtn.isHit(x, y)) {
      this._nextBtn.pressed = true;
      requestAnimationFrame(() => this._deps.callbacks.changeLeaderboardPage(1));
      return;
    }
  }

  onPointerUp() {
    this._backBtn.pressed = false;
    this._prevBtn.pressed = false;
    this._nextBtn.pressed = false;
  }
}
