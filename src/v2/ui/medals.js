import { formatTime } from "../../utils/math.js";

// A replayable reference lap on Ponte do Poente takes 34.383 s in both supported rulesets.
const PONTE_TARGETS = [
  { name: "Bronze", timeMs: 43000 },
  { name: "Prata", timeMs: 36000 },
  { name: "Ouro", timeMs: 32500 },
  { name: "Platina", timeMs: 30500 },
];

export function getMedalProgress(trackId, bestLapSeconds) {
  if (trackId !== "aurora-prototype") return null;
  const bestMs =
    Number.isFinite(bestLapSeconds) && bestLapSeconds > 0
      ? Math.round(bestLapSeconds * 1000)
      : null;
  const targets =
    bestMs !== null && bestMs <= PONTE_TARGETS[2].timeMs
      ? PONTE_TARGETS
      : PONTE_TARGETS.slice(0, -1);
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
