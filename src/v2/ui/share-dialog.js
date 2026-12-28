import { formatTime } from "../../utils/math.js";
import {
  generateResultCardBlob,
  sharePreparedCard,
  shareChallengeLink,
  downloadCard,
} from "./result-card.js";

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
    link.textContent = options.hasChallenge ? "Copiar link do desafio" : "Copiar link do jogo";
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
    const { challengeUrl, hasChallenge, track, bestLapMs, timeMs, totalCars, positionRank } =
      options;
    const lap = totalCars > 1 ? timeMs : (bestLapMs ?? timeMs);
    const time = formatTime(lap);
    const result = totalCars > 1 ? `${positionRank}º de ${totalCars} · ${time}` : time;
    const text = hasChallenge
      ? `Fiz ${time} em ${track.name} no SECTOR 26 — duvido bater!`
      : positionRank === 1 && totalCars > 1
        ? `P1 em ${track.name} (${time}) no SECTOR 26!`
        : `SECTOR 26 · ${track.name} · ${result}`;
    send.disabled = true;
    const shared = card ? await sharePreparedCard(card, challengeUrl) : { method: "unavailable" };
    if (revision !== generation) return;
    const outcome =
      shared.method === "unavailable"
        ? await shareChallengeLink(challengeUrl, globalThis.navigator, text)
        : shared;
    if (revision !== generation) return;
    send.disabled = false;
    if (outcome.method === "copied") status.textContent = "Link copiado.";
    else if (outcome.method === "shared") status.textContent = "Compartilhado.";
    else if (outcome.method === "unavailable") status.textContent = challengeUrl;
  });
  listen(link, "click", async () => {
    const revision = generation;
    const url = options?.challengeUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      if (revision === generation) status.textContent = "Link copiado.";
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
