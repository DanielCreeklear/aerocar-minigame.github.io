import { formatTime } from "../../utils/math.js";
function pad2(value) {
  return String(value).padStart(2, "0");
}

export function getResultProgress(race, saveResult) {
  const lap = race.player.bestLapTime;
  if (!Number.isFinite(lap) || lap <= 0) return null;
  const previous = saveResult?.previousContextBest;
  const hasPrevious = Number.isFinite(previous) && previous > 0;
  const lapMs = Math.round(lap * 1000);
  const previousMs = hasPrevious ? Math.round(previous * 1000) : null;
  const deltaMs = hasPrevious ? lapMs - previousMs : null;
  const bestMs = hasPrevious ? Math.min(lapMs, previousMs) : lapMs;
  const comparison = !saveResult?.contextPersisted
    ? "MELHOR VOLTA DESTA SESSÃO · " + formatTime(lapMs)
    : !hasPrevious
      ? "PRIMEIRA MARCA NESTA PISTA · " + formatTime(lapMs)
      : deltaMs < 0
        ? `${(Math.abs(deltaMs) / 1000).toFixed(3).replace(".", ",")} s MAIS RÁPIDO QUE SEU RECORDE`
        : deltaMs > 0
          ? `${(deltaMs / 1000).toFixed(3).replace(".", ",")} s ACIMA DO SEU RECORDE`
          : "VOCÊ IGUALOU SEU RECORDE";
  const sectors = (race.personalBestSectors || [])
    .slice(0, 3)
    .map((time, index) =>
      Number.isFinite(time) && time > 0
        ? `S${index + 1} ${time.toFixed(3).replace(".", ",")}s`
        : null,
    )
    .filter(Boolean);
  return {
    comparison,
    sectors: sectors.length ? `MELHORES SETORES DA SESSÃO · ${sectors.join("  /  ")}` : "",
    goal: `PRÓXIMA META · BAIXAR SUA VOLTA DE ${formatTime(bestMs)}`,
  };
}

export function renderResults(
  race,
  saveResult,
  {
    resultsOverlay,
    resultsTitle,
    resultsBest,
    resultsTable,
    resultsProgress,
    resultsComparison,
    resultsSectors,
    resultsGoal,
  },
) {
  const p = race.player;
  const isSolo = race.cars.length === 1;
  if (isSolo && Number.isFinite(p.bestLapTime)) {
    if (race.challenge) {
      const delta = Math.round(p.bestLapTime * 1000) - Math.round(race.challenge.seconds * 1000);
      resultsTitle.textContent =
        delta === 0 ? "EMPATE" : delta < 0 ? "DESAFIO VENCIDO" : "TENTE DE NOVO";
      const margin = (Math.abs(delta) / 1000).toFixed(3).replace(".", ",");
      resultsBest.textContent =
        delta === 0
          ? "Mesmo tempo de " + race.challenge.name
          : margin + " s " + (delta < 0 ? "à frente de " : "atrás de ") + race.challenge.name;
    } else {
      resultsTitle.textContent =
        saveResult?.contextPersisted &&
        Number.isFinite(saveResult.previousContextBest) &&
        p.bestLapTime < saveResult.previousContextBest
          ? "NOVO RECORDE"
          : "VOLTA COMPLETA";
      resultsBest.textContent =
        race.mode === "practice"
          ? "TREINO · " + race.track.name
          : "TIME TRIAL / " + race.track.name;
    }
  } else {
    resultsTitle.textContent = `${pad2(p.positionRank)}º ${p.positionRank === 1 ? "VITÓRIA" : "CHEGADA"}`;
    const bestLabel =
      p.bestLapTime !== null
        ? `MELHOR VOLTA ${formatTime(p.bestLapTime * 1000)}`
        : "VOLTA COMPLETA";
    const pbSuffix =
      saveResult?.contextPersisted &&
      Number.isFinite(saveResult.previousContextBest) &&
      p.bestLapTime < saveResult.previousContextBest
        ? " / NOVO RECORDE"
        : "";
    const storageWarn =
      saveResult && saveResult.persisted === false ? " (SEM ARMAZENAMENTO LOCAL)" : "";
    resultsBest.textContent = `${bestLabel}${pbSuffix}${storageWarn}`;
  }

  const progress = getResultProgress(race, saveResult);
  if (resultsProgress) resultsProgress.hidden = !progress;
  if (resultsComparison) resultsComparison.textContent = progress?.comparison || "";
  if (resultsSectors) resultsSectors.textContent = progress?.sectors || "";
  if (resultsGoal) resultsGoal.textContent = progress?.goal || "";

  const rows = race.standings.map((car) => {
    const tr = document.createElement("tr");
    if (car.isPlayer) tr.className = "is-player";
    const posTd = document.createElement("td");
    posTd.textContent = pad2(car.positionRank);
    const nameTd = document.createElement("td");
    nameTd.textContent = `#${car.number} ${car.name.toUpperCase()}`;
    const timeTd = document.createElement("td");
    timeTd.style.textAlign = "right";
    timeTd.textContent =
      isSolo && Number.isFinite(car.bestLapTime)
        ? formatTime(Math.round(car.bestLapTime * 1000))
        : car.finished
          ? formatTime(car.totalTime * 1000)
          : `+${car.gapToLeader.toFixed(2)}s`;
    tr.append(posTd, nameTd, timeTd);
    return tr;
  });
  resultsTable.replaceChildren(...rows);

  resultsOverlay.classList.remove("hidden");
}
