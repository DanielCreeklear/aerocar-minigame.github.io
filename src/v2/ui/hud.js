import { formatTime, wrapDelta } from "../../utils/math.js";
import { sampleTrackAtS } from "../tracks/geometry.js";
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

export function createHud({ track, onRematch, onEventSound }) {
  const hudRoot = document.getElementById("race-hud");
  const posEl = document.getElementById("hud-pos");
  const totalEl = document.getElementById("hud-total");
  const gapEl = document.getElementById("hud-gap");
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
  const aeroBtnEl = document.getElementById("btn-aero");
  const sectorEl = document.getElementById("hud-sector");
  const curveWarnEl = document.getElementById("hud-curve-warn");
  const debugEl = document.getElementById("hud-debug");
  const splitEl = document.getElementById("hud-sector-split");
  const finalLapEl = document.getElementById("hud-final-lap");
  const apexXEl = document.getElementById("hud-apex-x");
  const driftEl = document.getElementById("hud-drift");
  const nearMissEl = document.getElementById("hud-near-miss");
  const overtakeEl = document.getElementById("hud-overtake");
  const slipstreamEl = document.getElementById("hud-slipstream");
  const surfaceWarnEl = document.getElementById("hud-surface-warn");
  const posDeltaEl = document.getElementById("hud-pos-delta");
  const gripVignetteEl = document.getElementById("grip-vignette");
  const speedLinesEl = document.getElementById("speed-lines");
  const proxLeftEl = document.getElementById("prox-left");
  const proxRightEl = document.getElementById("prox-right");
  const proxRearEl = document.getElementById("prox-rear");
  const resultsOverlay = document.getElementById("results-overlay");
  const resultsTable = document.getElementById("results-table");
  const resultsTitle = document.getElementById("results-title");
  const resultsBest = document.getElementById("results-best");
  const rematchBtn = document.getElementById("btn-rematch");
  const minimap = createTrackMinimap(document.getElementById("hud-minimap"), track);

  const ersNodes = createSegmentPool(ersSegmentsEl, ERS_SEGMENTS, "ers-seg");
  const shiftNodes = createSegmentPool(shiftLedsEl, SHIFT_LEDS, "shift-led");

  let showingResults = false;
  let lastRank = null;
  let lastGear = 1;
  let lastLapAnnounced = 0;
  let gearPopTimer = 0;
  let posDrumTimer = 0;
  let deltaBannerText = "";
  let deltaBannerLost = false;
  let apexSoundPlayed = false;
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
  const callouts = createCalloutScheduler();

  function onRematchClick() {
    showingResults = false;
    resetTrackers();
    resultsOverlay.classList.add("hidden");
    onRematch?.();
  }

  rematchBtn?.addEventListener("click", onRematchClick);

  function updateProximity(race) {
    const p = race.player;
    let nearLeft = false;
    let nearRight = false;
    let nearRear = false;

    for (const car of race.cars) {
      if (car.id === p.id) continue;
      const ds = wrapDelta(p.s, car.s, race.track.length);
      const dd = car.d - p.d;
      if (Math.abs(ds) < 6 && Math.abs(dd) < 4.8) {
        if (dd < -0.5) nearLeft = true;
        if (dd > 0.5) nearRight = true;
      }
      if (ds < -2.2 && ds > -11 && Math.abs(dd) < 3.6) {
        nearRear = true;
      }
    }

    proxLeftEl.classList.toggle("visible", nearLeft);
    proxRightEl.classList.toggle("visible", nearRight);
    proxRearEl.classList.toggle("visible", nearRear);
  }

  function updateErsSegments(car, nowMs) {
    const pct = Math.round(car.ersEnergy * 100);
    const filled = Math.round(car.ersEnergy * ERS_SEGMENTS);
    const low = pct < 25;
    const blink = Math.floor(nowMs / 100) % 2 === 0;

    for (let i = 0; i < ersNodes.length; i++) {
      const node = ersNodes[i];
      node.className = "ers-seg";
      if (i >= filled) continue;
      if (car.isHarvesting) node.classList.add("regen");
      else if (car.isBoosting && i === filled - 1 && blink) node.classList.add("pulse");
      else if (low) node.classList.add("low");
      else node.classList.add("on");
    }

    if (car.isHarvesting) ersTagEl.textContent = "ERS REGEN";
    else if (car.isBoosting) ersTagEl.textContent = car.overtakeReady ? "OVERTAKE!" : "ERS BOOST";
    else if (car.overtakeReady) ersTagEl.textContent = `OVERTAKE · ${pct}%`;
    else ersTagEl.textContent = `ERS ${pct}%`;
  }

  function updateShiftLeds(rpmRatio, nowMs) {
    const lit = Math.round(((rpmRatio - 0.18) / 0.82) * SHIFT_LEDS);
    const redlineFlash = rpmRatio > 0.91 && Math.floor(nowMs / 70) % 2 === 0;
    for (let i = 0; i < shiftNodes.length; i++) {
      const node = shiftNodes[i];
      node.className = "shift-led";
      if (i >= lit && !redlineFlash) continue;
      if (i >= 8) node.classList.add("red");
      else if (i >= 4) node.classList.add("gold");
      else node.classList.add("ivory");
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
        deltaBannerText = `${deltaBannerLost ? "▼" : "▲"} P${rank}`;
        posDeltaEl.textContent = deltaBannerText;
        posDeltaEl.classList.toggle("lost", deltaBannerLost);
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
    posEl.textContent = pad2(rank);
    posEl.classList.toggle("drum", posDrumTimer > 0);
    totalEl.textContent = `/ ${pad2(totalCars)}`;

    if (rank === 1) {
      const second = race.standings[1];
      gapEl.textContent = second ? `LÍDER · -${second.gapAhead.toFixed(2)}s` : "LÍDER";
    } else {
      const ahead = race.standings[rank - 2];
      gapEl.textContent = ahead
        ? `#${ahead.number} ${ahead.name.toUpperCase()} · +${p.gapAhead.toFixed(2)}s`
        : `+${p.gapAhead.toFixed(2)}s`;
    }

    lapEl.textContent = `LAP ${displayLap}/${race.totalLaps}`;
    const currentLapMs = Math.max(0, (race.elapsedTime - p.lapStartTime) * 1000);
    timeEl.textContent = formatTime(currentLapMs);
    bestEl.textContent =
      p.bestLapTime !== null ? `BEST ${formatTime(p.bestLapTime * 1000)}` : "BEST --:--.---";

    const kmh = Math.round(p.speed * 3.6);
    speedEl.textContent = String(kmh).padStart(3, "0");
    gearEl.textContent = String(p.gear);
    gearEl.classList.toggle("pop", gearPopTimer > 0);

    updateShiftLeds(p.rpmRatio, nowMs);
    updateErsSegments(p, nowMs);
    return kmh;
  }

  function updateCurveIndicator(race, p, dt) {
    if (!curveWarnEl) return;
    const speedScale = Math.max(0.75, Math.min(1.45, p.speed / 60));
    const distances = [36, 68, 104, 138];
    let peakCurv = 0;
    for (const d of distances) {
      const sample = sampleTrackAtS(race.track, p.s + d * speedScale);
      if (Math.abs(sample.curvature) > Math.abs(peakCurv)) {
        peakCurv = sample.curvature;
      }
    }

    const SEVERITY_RANK = { mild: 0, medium: 1, hard: 2 };
    const absCurv = Math.abs(peakCurv);
    const detected = absCurv >= 0.0062 && p.speed >= 22;
    const visible = curveShownFor > 0;
    if (detected) {
      const isRight = peakCurv > 0;
      const arrow = isRight ? "▶" : "◀";
      let severity = "mild";
      let label = arrow;
      if (absCurv >= 0.0115) {
        severity = "hard";
        label = isRight ? `FREIO ${arrow}${arrow}${arrow}` : `${arrow}${arrow}${arrow} FREIO`;
      } else if (absCurv >= 0.008) {
        severity = "medium";
        label = `${arrow}${arrow}`;
      }
      // While visible, only escalate severity so the label doesn't jitter between levels.
      const escalate = SEVERITY_RANK[severity] > SEVERITY_RANK[lastCurveSeverity];
      if (!visible || escalate || curveShownFor >= 1.6) {
        lastCurveSeverity = severity;
        lastCurveLabel = label;
      }
      curveHoldTimer = Math.max(curveHoldTimer, 0.7);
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
    if (lastCurveLabel && curveWarnEl.textContent !== lastCurveLabel) {
      curveWarnEl.textContent = lastCurveLabel;
    }
    curveWarnEl.classList.toggle("visible", showCurve);
    curveWarnEl.classList.toggle("medium", lastCurveSeverity === "medium");
    curveWarnEl.classList.toggle("hard", lastCurveSeverity === "hard");
  }

  function updateBannersAndWarnings(race, p, kmh, perfInfo, dt) {
    const isModeX = p.aeroMode === "X";
    aeroEl.textContent = isModeX ? "X · LOW DRAG" : "Z · DOWNFORCE";
    aeroEl.classList.toggle("mode-x", isModeX);
    aeroPanelEl?.classList.toggle("mode-x", isModeX);
    if (aeroBtnEl) {
      aeroBtnEl.textContent = `AERO ${p.aeroMode}`;
      aeroBtnEl.classList.toggle("mode-x", isModeX);
    }

    const displaySector = p.lap === 0 ? 1 : p.sector;
    sectorEl.textContent = SECTOR_NAMES[displaySector] || "AURORA";
    updateCurveIndicator(race, p, dt);
    if (debugEl) {
      debugEl.classList.toggle("hidden", !debugVisible);
      debugEl.textContent = perfInfo;
    }

    if (p.apexXFlashTimer > 0 && !apexSoundPlayed) {
      apexSoundPlayed = true;
      onEventSound?.("apex_x");
    } else if (p.apexXFlashTimer <= 0) {
      apexSoundPlayed = false;
    }

    // Edge-triggered events feed the scheduler once; it guarantees a readable on-screen time.
    if (p.apexXFlashTimer > 0 && prevApexTimer <= 0) callouts.trigger("apex");
    prevApexTimer = p.apexXFlashTimer;
    const nearMiss = p.nearMissTimer || 0;
    if (nearMiss > prevNearMissTimer + 0.05) callouts.trigger("nearMiss");
    prevNearMissTimer = nearMiss;

    if (race.lastSectorSplit && race.lastSectorSplit !== lastSplitRef && race.sectorBannerTimer > 0) {
      lastSplitRef = race.lastSectorSplit;
      const sp = race.lastSectorSplit;
      if (splitEl) {
        splitEl.classList.remove("purple", "gold", "red");
        splitEl.classList.add(sp.badge);
        splitEl.textContent = `S${sp.sector}  ${formatSectorDelta(sp.time, sp.delta)}`;
      }
      callouts.trigger("split");
    }

    // Level-triggered states are debounced, held, and cooled down by the scheduler.
    const offTrack = p.surfaceType === "runoff";
    callouts.setState("offTrack", offTrack);
    callouts.setState("drift", Boolean(p.isDrifting));
    callouts.setState("overtake", p.overtakeReady && !p.isBoosting);
    callouts.setState("slipstream", p.slipstreamActive);

    surfaceWarnEl.textContent = "FORA DA PISTA";

    // Single-slot feed: at most ONE center callout at a time, each kept long enough to read.
    const activeKind = callouts.step(dt);
    const tagByKind = {
      finalLap: finalLapEl,
      offTrack: surfaceWarnEl,
      apex: apexXEl,
      delta: posDeltaEl,
      nearMiss: nearMissEl,
      split: splitEl,
      drift: driftEl,
      overtake: overtakeEl,
      slipstream: slipstreamEl,
    };
    for (const [kind, tag] of Object.entries(tagByKind)) {
      tag?.classList.toggle("visible", kind === activeKind);
    }

    const hitActive = p.wallHitTimer > 0.1 || p.carHitTimer > 0.1;
    gripVignetteEl.classList.toggle("active", offTrack || hitActive);
    speedLinesEl?.classList.toggle("active", p.isBoosting || kmh > 265);
  }

  function update(race, perfInfo, dt = 1 / 60, countdown = null, saveResult = null) {
    const inMenu = countdown?.phase === "menu";
    hudRoot?.classList.toggle("hidden", inMenu);
    if (inMenu) {
      speedLinesEl?.classList.remove("active");
      return;
    }

    const p = race.player;
    const totalCars = race.cars.length;
    const rank = p.positionRank || totalCars;
    const nowMs = performance.now();

    updateRankAndEvents(race, p, rank, dt);
    const kmh = updateTimingAndSpeed(race, p, rank, totalCars, nowMs);
    updateBannersAndWarnings(race, p, kmh, perfInfo, dt);
    updateProximity(race);
    minimap.draw(race.cars);

    if (p.finished && !showingResults) {
      showingResults = true;
      renderResults(race, saveResult);
    } else if (!p.finished && showingResults) {
      showingResults = false;
      resultsOverlay.classList.add("hidden");
    }
  }

  function renderResults(race, saveResult) {
    const p = race.player;
    resultsTitle.textContent = `${pad2(p.positionRank)} · ${p.positionRank === 1 ? "VITÓRIA" : "CHEGADA"}`;
    const bestLabel =
      p.bestLapTime !== null
        ? `MELHOR VOLTA: ${formatTime(p.bestLapTime * 1000)}`
        : "VOLTA COMPLETA";
    const pbSuffix = saveResult?.isNewPersonalBest ? " · NOVO RECORDE!" : "";
    const storageWarn =
      saveResult && saveResult.persisted === false ? " (SEM ARMAZENAMENTO LOCAL)" : "";
    resultsBest.textContent = `${bestLabel}${pbSuffix}${storageWarn}`;

    resultsTable.innerHTML = race.standings
      .map((car) => {
        const mark = car.isPlayer ? ' class="is-player"' : "";
        const timeStr = car.finished
          ? formatTime(car.totalTime * 1000)
          : `+${car.gapToLeader.toFixed(2)}s`;
        return `<tr${mark}>
          <td>${pad2(car.positionRank)}</td>
          <td>#${car.number} ${car.name.toUpperCase()}</td>
          <td>${timeStr}</td>
        </tr>`;
      })
      .join("");

    resultsOverlay.classList.remove("hidden");
  }

  function resetTrackers() {
    lastRank = null;
    lastGear = 1;
    lastLapAnnounced = 0;
    gearPopTimer = 0;
    posDrumTimer = 0;
    apexSoundPlayed = false;
    curveHoldTimer = 0;
    curveShownFor = 0;
    lastCurveSeverity = "mild";
    pendingRank = null;
    pendingRankTimer = 0;
    prevApexTimer = 0;
    prevNearMissTimer = 0;
    lastSplitRef = null;
    callouts.reset();
  }

  function toggleDebug() {
    debugVisible = !debugVisible;
    return debugVisible;
  }

  function destroy() {
    rematchBtn?.removeEventListener("click", onRematchClick);
  }

  return { update, resetTrackers, toggleDebug, destroy };
}
