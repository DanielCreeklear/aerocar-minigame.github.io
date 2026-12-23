import * as THREE from "three";
import { sampleTrackAtS } from "../tracks/geometry.js";

const LANDMARK_APPROACHES = {
  "aurora-prototype": [0.20, 0.28],
  "port-meridian": [0.28, 0.42],
  "hyperion-flats": [0.53, 0.42],
  "serra-apice": [0.38, 0.58],
  "helios-arena": [0.46, 0.30],
};

// One distant silhouette per circuit. Keep it clear of every part of the course,
// including nearby parallel sections, rather than relying only on the local wall.
export function findLandmarkPlacement(track) {
  const approaches = LANDMARK_APPROACHES[track.id] ?? [0.42, 0.3];
  for (const ratio of [...approaches, 0.58, 0.2, 0.7]) {
    const sample = sampleTrackAtS(track, track.length * ratio);
    if (sample.surface === "tunnel") continue;
    for (const side of [1, -1]) {
      const offset =
        side * (sample.width / 2 + (side > 0 ? sample.runoffRight : sample.runoffLeft) + 38);
      const x = sample.position.x + sample.right.x * offset;
      const z = sample.position.z + sample.right.z * offset;
      const clear = track.samples.every((other) => {
        const distance = Math.hypot(x - other.position.x, z - other.position.z);
        return distance > other.width / 2 + Math.max(other.runoffLeft, other.runoffRight) + 14;
      });
      if (clear) return { x, y: sample.position.y, z };
    }
  }
  return null;
}

function part(group, material, dimensions, position) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...dimensions), material);
  mesh.position.set(...position);
  group.add(mesh);
  return mesh;
}

function lighthouse(group, stone, red) {
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 3.2, 18, 10), stone);
  tower.position.y = 9;
  group.add(tower);
  part(group, red, [6, 1, 6], [0, 17.7, 0]);
  part(group, stone, [3.5, 2.8, 3.5], [0, 19.5, 0]);
  part(group, red, [4.8, 0.8, 4.8], [0, 21.1, 0]);
  part(group, stone, [14, 1.1, 10], [-1, 0, 0]);
}

function dockGantry(group, steel, amber) {
  for (const x of [-8, 8]) {
    for (const z of [-3, 3]) part(group, steel, [1.2, 16, 1.2], [x, 8, z]);
    part(group, steel, [1.2, 1.2, 7.2], [x, 13, 0]);
  }
  part(group, amber, [21, 1.4, 2.3], [0, 16, 0]);
  part(group, steel, [3, 1.6, 3], [2, 14.6, 0]);
  part(group, steel, [0.21, 6, 0.21], [2, 11.2, 0]);
  part(group, amber, [6, 0.8, 2], [2, 8, 0]);
}

function solarArray(group, sand, panels) {
  for (const x of [-7, 0, 7]) {
    part(group, sand, [0.7, 3.8, 0.7], [x, 1.9, 0]);
    for (const z of [-2.4, 2.4]) {
      const panel = part(group, panels, [6.3, 0.25, 4.6], [x, 3.8 - z * 0.5, z]);
      panel.rotation.x = 0.45;
    }
  }
}

function mountainShelter(group, stone, roof) {
  part(group, stone, [14, 2, 9], [0, 1, 0]);
  part(group, stone, [11.5, 5.4, 7], [-0.8, 4.3, 0]);
  part(group, roof, [13.5, 0.45, 8.8], [-0.8, 7, 0]).rotation.z = 0.1;
  part(group, roof, [8.6, 1.1, 0.2], [-0.8, 5.1, 3.56]);
  part(group, stone, [1, 8.4, 1], [3.4, 4.2, -1.7]);
}

function timingTower(group, frame, ivory) {
  for (const x of [-3.8, 3.8]) part(group, frame, [1.3, 19, 2.6], [x, 9.5, 0]);
  for (const y of [7, 12, 17]) part(group, ivory, [9.7, 1, 3.3], [0, y, 0]);
  part(group, frame, [11, 2.7, 3.3], [0, 19.5, 0]);
  part(group, ivory, [11, 0.4, 3.5], [0, 21, 0]);
}

const LANDMARKS = {
  "aurora-prototype": [lighthouse, 0xd8d4bd, 0xa93932],
  "port-meridian": [dockGantry, 0x435b61, 0xd89338],
  "hyperion-flats": [solarArray, 0xbf9d74, 0x314c65],
  "serra-apice": [mountainShelter, 0xa49e88, 0x435148],
  "helios-arena": [timingTower, 0x424a65, 0xd7dce0],
};

export function addTrackLandmark(group, track) {
  const pos = findLandmarkPlacement(track);
  if (!pos) return;
  const [build, color, trim] = LANDMARKS[track.id] ?? LANDMARKS["aurora-prototype"];
  const base = new THREE.Group();
  base.name = `landmark-${track.id}`;
  base.position.set(pos.x, pos.y, pos.z);
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
  const accent = new THREE.MeshStandardMaterial({ color: trim, roughness: 0.58 });
  build(base, body, accent);
  group.add(base);
}
