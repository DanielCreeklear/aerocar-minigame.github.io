import { formatTime } from "../../utils/math.js";

// Targets follow reproducible solo laps with the current and legacy rules (seed 42).
// Reference times: Ponte 34.383, Cais 30.283, Salinas 37.167, Serra 31.417, Carrossel 29.683.
const TARGET_TIMES = {
  "aurora-prototype": [43000, 36000, 32500, 30500],
  "port-meridian": [38000, 32000, 28500],
  "hyperion-flats": [46500, 39000, 35000],
  "serra-apice": [39500, 33000, 29500],
  "helios-arena": [37000, 31000, 28000],
};
const MEDAL_NAMES = ["Bronze", "Prata", "Ouro", "Platina"];

export function getMedalProgress(trackId, bestLapSeconds) {
  if (!Object.hasOwn(TARGET_TIMES, trackId)) return null;
  const times = TARGET_TIMES[trackId];
  const bestMs =
    Number.isFinite(bestLapSeconds) && bestLapSeconds > 0
      ? Math.round(bestLapSeconds * 1000)
      : null;
  const visibleTimes = bestMs !== null && bestMs <= times[2] ? times : times.slice(0, 3);
  const targets = visibleTimes.map((timeMs, index) => ({ name: MEDAL_NAMES[index], timeMs }));
  const next = targets.find((target) => bestMs === null || bestMs > target.timeMs);
  const earned = targets.filter((target) => bestMs !== null && bestMs <= target.timeMs).at(-1);
  const gap = next && bestMs !== null ? (bestMs - next.timeMs) / 1000 : null;
  const goal =
    gap !== null
      ? `Faltam ${gap.toFixed(3).replace(".", ",")} s para ${next.name === "Ouro" ? "o" : "a"} ${next.name.toLowerCase()}`
      : next
        ? "Primeira meta · Bronze"
        : "Todas as medalhas conquistadas";
  return {
    goal: earned ? `Medalha de ${earned.name.toLowerCase()} · ${goal}` : goal,
    targets: targets.map(({ name, timeMs }) => `${name} ${formatTime(timeMs)}`).join(" · "),
  };
}

export function renderMedalProgress(element, trackId, bestLapSeconds, heading = "") {
  const progress = getMedalProgress(trackId, bestLapSeconds);
  element.hidden = !progress;
  if (!progress) return;
  const goal = document.createElement("strong");
  const targets = document.createElement("small");
  goal.textContent = progress.goal;
  targets.textContent = heading + progress.targets;
  element.replaceChildren(goal, targets);
}
