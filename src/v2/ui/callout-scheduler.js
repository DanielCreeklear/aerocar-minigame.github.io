/**
 * Single-slot HUD callout scheduler.
 *
 * Guarantees that every callout stays on screen long enough to be read:
 * - Events (edge-triggered) show for a fixed `duration`.
 * - States (level-triggered) must be held for `debounce` before appearing, stay at least
 *   `minHold` once shown, linger for `linger` after the condition ends, and then respect a
 *   `cooldown` so drafting in/out of a slipstream doesn't make the banner blink.
 * - Only `critical` callouts may interrupt another callout before its minimum time.
 */
export const CALLOUT_DEFS = {
  finalLap: { type: "event", priority: 100, critical: true, duration: 2.8 },
  launchPerfect: { type: "event", priority: 95, critical: true, duration: 2.2 },
  offTrack: {
    type: "state",
    priority: 90,
    critical: true,
    debounce: 0.25,
    minHold: 1.4,
    linger: 0.6,
    cooldown: 0.8,
  },
  launchBogged: { type: "event", priority: 75, duration: 1.7 },
  apex: { type: "event", priority: 70, duration: 2.0 },
  delta: { type: "event", priority: 65, duration: 2.2 },
  nearMiss: { type: "event", priority: 60, duration: 1.8 },
  split: { type: "event", priority: 55, duration: 2.4 },
  drift: {
    type: "state",
    priority: 40,
    debounce: 0.3,
    minHold: 1.6,
    linger: 0.9,
    cooldown: 2.0,
  },
  overtake: {
    type: "state",
    priority: 30,
    debounce: 0.45,
    minHold: 2.0,
    linger: 0.8,
    cooldown: 5.0,
  },
  slipstream: {
    type: "state",
    priority: 20,
    debounce: 0.45,
    minHold: 1.8,
    linger: 0.9,
    cooldown: 5.0,
  },
};

// Events that wait in the queue longer than this are dropped as stale.
const MAX_EVENT_WAIT = 2.5;
// A non-critical callout must be visible at least this long before a higher priority one replaces it.
const MIN_SWAP_TIME = 1.1;

export function createCalloutScheduler(defs = CALLOUT_DEFS) {
  const kinds = Object.keys(defs);
  const state = {};
  let current = null;
  let shownFor = 0;

  function reset() {
    for (const kind of kinds) {
      state[kind] = { pendingAge: -1, accum: 0, linger: 0, cooldown: 0, active: false };
    }
    current = null;
    shownFor = 0;
  }
  reset();

  function trigger(kind) {
    const s = state[kind];
    if (!s) return;
    if (current === kind) {
      // Re-trigger refreshes the visible callout instead of re-queuing it.
      shownFor = Math.min(shownFor, defs[kind].duration * 0.35);
      return;
    }
    s.pendingAge = 0;
  }

  function setState(kind, active) {
    const s = state[kind];
    if (!s) return;
    s.active = Boolean(active);
  }

  function isWanted(kind) {
    const def = defs[kind];
    const s = state[kind];
    if (def.type === "event") return s.pendingAge >= 0;
    if (s.cooldown > 0) return false;
    return s.accum >= def.debounce || s.linger > 0;
  }

  function isCurrentValid() {
    if (!current) return false;
    const def = defs[current];
    if (def.type === "event") return shownFor < def.duration;
    const s = state[current];
    const conditionHeld = s.accum >= def.debounce || s.linger > 0;
    return conditionHeld || shownFor < def.minHold;
  }

  function finishCurrent() {
    if (!current) return;
    const def = defs[current];
    if (def.type === "state") {
      state[current].cooldown = def.cooldown ?? 0;
      state[current].linger = 0;
    }
    current = null;
    shownFor = 0;
  }

  function step(dt) {
    for (const kind of kinds) {
      const def = defs[kind];
      const s = state[kind];
      if (def.type === "event") {
        if (s.pendingAge >= 0) {
          s.pendingAge += dt;
          if (s.pendingAge > MAX_EVENT_WAIT) s.pendingAge = -1;
        }
      } else {
        s.cooldown = Math.max(0, s.cooldown - dt);
        s.accum = s.active ? s.accum + dt : 0;
        if (s.accum >= def.debounce) s.linger = def.linger;
        else s.linger = Math.max(0, s.linger - dt);
      }
    }

    if (current) shownFor += dt;

    let best = null;
    for (const kind of kinds) {
      if (kind === current || !isWanted(kind)) continue;
      if (!best || defs[kind].priority > defs[best].priority) best = kind;
    }

    const currentValid = isCurrentValid();
    let switchTo;
    if (!currentValid) {
      switchTo = best;
    } else if (best) {
      const curDef = defs[current];
      const bestDef = defs[best];
      const higher = bestDef.priority > curDef.priority;
      const preempt = bestDef.critical && !curDef.critical && higher;
      const swapAllowed = shownFor >= Math.min(MIN_SWAP_TIME, curDef.duration ?? MIN_SWAP_TIME);
      if (higher && (preempt || swapAllowed)) switchTo = best;
    }

    if (switchTo !== undefined) {
      finishCurrent();
      if (switchTo) {
        current = switchTo;
        shownFor = 0;
        if (defs[switchTo].type === "event") state[switchTo].pendingAge = -1;
      }
    }

    return current;
  }

  return {
    trigger,
    setState,
    step,
    reset,
    getCurrent: () => current,
  };
}
