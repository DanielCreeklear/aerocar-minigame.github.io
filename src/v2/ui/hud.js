import { renderResults } from "./race-results.js";
import { formatTime, wrapDelta } from "../../utils/math.js";
import { getAssistCornerWarning, getUpcomingCurveSamples } from "../simulation/curve-warning.js";
import { createTrackMinimap } from "./minimap.js";

export function speedCue(car) {
  if (car.wallHitTimer > 0.1 || car.carHitTimer > 0.1) return "impact";
  if (car.surfaceType === "runoff") return "offtrack";
  if (car.isBoosting || car.apexXFlashTimer > 0.35 || car.nearMissTimer > 0.2) return "boost";
  if (car.slipstreamActive || car.isDrifting) return "draft";
  return "";
}

export function formatErsTag(car) {
  const pct = Math.round(Math.max(0, Math.min(1, car.ersEnergy)) * 100);
  const state =
    (car.overdriveTimer || 0) > 0
      ? " · OVERDRIVE"
      : car.isHarvesting
        ? " · RECARGA"
        : car.isBoosting
          ? " · IMPULSO"
          : pct >= 80
            ? " · OD PRONTO"
            : "";
  return `ERS ${pct}%${state}`;
}

const ERS_SEGMENTS = 10;
const SHIFT_LEDS = 12;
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
  getControlMode,
  onFirstDriveHint,
  initialDebugVisible = false,
  onRematch,
  onEventSound,
}) {
  const hudRoot = document.getElementById("race-hud");
  const positionEl = document.getElementById("hud-position");
  const firstHintEl = document.getElementById("first-drive-hint");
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
  const ersSegmentsEl = document.getElementById("hud-ers-segments");
  const ersTagEl = document.getElementById("hud-ers-tag");
  const aeroPanelEl = document.querySelector(".aero-panel");
  const aeroEl = document.getElementById("hud-aero");
  const aeroAssistEl = document.getElementById("hud-aero-assist");
  const aeroBtnEl = document.getElementById("btn-aero");
  const aeroBtnModeEl = document.getElementById("btn-aero-mode");
  const aeroBtnSubEl = document.getElementById("btn-aero-sub");
  const touchRailBrakeEl = document.getElementById("touch-rail-brake");
  const touchRailErsEl = document.getElementById("touch-rail-ers");
  const tiltGaugeFillEl = document.getElementById("tilt-gauge-fill");
  const curveWarnEl = document.getElementById("hud-curve-warn");
  const debugEl = document.getElementById("hud-debug");
  const overtakeBoxEl = document.getElementById("hud-overtake-box");
  const overtakeLabelEl = document.getElementById("hud-overtake-label");
  const splitEl = document.getElementById("hud-sector-split");
  const duelEl = document.getElementById("hud-duel");
  const duelLabelEl = document.getElementById("hud-duel-label");
  const duelDistEl = document.getElementById("hud-duel-dist");
  const duelBarEl = document.getElementById("hud-duel-bar");
  const beatCutFlashEl = document.getElementById("beat-cut-flash");
  const broadcastFrameEl = document.getElementById("broadcast-frame");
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
  const resultsProgress = document.getElementById("results-progress");
  const resultsComparison = document.getElementById("results-comparison");
  const resultsSectors = document.getElementById("results-sectors");
  const resultsGoal = document.getElementById("results-goal");
  const rematchBtn = document.getElementById("btn-rematch");
  const minimap = createTrackMinimap(document.getElementById("hud-minimap"), initialTrack);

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
    challenge: null,
    challengeTarget: "",
    speed: "",
    gear: "",
    ersTag: "",
    aero: "",
    aeroHint: "",
    perf: "",
    debugVisible: null,
    proxMask: -1,
    duelKey: "",
    duelWonPop: false,
    overdriveState: "",
    speedRush: false,
    overtakeKey: "",
    splitVisible: null,
    railBrake: null,
    railErs: null,
    tiltFillKey: "",
    startLightsKey: "",
    broadcastActive: null,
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
  let lastRank = null;
  let rankCalloutCooldown = 0;
  let lastGear = 1;
  let lastLapAnnounced = 0;
  let gearPopTimer = 0;
  let posDrumTimer = 0;
  let apexSoundPlayed = false;
  let launchResultHandled = null;
  let debugVisible = initialDebugVisible;
  let firstDriveHintActive = false;
  let curveHoldTimer = 0;
  let curveShownFor = 0;
  let lastCurveSeverity = "mild";
  let lastCurveLabel = "";
  let pendingRank = null;
  let pendingRankTimer = 0;
  let lastSplitRef = null;
  let splitBannerTimer = 0;
  let aeroAssistTimer = 0;
  let assistedAeroMode = null;
  const proxState = {
    left: { on: 0, hold: 0 },
    right: { on: 0, hold: 0 },
    rear: { on: 0, hold: 0 },
  };

  function onRematchClick() {
    showingResults = false;
    hudRoot?.classList.remove("hidden");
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

    const isOverdrive = (car.overdriveTimer || 0) > 0;
    const isOdReady = !isOverdrive && !car.isBoosting && car.ersEnergy >= 0.8;
    const nextOdState = isOverdrive ? "active" : isOdReady ? "ready" : "";
    if (cache.overdriveState !== nextOdState) {
      cache.overdriveState = nextOdState;
      if (nextOdState) {
        document.body.dataset.overdrive = nextOdState;
      } else {
        delete document.body.dataset.overdrive;
      }
    }

    for (let i = 0; i < ersNodes.length; i++) {
      let nextClass = "ers-seg";
      if (i < filled) {
        if (isOverdrive) nextClass = blink ? "ers-seg overdrive" : "ers-seg overdrive-hot";
        else if (car.isHarvesting) nextClass = "ers-seg regen";
        else if (car.isBoosting && i === filled - 1 && blink) nextClass = "ers-seg pulse";
        else if (low) nextClass = "ers-seg low";
        else if (isOdReady) nextClass = "ers-seg od-ready";
        else nextClass = "ers-seg on";
      }
      if (ersClasses[i] !== nextClass) {
        ersClasses[i] = nextClass;
        ersNodes[i].className = nextClass;
      }
    }

    const nextTag = formatErsTag(car);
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
    rankCalloutCooldown = Math.max(0, rankCalloutCooldown - dt);
    // Only announce a position change once it has been stable (prevents spam when battling side-by-side).
    if (lastRank === null || race.elapsedTime <= 0.5) {
      lastRank = rank;
      pendingRank = null;
    } else if (rank !== lastRank) {
      if (pendingRank !== rank) {
        pendingRank = rank;
        pendingRankTimer = 0;
      }
      pendingRankTimer += dt;
      if (pendingRankTimer >= 0.9) {
        if (rankCalloutCooldown <= 0) {
          const lost = rank > lastRank;
          if (!lost) posDrumTimer = 0.22;
          rankCalloutCooldown = 2.5;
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

    if (race.totalLaps > 1 && p.lap === race.totalLaps && lastLapAnnounced < race.totalLaps) {
      lastLapAnnounced = race.totalLaps;
      onEventSound?.("final_lap");
    }

    gearPopTimer = Math.max(0, gearPopTimer - dt);
    posDrumTimer = Math.max(0, posDrumTimer - dt);
  }

  function updateTimingAndSpeed(race, p, rank, totalCars, nowMs) {
    const displayLap = Math.max(1, Math.min(p.lap || 1, race.totalLaps));
    positionEl.hidden = totalCars === 1;
    setText(posEl, "pos", pad2(rank));
    posEl.classList.toggle("drum", posDrumTimer > 0);
    setText(totalEl, "total", `/ ${pad2(totalCars)}`);

    let nextGapRival = "";
    let nextGapDelta = "";
    if (race.challenge) {
      nextGapRival = "FANTASMA";
      const elapsed = race.elapsedTime - p.lapStartTime;
      if (Number.isFinite(race.ghostSample?.s) && elapsed < race.challenge.seconds) {
        const distance = Math.round(p.s - race.ghostSample.s);
        nextGapDelta = distance > 0 ? `+${distance} m` : `${distance} m`;
      } else {
        nextGapDelta = race.challenge.name;
      }
    } else if (totalCars === 1) {
      nextGapRival = race.dailyDate
        ? "DESAFIO DIÁRIO"
        : race.mode === "practice"
          ? "TREINO"
          : "CONTRA O RELÓGIO";
    } else if (rank === 1) {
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
      const isGhostAhead = Boolean(
        race.challenge &&
          Number.isFinite(race.ghostSample?.s) &&
          p.s - race.ghostSample.s > 0,
      );
      const isTightBattle = Boolean(
        totalCars > 1 &&
          ((rank === 1 && race.standings[1] && race.standings[1].gapAhead <= 0.5) ||
            (rank > 1 && p.gapAhead <= 0.5)),
      );
      gapDeltaEl.classList.toggle("delta-ahead", isGhostAhead || rank === 1);
      gapDeltaEl.classList.toggle("delta-close", isTightBattle);
    } else {
      const nextGap =
        nextGapRival && nextGapDelta
          ? `${nextGapRival} · ${nextGapDelta}`
          : nextGapRival || nextGapDelta;
      setText(gapEl, "gap", nextGap);
    }

    setText(lapEl, "lap", `VOLTA ${displayLap}/${race.totalLaps}`);
    const currentLapMs = Math.max(0, (race.elapsedTime - p.lapStartTime) * 1000);
    setText(timeEl, "time", formatTime(currentLapMs));
    if (cache.challenge !== race.challenge) {
      cache.challenge = race.challenge;
      cache.challengeTarget = race.challenge
        ? "ALVO " + formatTime(Math.round(race.challenge.seconds * 1000))
        : "";
    }
    const hasBest = Boolean(race.challenge) || p.bestLapTime !== null;
    if (cache.bestEmpty !== !hasBest) {
      cache.bestEmpty = !hasBest;
      bestEl?.classList.toggle("is-empty", !hasBest);
    }
    setText(
      bestEl,
      "best",
      race.challenge
        ? cache.challengeTarget
        : hasBest
          ? `MELHOR ${formatTime(p.bestLapTime * 1000)}`
          : "MELHOR --:--.---",
    );

    const kmh = Math.round(p.speed * 3.6);
    setText(speedEl, "speed", String(kmh).padStart(3, "0"));
    setText(gearEl, "gear", String(p.gear));
    gearEl.classList.toggle("pop", gearPopTimer > 0);

    updateShiftLeds(p.rpmRatio, nowMs);
    updateErsSegments(p, nowMs);
    const cue = speedCue(p);
    if (cache.speedCue !== cue) {
      cache.speedCue = cue;
      speedEl.dataset.cue = cue;
    }
  }

  function updateCurveIndicator(samples, p, dt, activeDifficulty = difficulty) {
    if (!curveWarnEl) return;
    if (activeDifficulty === "pro") {
      curveHoldTimer = 0;
      curveShownFor = 0;
      curveWarnEl.classList.remove("visible", "medium", "hard");
      return;
    }
    const warning = getAssistCornerWarning(samples, p.speed, p.aeroMode, activeDifficulty);
    const SEVERITY_RANK = { mild: 0, medium: 1, hard: 2 };
    const detected = warning !== null && (activeDifficulty === "guided" || warning.autoBrake > 0);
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
    const warnKey = `${lastCurveLabel}:${activeDifficulty}`;
    if (lastCurveLabel && curveWarnEl.dataset.direction !== warnKey) {
      renderBrakeWarning(curveWarnEl, lastCurveLabel, activeDifficulty === "guided");
      curveWarnEl.dataset.direction = warnKey;
    }
    curveWarnEl.classList.toggle("visible", showCurve);
    curveWarnEl.classList.toggle("medium", lastCurveSeverity === "medium");
    curveWarnEl.classList.toggle("hard", lastCurveSeverity === "hard");
  }

  function updateAero(p) {
    const isModeX = p.aeroMode === "X";
    const nextAero = isModeX ? "X · RETA" : "Z · CURVA";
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

    return isModeX;
  }

  function updateBannersAndWarnings(race, p, perfInfo, dt, countdown = null) {
    const isModeX = updateAero(p);
    if (aeroAssistTimer > 0) {
      aeroAssistTimer = p.aeroMode === assistedAeroMode ? Math.max(0, aeroAssistTimer - dt) : 0;
      if (aeroAssistTimer === 0 && aeroAssistEl) aeroAssistEl.hidden = true;
    }
    // Contextual aero hint so new players immediately grasp X (straight) vs Z (corner)
    const upcoming =
      difficulty !== "pro" || p.speed > 32 ? getUpcomingCurveSamples(race.track, p.s) : [];
    let nextAeroHint = "";
    if (countdown?.phase === "racing" && p.speed > 32) {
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

    if (firstDriveHintActive && countdown?.phase === "racing") {
      const elapsed = race.elapsedTime;
      const controls = getControlMode?.();
      firstHintEl.hidden = elapsed > 6;
      if (elapsed <= 2.5) {
        const steering = controls?.touch
          ? controls.tilt
            ? "incline para virar"
            : "use as setas para virar"
          : "use ← → para virar";
        setText(firstHintEl, "firstHint", `O carro acelera sozinho · ${steering}`);
      } else if (elapsed <= 6) {
        setText(
          firstHintEl,
          "firstHint",
          controls?.touch ? "Toque em AERO na reta" : "Use X na reta",
        );
      } else {
        firstDriveHintActive = false;
        onFirstDriveHint?.();
      }
    }

    const warningDifficulty = race.mode === "time_trial" || race.tutorial ? "pro" : difficulty;
    updateCurveIndicator(upcoming, p, dt, warningDifficulty);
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
      document.body.dataset.apexFlash = "true";
    } else if (p.apexXFlashTimer <= 0 && apexSoundPlayed) {
      apexSoundPlayed = false;
      delete document.body.dataset.apexFlash;
    }

    if (p.nearMissTimer > 0.25) {
      if (document.body.dataset.nearMiss !== "true") {
        document.body.dataset.nearMiss = "true";
      }
    } else if (document.body.dataset.nearMiss) {
      delete document.body.dataset.nearMiss;
    }

    const rushActive = Boolean(
      p.speed > 68 && (p.isBoosting || p.apexXFlashTimer > 0.1 || (p.overtakeReady && p.aeroMode === "X")),
    );
    if (cache.speedRush !== rushActive) {
      cache.speedRush = rushActive;
      if (rushActive) {
        document.body.dataset.speedRush = "true";
      } else {
        delete document.body.dataset.speedRush;
      }
    }

    if (duelEl && duelLabelEl && duelDistEl && duelBarEl) {
      const won = (p.duelWinTimer || 0) > 0 && !p.finished;
      const hunting = Boolean(p.duelTargetId) && !p.finished && race.mode !== "time_trial";
      if (won) {
        duelEl.classList.remove("hidden");
        duelEl.classList.add("is-won");
        duelEl.classList.remove("is-draft");
        if (!cache.duelWonPop) {
          cache.duelWonPop = true;
          duelLabelEl.textContent = "★ DUELO";
          duelDistEl.textContent = "ULTRAPASSOU!";
          duelEl.classList.remove("pop");
          void duelEl.offsetWidth;
          duelEl.classList.add("pop");
        }
        duelBarEl.style.transform = "scaleX(1)";
      } else if (hunting) {
        cache.duelWonPop = false;
        duelEl.classList.remove("hidden", "is-won");
        const drafting = (p.duelDraftCharge || 0) > 0.2;
        duelEl.classList.toggle("is-draft", drafting);
        const distM = Math.max(1, Math.round(p.duelTargetDist || 0));
        const key = `${drafting ? "d" : "h"}-${distM}`;
        if (cache.duelKey !== key) {
          cache.duelKey = key;
          duelLabelEl.textContent = drafting ? "▸ VÁCUO" : "▸ ALVO";
          duelDistEl.textContent = `${distM}m`;
        }
        const barRatio = drafting
          ? Math.max(0.15, Math.min(1, p.duelDraftCharge || 0))
          : Math.max(0.06, Math.min(1, 1 - distM / 125));
        duelBarEl.style.transform = `scaleX(${barRatio.toFixed(3)})`;
      } else if (cache.duelKey !== "" || cache.duelWonPop || !duelEl.classList.contains("hidden")) {
        cache.duelKey = "";
        cache.duelWonPop = false;
        duelEl.classList.add("hidden");
        duelEl.classList.remove("pop", "is-won", "is-draft");
      }
    }

    if (countdown?.launchResult && countdown.launchResult !== launchResultHandled) {
      launchResultHandled = countdown.launchResult;
      if (countdown.launchResult === "perfect") {
        onEventSound?.("launch_perfect");
      } else if (countdown.launchResult === "bogged") {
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

    if (
      race.lastSectorSplit &&
      race.lastSectorSplit !== lastSplitRef &&
      race.sectorBannerTimer > 0
    ) {
      lastSplitRef = race.lastSectorSplit;
      const sp = race.lastSectorSplit;
      const f1Tone = sp.badge === "purple" ? "purple" : sp.badge === "gold" ? "green" : "yellow";
      if (splitEl) {
        splitEl.classList.remove("purple", "green", "yellow");
        splitEl.classList.add(f1Tone);
        splitEl.textContent = `S${sp.sector}  ${formatSectorDelta(sp.time, sp.delta)}`;
        splitBannerTimer = 1.5;
      }
    } else {
      splitBannerTimer = Math.max(0, splitBannerTimer - dt);
    }
    const showSplit = splitBannerTimer > 0;
    if (cache.splitVisible !== showSplit) {
      cache.splitVisible = showSplit;
      splitEl?.classList.toggle("visible", showSplit);
    }
  }

  function updateStartLightsHud(countdown, race) {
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
              : "VAI!";
      } else if (race.challenge) {
        startLightsLabelEl.textContent = "FANTASMA · " + race.challenge.name;
      } else if (race.mode === "practice") {
        startLightsLabelEl.textContent = "TREINO LIVRE";
      } else if (lit >= 5 && race.mode === "race") {
        startLightsLabelEl.textContent = "USE ERS QUANDO AS LUZES APAGAREM";
      } else {
        startLightsLabelEl.textContent = "AGUARDE A LARGADA";
      }
    }
  }

  function update(race, perfInfo, dt = 1 / 60, countdown = null, saveResult = null) {
    const inMenu = countdown?.phase === "menu";
    if (cache.inMenu !== inMenu) {
      cache.inMenu = inMenu;
      hudRoot?.classList.toggle("hidden", inMenu);
      if (inMenu) {
        cache.startLightsKey = "";
        cache.broadcastActive = false;
        broadcastFrameEl?.classList.remove("active");
        if (globalThis.document?.body) globalThis.document.body.dataset.broadcast = "false";
        startLightsHudEl?.classList.add("hidden");
      }
    }
    if (inMenu) return;

    updateStartLightsHud(countdown, race);

    const p = race.player;
    const totalCars = race.cars.length;
    const rank = p.positionRank || totalCars;
    const isFinished = Boolean(p.finished) || countdown?.phase === "finished";

    if (isFinished) {
      if (!showingResults) {
        showingResults = true;
        hudRoot?.classList.add("hidden");
        renderResults(race, saveResult, {
          resultsOverlay,
          resultsTitle,
          resultsBest,
          resultsTable,
          resultsProgress,
          resultsComparison,
          resultsSectors,
          resultsGoal,
        });
      }
      return;
    }

    const nowMs = performance.now();

    if (race.tutorial) {
      updateTimingAndSpeed(race, p, rank, totalCars, nowMs);
      updateAero(p);
      return;
    }
    updateRankAndEvents(race, p, rank, dt);
    updateTimingAndSpeed(race, p, rank, totalCars, nowMs);
    updateBannersAndWarnings(race, p, perfInfo, dt, countdown);
    updateProximity(race, dt, countdown);

    cache.minimapTimer += dt;
    if (cache.minimapTimer >= 0.05) {
      cache.minimapTimer = 0;
      minimap.draw(race.cars);
    }

    if (showingResults) {
      showingResults = false;
      hudRoot?.classList.remove("hidden");
      resultsOverlay.classList.add("hidden");
    }
  }

  function resetTrackers({ firstDriveHint = false } = {}) {
    firstDriveHintActive = firstDriveHint;
    firstHintEl.hidden = true;
    lastRank = null;
    rankCalloutCooldown = 0;
    lastGear = 1;
    lastLapAnnounced = 0;
    gearPopTimer = 0;
    posDrumTimer = 0;
    apexSoundPlayed = false;
    launchResultHandled = null;
    curveHoldTimer = 0;
    curveShownFor = 0;
    lastCurveSeverity = "mild";
    pendingRank = null;
    pendingRankTimer = 0;
    lastSplitRef = null;
    splitBannerTimer = 0;
    aeroAssistTimer = 0;
    assistedAeroMode = null;
    if (aeroAssistEl) aeroAssistEl.hidden = true;
    cache.splitVisible = false;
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
    cache.proxMask = -1;
    cache.broadcastActive = false;
    broadcastFrameEl?.classList.remove("active");
    if (globalThis.document?.body) {
      globalThis.document.body.dataset.broadcast = "false";
      delete globalThis.document.body.dataset.apexFlash;
      delete globalThis.document.body.dataset.nearMiss;
      delete globalThis.document.body.dataset.speedRush;
      delete globalThis.document.body.dataset.overdrive;
    }
    cache.speedRush = false;
    cache.duelKey = "";
    cache.duelWonPop = false;
    cache.overdriveState = "";
    duelEl?.classList.add("hidden");
    duelEl?.classList.remove("pop", "is-won", "is-draft");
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
    overtakeBoxEl?.classList.remove("ready", "active");
    bestEl?.classList.add("is-empty");
    touchRailBrakeEl?.classList.remove("active");
    touchRailErsEl?.classList.remove("active");
  }

  function setTrack(nextTrack) {
    if (!nextTrack) return;
    minimap.setTrack(nextTrack);
    cache.minimapTimer = 0.05;
  }

  function setDifficulty(next) {
    difficulty = next === "pro" || next === "guided" ? next : "easy";
  }

  function notifyAssistedAero(mode) {
    if (!aeroAssistEl || (mode !== "X" && mode !== "Z")) return;
    assistedAeroMode = mode;
    aeroAssistTimer = 1.8;
    aeroAssistEl.textContent = `ASSIST. · ${mode}`;
    aeroAssistEl.hidden = false;
  }

  function toggleDebug() {
    debugVisible = !debugVisible;
    return debugVisible;
  }

  function destroy() {
    rematchBtn?.removeEventListener("click", onRematchClick);
  }

  return {
    update,
    resetTrackers,
    setTrack,
    setDifficulty,
    notifyAssistedAero,
    toggleDebug,
    isDebugVisible: () => debugVisible,
    destroy,
  };
}
