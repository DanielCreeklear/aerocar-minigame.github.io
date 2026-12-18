import { formatTime, hexToCss } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";
import { createTrackMinimap } from "./minimap.js";

export function createStartMenu({
  track,
  initialTeamId,
  initialSettings,
  recordsRepo,
  rankingRepo,
  onStartRace,
  onSelectTeam,
  onToggleMute,
  onToggleCamera,
  onCycleTouchControls,
  onToggleSteeringMode,
  onToggleDifficulty,
}) {
  const rootEl = document.getElementById("start-overlay");
  const showcaseEl = document.getElementById("menu-showcase");
  const teamLabelEl = document.getElementById("menu-team-label");
  const specTeamEl = document.getElementById("menu-spec-team");
  const specBarsEl = document.getElementById("menu-spec-bars");
  const subpanelEl = document.getElementById("menu-subpanel");
  const subTitleEl = document.getElementById("menu-sub-title");
  const subBodyEl = document.getElementById("menu-sub-body");
  const backBtn = document.getElementById("btn-sub-back");
  const minimap = createTrackMinimap(document.getElementById("menu-minimap"), track);

  const btnCorrer = document.getElementById("btn-start-race");
  const btnEquipe = document.getElementById("btn-menu-team");
  const btnRanking = document.getElementById("btn-menu-ranking");
  const btnAjustes = document.getElementById("btn-menu-settings");

  let activeTeamId = initialTeamId;
  let currentSettings = { ...initialSettings };
  let activeSubpanel = null;
  let visible = true;

  function syncTeamBadge() {
    const team = TEAMS.find((t) => t.id === activeTeamId) ?? TEAMS[0];
    const tag = `#${team.number} ${team.name.toUpperCase()}`;
    if (teamLabelEl) teamLabelEl.textContent = tag;
    if (specTeamEl) specTeamEl.textContent = tag;
    if (specBarsEl) {
      const p = team.personality;
      const velPct = Math.round(((p.topSpeedBias - 0.99) / 0.03) * 55 + 45);
      const brakePct = Math.round(((p.brakingSkill - 0.9) / 0.14) * 60 + 38);
      const aggPct = Math.round(p.aggression * 100);
      specBarsEl.innerHTML = [
        ["VEL", velPct],
        ["FREIO", brakePct],
        ["AGRESS", aggPct],
      ]
        .map(
          ([lbl, pct]) => `<div class="rrt4-spec-item">
            <div>${lbl}</div>
            <div class="rrt4-spec-track"><div class="rrt4-spec-fill" style="width:${Math.min(100, Math.max(20, pct))}%"></div></div>
          </div>`,
        )
        .join("");
    }
  }

  function closeSubpanel() {
    activeSubpanel = null;
    subpanelEl?.classList.add("hidden");
  }

  function formatTeamSpecHtml(team) {
    const p = team.personality;
    const velPct = Math.round(((p.topSpeedBias - 0.99) / 0.03) * 55 + 45);
    const brakePct = Math.round(((p.brakingSkill - 0.9) / 0.14) * 60 + 38);
    const aggPct = Math.round(p.aggression * 100);
    const stratLabels = {
      attack: "ATAQUE EM RETA",
      exit_boost: "SAÍDA DE CURVA",
      balanced: "EQUILIBRADO",
    };
    const strat = stratLabels[p.ersStrategy] || "EQUILIBRADO";
    const bars = [
      ["VELOCIDADE", velPct],
      ["FRENAGEM", brakePct],
      ["AGRESSIVIDADE", aggPct],
    ]
      .map(
        ([lbl, pct]) => `<div class="rrt4-detail-stat">
          <div class="rrt4-detail-stat-head"><span>${lbl}</span><span>${Math.min(100, Math.max(20, pct))}%</span></div>
          <div class="rrt4-spec-track"><div class="rrt4-spec-fill" style="width:${Math.min(100, Math.max(20, pct))}%"></div></div>
        </div>`,
      )
      .join("");
    return `<aside class="rrt4-detail-card">
      <div class="rrt4-detail-stripe" style="background:${hexToCss(team.primary)}"></div>
      <div class="rrt4-detail-kicker">ESCUDERIA SELECIONADA</div>
      <div class="rrt4-detail-title">#${team.number} ${team.name.toUpperCase()}</div>
      <div class="rrt4-detail-sub">ESTRATÉGIA ERS · ${strat}</div>
      <div class="rrt4-detail-stats">${bars}</div>
    </aside>`;
  }

  function renderTeamSubpanel() {
    subTitleEl.textContent = "* EQUIPE / ESCUDERIA";
    const activeTeam = TEAMS.find((t) => t.id === activeTeamId) ?? TEAMS[0];
    subBodyEl.innerHTML = `<div class="rrt4-sub-split">
      <div class="rrt4-team-grid">
        ${TEAMS.map((t) => {
          const selected = t.id === activeTeamId ? " selected" : "";
          return `<button class="rrt4-opt-btn${selected}" data-pick-team="${t.id}" type="button">
            <span class="rrt4-opt-swatch" style="background:${hexToCss(t.primary)}"></span>
            <span>#${t.number} ${t.name.toUpperCase()}</span>
            <span class="rrt4-opt-box"></span>
          </button>`;
        }).join("")}
      </div>
      ${formatTeamSpecHtml(activeTeam)}
    </div>`;
  }

  async function renderRankingSubpanel() {
    subTitleEl.textContent = "* RANKING";
    const records = recordsRepo.load().data;
    const entries = rankingRepo ? await rankingRepo.fetchAll() : [];
    const pbText =
      records.bestLapSeconds !== null ? formatTime(records.bestLapSeconds * 1000) : "--:--.---";

    const rows =
      entries.length > 0
        ? entries
            .slice(0, 8)
            .map(
              (e, idx) => `<div class="rrt4-rank-row">
                <span>${String(idx + 1).padStart(2, "0")}  ${e.name.slice(0, 8)}</span>
                <span>${formatTime(e.time)}</span>
              </div>`,
            )
            .join("")
        : `<div class="rrt4-rank-empty">Sem tempos registrados ainda.</div>`;

    subBodyEl.innerHTML = `
      <div class="rrt4-pb-box">
        <div>MELHOR VOLTA 3D: <strong>${pbText}</strong></div>
        <div>CORRIDAS: <strong>${records.racesCompleted}</strong> · VITÓRIAS: <strong>${records.wins}</strong></div>
      </div>
      <div class="rrt4-rank-list">${rows}</div>
    `;
  }

  function renderSettingsSubpanel() {
    subTitleEl.textContent = "* CONFIG";
    const touchLabels = { auto: "AUTOMÁTICO", on: "SEMPRE LIGADO", off: "DESLIGADO" };
    const touchMode = currentSettings.touchControls || "auto";
    const steeringMode = currentSettings.steeringMode || "tilt";
    const isEasy = (currentSettings.difficulty || "easy") === "easy";
    subBodyEl.innerHTML = `<div class="rrt4-sub-split">
      <div class="rrt4-settings-stack">
        <button id="sub-toggle-mute" class="rrt4-opt-btn${!currentSettings.muted ? " selected" : ""}" type="button">
          <span>ÁUDIO DO MOTOR: ${currentSettings.muted ? "DESLIGADO" : "LIGADO"}</span>
          <span class="rrt4-opt-box"></span>
        </button>
        <button id="sub-toggle-cam" class="rrt4-opt-btn${currentSettings.cameraMode === "chase" ? " selected" : ""}" type="button">
          <span>CÂMERA PADRÃO: ${currentSettings.cameraMode === "hood" ? "CAPÔ / T-CAM" : "PERSEGUIÇÃO"}</span>
          <span class="rrt4-opt-box"></span>
        </button>
        <button id="sub-toggle-difficulty" class="rrt4-opt-btn${isEasy ? " selected" : ""}" type="button">
          <span>CURVA: ${isEasy ? "FÁCIL · AUTO-FREIO" : "PRO · SEM ASSIST."}</span>
          <span class="rrt4-opt-box"></span>
        </button>
        <button id="sub-toggle-touch" class="rrt4-opt-btn${touchMode !== "off" ? " selected" : ""}" type="button">
          <span>CONTROLES TOUCH: ${touchLabels[touchMode] || "AUTOMÁTICO"}</span>
          <span class="rrt4-opt-box"></span>
        </button>
        <button id="sub-toggle-steering" class="rrt4-opt-btn${steeringMode === "tilt" ? " selected" : ""}" type="button">
          <span>DIREÇÃO MOBILE: ${steeringMode === "tilt" ? "INCLINAÇÃO" : "TOQUE"}</span>
          <span class="rrt4-opt-box"></span>
        </button>
        <a class="rrt4-opt-btn" href="../play/">
          <span>ABRIR VERSÃO CLÁSSICA 2D</span>
          <span class="rrt4-opt-box"></span>
        </a>
      </div>
      <aside class="rrt4-detail-card">
        <div class="rrt4-detail-stripe" style="background:var(--rrt4-gold)"></div>
        <div class="rrt4-detail-kicker">REGRAS F1 2026 · ARCADE</div>
        <div class="rrt4-detail-title">GUIA RÁPIDO</div>
        <div class="rrt4-guide-list">
          <div><strong>AERO X / Z:</strong> X acelera nas retas; frear fecha automaticamente para Z nas curvas.</div>
          <div><strong>APEX X:</strong> Trocar de Z → X saindo da curva dá bônus de +ERS.</div>
          <div><strong>OVERTAKE:</strong> A menos de 1.0s do rival libera potência elétrica máxima.</div>
          <div><strong>MOBILE:</strong> Incline para esterçar ou arraste no centro; segure a esquerda para frear e a direita para ERS.</div>
        </div>
      </aside>
    </div>`;
  }

  function openSubpanel(kind) {
    activeSubpanel = kind;
    subpanelEl?.classList.remove("hidden");
    if (kind === "team") renderTeamSubpanel();
    else if (kind === "ranking") renderRankingSubpanel();
    else if (kind === "settings") renderSettingsSubpanel();
  }

  function onSubBodyClick(e) {
    const teamBtn = e.target.closest("[data-pick-team]");
    if (teamBtn) {
      activeTeamId = teamBtn.dataset.pickTeam;
      onSelectTeam?.(activeTeamId);
      syncTeamBadge();
      renderTeamSubpanel();
      return;
    }
    if (e.target.closest("#sub-toggle-mute")) {
      currentSettings.muted = onToggleMute?.() ?? !currentSettings.muted;
      renderSettingsSubpanel();
      return;
    }
    if (e.target.closest("#sub-toggle-cam")) {
      currentSettings.cameraMode = onToggleCamera?.() ?? currentSettings.cameraMode;
      renderSettingsSubpanel();
      return;
    }
    if (e.target.closest("#sub-toggle-difficulty")) {
      currentSettings.difficulty = onToggleDifficulty?.() ?? currentSettings.difficulty;
      renderSettingsSubpanel();
      return;
    }
    if (e.target.closest("#sub-toggle-touch")) {
      currentSettings.touchControls =
        onCycleTouchControls?.() ?? currentSettings.touchControls ?? "auto";
      renderSettingsSubpanel();
      return;
    }
    if (e.target.closest("#sub-toggle-steering")) {
      currentSettings.steeringMode =
        onToggleSteeringMode?.() ?? currentSettings.steeringMode ?? "tilt";
      renderSettingsSubpanel();
    }
  }

  const onCorrer = () => {
    closeSubpanel();
    onStartRace?.();
  };
  const onEquipe = () => openSubpanel("team");
  const onRanking = () => openSubpanel("ranking");
  const onAjustes = () => openSubpanel("settings");

  btnCorrer?.addEventListener("click", onCorrer);
  btnEquipe?.addEventListener("click", onEquipe);
  btnRanking?.addEventListener("click", onRanking);
  btnAjustes?.addEventListener("click", onAjustes);
  backBtn?.addEventListener("click", closeSubpanel);
  subBodyEl?.addEventListener("click", onSubBodyClick);

  syncTeamBadge();

  function drawMinimap(cars) {
    if (visible && !activeSubpanel) {
      minimap.draw(cars);
    }
  }

  function getShowcaseRect() {
    if (!visible || activeSubpanel || !showcaseEl) return null;
    const rect = showcaseEl.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return null;
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  }

  function show() {
    visible = true;
    rootEl?.classList.remove("hidden");
  }

  function hide() {
    visible = false;
    closeSubpanel();
    rootEl?.classList.add("hidden");
  }

  function destroy() {
    btnCorrer?.removeEventListener("click", onCorrer);
    btnEquipe?.removeEventListener("click", onEquipe);
    btnRanking?.removeEventListener("click", onRanking);
    btnAjustes?.removeEventListener("click", onAjustes);
    backBtn?.removeEventListener("click", closeSubpanel);
    subBodyEl?.removeEventListener("click", onSubBodyClick);
  }

  return {
    show,
    hide,
    drawMinimap,
    getShowcaseRect,
    isSubpanelOpen: () => activeSubpanel !== null,
    closeSubpanel,
    destroy,
  };
}
