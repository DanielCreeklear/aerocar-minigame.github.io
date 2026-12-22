import { hexToCss } from "../../utils/math.js";
import { TEAMS } from "../config/palette.js";

function message(tag, text, tone = "team") {
  return { tag, text, tone };
}

function createLessons(touch, tilt) {
  return [
    message("PILOTAGEM", "O carro acelera sozinho. Foque na direção."),
    message(
      "ERS · IMPULSO",
      touch
        ? tilt
          ? "Segure à direita para usar ERS; freie à esquerda."
          : "Segure ERS na reta. Freie para recarregar."
        : "Segure ↑ na reta. Freie para recarregar.",
    ),
    message(
      "AERO X · RETA",
      touch
        ? "Toque em AERO para usar X e ganhar velocidade."
        : "Pressione X para ganhar velocidade na reta.",
    ),
    message(
      "AERO Z · CURVA",
      touch
        ? "Frear ativa Z e dá mais aderência."
        : "Use Z antes da curva para ter mais aderência.",
    ),
  ];
}

export function createRaceRadio(card, tag, body, playSound, getControlMode = () => ({})) {
  let lessons = [];
  const personalGhost = message(
    "FANTASMA · SUA MELHOR VOLTA",
    "Tente superar o seu próprio tempo.",
    "cyan",
  );
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  let entrance;
  let lastSignal;
  let raceRef;
  let shown;
  let events;
  let nextLesson;
  let nextAt;
  let remaining;
  let ghostAnnounced;

  function begin(race) {
    const { touch = false, tilt = false } = getControlMode();
    lessons = createLessons(touch, tilt);
    raceRef = race;
    lastSignal = -Infinity;
    const team = TEAMS.find((entry) => entry.id === race.player.teamId);
    const label = team?.name.toUpperCase() ?? "EQUIPE";
    card.style.setProperty("--team-color", team ? hexToCss(team.primary) : "#ffb808");
    events = {
      finalLap: message("RÁDIO · VOLTA FINAL", "Última volta. Tudo ou nada.", "red"),
      launchPerfect: message("RÁDIO · " + label, "Saída perfeita!", "gold"),
      launchBogged: message("RÁDIO · " + label, "Queimou a largada · -ERS", "red"),
    };
    nextLesson = race.mode === "practice" ? 0 : lessons.length;
    nextAt = 1.2;
    ghostAnnounced = false;
  }

  // Let urgent events interrupt lessons, then give each tip a full reading window.
  function guidance(race, dt) {
    if (race.ghostSample && !race.challenge && !ghostAnnounced) {
      if (shown !== personalGhost) remaining = 3;
      remaining -= dt;
      ghostAnnounced = remaining <= 0;
      return personalGhost;
    }
    if (nextLesson >= lessons.length || race.elapsedTime < nextAt) return;
    const lesson = lessons[nextLesson];
    if (shown !== lesson) remaining = 3.6;
    remaining -= dt;
    if (remaining <= 0) {
      nextLesson++;
      nextAt = race.elapsedTime + 2.5;
    }
    return lesson;
  }

  function update(race, kind, change, dt) {
    if (!card || !tag || !body) return;
    if (raceRef !== race) begin(race);
    if (kind === "delta" && change && events.delta?.change !== change) {
      const { lost, rival } = change;
      const text = lost
        ? rival
          ? rival + " à frente. Dá pra buscar!"
          : "Perdemos a posição."
        : rival
          ? "Boa! " + rival + " ficou atrás."
          : "Boa ultrapassagem!";
      events.delta = { ...message(change.tag, text, lost ? "red" : "team"), change };
    }
    const current = events[kind] ?? guidance(race, dt);
    if (shown === current) return;
    shown = current;
    if (!current) return card.classList.remove("visible");
    const isEvent = Boolean(events[kind]);
    if (isEvent && race.elapsedTime - lastSignal >= 4) {
      playSound?.("radio");
      lastSignal = race.elapsedTime;
    }
    entrance?.cancel();
    if (!reducedMotion?.matches) {
      entrance = card.animate?.(
        [{ clipPath: "inset(0 0 0 96%)" }, { clipPath: "inset(0 0 0 0)" }],
        { duration: 220, easing: "cubic-bezier(.2,.8,.25,1)" },
      );
    }
    tag.textContent = current.tag;
    body.textContent = current.text;
    card.className = "f1-radio-card visible tone-" + current.tone;
  }

  function reset() {
    entrance?.cancel();
    raceRef = null;
    shown = null;
    card?.classList.remove("visible");
  }
  return { update, reset };
}
