import { VOLTA8_CONFIG } from "../config/volta8-anomalies.js";

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

export function createVolta8Hud(rootElement) {
  const root = rootElement.ownerDocument.createElement("div");
  root.id = "v8-hud-root";
  root.className = "v8-hud";
  root.hidden = true;
  root.innerHTML = `
    <div id="v8-lap-badge" class="v8-lap"></div>
    <div id="v8-gate-hint" class="v8-gate" hidden>
      <span class="v8-gate-normal">← NORMAL</span><span class="v8-gate-anomaly">ANOMALIA →</span>
    </div>
    <div id="v8-mute-cue" class="v8-mute" role="status" hidden>
      <span aria-hidden="true">♪̸</span> SEM ÁUDIO
    </div>
    <div id="v8-heartbeat-vignette" class="v8-heartbeat" aria-hidden="true" hidden></div>
    <div id="v8-reset-overlay" class="v8-reset" role="status" hidden>
      <strong id="v8-reset-message"></strong>
    </div>
    <section id="v8-win-overlay" class="v8-win" role="dialog" aria-labelledby="v8-win-title" hidden>
      <div class="v8-card">
        <h2 id="v8-win-title">ESCAPE · VOLTA 8</h2>
        <button id="v8-retry-btn" class="v8-retry" type="button">JOGAR DE NOVO</button>
      </div>
    </section>`;
  rootElement.append(root);

  const get = (id) => root.querySelector(`#v8-${id}`);
  const lap = get("lap-badge");
  const gate = get("gate-hint");
  const mute = get("mute-cue");
  const heartbeat = get("heartbeat-vignette");
  const reset = get("reset-overlay");
  const message = get("reset-message");
  const win = get("win-overlay");
  const retry = get("retry-btn");
  let retryHandler;
  const activateRetry = () => retryHandler?.();
  retry.addEventListener("click", activateRetry);

  return {
    setActive(active) {
      root.hidden = !active;
    },
    update(state, directives, distToStartM) {
      const playing = state.status === "playing";
      const won = state.status === "won";
      const opened = win.hidden && won;
      lap.hidden = won;
      lap.classList.toggle("v8-lap-stuck", playing && !!directives.lapLabelOverride);
      setText(
        lap,
        directives.lapLabelOverride ?? `VOLTA ${state.lapIndex}/${VOLTA8_CONFIG.targetLap}`,
      );
      gate.hidden =
        !playing || !Number.isFinite(distToStartM) || distToStartM < 0 || distToStartM > 260;

      mute.hidden = heartbeat.hidden = !playing || !directives.muteEngineWithHeartbeat;
      reset.hidden = state.status !== "resetting";
      if (!reset.hidden) {
        setText(
          message,
          (state.lastResult?.messagePt ?? "").trim().split(/\s+/).slice(0, 5).join(" "),
        );
      }
      win.hidden = !won;
      if (opened && !root.hidden) retry.focus({ preventScroll: true });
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
