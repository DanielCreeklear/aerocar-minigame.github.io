/**
 * Lightweight i18n dictionary for SECTOR 26 (v2).
 * Defaults to concise pt-BR; add new locale objects (e.g. "en") to translate all menus without touching UI code.
 */
const MESSAGES = {
  "pt-BR": {
    "cup.label": "COPA AURORA / EDIÇÃO 3D",
    "menu.track.change": "Trocar circuito · {name}",
    "menu.timeTrial": "Time Trial",
    "menu.timeSummary": "1 volta cronometrada · {km} km",
    "menu.practiceSummary": "1 volta livre · {km} km",
    "menu.team": "Equipe",
    "menu.ranking": "Ranking",
    "menu.settings": "Ajustes",
    "menu.back": "Voltar",
    "menu.keyHint": "ESC Voltar · ←/→ Abas · Enter OK",
    "menu.controlsDesktop": "A D  Direção   ·   S  Freio   ·   Espaço / ↑  ERS   ·   E  Aero X/Z",
    "menu.controlsMobile": "Incline ou arraste no centro · Freio esq. · ERS dir.",
    "menu.trackSummary": "{cars} pilotos · {laps} voltas · {km} km",
    "menu.showroomTag": "SHOWROOM",

    "tab.team": "EQUIPE",
    "tab.ranking": "RANKING",
    "tab.settings": "AJUSTES",

    "header.team": "01 / EQUIPE",
    "header.ranking": "02 / RANKING",
    "header.settings": "03 / AJUSTES",

    "team.ersStrategy": "ESTRATÉGIA ERS",
    "team.strategy.attack": "ATAQUE EM RETA",
    "team.strategy.exit_boost": "SAÍDA DE CURVA",
    "team.strategy.save_straights": "FOCO EM RETAS",
    "team.strategy.balanced": "EQUILIBRADO",
    "team.style.ace": "CHEFE · CIRÚRGICO",
    "team.style.hunter": "CAÇADOR",
    "team.style.dirty": "SUJO · SEM LIMITE",
    "team.style.aggressive": "AGRESSIVO",
    "team.style.tactical": "TÁTICO",
    "team.style.rookie": "NOVATO",
    "team.stat.speed": "VELOCIDADE",
    "team.stat.brake": "FRENAGEM",
    "team.stat.aggression": "AGRESSIVIDADE",

    "rank.scope.weekly": "SEMANA",
    "rank.scope.all": "GERAL",
    "rank.col.pos": "POS",
    "rank.col.driver": "PILOTO",
    "rank.col.sectors": "S1 / S2 / S3",
    "rank.col.time": "TEMPO",
    "rank.col.gap": "DIF.",
    "rank.top": "LÍDER",
    "rank.local": "LOCAL",
    "rank.global": "GLOBAL",
    "rank.ghost": "GHOST",
    "rank.link": "LINK",
    "rank.copied": "COPIADO",
    "rank.copyLink": "COPIAR LINK",
    "rank.specMeta": "{km} KM / 3 SETORES / 1 VOLTA",
    "rank.best": "MELHOR",
    "rank.gap": "DIF. P1",
    "rank.races": "CORRIDAS",
    "rank.startTimeTrial": "TIME TRIAL",

    "settings.mobile": "CONTROLES DO CELULAR",
    "settings.audio": "SOM GERAL",
    "settings.music": "MÚSICA",
    "settings.camera": "CÂMERA",
    "settings.difficulty": "ASSISTÊNCIA",
    "settings.touch": "TOQUE",
    "settings.steering": "DIREÇÃO",
    "settings.tiltSens": "SENSIBILIDADE",
    "settings.classic2d": "VERSÃO CLÁSSICA 2D",
    "settings.on": "LIGADO",
    "settings.off": "DESLIG.",
    "settings.cam.chase": "PERSEGUIÇÃO",
    "settings.cam.hood": "CAPÔ / T-CAM",
    "settings.diff.easy": "ARCADE",
    "settings.diff.guided": "GUIADO",
    "settings.diff.pro": "PRO",
    "settings.touch.auto": "AUTO",
    "settings.touch.on": "LIGADO",
    "settings.touch.off": "DESLIG.",
    "settings.steer.analog": "ANALÓGICO",
    "settings.steer.tilt": "INCLINAR",
    "settings.steer.touch": "BOTÕES",
    "settings.steerHelp.analog":
      "Use o analógico e o AERO à esquerda. Freio e ERS ficam à direita.",
    "settings.steerHelp.tilt":
      "Incline para dirigir. Freio à esquerda, ERS à direita. Toque no indicador para recalibrar.",
    "settings.steerHelp.touch": "Use as setas e o AERO à esquerda. Freio e ERS ficam à direita.",
    "settings.tilt.low": "SUAVE",
    "settings.tilt.medium": "PADRÃO",
    "settings.tilt.high": "ÁGIL",
    "settings.controlsTitle": "CONTROLES",
    "settings.ctrl.steer": "ESTERÇAR",
    "settings.ctrl.brake": "FREAR / REGEN ERS",
    "settings.ctrl.ers": "ERS / OVERTAKE",
    "settings.ctrl.aero": "AERO X / Z",
    "settings.ctrl.camera": "CÂMERA",
    "settings.ctrl.mute": "SOM",
    "settings.ctrl.reset": "REINICIAR",
    "settings.ctrl.pause": "PAUSA",
  },
};

let currentLocale = "pt-BR";

export function setLocale(locale) {
  if (MESSAGES[locale]) currentLocale = locale;
  return currentLocale;
}

export function getLocale() {
  return currentLocale;
}

export function getAvailableLocales() {
  return Object.keys(MESSAGES);
}

export function t(key, params = null) {
  const dict = MESSAGES[currentLocale] ?? MESSAGES["pt-BR"];
  let text = dict[key] ?? MESSAGES["pt-BR"][key] ?? key;
  if (params && typeof params === "object") {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}
