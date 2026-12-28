import { clamp, wrapDelta } from "../../utils/math.js";

const MAX_TAG_DISTANCE = 95;
const MIN_TAG_DISTANCE = 4;
const GHOST_DURATION = 3.0;
const RIVAL_HOLD_DURATION = 3.2;

// Clean single-focus identification pill: ghost always has priority, closest rival shows
// clearly up to 95m with gentle distance fade and refreshes naturally during battles.
export function createDriverTag(element, project, getPlayerName, duelPinEl = null) {
  const viewport = element.ownerDocument.defaultView;
  let previousRace;
  let subject;
  let expires = 0;
  let nextAt = 0;
  let ghostSeen = false;
  let lastRivalId = null;
  let lastRivalAt = -99;

  function updateDuelPin(race, phase) {
    if (!duelPinEl) return;
    const duelId =
      phase === "racing" && !race.tutorial && !race.player?.finished
        ? race.player?.duelTargetId
        : null;
    if (!duelId) {
      duelPinEl.hidden = true;
      return;
    }
    const target = race.cars.find((c) => c.id === duelId && !c.finished);
    const point = target && project(target);
    if (!point || Math.abs(point.x) > 0.88 || point.y > 0.72 || point.y < -0.45) {
      duelPinEl.hidden = true;
      return;
    }
    const x = ((1 + point.x) * viewport.innerWidth) / 2;
    const y = ((1 - point.y) * viewport.innerHeight) / 2 + 12;
    const drafting = (race.player?.duelDraftCharge || 0) > 0.35;
    duelPinEl.classList.toggle("is-draft", drafting);
    duelPinEl.hidden = false;
    duelPinEl.style.transform =
      "translate3d(" + Math.round(x) + "px," + Math.round(y) + "px,0) translate(-50%,-100%)";
  }

  function update(race, phase) {
    const now = race.elapsedTime;
    if (race !== previousRace) {
      previousRace = race;
      subject = null;
      ghostSeen = false;
      nextAt = 0.8;
      lastRivalId = null;
      lastRivalAt = -99;
    }
    updateDuelPin(race, phase);
    if (phase !== "racing" || race.tutorial) {
      element.hidden = true;
      return;
    }
    if (now >= expires) {
      if (subject && subject !== "ghost") {
        lastRivalId = subject.id;
        lastRivalAt = now;
      }
      subject = null;
    }
    if (race.ghostSample && !ghostSeen && now > 1.2) {
      subject = "ghost";
      expires = now + GHOST_DURATION;
      nextAt = now + 4.5;
    } else if (!subject && now >= nextAt) {
      nextAt = now + 0.2;
      let best = null;
      let bestGap = MAX_TAG_DISTANCE;
      for (const car of race.cars) {
        if (car.isPlayer || car.finished) continue;
        const gap = wrapDelta(race.player.s, car.s, race.track.length);
        if (gap < MIN_TAG_DISTANCE || gap >= MAX_TAG_DISTANCE) continue;
        // Prefer a different rival briefly after one finishes showing, unless it's much closer.
        const recentlyShown = car.id === lastRivalId && now - lastRivalAt < 4.0;
        const effectiveGap = recentlyShown ? gap + 22 : gap;
        if (effectiveGap < bestGap) {
          best = car;
          bestGap = effectiveGap;
        }
      }
      if (best) {
        subject = best;
        expires = now + RIVAL_HOLD_DURATION;
      }
    }
    const ghost = subject === "ghost";
    const car = ghost ? race.ghostSample : subject;
    const point = car && project(car);
    if (!point || Math.abs(point.x) > 0.78 || point.y > 0.56 || point.y < -0.28) {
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
    } else if (!ghost) {
      element.textContent = "#" + car.number + "  " + car.name;
    }
    const gap = ghost ? 20 : wrapDelta(race.player.s, car.s, race.track.length);
    const distAlpha = ghost
      ? 0.96
      : clamp(1.05 - (gap - MIN_TAG_DISTANCE) / (MAX_TAG_DISTANCE * 1.15), 0.52, 0.96);
    element.classList.toggle("ghost", ghost);
    element.hidden = false;
    element.style.opacity = distAlpha.toFixed(2);
    const x = ((1 + point.x) * viewport.innerWidth) / 2;
    const y = ((1 - point.y) * viewport.innerHeight) / 2 - 4;
    element.style.transform =
      "translate3d(" + Math.round(x) + "px," + Math.round(y) + "px,0) translate(-50%,-100%)";
  }
  return { update };
}
