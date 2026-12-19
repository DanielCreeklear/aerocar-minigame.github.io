import { formatTime, hexToCss } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";
import { listTrackDefinitions } from "../tracks/index.js";
import { createTrackMinimap } from "./minimap.js";

export function createStartMenu({
  track: initialTrack,
  initialTeamId,
  initialSettings,
  recordsRepo,
  rankingRepo,
  remoteRankingClient = null,
  onStartRace,
  onStartTimeTrial,
  onChallengeGhost,
  onSelectTeam,
  onSelectTrack,
  onToggleMute,
  onToggleCamera,
  onCycleTouchControls,
  onToggleSteeringMode,
  onToggleDifficulty,
}) {
  const trackList = listTrackDefinitions();
  const rootEl = document.getElementById("start-overlay");
  const showcaseEl = document.getElementById("menu-showcase");
  const teamLabelEl = document.getElementById("menu-team-label");
  const trackNameEl = document.getElementById("menu-track-name");
  const trackSubEl = document.getElementById("menu-track-sub");
  const btnCycleTrack = document.getElementById("btn-cycle-track");
  const specTeamEl = document.getElementById("menu-spec-team");
  const specBarsEl = document.getElementById("menu-spec-bars");
  const subpanelEl = document.getElementById("menu-subpanel");
  const subTitleEl = document.getElementById("menu-sub-title");
  const subBodyEl = document.getElementById("menu-sub-body");
  const subTabEls = Array.from(document.querySelectorAll("[data-sub-tab]"));
  const backBtn = document.getElementById("btn-sub-back");
  const minimap = createTrackMinimap(document.getElementById("menu-minimap"), initialTrack);

  const btnCorrer = document.getElementById("btn-start-race");
  const btnTimeTrial = document.getElementById("btn-start-timetrial");
  const btnEquipe = document.getElementById("btn-menu-team");
  const btnRanking = document.getElementById("btn-menu-ranking");
  const btnAjustes = document.getElementById("btn-menu-settings");
  const mainButtons = [btnCorrer, btnTimeTrial, btnEquipe, btnRanking, btnAjustes].filter(Boolean);
  const SUB_ORDER = ["team", "ranking", "settings"];

  let activeTeamId = initialTeamId;
  let activeTrackId = initialTrack?.id || trackList[0].id;
  let currentSettings = { ...initialSettings };
  let activeSubpanel = null;
  let rankingScope = "weekly";
  let menuFocusIdx = 0;
  let visible = true;

  function syncTrackBadge() {
    const def = trackList.find((t) => t.id === activeTrackId) ?? trackList[0];
    if (trackNameEl) trackNameEl.textContent = def.name;
    if (trackSubEl)
      trackSubEl.textContent = `6 pilotos · 3 voltas · ${def.subtitle.split("·")[0].trim()}`;
  }

  function cycleTrack() {
    const idx = trackList.findIndex((t) => t.id === activeTrackId);
    const nextDef = trackList[(idx + 1) % trackList.length];
    activeTrackId = nextDef.id;
    currentSettings.trackId = activeTrackId;
    syncTrackBadge();
    onSelectTrack?.(activeTrackId);
  }

  function syncSubTabs() {
    for (const el of subTabEls) {
      el.classList.toggle("active", el.dataset.subTab === activeSubpanel);
    }
  }

  function syncMainFocus() {
    mainButtons.forEach((btn, idx) => {
      btn.classList.toggle("kbd-focus", idx === menuFocusIdx);
    });
  }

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
    syncSubTabs();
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
    subTitleEl.textContent = "01 / EQUIPE";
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
    subTitleEl.textContent = "02 / RANKING";
    const records = recordsRepo.load().data;
    const activeTrackDef = trackList.find((t) => t.id === activeTrackId) ?? trackList[0];
    const pbText =
      records.bestLapSeconds !== null ? formatTime(records.bestLapSeconds * 1000) : "--:--.---";

    let entries = [];
    let isRemote = false;
    let weekLabel = "";
    if (remoteRankingClient?.isConfigured?.()) {
      const res = await remoteRankingClient.fetchLeaderboard({
        trackId: activeTrackId,
        scope: rankingScope,
        limit: 20,
      });
      if (res.ok && Array.isArray(res.data?.entries)) {
        entries = res.data.entries;
        isRemote = true;
        weekLabel = res.data.weekKey || "";
      }
    }
    if (!isRemote && rankingRepo) {
      entries = await rankingRepo.fetchAll();
    }

    const pbBox = document.createElement("div");
    pbBox.className = "rrt4-pb-box";
    const pbLine = document.createElement("div");
    pbLine.append(`${activeTrackDef.name.toUpperCase()} · MELHOR VOLTA: `);
    const pbStrong = document.createElement("strong");
    pbStrong.textContent = pbText;
    pbLine.append(pbStrong);

    const statsLine = document.createElement("div");
    statsLine.append("CORRIDAS: ");
    const racesStrong = document.createElement("strong");
    racesStrong.textContent = String(records.racesCompleted);
    statsLine.append(racesStrong, " · VITÓRIAS: ");
    const winsStrong = document.createElement("strong");
    winsStrong.textContent = String(records.wins);
    statsLine.append(winsStrong);
    pbBox.append(pbLine, statsLine);

    const scopeBar = document.createElement("div");
    scopeBar.className = "rrt4-rank-scope-bar";
    const scopeTabs = document.createElement("div");
    scopeTabs.className = "rrt4-rank-scope-tabs";
    for (const [scope, label] of [
      ["weekly", weekLabel ? `SEMANA ${weekLabel}` : "SEMANAL"],
      ["all", "GERAL"],
    ]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `rrt4-rank-scope-btn${rankingScope === scope ? " active" : ""}`;
      btn.dataset.rankScope = scope;
      btn.textContent = label;
      scopeTabs.append(btn);
    }
    const sourceBadge = document.createElement("span");
    sourceBadge.className = `rrt4-rank-source${isRemote ? "" : " local"}`;
    sourceBadge.textContent = isRemote
      ? "ONLINE · REPLAY VERIFICADO"
      : "LOCAL · TIME TRIAL OFFLINE";
    scopeBar.append(scopeTabs, sourceBadge);

    const listEl = document.createElement("div");
    listEl.className = "rrt4-rank-list";
    if (entries.length > 0) {
      for (const [idx, e] of entries.slice(0, 10).entries()) {
        const row = document.createElement("div");
        row.className = "rrt4-rank-row";
        const nameSpan = document.createElement("span");
        const safeName = String(e.name ?? "")
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .slice(0, 8);
        nameSpan.textContent = `${String(idx + 1).padStart(2, "0")}  ${safeName || "ACE"}`;

        const rightBox = document.createElement("span");
        rightBox.className = "rrt4-rank-actions";
        const timeSpan = document.createElement("span");
        timeSpan.textContent = formatTime(e.time);
        rightBox.append(timeSpan);
        if (isRemote && e.id && onChallengeGhost) {
          const ghostBtn = document.createElement("button");
          ghostBtn.type = "button";
          ghostBtn.className = "rrt4-ghost-btn";
          ghostBtn.dataset.ghostId = String(e.id);
          ghostBtn.textContent = "GHOST";
          rightBox.append(ghostBtn);
        }

        row.append(nameSpan, rightBox);
        listEl.append(row);
      }
    } else {
      const empty = document.createElement("div");
      empty.className = "rrt4-rank-empty";
      empty.textContent = isRemote
        ? "Nenhum tempo verificado ainda nesta categoria. Seja o P1!"
        : "Sem tempos de Time Trial registrados localmente.";
      listEl.append(empty);
    }

    subBodyEl.replaceChildren(pbBox, scopeBar, listEl);
  }

  function renderSettingsSubpanel() {
    subTitleEl.textContent = "03 / CONFIG";
    const touchLabels = { auto: "AUTOMÁTICO", on: "SEMPRE LIGADO", off: "DESLIGADO" };
    const touchMode = currentSettings.touchControls || "auto";
    const steeringMode = currentSettings.steeringMode || "tilt";
    const isEasy = (currentSettings.difficulty || "easy") === "easy";
    const activeTrackDef = trackList.find((t) => t.id === activeTrackId) ?? trackList[0];
    subBodyEl.innerHTML = `<div class="rrt4-sub-split">
      <div class="rrt4-settings-stack">
        <button id="sub-cycle-track" class="rrt4-opt-btn selected" type="button">
          <span>CIRCUITO: ${activeTrackDef.name.toUpperCase()}</span>
          <span class="rrt4-opt-box"></span>
        </button>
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
          <div><strong>LARGADA:</strong> Pressione ERS logo ao apagar as luzes para impulso extra.</div>
          <div><strong>AERO X / Z:</strong> X acelera nas retas; frear fecha automaticamente para Z nas curvas.</div>
          <div><strong>APEX X:</strong> Trocar de Z → X saindo da curva dá +ERS e impulso.</div>
          <div><strong>OVERTAKE:</strong> A menos de 1.0s do rival libera potência elétrica máxima.</div>
          <div><strong>MOBILE:</strong> Incline para esterçar ou arraste no centro; segure a esquerda para frear e a direita para ERS.</div>
        </div>
      </aside>
    </div>`;
  }

  function openSubpanel(kind) {
    activeSubpanel = kind;
    syncSubTabs();
    subpanelEl?.classList.remove("hidden");
    if (kind === "team") renderTeamSubpanel();
    else if (kind === "ranking") renderRankingSubpanel();
    else if (kind === "settings") renderSettingsSubpanel();
    const firstOpt = subBodyEl?.querySelector("button, a");
    firstOpt?.focus?.({ preventScroll: true });
  }

  function onSubTabClick(e) {
    const kind = e.currentTarget?.dataset?.subTab;
    if (kind && SUB_ORDER.includes(kind)) openSubpanel(kind);
  }

  function onMenuKeyDown(e) {
    if (!visible) return;
    if (activeSubpanel) {
      if (e.code === "Escape") {
        e.preventDefault();
        closeSubpanel();
        return;
      }
      if (e.code === "ArrowRight" || e.code === "ArrowLeft") {
        e.preventDefault();
        const cur = SUB_ORDER.indexOf(activeSubpanel);
        const dir = e.code === "ArrowRight" ? 1 : -1;
        openSubpanel(SUB_ORDER[(cur + dir + SUB_ORDER.length) % SUB_ORDER.length]);
        return;
      }
      if (e.code === "ArrowDown" || e.code === "ArrowUp") {
        const opts = Array.from(subBodyEl?.querySelectorAll("button, a") ?? []);
        if (opts.length === 0) return;
        e.preventDefault();
        const curIdx = Math.max(0, opts.indexOf(document.activeElement));
        const nextIdx = (curIdx + (e.code === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
        opts[nextIdx].focus?.({ preventScroll: true });
      }
      return;
    }

    if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      menuFocusIdx = (menuFocusIdx + 1) % mainButtons.length;
      syncMainFocus();
    } else if (e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      menuFocusIdx = (menuFocusIdx - 1 + mainButtons.length) % mainButtons.length;
      syncMainFocus();
    } else if (e.code === "Enter") {
      const targetBtn = mainButtons[menuFocusIdx];
      if (targetBtn && targetBtn !== btnCorrer) {
        e.preventDefault();
        targetBtn.click();
      }
    }
  }

  function onSubBodyClick(e) {
    const scopeBtn = e.target.closest("[data-rank-scope]");
    if (scopeBtn) {
      rankingScope = scopeBtn.dataset.rankScope === "all" ? "all" : "weekly";
      renderRankingSubpanel();
      return;
    }
    const ghostBtn = e.target.closest("[data-ghost-id]");
    if (ghostBtn && onChallengeGhost) {
      const runId = ghostBtn.dataset.ghostId;
      closeSubpanel();
      onChallengeGhost(runId);
      return;
    }
    const teamBtn = e.target.closest("[data-pick-team]");
    if (teamBtn) {
      activeTeamId = teamBtn.dataset.pickTeam;
      onSelectTeam?.(activeTeamId);
      syncTeamBadge();
      renderTeamSubpanel();
      return;
    }
    if (e.target.closest("#sub-cycle-track")) {
      cycleTrack();
      renderSettingsSubpanel();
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
  const onTimeTrial = () => {
    closeSubpanel();
    (onStartTimeTrial ?? onStartRace)?.();
  };
  const onEquipe = () => openSubpanel("team");
  const onRanking = () => openSubpanel("ranking");
  const onAjustes = () => openSubpanel("settings");

  btnCorrer?.addEventListener("click", onCorrer);
  btnTimeTrial?.addEventListener("click", onTimeTrial);
  btnEquipe?.addEventListener("click", onEquipe);
  btnRanking?.addEventListener("click", onRanking);
  btnAjustes?.addEventListener("click", onAjustes);
  btnCycleTrack?.addEventListener("click", cycleTrack);
  backBtn?.addEventListener("click", closeSubpanel);
  subBodyEl?.addEventListener("click", onSubBodyClick);
  for (const el of subTabEls) el.addEventListener("click", onSubTabClick);
  globalThis.window?.addEventListener("keydown", onMenuKeyDown);

  syncTeamBadge();
  syncTrackBadge();
  syncMainFocus();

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
    btnTimeTrial?.removeEventListener("click", onTimeTrial);
    btnEquipe?.removeEventListener("click", onEquipe);
    btnRanking?.removeEventListener("click", onRanking);
    btnAjustes?.removeEventListener("click", onAjustes);
    btnCycleTrack?.removeEventListener("click", cycleTrack);
    backBtn?.removeEventListener("click", closeSubpanel);
    subBodyEl?.removeEventListener("click", onSubBodyClick);
    for (const el of subTabEls) el.removeEventListener("click", onSubTabClick);
    globalThis.window?.removeEventListener("keydown", onMenuKeyDown);
  }

  function setTrack(nextTrack) {
    if (!nextTrack) return;
    activeTrackId = nextTrack.id;
    currentSettings.trackId = nextTrack.id;
    minimap.setTrack(nextTrack);
    syncTrackBadge();
  }

  return {
    show,
    hide,
    openSubpanel,
    setTrack,
    drawMinimap,
    getShowcaseRect,
    isSubpanelOpen: () => activeSubpanel !== null,
    isPrimaryFocused: () => menuFocusIdx === 0,
    closeSubpanel,
    destroy,
  };
}
