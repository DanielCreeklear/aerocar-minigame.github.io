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
    asphalt: 0xaca89e,
    apron: "#7c7769",
    apronPattern: "slabs",
    kerb: "#a82426",
    wall: "#91836c",
    rail: "#2f4742",
    reflector: "#efd699",
    panels: 8,
    lamp: { interval: 28, height: 4.8, arm: 1.45, width: 0.22, side: -1, color: 0x2c3944 },
  },
  "port-meridian": {
    standRoof: { color: 0x455255, depth: 8.4, pitch: 0.03, height: 7.5 },
    gantry: { frame: 0x29404a, trim: 0xc99c4e, depth: 1.25, braced: true },
    asphalt: 0xaab6ba,
    apron: "#3f474a",
    apronPattern: "dock",
    kerb: "#b86818",
    wall: "#364c52",
    rail: "#202e33",
    reflector: "#ecad43",
    panels: 12,
    lamp: { interval: 44, height: 8.2, arm: 2.6, width: 0.32, side: -1, color: 0x3b474a },
  },
  "hyperion-flats": {
    standRoof: { color: 0xbfa884, depth: 6.7, pitch: 0.13, height: 7.4 },
    gantry: { frame: 0x6f5f4d, trim: 0xc38f60, depth: 0.54, braced: false },
    asphalt: 0xb6a997,
    apron: "#9d8b6f",
    apronPattern: "sand",
    kerb: "#a04728",
    wall: "#947458",
    rail: "#5e4a3b",
    reflector: "#e6c8a0",
    panels: 5,
    lamp: { interval: 56, height: 4.6, arm: 1.05, width: 0.18, side: 1, color: 0x564636 },
  },
  "serra-apice": {
    standRoof: { color: 0x535e4a, depth: 9.2, pitch: -0.22, height: 7.7 },
    gantry: { frame: 0x37453e, trim: 0xc5bbae, depth: 0.72, braced: true },
    asphalt: 0xb5bbb2,
    apron: "#50594d",
    apronPattern: "drain",
    kerb: "#9e2e2a",
    wall: "#6c7668",
    rail: "#3b423a",
    reflector: "#eee7ce",
    panels: 15,
    lamp: { interval: 36, height: 5.0, arm: 1.25, width: 0.22, side: 1, color: 0x3e473b },
  },
  "helios-arena": {
    standRoof: { color: 0x768690, depth: 11.7, pitch: 0.12, height: 8.25 },
    gantry: { frame: 0x2c3342, trim: 0xaabdd5, depth: 1.48, braced: false },
    asphalt: 0xadb1c4,
    apron: "#2b3242",
    apronPattern: "paint",
    kerb: "#c42e30",
    wall: "#363b52",
    rail: "#1e2333",
    reflector: "#bbcee8",
    panels: 6,
    lamp: { interval: 48, height: 9.6, arm: 3.1, width: 0.36, side: 0, color: 0x2b2f44 },
  },
};

export function getCircuitArt(trackId) {
  return CIRCUIT_ART[trackId] ?? CIRCUIT_ART["aurora-prototype"];
}
