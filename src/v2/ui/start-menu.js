import { buildGameLink } from "../config/community.js";
import { getDailyChallenge } from "../config/daily.js";
import { formatTime, hexToCss } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";
import { t } from "../i18n/index.js";
import { createTrack, listTrackDefinitions } from "../tracks/index.js";
import { createTrackMinimap } from "./minimap.js";
import { renderMedalProgress } from "./medals.js";

const DISPLAY_TEAMS = [...TEAMS].sort(
  (first, second) => Number(first.number) - Number(second.number),
);

function teamImageUrl(teamId) {
  return `${import.meta.env.BASE_URL}result-cars/${teamId}.webp`;
}

function teamUiColor(team) {
  const readable = [team.accent, team.primary, team.secondary].find((color) => {
    const red = (color >> 16) & 0xff;
    const green = (color >> 8) & 0xff;
    const blue = color & 0xff;
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue >= 156;
  });
  return hexToCss(readable ?? 0xf3eedc);
}

export function createStartMenu({
  track: initialTrack,
  initialTeamId,
  settings,
  recordsRepo,
  onStartDaily,
  remoteRankingClient = null,
  onStartRace,
  onStartTimeTrial,
  onStartPractice,
  onStartTutorial,
  onChallengeGhost,
  onMenuSound,
  onMenuHover,
  onSelectTeam,
  onSelectTrack,
  onToggleMute,
  onToggleMusic,
  onToggleCamera,
  onCycleTouchControls,
  onToggleSteeringMode,
  onCycleTiltSensitivity,
  onToggleDifficulty,
  onToggleDebug,
  canDisableAutoPublish,
  onDisableAutoPublish,
}) {
  const trackList = listTrackDefinitions();
  const rootEl = document.getElementById("start-overlay");
  const showcaseEl = document.getElementById("menu-showcase");
  const bgNumEl = document.getElementById("menu-bg-num");
  const teamLabelEl = document.getElementById("menu-team-label");
  const soundBtn = document.getElementById("menu-sound");
  const challengeStatus = document.getElementById("menu-challenge-status");
  const trackNameEl = document.getElementById("menu-track-name");
  const medalEl = document.getElementById("menu-medals");
  const trackSubEl = document.getElementById("menu-track-sub");
  const btnCycleTrack = document.getElementById("btn-cycle-track");
  const subpanelEl = document.getElementById("menu-subpanel");
  const subTitleEl = document.getElementById("menu-sub-title");
  const subBodyEl = document.getElementById("menu-sub-body");
  const subTabEls = Array.from(document.querySelectorAll("[data-sub-tab]"));
  const SUB_ORDER = ["team", "ranking", "settings"];
  const backBtn = document.getElementById("btn-sub-back");
  const minimap = createTrackMinimap(document.getElementById("menu-minimap"), initialTrack);

  const mainNav = document.getElementById("menu-main");
  const raceNav = document.getElementById("menu-race-modes");
  const btnCorrer = document.getElementById("btn-menu-race");
  const btnTraining = document.getElementById("btn-menu-training");
  const btnDaily = document.getElementById("btn-menu-daily");
  const btnTrial = document.getElementById("btn-start-timetrial");
  const btnRaceBack = document.getElementById("btn-race-back");
  const btnEquipe = document.getElementById("btn-menu-team");
  const btnRanking = document.getElementById("btn-menu-ranking");
  const btnAjustes = document.getElementById("btn-menu-settings");
  const mainButtons = [
    btnCorrer,
    btnTrial,
    btnEquipe,
    btnRanking,
    btnAjustes,
    btnTraining,
    btnDaily,
    btnCycleTrack,
    soundBtn,
  ];
  const tutorialBtn = document.getElementById("btn-start-tutorial");
  const modes = new Map([
    [
      document.getElementById("btn-start-practice"),
      { summary: "menu.practiceSummary", start: onStartPractice },
    ],
  ]);
  const raceButtons = [...modes.keys(), tutorialBtn, btnRaceBack, btnCycleTrack].filter(Boolean);
  let menuButtons = mainButtons;
  let menuExit = null;
  let raceSummary = "menu.trackSummary";

  let mobileExpanded = false;

  let activeTeamId = initialTeamId;
  let activeTrackId = initialTrack?.id || trackList[0].id;
  let currentTrackLengthKm = initialTrack?.length
    ? (initialTrack.length / 1000).toFixed(2)
    : "1.95";
  let activeSubpanel = null;
  let teamShowcaseEl = null;
  let rankingScope = "weekly";
  let loadedDaily = null;
  let rankingTrackId = initialTrack?.id || trackList[0].id;
  let rankFetchSeq = 0;
  let menuFocusIdx = 0;
  let visible = true;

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
    ctx.arc(
      (s0.position?.x ?? s0.x) * scale + ox,
      (s0.position?.z ?? s0.z) * scale + oy,
      4.5,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
  }

  function syncTrackBadge() {
    const def = trackList.find((tDef) => tDef.id === activeTrackId) ?? trackList[0];
    trackNameEl.textContent = def.name;
    btnCycleTrack.setAttribute("aria-label", t("menu.track.change", { name: def.name }));
    syncRaceSummary();
    document.getElementById("menu-track-profile").textContent = def.profile;
    syncMedals();
  }

  function syncMedals() {
    renderMedalProgress(
      medalEl,
      activeTrackId,
      recordsRepo.getContextBestLap(activeTrackId, "time_trial"),
      "Contra o relógio · ",
    );
  }

  function syncRaceSummary() {
    trackSubEl.textContent = t(raceSummary, {
      cars: 6,
      laps: 3,
      km: currentTrackLengthKm,
    });
  }

  function setRaceMenuOpen(open, animate = false) {
    const incoming = open ? raceNav : mainNav;
    const outgoing = open ? mainNav : raceNav;
    outgoing.classList.remove("is-entering");
    incoming.classList.toggle("is-entering", animate);
    menuButtons = open ? raceButtons : mainButtons;
    mainNav.classList.toggle("hidden", open);
    raceNav.classList.toggle("hidden", !open);
    btnTraining.setAttribute("aria-expanded", String(open));
    menuFocusIdx = 0;
    raceSummary = "menu.trackSummary";
    syncMainFocus();
    if (visible) menuButtons[0].focus({ preventScroll: true });
  }

  async function transitionRaceMenu(open) {
    if (menuExit) return;
    onMenuSound?.(open ? "modes" : "back");

    const nav = open ? mainNav : raceNav;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    nav.classList.add("is-leaving");
    const exit = nav.animate(
      reduceMotion
        ? [{ opacity: 1 }, { opacity: 0.6 }]
        : [
            { opacity: 1, transform: "translateX(0)" },
            { opacity: 1, transform: "translateX(2px)", offset: 0.32 },
            { opacity: 0.12, transform: "translateX(-12px)" },
          ],
      { duration: reduceMotion ? 55 : 105, easing: "ease-in-out", fill: "forwards" },
    );
    menuExit = exit;
    await exit.finished.catch(() => {});
    if (menuExit !== exit) return;
    cancelMenuExit();
    setRaceMenuOpen(open, true);
  }

  function cancelMenuExit() {
    if (!menuExit) return;
    menuExit.cancel();
    menuExit = null;
    mainNav.classList.remove("is-leaving");
    raceNav.classList.remove("is-leaving");
  }

  function cycleTrack() {
    const idx = trackList.findIndex((tDef) => tDef.id === activeTrackId);
    const nextDef = trackList[(idx + 1) % trackList.length];
    onMenuSound?.("confirm");
    onSelectTrack(nextDef.id);
  }

  function syncSubTabs() {
    for (const el of subTabEls) {
      el.classList.toggle("active", el.dataset.subTab === activeSubpanel);
    }
  }

  function syncMainFocus() {
    if (menuButtons[menuFocusIdx]?.disabled) {
      menuFocusIdx = menuButtons.findIndex((button) => !button.disabled);
    }
    const mode = modes.get(menuButtons[menuFocusIdx]);
    if (mode) raceSummary = mode.summary;
    syncRaceSummary();
    menuButtons.forEach((btn, idx) => {
      btn.classList.toggle("kbd-focus", idx === menuFocusIdx);
    });
  }

  function syncTeamBadge() {
    const team = TEAMS.find((item) => item.id === activeTeamId) ?? TEAMS[0];
    const numStr = String(team.number).padStart(2, "0");
    if (teamLabelEl) teamLabelEl.textContent = `#${team.number}`;
    if (bgNumEl) bgNumEl.textContent = numStr;
    document.getElementById("menu-team-art").src = teamImageUrl(team.id);
  }

  function syncGraphicsActions() {
    const unavailable = document.body.dataset.graphicsState === "unavailable";
    for (const button of rootEl.querySelectorAll("[data-race-start]")) {
      button.disabled = unavailable || button.hasAttribute("data-awaiting-data");
    }
    syncMainFocus();
  }

  function closeSubpanel() {
    if (!activeSubpanel) return;
    activeSubpanel = null;
    teamShowcaseEl = null;
    syncSubTabs();
    rootEl?.classList.remove("subpanel-open");
    subpanelEl?.classList.remove("is-team-showroom");
    subpanelEl?.classList.add("hidden");
    if (visible) menuButtons[menuFocusIdx].focus({ preventScroll: true });
  }

  function buildSegmentedBar(label, ratio01, accentHex) {
    const total = 10;
    const lit = Math.max(2, Math.min(total, Math.round(ratio01 * total)));
    const row = makeEl("div", "tm-stat");
    row.append(makeEl("span", "tm-stat-label", label));
    const segs = makeEl("div", "tm-segs");
    for (let i = 0; i < total; i++) {
      const pip = makeEl("span", `tm-seg${i < lit ? " on" : ""}`);
      if (i < lit && accentHex) pip.style.background = accentHex;
      segs.append(pip);
    }
    row.append(segs);
    return row;
  }

  function renderTeamSubpanel() {
    subTitleEl.textContent = t("header.team");
    subpanelEl?.classList.add("is-team-showroom");
    const activeTeam = TEAMS.find((item) => item.id === activeTeamId) ?? TEAMS[0];
    const p = activeTeam.personality;
    const velRatio = Math.min(1, Math.max(0.18, ((p.topSpeedBias - 0.98) / 0.04) * 0.72 + 0.25));
    const brakeRatio = Math.min(1, Math.max(0.18, ((p.brakingSkill - 0.9) / 0.18) * 0.72 + 0.25));
    const aggRatio = p.aggression;
    const styleKey = `team.style.${p.style || "tactical"}`;
    const stratKey = `team.strategy.${p.ersStrategy || "balanced"}`;

    const grid = makeEl("div", "tm-grid");

    // Left: flat team plates (no checkboxes!)
    const list = makeEl("div", "tm-list");
    for (const item of DISPLAY_TEAMS) {
      const selected = item.id === activeTeamId;
      const btn = makeEl("button", `tm-item${selected ? " selected" : ""}`);
      btn.type = "button";
      btn.dataset.pickTeam = item.id;

      const stripe = makeEl("span", "tm-item-stripe");
      stripe.style.background = hexToCss(item.primary);
      const num = makeEl("span", "tm-item-num", String(item.number).padStart(2, "0"));
      const name = makeEl("span", "tm-item-name", item.name.toUpperCase());
      const cap = makeEl("span", "tm-item-cap");
      cap.append(makeEl("span", "tm-item-dot"));
      btn.append(stripe, num, name, cap);
      list.append(btn);
    }

    // Right: transparent 3D showroom cutout + segmented RRT4 spec strip
    const stage = makeEl("div", "tm-stage");
    const showcase = makeEl("div", "tm-showcase");
    showcase.id = "team-showcase";
    const halftone = makeEl("div", "rrt4-halftone");
    const watermark = makeEl("div", "tm-wm-num", String(activeTeam.number).padStart(2, "0"));
    const accentHex = teamUiColor(activeTeam);
    watermark.style.color = accentHex;
    const fallback = makeEl("div", "tm-fallback");
    const image = makeEl("img", "tm-fallback-image");
    image.src = teamImageUrl(activeTeam.id);
    image.alt = `Pintura da equipe ${activeTeam.name}`;
    image.loading = "lazy";
    fallback.append(image);
    showcase.append(halftone, watermark, fallback);
    teamShowcaseEl = showcase;

    const infoBar = makeEl("div", "tm-spec-bar");
    const infoLeft = makeEl("div", "tm-spec-head");
    const teamTitle = makeEl(
      "div",
      "tm-spec-title",
      `#${activeTeam.number} ${activeTeam.name.toUpperCase()}`,
    );
    const stratLine = makeEl("div", "tm-spec-sub", `Rival de IA · ${t(styleKey)} · ${t(stratKey)}`);
    infoLeft.append(
      teamTitle,
      stratLine,
      makeEl(
        "p",
        "tm-spec-sub",
        "A equipe muda a pintura e o perfil do rival. A física do carro do jogador é a mesma.",
      ),
    );

    const stats = makeEl("div", "tm-stats");
    stats.append(
      buildSegmentedBar(t("team.stat.speed"), velRatio, accentHex),
      buildSegmentedBar(t("team.stat.brake"), brakeRatio, accentHex),
      buildSegmentedBar(t("team.stat.aggression"), aggRatio, accentHex),
    );
    infoBar.append(infoLeft, stats);
    stage.append(showcase, infoBar);

    grid.append(list, stage);
    subBodyEl.replaceChildren(grid);
  }

  async function renderRankingSubpanel() {
    subTitleEl.textContent = t("header.ranking");
    subpanelEl?.classList.remove("is-team-showroom");
    teamShowcaseEl = null;

    const seq = ++rankFetchSeq;
    loadedDaily = null;
    const dailyScope = rankingScope === "daily";
    const dailyGuess = getDailyChallenge();
    const selectedTrackId = dailyScope ? dailyGuess.trackId : rankingTrackId;
    const scope = rankingScope;
    const records = recordsRepo.load().data;
    const activeTrackDef = trackList.find((item) => item.id === selectedTrackId) ?? trackList[0];
    const trackObj = createTrack(activeTrackDef.id);

    const bar = makeEl("div", "rk-bar");
    const trackTabs = makeEl("div", "rk-tabs");
    for (const def of dailyScope ? [] : trackList) {
      const shortName = def.name.replace(/^Circuito\s+/i, "").toUpperCase();
      const key = makeEl(
        "button",
        `rk-key${def.id === rankingTrackId ? " active" : ""}`,
        shortName,
      );
      key.type = "button";
      key.dataset.rankTrack = def.id;
      trackTabs.append(key);
    }

    const scopeTabs = makeEl("div", "rk-tabs");
    for (const [scope, label] of [
      ["weekly", t("rank.scope.weekly")],
      ["all", t("rank.scope.all")],
      ["daily", "HOJE"],
    ]) {
      const key = makeEl("button", `rk-key${rankingScope === scope ? " active" : ""}`, label);
      key.type = "button";
      key.dataset.rankScope = scope;
      scopeTabs.append(key);
    }
    const modeTag = makeEl("span", "rk-mode-tag", "...");
    const context = makeEl("div", "rk-context");
    context.append(makeEl("p", "rk-rules", "Contra o relógio · sem assistências"), modeTag);
    if (!dailyScope) bar.append(trackTabs);
    bar.append(scopeTabs, context);
    if (dailyScope) {
      bar.append(makeEl("p", "rk-rules", "Desafio diário · troca de pista à meia-noite UTC"));
    }

    const grid = makeEl("div", "rk-grid");

    const sheet = makeEl("div", "rk-sheet");
    const head = makeEl("div", "rk-head");
    const hTime = makeEl("span", "", t("rank.col.time"));
    hTime.style.textAlign = "right";
    const hGap = makeEl("span", "rk-head-gap", t("rank.col.gap"));
    hGap.style.textAlign = "right";
    head.append(
      makeEl("span", "", t("rank.col.pos")),
      makeEl("span", "", t("rank.col.driver")),
      makeEl("span", "rk-head-sec", t("rank.col.sectors")),
      hTime,
      hGap,
      makeEl("span", "", ""),
    );
    sheet.append(head);

    const bodyRows = makeEl("div");
    const renderSheetRows = (entries, emptyMessage) => {
      bodyRows.replaceChildren();
      const leaderTime = entries[0]?.time ?? null;
      if (!entries.length) bodyRows.append(makeEl("p", "rk-empty-note", emptyMessage));
      for (let i = 0; i < Math.min(20, entries.length); i++) {
        const rank = i + 1;
        const entry = entries[i];
        const row = makeEl("div", `rk-line${rank === 1 ? " is-first" : ""}`);

        const posEl = makeEl("span", "rk-num", String(rank).padStart(2, "0"));
        const driverEl = makeEl("span", "rk-driver");
        const secEl = makeEl("span", "rk-sectors");
        const timeEl = makeEl("span", "rk-time");
        const gapEl = makeEl("span", "rk-gap");
        const actsEl = makeEl("span", "rk-acts");

        const team = TEAMS.find((item) => item.id === entry.teamId) ?? TEAMS[0];
        const swatch = makeEl("span", "rk-swatch");
        swatch.style.background = hexToCss(team.primary);
        driverEl.append(swatch, makeEl("span", "rk-driver-name", sanitizePilot(entry.name)));

        const s1 = formatSectorShort(entry.s1Ms);
        const s2 = formatSectorShort(entry.s2Ms);
        const s3 = formatSectorShort(entry.s3Ms);
        secEl.textContent = s1 && s2 && s3 ? `${s1} ${s2} ${s3}` : "-- -- --";

        timeEl.textContent = formatTime(entry.time);
        gapEl.textContent =
          rank === 1 ? t("rank.top") : `+${((entry.time - leaderTime) / 1000).toFixed(3)}`;

        if (entry.id && onChallengeGhost) {
          const gBtn = makeEl("button", "rk-act", t("rank.ghost"));
          gBtn.type = "button";
          gBtn.dataset.ghostId = String(entry.id);
          gBtn.dataset.raceStart = "";
          actsEl.append(gBtn);
        }
        if (entry.id && rank === 1) {
          const lBtn = makeEl("button", "rk-act alt", t("rank.link"));
          lBtn.type = "button";
          lBtn.dataset.copyChallenge = String(entry.id);
          actsEl.append(lBtn);
        }
        row.append(posEl, driverEl, secEl, timeEl, gapEl, actsEl);
        bodyRows.append(row);
      }
    };

    renderSheetRows([], "Carregando tempos…");
    sheet.append(bodyRows);

    const spec = makeEl("aside", "rk-spec");
    const mapWrap = makeEl("div", "rk-map-wrap");
    const mapCanvas = makeEl("canvas", "rk-map");
    mapCanvas.width = 320;
    mapCanvas.height = 140;
    mapWrap.append(mapCanvas);

    const specBody = makeEl("div", "rk-spec-body");
    const pbVal = makeEl("span", "", "—");
    const leaderVal = makeEl("span", "", "—");
    const gapVal = makeEl("span", "", "—");

    const kv = makeEl("div", "rk-kv");
    const addKv = (k, valNode) => {
      const r = makeEl("div", "rk-kv-row");
      r.append(makeEl("span", "", k), valNode);
      kv.append(r);
    };
    addKv("Seu recorde local nesta pista", pbVal);
    addKv(
      dailyScope ? "Líder de hoje" : scope === "weekly" ? "Líder da semana" : "Líder geral",
      leaderVal,
    );
    if (!dailyScope) addKv("Diferença para o líder", gapVal);
    addKv(t("rank.races"), makeEl("span", "", String(records.racesCompleted).padStart(2, "0")));

    const launchBtn = makeEl("button", "rk-launch");
    launchBtn.type = "button";
    launchBtn.dataset.rankAction = dailyScope ? "daily" : "timetrial";
    launchBtn.dataset.raceStart = "";
    launchBtn.toggleAttribute("data-awaiting-data", dailyScope);
    const lCap = makeEl("span", "rk-launch-cap");
    lCap.append(makeEl("span", "rk-launch-dot"));
    launchBtn.append(
      makeEl("span", "rk-launch-label", dailyScope ? "Correr hoje" : t("rank.startTimeTrial")),
      lCap,
    );

    const copyBtn = makeEl("button", "rk-link-btn", t("rank.copyLink"));
    copyBtn.type = "button";
    copyBtn.dataset.rankAction = "copy-game";
    copyBtn.hidden = dailyScope;

    const specTitle = makeEl("div", "rk-spec-title", activeTrackDef.name.toUpperCase());
    const specMeta = makeEl("div", "rk-spec-meta");
    function updateSpec(track) {
      specTitle.textContent = track.name.toUpperCase();
      specMeta.textContent = `${(track.length / 1000).toFixed(2)} km · ${track.profile}`;
      const seconds = recordsRepo.getContextBestLap(track.id, "time_trial");
      pbVal.textContent = seconds === null ? "—" : formatTime(seconds * 1000);
      drawRankingMap(mapCanvas, track);
      return seconds;
    }
    const dailyNotice = makeEl("p", "rk-daily-notice");
    dailyNotice.hidden = true;
    specBody.append(specTitle, specMeta, kv, launchBtn, dailyNotice, copyBtn);
    spec.append(mapWrap, specBody);

    grid.append(sheet, spec);
    subBodyEl.replaceChildren(bar, grid);
    syncGraphicsActions();
    let pbSeconds = updateSpec(trackObj);

    const response = await remoteRankingClient?.fetchLeaderboard({
      trackId: selectedTrackId,
      scope,
      limit: 20,
    });
    if (seq !== rankFetchSeq || activeSubpanel !== "ranking") return;
    const data = response?.data;
    const boardAvailable = response?.ok && data?.scope === scope && Array.isArray(data.entries);
    const dailyAvailable = dailyScope && boardAvailable && data.dailyDate;
    if (dailyScope) {
      const daily = dailyAvailable
        ? { trackId: data.trackId, date: data.dailyDate }
        : getDailyChallenge();
      loadedDaily = { ...daily, local: !dailyAvailable };
      launchBtn.removeAttribute("data-awaiting-data");
      launchBtn.querySelector(".rk-launch-label").textContent = dailyAvailable
        ? "CORRER HOJE"
        : "CORRER VOLTA LOCAL";
      if (!dailyAvailable) {
        dailyNotice.hidden = false;
        dailyNotice.textContent =
          "O tempo fica no aparelho enquanto o placar diário estiver indisponível.";
      }
      pbSeconds = updateSpec(daily.trackId === trackObj.id ? trackObj : createTrack(daily.trackId));
      syncGraphicsActions();
    }

    if (!boardAvailable || (dailyScope && !dailyAvailable)) {
      modeTag.textContent = dailyScope ? "VOLTA LOCAL" : "INDISPONÍVEL";
      renderSheetRows(
        [],
        dailyScope ? "Placar diário indisponível." : "Ranking online indisponível.",
      );
      return;
    }
    modeTag.textContent = dailyScope
      ? data.dailyDate
      : scope === "weekly"
        ? data.weekKey
        : t("rank.global");
    const leader = data.entries[0]?.time;
    if (Number.isFinite(leader)) {
      leaderVal.textContent = formatTime(leader);
      if (!dailyScope && pbSeconds !== null) {
        const difference = Math.round(pbSeconds * 1000) - leader;
        gapVal.textContent = `${difference > 0 ? "+" : ""}${(difference / 1000).toFixed(3)} s`;
      }
    }
    renderSheetRows(data.entries, "Ainda não há tempos publicados.");
    syncGraphicsActions();
  }

  function buildHardwareOptionRow({ id, label, value, isAccent = false }) {
    const row = makeEl("button", "hw-row");
    row.type = "button";
    row.id = id;
    const lbl = makeEl("span", "hw-label", label);
    const dial = makeEl("span", `hw-dial${isAccent ? " accent" : ""}`);
    dial.append(
      makeEl("span", "hw-arrow", "‹"),
      makeEl("span", "hw-value", value),
      makeEl("span", "hw-arrow", "›"),
    );
    row.append(lbl, dial);
    return row;
  }

  function renderSettingsSubpanel() {
    subTitleEl.textContent = t("header.settings");
    subpanelEl?.classList.remove("is-team-showroom");
    teamShowcaseEl = null;

    const touchMode = settings.touchControls || "auto";
    const steeringMode = settings.steeringMode || "tilt";
    const tiltSensitivity = settings.tiltSensitivity || "medium";
    const diffMode = settings.difficulty || "easy";
    const diffLabel =
      diffMode === "pro"
        ? t("settings.diff.pro")
        : diffMode === "guided"
          ? t("settings.diff.guided")
          : t("settings.diff.easy");
    const focusedId = subBodyEl.contains(document.activeElement) ? document.activeElement.id : "";

    const split = makeEl("div", "cfg-grid");

    // Left: 90s stereo/arcade hardware selectors (`‹ VALUE ›`, zero fake checkboxes!)
    const stack = makeEl("div", "hw-stack");
    stack.append(
      buildHardwareOptionRow({
        id: "sub-toggle-mute",
        label: t("settings.audio"),
        value: settings.muted ? t("settings.off") : t("settings.on"),
        isAccent: !settings.muted,
      }),
      buildHardwareOptionRow({
        id: "sub-toggle-music",
        label: t("settings.music"),
        value: settings.musicEnabled !== false ? t("settings.on") : t("settings.off"),
        isAccent: settings.musicEnabled !== false,
      }),
      buildHardwareOptionRow({
        id: "sub-toggle-cam",
        label: t("settings.camera"),
        value: settings.cameraMode === "hood" ? t("settings.cam.hood") : t("settings.cam.chase"),
      }),
      buildHardwareOptionRow({
        id: "sub-toggle-difficulty",
        label: t("settings.difficulty"),
        value: diffLabel,
        isAccent: diffMode === "pro",
      }),
    );

    stack.append(
      buildHardwareOptionRow({
        id: "sub-toggle-debug",
        label: "MOSTRAR FPS",
        value: settings.showFps ? "LIGADO" : "DESLIGADO",
        isAccent: settings.showFps,
      }),
    );
    if (canDisableAutoPublish?.()) {
      stack.append(
        buildHardwareOptionRow({
          id: "sub-disable-auto-publish",
          label: "PUBLICAR RECORDES NO RANKING",
          value: "Desativar",
        }),
      );
    }

    const mobile = makeEl("button", "hw-row hw-mobile");
    mobile.id = "sub-mobile";
    mobile.type = "button";
    mobile.setAttribute("aria-expanded", String(mobileExpanded));
    mobile.setAttribute("aria-controls", "mobile-options");
    const symbol = makeEl("span", "hw-ext", mobileExpanded ? "−" : "+");
    symbol.setAttribute("aria-hidden", "true");
    mobile.append(makeEl("span", "hw-label", t("settings.mobile")), symbol);
    const options = makeEl("div", "hw-options");
    options.id = "mobile-options";
    options.hidden = !mobileExpanded;
    if (mobileExpanded) {
      options.append(
        buildHardwareOptionRow({
          id: "sub-toggle-touch",
          label: t("settings.touch"),
          value: t("settings.touch." + touchMode),
        }),
      );
      if (touchMode !== "off") {
        options.append(
          buildHardwareOptionRow({
            id: "sub-toggle-steering",
            label: t("settings.steering"),
            value: t("settings.steer." + steeringMode),
          }),
        );
        if (steeringMode === "tilt") {
          options.append(
            buildHardwareOptionRow({
              id: "sub-cycle-tilt-sens",
              label: t("settings.tiltSens"),
              value: t("settings.tilt." + tiltSensitivity),
              isAccent: tiltSensitivity !== "medium",
            }),
          );
        }
        options.append(makeEl("p", "cfg-manual-tip", t("settings.steerHelp." + steeringMode)));
      }
    }
    stack.append(mobile, options);
    stack.append(
      makeEl(
        "p",
        "cfg-manual-tip",
        "A assistência vale para Corrida e Treino. Contra o relógio e Desafio diário usam as mesmas regras sem assistência.",
      ),
    );
    if (onStartTutorial) {
      const tutorial = makeEl("button", "hw-row hw-action", "INICIAR TUTORIAL DE PILOTAGEM");
      tutorial.id = "sub-tutorial";
      tutorial.type = "button";
      tutorial.dataset.raceStart = "";
      stack.append(tutorial);
    }

    const classicLink = makeEl("a", "cfg-classic");
    classicLink.href = "../play/";
    const extWrap = makeEl("span", "hw-ext");
    const extSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    extSvg.setAttribute("class", "ui-icon");
    extSvg.setAttribute("viewBox", "0 0 12 12");
    extSvg.setAttribute("aria-hidden", "true");
    const extPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    extPath.setAttribute("d", "M3 9L9 3M4.5 3H9v4.5");
    extPath.setAttribute("fill", "none");
    extPath.setAttribute("stroke", "currentColor");
    extPath.setAttribute("stroke-width", "1.7");
    extPath.setAttribute("stroke-linecap", "square");
    extSvg.appendChild(extPath);
    extWrap.appendChild(extSvg);
    classicLink.append(makeEl("span", "hw-label", t("settings.classic2d")), extWrap);

    // Right: dry PS1 manual key chart (zero paragraphs / zero AI blurbs)
    const manual = makeEl("aside", "cfg-manual");
    manual.append(makeEl("div", "cfg-manual-title", t("settings.controlsTitle")));
    const keyRows = [
      ["A / D · ← / →", t("settings.ctrl.steer")],
      ["S / ↓", t("settings.ctrl.brake")],
      ["ESPAÇO / ↑", t("settings.ctrl.ers")],
      ["X / Z", "X PARA RETA · Z PARA CURVA"],
      ["E / SHIFT", "ALTERNAR ENTRE X E Z"],
      ["C", t("settings.ctrl.camera")],
      ["M", t("settings.ctrl.mute")],
      ["R", t("settings.ctrl.reset")],
      ["ESC", t("settings.ctrl.pause")],
    ];
    for (const [keys, action] of keyRows) {
      const r = makeEl("div", "cfg-key-row");
      r.append(makeEl("kbd", "cfg-kbd", keys), makeEl("span", "cfg-key-act", action));
      manual.append(r);
    }
    const reference = makeEl("div", "cfg-reference");
    reference.append(manual, classicLink);
    split.append(stack, reference);
    subBodyEl.replaceChildren(split);
    syncGraphicsActions();
    if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
  }

  function openSubpanel(kind) {
    activeSubpanel = kind;
    syncSubTabs();
    mobileExpanded = kind === "settings" && window.matchMedia("(pointer: coarse)").matches;
    menuFocusIdx = mainButtons.indexOf(
      { team: btnEquipe, ranking: btnRanking, settings: btnAjustes }[kind],
    );
    syncMainFocus();
    rootEl?.classList.add("subpanel-open");
    subpanelEl?.classList.remove("hidden");
    if (kind === "team") renderTeamSubpanel();
    else if (kind === "ranking") renderRankingSubpanel();
    else if (kind === "settings") renderSettingsSubpanel();
    const firstOpt =
      subBodyEl?.querySelector(".tm-item.selected") ?? subBodyEl?.querySelector("button, a");
    subBodyEl.parentElement.scrollTop = 0;
    firstOpt?.focus?.({ preventScroll: true });
  }

  function onSubTabClick(e) {
    const kind = e.currentTarget?.dataset?.subTab;
    if (kind && SUB_ORDER.includes(kind)) {
      onMenuSound?.("tab");
      openSubpanel(kind);
    }
  }

  function onMenuKeyDown(e) {
    if (!visible) return;
    if (menuExit) {
      e.preventDefault();
      if (e.code === "Escape") cancelMenuExit();
      return;
    }
    if (activeSubpanel) {
      if (e.code === "Escape") {
        e.preventDefault();
        onMenuSound?.("back");
        closeSubpanel();
        return;
      }
      if (e.code === "ArrowRight" || e.code === "ArrowLeft") {
        e.preventDefault();
        onMenuSound?.("tab");
        const cur = SUB_ORDER.indexOf(activeSubpanel);
        const dir = e.code === "ArrowRight" ? 1 : -1;
        openSubpanel(SUB_ORDER[(cur + dir + SUB_ORDER.length) % SUB_ORDER.length]);
        return;
      }
      if (e.code === "Space" && subpanelEl.contains(document.activeElement)) {
        e.preventDefault();
        if (!e.repeat) document.activeElement.click();
        return;
      }
      if (e.code === "ArrowDown" || e.code === "ArrowUp") {
        const opts = Array.from(
          subBodyEl?.querySelectorAll("button:not(:disabled), a:not([hidden])") ?? [],
        );
        if (opts.length === 0) return;
        e.preventDefault();
        onMenuSound?.("move");
        const curIdx = Math.max(0, opts.indexOf(document.activeElement));
        const nextIdx = (curIdx + (e.code === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
        const nextEl = opts[nextIdx];
        nextEl.focus();
        onMenuHover?.({
          id: nextEl.id || "",
          teamId: nextEl.dataset?.pickTeam || "",
          index: nextIdx,
        });
      }
      return;
    }

    if (e.code === "Escape" && menuButtons === raceButtons) {
      e.preventDefault();
      onRaceBack();
      return;
    }

    if (rootEl.contains(document.activeElement) && !menuButtons.includes(document.activeElement)) {
      return;
    }

    const down = e.code === "ArrowDown" || e.code === "KeyS";
    const up = e.code === "ArrowUp" || e.code === "KeyW";
    if (down || up) {
      e.preventDefault();
      do {
        menuFocusIdx = (menuFocusIdx + (down ? 1 : -1) + menuButtons.length) % menuButtons.length;
      } while (menuButtons[menuFocusIdx].disabled);
      const next = menuButtons[menuFocusIdx];
      next.focus({ preventScroll: true });
      syncMainFocus();
      onMenuSound?.("move");
      onMenuHover?.({ id: next.id, index: menuFocusIdx });
    } else if (e.code === "Enter" || e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) menuButtons[menuFocusIdx].click();
    }
  }

  function onMainFocus(e) {
    const idx = menuButtons.indexOf(e.target);
    if (idx < 0) return;
    menuFocusIdx = idx;
    syncMainFocus();
  }

  const settingsActions = new Map([
    ["sub-toggle-debug", onToggleDebug],
    ["sub-disable-auto-publish", onDisableAutoPublish],
    ["sub-toggle-mute", onToggleMute],
    ["sub-toggle-music", onToggleMusic],
    ["sub-toggle-cam", onToggleCamera],
    ["sub-toggle-difficulty", onToggleDifficulty],
    ["sub-toggle-touch", onCycleTouchControls],
    ["sub-toggle-steering", onToggleSteeringMode],
    ["sub-cycle-tilt-sens", onCycleTiltSensitivity],
  ]);

  function onSubBodyClick(e) {
    const trackChip = e.target.closest("[data-rank-track]");
    if (trackChip) {
      rankingTrackId = trackChip.dataset.rankTrack;
      onMenuSound?.("tab");
      renderRankingSubpanel();
      return;
    }
    const scopeBtn = e.target.closest("[data-rank-scope]");
    if (scopeBtn) {
      rankingScope = scopeBtn.dataset.rankScope;
      onMenuSound?.("tab");
      renderRankingSubpanel();
      return;
    }
    const copyChallengeBtn = e.target.closest("[data-copy-challenge]");
    if (copyChallengeBtn && globalThis.window) {
      const url = buildGameLink({ challengeId: copyChallengeBtn.dataset.copyChallenge });
      const prev = copyChallengeBtn.textContent;
      globalThis.navigator?.clipboard?.writeText(url.toString()).catch(() => {});
      copyChallengeBtn.textContent = t("rank.copied");
      onMenuSound?.("confirm");
      setTimeout(() => {
        copyChallengeBtn.textContent = prev;
      }, 1500);
      return;
    }
    const rankActionBtn = e.target.closest("[data-rank-action]");
    if (rankActionBtn) {
      const act = rankActionBtn.dataset.rankAction;
      if (act === "daily" && loadedDaily) {
        closeSubpanel();
        onStartDaily?.(loadedDaily);
      } else if (act === "timetrial") {
        onMenuSound?.("start");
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
        rankActionBtn.textContent = t("rank.copied");
        onMenuSound?.("confirm");
        setTimeout(() => {
          rankActionBtn.textContent = prev;
        }, 1500);
      }
      return;
    }
    const ghostBtn = e.target.closest("[data-ghost-id]");
    if (ghostBtn && onChallengeGhost) {
      onMenuSound?.("start");
      const runId = ghostBtn.dataset.ghostId;
      closeSubpanel();
      onChallengeGhost(runId);
      return;
    }
    const teamBtn = e.target.closest("[data-pick-team]");
    if (teamBtn) {
      activeTeamId = teamBtn.dataset.pickTeam;
      onMenuSound?.("confirm");
      onSelectTeam?.(activeTeamId);
      syncTeamBadge();
      renderTeamSubpanel();
      subBodyEl.querySelector(".tm-item.selected")?.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest("#sub-tutorial")) {
      closeSubpanel();
      onStartTutorial();
      return;
    }
    if (e.target.closest("#sub-mobile")) {
      mobileExpanded = !mobileExpanded;
      onMenuSound?.("tab");
      renderSettingsSubpanel();
      if (mobileExpanded)
        document.getElementById("mobile-options").scrollIntoView({ block: "nearest" });
      return;
    }
    const action = settingsActions.get(e.target.closest("button")?.id);
    if (action) {
      action();
      onMenuSound?.("confirm");
      renderSettingsSubpanel();
    }
  }

  const onCorrer = () => {
    onMenuSound?.("start");
    onStartRace();
  };
  const onTrial = () => {
    onMenuSound?.("start");
    onStartTimeTrial();
  };
  const onTraining = () => transitionRaceMenu(true);
  const onDaily = () => {
    onMenuSound?.("confirm");
    rankingScope = "daily";
    openSubpanel("ranking");
  };
  function syncSoundButton() {
    soundBtn.setAttribute("aria-pressed", String(!settings.muted));
    soundBtn.textContent = settings.muted ? "Som desligado" : "Som ligado";
  }
  function onSoundClick() {
    onToggleMute();
    syncSoundButton();
  }
  const onRaceBack = () => transitionRaceMenu(false);
  const onRaceModeClick = (e) => {
    if (e.target.closest("#btn-start-tutorial")) {
      onMenuSound?.("start");
      onStartTutorial?.();
      return;
    }
    const mode = modes.get(e.target.closest("button"));
    if (!mode || e.detail > 1) return;
    onMenuSound?.("start");
    mode.start();
  };
  const onEquipe = () => {
    onMenuSound?.("confirm");
    openSubpanel("team");
  };
  const onRanking = () => {
    onMenuSound?.("confirm");
    openSubpanel("ranking");
  };
  const onAjustes = () => {
    onMenuSound?.("confirm");
    openSubpanel("settings");
  };
  const onBackClick = () => {
    onMenuSound?.("back");
    closeSubpanel();
  };

  const HOVER_SELECTOR =
    ".rrt4-btn, .rrt4-sub-tab, .rrt4-track-btn, .rrt4-back-btn, .tm-item, .hw-row, .rk-key, .rk-launch, .rk-act";
  let lastHoverSoundAt = 0;
  let lastHoverTarget = null;
  const onPointerMoveMenu = (e) => {
    if (e.pointerType !== "mouse") return;
    const target = e.target?.closest?.(HOVER_SELECTOR);
    if (!target || target === lastHoverTarget) return;
    lastHoverTarget = target;
    const hoveredIdx = menuButtons.indexOf(target);
    if (hoveredIdx >= 0 && hoveredIdx !== menuFocusIdx) {
      menuFocusIdx = hoveredIdx;
      syncMainFocus();
    }
    const now = performance.now();
    if (now - lastHoverSoundAt < 55) return;
    lastHoverSoundAt = now;
    const siblings = target.parentElement
      ? Array.from(target.parentElement.querySelectorAll("button, a"))
      : [];
    const index = hoveredIdx >= 0 ? hoveredIdx : Math.max(0, siblings.indexOf(target));
    onMenuSound?.("move");
    onMenuHover?.({
      id: target.id || "",
      teamId: target.dataset?.pickTeam || "",
      index,
    });
  };
  const onPointerOutMenu = (e) => {
    if (e.pointerType !== "mouse") return;
    const from = e.target?.closest?.(HOVER_SELECTOR);
    if (!from) return;
    const to = e.relatedTarget?.closest?.(HOVER_SELECTOR);
    if (!to) {
      lastHoverTarget = null;
      onMenuHover?.({ id: "", blur: true });
    }
  };
  const onFirstTouchStart = () => {
    onMenuSound?.("unlock");
  };
  const onFirstPointerDown = (e) => {
    if (e.pointerType === "touch") return;
    onMenuSound?.("unlock");
  };

  rootEl?.addEventListener("touchstart", onFirstTouchStart, { passive: true });
  rootEl?.addEventListener("pointerdown", onFirstPointerDown, { passive: true });
  rootEl?.addEventListener("pointermove", onPointerMoveMenu);
  rootEl?.addEventListener("pointerout", onPointerOutMenu);
  btnCorrer.addEventListener("click", onCorrer);
  btnTrial.addEventListener("click", onTrial);
  btnTraining.addEventListener("click", onTraining);
  btnDaily.addEventListener("click", onDaily);
  soundBtn.addEventListener("click", onSoundClick);
  syncSoundButton();
  btnRaceBack.addEventListener("click", onRaceBack);
  raceNav.addEventListener("click", onRaceModeClick);
  btnEquipe?.addEventListener("click", onEquipe);
  btnRanking?.addEventListener("click", onRanking);
  btnAjustes?.addEventListener("click", onAjustes);
  btnCycleTrack?.addEventListener("click", cycleTrack);
  backBtn?.addEventListener("click", onBackClick);
  subBodyEl?.addEventListener("click", onSubBodyClick);
  for (const el of subTabEls) el.addEventListener("click", onSubTabClick);
  rootEl?.addEventListener("focusin", onMainFocus);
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
    if (!visible) return null;
    const targetEl =
      activeSubpanel === "team" ? teamShowcaseEl : activeSubpanel === null ? showcaseEl : null;
    if (!targetEl) return null;
    const rect = targetEl.getBoundingClientRect();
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
    if (!visible) {
      menuFocusIdx = 0;
      syncMainFocus();
    }
    visible = true;
    syncMedals();
    rootEl?.classList.remove("hidden");
  }

  function hide() {
    visible = false;
    cancelMenuExit();
    if (menuButtons === raceButtons) setRaceMenuOpen(false);
    closeSubpanel();
    rootEl?.classList.add("hidden");
  }

  function destroy() {
    cancelMenuExit();
    rootEl?.removeEventListener("touchstart", onFirstTouchStart);
    rootEl?.removeEventListener("pointerdown", onFirstPointerDown);
    rootEl?.removeEventListener("pointermove", onPointerMoveMenu);
    rootEl?.removeEventListener("pointerout", onPointerOutMenu);
    btnCorrer.removeEventListener("click", onCorrer);
    btnTrial.removeEventListener("click", onTrial);
    btnTraining.removeEventListener("click", onTraining);
    btnDaily.removeEventListener("click", onDaily);
    soundBtn.removeEventListener("click", onSoundClick);
    btnRaceBack.removeEventListener("click", onRaceBack);
    raceNav.removeEventListener("click", onRaceModeClick);
    btnEquipe?.removeEventListener("click", onEquipe);
    btnRanking?.removeEventListener("click", onRanking);
    btnAjustes?.removeEventListener("click", onAjustes);
    btnCycleTrack?.removeEventListener("click", cycleTrack);
    backBtn?.removeEventListener("click", onBackClick);
    subBodyEl?.removeEventListener("click", onSubBodyClick);
    for (const el of subTabEls) el.removeEventListener("click", onSubTabClick);
    rootEl?.removeEventListener("focusin", onMainFocus);
    globalThis.window?.removeEventListener("keydown", onMenuKeyDown);
  }

  function setTrack(nextTrack) {
    if (!nextTrack) return;
    activeTrackId = nextTrack.id;
    rankingTrackId = nextTrack.id;
    currentTrackLengthKm = nextTrack.length ? (nextTrack.length / 1000).toFixed(2) : "1.95";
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
    syncGraphicsActions,
    showChallengeStatus(text) {
      challengeStatus.hidden = !text;
      challengeStatus.textContent = text;
    },
    isSubpanelOpen: () => activeSubpanel !== null,
    refreshSettings() {
      syncSoundButton();
      if (activeSubpanel === "settings") renderSettingsSubpanel();
    },
    closeSubpanel,
    destroy,
  };
}
