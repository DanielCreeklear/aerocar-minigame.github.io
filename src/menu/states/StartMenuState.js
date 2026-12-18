import { GameState } from "../GameState.js";
import { drawStartScreen } from "../../rendering/screen-renderer.js";
import { isPhysicsSandboxEnabled } from "../../utils/platform.js";

export class StartMenuState extends GameState {
  constructor(deps) {
    super();
    this._deps = deps;
    this.actions = [];
    this._onKeyDown = this._onKeyDown.bind(this);
  }

  render(ctx, w, h) {
    const { getGameState, track } = this._deps;
    this.actions = drawStartScreen(ctx, w, h, getGameState(), track);
  }

  onPointerDown(x, y) {
    const action = this.actions.find(rect =>
      x >= rect.x && x < rect.x + rect.width &&
      y >= rect.y && y < rect.y + rect.height
    );
    if (action) this._deps.callbacks[action.name]();
  }

  onEnter() {
    window.addEventListener('keydown', this._onKeyDown);
  }

  onExit() {
    window.removeEventListener('keydown', this._onKeyDown);
  }

  _onKeyDown(e) {
    if (!isPhysicsSandboxEnabled()) return;
    if (e.key === 'd' || e.key === 'D') {
      this._deps.callbacks.openPhysicsSandbox();
    }
  }
}
