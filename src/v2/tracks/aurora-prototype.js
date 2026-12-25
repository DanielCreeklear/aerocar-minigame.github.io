import { buildTrackGeometry } from "./geometry.js";

/**
 * Aurora Prototype Circuit (~1.85 km closed coastal loop).
 * Contains all benchmark features from the evolution plan:
 * - Main straight (Grandstand) with start/finish & distance boards
 * - Fast sweeping corner (T1-T2) with banking
 * - Elevated Sunset Bridge (Sector 2)
 * - Downhill heavy braking zone into tight Harbor Hairpin
 * - Harbor Tunnel straight & technical S-chicane (Sector 3)
 */
const AURORA_CONTROL_POINTS = [
  { x: 0, y: 0, z: 40, banking: 0, width: 14, runoff: 4.5 },
  { x: 0, y: 0, z: -120, banking: 0, width: 14, runoff: 4.5 },
  { x: 0, y: 0, z: -260, banking: 0, width: 14, runoff: 6.0 },
  { x: 48, y: 0.8, z: -375, banking: 0.055, width: 14.5, runoff: 7.5 },
  { x: 185, y: 3.2, z: -405, banking: 0.06, width: 14, runoff: 7.0 },
  { x: 315, y: 8.5, z: -320, banking: 0.03, width: 13.5, runoff: 5.5 },
  { x: 365, y: 11.5, z: -165, banking: 0, width: 13.5, runoff: 3.0 },
  { x: 365, y: 11.5, z: 20, banking: 0, width: 13.5, runoff: 3.0 },
  { x: 332, y: 5.2, z: 155, banking: 0, width: 14, runoff: 7.0 },
  { x: 280, y: 1.0, z: 265, banking: 0.04, width: 14.5, runoff: 8.0 },
  { x: 208, y: 0.5, z: 262, banking: 0.05, width: 14.5, runoff: 7.5 },
  { x: 168, y: 0.5, z: 175, banking: 0, width: 13.5, runoff: 4.5 },
  { x: 112, y: 0.5, z: 165, banking: 0, width: 13.5, runoff: 5.5 },
  { x: 78, y: 0.5, z: 228, banking: -0.02, width: 13.5, runoff: 6.0 },
  { x: 14, y: 0.2, z: 248, banking: 0.03, width: 14, runoff: 6.5 },
  { x: 0, y: 0, z: 165, banking: 0, width: 14, runoff: 4.5 },
];

export function createAuroraPrototypeTrack() {
  const track = buildTrackGeometry({
    id: "aurora-prototype",
    name: "Ponte do Poente",
    controlPoints: AURORA_CONTROL_POINTS,
    sampleSpacing: 2.0,
    subdivisionsPerSegment: 28,
    resolveMetadata(s, totalLength) {
      const ratio = s / totalLength;
      if (ratio >= 0.33 && ratio < 0.58) {
        return {
          sector: 2,
          surface: ratio >= 0.36 && ratio <= 0.52 ? "bridge" : "asphalt",
        };
      }
      if (ratio >= 0.58) {
        return {
          sector: 3,
          surface: ratio >= 0.72 && ratio <= 0.79 ? "tunnel" : "asphalt",
        };
      }
      return { sector: 1, surface: "asphalt" };
    },
  });
  track.sectorNames = {
    1: "S1 · ARQUIBANCADA",
    2: "S2 · PONTE DO POENTE",
    3: "S3 · TÚNEL DO PORTO",
  };
  return track;
}
