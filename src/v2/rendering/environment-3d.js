import * as THREE from "three";
import { RRT4_PALETTE } from "../config/palette.js";
import { TRACK_CATALOG } from "../tracks/index.js";
import { freezeStaticTransforms } from "./mesh-optimizer.js";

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
    skyTop: 0x1e3249,
    skyMid: 0x526d80,
    skyHorizon: 0xc3a17c,
    sunDisc: 0.48,
    clouds: 0.35,
    sunDir: [-230, 72, -130],
    fogColor: 0x77828c,
    fogDensity: 0.00068,
    hemiSky: 0xc3d5df,
    hemiGround: 0x49463f,
    hemiIntensity: 1.35,
    sunColor: 0xffe0b9,
    sunIntensity: 2.9,
    sunPos: [-230, 72, -130],
    rimColor: 0xabc8d8,
    rimIntensity: 0.92,
    seaColor: 0x295260,
    seaRoughness: 0.2,
    groundTint: 0xffffff,
    seawallCap: 0x767a88,
    seawall: 0x4b5160,
    glitterOpacity: 0.58,
    exposure: 1.12,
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
    skyHorizon: 0xa8a08e,
    sunDisc: 0,
    clouds: 0.24,
    sunDir: [-0.55, 0.14, -0.82],
    fogColor: 0x3b535e,
    fogDensity: 0.00054,
    hemiSky: 0xb2d2df,
    hemiGround: 0x2c404c,
    hemiIntensity: 1.05,
    sunColor: 0xeee2c4,
    sunIntensity: 3.25,
    sunPos: [-240, 88, -140],
    rimColor: 0x6ec0d6,
    rimIntensity: 1.2,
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
      bay: true,
      mesas: false,
      pylons: false,
    },
  },
  "hyperion-flats": {
    skyTop: 0x18569c,
    skyMid: 0x62a0d8,
    skyHorizon: 0xf7dfaa,
    sunDisc: 0.9,
    clouds: 0.1,
    sunDir: [0.35, 0.34, -0.87],
    fogColor: 0xdcc596,
    fogDensity: 0.00034,
    hemiSky: 0xeaf0ff,
    hemiGround: 0x80613c,
    hemiIntensity: 1.12,
    sunColor: 0xfff0cc,
    sunIntensity: 3.65,
    sunPos: [175, 145, -210],
    rimColor: 0xffc878,
    rimIntensity: 1.0,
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
    clouds: 0.4,
    sunDir: [-0.72, 0.17, 0.67],
    fogColor: 0x607c87,
    fogDensity: 0.0005,
    hemiSky: 0xd0e6ff,
    hemiGround: 0x2c4738,
    hemiIntensity: 1.06,
    sunColor: 0xebe6d2,
    sunIntensity: 3.45,
    sunPos: [-260, 112, 220],
    rimColor: 0x86ccb8,
    rimIntensity: 1.15,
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
    clouds: 0,
    sunDir: [0.42, 0.08, -0.9],
    fogColor: 0x1a1738,
    fogDensity: 0.00048,
    hemiSky: 0x95b8ff,
    hemiGround: 0x231b45,
    hemiIntensity: 1.08,
    sunColor: 0xd4ecff,
    sunIntensity: 3.35,
    sunPos: [-180, 150, 160],
    rimColor: 0x9cc4ff,
    rimIntensity: 1.2,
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
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.22, h));
        col = mix(col, topColor, smoothstep(0.20, 0.76, h));

        // Crisp twinkling stars automatically visible on dusk/night zenith skies
        float darkSky = 1.0 - smoothstep(0.14, 0.42, dot(topColor, vec3(0.299, 0.587, 0.114)));
        if (darkSky > 0.01 && h > 0.08) {
          vec2 starCell = floor(vec2(atan(dir.z, dir.x) * 42.0, h * 92.0));
          float rnd = fract(sin(dot(starCell, vec2(127.1, 311.7))) * 43758.5453);
          if (rnd > 0.968) {
            float starFade = smoothstep(0.08, 0.34, h) * darkSky;
            col += vec3(0.95, 0.97, 1.0) * smoothstep(0.968, 0.998, rnd) * 0.75 * starFade;
          }
        }

        // Bold sculpted RRT4 horizon cloud bands visible in portrait & landscape skies
        if (h > 0.015 && h < 0.68) {
          float planeT = 0.26 / (h + 0.05);
          vec2 uv = dir.xz * planeT;
          float waveA = sin(uv.x * 0.72 + uv.y * 0.42 + 1.1) * cos(uv.y * 0.85 - uv.x * 0.25);
          float waveB = sin(uv.x * 1.65 - uv.y * 0.8 + 0.4) * 0.48;
          float strata = smoothstep(-0.08, 0.42, waveA + waveB);
          float bandEnv = smoothstep(0.02, 0.08, h) * (1.0 - smoothstep(0.28, 0.66, h));
          float sunSide = pow(max(dot(dir, sunDir), 0.0), 1.4);
          float underLit = 1.0 - smoothstep(0.04, 0.30, h);
          vec3 cloudShadow = mix(topColor * 0.82, vec3(0.22, 0.25, 0.44), 0.55);
          vec3 cloudLit = mix(horizonColor * 1.18, vec3(1.0, 0.82, 0.56), 0.45);
          vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(sunSide * 0.65 + underLit * 0.52, 0.0, 1.0));
          col = mix(col, cloudCol, strata * bandEnv * clamp(clouds * 1.35 + 0.32, 0.0, 0.82));
        }

        float sunAmt = max(dot(dir, sunDir), 0.0);
        // Dramatic atmospheric solar corona + warm horizon streak + crisp disc
        col += vec3(0.98, 0.74, 0.38) * pow(sunAmt, 7.0) * 0.34 * sunDisc;
        col += vec3(1.0, 0.80, 0.46) * pow(sunAmt, 36.0) * 0.85 * sunDisc;
        float horizAlign = exp(-abs(dir.y - sunDir.y) * 46.0);
        float azimAlign = pow(sunAmt, 5.0);
        col += vec3(1.0, 0.78, 0.44) * horizAlign * azimAlign * 0.32 * sunDisc;
        col += vec3(1.0, 0.96, 0.86) * smoothstep(0.9978, 0.9990, sunAmt) * 1.15 * sunDisc;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  return new THREE.Mesh(skyGeo, skyMat);
}

function createCoastalMountainRange() {
  const segs = 88;
  const innerR = 760;
  const outerR = 1140;
  const positions = [];
  const colors = [];
  const indices = [];
  const baseCol = new THREE.Color(0x636c8c); // Warm-cool horizon atmospheric haze at mountain foot
  const peakCol = new THREE.Color(0x1f2d4b); // Deep steel-blue ridge crest
  const sunPeakCol = new THREE.Color(0x7c5a68); // Subtle dusk bounce on sunward peaks
  const tmpCol = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const angle = (i / segs) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const ridge =
      52 +
      Math.sin(angle * 3.0 + 0.4) * 38 +
      Math.cos(angle * 7.0 - 1.1) * 24 +
      Math.abs(Math.sin(angle * 11.0 + 1.8)) * 18;
    const bayMask = Math.max(0.16, 1.0 - Math.max(0, cos) * 0.82);
    const height = Math.max(10, ridge * bayMask);

    positions.push(150 + cos * innerR, -6, -35 + sin * innerR);
    colors.push(baseCol.r, baseCol.g, baseCol.b);

    const sunKiss = Math.max(0, -sin * 0.6 + cos * 0.5) * Math.min(1, height / 70);
    tmpCol.copy(peakCol).lerp(sunPeakCol, sunKiss * 0.48);
    positions.push(150 + cos * outerR, height, -35 + sin * outerR);
    colors.push(tmpCol.r, tmpCol.g, tmpCol.b);

    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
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
    roughness: 0.88,
    metalness: 0.04,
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
  const darkPalette = [0x1f4530, 0x284e2e, 0x2c4b39, 0x7c4322, 0x6b4f1d];
  const litPalette = [0x356e43, 0x47793a, 0x3b694f, 0xc96b27, 0xd99b26];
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

function createStylizedClouds() {
  // Hand-arranged ring of bold puffy low-poly clouds framing both portrait and landscape skies (2 draw calls)
  const clusters = [
    { angle: 0.15, r: 820, y: 210, scale: 1.35 },
    { angle: 0.58, r: 880, y: 255, scale: 1.1 },
    { angle: 1.05, r: 790, y: 195, scale: 1.45 },
    { angle: 1.55, r: 860, y: 270, scale: 1.2 },
    { angle: 2.02, r: 810, y: 205, scale: 1.5 },
    { angle: 2.48, r: 890, y: 245, scale: 1.15 },
    { angle: 2.98, r: 800, y: 220, scale: 1.35 },
    { angle: 3.46, r: 870, y: 265, scale: 1.2 },
    { angle: 3.92, r: 820, y: 195, scale: 1.4 },
    { angle: 4.38, r: 900, y: 240, scale: 1.1 },
    { angle: 4.86, r: 810, y: 215, scale: 1.5 },
    { angle: 5.36, r: 860, y: 260, scale: 1.2 },
    { angle: 5.82, r: 830, y: 205, scale: 1.35 },
  ];
  const puffOffsets = [
    { lx: -48, ly: -8, sx: 46, sy: 24, sz: 34 },
    { lx: -16, ly: 16, sx: 54, sy: 38, sz: 40 },
    { lx: 24, ly: 8, sx: 48, sy: 32, sz: 36 },
    { lx: 56, ly: -10, sx: 38, sy: 22, sz: 30 },
  ];
  const totalPuffs = clusters.length * puffOffsets.length;
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const topMat = new THREE.MeshBasicMaterial({ color: 0xf7dfc2, fog: false });
  const baseMat = new THREE.MeshBasicMaterial({ color: 0x8b7da8, fog: false });
  const topMesh = new THREE.InstancedMesh(puffGeo, topMat, totalPuffs);
  const baseMesh = new THREE.InstancedMesh(puffGeo, baseMat, totalPuffs);

  const dummy = new THREE.Object3D();
  let idx = 0;
  for (const c of clusters) {
    const cx = 150 + Math.cos(c.angle) * c.r;
    const cz = -35 + Math.sin(c.angle) * c.r;
    const faceYaw = Math.atan2(150 - cx, -35 - cz);
    const cosY = Math.cos(faceYaw);
    const sinY = Math.sin(faceYaw);
    for (const p of puffOffsets) {
      const wx = cx + cosY * p.lx * c.scale;
      const wz = cz - sinY * p.lx * c.scale;
      dummy.rotation.set(0, faceYaw, 0);
      dummy.position.set(wx, c.y + p.ly * c.scale, wz);
      dummy.scale.set(p.sx * c.scale, p.sy * c.scale, p.sz * c.scale);
      dummy.updateMatrix();
      topMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(wx, c.y + (p.ly - 13) * c.scale, wz);
      dummy.scale.set(p.sx * c.scale * 1.04, p.sy * c.scale * 0.72, p.sz * c.scale * 1.04);
      dummy.updateMatrix();
      baseMesh.setMatrixAt(idx, dummy.matrix);
      idx += 1;
    }
  }
  const group = new THREE.Group();
  group.add(baseMesh, topMesh);
  return { group, topMat, baseMat };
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
    // Soft golden sunset beacon beam pointing out across the bay
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd275,
      transparent: true,
      opacity: 0.06,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamGeometry = new THREE.ConeGeometry(16, 130, 24, 8, true);
    const vertices = beamGeometry.getAttribute("position");
    const colors = new Float32Array(vertices.count * 4);
    for (let i = 0; i < vertices.count; i++) {
      const strength = (vertices.getY(i) + 65) / 130;
      colors.set([1, 1, 1, strength * strength], i * 4);
    }
    beamGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 4));
    const beam = new THREE.Mesh(beamGeometry, beamMat);
    beam.name = "BayLighthouseBeam";
    beam.rotation.z = -Math.PI / 2;
    beam.rotation.y = 0.45;
    beam.position.set(-58, 33.5, 28);
    lh.add(rock, lower, stripe, lantern, roof, beam);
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
      [-112, -835, 92, 79],
      [62, -895, 46, 53],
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
    const cyanMat = new THREE.MeshBasicMaterial({ color: 0x46e6ff, toneMapped: false });
    const magentaMat = new THREE.MeshBasicMaterial({ color: 0xff5ac4, toneMapped: false });
    const count = 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const dist = 560 + (i % 2) * 80;
      const x = Math.cos(a) * dist + 140;
      const z = Math.sin(a) * dist;
      const h = 86 + (i % 3) * 28;
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(10, h, 10), steelMat);
      pylon.position.set(x, h * 0.5 - 2, z);
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(36, 5, 6),
        i % 2 === 0 ? cyanMat : magentaMat,
      );
      bar.position.set(x, h - 4, z);
      bar.lookAt(140, h - 4, 0);
      group.add(pylon, bar);
    }
    return group;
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

  const staticEnv = new THREE.Group();
  staticEnv.add(
    sea,
    sunGlitter,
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
  scene.add(staticEnv);

  const lighthouseBeam = bayGroup.getObjectByName("BayLighthouseBeam");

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
    // Tint sculpted 3D clouds smoothly between crisp daylight white, warm sunset peach, and night slate
    const topTint = new THREE.Color(t.skyHorizon).lerp(new THREE.Color(0xffffff), 0.45);
    const baseTint = new THREE.Color(t.skyMid).lerp(new THREE.Color(t.skyTop), 0.42);
    if (trackId === "helios-arena") {
      topTint.setHex(0x525878);
      baseTint.setHex(0x282c42);
    } else if (trackId === "hyperion-flats") {
      topTint.setHex(0xfff6e8);
      baseTint.setHex(0xc4d4e8);
    } else if (trackId === "port-meridian") {
      topTint.setHex(0xd4dce0);
      baseTint.setHex(0x6b7c88);
    } else if (trackId === "serra-apice") {
      topTint.setHex(0xffe6cc);
      baseTint.setHex(0x6c7394);
    }
    stylizedClouds.topMat.color.copy(topTint);
    stylizedClouds.baseMat.color.copy(baseTint);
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
    if (lighthouseBeam) lighthouseBeam.visible = !isPoente;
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

  let baseGlitterOpacity = 1.0;
  let shimmerTime = 0;
  function applyThemeWithOcean(trackId, rendererInstance = null) {
    applyTheme(trackId, rendererInstance);
    baseGlitterOpacity = getTrackTheme(trackId).glitterOpacity;
  }

  function updateEnvironment(dt) {
    if (baseGlitterOpacity <= 0 || dt <= 0) return;
    shimmerTime += Math.min(dt, 0.05);
    sunGlitterMat.opacity = baseGlitterOpacity * (0.9 + Math.sin(shimmerTime * 1.6) * 0.1);
  }

  return { keySun, hemi, sunsetRim, applyTheme: applyThemeWithOcean, updateEnvironment };
}
