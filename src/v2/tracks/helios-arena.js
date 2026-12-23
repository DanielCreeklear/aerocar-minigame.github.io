import { buildTrackGeometry } from "./geometry.js";

/**
 * Autódromo do Carrossel (~2.05 km flowing high-downforce stadium circuit).
 * Built to showcase rapid Aero X <-> Z switching, banked carousels & corner-exit rhythm:
 * - Crisp launch chute into a wide banked high-G carousel
 * - Alternating medium-fast sweepers with short X burst chutes
 * - Sweeping elevated viaduct into a double-apex stadium finish
 */
const HELIOS_ARENA_CONTROL_POINTS = [
  { x: 0, y: 0, z: 55, banking: 0, width: 15.0, runoff: 5.5 },
  { x: 0, y: 0, z: -145, banking: 0, width: 15.0, runoff: 6.5 },
  { x: 26, y: 0.4, z: -295, banking: 0.06, width: 15.0, runoff: 8.0 },
  { x: 135, y: 2.0, z: -365, banking: 0.07, width: 15.0, runoff: 8.0 },
  { x: 265, y: 4.0, z: -335, banking: 0.065, width: 15.0, runoff: 7.5 },
  { x: 325, y: 6.0, z: -215, banking: 0.04, width: 14.5, runoff: 6.0 },
  { x: 278, y: 7.5, z: -95, banking: -0.025, width: 14.5, runoff: 6.0 },
  { x: 345, y: 8.2, z: 45, banking: 0.04, width: 14.5, runoff: 4.5 },
  { x: 382, y: 6.5, z: 185, banking: 0.065, width: 15.0, runoff: 8.0 },
  { x: 295, y: 3.0, z: 295, banking: 0.06, width: 15.0, runoff: 8.0 },
  { x: 165, y: 1.0, z: 288, banking: 0.04, width: 14.5, runoff: 7.0 },
  { x: 68, y: 0.3, z: 222, banking: 0.035, width: 14.5, runoff: 6.5 },
  { x: 8, y: 0, z: 155, banking: 0, width: 15.0, runoff: 5.5 },
];

export function createHeliosArenaTrack() {
  const track = buildTrackGeometry({
    id: "helios-arena",
    name: "Autódromo do Carrossel",
    controlPoints: HELIOS_ARENA_CONTROL_POINTS,
    sampleSpacing: 2.0,
    subdivisionsPerSegment: 28,
    resolveMetadata(s, totalLength) {
      const ratio = s / totalLength;
      if (ratio >= 0.32 && ratio < 0.6) {
        return {
          sector: 2,
          surface: ratio >= 0.36 && ratio <= 0.5 ? "bridge" : "asphalt",
        };
      }
      if (ratio >= 0.6) {
        return {
          sector: 3,
          surface: ratio >= 0.72 && ratio <= 0.78 ? "tunnel" : "asphalt",
        };
      }
      return { sector: 1, surface: "asphalt" };
    },
  });
  track.sectorNames = {
    1: "S1 · CARROSSEL HELIOS",
    2: "S2 · VIADUTO SOLAR",
    3: "S3 · ARENA FINAL",
  };
  return track;
}
