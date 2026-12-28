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

function lighthouse(group, stone, red, glow) {
  // Iconic 36m coastal striped lighthouse on a cliffside terrace
  part(group, stone, [18, 2.2, 12], [-1, 0.8, 0]);
  part(group, red, [18.4, 0.45, 12.4], [-1, 2.0, 0]);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.2, 11, 14), stone);
  base.position.y = 6.5;
  const band1 = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.2, 8.5, 14), red);
  band1.position.y = 16.0;
  const band2 = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.6, 9.0, 14), stone);
  band2.position.y = 24.5;
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 3.4, 1.4, 14), red);
  gallery.position.y = 29.6;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 3.8, 12), glow);
  lantern.position.y = 32.1;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.5, 4.2, 14), red);
  cap.position.y = 36.0;
  group.add(base, band1, band2, gallery, lantern, cap);
}

function dockGantry(group, steel, amber, glow) {
  // Colossal 38m ship-to-shore twin-boom port crane
  for (const x of [-10, 10]) {
    for (const z of [-4.5, 4.5]) {
      part(group, steel, [1.8, 32, 1.8], [x, 16, z]);
      part(group, amber, [2.2, 2.6, 2.2], [x, 1.3, z]);
    }
    part(group, steel, [1.6, 1.6, 10.6], [x, 18, 0]);
    part(group, steel, [1.6, 1.6, 10.6], [x, 29, 0]);
  }
  part(group, amber, [38, 2.2, 3.4], [0, 31.5, 0]);
  part(group, steel, [24, 1.4, 1.6], [0, 37.5, 0]);
  part(group, steel, [1.2, 7.5, 1.2], [-10, 35.0, 0]);
  part(group, steel, [1.2, 7.5, 1.2], [10, 35.0, 0]);
  // Hanging shipping container & crane trolley
  part(group, steel, [4.5, 2.2, 4.2], [5, 29.2, 0]);
  part(group, steel, [0.35, 11, 0.35], [5, 23, 0]);
  part(group, amber, [11, 3.2, 3.2], [5, 16.5, 0]);
  // Aviation beacon lights on top of booms
  part(group, glow, [1.4, 1.4, 1.4], [-18.5, 33.4, 0]);
  part(group, glow, [1.4, 1.4, 1.4], [18.5, 33.4, 0]);
}

function solarArray(group, sand, panels, glow) {
  // Dramatic desert Ivanpah-style 42m solar power tower flanked by heliostat mirror wings
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 4.6, 34, 12), sand);
  tower.position.y = 17;
  const receiver = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 6.4, 14), glow);
  receiver.position.y = 37.0;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3.6, 3.2, 12), panels);
  crown.position.y = 41.6;
  group.add(tower, receiver, crown);
  for (const x of [-15, -8.5, 8.5, 15]) {
    part(group, sand, [0.9, 4.2, 0.9], [x, 2.1, 2]);
    const panel = part(group, panels, [5.8, 0.32, 6.2], [x, 4.4, 2]);
    panel.rotation.x = 0.42;
    panel.rotation.y = x > 0 ? -0.35 : 0.35;
  }
}

function mountainShelter(group, stone, roof, glow) {
  // Alpine summit observatory with stone bastion, sloped chalet roof, and radar/beacon dome
  part(group, stone, [18, 3.6, 11], [0, 1.8, 0]);
  part(group, stone, [14, 9.5, 8.5], [-1.5, 8.0, 0]);
  const chaletRoof = part(group, roof, [16.8, 0.9, 10.6], [-1.5, 13.0, 0]);
  chaletRoof.rotation.z = 0.14;
  part(group, glow, [10.5, 2.2, 0.35], [-1.5, 9.4, 4.35]);
  // Tall summit radar needle tower
  part(group, stone, [2.6, 22, 2.6], [6.2, 12.5, -1.6]);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.6, 14, 10), roof);
  dome.position.set(6.2, 25.0, -1.6);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), glow);
  beacon.position.set(6.2, 30.8, -1.6);
  part(group, stone, [0.55, 4.5, 0.55], [6.2, 28.4, -1.6]);
  group.add(dome, beacon);
}

function timingTower(group, frame, ivory, glow) {
  // Illuminated 42m stadium observation wheel + A-frame legs (unmistakable night landmark)
  const wheelY = 23.0;
  const ringGeo = new THREE.TorusGeometry(17.5, 0.95, 8, 28);
  const ring = new THREE.Mesh(ringGeo, glow);
  ring.position.set(0, wheelY, 0);
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(12.2, 0.55, 6, 24), ivory);
  innerRing.position.set(0, wheelY, 0);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 3.6, 12), frame);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, wheelY, 0);
  group.add(ring, innerRing, hub);
  // Radial spokes + lit gondolas
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spoke = part(group, frame, [0.42, 17.5, 0.42], [Math.cos(a) * 8.75, wheelY + Math.sin(a) * 8.75, 0]);
    spoke.rotation.z = a - Math.PI / 2;
    if (i % 2 === 0) {
      part(group, ivory, [1.8, 1.5, 1.8], [Math.cos(a) * 17.5, wheelY + Math.sin(a) * 17.5, 0]);
    }
  }
  // Twin splayed A-frame legs planted firmly to the ground
  for (const side of [-1, 1]) {
    const leg = part(group, frame, [1.8, 27, 2.6], [side * 7.2, 11.5, -1.8]);
    leg.rotation.z = side * 0.28;
    const legB = part(group, frame, [1.8, 27, 2.6], [side * 7.2, 11.5, 1.8]);
    legB.rotation.z = side * 0.28;
  }
}

const LANDMARKS = {
  "aurora-prototype": [lighthouse, 0xddd7c2, 0xb8362e, 0xffdc80],
  "port-meridian": [dockGantry, 0x3b5259, 0xe09628, 0xff6230],
  "hyperion-flats": [solarArray, 0xc9ab80, 0x28435e, 0xfff0b0],
  "serra-apice": [mountainShelter, 0x9b9682, 0x3b4942, 0xffcf70],
  "helios-arena": [timingTower, 0x353c52, 0xe5e8ee, 0xffbe2e],
};

export function addTrackLandmark(group, track) {
  const pos = findLandmarkPlacement(track);
  if (!pos) return;
  const [build, color, trim, glowHex] = LANDMARKS[track.id] ?? LANDMARKS["aurora-prototype"];
  const base = new THREE.Group();
  base.name = `landmark-${track.id}`;
  base.position.set(pos.x, pos.y, pos.z);
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
  const accent = new THREE.MeshStandardMaterial({ color: trim, roughness: 0.52 });
  const glow = new THREE.MeshStandardMaterial({
    color: glowHex,
    emissive: glowHex,
    emissiveIntensity: 1.45,
    roughness: 0.24,
  });
  build(base, body, accent, glow);
  group.add(base);
}
