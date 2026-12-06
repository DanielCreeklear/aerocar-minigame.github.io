import { GameState } from "../GameState.js";
import { Button } from "../Button.js";
import { drawStartScreen } from "../../rendering/screen-renderer.js";
import { isPhysicsSandboxEnabled } from "../../utils/platform.js";

function _roundRect(ctx, x, y, w, h, r = 8) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
export class StartMenuState extends GameState {
  constructor(deps) {
    super();
    this._deps = deps;
    this._ctaBtn = new Button();
    this._settingsBtn = new Button();
    this._gyroBtn = new Button();
    this._rankingBtn = new Button();
    this._tutorialBtn = new Button();
    this._lastW = 0;
    this._lastH = 0;
    this._onKeyDown = this._onKeyDown.bind(this);
    this._devRect = { x: 0, y: 0, w: 0, h: 0 };
  }
  render(ctx, w, h) {
    drawStartScreen(ctx, w, h, this._deps.getGameState(), this._deps.track);
    this._lastW = w;
    this._lastH = h;
    const isPortrait = h > w;
    
    const compactLandscape = !isPortrait && h < 460;
    const hasPermissionPrompt = this._deps.getGameState()?.iosPermissionStatus === "prompt";
    const btnStartY = isPortrait
      ? h * 0.42
      : compactLandscape
        ? h * (hasPermissionPrompt ? 0.47 : 0.53)
        : h * 0.60;
    const btnH = Math.max(44, Math.round(h * 0.075));
    const pad = Math.max(20, w * 0.05);
    const btnW = Math.min(w - pad * 2, 380);
    const ctaW = isPortrait ? btnW : Math.min(w * 0.5 - pad - 16, btnW);
    this._ctaBtn.setRect(pad, btnStartY, ctaW, btnH);
    this._ctaBtn.renderPressOverlay(ctx);
    
    const gs = this._deps.getGameState();
    const rankings = (gs && gs.rankings) || [];
    if (isPortrait) {
      const gyroExtra = gs?.iosPermissionStatus === "prompt"
        ? btnH + Math.max(10, Math.round(h * 0.018))
        : gs?.gyroscopeWarning ? 20 : 0;
      const rkY = Math.max(h * 0.63, btnStartY + btnH + gyroExtra + 88);
      const hdrBtnW = Math.min(72, Math.round(w * 0.14));
      const hdrBtnH = 20;
      const hdrBtnX = w - pad - hdrBtnW;
      const hdrBtnY = rkY - hdrBtnH - 2;
      if (rkY < h - 60) {
        this._rankingBtn.setRect(Math.round(hdrBtnX), Math.round(hdrBtnY), Math.round(hdrBtnW), Math.round(hdrBtnH));
      } else {
        this._rankingBtn.setRect(0, 0, 0, 0);
      }
    } else {
      const divX = Math.round(w * 0.5);
      const rightX = divX + 20;
      const rightW = w - rightX - pad;
      const hdrBtnW = Math.min(72, Math.round(w * 0.12));
      const hdrBtnH = 18;
      const hdrBtnX = rightX + rightW - hdrBtnW;
      const hdrBtnY = pad + 8 - hdrBtnH - 4;
      this._rankingBtn.setRect(Math.round(hdrBtnX), Math.round(hdrBtnY), Math.round(hdrBtnW), Math.round(hdrBtnH));
    }
    this._rankingBtn.renderPressOverlay(ctx);
    
    if (isPhysicsSandboxEnabled()) {
      const cssWidth = window.devicePixelRatio
        ? Math.round(w / window.devicePixelRatio)
        : w;
      const devW = Math.min(180, Math.max(110, w * 0.18));
      const devH = 40;
      const devX = 12;
      const devY = Math.max(12, Math.round(h - devH - 12 - 40));

      if (cssWidth >= 420) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        _roundRect(ctx, devX + 2, devY + 4, devW, devH, 10);
        ctx.fill();
        const gradient = ctx.createLinearGradient(devX, devY, devX + devW, devY);
        gradient.addColorStop(0, '#ff8a3a');
        gradient.addColorStop(1, '#ff5f2a');
        ctx.fillStyle = gradient;
        _roundRect(ctx, devX, devY, devW, devH, 10);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '700 14px monospace';
        ctx.fillText('DEV', devX + 12, devY + devH / 2 + 5);
        ctx.font = '12px monospace';
        ctx.fillText('Sandbox (D)', devX + 58, devY + devH / 2 + 5);
        ctx.restore();
        this._devRect = { x: devX, y: devY, w: devW, h: devH };
      } else {
        this._devRect = { x: 0, y: 0, w: 0, h: 0 };
      }
    } else {
      this._devRect = { x: 0, y: 0, w: 0, h: 0 };
    }
    const footerH = 40;
    
    this._settingsBtn.setRect(0, 0, 0, 0);
    if (gs && gs.iosPermissionStatus === "prompt") {
      const isPortrait = h > w;
      if (isPortrait) {
        const gyroW = btnW * 0.9;
        const gyroY = btnStartY + btnH + Math.max(10, Math.round(h * 0.018)) + 4;
        this._gyroBtn.setRect(
          pad,
          gyroY,
          gyroW,
          44,
        );
      } else {
        const divX = Math.round(w * 0.6);
        const leftW = divX - pad - 16;
        const gyroW = Math.min(leftW, btnW) * 0.9;
        const gyroY = btnStartY + btnH + Math.max(10, Math.round(h * 0.018));
        this._gyroBtn.setRect(pad, gyroY, gyroW, 44);
      }
    } else {
      this._gyroBtn.setRect(0, 0, 0, 0);
    }
    
    
    
    const footerBh = 40;
    const footerBy = h - footerBh;
    const footerSz = Math.max(12, Math.min(15, w * 0.032));
    ctx.font = `700 ${footerSz}px monospace`;

    this._settingsBtn = this._settingsBtn || new Button();
    this._tutorialBtn = this._tutorialBtn || new Button();

    const footerActions = [
      { icon: "△", label: "CONFIG",  btn: this._settingsBtn },
      { icon: "◉", label: "TUTORIAL", btn: this._tutorialBtn },
    ];

    let curX = 20;
    for (const a of footerActions) {
      const txt = `${a.icon} ${a.label}`;
      const wText = ctx.measureText(txt).width;
      
      const padX = 10;
      a.btn.setRect(Math.round(curX - padX), Math.round(footerBy), Math.round(wText + padX * 2), footerBh);
      curX += wText + 28;
    }
  }
  onPointerDown(x, y) {
    if (this._rankingBtn.isHit(x, y)) {
      this._rankingBtn.pressed = true;
      requestAnimationFrame(() => this._deps.callbacks.openLeaderboard());
      return;
    }
    
    if (this._settingsBtn && this._settingsBtn.isHit(x, y)) {
      this._settingsBtn.pressed = true;
      requestAnimationFrame(() => this._deps.callbacks.openSettings());
      return;
    }
    if (this._tutorialBtn && this._tutorialBtn.isHit(x, y)) {
      this._tutorialBtn.pressed = true;
      requestAnimationFrame(() => {
        if (this._deps.callbacks && this._deps.callbacks.openTutorial) {
          this._deps.callbacks.openTutorial();
        } else if (this._deps.callbacks && this._deps.callbacks.backToMenu) {
          this._deps.callbacks.backToMenu();
        }
      });
      return;
    }
    const gs = this._deps.getGameState();
    if (
      gs &&
      gs.iosPermissionStatus === "prompt" &&
      this._gyroBtn.isHit(x, y)
    ) {
      this._gyroBtn.pressed = true;
      this._deps.callbacks.requestGyroPermission();
      return;
    }
    if (this._ctaBtn.isHit(x, y)) {
      this._ctaBtn.pressed = true;
      requestAnimationFrame(() => this._deps.callbacks.startRace());
    }
    
    const devRect = this._devRect;
    if (
      isPhysicsSandboxEnabled() &&
      devRect.w > 0 &&
      x >= devRect.x && x <= devRect.x + devRect.w &&
      y >= devRect.y && y <= devRect.y + devRect.h
    ) {
      requestAnimationFrame(() => this._deps.callbacks.openPhysicsSandbox());
    }
  }
  onPointerUp(_x, _y) {
    this._ctaBtn.pressed = false;
    this._settingsBtn.pressed = false;
    this._gyroBtn.pressed = false;
    this._rankingBtn.pressed = false;
    if (this._tutorialBtn) this._tutorialBtn.pressed = false;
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
