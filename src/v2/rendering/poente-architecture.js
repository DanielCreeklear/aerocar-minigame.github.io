import * as THREE from "three";
import { classifyLateralSurface, sampleTrackAtS } from "../tracks/geometry.js";
import { POENTE_MATERIALS } from "./circuit-art.js";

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

export function addPoenteArchitecture(group, track) {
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

  addRoadSign(group, track, mats, 245, "BAÍA DO POENTE");
  addBayOverlook(group, track, mats);
  addRoadSign(group, track, mats, track.length * 0.351, "PONTE DO POENTE");
}
