export function createTutorialView(settings, skip) {
  const panel = document.getElementById("tutorial");
  const label = document.getElementById("tutorial-label");
  const prompt = document.getElementById("tutorial-prompt");
  const hint = document.getElementById("tutorial-hint");
  const button = document.getElementById("tutorial-skip");
  button.addEventListener("click", skip);

  function show(step, success) {
    const touch =
      settings.touchControls !== "off" &&
      (settings.touchControls === "on" || window.matchMedia("(pointer: coarse)").matches);
    const tilt = settings.steeringMode === "tilt";
    const steer = tilt
      ? "Incline ou arraste no centro"
      : settings.steeringMode === "analog"
        ? "Arraste o analógico para virar"
        : "Toque em uma das setas";
    const lessons = [
      [
        "Direção",
        touch ? steer : "Aperte ← ou → para virar",
        "O carro acelera sozinho. Eu ajudo nas curvas.",
        "Você já sabe virar!",
      ],
      [
        "Impulso",
        touch
          ? tilt
            ? "Segure o lado direito da tela"
            : "Segure ERS para acelerar"
          : "Pressione ↑ ou Espaço",
        "O ERS usa energia para ganhar velocidade.",
        "Impulso ativado!",
      ],
      [
        "Freio",
        touch
          ? tilt
            ? "Toque na esquerda da tela"
            : "Toque em BRK para frear"
          : "Pressione ↓ ou S",
        "Frear reduz a velocidade e recarrega o ERS.",
        "Boa! Solte o freio.",
      ],
      [
        "Reta",
        touch ? "Toque em AERO para usar X" : "Pressione X",
        "Com menos arrasto, você ganha velocidade na reta.",
        "Modo X ativado!",
      ],
      [
        "Curva",
        touch ? "Toque em AERO para voltar a Z" : "Pressione Z",
        "O modo Z dá mais aderência nas curvas.",
        "Tudo pronto para correr!",
      ],
    ];
    const [name, action, why, feedback] = lessons[step];
    document.body.dataset.lesson = String(step);
    panel.hidden = false;
    panel.classList.toggle("success", success);
    label.textContent = "PILOTAGEM  " + (step + 1) + " / " + lessons.length + "   ·   " + name;
    prompt.textContent = success ? feedback : action;
    hint.textContent = why;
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
