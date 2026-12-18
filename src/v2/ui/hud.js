import { formatTime, wrapDelta } from "../../utils/math.js";

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function createHud({ onRematch }) {
  const posEl = document.getElementById("hud-pos");
  const totalEl = document.getElementById("hud-total");
  const gapEl = document.getElementById("hud-gap");
  const lapEl = document.getElementById("hud-lap");
  const timeEl = document.getElementById("hud-time");
  const bestEl = document.getElementById("hud-best");
  const speedEl = document.getElementById("hud-speed");
  const gearEl = document.getElementById("hud-gear");
  const ersFillEl = document.getElementById("hud-ers-fill");
  const aeroEl = document.getElementById("hud-aero");
  const aeroBtnEl = document.getElementById("btn-aero");
  const sectorEl = document.getElementById("hud-sector");
  const slipstreamEl = document.getElementById("hud-slipstream");
  const surfaceWarnEl = document.getElementById("hud-surface-warn");
  const posDeltaEl = document.getElementById("hud-pos-delta");
  const gripVignetteEl = document.getElementById("grip-vignette");
  const proxLeftEl = document.getElementById("prox-left");
  const proxRightEl = document.getElementById("prox-right");
  const proxRearEl = document.getElementById("prox-rear");
  const countdownEl = document.getElementById("countdown-banner");
  const resultsOverlay = document.getElementById("results-overlay");
  const resultsTable = document.getElementById("results-table");
  const resultsTitle = document.getElementById("results-title");
  const resultsBest = document.getElementById("results-best");
  const rematchBtn = document.getElementById("btn-rematch");

  let showingResults = false;
  let lastRank = null;
  let deltaBannerText = "";
  let deltaBannerLost = false;
  let deltaTimer = 0;

  function onRematchClick() {
    showingResults = false;
    lastRank = null;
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

  function updateCountdown(countdown) {
    if (!countdownEl) return;
    if (!countdown || (countdown.phase === "racing" && countdown.goFlashTimer <= 0)) {
      countdownEl.classList.add("hidden");
      return;
    }
    countdownEl.classList.remove("hidden");
    if (countdown.phase === "racing") {
      countdownEl.textContent = "GO!";
      countdownEl.classList.add("go");
    } else {
      countdownEl.textContent = String(countdown.displayNumber);
      countdownEl.classList.remove("go");
    }
  }

  function update(race, perfInfo, dt = 1 / 60, countdown = null, saveResult = null) {
    const p = race.player;
    const totalCars = race.cars.length;
    const displayLap = Math.max(1, Math.min(p.lap || 1, race.totalLaps));
    const rank = p.positionRank || totalCars;

    if (lastRank !== null && rank !== lastRank && race.elapsedTime > 0.5) {
      deltaBannerLost = rank > lastRank;
      deltaBannerText = `${deltaBannerLost ? "▼" : "▲"} P${rank}`;
      deltaTimer = 1.6;
    }
    lastRank = rank;

    if (deltaTimer > 0) {
      deltaTimer = Math.max(0, deltaTimer - dt);
      posDeltaEl.textContent = deltaBannerText;
      posDeltaEl.classList.toggle("lost", deltaBannerLost);
      posDeltaEl.classList.add("visible");
    } else {
      posDeltaEl.classList.remove("visible");
    }

    posEl.textContent = pad2(rank);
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

    const ersPct = Math.round(p.ersEnergy * 100);
    ersFillEl.style.width = `${ersPct}%`;
    ersFillEl.classList.toggle("active", p.isBoosting);

    const isModeX = p.aeroMode === "X";
    aeroEl.textContent = isModeX ? "X · RETA" : "Z · CURVA";
    aeroEl.classList.toggle("mode-x", isModeX);
    if (aeroBtnEl) {
      aeroBtnEl.textContent = `AERO ${p.aeroMode}`;
      aeroBtnEl.classList.toggle("mode-x", isModeX);
    }

    const sectorNames = {
      1: "S1 · GRANDSTAND",
      2: "S2 · SUNSET BRIDGE",
      3: "S3 · HARBOR DISTRICT",
    };
    sectorEl.textContent = `${sectorNames[p.sector] || "AURORA"} · ${perfInfo}`;
    slipstreamEl.classList.toggle("visible", p.slipstreamActive);

    const offTrack = p.surfaceType === "runoff";
    const heavySlide = Math.abs(p.slipAngle) > 0.2 && p.speed > 18;
    const hitActive = p.wallHitTimer > 0.1 || p.carHitTimer > 0.1;
    surfaceWarnEl.textContent = offTrack ? "FORA DA PISTA" : "LIMITE DE ADERÊNCIA";
    surfaceWarnEl.classList.toggle("visible", offTrack || heavySlide);
    gripVignetteEl.classList.toggle("active", offTrack || hitActive);

    updateProximity(race);
    updateCountdown(countdown);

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
    deltaTimer = 0;
  }

  function destroy() {
    rematchBtn?.removeEventListener("click", onRematchClick);
  }

  return { update, resetTrackers, destroy };
}
