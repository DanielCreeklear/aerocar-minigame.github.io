import * as THREE from "three";
import { RRT4_PALETTE } from "../config/palette.js";
import { TRACK_CATALOG } from "../tracks/index.js";
import { freezeStaticTransforms, mergeStaticMeshesByMaterial } from "./mesh-optimizer.js";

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

export const TRACK_THEMES = {
  "aurora-prototype": {
    skyTop: 0x354f6d,
    skyMid: 0x7a9fa8,
    skyHorizon: 0xe0ba93,
    sunDisc: 0.37,
    clouds: 0.35,
    stars: 0,
    sunDir: [-210, 89, -145],
    fogColor: 0xa3a6a3,
    fogDensity: 0.00068,
    hemiSky: 0xc3d5df,
    hemiGround: 0x6c6960,
    hemiIntensity: 1.58,
    sunColor: 0xffe6c6,
    sunIntensity: 2.9,
    sunPos: [-210, 89, -145],
    rimColor: 0xabc8d8,
    rimIntensity: 0.92,
    seaColor: 0x32666d,
    seaRoughness: 0.2,
    groundTint: 0xabae91,
    seawallCap: 0x767a88,
    seawall: 0x4b5160,
    glitterOpacity: 0.58,
    exposure: 1.16,
    props: {
      mountains: true,
      harbor: true,
      knolls: true,
      trees: true,
      bay: true,
      mesas: false,
      pylons: false,
    },
  },
  "port-meridian": {
    skyTop: 0x1d3138,
    skyMid: 0x465e66,
    skyHorizon: 0xb3b5aa,
    sunDisc: 0,
    clouds: 0.62,
    stars: 0,
    rain: 0.9,
    wet: true,
    sunDir: [-0.55, 0.14, -0.82],
    fogColor: 0x737f83,
    fogDensity: 0.00054,
    hemiSky: 0xb2d2df,
    hemiGround: 0x53636a,
    hemiIntensity: 1.45,
    sunColor: 0xeee2c4,
    sunIntensity: 2.65,
    sunPos: [-240, 88, -140],
    rimColor: 0x6ec0d6,
    rimIntensity: 0.88,
    seaColor: 0x0e2a35,
    seaRoughness: 0.24,
    groundTint: 0xc4ccd0,
    seawallCap: 0x697078,
    seawall: 0x404750,
    glitterOpacity: 0.14,
    exposure: 1.08,
    props: {
      mountains: false,
      harbor: true,
      knolls: false,
      trees: false,
      bay: false,
      mesas: false,
      pylons: false,
    },
  },
  "hyperion-flats": {
    skyTop: 0x18569c,
    skyMid: 0x62a0d8,
    skyHorizon: 0xe1cead,
    sunDisc: 0.46,
    clouds: 0.08,
    stars: 0,
    sunDir: [0.35, 0.34, -0.87],
    fogColor: 0xdcc596,
    fogDensity: 0.00034,
    hemiSky: 0xeaf0ff,
    hemiGround: 0x80613c,
    hemiIntensity: 1.28,
    sunColor: 0xfff0cc,
    sunIntensity: 3.05,
    sunPos: [100, 116, -265],
    rimColor: 0xffc878,
    rimIntensity: 0.77,
    seaColor: 0xa48a65,
    seaRoughness: 1,
    groundTint: 0xebd4a8,
    seawallCap: 0xb99d73,
    seawall: 0x8d724c,
    glitterOpacity: 0,
    exposure: 1.09,
    props: {
      mountains: false,
      harbor: false,
      knolls: false,
      trees: false,
      bay: false,
      mesas: true,
      pylons: false,
    },
  },
  "serra-apice": {
    skyTop: 0x17324d,
    skyMid: 0x467494,
    skyHorizon: 0xb8c2ae,
    sunDisc: 0.15,
    clouds: 0.64,
    stars: 0,
    sunDir: [-0.72, 0.17, 0.67],
    fogColor: 0x7d8e84,
    fogDensity: 0.00082,
    hemiSky: 0xd0e6ff,
    hemiGround: 0x566356,
    hemiIntensity: 1.42,
    sunColor: 0xebe6d2,
    sunIntensity: 2.85,
    sunPos: [-260, 112, 220],
    rimColor: 0x86ccb8,
    rimIntensity: 0.86,
    seaColor: 0x163d47,
    seaRoughness: 0.24,
    groundTint: 0x9ec4a6,
    seawallCap: 0x707c76,
    seawall: 0x4b5852,
    glitterOpacity: 0.08,
    exposure: 1.08,
    props: {
      mountains: true,
      harbor: false,
      knolls: true,
      trees: true,
      bay: false,
      mesas: false,
      pylons: false,
    },
  },
  "helios-arena": {
    skyTop: 0x0d1221,
    skyMid: 0x203148,
    skyHorizon: 0x525d76,
    sunDisc: 0,
    clouds: 0.12,
    stars: 1,
    rain: 0.55,
    wet: true,
    sunDir: [0.42, 0.08, -0.9],
    fogColor: 0x1a1738,
    fogDensity: 0.00048,
    hemiSky: 0x95b8ff,
    hemiGround: 0x454959,
    hemiIntensity: 1.35,
    sunColor: 0xe5e8eb,
    sunIntensity: 2.65,
    sunPos: [-180, 150, 160],
    rimColor: 0x9cc4ff,
    rimIntensity: 0.9,
    seaColor: 0x0b142e,
    seaRoughness: 0.14,
    groundTint: 0x5c6082,
    seawallCap: 0x575d7d,
    seawall: 0x353852,
    glitterOpacity: 0,
    exposure: 1.1,
    props: {
      mountains: false,
      harbor: false,
      knolls: false,
      trees: false,
      bay: false,
      mesas: false,
      pylons: true,
    },
  },
};

export function getTrackTheme(trackId) {
  return TRACK_THEMES[trackId] || TRACK_THEMES["aurora-prototype"];
}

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

        // Clean solar corona + crisp glowing disc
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

  const seaMat = new THREE.MeshStandardMaterial({
    color: 0x143b6b,
    roughness: 0.24,
    metalness: 0.48,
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
  const groundMat = new THREE.MeshStandardMaterial({
    map: grassTerrain,
    color: 0xffffff,
    roughness: 0.94,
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
      color: 0x22263e,
      roughness: 0.48,
      metalness: 0.72,
    });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xe3e9df, toneMapped: false });
    const count = 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const dist = 560 + (i % 2) * 80;
      const x = Math.cos(a) * dist + 140;
      const z = Math.sin(a) * dist;
      const h = 86 + (i % 3) * 28;
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(10, h, 10), steelMat);
      pylon.position.set(x, h * 0.5 - 2, z);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(33, 3.3, 5), lampMat);
      bar.position.set(x, h - 4, z);
      bar.lookAt(140, h - 4, 0);
      group.add(pylon, bar);
    }
    return group;
  }

  function createStylizedClouds() {
    // Varied distant volumetric cloud banks lit directly by the scene sun + hemisphere sky (1 draw call)
    const clusters = [
      { angle: 0.14, r: 940, y: 215, scale: 1.45, puffs: 4 },
      { angle: 0.62, r: 1020, y: 265, scale: 1.1, puffs: 3 },
      { angle: 1.12, r: 910, y: 190, scale: 1.55, puffs: 5 },
      { angle: 1.68, r: 990, y: 250, scale: 1.25, puffs: 4 },
      { angle: 2.24, r: 930, y: 205, scale: 1.4, puffs: 4 },
      { angle: 2.78, r: 1040, y: 245, scale: 1.15, puffs: 3 },
      { angle: 3.35, r: 920, y: 210, scale: 1.5, puffs: 5 },
      { angle: 3.92, r: 1010, y: 260, scale: 1.2, puffs: 3 },
      { angle: 4.46, r: 940, y: 198, scale: 1.45, puffs: 4 },
      { angle: 5.02, r: 1030, y: 240, scale: 1.15, puffs: 3 },
      { angle: 5.58, r: 960, y: 220, scale: 1.35, puffs: 4 },
    ];
    const puffGeo = new THREE.SphereGeometry(1, 14, 10);
    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xf4eadc,
      emissive: 0x3b445e,
      emissiveIntensity: 0.25,
      fog: true,
    });
    const totalPuffs = clusters.reduce((sum, c) => sum + c.puffs, 0);
    const mesh = new THREE.InstancedMesh(puffGeo, cloudMat, totalPuffs);
    const dummy = new THREE.Object3D();
    let idx = 0;
    let seed = 4242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (const c of clusters) {
      const cx = 150 + Math.cos(c.angle) * c.r;
      const cz = -35 + Math.sin(c.angle) * c.r;
      const faceYaw = Math.atan2(150 - cx, -35 - cz);
      const cosY = Math.cos(faceYaw);
      const sinY = Math.sin(faceYaw);
      for (let p = 0; p < c.puffs; p++) {
        const spread = c.puffs > 1 ? p / (c.puffs - 1) - 0.5 : 0;
        const lx = spread * 125 * c.scale;
        const ly = (1 - Math.abs(spread) * 1.65) * 18 * c.scale + (rand() - 0.5) * 8;
        const sx = (44 + (1 - Math.abs(spread)) * 22 + rand() * 14) * c.scale;
        const sy = (16 + (1 - Math.abs(spread)) * 12 + rand() * 6) * c.scale;
        const sz = (30 + rand() * 14) * c.scale;
        dummy.rotation.set(0, faceYaw, 0);
        dummy.position.set(cx + cosY * lx, c.y + ly, cz - sinY * lx);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        idx += 1;
      }
    }
    const group = new THREE.Group();
    group.add(mesh);
    return { group, cloudMat };
  }

  const isClearOfAllTracks = buildTrackClearanceTester();
  const mountainGroup = createCoastalMountainRange();
  const harborGroup = createHarborSilhouette(isClearOfAllTracks);
  const knollsGroup = createInfieldTerrainKnolls(isClearOfAllTracks);
  const treesGroup = createCoastalTrees(isClearOfAllTracks);
  const stylizedClouds = createStylizedClouds();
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
    stylizedClouds.group,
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

    stylizedClouds.group.visible = t.clouds >= 0.14;
    if (trackId === "helios-arena") {
      stylizedClouds.cloudMat.color.setHex(0x3a425e);
      stylizedClouds.cloudMat.emissive.setHex(0x161a2e);
    } else if (trackId === "port-meridian") {
      stylizedClouds.cloudMat.color.setHex(0xd4dce0);
      stylizedClouds.cloudMat.emissive.setHex(0x526269);
    } else if (trackId === "serra-apice") {
      stylizedClouds.cloudMat.color.setHex(0xe8e6dc);
      stylizedClouds.cloudMat.emissive.setHex(0x5a6875);
    } else {
      stylizedClouds.cloudMat.color.setHex(0xf5e8d6);
      stylizedClouds.cloudMat.emissive.setHex(0x6b7288);
    }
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

  // Lightweight 1-draw-call camera-centered rain volume (hidden on dry circuits)
  const RAIN_COUNT = 160;
  const RAIN_SPAN = 42;
  const RAIN_HEIGHT = 24;
  const rainMat = new THREE.MeshBasicMaterial({
    color: 0xcfe4f5,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const rainGeo = new THREE.BoxGeometry(0.04, 1.55, 0.04);
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  const rainSeeds = Array.from({ length: RAIN_COUNT }, (_, idx) => {
    const a = ((idx * 1664525 + 1013904223) >>> 0) / 4294967296;
    const b = ((idx * 22695477 + 1) >>> 0) / 4294967296;
    const c = ((idx * 1103515245 + 12345) >>> 0) / 4294967296;
    return { x: a * RAIN_SPAN, y: b * RAIN_HEIGHT, z: c * RAIN_SPAN, speed: 24 + c * 10 };
  });
  const rainDummy = new THREE.Object3D();
  rainDummy.rotation.set(0.14, 0, 0.16);
  scene.add(rainMesh);

  let baseGlitterOpacity = 1.0;
  let shimmerTime = 0;
  let rainIntensity = 0;
  let rainTime = 0;
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

  function applyThemeWithOcean(trackId, rendererInstance = null) {
    applyTheme(trackId, rendererInstance);
    const t = getTrackTheme(trackId);
    baseGlitterOpacity = t.glitterOpacity;
    rainIntensity = t.rain || 0;
    rainMesh.visible = rainIntensity > 0 && !reducedMotion?.matches;
    rainMat.opacity = 0.16 + rainIntensity * 0.24;
  }

  function updateEnvironment(dt, cameraPos = null) {
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (baseGlitterOpacity > 0 && step > 0) {
      shimmerTime += step;
      sunGlitterMat.opacity = baseGlitterOpacity * (0.9 + Math.sin(shimmerTime * 1.6) * 0.1);
    }
    if (rainMesh.visible && cameraPos) {
      rainTime += step;
      const cx = cameraPos.x - RAIN_SPAN * 0.5;
      const cy = cameraPos.y - 6;
      const cz = cameraPos.z - RAIN_SPAN * 0.5;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const d = rainSeeds[i];
        const y = ((d.y - rainTime * d.speed) % RAIN_HEIGHT + RAIN_HEIGHT) % RAIN_HEIGHT;
        rainDummy.position.set(cx + d.x, cy + y, cz + d.z);
        rainDummy.scale.set(1, 0.8 + rainIntensity * 0.6, 1);
        rainDummy.updateMatrix();
        rainMesh.setMatrixAt(i, rainDummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  return { keySun, hemi, sunsetRim, applyTheme: applyThemeWithOcean, updateEnvironment };
}
