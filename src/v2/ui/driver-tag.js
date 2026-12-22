import { wrapDelta } from "../../utils/math.js";

// One short identification at a time. A ghost always has priority.
export function createDriverTag(element, project, getPlayerName) {
  const viewport = element.ownerDocument.defaultView;
  let previousRace;
  let subject;
  let expires = 0;
  let nextAt = 0;
  let ghostSeen = false;
  const seen = new Set();

  function update(race, phase) {
    const now = race.elapsedTime;
    if (race !== previousRace) {
      previousRace = race;
      subject = null;
      ghostSeen = false;
      nextAt = 3;
      seen.clear();
    }
    if (phase !== "racing" || race.tutorial) {
      element.hidden = true;
      return;
    }
    if (now >= expires) subject = null;
    if (race.ghostSample && !ghostSeen && now > 1.2) {
      subject = "ghost";
      expires = now + 3;
      nextAt = now + 10;
    } else if (!subject && now >= nextAt) {
      nextAt = now + 0.4;
      let closest = 28;
      for (const car of race.cars) {
        if (car.isPlayer || car.finished || seen.has(car.id)) continue;
        const gap = wrapDelta(race.player.s, car.s, race.track.length);
        if (gap > 5 && gap < closest) {
          subject = car;
          closest = gap;
        }
      }
      if (subject) expires = now + 2;
    }
    const ghost = subject === "ghost";
    const car = ghost ? race.ghostSample : subject;
    const point = car && project(car);
    if (!point || Math.abs(point.x) > 0.72 || point.y > 0.51 || point.y < -0.25) {
      element.hidden = true;
      return;
    }
    if (ghost && !ghostSeen) {
      const player = getPlayerName()?.trim();
      element.textContent = race.challenge
        ? "VS  " + race.challenge.name
        : player
          ? player + " · MELHOR VOLTA"
          : "SUA MELHOR VOLTA";
      ghostSeen = true;
    } else if (!ghost && !seen.has(car.id)) {
      element.textContent = "#" + car.number + "  " + car.name;
      seen.add(car.id);
      nextAt = now + 10;
    }
    element.classList.toggle("ghost", ghost);
    element.hidden = false;
    const x = ((1 + point.x) * viewport.innerWidth) / 2;
    const y = ((1 - point.y) * viewport.innerHeight) / 2;
    element.style.transform =
      "translate3d(" + Math.round(x) + "px," + Math.round(y) + "px,0) translate(-50%,-100%)";
  }
  return { update };
}
