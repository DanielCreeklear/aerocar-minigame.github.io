export function createTutorialView(settings, skip, playSound) {
  const panel = document.getElementById("tutorial");
  const label = document.getElementById("tutorial-label");
  const kicker = document.getElementById("tutorial-kicker");
  const prompt = document.getElementById("tutorial-prompt");
  const ticks = panel.querySelectorAll(".lesson-progress i");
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
      [touch ? steer : "D / →", "VIRE →", "ISSO!"],
      [touch ? "AERO" : "X", "RETA · ATIVE X", "+VELOCIDADE!"],
      [touch ? (tilt ? "DIR" : "ERS") : "ESPAÇO", "RETA · ERS", "IMPULSO!"],
      [touch ? (tilt ? "ESQ" : "FREIO") : "S / ↓", "CURVA · FREIE", "RECARREGOU!"],
      [touch ? "AERO" : "Z", "CURVA · ATIVE Z", "+ADERÊNCIA!"],
    ];
    const [defaultControl, defaultCue, win] = lessons[step];
    const control = phase === "prepare-x" ? (touch ? "AERO" : "X") : defaultControl;
    const cue = phase === "prepare-x" ? "ATIVE X PARA COMPARAR" : defaultCue;
    document.body.dataset.lesson = String(step);
    panel.hidden = false;
    panel.classList.remove("enter");
    void panel.offsetWidth;
    panel.classList.add("enter");
    panel.classList.toggle("success", success);
    panel.classList.toggle("waiting", Boolean(waiting) && !success);
    if (drivingHint) drivingHint.hidden = step !== 0 || success;
    ticks.forEach((tick, index) => {
      tick.classList.toggle("complete", index < step || (index === step && success));
      tick.classList.toggle("current", index === step && !success);
    });
    if (kicker) {
      kicker.textContent = `${step + 1} / 5`;
    }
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
