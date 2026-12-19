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

    // Flat RRT4 key bar: tracks on left, scope on right (zero SaaS pills/dots)
    const bar = makeEl("div", "rk-bar");
    const trackTabs = makeEl("div", "rk-tabs");
    for (const def of trackList) {
      const shortName = def.name.replace(/^Circuito\s+/i, "").toUpperCase();
      const key = makeEl("button", `rk-key${def.id === rankingTrackId ? " active" : ""}`, shortName);
      key.type = "button";
      key.dataset.rankTrack = def.id;
      trackTabs.append(key);
    }

    const scopeTabs = makeEl("div", "rk-tabs");
    for (const [scope, label] of [
      ["weekly", "WEEK"],
      ["all", "ALL"],
    ]) {
      const key = makeEl("button", `rk-key${rankingScope === scope ? " active" : ""}`, label);
      key.type = "button";
      key.dataset.rankScope = scope;
      scopeTabs.append(key);
    }
    const modeTag = makeEl("span", "rk-mode-tag", "...");
    scopeTabs.append(modeTag);
    bar.append(trackTabs, scopeTabs);

    const grid = makeEl("div", "rk-grid");

    // Left: classic 10-row arcade timing sheet
    const sheet = makeEl("div", "rk-sheet");
    const head = makeEl("div", "rk-head");
    const hTime = makeEl("span", "", "TIME");
    hTime.style.textAlign = "right";
    const hGap = makeEl("span", "rk-head-gap", "GAP");
    hGap.style.textAlign = "right";
    head.append(
      makeEl("span", "", "NO."),
      makeEl("span", "", "DRIVER"),
      makeEl("span", "rk-head-sec", "S1 / S2 / S3"),
      hTime,
      hGap,
      makeEl("span", "", ""),
    );
    sheet.append(head);

    const bodyRows = makeEl("div");
    const renderSheetRows = (entries, isRemote) => {
      bodyRows.replaceChildren();
      const leaderTime = entries[0]?.time ?? null;
      const totalRows = Math.max(10, Math.min(20, entries.length));

      for (let i = 0; i < totalRows; i++) {
        const rank = i + 1;
        const entry = entries[i] ?? null;
        const isFirst = Boolean(entry && rank === 1);
        const row = makeEl("div", `rk-line${isFirst ? " is-first" : !entry ? " is-empty" : ""}`);

        const posEl = makeEl("span", "rk-num", String(rank).padStart(2, "0"));
        const driverEl = makeEl("span", "rk-driver");
        const secEl = makeEl("span", "rk-sectors");
        const timeEl = makeEl("span", "rk-time");
        const gapEl = makeEl("span", "rk-gap");
        const actsEl = makeEl("span", "rk-acts");

        if (entry) {
          const team = TEAMS.find((t) => t.id === entry.teamId) ?? TEAMS[0];
          const swatch = makeEl("span", "rk-swatch");
          swatch.style.background = hexToCss(team.primary);
          driverEl.append(swatch, makeEl("span", "rk-driver-name", sanitizePilot(entry.name)));

          const s1 = formatSectorShort(entry.s1Ms);
          const s2 = formatSectorShort(entry.s2Ms);
          const s3 = formatSectorShort(entry.s3Ms);
          secEl.textContent = s1 && s2 && s3 ? `${s1} ${s2} ${s3}` : "-- -- --";

          timeEl.textContent = formatTime(entry.time);
          gapEl.textContent =
            rank === 1 ? "TOP" : `+${((entry.time - leaderTime) / 1000).toFixed(3)}`;

          if (isRemote && entry.id && onChallengeGhost) {
            const gBtn = makeEl("button", "rk-act", "GHOST");
            gBtn.type = "button";
            gBtn.dataset.ghostId = String(entry.id);
            actsEl.append(gBtn);
          }
          if (isRemote && entry.id && rank === 1) {
            const lBtn = makeEl("button", "rk-act alt", "LINK");
            lBtn.type = "button";
            lBtn.dataset.copyChallenge = String(entry.id);
            lBtn.dataset.copyTrack = activeTrackDef.id;
            actsEl.append(lBtn);
          }
        } else {
          driverEl.append(makeEl("span", "rk-driver-name", "--------"));
          secEl.textContent = "-- -- --";
          timeEl.textContent = "--:--.---";
          gapEl.textContent = "---";
        }

        row.append(posEl, driverEl, secEl, timeEl, gapEl, actsEl);
        bodyRows.append(row);
      }
    };

    renderSheetRows([], false);
    sheet.append(bodyRows);

    // Right: RRT4 flat track sheet (same family as 01 / EQUIPE detail card)
    const spec = makeEl("aside", "rk-spec");
    const mapWrap = makeEl("div", "rk-map-wrap");
    const mapCanvas = makeEl("canvas", "rk-map");
    mapCanvas.width = 320;
    mapCanvas.height = 140;
    mapWrap.append(mapCanvas);

    const specBody = makeEl("div", "rk-spec-body");
    const pbSeconds =
      rankingTrackId === activeTrackId && records.bestLapSeconds !== null
        ? records.bestLapSeconds
        : null;
    const pbVal = makeEl("span", "", pbSeconds !== null ? formatTime(pbSeconds * 1000) : "--:--.---");
    const gapVal = makeEl("span", "", "---");

    const kv = makeEl("div", "rk-kv");
    const addKv = (k, valNode) => {
      const r = makeEl("div", "rk-kv-row");
      r.append(makeEl("span", "", k), valNode);
      kv.append(r);
    };
    addKv("BEST", pbVal);
    addKv("GAP", gapVal);
    addKv("RACES", makeEl("span", "", String(records.racesCompleted).padStart(2, "0")));

    const launchBtn = makeEl("button", "rk-launch");
    launchBtn.type = "button";
    launchBtn.dataset.rankAction = "timetrial";
    const lCap = makeEl("span", "rk-launch-cap");
    lCap.append(makeEl("span", "rk-launch-dot"));
    launchBtn.append(makeEl("span", "rk-launch-label", "TIME TRIAL"), lCap);

    const copyBtn = makeEl("button", "rk-link-btn", "COPIAR LINK");
    copyBtn.type = "button";
    copyBtn.dataset.rankAction = "copy-game";

    specBody.append(
      makeEl("div", "rk-spec-title", activeTrackDef.name.toUpperCase()),
      makeEl("div", "rk-spec-meta", `${(trackObj.length / 1000).toFixed(2)} KM / 3 SEC / 1 LAP`),
      kv,
      launchBtn,
      copyBtn,
    );
    spec.append(mapWrap, specBody);

    grid.append(sheet, spec);
    subBodyEl.replaceChildren(bar, grid);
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

    modeTag.textContent = isRemote ? (rankingScope === "weekly" && weekLabel ? weekLabel : "GLOBAL") : "LOCAL";
    if (entries.length > 0 && pbSeconds !== null && Number.isFinite(entries[0].time)) {
      const dMs = Math.round(pbSeconds * 1000) - entries[0].time;
      gapVal.textContent = dMs <= 0 ? "0.000" : `+${(dMs / 1000).toFixed(3)}`;
    }
    renderSheetRows(entries, isRemote);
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
