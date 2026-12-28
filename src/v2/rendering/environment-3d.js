import * as THREE from "three";
import { RRT4_PALETTE } from "../config/palette.js";
import { TRACK_CATALOG } from "../tracks/index.js";
import { freezeStaticTransforms, mergeStaticMeshesByMaterial } from "./mesh-optimizer.js";
import { createTerrainNormalMap, createWaterNormalMap } from "./procedural-maps.js";

function buildTrackClearanceTester() {
  const allTracks = TRACK_CATALOG.map((def) => def.create());
  return function isClearOfAllTracks(x, z, extraMargin = 8) {
    for (const track of allTracks) {
      for (let i = 0; i < track.samples.length; i += 2) {
        const s = track.samples[i];
        const minD = s.width * 0.5 + 1.4 + Math.max(s.runoffLeft, s.runoffRight) + extraMargin;
        const dx = s.position.x - x;
        const dz = s.position.z - z;
        if (dx * dx + dz * dz < minD * minD) return false;
      }
    }
    return true;
  };
}

import { TRACK_THEMES, getTrackTheme } from "../config/track-themes.js";
export { TRACK_THEMES, getTrackTheme };

export function createSunsetSkyDome(trackId = "aurora-prototype") {
  const theme = getTrackTheme(trackId);
  const skyGeo = new THREE.SphereGeometry(2200, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(theme.skyTop) },
      midColor: { value: new THREE.Color(theme.skyMid) },
      horizonColor: { value: new THREE.Color(theme.skyHorizon) },
      sunDir: { value: new THREE.Vector3(...theme.sunDir).normalize() },
      sunDisc: { value: theme.sunDisc },
      clouds: { value: theme.clouds },
      stars: { value: theme.stars ?? 0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform float sunDisc;
      uniform float clouds;
      uniform float stars;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.22, h));
        col = mix(col, topColor, smoothstep(0.20, 0.76, h));

        // Crisp circular pinpoint stars ONLY on explicit night tracks (helios-arena)
        if (stars > 0.01 && h > 0.08) {
          vec2 sg = vec2(atan(dir.z, dir.x) * 38.0, asin(h) * 44.0);
          vec2 cell = floor(sg);
          vec2 local = fract(sg);
          float h1 = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
          if (h1 > 0.90) {
            vec2 starPos = vec2(
              0.22 + 0.56 * fract(h1 * 17.3),
              0.22 + 0.56 * fract(h1 * 31.7)
            );
            float d = length(local - starPos);
            float core = 1.0 - smoothstep(0.012, 0.065, d);
            float mag = mix(0.45, 1.0, fract(h1 * 53.1));
            float fade = smoothstep(0.08, 0.30, h) * stars;
            col += vec3(0.92, 0.96, 1.0) * core * mag * fade * 0.95;
          }
        }

        // Soft painted RRT4 horizon cloud strata visible in portrait & landscape skies
        float plane = 0.24 / (h + 0.06);
        vec2 cloudPos = dir.xz * plane;
        vec2 wind = normalize(sunDir.xz + vec2(0.03, 0.0));
        vec2 bands = vec2(dot(cloudPos, wind), dot(cloudPos, vec2(-wind.y, wind.x)));
        float strata = sin(bands.x * 0.78 + bands.y * 2.4) + 0.45 * sin(bands.y * 4.8 - bands.x * 1.9 + 0.8);
        float veil = smoothstep(-0.08, 0.86, strata);
        float heightMask = smoothstep(0.02, 0.09, h) * (1.0 - smoothstep(0.28, 0.66, h));
        float sunAmt = max(dot(dir, sunDir), 0.0);
        vec3 cloudShadow = mix(topColor * 0.88, vec3(0.24, 0.27, 0.46), 0.38);
        vec3 cloudLit = mix(horizonColor * 1.12, vec3(1.0, 0.86, 0.62), 0.35);
        vec3 litCloud = mix(cloudShadow, cloudLit, clamp(0.32 + 0.68 * sunAmt, 0.0, 1.0));
        col = mix(col, litCloud, veil * heightMask * clamp(clouds * 1.05 + 0.14, 0.0, 0.62));

        // Clean solar corona + crisp glowing disc + zero-cost volumetric sun shafts
        float rayAngle = atan(dir.y - sunDir.y, dot(dir.xz, vec2(-sunDir.z, sunDir.x)));
        float godRays = pow(sunAmt, 3.0) * (0.55 + 0.45 * sin(rayAngle * 7.0 + h * 4.0)) * (1.0 - smoothstep(0.32, 0.85, h));
        col += vec3(0.98, 0.78, 0.48) * godRays * 0.2 * sunDisc;
        col += vec3(0.96, 0.72, 0.38) * pow(sunAmt, 8.0) * 0.28 * sunDisc;
        col += vec3(1.0, 0.80, 0.46) * pow(sunAmt, 42.0) * 0.72 * sunDisc;
        col += vec3(1.0, 0.95, 0.84) * smoothstep(0.9980, 0.9992, sunAmt) * 1.05 * sunDisc;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });

  return new THREE.Mesh(skyGeo, skyMat);
}

function createCoastalMountainRange() {
  const segs = 88;
  const layers = [
    {
      innerR: 760,
      outerR: 1120,
      baseY: -6,
      hBase: 46,
      hAmpA: 34,
      hAmpB: 22,
      hAmpC: 16,
      phase: 0.4,
      baseHex: 0x5d6784,
      peakHex: 0x22304e,
      sunHex: 0x7c5a68,
    },
    {
      innerR: 1140,
      outerR: 1580,
      baseY: -10,
      hBase: 76,
      hAmpA: 48,
      hAmpB: 32,
      hAmpC: 24,
      phase: 1.9,
      baseHex: 0x808aa6,
      peakHex: 0x455678,
      sunHex: 0x9b7a80,
    },
  ];
  const positions = [];
  const colors = [];
  const indices = [];
  const baseCol = new THREE.Color();
  const peakCol = new THREE.Color();
  const sunPeakCol = new THREE.Color();
  const tmpCol = new THREE.Color();

  for (const layer of layers) {
    const startIdx = positions.length / 3;
    baseCol.setHex(layer.baseHex);
    peakCol.setHex(layer.peakHex);
    sunPeakCol.setHex(layer.sunHex);
    for (let i = 0; i <= segs; i++) {
      const angle = (i / segs) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const ridge =
        layer.hBase +
        Math.sin(angle * 3.0 + layer.phase) * layer.hAmpA +
        Math.cos(angle * 7.0 - 1.1 + layer.phase * 0.6) * layer.hAmpB +
        Math.abs(Math.sin(angle * 11.0 + 1.8 - layer.phase * 0.4)) * layer.hAmpC;
      const bayMask = Math.max(0.18, 1.0 - Math.max(0, cos) * 0.78);
      const height = Math.max(12, ridge * bayMask);

      positions.push(150 + cos * layer.innerR, layer.baseY, -35 + sin * layer.innerR);
      colors.push(baseCol.r, baseCol.g, baseCol.b);

      const sunKiss = Math.max(0, -sin * 0.6 + cos * 0.5) * Math.min(1, height / 90);
      tmpCol.copy(peakCol).lerp(sunPeakCol, sunKiss * 0.48);
      positions.push(150 + cos * layer.outerR, height, -35 + sin * layer.outerR);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);

      if (i < segs) {
        const b = startIdx + i * 2;
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
}

function createWindowStripTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#2b3044";
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 10; y < 118; y += 16) {
    for (let x = 8; x < 120; x += 18) {
      const lit = (x * 7 + y * 13) % 4 !== 0;
      ctx.fillStyle = lit ? "#ffc066" : "#1d2233";
      ctx.fillRect(x, y, 10, 8);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createHarborSilhouette(isClearOfAllTracks) {
  const group = new THREE.Group();
  const winTex = createWindowStripTexture();
  const litMat = new THREE.MeshStandardMaterial({
    map: winTex,
    emissiveMap: winTex,
    emissive: 0xffa64d,
    emissiveIntensity: 0.65,
    roughness: 0.78,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x262d40,
    roughness: 0.86,
    metalness: 0.12,
  });
  const roofBandMat = new THREE.MeshBasicMaterial({ color: 0xffb808 });
  const craneMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.GOLD,
    roughness: 0.42,
    metalness: 0.35,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3020 });

  const buildings = [
    { x: 112, z: 348, w: 30, h: 26, d: 22, stepped: true },
    { x: 168, z: 368, w: 42, h: 42, d: 24, stepped: true },
    { x: 245, z: 360, w: 28, h: 22, d: 24, stepped: false },
    { x: -135, z: 278, w: 34, h: 32, d: 26, stepped: true },
    { x: -158, z: 185, w: 26, h: 46, d: 24, stepped: true },
  ];

  for (const b of buildings) {
    if (!isClearOfAllTracks(b.x, b.z, Math.max(b.w, b.d) * 0.65 + 14)) continue;
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(b.w, b.h * 0.75, b.d),
      b.stepped ? concreteMat : litMat,
    );
    base.position.set(b.x, b.h * 0.375 - 2, b.z);
    group.add(base);

    const upperH = b.h * 0.32;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.76, upperH, b.d * 0.76), litMat);
    upper.position.set(b.x, b.h * 0.75 + upperH * 0.5 - 2, b.z);
    group.add(upper);

    if (b.stepped) {
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.79, 0.75, b.d * 0.79),
        roofBandMat,
      );
      crown.position.set(b.x, b.h * 0.75 + upperH - 2, b.z);
      group.add(crown);
    }
  }

  for (const cx of [195, 275]) {
    if (!isClearOfAllTracks(cx, 338, 18)) continue;
    const mastL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 34, 1.4), craneMat);
    mastL.position.set(cx - 2.2, 15, 338);
    const mastR = new THREE.Mesh(new THREE.BoxGeometry(1.4, 34, 1.4), craneMat);
    mastR.position.set(cx + 2.2, 15, 338);
    const crossA = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.1, 1.1), craneMat);
    crossA.position.set(cx, 16, 338);
    const crossB = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.1, 1.1), craneMat);
    crossB.position.set(cx, 28, 338);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 30), craneMat);
    boom.position.set(cx, 31, 326);
    boom.rotation.x = -0.14;
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), beaconMat);
    beacon.position.set(cx, 33.2, 338);
    group.add(mastL, mastR, crossA, crossB, boom, beacon);
  }

  return group;
}

function createTerrainTexture(surface) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const colors =
    surface === "sand"
      ? {
          base: "#af9872",
          patches: ["rgba(142, 112, 78, 0.25)", "rgba(207, 177, 126, 0.25)"],
          grains: ["rgba(126, 102, 69, 0.24)", "rgba(222, 199, 151, 0.16)"],
        }
      : {
          base: "#2b4939",
          patches: ["rgba(33, 58, 45, 0.34)", "rgba(62, 98, 72, 0.28)"],
          grains: ["rgba(22, 42, 32, 0.24)", "rgba(78, 114, 84, 0.16)"],
        };
  ctx.fillStyle = colors.base;
  ctx.fillRect(0, 0, 256, 256);

  // Organic painterly coastal grass tufts without tiled horizontal bands
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 42; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 18 + rand() * 34;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, colors.patches[i % 2]);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 1800; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.fillStyle = colors.grains[rand() > 0.5 ? 0 : 1];
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  return tex;
}

function createInfieldTerrainKnolls(isClearOfAllTracks) {
  const group = new THREE.Group();
  const knollMat = new THREE.MeshStandardMaterial({
    color: 0x264435,
    roughness: 0.92,
    flatShading: true,
  });
  const ridgeCapMat = new THREE.MeshStandardMaterial({
    color: 0x335943,
    roughness: 0.9,
    flatShading: true,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x4b5362,
    roughness: 0.88,
    flatShading: true,
  });

  // Smooth layered coastal headlands (flattened domes instead of sharp AI pyramid cones)
  const knolls = [
    { x: 96, z: -72, rx: 32, ry: 7.5, rz: 28 },
    { x: 196, z: -135, rx: 36, ry: 8.5, rz: 32 },
    { x: -158, z: 68, rx: 52, ry: 11.0, rz: 44 },
    { x: -165, z: -155, rx: 46, ry: 9.5, rz: 50 },
    { x: 225, z: -42, rx: 36, ry: 7.5, rz: 30 },
  ];
  for (const k of knolls) {
    if (!isClearOfAllTracks(k.x, k.z, Math.max(k.rx, k.rz) * 0.72 + 8)) continue;
    const base = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
      knollMat,
    );
    base.position.set(k.x, -0.5, k.z);
    base.scale.set(k.rx, k.ry, k.rz);
    base.rotation.y = k.x * 0.03;
    const shoulder = new THREE.Mesh(
      new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5),
      ridgeCapMat,
    );
    shoulder.position.set(k.x + k.rx * 0.14, -0.5, k.z - k.rz * 0.1);
    shoulder.scale.set(k.rx * 0.62, k.ry * 1.15, k.rz * 0.58);
    group.add(base, shoulder);
  }

  const rocks = [
    { x: -64, z: -115, r: 8.5 },
    { x: -120, z: 215, r: 11.0 },
  ];
  for (const r of rocks) {
    if (!isClearOfAllTracks(r.x, r.z, r.r * 1.4 + 10)) continue;
    const outcrop = new THREE.Mesh(new THREE.DodecahedronGeometry(r.r, 0), rockMat);
    outcrop.position.set(r.x, r.r * 0.25 - 0.4, r.z);
    outcrop.scale.set(1.4, 0.48, 1.1);
    outcrop.rotation.y = r.z * 0.04;
    group.add(outcrop);
  }
  return group;
}

function createCoastalTrees(isClearOfAllTracks) {
  const groveCenters = [
    { angle: 2.05, count: 10 },
    { angle: 2.75, count: 12 },
    { angle: 3.45, count: 12 },
    { angle: 4.18, count: 12 },
    { angle: 4.92, count: 10 },
  ];
  const spots = [];
  let sSeed = 77;
  const nextRand = () => {
    sSeed = (sSeed * 1664525 + 1013904223) >>> 0;
    return sSeed / 4294967296;
  };
  for (const g of groveCenters) {
    for (let k = 0; k < g.count; k++) {
      const a = g.angle + (nextRand() - 0.5) * 0.46;
      const r = 345 + nextRand() * 88;
      const x = 150 + Math.cos(a) * r;
      const z = -35 + Math.sin(a) * r;
      const s = 0.78 + nextRand() * 0.65;
      const yaw = nextRand() * Math.PI * 2;
      const lean = (nextRand() - 0.5) * 0.07;
      // Strict clearance from BOTH tracks (zero trees ever on asphalt or runoff!)
      if (!isClearOfAllTracks(x, z, 11)) continue;
      spots.push({ x, z, s, yaw, lean });
    }
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b312d, roughness: 0.92 });

  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.24, 0.48, 4.8, 6),
    trunkMat,
    spots.length,
  );
  const lowerCanopies = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(2.85, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, flatShading: true }),
    spots.length,
  );
  const upperCanopies = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(2.15, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, flatShading: true }),
    spots.length,
  );
  const dummy = new THREE.Object3D();
  const darkPalette = [0x23443a, 0x304e38, 0x314b3c, 0x455039, 0x394b37];
  const litPalette = [0x45694d, 0x577451, 0x4d6c57, 0x657250, 0x58684a];
  const tmpColor = new THREE.Color();

  for (let i = 0; i < spots.length; i++) {
    const sp = spots[i];
    const pIdx = i % 5 === 0 ? 3 : i % 7 === 0 ? 4 : i % 3;
    dummy.rotation.set(sp.lean, sp.yaw, sp.lean * 0.7);
    dummy.position.set(sp.x, 2.0 * sp.s, sp.z);
    dummy.scale.set(sp.s, sp.s, sp.s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sp.x, 5.0 * sp.s, sp.z);
    dummy.scale.set(sp.s * 1.15, sp.s * 0.92, sp.s * 1.15);
    dummy.updateMatrix();
    lowerCanopies.setMatrixAt(i, dummy.matrix);
    lowerCanopies.setColorAt(i, tmpColor.setHex(darkPalette[pIdx]));

    dummy.rotation.set(sp.lean + 0.15, sp.yaw + 0.85, sp.lean * 0.7);
    dummy.position.set(sp.x + Math.cos(sp.yaw) * 0.8 * sp.s, 7.0 * sp.s, sp.z + Math.sin(sp.yaw) * 0.8 * sp.s);
    dummy.scale.set(sp.s * 0.95, sp.s * 0.88, sp.s * 0.95);
    dummy.updateMatrix();
    upperCanopies.setMatrixAt(i, dummy.matrix);
    upperCanopies.setColorAt(i, tmpColor.setHex(litPalette[pIdx]));
  }
  if (lowerCanopies.instanceColor) lowerCanopies.instanceColor.needsUpdate = true;
  if (upperCanopies.instanceColor) upperCanopies.instanceColor.needsUpdate = true;
  const group = new THREE.Group();
  group.add(trunks, lowerCanopies, upperCanopies);
  return group;
}

function buildOrganicIslandGeometry(cx, cz, segs = 72) {
  const shapePts = [];
  const capPositions = [];
  const capUvs = [];
  const capIndices = [];
  const cliffPositions = [];
  const cliffIndices = [];
  const rimPositions = [];
  const rimIndices = [];

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const mod =
      458 + Math.sin(a * 3 + 0.5) * 26 + Math.cos(a * 5 - 1.2) * 18 + Math.sin(a * 7 + 2.1) * 10;
    const x = cx + Math.cos(a) * mod;
    const z = cz + Math.sin(a) * mod;
    const ix = cx + Math.cos(a) * (mod - 6);
    const iz = cz + Math.sin(a) * (mod - 6);
    const ox = cx + Math.cos(a) * (mod + 5);
    const oz = cz + Math.sin(a) * (mod + 5);
    shapePts.push([x, z]);

    capPositions.push(x, -0.35, z);
    capUvs.push((x - cx) / 920 + 0.5, (z - cz) / 920 + 0.5);
    rimPositions.push(ix, -0.22, iz, x, -0.22, z);
    cliffPositions.push(x, -0.22, z, ox, -3.1, oz);
  }
  const centerIdx = capPositions.length / 3;
  capPositions.push(cx, -0.35, cz);
  capUvs.push(0.5, 0.5);

  for (let i = 0; i < segs; i++) {
    capIndices.push(centerIdx, i + 1, i);
    const b = i * 2;
    rimIndices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    cliffIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }

  const groundGeo = new THREE.BufferGeometry();
  groundGeo.setAttribute("position", new THREE.Float32BufferAttribute(capPositions, 3));
  groundGeo.setAttribute("uv", new THREE.Float32BufferAttribute(capUvs, 2));
  groundGeo.setIndex(capIndices);
  groundGeo.computeVertexNormals();

  const rimGeo = new THREE.BufferGeometry();
  rimGeo.setAttribute("position", new THREE.Float32BufferAttribute(rimPositions, 3));
  rimGeo.setIndex(rimIndices);
  rimGeo.computeVertexNormals();

  const cliffGeo = new THREE.BufferGeometry();
  cliffGeo.setAttribute("position", new THREE.Float32BufferAttribute(cliffPositions, 3));
  cliffGeo.setIndex(cliffIndices);
  cliffGeo.computeVertexNormals();

  return { groundGeo, rimGeo, cliffGeo };
}

function createBayLandmarks(isClearOfAllTracks) {
  const group = new THREE.Group();
  const ivoryMat = new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.IVORY, roughness: 0.55 });
  const redMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.RACING_RED,
    roughness: 0.52,
  });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd275 });
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x1d2d4a, roughness: 0.65 });

  // Marina pier extending from the island into the sunset bay near moored sailboats
  if (isClearOfAllTracks(468, 45, 22)) {
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.88 });
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(58, 0.7, 6.2), pierMat);
    pierDeck.position.set(468, -0.5, 45);
    const pierHead = new THREE.Mesh(new THREE.BoxGeometry(10, 0.8, 22), pierMat);
    pierHead.position.set(496, -0.5, 45);
    group.add(pierDeck, pierHead);
    for (let px = 444; px <= 494; px += 12) {
      for (const pz of [42.4, 47.6]) {
        const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 3.6, 6), pierMat);
        pile.position.set(px, -1.8, pz);
        group.add(pile);
      }
    }
  }

  // Coastal Lighthouse perched off the outer sunset headland
  if (isClearOfAllTracks(525, -240, 20)) {
    const lh = new THREE.Group();
    lh.position.set(525, -2.0, -240);
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(18, 0),
      new THREE.MeshStandardMaterial({ color: 0x454e5d, roughness: 0.9, flatShading: true }),
    );
    rock.scale.set(1.5, 0.55, 1.3);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 18, 12), ivoryMat);
    lower.position.y = 14;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.2, 9, 12), redMat);
    stripe.position.y = 27;
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 4, 10), lampMat);
    lantern.position.y = 33.5;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.0, 4.5, 10), redMat);
    roof.position.y = 37.5;
    lh.add(rock, lower, stripe, lantern, roof);
    group.add(lh);
  }

  // Stylized coastal sailboats moored in the sunset bay (zero clutter, crisp silhouettes)
  const boats = [
    { x: 495, z: 45, yaw: 0.4 },
    { x: 545, z: -75, yaw: -0.6 },
    { x: 480, z: -380, yaw: 1.1 },
  ];
  for (const b of boats) {
    const boat = new THREE.Group();
    boat.position.set(b.x, -1.7, b.z);
    boat.rotation.y = b.yaw;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.4, 11.5), hullMat);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 13, 6), ivoryMat);
    mast.position.set(0, 6.5, -0.5);
    const sail = new THREE.Mesh(
      new THREE.ConeGeometry(2.8, 10.5, 3),
      new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.IVORY, roughness: 0.65 }),
    );
    sail.scale.set(0.12, 1.0, 1.0);
    sail.position.set(0, 6.8, 1.2);
    boat.add(hull, mast, sail);
    group.add(boat);
  }
  return group;
}

export function createEnvironment(scene, quality = null) {
  const mobile = Boolean(quality?.mobile);
  scene.fog = new THREE.FogExp2(0x4b6a94, 0.00038);

  const sky = createSunsetSkyDome();
  scene.add(sky);

  // RRT4 Crisp Dusk fill: cool steel-blue skylight + deep indigo ground shadow bounce
  const hemi = new THREE.HemisphereLight(0xcde2ff, 0x243456, 1.28);
  scene.add(hemi);

  // Clean warm-white late-afternoon key light with focused shadow frustum around active car
  const keySun = new THREE.DirectionalLight(0xfff1d6, 2.85);
  keySun.position.set(-220, 145, 190);
  keySun.castShadow = true;
  keySun.shadow.mapSize.set(768, 768);
  keySun.shadow.camera.near = 20;
  keySun.shadow.camera.far = 520;
  keySun.shadow.camera.left = -64;
  keySun.shadow.camera.right = 64;
  keySun.shadow.camera.top = 64;
  keySun.shadow.camera.bottom = -64;
  scene.add(keySun);
  scene.add(keySun.target);

  // Subtle cool horizon rim separation (no peach/orange flood)
  const sunsetRim = new THREE.DirectionalLight(0x88b4ed, 0.85);
  sunsetRim.position.set(220, 80, -340);
  scene.add(sunsetRim);

  const waterNormal = createWaterNormalMap(128);
  const seaMat = new THREE.MeshStandardMaterial({
    color: 0x143b6b,
    roughness: 0.24,
    metalness: 0.48,
    normalMap: waterNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4500, 4500), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -2.2;

  const glitterCanvas = document.createElement("canvas");
  glitterCanvas.height = 256;
  const gCtx = glitterCanvas.getContext("2d");
  const gGrad = gCtx.createLinearGradient(0, 0, 0, 256);
  gGrad.addColorStop(0, "rgba(255, 210, 125, 0.42)");
  gGrad.addColorStop(0.5, "rgba(255, 158, 86, 0.2)");
  gGrad.addColorStop(1, "rgba(255, 158, 86, 0)");
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 64, 256);
  const sunGlitterMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(glitterCanvas),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sunGlitter = new THREE.Mesh(new THREE.PlaneGeometry(210, 1450), sunGlitterMat);
  sunGlitter.rotation.order = "YXZ";
  sunGlitter.rotation.y = -0.58;
  sunGlitter.rotation.x = -Math.PI / 2;
  sunGlitter.position.set(360, -2.14, -460);

  const { groundGeo, rimGeo, cliffGeo } = buildOrganicIslandGeometry(150, -35, 72);
  const grassTerrain = createTerrainTexture("grass");
  const sandTerrain = createTerrainTexture("sand");
  const terrainNormal = createTerrainNormalMap(128);
  const groundMat = new THREE.MeshStandardMaterial({
    map: grassTerrain,
    normalMap: terrainNormal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    color: 0xffffff,
    roughness: 0.96,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = !mobile;

  const seawallCapMat = new THREE.MeshStandardMaterial({
    color: 0x767a88,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const seawallCap = new THREE.Mesh(rimGeo, seawallCapMat);

  const seawallMat = new THREE.MeshStandardMaterial({
    color: 0x555b69,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });
  const seawall = new THREE.Mesh(cliffGeo, seawallMat);

  function createDesertMesas() {
    const group = new THREE.Group();
    const rockMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 1,
    });
    const specs = [
      [-580, -680, 95, 110],
      [620, -640, 120, 140],
      [760, 40, 105, 92],
      [610, 620, 130, 128],
      [-460, 560, 88, 96],
      [-720, -120, 110, 134],
      [-180, -1045, 125, 47],
      [126, -1140, 84, 37],
      [-120, 740, 125, 86],
    ];
    const strata = [
      [0, 1, 0x927052],
      [0.31, 0.79, 0xa97953],
      [0.42, 0.72, 0x885d44],
      [0.58, 0.69, 0xb88961],
      [0.87, 0.57, 0xc99e77],
      [1, 0.45, 0xd1b08d],
      [1, 0, 0xd1b08d],
    ];
    const segments = 11;
    for (const [x, z, radius, height] of specs) {
      const positions = [];
      const colors = [];
      const triangles = [];
      const seed = x * 0.13 + z * 0.07;
      for (const [elevation, width, tint] of strata) {
        const color = new THREE.Color(tint);
        for (let i = 0; i < segments; i++) {
          const angle = (i / segments) * Math.PI * 2;
          const roughness = 1 + Math.sin(i * 3.1 + seed) * 0.18 + Math.cos(i + seed) * 0.12;
          const r = radius * width * roughness;
          positions.push(
            Math.cos(angle) * r + elevation * radius * 0.21,
            elevation * height + Math.sin(angle + seed) * height * 0.035 * width,
            Math.sin(angle) * r * 0.78,
          );
          colors.push(color.r, color.g, color.b);
        }
      }
      for (let row = 0; row < strata.length - 1; row++) {
        for (let i = 0; i < segments; i++) {
          const a = row * segments + i;
          const b = row * segments + ((i + 1) % segments);
          triangles.push(a, a + segments, b, b, a + segments, b + segments);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(triangles);
      geometry.computeVertexNormals();
      const mesa = new THREE.Mesh(geometry, rockMat);
      mesa.position.set(x, -4, z);
      group.add(mesa);
    }
    return group;
  }

  function createStadiumPylons() {
    const group = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x626b82,
      emissive: 0x1a2236,
      emissiveIntensity: 0.35,
      roughness: 0.62,
      metalness: 0.3,
    });
    const armMat = new THREE.MeshStandardMaterial({
      color: 0x808ba3,
      roughness: 0.55,
      metalness: 0.35,
    });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xf4f0e2, toneMapped: false });

    // Soft additive radial halo for refined emissive bloom (zero hard-edged floating triangles)
    const haloCanvas = document.createElement("canvas");
    haloCanvas.width = 64;
    haloCanvas.height = 64;
    const hCtx = haloCanvas.getContext("2d");
    const hGrad = hCtx.createRadialGradient(32, 32, 2, 32, 32, 32);
    hGrad.addColorStop(0, "rgba(255, 246, 224, 0.56)");
    hGrad.addColorStop(0.28, "rgba(186, 218, 255, 0.18)");
    hGrad.addColorStop(0.62, "rgba(140, 185, 255, 0.05)");
    hGrad.addColorStop(1, "rgba(140, 185, 255, 0)");
    hCtx.fillStyle = hGrad;
    hCtx.fillRect(0, 0, 64, 64);
    const haloMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(haloCanvas),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const haloGeo = new THREE.PlaneGeometry(44, 28);
    const count = 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const dist = 560 + (i % 2) * 80;
      const x = Math.cos(a) * dist + 140;
      const z = Math.sin(a) * dist;
      const h = 84 + (i % 3) * 24;
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 3.8, h, 8), steelMat);
      pylon.position.set(x, h * 0.5 - 2, z);
      const head = new THREE.Group();
      head.position.set(x, h - 4, z);
      head.lookAt(140, h - 4, 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(28, 1.8, 2.2), armMat);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(26, 2.8, 2.8), lampMat);
      bar.position.z = 1.6;
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.z = 3.2;
      head.add(arm, bar, halo);
      group.add(pylon, head);
    }
    return group;
  }

  const isClearOfAllTracks = buildTrackClearanceTester();
  const mountainGroup = createCoastalMountainRange();
  const harborGroup = createHarborSilhouette(isClearOfAllTracks);
  const knollsGroup = createInfieldTerrainKnolls(isClearOfAllTracks);
  const treesGroup = createCoastalTrees(isClearOfAllTracks);
  const bayGroup = createBayLandmarks(isClearOfAllTracks);
  const mesasGroup = createDesertMesas();
  const pylonsGroup = createStadiumPylons();

  // Merge static sub-groups by material to slash environment draw calls
  mergeStaticMeshesByMaterial(harborGroup);
  mergeStaticMeshesByMaterial(bayGroup);
  mergeStaticMeshesByMaterial(mesasGroup);
  mergeStaticMeshesByMaterial(pylonsGroup);

  const staticEnv = new THREE.Group();
  staticEnv.add(
    sea,
    ground,
    seawallCap,
    seawall,
    mountainGroup,
    harborGroup,
    knollsGroup,
    treesGroup,
    bayGroup,
    mesasGroup,
    pylonsGroup,
  );
  freezeStaticTransforms(staticEnv);
  scene.add(staticEnv, sunGlitter);

  function applyTheme(trackId, rendererInstance = null) {
    const isPoente = trackId === "aurora-prototype";
    const t = getTrackTheme(trackId);
    const u = sky.material.uniforms;
    u.topColor.value.setHex(t.skyTop);
    u.midColor.value.setHex(t.skyMid);
    u.horizonColor.value.setHex(t.skyHorizon);
    u.sunDir.value.set(...t.sunDir).normalize();
    u.sunDisc.value = t.sunDisc;
    u.clouds.value = t.clouds;
    u.stars.value = t.stars ?? 0;

    scene.fog.color.setHex(t.fogColor);
    scene.fog.density = t.fogDensity;
    hemi.color.setHex(t.hemiSky);
    hemi.groundColor.setHex(t.hemiGround);
    hemi.intensity = t.hemiIntensity;
    keySun.color.setHex(t.sunColor);
    keySun.intensity = t.sunIntensity;
    keySun.position.set(...t.sunPos);
    sunsetRim.color.setHex(t.rimColor);
    sunsetRim.intensity = t.rimIntensity;
    seaMat.color.setHex(t.seaColor);
    seaMat.roughness = t.seaRoughness;
    seaMat.metalness = t.props.mesas ? 0 : 0.48;
    groundMat.map = t.props.mesas ? sandTerrain : grassTerrain;
    groundMat.color.setHex(t.groundTint);
    seawallCapMat.color.setHex(t.seawallCap);
    seawallMat.color.setHex(t.seawall);
    sunGlitterMat.opacity = t.glitterOpacity;
    sunGlitter.position.set(isPoente ? -480 : 360, -2.14, isPoente ? -270 : -460);
    sunGlitter.rotation.y = isPoente ? Math.atan2(-t.sunPos[0], -t.sunPos[2]) : -0.58;
    const p = t.props;
    mountainGroup.visible = Boolean(p.mountains);
    harborGroup.visible = Boolean(p.harbor);
    knollsGroup.visible = Boolean(p.knolls);
    treesGroup.visible = Boolean(p.trees);
    bayGroup.visible = Boolean(p.bay);
    mesasGroup.visible = Boolean(p.mesas);
    pylonsGroup.visible = Boolean(p.pylons);
    if (rendererInstance) rendererInstance.toneMappingExposure = t.exposure;
  }

  // 1-draw-call full-screen clip-space GLSL rain shader driven by REAL 3D camera motion:
  // calm parallel falling drops when camera is stopped/TV, world-locked pan/roll drift,
  // pitch-sensitive foreshortening, radial forward-rush streaks at racing speed, and tunnel cutoff.
  const rainUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uFwdSpeed: { value: 0 },
    uLatVel: { value: 0 },
    uCamPitch: { value: 0 },
    uCamRoll: { value: 0 },
    uPanOffset: { value: 0 },
    uAspect: { value: 1 },
    uTunnel: { value: 0 },
  };
  const rainGeo = new THREE.PlaneGeometry(2, 2);
  const rainMat = new THREE.ShaderMaterial({
    uniforms: rainUniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uFwdSpeed;
      uniform float uLatVel;
      uniform float uCamPitch;
      uniform float uCamRoll;
      uniform float uPanOffset;
      uniform float uAspect;
      uniform float uTunnel;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float rainLayer(float densityX, float densityY, float fallSpeed, float streakLen, float widthPx, float seed, float layerDepth) {
        float fwd = clamp(uFwdSpeed, 0.0, 1.35);
        // Calm vertical rain when camera is stationary; radial tunnel-rush only when camera flies forward
        float rush = smoothstep(0.08, 0.92, fwd);
        float vpY = clamp(0.56 - uCamPitch * 0.42, 0.25, 0.85);
        vec2 rel = vec2((vUv.x - 0.5) * uAspect, vUv.y - vpY);

        // Rotate subtly with camera roll so banking corners leans the rain with the horizon
        float cr = cos(uCamRoll);
        float sr = sin(uCamRoll);
        rel = vec2(rel.x * cr - rel.y * sr, rel.x * sr + rel.y * cr);

        // Perspective spread ramps up smoothly from flat (1.0) when stopped to radial fan at high speed
        float persp = max(0.42, 1.0 + rel.y * rush * (0.28 + layerDepth * 0.48));
        // Gentle constant coastal breeze + opposite lateral camera velocity slant
        float slant = (0.045 - uLatVel * (0.14 + layerDepth * 0.22));
        // Pan offset shifts each depth layer differently for real 3D parallax during camera turns
        float pan = uPanOffset * (0.35 + layerDepth * 0.85);
        vec2 q = vec2((rel.x / persp + rel.y * slant + pan) * densityX, vUv.y);

        float colId = floor(q.x);
        float colHash = hash21(vec2(colId, seed));
        if (colHash < 0.24) return 0.0;

        float speedScale = mix(0.62, 1.0 + fwd * 0.72, rush);
        float colSpeed = fallSpeed * speedScale * (0.82 + colHash * 0.42);
        float rowPhase = hash21(vec2(colId, seed + 17.3));
        // Looking downward foreshortens vertical speed slightly; racing forward lengthens streaks
        float pitchScale = clamp(1.0 + uCamPitch * 0.28, 0.78, 1.24);
        q.y = (q.y * densityY * pitchScale) + uTime * colSpeed + rowPhase * 9.0;
        float rowId = floor(q.y);
        float cellHash = hash21(vec2(colId, rowId + seed * 3.7));
        if (cellHash < 0.46) return 0.0;

        vec2 f = fract(q);
        float dropX = 0.18 + 0.64 * hash21(vec2(colId + 5.1, rowId + seed));
        float dx = abs(f.x - dropX);
        float core = 1.0 - smoothstep(0.0, widthPx / persp, dx);

        // Short calm droplets when camera is stopped -> sleek elongated streaks when speeding forward
        float dynLen = streakLen * mix(0.68, 1.18, rush) * (0.62 + cellHash * 0.38);
        float tailStart = 1.0 - clamp(dynLen, 0.18, 0.82);
        float yNorm = clamp((f.y - tailStart) / max(0.1, 1.0 - tailStart), 0.0, 1.0);
        float headFade = smoothstep(0.0, 0.15, yNorm) * (1.0 - smoothstep(0.74, 1.0, yNorm));
        float taper = mix(0.22, 1.0, 1.0 - yNorm);
        return core * headFade * taper * (0.5 + 0.5 * cellHash);
      }

      void main() {
        float tunnelFade = 1.0 - smoothstep(0.12, 0.68, uTunnel);
        float strength = uIntensity * tunnelFade;
        if (strength <= 0.005) discard;

        float far = rainLayer(60.0, 5.4, 2.5, 0.34, 0.056, 1.7, 0.25);
        float mid = rainLayer(35.0, 3.8, 3.4, 0.42, 0.044, 5.3, 0.62);
        float near = rainLayer(19.0, 2.6, 4.5, 0.48, 0.036, 11.9, 1.0);

        float drops = far * 0.28 + mid * 0.44 + near * 0.54;
        float centerClear = mix(0.76, 1.0, smoothstep(0.08, 0.48, length((vUv - vec2(0.5, 0.36)) * vec2(uAspect, 1.0))));
        float rainAlpha = clamp(drops * centerClear * (0.32 + strength * 0.36), 0.0, 0.36);

        // Ultra-subtle low horizon storm mist veil (safe quadratic, zero undefined pow(neg, 2.0))
        float mistH = (vUv.y - 0.36) * 3.8;
        float mistBand = exp(-(mistH * mistH)) * strength * 0.055;
        vec3 rainCol = mix(vec3(0.72, 0.82, 0.92), vec3(0.88, 0.93, 0.98), clamp(near, 0.0, 1.0));
        vec3 mistCol = vec3(0.64, 0.72, 0.78);
        float outAlpha = clamp(rainAlpha + mistBand, 0.0, 0.4);
        vec3 outCol = mix(mistCol, rainCol, clamp(rainAlpha / max(0.001, outAlpha), 0.0, 1.0));
        gl_FragColor = vec4(outCol, outAlpha);
      }
    `,
  });
  const rainMesh = new THREE.Mesh(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.renderOrder = 999;
  rainMesh.visible = false;
  scene.add(rainMesh);

  let baseGlitterOpacity = 1.0;
  let shimmerTime = 0;
  let rainIntensity = 0;
  let rainTime = 0;
  let prevCamValid = false;
  const prevCamPos = new THREE.Vector3();
  const camVelRaw = new THREE.Vector3();
  const camForward = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  let smoothFwdSpeed = 0;
  let smoothLatVel = 0;
  let prevCamYaw = 0;
  let panOffset = 0;
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

  function applyThemeWithOcean(trackId, rendererInstance = null, weatherOverride = null) {
    applyTheme(trackId, rendererInstance);
    const t = getTrackTheme(trackId);
    baseGlitterOpacity = t.glitterOpacity;
    if (weatherOverride === "storm") {
      rainIntensity = 0.95;
      scene.fog.density = Math.max(scene.fog.density, 0.00095);
      keySun.intensity = t.sunIntensity * 0.72;
      hemi.intensity = t.hemiIntensity * 0.86;
      if (rendererInstance) rendererInstance.toneMappingExposure = t.exposure * 0.93;
    } else if (weatherOverride === "clear") {
      rainIntensity = 0;
      scene.fog.density = Math.min(scene.fog.density, 0.00068);
      if (t.rain > 0) {
        keySun.intensity = t.sunIntensity * 1.1;
        if (rendererInstance) rendererInstance.toneMappingExposure = t.exposure * 1.05;
      }
    } else {
      rainIntensity = t.rain || 0;
    }
    rainUniforms.uIntensity.value = rainIntensity;
    rainMesh.visible = rainIntensity > 0 && !reducedMotion?.matches;
  }

  function updateEnvironment(dt, camera = null, carState = null, tunnelShade = 0, aspect = 1) {
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step > 0 && seaMat.metalness > 0 && !reducedMotion?.matches) {
      waterNormal.offset.x = (waterNormal.offset.x + step * 0.014) % 1;
      waterNormal.offset.y = (waterNormal.offset.y + step * 0.009) % 1;
    }
    if (baseGlitterOpacity > 0 && step > 0) {
      shimmerTime += step;
      sunGlitterMat.opacity = baseGlitterOpacity * (0.9 + Math.sin(shimmerTime * 1.6) * 0.1);
    }
    if (rainMesh.visible && camera) {
      rainTime += step;
      const isCameraObj = Boolean(camera.isCamera && camera.quaternion);
      if (isCameraObj) {
        camera.updateMatrixWorld();
        camForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
        camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);

        const pos = camera.position;
        if (prevCamValid && step > 0.0005) {
          camVelRaw.subVectors(pos, prevCamPos);
          // Ignore hard TV/menu camera cuts so rain never flashes sideways
          if (camVelRaw.lengthSq() < 225) {
            camVelRaw.divideScalar(step);
            const rawFwd = camVelRaw.dot(camForward) / 72;
            const rawLat = camVelRaw.dot(camRight) / 44;
            smoothFwdSpeed += (Math.max(-0.2, Math.min(1.35, rawFwd)) - smoothFwdSpeed) * (1 - Math.exp(-8 * step));
            smoothLatVel += (Math.max(-1.2, Math.min(1.2, rawLat)) - smoothLatVel) * (1 - Math.exp(-8 * step));

            const yawNow = Math.atan2(camForward.x, -camForward.z);
            let dYaw = yawNow - prevCamYaw;
            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
            if (Math.abs(dYaw) < 0.45) {
              panOffset = (panOffset + dYaw * 0.42) % 1000;
            }
            prevCamYaw = yawNow;
          } else {
            smoothFwdSpeed *= 0.25;
            smoothLatVel *= 0.25;
            prevCamYaw = Math.atan2(camForward.x, -camForward.z);
          }
        } else {
          prevCamYaw = Math.atan2(camForward.x, -camForward.z);
          prevCamValid = true;
        }
        prevCamPos.copy(pos);

        // Extract subtle roll from camera right vector's vertical component
        const camRoll = Math.max(-0.22, Math.min(0.22, Math.asin(Math.max(-1, Math.min(1, camRight.y)))));
        rainUniforms.uCamPitch.value = Math.max(-0.7, Math.min(0.7, camForward.y));
        rainUniforms.uCamRoll.value = camRoll;
      } else {
        smoothFwdSpeed = carState ? Math.min(1.15, (carState.speed || 0) / 80) : 0;
        smoothLatVel = carState?.steerInput ? -carState.steerInput * 0.35 : 0;
      }

      rainUniforms.uTime.value = rainTime;
      rainUniforms.uFwdSpeed.value = smoothFwdSpeed;
      rainUniforms.uLatVel.value = smoothLatVel;
      rainUniforms.uPanOffset.value = panOffset;
      rainUniforms.uAspect.value = Math.max(0.4, Math.min(3.0, aspect || 1));
      rainUniforms.uTunnel.value = tunnelShade || 0;
    }
  }

  return { keySun, hemi, sunsetRim, applyTheme: applyThemeWithOcean, updateEnvironment };
}
