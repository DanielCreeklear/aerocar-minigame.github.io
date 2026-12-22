export function createTutorialView(settings, skip, playSound) {
  const panel = document.getElementById("tutorial");
  const label = document.getElementById("tutorial-label");
  const prompt = document.getElementById("tutorial-prompt");
  const ticks = panel.querySelectorAll(".lesson-progress i");
  const button = document.getElementById("tutorial-skip");
  button.addEventListener("click", skip);

  function show(step, success) {
    const touch =
      settings.touchControls !== "off" &&
      (settings.touchControls === "on" || window.matchMedia("(pointer: coarse)").matches);
    const tilt = settings.steeringMode === "tilt";
    const steer = tilt ? "Incline →" : settings.steeringMode === "analog" ? "Arraste →" : "→";
    const lessons = [
      [touch ? steer : "→", "Entre na faixa"],
      [touch ? (tilt ? "Direita" : "ERS") : "↑", "Segure até 60 km/h"],
      [touch ? (tilt ? "Esquerda" : "BRK") : "↓", "Freie até 35 km/h"],
      [touch ? "AERO" : "X", "X · Velocidade na reta"],
      [touch ? "AERO" : "Z", "Z · Aderência na curva"],
    ];
    const [control, goal] = lessons[step];
    document.body.dataset.lesson = String(step);
    panel.hidden = false;
    panel.classList.toggle("success", success);
    ticks.forEach((tick, index) => {
      tick.classList.toggle("complete", index < step || (index === step && success));
      tick.classList.toggle("current", index === step && !success);
    });
    label.textContent = success ? "✓" : control;
    prompt.textContent = success
      ? ["Na faixa!", "60 km/h", "Boa freada!", "X · Reta", "Pronto para correr!"][step]
      : goal;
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
