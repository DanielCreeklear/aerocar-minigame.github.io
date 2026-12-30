import { clamp } from "../../utils/math.js";

function raceProgress(car, length) {
  if (car.lap === 0 && car.s > length * 0.85) return car.s - length;
  return Math.max(0, car.lap - 1) * length + car.s;
}

export function updateRubberBanding(race, playerInput) {
  if (race.cars.length < 2) return;
  const player = race.player;
  const active =
    !race.disableRubberBanding &&
    race.difficulty !== "pro" &&
    race.elapsedTime > 4 &&
    !player.finished &&
    player.speed > 12 &&
    (playerInput?.throttle ?? 0) > 0.25;
  const playerProgress = raceProgress(player, race.track.length);
  const nearFinish = playerProgress > race.totalLaps * race.track.length - 220;

  for (const car of race.cars) {
    if (car.isPlayer) continue;
    if (!active || car.finished) {
      car.aiPaceFactor = 1;
      continue;
    }
    const gap = raceProgress(car, race.track.length) - playerProgress;
    // Preserve clean duels and leave the final straight to the drivers.
    const relief = clamp((gap - 28) / 125, 0, 1);
    const chase = clamp((-gap - 32) / 130, 0, 1);
    const ease = race.difficulty === "easy" ? 0.055 : 0.035;
    const target = nearFinish ? 1 : 1 - relief * ease + chase * 0.04;
    car.aiPaceFactor = (car.aiPaceFactor ?? 1) * 0.975 + target * 0.025;
  }
}
