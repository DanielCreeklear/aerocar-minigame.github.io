export const VOLTA8_CONFIG = {
  targetLap: 8,
  anomalyChance: 0.65,
  normalChance: 0.35,
  gateLeftLabel: "NORMAL",
  gateRightLabel: "ANOMALIA",
  resetFreezeSec: 0.45,
  trackId: "aurora-prototype",
};

export const VOLTA8_ANOMALIES = [
  ["wrong_way_rival", "Rival na contramão", "dinâmica", "Carro de frente com farol piscando"],
  ["frozen_grid", "Grid parado te olhando", "dinâmica", "Cinco carros imóveis em fila na reta"],
  ["mirror_clone", "Seu clone atrás", "dinâmica", "Seu carro a 12 m atrás, espelhando as curvas"],
  ["red_rain", "Chuva vermelha", "atmosfera", "Chuva escarlate em todo o quadro"],
  ["blackout_night", "Apagão na pista", "atmosfera", "Escuridão noturna com faróis acesos"],
  ["eclipse_sky", "Céu de eclipse", "atmosfera", "Céu índigo com halo âmbar"],
  ["lying_speedo", "Velocímetro em 999", "hud", "999 KM/H fixo e LEDs de marcha no máximo"],
  ["loop_counter_8", "HUD travado em 8/8", "hud", "Marcador de volta pisca VOLTA 8/8"],
  ["silence_heartbeat", "Som cortado no túnel", "áudio+visual", "Borda pulsante e aviso SEM ÁUDIO"],
  ["upward_rain", "Chuva subindo", "shader", "Gotas sobem do asfalto"],
  ["giant_rival", "Rival gigante", "dinâmica", "Carro rival em escala 2,2× ocupando uma faixa"],
  ["checker_grid", "Xadrez na pista toda", "overlay", "Faixa xadrez preto e branco no asfalto"],
].map(([id, labelPt, category, hint]) => ({
  id,
  labelPt,
  category,
  requiresVisualCueForMute: id === "silence_heartbeat",
  hint,
  minVisibleSec: 2.5,
}));
