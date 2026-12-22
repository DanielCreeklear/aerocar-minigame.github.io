import { generateResultCardBlob, sharePreparedCard, downloadCard } from "./result-card.js";

export function bindStoryDialog(getOptions) {
  const open = document.getElementById("btn-story");
  const dialog = document.getElementById("story-dialog");
  const image = dialog.querySelector("img");
  const send = dialog.querySelector("[data-send]");
  const save = dialog.querySelector("[data-save]");
  const link = dialog.querySelector("[data-link]");
  const status = dialog.querySelector("output");
  const events = new AbortController();
  const listen = (el, event, fn) => el.addEventListener(event, fn, { signal: events.signal });
  let card,
    url,
    preview,
    generation = 0;
  function clear() {
    generation++;
    if (preview) URL.revokeObjectURL(preview);
    image.removeAttribute("src");
    preview = card = null;
  }
  listen(dialog, "close", clear);
  listen(dialog, "keydown", (event) => event.stopPropagation());
  listen(open, "click", async () => {
    clear();
    const id = generation;
    const options = getOptions();
    url = options.challengeUrl;
    link.textContent = options.hasChallenge
      ? "2 · COPIAR LINK DO DESAFIO"
      : "2 · COPIAR LINK DO JOGO";
    save.disabled = send.disabled = true;
    status.textContent = "Preparando imagem…";
    dialog.showModal();
    try {
      const result = await generateResultCardBlob({ ...options, format: "story" });
      if (id !== generation) return;
      card = result;
      preview = URL.createObjectURL(card.blob);
      image.src = preview;
      save.disabled = send.disabled = false;
      status.textContent = options.hasChallenge
        ? "Imagem pronta! Copie o link abaixo para colar no Story."
        : "";
    } catch {
      if (id === generation) status.textContent = "Erro ao gerar imagem. Feche e tente novamente.";
    }
  });
  listen(save, "click", () => {
    downloadCard(card);
    status.textContent = "Download iniciado.";
  });
  listen(send, "click", async () => {
    const id = generation;
    send.disabled = true;
    try {
      // The PNG is ready before the tap so Safari retains user activation.
      const result = await sharePreparedCard(card);
      if (id === generation)
        status.textContent =
          result.method === "downloaded" ? "Imagem baixada. Abra nos Stories." : "";
    } catch {
      if (id === generation) status.textContent = "Use Salvar imagem.";
    } finally {
      if (id === generation) send.disabled = false;
    }
  });
  listen(link, "click", async () => {
    const id = generation;
    try {
      await navigator.clipboard.writeText(url);
      if (id === generation) status.textContent = "Link copiado.";
    } catch {
      if (id === generation) status.textContent = url;
    }
  });
  return () => {
    events.abort();
    dialog.close();
    clear();
  };
}
