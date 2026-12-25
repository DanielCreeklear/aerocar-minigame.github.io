import { createAuroraPrototypeTrack } from "./aurora-prototype.js";
import { createHeliosArenaTrack } from "./helios-arena.js";
import { createHyperionFlatsTrack } from "./hyperion-flats.js";
import { createPortMeridianTrack } from "./port-meridian.js";
import { createSerraApiceTrack } from "./serra-apice.js";

/**
 * Registry of playable v2 circuits. Adding a new track only requires
 * registering its factory and metadata here without touching game orchestration.
 */
export const TRACK_CATALOG = [
  {
    id: "aurora-prototype",
    name: "Ponte do Poente",
    profile: "Mista",
    cup: "COPA DO LITORAL",
    subtitle: "Circuito costeiro · Ponte do pôr-do-sol · Túnel do porto",
    create: createAuroraPrototypeTrack,
  },
  {
    id: "port-meridian",
    name: "Cais do Guindaste",
    profile: "Curvas técnicas",
    cup: "COPA DO LITORAL",
    subtitle: "Docas técnicas · Chicane portuária · Viaduto costeiro",
    create: createPortMeridianTrack,
  },
  {
    id: "hyperion-flats",
    name: "Salinas",
    profile: "Alta velocidade",
    cup: "COPA VELOCIDADE",
    subtitle: "Retas longas · Aero X e vácuo · Freadas para ERS",
    create: createHyperionFlatsTrack,
  },
  {
    id: "serra-apice",
    name: "Serra da Agulha",
    profile: "Curvas técnicas",
    cup: "COPA TÉCNICA",
    subtitle: "Subida de serra · Drift controlado · Saídas Apex X",
    create: createSerraApiceTrack,
  },
  {
    id: "helios-arena",
    name: "Autódromo do Carrossel",
    profile: "Alta velocidade",
    cup: "COPA VELOCIDADE",
    subtitle: "Carrossel inclinado · Trocas rápidas X ↔ Z · Alta carga",
    create: createHeliosArenaTrack,
  },
];

export function listTrackDefinitions() {
  return TRACK_CATALOG.map(({ id, name, cup, subtitle, profile }) => ({
    id,
    name,
    cup,
    subtitle,
    profile,
  }));
}

export function getTrackDefinition(trackId = TRACK_CATALOG[0].id) {
  return TRACK_CATALOG.find((entry) => entry.id === trackId) ?? TRACK_CATALOG[0];
}

export function createTrack(trackId = TRACK_CATALOG[0].id) {
  const def = getTrackDefinition(trackId);
  return Object.assign(def.create(), { profile: def.profile });
}
