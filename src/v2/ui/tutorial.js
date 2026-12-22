export function createTutorialView(settings, skip, playSound) {
  const panel = document.getElementById("tutorial");
  const label = document.getElementById("tutorial-label");
  const kicker = document.getElementById("tutorial-kicker");
  const prompt = document.getElementById("tutorial-prompt");
  const ticks = panel.querySelectorAll(".lesson-progress i");
  const button = document.getElementById("tutorial-skip");
  button.addEventListener("click", skip);

  function show(step, success, waiting = false) {
    const touch =
      settings.touchControls !== "off" &&
      (settings.touchControls === "on" || window.matchMedia("(pointer: coarse)").matches);
    const tilt = settings.steeringMode === "tilt";
    const steer = tilt ? "Incline →" : settings.steeringMode === "analog" ? "Arraste →" : "D / →";
    const lessons = [
      [touch ? steer : "D / →", "DIREÇÃO"],
      [touch ? (tilt ? "Direita" : "ERS") : "ESPAÇO", "IMPULSO ERS"],
      [touch ? (tilt ? "Esquerda" : "FREIO") : "S / ↓", "FREIO & RECARGA"],
      [touch ? "AERO" : "E / X", "MODO X · RETA"],
      [touch ? "AERO" : "E / Z", "MODO Z · CURVA"],
    ];
    const [control, title] = lessons[step];
    document.body.dataset.lesson = String(step);
    panel.hidden = false;
    panel.classList.remove("enter");
    void panel.offsetWidth;
    panel.classList.add("enter");
    panel.classList.toggle("success", success);
    panel.classList.toggle("waiting", Boolean(waiting) && !success);
    ticks.forEach((tick, index) => {
      tick.classList.toggle("complete", index < step || (index === step && success));
      tick.classList.toggle("current", index === step && !success);
    });
    if (kicker) {
      kicker.textContent = success
        ? `AULA ${step + 1}/5 · CONCLUÍDA`
        : waiting
          ? `AULA ${step + 1}/5 · SUA VEZ`
          : `AULA ${step + 1}/5 · ${title}`;
    }
    label.textContent = success ? "✓" : control;
    prompt.textContent = success
      ? [
          "Boa! Você entrou na linha ideal.",
          "Sinta o impulso do ERS na reta!",
          "Freada limpa e bateria recarregando.",
          "Modo X ativo: menos arrasto, mais velocidade!",
          "Modo Z ativo: mais aderência nas curvas!",
        ][step]
      : waiting
        ? [
            "Vire para a direita e siga a linha amarela.",
            "Segure ERS agora para disparar na reta.",
            "Pise no freio para reduzir e recarregar o ERS.",
            "Ative o modo X agora para ganhar velocidade final.",
            "Ative o modo Z agora para segurar a curva.",
          ][step]
        : [
            "Acompanhe a linha amarela pela direita.",
            "Segure ERS e observe o ganho no velocímetro.",
            "Reduza antes da curva e veja a carga subir.",
            "Use X nas retas para cortar o ar.",
            "Use Z nas curvas para colar no asfalto.",
          ][step];
    if (success) playSound(step === lessons.length - 1 ? "menu_confirm" : "lesson");
  }
  function hide() {
    delete document.body.dataset.lesson;
    panel.hidden = true;
  }
  function setPaused(paused) {
    panel.hidden = paused;
  }
  return {
    show,
    hide,
    setPaused,
    destroy() {
      hide();
      button.removeEventListener("click", skip);
    },
  };
}
