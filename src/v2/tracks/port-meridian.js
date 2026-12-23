import { buildTrackGeometry } from "./geometry.js";

/**
 * Cais do Guindaste (~1.65 km closed technical harbor & viaduct circuit).
 * Designed as the technical counterpart to Ponte do Poente:
 * - Dockside main straight & heavy T1 braking
 * - Tight dockland chicane (T1-T2-T3)
 * - Elevated Coastal Viaduct sweep (Sector 2)
 * - Downhill braking into banked Meridian Hairpin
 * - Container terminal tunnel & fast final return (Sector 3)
 */
const PORT_MERIDIAN_CONTROL_POINTS = [
  { x: 0, y: 0, z: 55, banking: 0, width: 13.5, runoff: 4.5 },
  { x: 0, y: 0, z: -105, banking: 0, width: 13.5, runoff: 5.0 },
  { x: 0, y: 0, z: -205, banking: 0, width: 13.5, runoff: 6.5 },
  { x: 48, y: 0.4, z: -275, banking: 0.04, width: 13.5, runoff: 7.0 },
  { x: 108, y: 0.8, z: -232, banking: -0.02, width: 13.5, runoff: 6.0 },
  { x: 168, y: 2.0, z: -292, banking: 0.03, width: 13.5, runoff: 6.5 },
  { x: 264, y: 6.2, z: -298, banking: 0.05, width: 13.5, runoff: 3.5 },
  { x: 334, y: 8.6, z: -205, banking: 0.045, width: 13.5, runoff: 3.0 },
  { x: 334, y: 8.6, z: -28, banking: 0, width: 13.5, runoff: 3.0 },
  { x: 294, y: 3.0, z: 108, banking: 0, width: 14.0, runoff: 7.5 },
  { x: 224, y: 0.5, z: 196, banking: 0.06, width: 14.5, runoff: 8.5 },
  { x: 152, y: 0.5, z: 192, banking: 0, width: 13.5, runoff: 4.5 },
  { x: 108, y: 0.5, z: 248, banking: 0.03, width: 13.5, runoff: 6.0 },
  { x: 28, y: 0.2, z: 238, banking: 0.04, width: 14.0, runoff: 6.5 },
  { x: 0, y: 0, z: 155, banking: 0, width: 13.5, runoff: 4.5 },
];

export function createPortMeridianTrack() {
  const track = buildTrackGeometry({
    id: "port-meridian",
    name: "Cais do Guindaste",
    controlPoints: PORT_MERIDIAN_CONTROL_POINTS,
    sampleSpacing: 2.0,
    subdivisionsPerSegment: 28,
    resolveMetadata(s, totalLength) {
      const ratio = s / totalLength;
      if (ratio >= 0.31 && ratio < 0.59) {
        return {
          sector: 2,
          surface: ratio >= 0.34 && ratio <= 0.54 ? "bridge" : "asphalt",
        };
      }
      if (ratio >= 0.59) {
        return {
          sector: 3,
          surface: ratio >= 0.72 && ratio <= 0.8 ? "tunnel" : "asphalt",
        };
      }
      return { sector: 1, surface: "asphalt" };
    },
  });
  track.sectorNames = {
    1: "S1 · DOCK CHICANE",
    2: "S2 · COASTAL VIADUCT",
    3: "S3 · MERIDIAN TUNNEL",
  };
  return track;
}
