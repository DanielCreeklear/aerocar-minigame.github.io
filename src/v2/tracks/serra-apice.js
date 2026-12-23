import { buildTrackGeometry } from "./geometry.js";

/**
 * Serra da Agulha (~1.95 km technical mountain switchback circuit).
 * Built to showcase regenerative braking (MGU-K), controlled drift, elevation & Apex X exits:
 * - Rising mountain climb into alternating rhythmic hairpins
 * - Crisp downhill switchbacks rewarding Z-mode grip and trail-braking drift
 * - Ridge tunnel and crest bridge before the final slingshot return
 */
const SERRA_APICE_CONTROL_POINTS = [
  { x: 0, y: 0, z: 50, banking: 0, width: 13.5, runoff: 5.0 },
  { x: 0, y: 0, z: -115, banking: 0, width: 13.5, runoff: 6.5 },
  { x: 38, y: 2.5, z: -215, banking: 0.055, width: 14.0, runoff: 7.5 },
  { x: 118, y: 5.8, z: -212, banking: 0.045, width: 14.0, runoff: 7.0 },
  { x: 145, y: 8.5, z: -128, banking: -0.025, width: 13.5, runoff: 6.0 },
  { x: 225, y: 11.4, z: -102, banking: 0.05, width: 13.5, runoff: 6.5 },
  { x: 298, y: 13.8, z: -178, banking: 0.04, width: 13.5, runoff: 5.5 },
  { x: 358, y: 13.2, z: -118, banking: 0.05, width: 13.5, runoff: 5.0 },
  { x: 352, y: 9.8, z: 22, banking: 0.0, width: 13.5, runoff: 3.5 },
  { x: 308, y: 5.5, z: 145, banking: 0.03, width: 14.0, runoff: 6.5 },
  { x: 232, y: 3.2, z: 218, banking: 0.055, width: 14.5, runoff: 7.5 },
  { x: 158, y: 1.8, z: 168, banking: -0.03, width: 13.5, runoff: 6.0 },
  { x: 102, y: 1.0, z: 232, banking: 0.045, width: 14.0, runoff: 7.0 },
  { x: 26, y: 0.3, z: 224, banking: 0.04, width: 14.0, runoff: 6.5 },
  { x: 0, y: 0, z: 140, banking: 0, width: 13.5, runoff: 5.0 },
];

export function createSerraApiceTrack() {
  const track = buildTrackGeometry({
    id: "serra-apice",
    name: "Serra da Agulha",
    controlPoints: SERRA_APICE_CONTROL_POINTS,
    sampleSpacing: 2.0,
    subdivisionsPerSegment: 28,
    resolveMetadata(s, totalLength) {
      const ratio = s / totalLength;
      if (ratio >= 0.31 && ratio < 0.61) {
        return {
          sector: 2,
          surface: ratio >= 0.38 && ratio <= 0.48 ? "bridge" : "asphalt",
        };
      }
      if (ratio >= 0.61) {
        return {
          sector: 3,
          surface: ratio >= 0.69 && ratio <= 0.77 ? "tunnel" : "asphalt",
        };
      }
      return { sector: 1, surface: "asphalt" };
    },
  });
  track.sectorNames = {
    1: "S1 · SUBIDA DA SERRA",
    2: "S2 · MIRANTE ALTO",
    3: "S3 · DESCIDA DO ÁPICE",
  };
  return track;
}
