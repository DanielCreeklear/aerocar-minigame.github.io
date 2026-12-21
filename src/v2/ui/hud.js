import { formatTime, hexToCss, wrapDelta } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";
import { getAssistCornerWarning, getUpcomingCurveSamples } from "../simulation/curve-warning.js";
import { createCalloutScheduler } from "./callout-scheduler.js";
import { createTrackMinimap } from "./minimap.js";

const ERS_SEGMENTS = 10;
const SHIFT_LEDS = 12;
const SECTOR_NAMES = {
  1: "S1 · GRANDSTAND",
  2: "S2 · SUNSET BRIDGE",
  3: "S3 · HARBOR DISTRICT",
};

function pad2(n) {
  return String(n).padStart(2, "0");
}

function renderBrakeWarning(el, direction, isGuided = false) {
  const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  arrow.setAttribute("class", "curve-arrow");
  arrow.setAttribute("viewBox", "0 0 24 24");
  arrow.setAttribute("aria-hidden", "true");

  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", direction === "right" ? "M5 12h14m-6-6 6 6-6 6" : "M19 12H5m6-6-6 6 6 6");
  arrow.appendChild(path);

  if (isGuided) {
    const label = document.createElement("span");
    label.textContent = "FREIE";
    el.replaceChildren(...(direction === "right" ? [label, arrow] : [arrow, label]));
  } else {
    el.replaceChildren(arrow);
  }
  el.setAttribute(
    "aria-label",
    `Frenagem assistida na curva à ${direction === "right" ? "direita" : "esquerda"}`,
  );
  el.dataset.direction = direction;
}

function createSegmentPool(container, count, className) {
  if (!container) return [];
  container.innerHTML = "";
  const nodes = [];
  for (let i = 0; i < count; i++) {
    const div = document.createElement("div");
    div.className = className;
    container.appendChild(div);
    nodes.push(div);
  }
  return nodes;
}

function formatSectorDelta(seconds, delta) {
  const sStr = seconds.toFixed(3);
  if (!delta) return sStr;
  const sign = delta > 0 ? "+" : "-";
  return `${sStr}  ${sign}${Math.abs(delta).toFixed(2)}s`;
}

export function createHud({
  track: initialTrack,
  initialDifficulty = "easy",
  onRematch,
  onEventSound,
}) {
  let track = initialTrack;
  const hudRoot = document.getElementById("race-hud");
  const posEl = document.getElementById("hud-pos");
  const totalEl = document.getElementById("hud-total");
  const gapEl = document.getElementById("hud-gap");
  const gapRivalEl = document.getElementById("hud-gap-rival");
  const gapDeltaEl = document.getElementById("hud-gap-delta");
  const lapEl = document.getElementById("hud-lap");
  const timeEl = document.getElementById("hud-time");
  const bestEl = document.getElementById("hud-best");
  const speedEl = document.getElementById("hud-speed");
  const gearEl = document.getElementById("hud-gear");
  const shiftLedsEl = document.getElementById("hud-shift-leds");
  const ersPanelEl = document.querySelector(".ers-panel");
  const ersSegmentsEl = document.getElementById("hud-ers-segments");
  const ersTagEl = document.getElementById("hud-ers-tag");
  const aeroPanelEl = document.querySelector(".aero-panel");
  const aeroEl = document.getElementById("hud-aero");
  const aeroBtnEl = document.getElementById("btn-aero");
  const aeroBtnModeEl = document.getElementById("btn-aero-mode");
  const aeroBtnSubEl = document.getElementById("btn-aero-sub");
  const aeroOnboardTipEl = document.getElementById("aero-onboard-tip");
  const touchRailBrakeEl = document.getElementById("touch-rail-brake");
  const touchRailErsEl = document.getElementById("touch-rail-ers");
  const tiltGaugeFillEl = document.getElementById("tilt-gauge-fill");
  const sectorEl = document.getElementById("hud-sector");
  const curveWarnEl = document.getElementById("hud-curve-warn");
  const debugEl = document.getElementById("hud-debug");
  const overtakeBoxEl = document.getElementById("hud-overtake-box");
  const overtakeLabelEl = document.getElementById("hud-overtake-label");
  const tvTabEl = document.getElementById("hud-tv-tab");
  const tvTagEl = document.getElementById("hud-tv-tag");
  const tvMsgEl = document.getElementById("hud-tv-msg");
  const secPipEls = [
    document.getElementById("hud-sec-1"),
    document.getElementById("hud-sec-2"),
    document.getElementById("hud-sec-3"),
  ];
  const splitEl = document.getElementById("hud-sector-split");
  const gripVignetteEl = document.getElementById("grip-vignette");
  const speedLinesEl = document.getElementById("speed-lines");
  const beatCutFlashEl = document.getElementById("beat-cut-flash");
  const broadcastFrameEl = document.getElementById("broadcast-frame");
  const broadcastCamEl = document.getElementById("broadcast-cam");
  const broadcastLabelEl = document.getElementById("broadcast-label");
  const BROADCAST_SHOTS = [
    { cam: "CAM 01", label: "GRID WIDE" },
    { cam: "CAM 02", label: "KERB LOW" },
    { cam: "CAM 03", label: "NOSE WING" },
    { cam: "CAM 04", label: "COCKPIT" },
    { cam: "CAM 05", label: "GANTRY" },
    { cam: "CAM 06", label: "LAUNCH" },
  ];
  const proxLeftEl = document.getElementById("prox-left");
  const proxRightEl = document.getElementById("prox-right");
  const proxRearEl = document.getElementById("prox-rear");
  const startLightsHudEl = document.getElementById("start-lights-hud");
  const startLightPods = startLightsHudEl
    ? Array.from(startLightsHudEl.querySelectorAll(".sl-pod"))
    : [];
  const startLightsLabelEl = document.getElementById("start-lights-label");
  const startLightsProgressEl = document.getElementById("start-lights-progress");
  const resultsOverlay = document.getElementById("results-overlay");
  const resultsTable = document.getElementById("results-table");
  const resultsTitle = document.getElementById("results-title");
  const resultsBest = document.getElementById("results-best");
  const rematchBtn = document.getElementById("btn-rematch");
  const minimap = createTrackMinimap(document.getElementById("hud-minimap"), track);

  const ersNodes = createSegmentPool(ersSegmentsEl, ERS_SEGMENTS, "ers-seg");
  const shiftNodes = createSegmentPool(shiftLedsEl, SHIFT_LEDS, "shift-led");
  const ersClasses = new Array(ersNodes.length).fill("");
  const shiftClasses = new Array(shiftNodes.length).fill("");
  const cache = {
    inMenu: null,
    pos: "",
    total: "",
    gap: "",
    gapRival: "",
    gapDelta: "",
    lap: "",
    time: "",
    best: "",
    bestEmpty: null,
    speed: "",
    gear: "",
    ersTag: "",
    aero: "",
    aeroHint: "",
    sector: "",
    perf: "",
    debugVisible: null,
    proxMask: -1,
    overtakeKey: "",
    splitVisible: null,
    tvColor: "",
    tvKey: "",
    vignette: null,
    vignetteMode: "",
    ersPulse: false,
    speedLinesMode: "",
    sectorVisible: null,
    railBrake: null,
    railErs: null,
    tiltFillKey: "",
    startLightsKey: "",
    broadcastActive: null,
    broadcastBeat: -1,
    lastLitCount: 0,
    lastHoldFlashed: false,
    lastGoPlayed: false,
    minimapTimer: 0.05,
  };

  function setText(el, key, value) {
    if (!el || cache[key] === value) return;
    cache[key] = value;
    el.textContent = value;
  }

  let showingResults = false;
  let difficulty =
    initialDifficulty === "pro" || initialDifficulty === "guided" ? initialDifficulty : "easy";
  let onboardTipTimer = 0;
  let onboardTipDone = false;
  try {
    onboardTipDone = Boolean(globalThis.localStorage?.getItem("apex_v2_aero_tip_seen"));
  } catch {
    onboardTipDone = false;
  }
  let lastRank = null;
  let lastGear = 1;
  let lastLapAnnounced = 0;
  let lastSectorLap = 0;
  let gearPopTimer = 0;
  let posDrumTimer = 0;
  let deltaBannerTag = "";
  let deltaBannerMsg = "";
  let deltaBannerLost = false;
  let apexSoundPlayed = false;
  let launchResultHandled = null;
  let debugVisible = false;
  let curveHoldTimer = 0;
  let curveShownFor = 0;
  let lastCurveSeverity = "mild";
  let lastCurveLabel = "";
  let pendingRank = null;
  let pendingRankTimer = 0;
  let prevApexTimer = 0;
  let prevNearMissTimer = 0;
  let lastSplitRef = null;
  let splitBannerTimer = 0;
  let lastShownSectorKey = "";
  let sectorBannerTimer = 0;
  const proxState = {
    left: { on: 0, hold: 0 },
    right: { on: 0, hold: 0 },
    rear: { on: 0, hold: 0 },
  };
  const callouts = createCalloutScheduler();

  function onRematchClick() {
    showingResults = false;
    resetTrackers();
    resultsOverlay.classList.add("hidden");
    onRematch?.();
  }

  rematchBtn?.addEventListener("click", onRematchClick);

  function stepProxChannel(ch, active, dt) {
    const DEBOUNCE = 0.08;
    const HOLD = 0.22;
    if (active) {
      ch.on += dt;
      if (ch.on >= DEBOUNCE) ch.hold = HOLD;
    } else {
      ch.on = 0;
      ch.hold = Math.max(0, ch.hold - dt);
    }
    return ch.hold > 0;
  }

  function updateProximity(race, dt = 1 / 60, countdown = null) {
    const p = race.player;
    const suppress =
      countdown?.phase === "countdown" ||
      countdown?.phase === "finished" ||
      Boolean(p.finished) ||
      p.speed < 12;

    let rawLeft = false;
    let rawRight = false;
    let rawRear = false;
    let dangerLeft = false;
    let dangerRight = false;
    let dangerRear = false;

    if (!suppress) {
      for (const car of race.cars) {
        if (car.id === p.id) continue;
        const ds = wrapDelta(p.s, car.s, race.track.length);
        const dd = car.d - p.d;
        const absDs = Math.abs(ds);
        const absDd = Math.abs(dd);
        if (absDs < 4.5 && absDd > 0.45 && absDd < 3.0) {
          const isDanger = absDs < 3.2 && absDd < 2.35;
          if (dd < 0) {
            rawLeft = true;
            if (isDanger) dangerLeft = true;
          } else {
            rawRight = true;
            if (isDanger) dangerRight = true;
          }
        }
        if (ds < -3.0 && ds > -6.6 && absDd < 2.15) {
          rawRear = true;
          if (ds > -4.8 && absDd < 1.65) dangerRear = true;
        }
      }
    }

    const showLeft = suppress ? false : stepProxChannel(proxState.left, rawLeft, dt);
    const showRight = suppress ? false : stepProxChannel(proxState.right, rawRight, dt);
    const showRear = suppress ? false : stepProxChannel(proxState.rear, rawRear, dt);

    const mask =
      (showLeft ? 1 : 0) |
      (showRight ? 2 : 0) |
      (showRear ? 4 : 0) |
      (dangerLeft && showLeft ? 8 : 0) |
      (dangerRight && showRight ? 16 : 0) |
      (dangerRear && showRear ? 32 : 0);
    if (mask === cache.proxMask) return;
    cache.proxMask = mask;
    proxLeftEl?.classList.toggle("visible", showLeft);
    proxRightEl?.classList.toggle("visible", showRight);
    proxRearEl?.classList.toggle("visible", showRear);
    proxLeftEl?.classList.toggle("danger", showLeft && dangerLeft);
    proxRightEl?.classList.toggle("danger", showRight && dangerRight);
    proxRearEl?.classList.toggle("danger", showRear && dangerRear);
  }

  function updateErsSegments(car, nowMs) {
    const pct = Math.round(car.ersEnergy * 100);
    const filled = Math.round(car.ersEnergy * ERS_SEGMENTS);
    const low = pct < 25;
    const blink = Math.floor(nowMs / 100) % 2 === 0;

    for (let i = 0; i < ersNodes.length; i++) {
      let nextClass = "ers-seg";
      if (i < filled) {
        if (car.isHarvesting) nextClass = "ers-seg regen";
        else if (car.isBoosting && i === filled - 1 && blink) nextClass = "ers-seg pulse";
        else if (low) nextClass = "ers-seg low";
        else nextClass = "ers-seg on";
      }
      if (ersClasses[i] !== nextClass) {
        ersClasses[i] = nextClass;
        ersNodes[i].className = nextClass;
      }
    }

    const nextTag = car.isHarvesting ? "ERS REGEN" : car.isBoosting ? "ERS BOOST" : `ERS ${pct}%`;
    setText(ersTagEl, "ersTag", nextTag);
  }

  function updateShiftLeds(rpmRatio, nowMs) {
    const lit = Math.round(((rpmRatio - 0.18) / 0.82) * SHIFT_LEDS);
    const redlineFlash = rpmRatio > 0.91 && Math.floor(nowMs / 70) % 2 === 0;
    for (let i = 0; i < shiftNodes.length; i++) {
      let nextClass = "shift-led";
      if (i < lit || redlineFlash) {
        if (i >= 8) nextClass = "shift-led red";
        else if (i >= 4) nextClass = "shift-led gold";
        else nextClass = "shift-led ivory";
      }
      if (shiftClasses[i] !== nextClass) {
        shiftClasses[i] = nextClass;
        shiftNodes[i].className = nextClass;
      }
    }
  }

  function updateRankAndEvents(race, p, rank, dt) {
    // Only announce a position change once it has been stable for a moment (no flicker when side-by-side).
    if (lastRank === null || race.elapsedTime <= 0.5) {
      lastRank = rank;
      pendingRank = null;
    } else if (rank !== lastRank) {
      if (pendingRank !== rank) {
        pendingRank = rank;
        pendingRankTimer = 0;
      }
      pendingRankTimer += dt;
      if (pendingRankTimer >= 0.45) {
        deltaBannerLost = rank > lastRank;
        deltaBannerTag = `P${pad2(rank)}`;
        deltaBannerMsg = deltaBannerLost ? "Perdemos a posição." : "Boa ultrapassagem!";
        callouts.trigger("delta");
        if (!deltaBannerLost) {
          posDrumTimer = 0.22;
          onEventSound?.("overtake");
        }
        lastRank = rank;
        pendingRank = null;
      }
    } else {
      pendingRank = null;
    }

    if (p.gear !== lastGear && p.speed > 5) {
      gearPopTimer = 0.12;
      lastGear = p.gear;
    }

    if (p.lap === race.totalLaps && lastLapAnnounced < race.totalLaps) {
      lastLapAnnounced = race.totalLaps;
      callouts.trigger("finalLap");
      onEventSound?.("final_lap");
    }

    gearPopTimer = Math.max(0, gearPopTimer - dt);
    posDrumTimer = Math.max(0, posDrumTimer - dt);
  }

  function updateTimingAndSpeed(race, p, rank, totalCars, nowMs) {
    const displayLap = Math.max(1, Math.min(p.lap || 1, race.totalLaps));
    setText(posEl, "pos", pad2(rank));
    posEl.classList.toggle("drum", posDrumTimer > 0);
    setText(totalEl, "total", `/ ${pad2(totalCars)}`);

    let nextGapRival = "";
    let nextGapDelta = "";
    if (rank === 1) {
      const second = race.standings[1];
      nextGapRival = "LÍDER";
      nextGapDelta = second ? `-${second.gapAhead.toFixed(2)}s` : "";
    } else {
      const ahead = race.standings[rank - 2];
      nextGapRival = ahead ? `#${ahead.number} ${ahead.name.toUpperCase()}` : "";
      nextGapDelta = `+${p.gapAhead.toFixed(2)}s`;
    }
    if (gapRivalEl && gapDeltaEl) {
      const rivalPrefix = nextGapRival && nextGapDelta ? `${nextGapRival} · ` : nextGapRival;
      setText(gapRivalEl, "gapRival", rivalPrefix);
      setText(gapDeltaEl, "gapDelta", nextGapDelta);
    } else {
      const nextGap =
        nextGapRival && nextGapDelta
          ? `${nextGapRival} · ${nextGapDelta}`
          : nextGapRival || nextGapDelta;
      setText(gapEl, "gap", nextGap);
    }

    setText(lapEl, "lap", `LAP ${displayLap}/${race.totalLaps}`);
    const currentLapMs = Math.max(0, (race.elapsedTime - p.lapStartTime) * 1000);
    setText(timeEl, "time", formatTime(currentLapMs));
    const hasBest = p.bestLapTime !== null;
    if (cache.bestEmpty !== !hasBest) {
      cache.bestEmpty = !hasBest;
      bestEl?.classList.toggle("is-empty", !hasBest);
    }
    setText(
      bestEl,
      "best",
      hasBest ? `BEST ${formatTime(p.bestLapTime * 1000)}` : "BEST --:--.---",
    );

    const kmh = Math.round(p.speed * 3.6);
    setText(speedEl, "speed", String(kmh).padStart(3, "0"));
    setText(gearEl, "gear", String(p.gear));
    gearEl.classList.toggle("pop", gearPopTimer > 0);

    updateShiftLeds(p.rpmRatio, nowMs);
    updateErsSegments(p, nowMs);
    return kmh;
  }

  function updateCurveIndicator(race, p, dt) {
    if (!curveWarnEl) return;
    if (difficulty === "pro") {
      curveHoldTimer = 0;
      curveShownFor = 0;
      curveWarnEl.classList.remove("visible", "medium", "hard");
      return;
    }
    const samples = getUpcomingCurveSamples(race.track, p.s);
    const warning = getAssistCornerWarning(samples, p.speed, p.aeroMode, difficulty);
    const SEVERITY_RANK = { mild: 0, medium: 1, hard: 2 };
    const detected = warning !== null && (difficulty === "guided" || warning.autoBrake > 0);
    const visible = curveShownFor > 0;
    if (detected) {
      const isRight = warning.curvature > 0;
      const direction = isRight ? "right" : "left";
      const severity =
        warning.speedExcess >= 12 ? "hard" : warning.speedExcess >= 7 ? "medium" : "mild";
      const label = direction;
      // While visible, only escalate severity so the label doesn't jitter between levels.
      const escalate = SEVERITY_RANK[severity] > SEVERITY_RANK[lastCurveSeverity];
      if (!visible || escalate || curveShownFor >= 1.6) {
        lastCurveSeverity = severity;
        lastCurveLabel = label;
      }
      curveHoldTimer = Math.max(curveHoldTimer, 0.8);
    } else {
      curveHoldTimer = Math.max(0, curveHoldTimer - dt);
    }

    // Minimum on-screen time (1.3s) once the warning appears, then fade out smoothly.
    const CURVE_MIN_VISIBLE = 1.3;
    let showCurve = false;
    if (curveHoldTimer > 0 || (curveShownFor > 0 && curveShownFor < CURVE_MIN_VISIBLE)) {
      curveShownFor += dt;
      showCurve = true;
    } else {
      curveShownFor = 0;
    }
    const warnKey = `${lastCurveLabel}:${difficulty}`;
    if (lastCurveLabel && curveWarnEl.dataset.direction !== warnKey) {
      renderBrakeWarning(curveWarnEl, lastCurveLabel, difficulty === "guided");
      curveWarnEl.dataset.direction = warnKey;
    }
    curveWarnEl.classList.toggle("visible", showCurve);
    curveWarnEl.classList.toggle("medium", lastCurveSeverity === "medium");
    curveWarnEl.classList.toggle("hard", lastCurveSeverity === "hard");
  }

  function updateBannersAndWarnings(race, p, kmh, perfInfo, dt, countdown = null) {
    const isModeX = p.aeroMode === "X";
    const nextAero = isModeX ? "X · RETA (+VEL)" : "Z · CURVA (+GRIP)";
    if (cache.aero !== nextAero) {
      cache.aero = nextAero;
      aeroEl.textContent = nextAero;
      aeroEl.classList.toggle("mode-x", isModeX);
      aeroPanelEl?.classList.toggle("mode-x", isModeX);
      if (aeroBtnEl) {
        if (aeroBtnModeEl && aeroBtnSubEl) {
          aeroBtnModeEl.textContent = p.aeroMode;
          aeroBtnSubEl.textContent = isModeX ? "RETA" : "CURVA";
        } else {
          aeroBtnEl.textContent = `AERO ${p.aeroMode}`;
        }
        aeroBtnEl.classList.toggle("mode-x", isModeX);
      }
    }

    // Contextual aero hint so new players immediately grasp X (straight) vs Z (corner)
    let nextAeroHint = "";
    if (countdown?.phase === "racing" && p.speed > 32) {
      const upcoming = getUpcomingCurveSamples(race.track, p.s);
      let maxCurv = 0;
      for (const s of upcoming) {
        if (s.distance <= 86) maxCurv = Math.max(maxCurv, Math.abs(s.curvature || 0));
      }
      if (!isModeX && maxCurv < 0.0036 && Math.abs(p.steerInput || 0) < 0.25 && !p.isBraking) {
        nextAeroHint = "to-x";
      } else if (isModeX && maxCurv > 0.0082) {
        nextAeroHint = "to-z";
      }
    }
    if (cache.aeroHint !== nextAeroHint) {
      cache.aeroHint = nextAeroHint;
      const toX = nextAeroHint === "to-x";
      const toZ = nextAeroHint === "to-z";
      aeroPanelEl?.classList.toggle("hint-to-x", toX);
      aeroPanelEl?.classList.toggle("hint-to-z", toZ);
      aeroBtnEl?.classList.toggle("hint-to-x", toX);
      aeroBtnEl?.classList.toggle("hint-to-z", toZ);
    }

    // One-time 4.2s micro-tip on the player's first race start
    if (aeroOnboardTipEl) {
      if (!onboardTipDone && countdown?.phase === "racing") {
        onboardTipDone = true;
        onboardTipTimer = 4.2;
        try {
          globalThis.localStorage?.setItem("apex_v2_aero_tip_seen", "1");
        } catch {
          // ignore storage errors
        }
      }
      if (onboardTipTimer > 0) {
        onboardTipTimer = Math.max(0, onboardTipTimer - dt);
        aeroOnboardTipEl.classList.add("visible");
      } else {
        aeroOnboardTipEl.classList.remove("visible");
      }
    }

    const displaySector = p.lap === 0 ? 1 : p.sector;
    const sectorMap = track?.sectorNames || SECTOR_NAMES;
    const sectorName = sectorMap[displaySector] || SECTOR_NAMES[displaySector] || "SECTOR";
    const sectorKey = `${p.lap === 0 ? 0 : p.lap}:${displaySector}:${sectorName}`;
    if (countdown?.phase === "racing" && sectorKey !== lastShownSectorKey) {
      lastShownSectorKey = sectorKey;
      sectorBannerTimer = 2.4;
      setText(sectorEl, "sector", sectorName);
    } else if (countdown?.phase === "countdown") {
      sectorBannerTimer = 0;
    } else {
      sectorBannerTimer = Math.max(0, sectorBannerTimer - dt);
    }
    const showSector = sectorBannerTimer > 0;
    if (cache.sectorVisible !== showSector) {
      cache.sectorVisible = showSector;
      sectorEl?.classList.toggle("visible", showSector);
    }
    updateCurveIndicator(race, p, dt);
    if (debugEl) {
      if (cache.debugVisible !== debugVisible) {
        cache.debugVisible = debugVisible;
        debugEl.classList.toggle("hidden", !debugVisible);
      }
      if (debugVisible) setText(debugEl, "perf", perfInfo);
    }

    if (p.apexXFlashTimer > 0 && !apexSoundPlayed) {
      apexSoundPlayed = true;
      onEventSound?.("apex_x");
    } else if (p.apexXFlashTimer <= 0) {
      apexSoundPlayed = false;
    }

    if (countdown?.launchResult && countdown.launchResult !== launchResultHandled) {
      launchResultHandled = countdown.launchResult;
      if (countdown.launchResult === "perfect") {
        callouts.trigger("launchPerfect");
        onEventSound?.("launch_perfect");
      } else if (countdown.launchResult === "bogged") {
        callouts.trigger("launchBogged");
        onEventSound?.("launch_bogged");
      }
    }

    // F1 TV style DRS/Overtake green badge inline with ERS readout
    if (overtakeBoxEl && overtakeLabelEl) {
      const overtakeActive = Boolean(p.overtakeReady && p.isBoosting);
      const oKey = `${p.overtakeReady ? 1 : 0}:${overtakeActive ? 1 : 0}`;
      if (cache.overtakeKey !== oKey) {
        cache.overtakeKey = oKey;
        overtakeBoxEl.classList.toggle("ready", Boolean(p.overtakeReady));
        overtakeBoxEl.classList.toggle("active", overtakeActive);
        overtakeLabelEl.textContent = overtakeActive ? "OVERTAKE!" : "OVERTAKE";
      }
    }

    const brakeActive = Boolean(p.isBraking);
    if (cache.railBrake !== brakeActive) {
      cache.railBrake = brakeActive;
      touchRailBrakeEl?.classList.toggle("active", brakeActive);
    }
    const ersActive = Boolean(p.isBoosting);
    if (cache.railErs !== ersActive) {
      cache.railErs = ersActive;
      touchRailErsEl?.classList.toggle("active", ersActive);
    }
    if (tiltGaugeFillEl) {
      const steerPct = Math.round(Math.max(-1, Math.min(1, p.steerInput || 0)) * 50);
      const key = String(steerPct);
      if (cache.tiltFillKey !== key) {
        cache.tiltFillKey = key;
        const abs = Math.abs(steerPct);
        tiltGaugeFillEl.style.width = `${abs}%`;
        tiltGaugeFillEl.style.left = steerPct >= 0 ? "50%" : `${50 - abs}%`;
        tiltGaugeFillEl.classList.toggle("full", abs >= 46);
      }
    }

    // F1 TV style sector pips + slide-in split tab under the lap timer
    const currLap = p.lap || 1;
    if (currLap !== lastSectorLap) {
      lastSectorLap = currLap;
      if (currLap > 1) {
        for (const pip of secPipEls) pip?.classList.remove("purple", "green", "yellow");
      }
    }

    if (
      race.lastSectorSplit &&
      race.lastSectorSplit !== lastSplitRef &&
      race.sectorBannerTimer > 0
    ) {
      lastSplitRef = race.lastSectorSplit;
      const sp = race.lastSectorSplit;
      const f1Tone = sp.badge === "purple" ? "purple" : sp.badge === "gold" ? "green" : "yellow";
      const pip = secPipEls[sp.sector - 1];
      if (pip) {
        pip.classList.remove("purple", "green", "yellow");
        pip.classList.add(f1Tone);
      }
      if (splitEl) {
        splitEl.classList.remove("purple", "green", "yellow");
        splitEl.classList.add(f1Tone);
        splitEl.textContent = `S${sp.sector}  ${formatSectorDelta(sp.time, sp.delta)}`;
        splitBannerTimer = 2.6;
      }
    } else {
      splitBannerTimer = Math.max(0, splitBannerTimer - dt);
    }
    const showSplit = splitBannerTimer > 0;
    if (cache.splitVisible !== showSplit) {
      cache.splitVisible = showSplit;
      splitEl?.classList.toggle("visible", showSplit);
    }

    // Edge-triggered visual events + F1 Team Radio (only high-signal moments use text!)
    if (p.apexXFlashTimer > 0 && prevApexTimer <= 0) callouts.trigger("apex");
    prevApexTimer = p.apexXFlashTimer;
    const nearMiss = p.nearMissTimer || 0;
    if (nearMiss > prevNearMissTimer + 0.05) callouts.trigger("nearMiss");
    prevNearMissTimer = nearMiss;

    const offTrack = p.surfaceType === "runoff";
    callouts.setState("offTrack", offTrack);
    callouts.setState("drift", Boolean(p.isDrifting));
    callouts.setState("slipstream", p.slipstreamActive);

    const activeKind = callouts.step(dt);
    if (tvTabEl && tvTagEl && tvMsgEl) {
      const team = TEAMS.find((t) => t.id === p.teamId);
      const teamLabel = team ? team.name.toUpperCase() : "RADIO";
      if (cache.tvColor !== p.teamId) {
        cache.tvColor = p.teamId;
        const teamColor = team ? hexToCss(team.primary) : "#ffb808";
        tvTabEl.style.setProperty("--team-color", teamColor);
      }

      // Only narrative / tactical moments appear on the F1 Team Radio card.
      // Continuous physical states (off-track, drift, slipstream, apex, near-miss) use pure visual FX.
      const radioMeta = activeKind
        ? {
            finalLap: {
              tag: `RADIO · VOLTA FINAL`,
              msg: "Última volta. Tudo ou nada.",
              tone: "red",
            },
            launchPerfect: {
              tag: `RADIO · ${teamLabel}`,
              msg: "Saída perfeita!",
              tone: "gold",
            },
            launchBogged: {
              tag: `RADIO · ${teamLabel}`,
              msg: "Queimou a largada · -ERS",
              tone: "red",
            },
            delta: {
              tag: `${deltaBannerTag || "POS"} · ${teamLabel}`,
              msg: deltaBannerMsg || "Boa manobra!",
              tone: deltaBannerLost ? "red" : "team",
            },
          }[activeKind]
        : null;

      if (radioMeta) {
        const tvKey = `${activeKind}:${radioMeta.tag}:${radioMeta.msg}:${radioMeta.tone}`;
        if (cache.tvKey !== tvKey) {
          cache.tvKey = tvKey;
          tvTagEl.textContent = radioMeta.tag;
          tvMsgEl.textContent = radioMeta.msg;
          tvTabEl.className = `f1-radio-card visible tone-${radioMeta.tone}`;
        }
      } else if (cache.tvKey !== "") {
        cache.tvKey = "";
        tvTabEl.classList.remove("visible");
      }
    }

    const hitActive = p.wallHitTimer > 0.1 || p.carHitTimer > 0.1;
    const goldFlash = (p.apexXFlashTimer || 0) > 0.35 || (p.nearMissTimer || 0) > 0.2;
    const driftGlow = Boolean(p.isDrifting) && !offTrack && !hitActive && !goldFlash;
    const nextVignetteMode =
      offTrack || hitActive
        ? offTrack
          ? "offtrack"
          : "red"
        : goldFlash
          ? "gold"
          : driftGlow
            ? "cyan"
            : "";
    if (cache.vignetteMode !== nextVignetteMode) {
      cache.vignetteMode = nextVignetteMode;
      gripVignetteEl?.classList.toggle(
        "active",
        nextVignetteMode === "red" || nextVignetteMode === "offtrack",
      );
      gripVignetteEl?.classList.toggle("offtrack", nextVignetteMode === "offtrack");
      gripVignetteEl?.classList.toggle("flash-gold", nextVignetteMode === "gold");
      gripVignetteEl?.classList.toggle("flash-cyan", nextVignetteMode === "cyan");
    }

    const showErsPulse = (p.apexXFlashTimer || 0) > 0.25;
    if (cache.ersPulse !== showErsPulse) {
      cache.ersPulse = showErsPulse;
      ersPanelEl?.classList.toggle("pulse-gold", showErsPulse);
    }

    const nextSpeedLinesMode = p.slipstreamActive
      ? "draft"
      : p.isBoosting || kmh > 265
        ? "boost"
        : "";
    if (cache.speedLinesMode !== nextSpeedLinesMode) {
      cache.speedLinesMode = nextSpeedLinesMode;
      speedLinesEl?.classList.toggle("active", nextSpeedLinesMode === "boost");
      speedLinesEl?.classList.toggle("draft", nextSpeedLinesMode === "draft");
    }
  }

  function updateStartLightsHud(countdown) {
    if (!startLightsHudEl) return;
    const isCountdown = countdown?.phase === "countdown";
    const isGoFlash = countdown?.phase === "racing" && (countdown?.goFlashTimer || 0) > 0;
    const show = isCountdown || isGoFlash;
    const lit = isCountdown ? countdown.litCount || 0 : 0;
    const beatIndex = isCountdown ? countdown.beatIndex || 0 : 0;
    const isHold = isCountdown && beatIndex >= 5;
    const result = isGoFlash ? countdown.launchResult || "" : "";

    if (cache.broadcastActive !== isCountdown) {
      cache.broadcastActive = isCountdown;
      broadcastFrameEl?.classList.toggle("active", isCountdown);
      if (globalThis.document?.body) {
        globalThis.document.body.dataset.broadcast = isCountdown ? "true" : "false";
      }
      if (!isCountdown) cache.broadcastBeat = -1;
    }
    if (isCountdown && cache.broadcastBeat !== beatIndex) {
      cache.broadcastBeat = beatIndex;
      const meta = BROADCAST_SHOTS[Math.max(0, Math.min(BROADCAST_SHOTS.length - 1, beatIndex))];
      if (broadcastCamEl) broadcastCamEl.textContent = meta.cam;
      if (broadcastLabelEl) broadcastLabelEl.textContent = meta.label;
    }

    if (show) {
      const pulse = isCountdown ? countdown.beatPulse || 0 : 0;
      startLightsHudEl.style.setProperty("--beat-pulse", pulse.toFixed(3));
      if (startLightsProgressEl) {
        const pct = isGoFlash ? 100 : Math.min(100, Math.round((countdown.progress || 0) * 100));
        startLightsProgressEl.style.width = `${pct}%`;
      }
    }

    const key = `${show ? 1 : 0}:${isGoFlash ? 1 : 0}:${lit}:${isHold ? 1 : 0}:${result}`;
    if (isCountdown && lit > cache.lastLitCount) {
      cache.lastLitCount = lit;
      onEventSound?.(lit >= 5 ? "start_beep_final" : "start_beep");
      if (beatCutFlashEl) {
        beatCutFlashEl.classList.remove("cut-pop", "go-pop");
        void beatCutFlashEl.offsetWidth;
        beatCutFlashEl.classList.add("cut-pop");
      }
    }
    if (isCountdown && isHold && !cache.lastHoldFlashed) {
      cache.lastHoldFlashed = true;
      if (beatCutFlashEl) {
        beatCutFlashEl.classList.remove("cut-pop", "go-pop");
        void beatCutFlashEl.offsetWidth;
        beatCutFlashEl.classList.add("cut-pop");
      }
    }
    if (isGoFlash && !cache.lastGoPlayed) {
      cache.lastGoPlayed = true;
      onEventSound?.("start_go");
      if (beatCutFlashEl) {
        beatCutFlashEl.classList.remove("cut-pop", "go-pop");
        void beatCutFlashEl.offsetWidth;
        beatCutFlashEl.classList.add("go-pop");
      }
    }
    if (!show) {
      cache.lastLitCount = 0;
      cache.lastHoldFlashed = false;
      cache.lastGoPlayed = false;
    }
    if (cache.startLightsKey === key) return;
    cache.startLightsKey = key;

    startLightsHudEl.classList.toggle("hidden", !show);
    startLightsHudEl.classList.toggle("is-go", isGoFlash && result !== "bogged");
    startLightsHudEl.classList.toggle("is-hold", isHold);
    startLightsHudEl.classList.toggle("is-perfect", isGoFlash && result === "perfect");
    startLightsHudEl.classList.toggle("is-bogged", isGoFlash && result === "bogged");
    for (let i = 0; i < startLightPods.length; i++) {
      startLightPods[i].classList.toggle("lit", isCountdown && i < lit);
    }
    if (startLightsLabelEl) {
      if (isGoFlash) {
        startLightsLabelEl.textContent =
          result === "perfect"
            ? "LARGADA PERFEITA! +IMPULSO"
            : result === "bogged"
              ? "QUEIMOU LARGADA · -ERS"
              : "GO!";
      } else if (isHold) {
        startLightsLabelEl.textContent = "AGORA... SEGURE!";
      } else if (lit >= 5) {
        startLightsLabelEl.textContent = "PREPARE O ERS...";
      } else {
        startLightsLabelEl.textContent = "ERS QUANDO APAGAR!";
      }
    }
  }

  function update(race, perfInfo, dt = 1 / 60, countdown = null, saveResult = null) {
    const inMenu = countdown?.phase === "menu";
    if (cache.inMenu !== inMenu) {
      cache.inMenu = inMenu;
      hudRoot?.classList.toggle("hidden", inMenu);
      if (inMenu) {
        cache.speedLinesMode = "";
        speedLinesEl?.classList.remove("active", "draft");
        cache.startLightsKey = "";
        cache.broadcastActive = false;
        cache.broadcastBeat = -1;
        broadcastFrameEl?.classList.remove("active");
        if (globalThis.document?.body) globalThis.document.body.dataset.broadcast = "false";
        startLightsHudEl?.classList.add("hidden");
      }
    }
    if (inMenu) return;

    updateStartLightsHud(countdown);

    const p = race.player;
    const totalCars = race.cars.length;
    const rank = p.positionRank || totalCars;
    const isFinished = Boolean(p.finished) || countdown?.phase === "finished";

    if (isFinished) {
      if (cache.speedLinesMode !== "") {
        cache.speedLinesMode = "";
        speedLinesEl?.classList.remove("active", "draft");
      }
      if (cache.vignetteMode !== "") {
        cache.vignetteMode = "";
        gripVignetteEl?.classList.remove("active", "offtrack", "flash-gold", "flash-cyan");
      }
      if (cache.ersPulse) {
        cache.ersPulse = false;
        ersPanelEl?.classList.remove("pulse-gold");
      }
      if (!showingResults) {
        showingResults = true;
        renderResults(race, saveResult);
      }
      return;
    }

    const nowMs = performance.now();

    updateRankAndEvents(race, p, rank, dt);
    const kmh = updateTimingAndSpeed(race, p, rank, totalCars, nowMs);
    updateBannersAndWarnings(race, p, kmh, perfInfo, dt, countdown);
    updateProximity(race, dt, countdown);

    cache.minimapTimer += dt;
    if (cache.minimapTimer >= 0.05) {
      cache.minimapTimer = 0;
      minimap.draw(race.cars);
    }

    if (showingResults) {
      showingResults = false;
      resultsOverlay.classList.add("hidden");
    }
  }

  function renderResults(race, saveResult) {
    const p = race.player;
    const isSolo = race.cars.length === 1;
    if (isSolo && Number.isFinite(p.bestLapTime)) {
      resultsTitle.textContent = saveResult?.isNewPersonalBest ? "NOVO RECORDE" : "VOLTA COMPLETA";
      resultsBest.textContent = `TIME TRIAL / ${track?.name?.toUpperCase() || "AURORA"}`;
    } else {
      resultsTitle.textContent = `${pad2(p.positionRank)}º ${p.positionRank === 1 ? "VITÓRIA" : "CHEGADA"}`;
      const bestLabel =
        p.bestLapTime !== null
          ? `MELHOR VOLTA ${formatTime(p.bestLapTime * 1000)}`
          : "VOLTA COMPLETA";
      const pbSuffix = saveResult?.isNewPersonalBest ? " / NOVO RECORDE" : "";
      const storageWarn =
        saveResult && saveResult.persisted === false ? " (SEM ARMAZENAMENTO LOCAL)" : "";
      resultsBest.textContent = `${bestLabel}${pbSuffix}${storageWarn}`;
    }

    const rows = race.standings.map((car) => {
      const tr = document.createElement("tr");
      if (car.isPlayer) tr.className = "is-player";
      const posTd = document.createElement("td");
      posTd.textContent = pad2(car.positionRank);
      const nameTd = document.createElement("td");
      nameTd.textContent = `#${car.number} ${car.name.toUpperCase()}`;
      const timeTd = document.createElement("td");
      timeTd.style.textAlign = "right";
      timeTd.textContent = car.finished
        ? formatTime(car.totalTime * 1000)
        : `+${car.gapToLeader.toFixed(2)}s`;
      tr.append(posTd, nameTd, timeTd);
      return tr;
    });
    resultsTable.replaceChildren(...rows);

    resultsOverlay.classList.remove("hidden");
  }

  function resetTrackers() {
    lastRank = null;
    lastGear = 1;
    lastLapAnnounced = 0;
    lastSectorLap = 0;
    gearPopTimer = 0;
    posDrumTimer = 0;
    apexSoundPlayed = false;
    launchResultHandled = null;
    curveHoldTimer = 0;
    curveShownFor = 0;
    lastCurveSeverity = "mild";
    pendingRank = null;
    pendingRankTimer = 0;
    prevApexTimer = 0;
    prevNearMissTimer = 0;
    lastSplitRef = null;
    splitBannerTimer = 0;
    lastShownSectorKey = "";
    sectorBannerTimer = 0;
    cache.splitVisible = false;
    cache.sectorVisible = false;
    cache.tvKey = "";
    cache.ersPulse = false;
    cache.speedLinesMode = "";
    cache.overtakeKey = "";
    cache.bestEmpty = null;
    cache.railBrake = null;
    cache.railErs = null;
    cache.tiltFillKey = "";
    cache.startLightsKey = "";
    cache.lastLitCount = 0;
    cache.lastHoldFlashed = false;
    cache.lastGoPlayed = false;
    beatCutFlashEl?.classList.remove("cut-pop", "go-pop");
    startLightsHudEl?.classList.add("hidden");
    startLightsHudEl?.classList.remove("is-go", "is-hold", "is-perfect", "is-bogged");
    cache.vignetteMode = "";
    cache.proxMask = -1;
    cache.broadcastActive = false;
    cache.broadcastBeat = -1;
    broadcastFrameEl?.classList.remove("active");
    if (globalThis.document?.body) globalThis.document.body.dataset.broadcast = "false";
    cache.minimapTimer = 0.05;
    proxState.left.on = 0;
    proxState.left.hold = 0;
    proxState.right.on = 0;
    proxState.right.hold = 0;
    proxState.rear.on = 0;
    proxState.rear.hold = 0;
    proxLeftEl?.classList.remove("visible", "danger");
    proxRightEl?.classList.remove("visible", "danger");
    proxRearEl?.classList.remove("visible", "danger");
    splitEl?.classList.remove("visible", "purple", "green", "yellow");
    tvTabEl?.classList.remove("visible");
    overtakeBoxEl?.classList.remove("ready", "active");
    bestEl?.classList.add("is-empty");
    touchRailBrakeEl?.classList.remove("active");
    touchRailErsEl?.classList.remove("active");
    gripVignetteEl?.classList.remove("active", "offtrack", "flash-gold", "flash-cyan");
    ersPanelEl?.classList.remove("pulse-gold");
    speedLinesEl?.classList.remove("active", "draft");
    sectorEl?.classList.remove("visible");
    for (const pip of secPipEls) pip?.classList.remove("purple", "green", "yellow");
    callouts.reset();
  }

  function setTrack(nextTrack) {
    if (!nextTrack) return;
    track = nextTrack;
    minimap.setTrack(nextTrack);
    cache.sector = "";
    cache.minimapTimer = 0.05;
  }

  function setDifficulty(next) {
    difficulty = next === "pro" || next === "guided" ? next : "easy";
  }

  function toggleDebug() {
    debugVisible = !debugVisible;
    return debugVisible;
  }

  function destroy() {
    rematchBtn?.removeEventListener("click", onRematchClick);
  }

  return { update, resetTrackers, setTrack, setDifficulty, toggleDebug, destroy };
}
