const endings = {
  lost_audience: "SINAL CAIU",
  lost_cut: "CORTADO",
  lost_sp: "K.O.",
  won: "VITÓRIA",
};

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function setMeter(node, value) {
  const percent = String(Math.round(Math.max(0, Math.min(100, value ?? 0))));
  if (node.getAttribute("aria-valuenow") === percent) return;
  node.setAttribute("aria-valuenow", percent);
  node.firstElementChild.style.width = `${percent}%`;
}

export function createLiveCutHud(rootElement) {
  const root = rootElement.ownerDocument.createElement("div");
  root.id = "lc-hud-root";
  root.className = "lc-hud";
  root.hidden = true;
  root.innerHTML = `
    <div id="lc-master-bar" class="lc-master">
      <div class="lc-line">
        <span>AUDIÊNCIA <strong id="lc-audience-value"></strong></span>
        <span id="lc-countdown" class="lc-countdown" role="status" hidden></span>
      </div>
      <div id="lc-audience-meter" class="lc-meter" role="progressbar"
           aria-label="Audiência" aria-valuemin="0" aria-valuemax="100"><span></span></div>
    </div>
    <div id="lc-pos-pill" class="lc-position"></div>
    <section id="lc-sp-panel" class="lc-sp" aria-label="Duelo final" hidden>
      <div>
        <strong>VOCÊ</strong>
        <div id="lc-player-sp" class="lc-meter" role="progressbar" aria-label="Sua moral"
             aria-valuemin="0" aria-valuemax="100"><span></span></div>
      </div>
      <div>
        <strong>RIVAL</strong>
        <div id="lc-rival-sp" class="lc-meter lc-rival-meter" role="progressbar" aria-label="Moral do rival"
             aria-valuemin="0" aria-valuemax="100"><span></span></div>
      </div>
    </section>
    <section id="lc-end-overlay" class="lc-end" role="dialog" aria-labelledby="lc-end-title"
             aria-describedby="lc-end-reason" hidden>
      <div class="lc-card">
        <h2 id="lc-end-title"></h2>
        <p id="lc-end-reason" hidden></p>
        <button id="lc-retry-btn" class="lc-retry" type="button">DENOVO</button>
      </div>
    </section>`;
  rootElement.append(root);

  const get = (id) => root.querySelector(`#lc-${id}`);
  const master = get("master-bar");
  const audience = get("audience-value");
  const audienceMeter = get("audience-meter");
  const countdown = get("countdown");
  const position = get("pos-pill");
  const sp = get("sp-panel");
  const playerSp = get("player-sp");
  const rivalSp = get("rival-sp");
  const end = get("end-overlay");
  const title = get("end-title");
  const reason = get("end-reason");
  const retry = get("retry-btn");
  let retryHandler;
  const activateRetry = () => retryHandler?.();
  retry.addEventListener("click", activateRetry);

  return {
    setActive(active) {
      root.hidden = !active;
    },
    update(model) {
      const outcome = endings[model.phase];
      const warning = !outcome && model.phase === "cut" && model.warningActive;
      const opened = end.hidden && !!outcome;
      master.hidden = position.hidden = !!outcome;
      master.classList.toggle("lc-warning", !!warning);
      countdown.hidden = !warning;
      if (warning) {
        const digit = model.countdownDigit ?? Math.ceil(model.cutTimerSec);
        setText(countdown, `${model.isPlayerOnTarget ? "NA MIRA" : "CORTE"} ${digit}`);
      }
      setMeter(audienceMeter, model.audience);
      setText(audience, `${audienceMeter.getAttribute("aria-valuenow")}%`);

      const rank = model.positionRank ?? (model.isPlayerOnTarget ? model.activeCount : null);
      const positionText =
        rank == null ? `${model.activeCount}/${model.totalCount}` : `${rank}/${model.activeCount}`;
      setText(position, positionText);
      const label =
        rank == null
          ? `${model.activeCount} de ${model.totalCount} carros na pista`
          : `Posição ${rank} de ${model.activeCount}`;
      if (position.getAttribute("aria-label") !== label) position.setAttribute("aria-label", label);

      sp.hidden = model.phase !== "final";
      if (!sp.hidden) {
        setMeter(playerSp, model.playerSp);
        setMeter(rivalSp, model.rivalSp);
      }

      end.hidden = !outcome;
      if (outcome) {
        setText(title, outcome);
        const shortReason = (model.outcomeReason ?? "").trim().split(/\s+/).slice(0, 4).join(" ");
        reason.hidden = !shortReason;
        setText(reason, shortReason);
        if (opened && !root.hidden) retry.focus({ preventScroll: true });
      }
    },
    onRetry(fn) {
      retryHandler = typeof fn === "function" ? fn : undefined;
    },
    dispose() {
      retry.removeEventListener("click", activateRetry);
      retryHandler = undefined;
      root.remove();
    },
  };
}
