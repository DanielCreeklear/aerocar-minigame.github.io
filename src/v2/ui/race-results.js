import { formatTime } from "../../utils/math.js";
function pad2(value) {
  return String(value).padStart(2, "0");
}
export function renderResults(
  race,
  saveResult,
  { resultsOverlay, resultsTitle, resultsBest, resultsTable },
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
      resultsTitle.textContent = saveResult?.isNewPersonalBest ? "NOVO RECORDE" : "VOLTA COMPLETA";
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
