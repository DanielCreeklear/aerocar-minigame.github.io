import * as THREE from "three";
import { classifyLateralSurface, sampleTrackAtS } from "../tracks/geometry.js";
import { POENTE_MATERIALS, POENTE_TERRACES } from "./circuit-art.js";

function placeAt(track, distance, clearance, side = 1) {
  const sample = sampleTrackAtS(track, distance);
  const bounds = classifyLateralSurface(sample, 0);
  const offset = side * ((side > 0 ? bounds.wallHalfRight : bounds.wallHalfLeft) + clearance);
  const group = new THREE.Group();
  group.position.set(
    sample.position.x + sample.right.x * offset,
    sample.position.y,
    sample.position.z + sample.right.z * offset,
  );
  group.rotation.y = -Math.atan2(sample.tangent.x, -sample.tangent.z);
  return group;
}

function addBox(group, material, width, height, length, x, y, z, structural = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = structural;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function signMaterial(text, width, height, { stripe = true, font = 64 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#233b3d";
  ctx.fillRect(0, 0, width, height);
  if (stripe) {
    ctx.fillStyle = "#c6814f";
    ctx.fillRect(0, 0, 12, height);
  }
  ctx.fillStyle = "#f5e9ce";
  ctx.font = `700 ${font}px "Barlow Condensed", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, height / 2, width - 24);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.85 });
}

function addSign(group, material, width, height, x, y, z, yaw = 0) {
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  sign.position.set(x, y, z);
  sign.rotation.y = yaw;
  sign.receiveShadow = true;
  group.add(sign);
}

function addServiceHall(group, mats, bays, name) {
  const bayLength = 6.8;
  const length = bays.length * bayLength;
  addBox(group, mats.paving, 10.4, 0.22, length + 2, -0.8, -0.12, 0);
  addBox(group, mats.concrete, 0.48, 3.2, length, 3.95, 1.6, 0, true);
  addBox(group, mats.concrete, 8.4, 0.48, length, 0, 3.65, 0, true);
  addBox(group, mats.steel, 3.7, 0.24, length + 0.8, -4.15, 3.45, 0, true);
  addBox(group, mats.oxide, 0.14, 0.21, length, -6.05, 3.45, 0);
  addBox(group, mats.steel, 3.0, 0.22, length - 0.75, 1.45, 4.36, 0);

  for (let index = 0; index <= bays.length; index++) {
    const z = index * bayLength - length / 2;
    addBox(group, mats.concrete, 8.0, 3.4, 0.45, 0, 1.68, z, true);
    addBox(group, mats.steel, 0.27, 3.42, 0.27, -5.65, 1.68, z, true);
  }

  for (const [index, bay] of bays.entries()) {
    const z = (index + 0.5) * bayLength - length / 2;
    const opening = bay === "shut" ? 0 : bay === "half" ? 1.7 : 2.85;
    if (opening < 2.85) {
      addBox(group, mats.shutter, 0.13, 2.85 - opening, 6.28, -3.88, (2.85 + opening) / 2, z);
      for (let y = opening + 0.32; y < 2.8; y += 0.32) {
        addBox(group, mats.steel, 0.035, 0.038, 6.28, -3.96, y, z);
      }
    }
    if (opening > 0) {
      addBox(group, mats.interior, 0.15, 2.9, 6.3, 3.55, 1.45, z);
      addBox(group, mats.fixture, 0.18, 0.08, 3.8, -2.9, 2.96, z);
      addBox(group, mats.fixture, 0.07, 0.16, 2.0, 3.43, 2.4, z);
      addBox(group, mats.oxide, 0.78, 1.01, 1.75, -2.1, 0.51, z - 1.73);
      addBox(group, mats.steel, 0.81, 0.1, 1.8, -2.1, 1.055, z - 1.73);
      addBox(group, mats.paving, 2.25, 0.025, 1.9, -4.55, 0.008, z + 0.2);
    }
  }

  addSign(group, signMaterial(name, 512, 96), 6.5, 0.88, -4.23, 3.73, 0, -Math.PI / 2);
}

function addControlTower(group, mats) {
  addBox(group, mats.concrete, 4.7, 9.8, 4.65, 0, 4.9, 0, true);
  addBox(group, mats.steel, 0.7, 9.6, 1.3, 2.4, 4.8, 1.1);
  addBox(group, mats.concrete, 6.7, 0.42, 6.0, -0.62, 9.58, 0, true);
  addBox(group, mats.glass, 5.95, 1.46, 5.4, -0.65, 10.48, 0);
  addBox(group, mats.concrete, 7.5, 0.38, 6.15, -0.78, 11.44, 0, true);
  addBox(group, mats.oxide, 0.18, 0.43, 6.13, -4.53, 11.44, 0);
  for (const z of [-2.4, -1.2, 0, 1.2, 2.4]) {
    addBox(group, mats.steel, 0.11, 1.48, 0.13, -3.64, 10.48, z);
  }
  for (const y of [2.7, 5.3, 7.9]) {
    addBox(group, mats.steel, 1.5, 0.14, 1.7, 2.71, y, 1.1);
    addBox(group, mats.glass, 0.08, 0.89, 0.72, -2.37, y + 0.58, 0);
  }
  addBox(group, mats.steel, 0.12, 2.5, 0.12, 0.9, 12.81, -1.4);
  addBox(group, mats.oxide, 0.42, 0.19, 0.42, 0.9, 14.13, -1.4);
  addSign(
    group,
    signMaterial("TORRE DO POENTE", 512, 96, { font: 60 }),
    4.1,
    0.78,
    -2.36,
    7.2,
    1.56,
    -Math.PI / 2,
  );
}

function addBayOverlook(group, track, mats) {
  const terrace = placeAt(track, 407, 7.1, -1);
  terrace.name = "PoenteBayOverlook";
  addBox(terrace, mats.concrete, 11.0, 0.66, 24, 0, 0.17, 0, true);
  addBox(terrace, mats.concrete, 8.4, 0.46, 20, -1.31, 0.72, 0, true);
  addBox(terrace, mats.paving, 6.5, 0.18, 18.9, -2.08, 1.02, 0);
  for (const z of [-6.8, 0, 6.8]) {
    addBox(terrace, mats.steel, 0.34, 4.1, 0.32, -4.2, 3.04, z, true);
    addBox(terrace, mats.steel, 0.37, 2.6, 0.32, 0.8, 2.36, z, true);
  }
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.28, 17.3), mats.oxide);
  canopy.position.set(-1.65, 4.27, 0);
  canopy.rotation.z = -0.28;
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  terrace.add(canopy);
  addBox(terrace, mats.steel, 0.12, 0.1, 22, 5.22, 1.2, 0);
  for (const z of [-10, -5, 0, 5, 10]) {
    addBox(terrace, mats.steel, 0.11, 0.75, 0.11, 5.22, 0.87, z);
  }
  group.add(terrace);
}

function addRoadSign(group, track, mats, distance, text) {
  const sign = placeAt(track, distance, 1.75);
  addBox(sign, mats.concrete, 0.85, 0.28, 1.12, 0, 0.06, 0);
  addBox(sign, mats.steel, 0.16, 2.3, 0.16, 0, 1.2, 0);
  addBox(sign, mats.steel, 2.75, 0.86, 0.085, 0, 2.34, 0);
  addSign(sign, signMaterial(text, 512, 128, { font: 78 }), 2.7, 0.81, 0, 2.34, 0.05);
  group.add(sign);
}

function buildTerraceCanopy(span) {
  const profile = new THREE.Shape();
  profile.moveTo(-6.7, 7.25);
  profile.lineTo(-2.7, 7.92);
  profile.lineTo(4.7, 6.6);
  profile.lineTo(4.68, 6.87);
  profile.lineTo(-2.72, 8.38);
  profile.lineTo(-6.7, 7.71);
  profile.closePath();
  const geometry = new THREE.ExtrudeGeometry(profile, { depth: span, bevelEnabled: false });
  geometry.translate(0, 0, -span / 2);
  return geometry;
}

function addPoenteTerraces(group, track, mats) {
  const tread = new THREE.MeshStandardMaterial({ color: 0xc8bda4, roughness: 0.94 });
  const seats = new THREE.MeshStandardMaterial({ color: 0xa95539, roughness: 0.79 });
  const aisle = new THREE.MeshStandardMaterial({ color: 0xe3d1aa, roughness: 0.86 });
  for (const { distance, span, bay } of POENTE_TERRACES) {
    const stand = placeAt(track, distance, 7.6, -1);
    stand.name = `PoenteTerrace${bay}`;
    for (let row = 0; row < 7; row++) {
      const height = 0.64 + row * 0.48;
      const x = 5.2 - row * 1.35;
      addBox(stand, tread, 1.37, height, span, x, height / 2, 0, true);
      for (const side of [-1, 1]) {
        const length = span / 2 - 3.5;
        addBox(stand, seats, 0.31, 0.22, length, x - 0.4, height + 0.11, side * (length / 2 + 2));
      }
      addBox(stand, aisle, 0.24, 0.024, 2.9, x + 0.53, height + 0.012, 0);
    }
    const canopy = new THREE.Mesh(buildTerraceCanopy(span + 1.4), mats.oxide);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    stand.add(canopy);
    for (const z of [-span / 2 + 1, -span / 6, span / 6, span / 2 - 1]) {
      addBox(stand, mats.concrete, 0.48, 7.48, 0.61, -6.05, 3.74, z, true);
      const strut = addBox(stand, mats.steel, 0.22, 3.42, 0.23, -4.86, 6.49, z);
      strut.rotation.z = -0.64;
    }
    addBox(stand, mats.steel, 0.11, 0.09, span, 5.79, 1.5, 0);
    for (let z = -span / 2 + 1; z < span / 2; z += 5) {
      addBox(stand, mats.steel, 0.1, 0.86, 0.1, 5.79, 1.07, z);
    }
    addSign(
      stand,
      signMaterial(`ORLA · ${bay}`, 256, 112),
      2.35,
      0.8,
      5.92,
      1.2,
      span / 2 - 5,
      Math.PI / 2,
    );
    group.add(stand);
  }
}

function addPoenteHeadland(group, track) {
  // Two exposed rock shelves recede as the road curves around the headland.
  const contour = [
    [416, 20, 0.3, 22],
    [428, 14, 5.8, 27],
    [447, 11, 12.8, 33],
    [466, 14, 17.9, 36],
    [483, 12, 16.3, 36],
    [502, 14, 11.2, 30],
    [522, 20, 5.6, 23],
    [540, 26, 0.2, 17],
  ];
  const layers = [
    [0, 0, 0x6c6856],
    [0.14, 0.16, 0x857565],
    [0.1, 0.4, 0xa0856c],
    [0.26, 0.44, 0x8f755d],
    [0.29, 0.75, 0xb29a7e],
    [0.49, 0.86, 0x907d67],
    [0.56, 1, 0x706f53],
    [1, 0.85, 0x687351],
    [1.12, 0, 0x647355],
  ];
  const positions = [];
  const uvs = [];
  const indices = [];
  const width = layers.length;
  for (const [distance, clearance, height, depth] of contour) {
    const s = sampleTrackAtS(track, distance);
    const wall = classifyLateralSurface(s, 0).wallHalfLeft;
    for (const [index, [recession, elevation]] of layers.entries()) {
      const offset = wall + clearance + recession * depth;
      positions.push(
        s.position.x - s.right.x * offset,
        s.position.y + elevation * height - 0.48,
        s.position.z - s.right.z * offset,
      );
      uvs.push((distance - 416) / 124, (index + 0.5) / width);
    }
  }
  for (let i = 0; i < contour.length - 1; i++) {
    for (let j = 0; j < width - 1; j++) {
      const a = i * width + j;
      indices.push(a, a + width, a + 1, a + 1, a + width, a + width + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  for (const [index, [, , tint]] of layers.entries()) {
    ctx.fillStyle = "#" + tint.toString(16).padStart(6, "0");
    ctx.fillRect(0, Math.floor((index * 128) / width), 128, Math.ceil(128 / width));
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  const cliff = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      map,
      flatShading: true,
      roughness: 0.98,
      side: THREE.DoubleSide,
    }),
  );
  cliff.name = "PoenteHeadland";
  cliff.receiveShadow = true;
  group.add(cliff);
}

function addPoenteArchitecture(group, track) {
  const mat = (color, roughness, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const mats = {
    concrete: mat(POENTE_MATERIALS.concrete, 0.92),
    oxide: mat(POENTE_MATERIALS.oxide, 0.61, 0.16),
    steel: mat(POENTE_MATERIALS.steel, 0.67, 0.34),
    glass: mat(0x345554, 0.29, 0.35),
    shutter: mat(0x777c73, 0.79, 0.16),
    interior: mat(0x82725b, 0.92),
    paving: mat(0x807c6d, 0.92),
    fixture: new THREE.MeshBasicMaterial({ color: 0xf5d6a5 }),
  };

  const west = placeAt(track, -34, 7.8);
  west.name = "PoenteGarageWing";
  addServiceHall(west, mats, ["shut", "open", "open", "half", "shut", "open"], "BOXES · A");
  const east = placeAt(track, 31, 7.8);
  addServiceHall(east, mats, ["open", "half", "shut", "shut", "open", "half"], "BOXES · B");
  const tower = placeAt(track, -5, 6.8);
  tower.name = "PoenteControlTower";
  addControlTower(tower, mats);
  const gate = placeAt(track, 65, 5.1);
  for (const x of [-2.3, 2.3]) addBox(gate, mats.concrete, 0.48, 3.8, 0.52, x, 1.9, 0, true);
  addBox(gate, mats.steel, 5.1, 0.87, 0.45, 0, 3.7, 0, true);
  addSign(gate, signMaterial("SAÍDA DOS BOXES", 512, 96), 4.9, 0.78, 0, 3.7, 0.24);
  group.add(west, east, tower, gate);

  addPoenteTerraces(group, track, mats);
  addPoenteHeadland(group, track);
  addRoadSign(group, track, mats, 245, "BAÍA DO POENTE");
  addBayOverlook(group, track, mats);
  addRoadSign(group, track, mats, track.length * 0.351, "PONTE DO POENTE");
}

export function addStartArchitecture(group, track) {
  if (track.id === "aurora-prototype") {
    addPoenteArchitecture(group, track);
    return;
  }
  const material = (color, roughness = 0.84) =>
    new THREE.MeshStandardMaterial({ color, roughness });
  const footing = material(0x8a877f);

  if (track.id === "port-meridian") {
    const depot = placeAt(track, 8, 8.6);
    const teal = material(0x384e50);
    const rib = material(0x5b6661);
    const oxide = material(0x895849);
    const safety = material(0xbb965f);
    addBox(depot, footing, 11, 0.3, 54, 0, -0.08, 0);
    addBox(depot, teal, 9.6, 4.8, 50, 0, 2.4, 0, true);
    addBox(depot, rib, 10, 0.46, 51, 0, 4.9, 0, true);
    addBox(depot, oxide, 4, 2.5, 16, 2.1, 6.27, -12, true);
    addBox(depot, teal, 4, 2.5, 16, 2.1, 6.27, 6, true);
    for (const z of [-20, -10, 0, 10, 20]) {
      addBox(depot, rib, 0.16, 3.18, 7.2, -4.85, 1.72, z);
      for (const column of [-2.6, -1.3, 0, 1.3, 2.6]) {
        addBox(depot, teal, 0.14, 2.9, 0.16, -4.97, 1.72, z + column);
      }
    }
    for (const z of [-28, 28]) {
      addBox(depot, teal, 0.84, 8.9, 0.9, -4.8, 4.4, z, true);
      addBox(depot, safety, 0.9, 0.7, 0.98, -4.8, 0.45, z);
    }
    addBox(depot, safety, 0.95, 0.75, 57, -4.8, 8.6, 0, true);
    addSign(
      depot,
      signMaterial("TERMINAL DO CAIS", 512, 96),
      9.5,
      1.25,
      -4.84,
      4.1,
      0,
      -Math.PI / 2,
    );
    group.add(depot);
    return;
  }

  if (track.id === "hyperion-flats") {
    const shelters = placeAt(track, 9, 7.8);
    const shade = material(0xd1b993);
    const steel = material(0x62655f);
    const solar = material(0x3c5260, 0.58);
    for (const z of [-18, 0, 18]) {
      addBox(shelters, footing, 9.2, 0.28, 14.6, 0, -0.1, z);
      addBox(shelters, shade, 5.8, 0.2, 13.9, 0.1, 3.5, z, true).rotation.z = 0.14;
      addBox(shelters, solar, 3.9, 0.12, 11.9, 0.35, 3.65, z).rotation.z = 0.14;
      addBox(shelters, shade, 0.3, 2.4, 13.2, 2.72, 1.33, z);
      for (const leg of [-6.3, 6.3]) {
        addBox(shelters, steel, 0.22, 3.08, 0.25, -2.63, 1.54, z + leg, true);
      }
    }
    addSign(shelters, signMaterial("SALINAS", 512, 112), 5.2, 0.88, -2.86, 3.26, 0, -Math.PI / 2);
    group.add(shelters);
    return;
  }

  if (track.id === "serra-apice") {
    const station = placeAt(track, 10, 8.8);
    const stone = material(0x84877a);
    const zinc = material(0x4d5a53);
    const shutters = material(0x3f4d48);
    addBox(station, footing, 12, 0.4, 39.5, 0.5, -0.16, 0);
    addBox(station, stone, 9.5, 3.15, 36, 0, 1.58, 0, true);
    for (const side of [-1, 1]) {
      addBox(station, zinc, 6.15, 0.25, 38.3, side * 2.8, 4.02, 0, true).rotation.z = -side * 0.32;
    }
    for (const z of [-13.2, -4.4, 4.4, 13.2]) {
      addBox(station, shutters, 0.12, 2.2, 6.6, -4.8, 1.24, z);
      addBox(station, footing, 0.22, 0.28, 6.9, -4.82, 2.41, z);
    }
    addBox(station, stone, 0.57, 6.2, 0.65, 2.8, 3.1, -13.5, true);
    addSign(
      station,
      signMaterial("ESTAÇÃO DA AGULHA", 512, 96),
      8.2,
      0.86,
      -4.86,
      2.96,
      0,
      -Math.PI / 2,
    );
    group.add(station);
    return;
  }

  const control = placeAt(track, 11, 9.1);
  const enamel = material(0x405366);
  const alloy = material(0x818d94, 0.59);
  const glass = material(0x354b53, 0.36);
  addBox(control, footing, 11.4, 0.35, 57, -0.35, -0.14, 0);
  addBox(control, enamel, 9, 3.55, 54, 0, 1.78, 0, true);
  addBox(control, alloy, 10.0, 0.32, 55, -0.22, 3.6, 0, true);
  addBox(control, enamel, 7.1, 2.35, 42, 0.62, 4.85, 0, true);
  addBox(control, glass, 0.14, 1.23, 39, -2.99, 5.01, 0);
  addBox(control, alloy, 9.2, 0.32, 44, 0.2, 6.13, 0, true);
  for (let z = -24; z <= 24; z += 6) {
    addBox(control, alloy, 0.27, 3.15, 0.28, -4.55, 1.56, z, true);
    if (Math.abs(z) <= 18) addBox(control, alloy, 0.14, 1.25, 0.15, -3.08, 5.01, z);
  }
  addSign(
    control,
    signMaterial("CONTROLE DE PROVA", 512, 96),
    9.2,
    0.9,
    -4.55,
    2.9,
    0,
    -Math.PI / 2,
  );
  group.add(control);
}
