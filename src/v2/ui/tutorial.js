export function createTutorialView(settings, skip, playSound) {
  const panel = document.getElementById("tutorial");
  const label = document.getElementById("tutorial-label");
  const prompt = document.getElementById("tutorial-prompt");
  const button = document.getElementById("tutorial-skip");
  const drivingHint = document.getElementById("tutorial-driving-hint");
  button.addEventListener("click", skip);

  function show(step, success, waiting = false, phase = null) {
    const touch =
      settings.touchControls !== "off" &&
      (settings.touchControls === "on" || window.matchMedia("(pointer: coarse)").matches);
    const tilt = settings.steeringMode === "tilt";
    const steer = tilt ? "INCLINE →" : settings.steeringMode === "analog" ? "ARRASTE →" : "→";
    const lessons = [
      [touch ? steer : "D / →", "Entre na faixa", "Faixa alcançada"],
      [touch ? "AERO" : "X", "Abra a asa na reta", "Aero X ativo"],
      [touch ? (tilt ? "DIR" : "ERS") : "ESPAÇO", "Segure para dar impulso", "Impulso acionado"],
      [touch ? (tilt ? "ESQ" : "FREIO") : "S / ↓", "Segure para frear", "Energia recuperada"],
      [touch ? "AERO" : "Z", "Feche a asa para a curva", "Aero Z ativo"],
    ];
    const [defaultControl, defaultCue, win] = lessons[step];
    const control = phase === "prepare-x" ? (touch ? "AERO" : "X") : defaultControl;
    const cue = phase === "prepare-x" ? "Abra a asa para comparar" : defaultCue;
    document.body.dataset.lesson = String(step);
    panel.hidden = false;
    panel.classList.toggle("success", success);
    panel.classList.toggle("waiting", Boolean(waiting) && !success);
    if (drivingHint) drivingHint.hidden = step !== 0 || success;
    label.textContent = success ? "✓" : control;
    prompt.textContent = success ? win : cue;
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
