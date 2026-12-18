import { formatTime, wrapDelta } from "../../utils/math.js";
import { sampleTrackAtS } from "../tracks/geometry.js";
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
  let finalLapTimer = 0;
  let gearPopTimer = 0;
  let posDrumTimer = 0;
  let deltaBannerText = "";
  let deltaBannerLost = false;
  let deltaTimer = 0;
  let apexSoundPlayed = false;
  let debugVisible = false;
  let curveHoldTimer = 0;
  let lastCurveSeverity = "mild";
  let lastCurveLabel = "";
  let driftAccum = 0;
  let driftHoldTimer = 0;
  let offTrackAccum = 0;
  let slipstreamAccum = 0;
  let overtakeAccum = 0;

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
    if (lastRank !== null && rank !== lastRank && race.elapsedTime > 0.5) {
      deltaBannerLost = rank > lastRank;
      deltaBannerText = `${deltaBannerLost ? "▼" : "▲"} P${rank}`;
      deltaTimer = 1.6;
      if (!deltaBannerLost) {
        posDrumTimer = 0.22;
        onEventSound?.("overtake");
      }
    }
    lastRank = rank;

    if (p.gear !== lastGear && p.speed > 5) {
      gearPopTimer = 0.12;
      lastGear = p.gear;
    }

    if (p.lap === race.totalLaps && lastLapAnnounced < race.totalLaps) {
      lastLapAnnounced = race.totalLaps;
      finalLapTimer = 2.2;
      onEventSound?.("final_lap");
    }

    deltaTimer = Math.max(0, deltaTimer - dt);
    gearPopTimer = Math.max(0, gearPopTimer - dt);
    posDrumTimer = Math.max(0, posDrumTimer - dt);
    finalLapTimer = Math.max(0, finalLapTimer - dt);

    posDeltaEl.textContent = deltaBannerText;
    posDeltaEl.classList.toggle("lost", deltaBannerLost);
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

    const absCurv = Math.abs(peakCurv);
    if (absCurv >= 0.0062 && p.speed >= 22) {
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
      lastCurveSeverity = severity;
      lastCurveLabel = label;
      curveHoldTimer = 0.36;
    } else {
      curveHoldTimer = Math.max(0, curveHoldTimer - dt);
    }

    const showCurve = curveHoldTimer > 0 && p.speed >= 14;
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

    // Debounce noisy per-frame states so callouts glide in smoothly instead of flickering.
    const offTrack = p.surfaceType === "runoff";
    offTrackAccum = offTrack ? offTrackAccum + dt : 0;
    driftAccum = p.isDrifting ? driftAccum + dt : 0;
    if (driftAccum >= 0.22) {
      driftHoldTimer = 0.65;
    } else {
      driftHoldTimer = Math.max(0, driftHoldTimer - dt);
    }
    slipstreamAccum = p.slipstreamActive ? slipstreamAccum + dt : 0;
    overtakeAccum = p.overtakeReady && !p.isBoosting ? overtakeAccum + dt : 0;

    const showSplit = Boolean(race.sectorBannerTimer > 0 && race.lastSectorSplit);
    if (splitEl && showSplit) {
      const sp = race.lastSectorSplit;
      splitEl.classList.remove("purple", "gold", "red");
      splitEl.classList.add(sp.badge);
      splitEl.textContent = `S${sp.sector}  ${formatSectorDelta(sp.time, sp.delta)}`;
    }

    surfaceWarnEl.textContent = "FORA DA PISTA";

    // Single-slot priority feed: show at most ONE center callout at a time for a calm, uncluttered HUD.
    let activeTag = null;
    if (finalLapTimer > 0) activeTag = finalLapEl;
    else if (offTrackAccum >= 0.18) activeTag = surfaceWarnEl;
    else if (p.apexXFlashTimer > 0) activeTag = apexXEl;
    else if (deltaTimer > 0) activeTag = posDeltaEl;
    else if ((p.nearMissTimer || 0) > 0) activeTag = nearMissEl;
    else if (showSplit) activeTag = splitEl;
    else if (driftHoldTimer > 0) activeTag = driftEl;
    else if (overtakeAccum >= 0.3) activeTag = overtakeEl;
    else if (slipstreamAccum >= 0.25) activeTag = slipstreamEl;

    const allTags = [
      finalLapEl,
      surfaceWarnEl,
      apexXEl,
      posDeltaEl,
      nearMissEl,
      splitEl,
      driftEl,
      overtakeEl,
      slipstreamEl,
    ];
    for (const tag of allTags) {
      tag?.classList.toggle("visible", tag === activeTag);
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
    finalLapTimer = 0;
    gearPopTimer = 0;
    posDrumTimer = 0;
    deltaTimer = 0;
    apexSoundPlayed = false;
    curveHoldTimer = 0;
    driftAccum = 0;
    driftHoldTimer = 0;
    offTrackAccum = 0;
    slipstreamAccum = 0;
    overtakeAccum = 0;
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
