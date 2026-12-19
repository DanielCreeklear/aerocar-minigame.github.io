import { formatTime, hexToCss } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";
import { createTrack, listTrackDefinitions } from "../tracks/index.js";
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
  let rankingTrackId = initialTrack?.id || trackList[0].id;
  let rankFetchSeq = 0;
  let menuFocusIdx = 0;
  let visible = true;

  function drawRankingMap(canvasEl, trackObj) {
    if (!canvasEl || !trackObj?.samples?.length) return;
    const ctx = canvasEl.getContext?.("2d");
    if (!ctx) return;
    const w = canvasEl.width;
    const h = canvasEl.height;
    ctx.clearRect(0, 0, w, h);

    const samples = trackObj.samples;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const s of samples) {
      const px = s.position?.x ?? s.x;
      const pz = s.position?.z ?? s.z;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const pad = 16;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const ox = (w - spanX * scale) * 0.5 - minX * scale;
    const oy = (h - spanZ * scale) * 0.5 - minZ * scale;

    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    samples.forEach((s, i) => {
      const px = (s.position?.x ?? s.x) * scale + ox;
      const py = (s.position?.z ?? s.z) * scale + oy;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = "#ffb808";
    ctx.lineWidth = 4.5;
    ctx.stroke();

    const s0 = samples[0];
    ctx.fillStyle = "#f3eedc";
    ctx.beginPath();
    ctx.arc((s0.position?.x ?? s0.x) * scale + ox, (s0.position?.z ?? s0.z) * scale + oy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function makeEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function sanitizePilot(raw) {
    return (
      String(raw ?? "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 8) || "ACE"
    );
  }

  function formatSectorShort(ms) {
    return Number.isFinite(ms) && ms > 0 ? `${(ms / 1000).toFixed(2)}s` : null;
  }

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
    const seq = ++rankFetchSeq;
    const records = recordsRepo.load().data;
    const activeTrackDef = trackList.find((t) => t.id === rankingTrackId) ?? trackList[0];
    const trackObj = createTrack(activeTrackDef.id);

    // Toolbar: track selector + scope selector + online badge
    const toolbar = makeEl("div", "rk-toolbar");
    const trackGroup = makeEl("div", "rk-chip-group");
    for (const def of trackList) {
      const chip = makeEl(
        "button",
        `rk-chip${def.id === rankingTrackId ? " active" : ""}`,
        def.name.toUpperCase(),
      );
      chip.type = "button";
      chip.dataset.rankTrack = def.id;
      trackGroup.append(chip);
    }

    const rightControls = makeEl("div", "rk-chip-group");
    for (const [scope, label] of [
      ["weekly", "SEMANAL"],
      ["all", "GERAL"],
    ]) {
      const chip = makeEl("button", `rk-chip${rankingScope === scope ? " active" : ""}`, label);
      chip.type = "button";
      chip.dataset.rankScope = scope;
      rightControls.append(chip);
    }
    const sourcePill = makeEl("span", "rk-source-pill local");
    const sourceDot = makeEl("span", "rk-source-dot");
    const sourceText = makeEl("span", "", "CARREGANDO...");
    sourcePill.append(sourceDot, sourceText);
    rightControls.append(sourcePill);
    toolbar.append(trackGroup, rightControls);

    // Main 2-column layout
    const layout = makeEl("div", "rk-layout");
    const board = makeEl("div", "rk-board");
    board.append(makeEl("div", "rk-loading", "BUSCANDO TEMPOS VERIFICADOS..."));

    // Right sidebar (track card + PB + CTAs)
    const sideCard = makeEl("aside", "rk-side-card");
    sideCard.append(makeEl("div", "rk-side-stripe"));
    const sideBody = makeEl("div", "rk-side-body");

    const mapBox = makeEl("div", "rk-map-box");
    const mapCanvas = makeEl("canvas", "rk-map-canvas");
    mapCanvas.width = 320;
    mapCanvas.height = 140;
    mapBox.append(mapCanvas);

    const sideHead = makeEl("div");
    sideHead.append(
      makeEl("div", "rk-side-kicker", "TIME TRIAL · PRO · SEM ASSIST."),
      makeEl("div", "rk-side-title", activeTrackDef.name.toUpperCase()),
      makeEl(
        "div",
        "rk-side-sub",
        `${(trackObj.length / 1000).toFixed(2)} KM · 3 SETORES · 1 VOLTA LIMPA`,
      ),
    );

    const pbSeconds =
      rankingTrackId === activeTrackId && records.bestLapSeconds !== null
        ? records.bestLapSeconds
        : null;
    const pbText = pbSeconds !== null ? formatTime(pbSeconds * 1000) : "--:--.---";

    const statGrid = makeEl("div", "rk-stat-grid");
    const makeStat = (lbl, val) => {
      const box = makeEl("div", "rk-stat-box");
      box.append(makeEl("div", "rk-stat-lbl", lbl), makeEl("div", "rk-stat-val", val));
      return box;
    };
    const gapStatVal = makeEl("div", "rk-stat-val", "--");
    const gapBox = makeEl("div", "rk-stat-box");
    gapBox.append(makeEl("div", "rk-stat-lbl", "GAP P1"), gapStatVal);
    statGrid.append(makeStat("SEU PB", pbText), gapBox, makeStat("CORRIDAS", String(records.racesCompleted)));

    const ctaStack = makeEl("div", "rk-cta-stack");
    const playTtBtn = makeEl("button", "rk-cta-btn", `CORRER TIME TRIAL · ${activeTrackDef.name.toUpperCase()}`);
    playTtBtn.type = "button";
    playTtBtn.dataset.rankAction = "timetrial";
    const copyBoardBtn = makeEl("button", "rk-cta-btn secondary", "COPIAR LINK DO JOGO");
    copyBoardBtn.type = "button";
    copyBoardBtn.dataset.rankAction = "copy-game";
    ctaStack.append(playTtBtn, copyBoardBtn);

    const note = makeEl(
      "div",
      "rk-note",
      "Todo tempo enviado é re-simulado no servidor. Ao concluir sua volta, você ganha um link de desafio com seu Ghost para mandar aos amigos.",
    );

    sideBody.append(mapBox, sideHead, statGrid, ctaStack, note);
    sideCard.append(sideBody);
    layout.append(board, sideCard);
    subBodyEl.replaceChildren(toolbar, layout);
    drawRankingMap(mapCanvas, trackObj);

    let entries = [];
    let isRemote = false;
    let weekLabel = "";
    if (remoteRankingClient?.isConfigured?.()) {
      const res = await remoteRankingClient.fetchLeaderboard({
        trackId: rankingTrackId,
        scope: rankingScope,
        limit: 20,
      });
      if (seq !== rankFetchSeq) return;
      if (res.ok && Array.isArray(res.data?.entries)) {
        entries = res.data.entries;
        isRemote = true;
        weekLabel = res.data.weekKey || "";
      }
    }
    if (!isRemote && rankingRepo) {
      entries = await rankingRepo.fetchAll();
      if (seq !== rankFetchSeq) return;
    }

    // Update weekly chip label & source pill
    const weeklyChip = toolbar.querySelector('[data-rank-scope="weekly"]');
    if (weeklyChip && weekLabel) weeklyChip.textContent = `SEMANA ${weekLabel}`;
    sourcePill.className = `rk-source-pill${isRemote ? "" : " local"}`;
    sourceText.textContent = isRemote ? "ONLINE · VERIFICADO" : "LOCAL · OFFLINE";

    board.replaceChildren();

    if (entries.length === 0) {
      const empty = makeEl("div", "rk-empty-card");
      empty.append(
        makeEl("div", "rk-empty-title", "PISTA LIVRE — SEJA O P1"),
        makeEl(
          "div",
          "rk-empty-sub",
          `Ainda não há voltas verificadas em ${activeTrackDef.name}. Marque o primeiro tempo e desafie seus amigos com seu Ghost!`,
        ),
      );
      const cta = makeEl("button", "rk-cta-btn", "MARCAR PRIMEIRO TEMPO");
      cta.type = "button";
      cta.style.maxWidth = "280px";
      cta.dataset.rankAction = "timetrial";
      empty.append(cta);
      board.append(empty);
      return;
    }

    const leader = entries[0];
    const leaderTeam = TEAMS.find((t) => t.id === leader.teamId) ?? TEAMS[0];
    const leaderColor = hexToCss(leaderTeam.primary);

    if (pbSeconds !== null && Number.isFinite(leader.time)) {
      const deltaMs = Math.round(pbSeconds * 1000) - leader.time;
      if (deltaMs <= 0) gapStatVal.textContent = "LÍDER";
      else gapStatVal.textContent = `+${(deltaMs / 1000).toFixed(2)}s`;
    }

    // P1 Leader spotlight card
    const leaderCard = makeEl("div", "rk-leader-card");
    const stripe = makeEl("div", "rk-leader-stripe");
    stripe.style.background = leaderColor;
    leaderCard.style.borderColor = "var(--rrt4-gold)";
    const leaderPos = makeEl("div", "rk-leader-pos", "P1");
    const leaderInfo = makeEl("div", "rk-leader-info");
    leaderInfo.append(
      makeEl(
        "div",
        "rk-leader-kicker",
        rankingScope === "weekly" && weekLabel
          ? `RECORDE DA SEMANA · ${weekLabel}`
          : "RECORDE DA PISTA",
      ),
      makeEl("div", "rk-leader-name", sanitizePilot(leader.name)),
    );
    const metaRow = makeEl("div", "rk-leader-meta");
    metaRow.append(makeEl("span", "", `#${leaderTeam.number} ${leaderTeam.name.toUpperCase()}`));
    for (const [lbl, ms] of [
      ["S1", leader.s1Ms],
      ["S2", leader.s2Ms],
      ["S3", leader.s3Ms],
    ]) {
      const sTxt = formatSectorShort(ms);
      if (sTxt) metaRow.append(makeEl("span", "rk-sector-pill", `${lbl} ${sTxt}`));
    }
    if (leader.date) metaRow.append(makeEl("span", "", leader.date));
    leaderInfo.append(metaRow);

    const leaderRight = makeEl("div", "rk-leader-right");
    leaderRight.append(makeEl("div", "rk-leader-time", formatTime(leader.time)));
    if (isRemote && leader.id) {
      const pair = makeEl("div", "rk-btn-pair");
      if (onChallengeGhost) {
        const gBtn = makeEl("button", "rk-mini-btn", "CORRER vs GHOST");
        gBtn.type = "button";
        gBtn.dataset.ghostId = String(leader.id);
        pair.append(gBtn);
      }
      const cBtn = makeEl("button", "rk-mini-btn secondary", "COPIAR DESAFIO");
      cBtn.type = "button";
      cBtn.dataset.copyChallenge = String(leader.id);
      cBtn.dataset.copyTrack = activeTrackDef.id;
      pair.append(cBtn);
      leaderRight.append(pair);
    }
    leaderCard.append(stripe, leaderPos, leaderInfo, leaderRight);
    board.append(leaderCard);

    // Table header + rows P2..P20 (plus inviting open slots up to P5)
    const tableHead = makeEl("div", "rk-table-head");
    tableHead.append(
      makeEl("span", "", "POS"),
      makeEl("span", "", "PILOTO / EQUIPE"),
      makeEl("span", "", "TEMPO"),
      makeEl("span", "rk-head-gap", "GAP"),
      makeEl("span", "", ""),
    );
    tableHead.children[2].style.textAlign = "right";
    tableHead.children[3].style.textAlign = "right";
    board.append(tableHead);

    const rowsEl = makeEl("div", "rk-rows");
    const rest = entries.slice(1, 20);
    for (const [i, e] of rest.entries()) {
      const rank = i + 2;
      const team = TEAMS.find((t) => t.id === e.teamId) ?? TEAMS[0];
      const row = makeEl("div", `rk-row${rank <= 3 ? " is-podium" : ""}`);
      row.style.borderLeftColor = hexToCss(team.primary);

      const pilot = makeEl("div", "rk-pilot");
      pilot.append(makeEl("div", "rk-pilot-name", sanitizePilot(e.name)));
      const subParts = [`#${team.number} ${team.name.toUpperCase()}`];
      const s1 = formatSectorShort(e.s1Ms);
      const s2 = formatSectorShort(e.s2Ms);
      const s3 = formatSectorShort(e.s3Ms);
      if (s1 && s2 && s3) subParts.push(`${s1} · ${s2} · ${s3}`);
      pilot.append(makeEl("div", "rk-pilot-sub", subParts.join("  ·  ")));

      const gapMs = Math.max(0, e.time - leader.time);
      const actionCell = makeEl("div", "rk-action-cell");
      if (isRemote && e.id && onChallengeGhost) {
        const gBtn = makeEl("button", "rk-mini-btn secondary", "GHOST");
        gBtn.type = "button";
        gBtn.dataset.ghostId = String(e.id);
        actionCell.append(gBtn);
      }

      row.append(
        makeEl("span", "rk-pos", String(rank).padStart(2, "0")),
        pilot,
        makeEl("span", "rk-time", formatTime(e.time)),
        makeEl("span", "rk-gap", `+${(gapMs / 1000).toFixed(3)}`),
        actionCell,
      );
      rowsEl.append(row);
    }

    // Show open grid slots up to P5 so early small boards still look alive & inviting
    const filledCount = entries.length;
    for (let slot = filledCount + 1; slot <= 5; slot++) {
      const row = makeEl("div", "rk-row is-slot");
      const pilot = makeEl("div", "rk-pilot");
      pilot.append(
        makeEl("div", "rk-pilot-name", "VAGA ABERTA"),
        makeEl("div", "rk-pilot-sub", "Entre no Top 5 com uma volta limpa"),
      );
      const actionCell = makeEl("div", "rk-action-cell");
      const goBtn = makeEl("button", "rk-mini-btn secondary", "CORRER");
      goBtn.type = "button";
      goBtn.dataset.rankAction = "timetrial";
      actionCell.append(goBtn);
      row.append(
        makeEl("span", "rk-pos", String(slot).padStart(2, "0")),
        pilot,
        makeEl("span", "rk-time", "--:--.---"),
        makeEl("span", "rk-gap", "--"),
        actionCell,
      );
      rowsEl.append(row);
    }

    board.append(rowsEl);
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
          <span class="rrt4-opt-arrow" aria-hidden="true">↗</span>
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
    const trackChip = e.target.closest("[data-rank-track]");
    if (trackChip) {
      rankingTrackId = trackChip.dataset.rankTrack;
      renderRankingSubpanel();
      return;
    }
    const scopeBtn = e.target.closest("[data-rank-scope]");
    if (scopeBtn) {
      rankingScope = scopeBtn.dataset.rankScope === "all" ? "all" : "weekly";
      renderRankingSubpanel();
      return;
    }
    const copyChallengeBtn = e.target.closest("[data-copy-challenge]");
    if (copyChallengeBtn && globalThis.window) {
      const url = new URL(globalThis.window.location.href);
      url.searchParams.set("challenge", copyChallengeBtn.dataset.copyChallenge);
      url.searchParams.set("track", copyChallengeBtn.dataset.copyTrack || rankingTrackId);
      const prev = copyChallengeBtn.textContent;
      globalThis.navigator?.clipboard?.writeText(url.toString()).catch(() => {});
      copyChallengeBtn.textContent = "LINK COPIADO!";
      setTimeout(() => {
        copyChallengeBtn.textContent = prev;
      }, 1500);
      return;
    }
    const rankActionBtn = e.target.closest("[data-rank-action]");
    if (rankActionBtn) {
      const act = rankActionBtn.dataset.rankAction;
      if (act === "timetrial") {
        if (rankingTrackId !== activeTrackId) {
          activeTrackId = rankingTrackId;
          onSelectTrack?.(rankingTrackId);
        }
        closeSubpanel();
        (onStartTimeTrial ?? onStartRace)?.();
      } else if (act === "copy-game" && globalThis.window) {
        const url = new URL(globalThis.window.location.href);
        url.search = "";
        url.searchParams.set("track", rankingTrackId);
        const prev = rankActionBtn.textContent;
        globalThis.navigator?.clipboard?.writeText(url.toString()).catch(() => {});
        rankActionBtn.textContent = "LINK COPIADO!";
        setTimeout(() => {
          rankActionBtn.textContent = prev;
        }, 1500);
      }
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
    rankingTrackId = nextTrack.id;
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
