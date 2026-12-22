import { buildTrackGeometry } from "./geometry.js";

/**
 * Hyperion Flats (~2.35 km high-speed power circuit).
 * Built specifically to showcase Aero X top speed, slipstream drafting, and ERS deployment:
 * - Twin 450m+ full-throttle straights with generous width for overtaking
 * - Wide banked parabolica corners rewarding late X -> Z transitions
 * - Two heavy braking zones into wide banked hairpins for massive MGU-K harvest + Apex X exits
 * - Elevated skybridge straight and fast tunnel return
 */
const HYPERION_FLATS_CONTROL_POINTS = [
  { x: 0, y: 0, z: 60, banking: 0, width: 15.0, runoff: 5.0 },
  { x: 0, y: 0, z: -160, banking: 0, width: 15.0, runoff: 5.5 },
  { x: 0, y: 0, z: -380, banking: 0, width: 15.0, runoff: 7.0 },
  { x: 32, y: 0.6, z: -510, banking: 0.055, width: 15.0, runoff: 8.5 },
  { x: 145, y: 1.5, z: -535, banking: 0.065, width: 15.0, runoff: 8.5 },
  { x: 255, y: 3.5, z: -455, banking: 0.04, width: 14.5, runoff: 6.5 },
  { x: 315, y: 8.5, z: -320, banking: 0.0, width: 14.5, runoff: 4.0 },
  { x: 355, y: 9.0, z: -90, banking: 0.0, width: 14.5, runoff: 4.0 },
  { x: 385, y: 6.5, z: 145, banking: 0.0, width: 15.0, runoff: 6.0 },
  { x: 365, y: 1.8, z: 345, banking: 0.02, width: 15.0, runoff: 8.5 },
  { x: 275, y: 0.5, z: 430, banking: 0.06, width: 15.0, runoff: 9.0 },
  { x: 155, y: 0.4, z: 405, banking: 0.055, width: 15.0, runoff: 8.0 },
  { x: 65, y: 0.2, z: 330, banking: 0.03, width: 14.5, runoff: 6.5 },
  { x: 14, y: 0, z: 235, banking: 0, width: 14.5, runoff: 5.5 },
  { x: 0, y: 0, z: 150, banking: 0, width: 15.0, runoff: 5.0 },
];

export function createHyperionFlatsTrack() {
  const track = buildTrackGeometry({
    id: "hyperion-flats",
    name: "Hyperion Flats",
    controlPoints: HYPERION_FLATS_CONTROL_POINTS,
    sampleSpacing: 2.0,
    subdivisionsPerSegment: 28,
    resolveMetadata(s, totalLength) {
      const ratio = s / totalLength;
      if (ratio >= 0.34 && ratio < 0.62) {
        return {
          sector: 2,
          surface: ratio >= 0.38 && ratio <= 0.54 ? "bridge" : "asphalt",
        };
      }
      if (ratio >= 0.62) {
        return {
          sector: 3,
          surface: ratio >= 0.74 && ratio <= 0.81 ? "tunnel" : "asphalt",
        };
      }
      return { sector: 1, surface: "asphalt" };
    },
  });
  track.sectorNames = {
    1: "S1 · SLIPSTREAM STRAIGHT",
    2: "S2 · HYPERION SKYBRIDGE",
    3: "S3 · PARABOLICA RETURN",
  };
  return track;
}
