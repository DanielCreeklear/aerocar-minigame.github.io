// The same rendering pieces take their cues from the place each circuit represents.
export const POENTE_MATERIALS = {
  concrete: 0xc4b69b,
  oxide: 0x9e5038,
  steel: 0x345c59,
};

export const POENTE_TERRACES = [
  { distance: -20, span: 62, bay: "A" },
  { distance: 110, span: 40, bay: "B" },
];

const CIRCUIT_ART = {
  "aurora-prototype": {
    gantry: {
      frame: POENTE_MATERIALS.steel,
      trim: POENTE_MATERIALS.oxide,
      depth: 1.15,
      braced: true,
    },
    asphalt: 0xb8b3a7,
    apron: "#a49c87",
    apronPattern: "slabs",
    kerb: "#a42729",
    wall: "#ad9a7b",
    rail: "#3d5750",
    reflector: "#efd699",
    panels: 8,
    lamp: { interval: 32, height: 3.6, arm: 0.9, width: 0.22, side: -1, color: 0x354551 },
  },
  "port-meridian": {
    standRoof: { color: 0x4d5a5c, depth: 8.4, pitch: 0.03, height: 7.5 },
    gantry: { frame: 0x304953, trim: 0xc99c4e, depth: 1.25, braced: true },
    asphalt: 0xbac6c9,
    apron: "#4d5558",
    apronPattern: "dock",
    kerb: "#b2681e",
    wall: "#415b61",
    rail: "#26363b",
    reflector: "#ecad43",
    panels: 12,
    lamp: { interval: 62, height: 8.2, arm: 2.6, width: 0.32, side: -1, color: 0x485457 },
  },
  "hyperion-flats": {
    standRoof: { color: 0xc8b28e, depth: 6.7, pitch: 0.13, height: 7.4 },
    gantry: { frame: 0x84725d, trim: 0xc38f60, depth: 0.54, braced: false },
    asphalt: 0xc5b8a7,
    apron: "#bdab8d",
    apronPattern: "sand",
    kerb: "#985132",
    wall: "#ab896a",
    rail: "#77604e",
    reflector: "#e6c8a0",
    panels: 5,
    lamp: { interval: 102, height: 3.2, arm: 0.55, width: 0.14, side: 1, color: 0x655340 },
  },
  "serra-apice": {
    standRoof: { color: 0x636e59, depth: 9.2, pitch: -0.22, height: 7.7 },
    gantry: { frame: 0x43524b, trim: 0xc5bbae, depth: 0.72, braced: true },
    asphalt: 0xc8cec5,
    apron: "#6b7367",
    apronPattern: "drain",
    kerb: "#526143",
    wall: "#858e80",
    rail: "#474e46",
    reflector: "#eee7ce",
    panels: 15,
    lamp: { interval: 44, height: 4.1, arm: 0.85, width: 0.2, side: 1, color: 0x4c5548 },
  },
  "helios-arena": {
    standRoof: { color: 0x8797a0, depth: 11.7, pitch: 0.12, height: 8.25 },
    gantry: { frame: 0x363d4d, trim: 0xaabdd5, depth: 1.48, braced: false },
    asphalt: 0xc1c4d5,
    apron: "#353c4d",
    apronPattern: "paint",
    kerb: "#4e5098",
    wall: "#434860",
    rail: "#262b3d",
    reflector: "#bbcee8",
    panels: 6,
    lamp: { interval: 78, height: 10, arm: 3.25, width: 0.38, side: 0, color: 0x35384e },
  },
};

export function getCircuitArt(trackId) {
  return CIRCUIT_ART[trackId] ?? CIRCUIT_ART["aurora-prototype"];
}
