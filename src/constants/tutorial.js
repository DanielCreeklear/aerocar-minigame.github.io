 
export const TUTORIAL_KEYS = {
  STORAGE_KEY: "aerocar_tutorial_done",
};

 
export const TUTORIAL_HIGHLIGHTS = {
  BATTERY: "battery-bar",
  CURVE: "curve-indicator",
  AERO_BADGE: "aero-badge",
};

 
export const TUTORIAL_STEPS = [
  {
    id: "welcome",
    title: "CONTROLES",
    instruction: "O carro acelera sozinho. Nas próximas etapas, pratique o freio, o boost ERS e a troca de modo.",
    highlight: null,
    requiresConfirmation: true,
  },
  {
    id: "boost",
    title: "BOOST ERS",
    instruction: "Segure ↑ ou espaço no teclado. No celular, segure o lado direito da tela. Solte para poupar bateria.",
    highlight: TUTORIAL_HIGHLIGHTS.BATTERY,
    conditionName: "boostUsed",
  },
  {
    id: "braking",
    title: "FREAR ANTES DA CURVA",
    instruction: "Segure ↓ ou S. No celular, segure o lado esquerdo. Frear recupera energia; tire o pé antes de entrar na curva.",
    highlight: TUTORIAL_HIGHLIGHTS.CURVE,
    conditionName: "brakedForCurve",
  },
  {
    id: "mode_z",
    title: "MODO Z: MAIS ADERÊNCIA",
    instruction: "Pressione X ou Z para alternar. Use o modo Z nas curvas para manter o carro estável.",
    highlight: TUTORIAL_HIGHLIGHTS.AERO_BADGE,
    conditionName: "usedModeZInCurve",
  },
  {
    id: "mode_x",
    title: "MODO X: MAIS VELOCIDADE",
    instruction: "Volte ao modo X nas retas. Acelere com o carro e use o boost nos momentos certos.",
    highlight: TUTORIAL_HIGHLIGHTS.AERO_BADGE,
    conditionName: "usedModeXOnStraight",
  },
  {
    id: "complete",
    title: "PARABÉNS",
    instruction: "Tutorial concluído! Toque em CONTINUAR para voltar ao menu.",
    highlight: null,
    requiresConfirmation: true,
  },
];
