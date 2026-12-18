import { createAuroraPrototypeTrack } from "./aurora-prototype.js";

/**
 * Registry of playable v2 circuits. Adding a new track only requires
 * registering its factory and metadata here without touching game orchestration.
 */
export const TRACK_CATALOG = [
  {
    id: "aurora-prototype",
    name: "Circuito Aurora",
    cup: "COPA AURORA",
    subtitle: "Circuito costeiro · Ponte do pôr-do-sol · Túnel do porto",
    create: createAuroraPrototypeTrack,
  },
];

export function listTrackDefinitions() {
  return TRACK_CATALOG.map(({ id, name, cup, subtitle }) => ({ id, name, cup, subtitle }));
}

export function getTrackDefinition(trackId = TRACK_CATALOG[0].id) {
  return TRACK_CATALOG.find((entry) => entry.id === trackId) ?? TRACK_CATALOG[0];
}

export function createTrack(trackId = TRACK_CATALOG[0].id) {
  const def = getTrackDefinition(trackId);
  return def.create();
}
