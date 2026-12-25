import("./main.js")
  .then(({ mountPrototypeApp }) => mountPrototypeApp(document.getElementById("proto-canvas")))
  .catch((error) => {
    console.error("[Sector 26] Falha ao carregar o jogo:", error);
    document.getElementById("race-boot-message").textContent = "Não foi possível carregar o jogo.";
    document.getElementById("race-boot-retry").hidden = false;
    document.body.dataset.graphicsState = "unavailable";
    for (const button of document.querySelectorAll("[data-race-start]")) button.disabled = true;
  });
