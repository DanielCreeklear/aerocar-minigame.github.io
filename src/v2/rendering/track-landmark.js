import * as THREE from "three";
import { sampleTrackAtS } from "../tracks/geometry.js";
import { createCorrugatedSteelMaps } from "./procedural-maps.js";

const LANDMARK_APPROACHES = {
  "aurora-prototype": [0.2, 0.28],
  "port-meridian": [0.28, 0.42],
  "hyperion-flats": [0.53, 0.42],
  "serra-apice": [0.38, 0.58],
  // Favor the opening straight/Turn 1 corridor so the lit Ferris wheel anchors Night GP clips
  "helios-arena": [0.14, 0.22, 0.08, 0.46],
};

function createGlowHaloMaterial(innerRgba, outerRgba) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.4, outerRgba.replace(/,\s*0\)$/, ", 0.28)"));
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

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
  // Iconic 36m coastal striped lighthouse on a stepped rocky cliff plinth with volumetric lantern beam
  part(group, stone, [20, 2.2, 14], [0, 0.4, 0]);
  part(group, stone, [14, 1.8, 10], [0, 2.2, 0]);
  part(group, red, [14.5, 0.45, 10.5], [0, 3.2, 0]);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.2, 10.5, 14), stone);
  base.position.y = 8.4;
  const band1 = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.2, 8.2, 14), red);
  band1.position.y = 17.5;
  const band2 = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.6, 8.8, 14), stone);
  band2.position.y = 25.8;
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 3.4, 1.3, 14), red);
  gallery.position.y = 30.8;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 3.8, 12), glow);
  lantern.position.y = 33.2;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.6, 4.4, 14), red);
  cap.position.y = 37.2;

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20),
    createGlowHaloMaterial("rgba(255, 224, 130, 0.45)", "rgba(255, 180, 60, 0)"),
  );
  halo.position.set(0, 33.2, 3.2);
  const beamCanvas = document.createElement("canvas");
  beamCanvas.width = 16;
  beamCanvas.height = 64;
  const bCtx = beamCanvas.getContext("2d");
  const bGrad = bCtx.createLinearGradient(0, 0, 0, 64);
  bGrad.addColorStop(0, "rgba(255, 232, 164, 0.16)");
  bGrad.addColorStop(0.5, "rgba(255, 220, 140, 0.05)");
  bGrad.addColorStop(1, "rgba(255, 210, 120, 0)");
  bCtx.fillStyle = bGrad;
  bCtx.fillRect(0, 0, 16, 64);
  const beamMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(beamCanvas),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  const beamGeo = new THREE.ConeGeometry(9.5, 52, 12, 1, true);
  beamGeo.rotateZ(Math.PI / 2);
  const beamL = new THREE.Mesh(beamGeo, beamMat);
  beamL.position.set(28, 33.2, 0);
  const beamR = new THREE.Mesh(beamGeo, beamMat);
  beamR.position.set(-28, 33.2, 0);
  beamR.rotation.y = Math.PI;
  group.add(base, band1, band2, gallery, lantern, cap, halo, beamL, beamR);
}

function dockGantry(group, steel, amber, glow) {
  // Colossal 38m ship-to-shore twin-boom port crane with bracing, stay cables, cab & corrugated cargo
  const steelMaps = createCorrugatedSteelMaps(128);
  const cargoMat = new THREE.MeshStandardMaterial({
    color: 0xc24c28,
    map: steelMaps.map,
    normalMap: steelMaps.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: steelMaps.roughnessMap,
    roughness: 0.78,
    metalness: 0.22,
  });
  const cabMat = new THREE.MeshStandardMaterial({
    color: 0x26323c,
    roughness: 0.35,
    metalness: 0.55,
  });

  // Grounded concrete rail sill pads
  part(group, cabMat, [25, 1.2, 12], [0, -0.1, 0]);
  for (const x of [-10, 10]) {
    for (const z of [-4.5, 4.5]) {
      part(group, steel, [1.6, 32, 1.6], [x, 16, z]);
      part(group, amber, [2.1, 2.8, 2.1], [x, 1.4, z]);
    }
    part(group, steel, [1.3, 1.3, 10.6], [x, 11, 0]);
    part(group, steel, [1.4, 1.4, 10.6], [x, 20, 0]);
    part(group, steel, [1.6, 1.6, 10.6], [x, 29, 0]);
    // Diagonal truss cross-brace between portal legs
    const brace = part(group, steel, [0.7, 13.5, 0.7], [x, 15.5, 0]);
    brace.rotation.x = 0.62;
  }
  part(group, amber, [40, 2.2, 3.2], [0, 31.5, 0]);
  part(group, steel, [24, 1.3, 1.5], [0, 38.2, 0]);
  part(group, steel, [1.2, 8.2, 1.2], [-10, 35.2, 0]);
  part(group, steel, [1.2, 8.2, 1.2], [10, 35.2, 0]);
  // Angled boom stay cables
  for (const side of [-1, 1]) {
    const stay = part(group, steel, [0.35, 12.2, 0.35], [side * 14.2, 35.2, 0]);
    stay.rotation.z = side * 0.92;
  }
  // Illuminated operator cab suspended under the main boom
  part(group, cabMat, [3.2, 2.6, 3.2], [-4.5, 29.0, 2.2]);
  part(group, glow, [2.6, 1.2, 0.25], [-4.5, 29.1, 3.82]);
  // Hanging corrugated shipping container & crane trolley cables
  part(group, steel, [4.6, 1.8, 4.2], [6.5, 29.4, 0]);
  part(group, steel, [0.28, 11.4, 0.28], [4.6, 23.0, 0]);
  part(group, steel, [0.28, 11.4, 0.28], [8.4, 23.0, 0]);
  part(group, cargoMat, [11.4, 3.2, 3.2], [6.5, 16.5, 0]);
  // Aviation beacon lights on boom tips
  part(group, glow, [1.4, 1.4, 1.4], [-19.4, 33.4, 0]);
  part(group, glow, [1.4, 1.4, 1.4], [19.4, 33.4, 0]);
}

function solarArray(group, sand, panels, glow) {
  // Dramatic desert Ivanpah-style 42m solar power tower with additive receiver bloom & heliostat wings
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(18, 20, 1.0, 16), sand);
  pad.position.y = 0.0;
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 4.6, 34, 12), sand);
  tower.position.y = 17;
  const receiver = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 6.4, 14), glow);
  receiver.position.y = 37.0;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3.6, 3.2, 12), panels);
  crown.position.y = 41.6;
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    createGlowHaloMaterial("rgba(255, 244, 190, 0.85)", "rgba(255, 196, 80, 0)"),
  );
  halo.position.set(0, 37.0, 4.2);
  const haloBack = halo.clone();
  haloBack.position.set(0, 37.0, -4.2);
  group.add(pad, tower, receiver, crown, halo, haloBack);

  for (const x of [-16, -9.5, 9.5, 16]) {
    part(group, sand, [2.0, 0.9, 2.0], [x, 0.5, 2.4]);
    part(group, sand, [0.85, 4.2, 0.85], [x, 2.6, 2.4]);
    const panel = part(group, panels, [5.8, 0.32, 6.2], [x, 4.9, 2.4]);
    panel.rotation.x = 0.42;
    panel.rotation.y = x > 0 ? -0.35 : 0.35;
  }
}

function mountainShelter(group, stone, roof, glow) {
  // Alpine summit observatory with slate bastion, sloped chalet roof, glowing glass band & radar dome
  part(group, stone, [20, 3.8, 12], [0, 1.4, 0]);
  part(group, stone, [14, 9.5, 8.5], [-1.5, 8.0, 0]);
  const chaletRoof = part(group, roof, [17.4, 1.0, 11.2], [-1.5, 13.0, 0]);
  chaletRoof.rotation.z = 0.14;
  // Snow-bright eave accent line
  const snowEave = part(
    group,
    new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.65 }),
    [17.6, 0.35, 11.4],
    [-1.5, 13.55, 0],
  );
  snowEave.rotation.z = 0.14;
  // Warm panoramic chalet windows (both front and rear sides)
  part(group, glow, [10.8, 2.1, 0.3], [-1.5, 9.4, 4.35]);
  part(group, glow, [10.8, 2.1, 0.3], [-1.5, 9.4, -4.35]);
  // Tall summit radar needle tower & illuminated dome
  part(group, stone, [2.6, 22, 2.6], [6.2, 12.5, -1.6]);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.8, 14, 10), roof);
  dome.position.set(6.2, 25.0, -1.6);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), glow);
  beacon.position.set(6.2, 30.8, -1.6);
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    createGlowHaloMaterial("rgba(255, 210, 120, 0.65)", "rgba(255, 150, 40, 0)"),
  );
  halo.position.set(6.2, 30.8, -0.1);
  part(group, stone, [0.55, 4.5, 0.55], [6.2, 28.4, -1.6]);
  group.add(dome, beacon, halo);
}

function timingTower(group, frame, ivory, glow) {
  // Illuminated 44m Night GP observation Ferris wheel on concrete plaza with glowing hub, 12 gondolas & halo
  const wheelY = 24.0;
  part(group, frame, [24, 2.4, 11], [0, 0.8, 0]);
  part(group, ivory, [24.4, 0.35, 11.4], [0, 2.1, 0]);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(18.0, 0.95, 8, 32), glow);
  ring.position.set(0, wheelY, 0);
  const outerTrim = new THREE.Mesh(new THREE.TorusGeometry(19.0, 0.35, 6, 32), ivory);
  outerTrim.position.set(0, wheelY, 0);
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(12.2, 0.58, 6, 24), ivory);
  innerRing.position.set(0, wheelY, 0);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 4.2, 12), frame);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, wheelY, 0);
  const hubGlow = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 4.5, 12), glow);
  hubGlow.rotation.x = Math.PI / 2;
  hubGlow.position.set(0, wheelY, 0);
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 52),
    createGlowHaloMaterial("rgba(255, 200, 72, 0.42)", "rgba(255, 140, 40, 0)"),
  );
  halo.position.set(0, wheelY, 2.6);
  group.add(ring, outerTrim, innerRing, hub, hubGlow, halo);

  // 12 radial spokes + all 12 lit observation gondolas
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spoke = part(
      group,
      frame,
      [0.42, 18.0, 0.42],
      [Math.cos(a) * 9.0, wheelY + Math.sin(a) * 9.0, 0],
    );
    spoke.rotation.z = a - Math.PI / 2;
    part(group, ivory, [2.0, 1.5, 2.0], [Math.cos(a) * 18.0, wheelY + Math.sin(a) * 18.0, 0]);
    part(group, glow, [1.5, 0.65, 2.1], [Math.cos(a) * 18.0, wheelY + Math.sin(a) * 18.0 + 0.15, 0]);
  }
  // Twin splayed A-frame legs planted firmly into the concrete plaza with cross-brace
  for (const side of [-1, 1]) {
    const leg = part(group, frame, [1.8, 28, 2.4], [side * 7.4, 12.0, -2.0]);
    leg.rotation.z = side * 0.28;
    const legB = part(group, frame, [1.8, 28, 2.4], [side * 7.4, 12.0, 2.0]);
    legB.rotation.z = side * 0.28;
    part(group, frame, [1.2, 1.2, 5.2], [side * 9.6, 8.2, 0]);
  }
}

const LANDMARKS = {
  "aurora-prototype": [lighthouse, 0xddd7c2, 0xb8362e, 0xffdc80],
  "port-meridian": [dockGantry, 0x455f68, 0xe09628, 0xff6b35],
  "hyperion-flats": [solarArray, 0xc9ab80, 0x28435e, 0xfff0b0],
  "serra-apice": [mountainShelter, 0x9b9682, 0x3b4942, 0xffcf70],
  "helios-arena": [timingTower, 0x46506e, 0xe5e8ee, 0xffbe2e],
};

export function addTrackLandmark(group, track) {
  const pos = findLandmarkPlacement(track);
  if (!pos) return;
  const [build, color, trim, glowHex] = LANDMARKS[track.id] ?? LANDMARKS["aurora-prototype"];
  const base = new THREE.Group();
  base.name = `landmark-${track.id}`;
  base.position.set(pos.x, pos.y, pos.z);
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.16 });
  const accent = new THREE.MeshStandardMaterial({ color: trim, roughness: 0.48, metalness: 0.22 });
  const glow = new THREE.MeshStandardMaterial({
    color: glowHex,
    emissive: glowHex,
    emissiveIntensity: 1.55,
    roughness: 0.24,
  });
  build(base, body, accent, glow);
  group.add(base);
}
