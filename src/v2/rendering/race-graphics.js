export function createRaceGraphics({ canvas, getScene, renderFirstFrame, onFailure, onReady }) {
  const status = document.getElementById("race-boot-status");
  const message = document.getElementById("race-boot-message");
  const retry = document.getElementById("race-boot-retry");
  let renderer = null;
  let loading = null;
  let generation = 0;
  let closed = false;
  let reloadOnRetry = false;

  function show(messageText, canRetry = false) {
    status.hidden = !messageText;
    message.textContent = messageText;
    retry.hidden = !canRetry;
    document.body.dataset.graphicsState = canRetry
      ? "unavailable"
      : messageText
        ? "loading"
        : "ready";
  }

  function disposeRenderer() {
    const previous = renderer;
    renderer = null;
    try {
      previous?.dispose();
    } catch (error) {
      console.warn("[Sector 26] Falha ao liberar os gráficos:", error);
    }
  }

  function fail(stage, error) {
    generation++;
    console.error(`[Sector 26] Falha nos gráficos (${stage}):`, error);
    disposeRenderer();
    show("O 3D não está disponível neste navegador.", true);
    onFailure();
  }

  function run(stage, action) {
    const current = renderer;
    if (!current) return false;
    try {
      action(current);
      return renderer === current;
    } catch (error) {
      fail(stage, error);
      return false;
    }
  }

  function start() {
    if (closed || renderer) return;
    if (loading) return;
    const revision = ++generation;
    show("Preparando a pista…");
    loading = (async () => {
      let stage = "carregamento do módulo";
      try {
        const { createRenderer3D } = await import("./renderer-3d.js");
        if (revision !== generation) return false;
        stage = "inicialização";
        const { track, cars, cameraMode } = getScene();
        renderer = createRenderer3D(canvas, track, cars, {
          cameraMode,
          onResizeError: (error) => fail("redimensionamento", error),
        });
        stage = "primeiro quadro";
        renderFirstFrame(renderer);
        if (revision !== generation) return false;
        show("");
        return true;
      } catch (error) {
        if (revision === generation) {
          reloadOnRetry = stage === "carregamento do módulo";
          fail(stage, error);
        }
        return false;
      } finally {
        loading = null;
      }
    })();
    void loading.then((ready) => {
      if (ready && !closed && renderer) onReady();
    });
  }

  function onRetry(event) {
    if (reloadOnRetry) return;
    event.preventDefault();
    start();
  }

  function onContextLost(event) {
    event.preventDefault();
    if (!renderer && !loading) return;
    fail("perda do contexto WebGL", event.statusMessage || "webglcontextlost");
    show("O vídeo 3D foi interrompido. Tente novamente ou jogue no clássico 2D.", true);
  }

  retry.addEventListener("click", onRetry);
  canvas.addEventListener("webglcontextlost", onContextLost);

  return {
    start,
    run,
    async ready() {
      return loading ? await loading : Boolean(renderer);
    },
    get renderer() {
      return renderer;
    },
    destroy() {
      closed = true;
      generation++;
      retry.removeEventListener("click", onRetry);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      disposeRenderer();
    },
  };
}
