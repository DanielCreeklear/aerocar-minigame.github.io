import { formatTime } from "../../utils/math.js";
import {
  generateResultCardBlob,
  sharePreparedCard,
  shareChallengeLink,
  downloadCard,
} from "./result-card.js";

const BADGE_EMOJI = {
  purple: "🟪",
  gold: "🟩",
  red: "🟨",
};

export function formatShareScorecard({
  track,
  bestLapMs,
  timeMs,
  totalCars = 1,
  positionRank = 1,
  duelsWon = 0,
  sectorBadges = [],
  hasChallenge = false,
  challengeUrl = "",
} = {}) {
  const lap = totalCars > 1 ? timeMs : (bestLapMs ?? timeMs);
  const time = formatTime(lap);
  const trackName = String(track?.name ?? "SECTOR 26").toUpperCase();
  const headline = totalCars > 1 ? `P${positionRank}/${totalCars} · ${time}` : time;
  const duelPart = duelsWon > 0 ? ` · ${duelsWon} ${duelsWon === 1 ? "DUELO" : "DUELOS"}` : "";
  const badges = Array.isArray(sectorBadges) ? sectorBadges.slice(0, 3) : [];
  const row =
    badges.filter(Boolean).length === 3
      ? badges.map((b, i) => `S${i + 1} ${BADGE_EMOJI[b] || "⬜"}`).join("  ")
      : "";
  const cta = hasChallenge ? "Duvido bater meu fantasma:" : "Jogue no navegador:";
  const lines = [`SECTOR 26 · ${trackName}`, `🏁 ${headline}${duelPart}`];
  if (row) lines.push(row);
  if (challengeUrl) lines.push(`${cta} ${challengeUrl}`);
  return lines.join("\n");
}

export function bindShareDialog() {
  const open = document.getElementById("btn-share-result");
  const dialog = document.getElementById("story-dialog");
  const title = dialog.querySelector("h2");
  const image = dialog.querySelector("img");
  const send = dialog.querySelector("[data-send]");
  const save = dialog.querySelector("[data-save]");
  const link = dialog.querySelector("[data-link]");
  const status = dialog.querySelector("output");
  const events = new AbortController();
  const listen = (element, event, fn) =>
    element.addEventListener(event, fn, { signal: events.signal });
  let options = null;
  let card = null;
  let previewUrl = null;
  let generation = 0;

  function clearImage() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    image.removeAttribute("src");
    previewUrl = null;
    card = null;
  }

  function reset() {
    generation++;
    options = null;
    dialog.close();
    clearImage();
  }

  async function prepare(nextOptions) {
    const revision = ++generation;
    options = nextOptions;
    clearImage();
    title.textContent = options.hasChallenge ? "Desafiar amigo" : "Compartilhar resultado";
    link.textContent = options.hasChallenge ? "Copiar placar + desafio" : "Copiar placar + link";
    status.textContent = "Preparando cartão…";
    send.disabled = false;
    save.disabled = true;

    try {
      const result = await generateResultCardBlob({ ...options, format: "story" });
      if (revision !== generation) return;
      card = result;
      previewUrl = URL.createObjectURL(card.blob);
      image.src = previewUrl;
      save.disabled = false;
      status.textContent = "";
    } catch {
      if (revision === generation)
        status.textContent = "O cartão ficou indisponível. Você ainda pode compartilhar o link.";
    }
  }

  listen(dialog, "keydown", (event) => event.stopPropagation());
  listen(open, "click", () => {
    if (!options) return;
    dialog.showModal();
  });
  listen(save, "click", () => {
    if (!card) return;
    downloadCard(card);
    status.textContent = "Download iniciado.";
  });
  listen(send, "click", async () => {
    if (!options) return;
    const revision = generation;
    const text = formatShareScorecard(options);
    const { challengeUrl } = options;
    send.disabled = true;
    const shared = card ? await sharePreparedCard(card, challengeUrl) : { method: "unavailable" };
    if (revision !== generation) return;
    const outcome =
      shared.method === "unavailable"
        ? await shareChallengeLink(challengeUrl, globalThis.navigator, text)
        : shared;
    if (revision !== generation) return;
    send.disabled = false;
    if (outcome.method === "copied") status.textContent = "Placar + link copiados!";
    else if (outcome.method === "shared") status.textContent = "Compartilhado.";
    else if (outcome.method === "unavailable") status.textContent = text;
  });
  listen(link, "click", async () => {
    const revision = generation;
    const url = options?.challengeUrl;
    if (!url) return;
    const text = formatShareScorecard(options);
    try {
      await navigator.clipboard.writeText(text);
      if (revision === generation) status.textContent = "Placar + link copiados!";
    } catch {
      if (revision === generation) status.textContent = url;
    }
  });
  return {
    prepare,
    reset,
    destroy() {
      events.abort();
      reset();
    },
  };
}
