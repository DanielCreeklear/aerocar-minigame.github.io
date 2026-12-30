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

        // Sculpted two-deck painted RRT4 cloud strata filling portrait & landscape skies with depth
        float plane = 0.24 / (h + 0.055);
        vec2 cloudPos = dir.xz * plane;
        vec2 wind = normalize(sunDir.xz + vec2(0.03, 0.0));
        vec2 bands = vec2(dot(cloudPos, wind), dot(cloudPos, vec2(-wind.y, wind.x)));
        float strataA = sin(bands.x * 0.72 + bands.y * 2.15) + 0.48 * sin(bands.y * 4.5 - bands.x * 1.7 + 0.8);
        float strataB = cos(bands.x * 1.4 - bands.y * 1.2 + 1.4) + 0.4 * sin(bands.x * 3.1 + bands.y * 3.4);
        float veilA = smoothstep(-0.04, 0.72, strataA);
        float veilB = smoothstep(0.18, 0.88, strataB);
        float heightMaskA = smoothstep(0.02, 0.08, h) * (1.0 - smoothstep(0.32, 0.74, h));
        float heightMaskB = smoothstep(0.10, 0.20, h) * (1.0 - smoothstep(0.42, 0.82, h));
        float sunAmt = max(dot(dir, sunDir), 0.0);
        vec3 cloudShadow = mix(topColor * 0.72, vec3(0.14, 0.20, 0.36), 0.46);
        vec3 cloudLit = mix(horizonColor * 1.18, vec3(1.0, 0.84, 0.56), 0.42);
        vec3 litCloudA = mix(cloudShadow, cloudLit, clamp(0.28 + 0.72 * sunAmt, 0.0, 1.0));
        vec3 litCloudB = mix(cloudShadow * 1.08, cloudLit, clamp(0.42 + 0.58 * sunAmt, 0.0, 1.0));
        float cloudWeight = clamp(clouds * 1.18 + 0.16, 0.0, 0.74);
        col = mix(col, litCloudA, veilA * heightMaskA * cloudWeight * 0.82);
        col = mix(col, litCloudB, veilB * heightMaskB * cloudWeight * 0.46);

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
  const segs = 104;
  // 3 distinct atmospheric depth planes with angular ridge relief (no smooth featureless purple hill)
  const layers = [
    {
      innerR: 590,
      outerR: 840,
      baseY: -6,
      hBase: 36,
      hAmpA: 26,
      hAmpB: 18,
      hAmpC: 14,
      phase: 2.3,
      baseHex: 0x3b485d,
      peakHex: 0x1d2b3e,
      sunHex: 0x6f514d,
    },
    {
      innerR: 850,
      outerR: 1200,
      baseY: -8,
      hBase: 64,
      hAmpA: 42,
      hAmpB: 28,
      hAmpC: 20,
      phase: 0.4,
      baseHex: 0x56647d,
      peakHex: 0x263854,
      sunHex: 0x8d635d,
    },
    {
      innerR: 1230,
      outerR: 1680,
      baseY: -12,
      hBase: 98,
      hAmpA: 56,
      hAmpB: 38,
      hAmpC: 26,
      phase: 1.9,
      baseHex: 0x7e8da6,
      peakHex: 0x4b5f7f,
      sunHex: 0xa68077,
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
      const crag =
        Math.abs(Math.sin(angle * 15.0 + layer.phase * 1.3)) * 12 +
        Math.cos(angle * 23.0 - layer.phase) * 5;
      const ridge =
        layer.hBase +
        Math.sin(angle * 3.0 + layer.phase) * layer.hAmpA +
        Math.cos(angle * 7.0 - 1.1 + layer.phase * 0.6) * layer.hAmpB +
        Math.abs(Math.sin(angle * 11.0 + 1.8 - layer.phase * 0.4)) * layer.hAmpC +
        crag;
      const bayMask = Math.max(0.22, 1.0 - Math.max(0, cos) * 0.74);
      const height = Math.max(12, ridge * bayMask);

      positions.push(150 + cos * layer.innerR, layer.baseY, -35 + sin * layer.innerR);
      colors.push(baseCol.r, baseCol.g, baseCol.b);

      const sunKiss = Math.max(0, -sin * 0.6 + cos * 0.5) * Math.min(1, height / 95);
      tmpCol.copy(peakCol).lerp(sunPeakCol, sunKiss * 0.56);
      positions.push(150 + cos * layer.outerR, height, -35 + sin * layer.outerR);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);

      if (i < segs) {
        const b = startIdx + i * 2;
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
  }

  let geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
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
    dummy.position.set(
      sp.x + Math.cos(sp.yaw) * 0.8 * sp.s,
      7.0 * sp.s,
      sp.z + Math.sin(sp.yaw) * 0.8 * sp.s,
    );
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

  // 1-draw-call hybrid rain shader:
  // - Moving cameras (racing chase, hood, RODA, arm, T-CAM, HELI): true 3D camera-relative
  //   cylindrical rain converging toward the real velocity vanishing point + outer bokeh lens drops.
  // - Fixed broadcast cameras (TV tripod, AO VIVO menu, grid countdown): smooth, anti-aliased
  //   CSS-pixel-calibrated 3-layer diagonal broadcast rain with gentle pan parallax — zero atan
  //   fence-post sweeping, zero telephoto zoom swimming, zero sub-pixel dashed flicker, zero ground cutoff.
  const rainUniforms = {
    uIntensity: { value: 0 },
    uRainScroll: { value: 0 },
    uRainTime: { value: 0 },
    uPanDrift: { value: 0 },
    uCamRoll: { value: 0 },
    uDpr: { value: 1 },
    uBroadcastBlend: { value: 0 },
    uStreakMeters: { value: 0.65 },
    uRelSpeedRatio: { value: 0 },
    uPxAngle: { value: 0.001 },
    uTeleBlend: { value: 0 },
    uGroundY: { value: 0 },
    uTunnel: { value: 0 },
    uLensFx: { value: 0 },
    uLensTime: { value: 0 },
    uLensFlow: { value: 0 },
    uAspect: { value: 1 },
    uStormFlash: { value: 0 },
    uLightDir: { value: new THREE.Vector3(-0.55, 0.18, -0.82).normalize() },
    uCamPos: { value: new THREE.Vector3() },
    uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
    uRayCenter: { value: new THREE.Vector3(0, 0, -1) },
    uRayDx: { value: new THREE.Vector3(1, 0, 0) },
    uRayDy: { value: new THREE.Vector3(0, 1, 0) },
    uRainE1: { value: new THREE.Vector3(1, 0, 0) },
    uRainE2: { value: new THREE.Vector3(0, 0, 1) },
    uRainE3: { value: new THREE.Vector3(0, 1, 0) },
    uRainTint: { value: new THREE.Color(1, 1, 1) },
    uRainTintMix: { value: 0 },
  };
  const rainGeo = new THREE.PlaneGeometry(2, 2);
  const rainMat = new THREE.ShaderMaterial({
    uniforms: rainUniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      varying vec2 vNdc;
      void main() {
        vNdc = position.xy;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform float uRainScroll;
      uniform float uRainTime;
      uniform float uPanDrift;
      uniform float uCamRoll;
      uniform float uDpr;
      uniform float uBroadcastBlend;
      uniform float uStreakMeters;
      uniform float uRelSpeedRatio;
      uniform float uPxAngle;
      uniform float uTeleBlend;
      uniform float uGroundY;
      uniform float uTunnel;
      uniform float uLensFx;
      uniform float uLensTime;
      uniform float uLensFlow;
      uniform float uAspect;
      uniform float uStormFlash;
      uniform vec3 uLightDir;
      uniform vec3 uCamPos;
      uniform vec3 uCamFwd;
      uniform vec3 uRayCenter;
      uniform vec3 uRayDx;
      uniform vec3 uRayDy;
      uniform vec3 uRainE1;
      uniform vec3 uRainE2;
      uniform vec3 uRainE3;
      uniform vec3 uRainTint;
      uniform float uRainTintMix;
      varying vec2 vNdc;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float broadcastRainLayer(
        vec2 px,
        float cellW,
        float cellH,
        float fallSpeedPx,
        float streakPx,
        float halfWidthPx,
        float panMul,
        float rowKeep,
        float seed
      ) {
        // Gentle depth-scaled pan parallax keeps rain alive in 3D space without sweeping fence posts
        vec2 q = px + vec2(uPanDrift * panMul, 0.0);
        // Consistent subtle diagonal storm angle across all fixed broadcast cuts
        float angle = 0.19 + uCamRoll * 0.45;
        float ca = cos(angle);
        float sa = sin(angle);
        vec2 r = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);

        float colId = floor(r.x / cellW);
        float colHash = hash21(vec2(colId, seed));
        float colSpeed = fallSpeedPx * (0.80 + colHash * 0.42);
        float colPhase = hash21(vec2(colId, seed + 17.3)) * 11.0;

        float yShift = r.y + uRainTime * colSpeed + colPhase * cellH;
        float rowId = floor(yShift / cellH);
        float cellHash = hash21(vec2(colId, rowId + seed * 3.7));
        if (cellHash < rowKeep) return 0.0;

        float fx = fract(r.x / cellW);
        float fy = fract(yShift / cellH);
        float dropX = 0.15 + 0.70 * hash21(vec2(colId + 5.1, rowId + seed));
        float dxPx = abs(fx - dropX) * cellW;
        // Soft anti-aliased core stays crisp & silky at 30/60 FPS with zero dashed flicker
        if (dxPx >= halfWidthPx) return 0.0;
        float core = 1.0 - smoothstep(halfWidthPx * 0.18, halfWidthPx, dxPx);

        float sFrac = clamp((streakPx * (0.68 + cellHash * 0.48)) / cellH, 0.14, 0.76);
        float startY = 1.0 - sFrac;
        float yNorm = clamp((fy - startY) / max(0.05, sFrac), 0.0, 1.0);
        float maskY = smoothstep(0.0, 0.15, yNorm) * (1.0 - smoothstep(0.70, 1.0, yNorm));
        float taper = mix(1.0, 0.14, yNorm);
        return core * maskY * taper * (0.42 + 0.58 * cellHash);
      }

      float rainCylinder(
        vec3 rayDir,
        float radiusM,
        float cols,
        float cellH,
        float streakScale,
        float pxRadius,
        float speedMul,
        float densityKeep,
        float rowKeep,
        float seed
      ) {
        float dPar = dot(rayDir, uRainE3);
        vec3 dPerp = rayDir - uRainE3 * dPar;
        float dPerpLen = length(dPerp);
        float poleFade = smoothstep(0.08, 0.30, dPerpLen);
        if (poleFade <= 0.001) return 0.0;

        float t = radiusM / max(0.08, dPerpLen);
        vec3 hitRel = rayDir * t;

        float groundFade = smoothstep(uGroundY - 0.35, uGroundY + 0.3, uCamPos.y + hitRel.y);
        if (groundFade <= 0.001) return 0.0;

        float uX = dot(dPerp, uRainE1);
        float uZ = dot(dPerp, uRainE2);
        float ang = atan(uZ, uX) * 0.15915494309 + 0.5;

        float axial = (dot(uCamPos, uRainE3) + dot(hitRel, uRainE3)) / cellH;

        float colF = ang * cols;
        float colId = mod(floor(colF), cols);
        float colHash = hash21(vec2(colId, seed));
        if (colHash < densityKeep) return 0.0;

        float colSpeed = speedMul * (0.82 + colHash * 0.36);
        float rowPhase = hash21(vec2(colId, seed + 17.3));
        float yCoord = axial + (uRainScroll * colSpeed) / cellH + rowPhase * 13.0;
        float rowId = floor(yCoord);
        float cellHash = hash21(vec2(colId, rowId + seed * 3.7));
        if (cellHash < rowKeep) return 0.0;

        float fx = fract(colF);
        float fy = fract(yCoord);
        float dropX = 0.22 + 0.56 * hash21(vec2(colId + 5.1, rowId + seed));

        float colAngStep = 6.28318530718 / cols;
        float angDist = abs(fx - dropX) * colAngStep * dPerpLen;
        float halfW = clamp(uPxAngle * pxRadius, colAngStep * 0.012, colAngStep * 0.32);
        if (angDist >= halfW) return 0.0;
        float core = 1.0 - smoothstep(halfW * 0.22, halfW, angDist);

        float sLen = clamp((uStreakMeters * streakScale) / cellH * (0.68 + cellHash * 0.42), 0.12, 0.58);
        float startY = 1.0 - sLen;
        float yNorm = clamp((fy - startY) / max(0.05, sLen), 0.0, 1.0);
        float maskY = smoothstep(0.0, 0.14, yNorm) * (1.0 - smoothstep(0.76, 1.0, yNorm));
        float taper = mix(1.0, 0.20, yNorm);
        return core * maskY * taper * poleFade * groundFade * (0.48 + 0.52 * cellHash);
      }

      // Subtle translucent bokeh water beads clinging to the outer lens border,
      // stretching outward into glistening droplets at high forward racing speed.
      vec2 lensDrops(vec2 ndc, float aspect, float timeSec, float flowDist, float speedRatio) {
        float edgeR = length(vec2(ndc.x * 0.92, ndc.y * 0.96));
        float rimMask = smoothstep(0.62, 1.06, edgeR);
        if (rimMask <= 0.001) return vec2(0.0);

        vec2 p = vec2(ndc.x * aspect, ndc.y) * 6.8;
        vec2 radialDir = normalize(vec2(ndc.x * aspect, ndc.y) + vec2(0.0001, 0.0001));
        vec2 flowUv = p - radialDir * flowDist;
        vec2 cell = floor(flowUv);
        vec2 f = fract(flowUv) - 0.5;
        float h = hash21(cell * 1.37 + 9.4);
        if (h < 0.64) return vec2(0.0);

        float lifePhase = fract(timeSec * (0.16 + 0.20 * h) + h * 7.1);
        float lifeFade = smoothstep(0.0, 0.14, lifePhase) * (1.0 - smoothstep(0.70, 1.0, lifePhase));

        vec2 dropOffset = vec2((fract(h * 19.3) - 0.5) * 0.44, (fract(h * 37.1) - 0.5) * 0.44);
        vec2 local = f - dropOffset;
        float along = dot(local, radialDir);
        float across = length(local - radialDir * along);
        float stretch = 1.0 + speedRatio * 1.35;
        float rad = (0.048 + fract(h * 53.7) * 0.048);
        float d = length(vec2(across, along / stretch)) / max(0.02, rad);

        float body = (1.0 - smoothstep(0.15, 1.0, d)) * lifeFade * rimMask;
        float crescent = clamp(local.y / max(0.01, rad) * 0.8 + 0.3, 0.0, 1.0);
        float spec = smoothstep(0.45, 0.82, d) * (1.0 - smoothstep(0.82, 1.05, d)) * crescent * lifeFade * rimMask;
        return vec2(body * 0.055, spec * 0.13);
      }

      void main() {
        float tunnelFade = 1.0 - smoothstep(0.12, 0.68, uTunnel);
        float strength = uIntensity * tunnelFade;
        if (strength <= 0.005) discard;

        vec3 rayDir = normalize(uRayCenter + vNdc.x * uRayDx + vNdc.y * uRayDy);

        float drops = 0.0;
        float nearMix = 0.0;

        // Fixed broadcast cameras (TV tripod, AO VIVO menu, countdown): crisp CSS-pixel rain sheet
        if (uBroadcastBlend > 0.001) {
          vec2 fragPx = gl_FragCoord.xy / max(0.5, uDpr);
          float bFar  = broadcastRainLayer(fragPx, 12.0,  64.0, 380.0, 34.0, 0.78, 0.22, 0.18,  3.1);
          float bMid  = broadcastRainLayer(fragPx, 21.0,  94.0, 560.0, 54.0, 0.96, 0.48, 0.25,  9.7);
          float bNear = broadcastRainLayer(fragPx, 38.0, 140.0, 790.0, 78.0, 1.18, 0.82, 0.44, 19.3);
          float bSum = bFar * 0.34 + bMid * 0.46 + bNear * 0.48;
          drops += bSum * uBroadcastBlend;
          nearMix += bNear * uBroadcastBlend;
        }

        // Moving cameras (racing chase, RODA, arm, T-CAM, HELI): true 3D radial cylindrical rain
        float cylWeight = 1.0 - uBroadcastBlend;
        if (cylWeight > 0.001) {
          float wFar  = rainCylinder(rayDir, 21.0, 220.0, 5.6, 1.12, 1.15, 0.86, 0.08, 0.26, 1.7);
          float wMid  = rainCylinder(rayDir, 10.5, 164.0, 4.4, 1.00, 1.35, 1.00, 0.10, 0.28, 5.3);
          float wNear = rainCylinder(rayDir,  4.8, 108.0, 3.4, 0.88, 1.55, 1.16, 0.16, 0.30, 11.9);
          float wSum = wFar * 0.34 + wMid * 0.48 + wNear * 0.60;
          drops += wSum * cylWeight;
          nearMix += wNear * cylWeight;
        }

        // Optical forward-scatter / backlight glint near the sky light direction
        float sunDot = max(0.0, dot(rayDir, uLightDir));
        float glint = sunDot * sunDot * sunDot;
        float flashBoost = uStormFlash * smoothstep(-0.15, 0.45, rayDir.y);

        float offAxis = 1.0 - clamp(dot(rayDir, uCamFwd), 0.0, 1.0);
        float centerClear = mix(0.84, 1.0, smoothstep(0.010, 0.11, offAxis));
        float rainAlpha = clamp(
          drops * centerClear * (0.34 + strength * 0.36 + glint * 0.16 + flashBoost * 0.28),
          0.0,
          0.44
        );

        // Restrained world-horizon storm mist veil + rare distant cloud sheet-flash glow
        float mistH = rayDir.y * 5.8;
        float mistBand = exp(-(mistH * mistH)) * strength * (0.022 + uRelSpeedRatio * 0.018);
        float skyFlash = flashBoost * strength * 0.12;

        vec2 lens = vec2(0.0);
        if (uLensFx > 0.01) {
          lens = lensDrops(vNdc, uAspect, uLensTime, uLensFlow, uRelSpeedRatio) * uLensFx * strength;
        }

        vec3 coolRain = mix(vec3(0.75, 0.84, 0.94), vec3(0.93, 0.97, 1.0), clamp(nearMix, 0.0, 1.0));
        vec3 rainCol = mix(coolRain, vec3(1.0, 0.96, 0.90), glint * 0.36);
        rainCol = mix(rainCol, vec3(0.86, 0.94, 1.0), clamp(flashBoost * 2.2, 0.0, 0.7));
        vec3 mistCol = mix(vec3(0.64, 0.72, 0.79), vec3(0.82, 0.90, 1.0), clamp(skyFlash * 4.0, 0.0, 0.75));
        vec3 lensCol = vec3(0.90, 0.96, 1.0);

        float baseAlpha = clamp(rainAlpha + mistBand + skyFlash, 0.0, 0.46);
        vec3 baseCol = mix(mistCol, rainCol, clamp(rainAlpha / max(0.001, baseAlpha), 0.0, 1.0));

        float lensAlpha = clamp(lens.x + lens.y, 0.0, 0.26);
        float outAlpha = clamp(baseAlpha + lensAlpha * (1.0 - baseAlpha), 0.0, 0.54);
        vec3 outCol = mix(baseCol, lensCol, clamp(lensAlpha / max(0.001, outAlpha), 0.0, 1.0));
        outCol = mix(outCol, uRainTint * (0.65 + 0.55 * dot(outCol, vec3(0.333))), uRainTintMix);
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
  let rainScroll = 0;
  let rainClock = 0;
  let panDrift = 0;
  let prevCamYaw = 0;
  let lensTime = 0;
  let lensFlow = 0;
  let stormTimer = 9.5;
  let stormFlash = 0;
  let prevCamValid = false;
  const prevCamPos = new THREE.Vector3();
  const camVelRaw = new THREE.Vector3();
  const smoothCamVel = new THREE.Vector3();
  const rainWorldVel = new THREE.Vector3(2.4, -19.5, 0.9);
  const relRainVel = new THREE.Vector3();
  const targetE3 = new THREE.Vector3(0, 1, 0);
  const prevE3 = new THREE.Vector3(0, 1, 0);
  const rainE1 = new THREE.Vector3(1, 0, 0);
  const rainE2 = new THREE.Vector3(0, 0, 1);
  const quatDelta = new THREE.Quaternion();
  const camQuat = new THREE.Quaternion();
  const camFwd = new THREE.Vector3(0, 0, -1);
  const camRight = new THREE.Vector3(1, 0, 0);
  const projInv = new THREE.Matrix4();
  const ndcCenter = new THREE.Vector3();
  const ndcRight = new THREE.Vector3();
  const ndcUp = new THREE.Vector3();
  const tmpDx = new THREE.Vector3();
  const tmpDy = new THREE.Vector3();
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

  let lastThemeTrackId = "aurora-prototype";
  let lastThemeWeather = null;
  let overrideRainDir = 1;
  let activeSkyMode = null;

  function applyThemeWithOcean(trackId, rendererInstance = null, weatherOverride = null) {
    lastThemeTrackId = trackId;
    lastThemeWeather = weatherOverride;
    activeSkyMode = null;
    overrideRainDir = 1;
    rainUniforms.uRainTintMix.value = 0;
    applyTheme(trackId, rendererInstance);
    const t = getTrackTheme(trackId);
    baseGlitterOpacity = t.glitterOpacity;
    rainUniforms.uLightDir.value.set(...t.sunDir).normalize();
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
    rainScroll = 0;
    rainClock = 0;
    panDrift = 0;
    lensTime = 0;
    lensFlow = 0;
    stormTimer = 8.5;
    stormFlash = 0;
    prevCamValid = false;
    smoothCamVel.set(0, 0, 0);
  }

  function applyEnvOverrides(overrides = null, rendererInstance = null) {
    const skyMode = overrides?.skyMode ?? null;
    const rainTint = overrides?.rainTint ?? null;
    const rainDir = overrides?.rainDirection === -1 ? -1 : 1;
    const forceRain = Boolean(overrides?.rainForceActive);

    overrideRainDir = rainDir;
    if (rainTint) {
      rainUniforms.uRainTint.value.set(rainTint);
      rainUniforms.uRainTintMix.value = 0.88;
    } else {
      rainUniforms.uRainTintMix.value = 0;
    }

    const baseRain =
      lastThemeWeather === "storm"
        ? 0.95
        : lastThemeWeather === "clear"
          ? 0
          : getTrackTheme(lastThemeTrackId).rain || 0;
    const nextIntensity = forceRain ? Math.max(baseRain, 0.88) : baseRain;
    rainIntensity = nextIntensity;
    rainUniforms.uIntensity.value = nextIntensity;
    rainMesh.visible = nextIntensity > 0 && !reducedMotion?.matches;

    if (skyMode !== activeSkyMode) {
      activeSkyMode = skyMode;
      if (!skyMode) {
        applyTheme(lastThemeTrackId, rendererInstance);
        if (lastThemeWeather === "storm") {
          scene.fog.density = Math.max(scene.fog.density, 0.00095);
        }
        return;
      }
      const u = sky.material.uniforms;
      if (skyMode === "blackout") {
        u.topColor.value.setHex(0x02040a);
        u.midColor.value.setHex(0x050812);
        u.horizonColor.value.setHex(0x0d1220);
        u.sunDisc.value = 0;
        u.clouds.value = 0.05;
        u.stars.value = 0.85;
        scene.fog.color.setHex(0x060912);
        scene.fog.density = 0.0014;
        hemi.intensity = 0.16;
        keySun.intensity = 0.22;
        sunsetRim.intensity = 0.28;
        if (rendererInstance) rendererInstance.toneMappingExposure = 0.62;
      } else if (skyMode === "eclipse") {
        u.topColor.value.setHex(0x0c0b24);
        u.midColor.value.setHex(0x2d1638);
        u.horizonColor.value.setHex(0xe86b1a);
        u.sunDisc.value = 1.15;
        u.clouds.value = 0.35;
        u.stars.value = 0.55;
        scene.fog.color.setHex(0x3a1c28);
        scene.fog.density = 0.00085;
        hemi.color.setHex(0x52396e);
        hemi.intensity = 0.42;
        keySun.color.setHex(0xff8c2a);
        keySun.intensity = 0.95;
        sunsetRim.color.setHex(0xff5a1f);
        sunsetRim.intensity = 1.35;
        if (rendererInstance) rendererInstance.toneMappingExposure = 0.88;
      }
    }
  }

  function updateEnvironment(
    dt,
    camera = null,
    carState = null,
    tunnelShade = 0,
    viewportW = 390,
    viewportH = 844,
    cutReset = false,
    allowLensFx = false,
    isFixedBroadcast = false,
    pixelRatio = 1,
  ) {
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
      const isCameraObj = Boolean(camera.isCamera && camera.quaternion && camera.projectionMatrix);
      let vertHalfRad = 0.48;
      let camRoll = 0;
      if (isCameraObj) {
        camera.updateMatrixWorld();
        camera.getWorldQuaternion(camQuat);
        camFwd.set(0, 0, -1).applyQuaternion(camQuat).normalize();
        camRight.set(1, 0, 0).applyQuaternion(camQuat).normalize();
        camRoll = Math.max(-0.22, Math.min(0.22, Math.asin(Math.max(-1, Math.min(1, camRight.y)))));
        const yawNow = Math.atan2(camFwd.x, -camFwd.z);

        const pos = camera.position;
        if (cutReset) {
          smoothCamVel.set(0, 0, 0);
          prevCamYaw = yawNow;
          prevCamPos.copy(pos);
          prevCamValid = true;
        } else if (prevCamValid && step > 0.0005) {
          camVelRaw.subVectors(pos, prevCamPos);
          if (camVelRaw.lengthSq() < 225) {
            camVelRaw.divideScalar(step);
            const blend = 1 - Math.exp(-8.5 * step);
            smoothCamVel.lerp(camVelRaw, blend);
            // Accumulate gentle pan parallax for fixed TV tripods (ignore large hard-cut yaw jumps)
            let dYaw = yawNow - prevCamYaw;
            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
            if (Math.abs(dYaw) < 0.35) {
              panDrift = (panDrift + dYaw * 165) % 4096;
            }
          } else {
            smoothCamVel.set(0, 0, 0);
          }
          prevCamYaw = yawNow;
          prevCamPos.copy(pos);
        } else {
          if (!prevCamValid) {
            smoothCamVel.set(0, 0, 0);
            prevCamValid = true;
          }
          prevCamYaw = yawNow;
          prevCamPos.copy(pos);
        }

        projInv.copy(camera.projectionMatrix).invert();
        ndcCenter.set(0, 0, 0.5).applyMatrix4(projInv);
        ndcRight.set(1, 0, 0.5).applyMatrix4(projInv);
        ndcUp.set(0, 1, 0.5).applyMatrix4(projInv);
        tmpDx.subVectors(ndcRight, ndcCenter);
        tmpDy.subVectors(ndcUp, ndcCenter);

        const cLen = Math.max(0.001, Math.abs(ndcCenter.z));
        const horizHalfRad = Math.atan(tmpDx.length() / cLen);
        vertHalfRad = Math.atan(tmpDy.length() / cLen);
        const pxH = (2 * horizHalfRad) / Math.max(240, viewportW || 390);
        const pxV = (2 * vertHalfRad) / Math.max(240, viewportH || 844);
        rainUniforms.uPxAngle.value = Math.min(pxH, pxV);

        rainUniforms.uRayDx.value.copy(tmpDx).applyQuaternion(camQuat);
        rainUniforms.uRayDy.value.copy(tmpDy).applyQuaternion(camQuat);
        rainUniforms.uRayCenter.value.copy(ndcCenter).applyQuaternion(camQuat);
        rainUniforms.uCamPos.value.copy(pos);
        rainUniforms.uCamFwd.value.copy(camFwd);
      } else {
        const speed = carState?.speed || 0;
        smoothCamVel.set(0, 0, -speed);
        rainUniforms.uCamPos.value.set(0, 2.2, 0);
      }

      const fovDeg = vertHalfRad * 2 * (180 / Math.PI);
      const teleBlend = Math.max(0, Math.min(1, (44 - fovDeg) / 16));
      const smoothTele = teleBlend * teleBlend * (3 - 2 * teleBlend);
      rainUniforms.uTeleBlend.value = smoothTele;
      rainUniforms.uGroundY.value = carState?.y ?? 0;

      // Build singularity-free orthonormal basis aligned with real relative 3D rain vector
      relRainVel.copy(rainWorldVel).sub(smoothCamVel);
      const relSpeed = Math.max(8, relRainVel.length());
      targetE3.copy(relRainVel).divideScalar(-relSpeed);
      quatDelta.setFromUnitVectors(prevE3, targetE3);
      rainE1.applyQuaternion(quatDelta);
      rainE1.addScaledVector(targetE3, -rainE1.dot(targetE3)).normalize();
      rainE2.crossVectors(targetE3, rainE1).normalize();
      prevE3.copy(targetE3);

      rainScroll += step * Math.min(82, relSpeed) * overrideRainDir;
      rainClock = (rainClock + step) % 1000;
      lensTime += step;

      // Rare restrained distant cloud sheet-flash during heavy storms (never strobes; freezes on pause)
      if (
        step > 0 &&
        rainIntensity >= 0.85 &&
        !reducedMotion?.matches &&
        (tunnelShade || 0) < 0.35
      ) {
        stormTimer -= step;
        if (stormTimer <= 0) {
          stormTimer = 11.5 + Math.random() * 6.0;
          stormFlash = 0.85;
        } else {
          stormFlash = Math.max(0, stormFlash - step * 2.4);
        }
      } else if (step > 0) {
        stormFlash = 0;
      }
      const flashPulse =
        stormFlash > 0.55
          ? (stormFlash - 0.55) / 0.3
          : stormFlash > 0.15 && stormFlash < 0.42
            ? Math.sin(((stormFlash - 0.15) / 0.27) * Math.PI) * 0.65
            : 0;

      const streakMeters = Math.min(2.45, 0.36 + relSpeed * 0.026);
      const speedRatio = Math.max(0, Math.min(1, (relSpeed - 19) / 48));
      lensFlow = (lensFlow + step * (0.18 + speedRatio * 1.15) * overrideRainDir) % 1000;

      rainUniforms.uRainScroll.value = rainScroll;
      rainUniforms.uRainTime.value = rainClock;
      rainUniforms.uPanDrift.value = panDrift;
      rainUniforms.uCamRoll.value = camRoll;
      rainUniforms.uDpr.value = Math.max(0.75, Math.min(4, pixelRatio || 1));
      rainUniforms.uBroadcastBlend.value = isFixedBroadcast ? 1.0 : 0.0;
      rainUniforms.uStreakMeters.value = streakMeters;
      rainUniforms.uRelSpeedRatio.value = speedRatio;
      rainUniforms.uTunnel.value = tunnelShade || 0;
      rainUniforms.uAspect.value = Math.max(
        0.4,
        Math.min(3.0, (viewportW || 390) / Math.max(1, viewportH || 844)),
      );
      rainUniforms.uLensFx.value = allowLensFx && !isFixedBroadcast ? 1 - smoothTele : 0;
      rainUniforms.uLensTime.value = lensTime;
      rainUniforms.uLensFlow.value = lensFlow;
      rainUniforms.uStormFlash.value = Math.max(0, Math.min(1, flashPulse));
      rainUniforms.uRainE1.value.copy(rainE1);
      rainUniforms.uRainE2.value.copy(rainE2);
      rainUniforms.uRainE3.value.copy(targetE3);
    }
  }

  return {
    keySun,
    hemi,
    sunsetRim,
    applyTheme: applyThemeWithOcean,
    applyEnvOverrides,
    updateEnvironment,
  };
}
