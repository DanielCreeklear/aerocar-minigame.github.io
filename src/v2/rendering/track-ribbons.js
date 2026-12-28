import * as THREE from "three";
import { KERB_PROFILE } from "../tracks/wheel-surface.js";
import { classifyLateralSurface, getClipZoneSide, sampleTrackAtS } from "../tracks/geometry.js";
import { getCircuitArt } from "./circuit-art.js";
import { getTrackTheme } from "../config/track-themes.js";
import { RRT4_PALETTE } from "../config/palette.js";
import {
  buildNormalMapFromHeight,
  createAsphaltMicroNormalMap,
  makeSeededRandom,
} from "./procedural-maps.js";

function createAsphaltMaps(isWet = false) {
  const size = 512;
  const albedo = document.createElement("canvas");
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext("2d");

  const rough = document.createElement("canvas");
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext("2d");

  // Deep motorsport slate-charcoal tarmac so track pops cleanly against concrete aprons
  ctx.fillStyle = isWet ? "#171c24" : "#1d222b";
  ctx.fillRect(0, 0, size, size);

  // Roughness base: damp semi-gloss when wet (~0.66), matte mineral asphalt when dry (~0.88)
  rCtx.fillStyle = isWet ? "rgb(172, 172, 172)" : "rgb(224, 224, 224)";
  rCtx.fillRect(0, 0, size, size);

  // Subtle paving machine pass variation (gentle so tarmac never looks corduroy)
  const laneGrad = ctx.createLinearGradient(0, 0, size, 0);
  laneGrad.addColorStop(0.0, "#1c212a");
  laneGrad.addColorStop(0.32, "#1f242e");
  laneGrad.addColorStop(0.335, "#1c2129");
  laneGrad.addColorStop(0.35, "#1f242e");
  laneGrad.addColorStop(0.66, "#1f242e");
  laneGrad.addColorStop(0.675, "#1c2129");
  laneGrad.addColorStop(0.69, "#1e232c");
  laneGrad.addColorStop(1.0, "#1c212a");
  ctx.fillStyle = laneGrad;
  ctx.fillRect(0, 0, size, size);

  // Ultra-fine 1px low-contrast mineral aggregate (1-2% luminance delta so bilinear filtering stays silky)
  let seed = 4099;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 14000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = 26 + Math.floor(rand() * 10);
    ctx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 9}, 0.28)`;
    ctx.fillRect(x, y, 1, 1);

    const rVal = isWet ? 148 + Math.floor(rand() * 42) : 205 + Math.floor(rand() * 32);
    rCtx.fillStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.25)`;
    rCtx.fillRect(x, y, 1, 1);
  }

  // Transverse tarmac paving joints & subtle lateral rumble ticks for strong optical speed cadence
  ctx.fillStyle = "rgba(12, 15, 21, 0.34)";
  ctx.fillRect(0, 64, size, 2);
  ctx.fillRect(0, 192, size, 2);
  ctx.fillRect(0, 320, size, 2);
  ctx.fillRect(0, 448, size, 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
  ctx.fillRect(0, 66, size, 1);
  ctx.fillRect(0, 194, size, 1);
  ctx.fillRect(0, 322, size, 1);
  ctx.fillRect(0, 450, size, 1);

  // Sparse aggregate patches visible at driving height, between the paving passes.
  for (let i = 0; i < 2800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = i % 4 === 0 ? "rgba(150, 138, 117, 0.11)" : "rgba(11, 12, 13, 0.18)";
    ctx.fillRect(x, y, 1.5 + rand() * 3.5, 1 + rand() * 1.5);
  }

  // Organic wet standing-water puddles & damp wheel-track sheen (tiling cleanly along Y)
  if (isWet) {
    const puddles = [
      [78, 92, 46, 86, 0.92],
      [430, 148, 42, 74, 0.88],
      [112, 310, 52, 96, 0.9],
      [392, 396, 56, 88, 0.86],
      [256, 214, 62, 68, 0.62],
      [196, 446, 54, 64, 0.68],
      [318, 46, 48, 60, 0.6],
    ];
    for (const [px, py, rx, ry, depth] of puddles) {
      for (const offsetY of [-size, 0, size]) {
        const cy = py + offsetY;
        if (cy + ry < 0 || cy - ry > size) continue;
        rCtx.save();
        rCtx.translate(px, cy);
        rCtx.scale(rx, ry);
        const rGrad = rCtx.createRadialGradient(0, 0, 0.1, 0, 0, 1.0);
        const innerR = Math.round(38 + (1 - depth) * 44);
        rGrad.addColorStop(0.0, `rgba(${innerR}, ${innerR}, ${innerR}, ${0.88 * depth})`);
        rGrad.addColorStop(0.58, `rgba(${innerR + 28}, ${innerR + 28}, ${innerR + 28}, ${0.55 * depth})`);
        rGrad.addColorStop(1.0, "rgba(172, 172, 172, 0)");
        rCtx.fillStyle = rGrad;
        rCtx.beginPath();
        rCtx.arc(0, 0, 1, 0, Math.PI * 2);
        rCtx.fill();
        rCtx.restore();

        // Darken tarmac subtly under standing water so puddles read cleanly even from aerial cams
        ctx.save();
        ctx.translate(px, cy);
        ctx.scale(rx, ry);
        const aGrad = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1.0);
        aGrad.addColorStop(0.0, `rgba(6, 10, 18, ${0.20 * depth})`);
        aGrad.addColorStop(0.65, `rgba(10, 15, 24, ${0.09 * depth})`);
        aGrad.addColorStop(1.0, "rgba(10, 15, 24, 0)");
        ctx.fillStyle = aGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    // Glossy damp streaks along the left/right drainage margins
    for (const sideX of [36, size - 36]) {
      const sGrad = rCtx.createLinearGradient(sideX - 24, 0, sideX + 24, 0);
      sGrad.addColorStop(0, "rgba(172, 172, 172, 0)");
      sGrad.addColorStop(0.5, "rgba(56, 56, 56, 0.65)");
      sGrad.addColorStop(1, "rgba(172, 172, 172, 0)");
      rCtx.fillStyle = sGrad;
      rCtx.fillRect(sideX - 24, 0, 48, size);
    }
  }

  // Subtle side drainage shoulder shading (keeps track center completely clean)
  const edgeShadeL = ctx.createLinearGradient(0, 0, 72, 0);
  edgeShadeL.addColorStop(0, "rgba(6, 8, 12, 0.56)");
  edgeShadeL.addColorStop(0.45, "rgba(10, 12, 16, 0.22)");
  edgeShadeL.addColorStop(1, "rgba(10, 12, 16, 0)");
  ctx.fillStyle = edgeShadeL;
  ctx.fillRect(0, 0, 72, size);
  const edgeShadeR = ctx.createLinearGradient(size, 0, size - 72, 0);
  edgeShadeR.addColorStop(0, "rgba(6, 8, 12, 0.56)");
  edgeShadeR.addColorStop(0.45, "rgba(10, 12, 16, 0.22)");
  edgeShadeR.addColorStop(1, "rgba(10, 12, 16, 0)");
  ctx.fillStyle = edgeShadeR;
  ctx.fillRect(size - 72, 0, 72, size);

  // Crisp FIA circuit white edge boundary lines only (zero centerline)
  ctx.fillStyle = "#f2ede0";
  ctx.fillRect(8, 0, 10, size);
  ctx.fillRect(size - 18, 0, 10, size);
  rCtx.fillStyle = isWet ? "rgb(112, 112, 112)" : "rgb(186, 186, 186)";
  rCtx.fillRect(8, 0, 10, size);
  rCtx.fillRect(size - 18, 0, 10, size);

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 8;

  return { map, roughnessMap };
}

function createKerbTexture(paint) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // Crisp anti-aliased FIA / Interlagos concrete kerb blocks (no pixelated NearestFilter)
  ctx.fillStyle = "#f2ede0";
  ctx.fillRect(0, 0, size, size);

  // Racing red angled bands with recessed joint bevels
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, size, size * 0.5);

  // Subtle top sheen + block groove separation for 3D molded concrete realism
  const bevelGrad = ctx.createLinearGradient(0, 0, size, 0);
  bevelGrad.addColorStop(0.0, "rgba(15, 18, 24, 0.42)");
  bevelGrad.addColorStop(0.14, "rgba(255, 255, 255, 0.14)");
  bevelGrad.addColorStop(0.55, "rgba(255, 255, 255, 0.04)");
  bevelGrad.addColorStop(0.86, "rgba(0, 0, 0, 0.2)");
  bevelGrad.addColorStop(1.0, "rgba(12, 14, 18, 0.5)");
  ctx.fillStyle = bevelGrad;
  ctx.fillRect(0, 0, size, size);

  // Molded expansion seams between concrete kerb blocks
  ctx.fillStyle = "rgba(20, 22, 28, 0.55)";
  ctx.fillRect(0, 0, size, 4);
  ctx.fillRect(0, size * 0.5 - 2, size, 4);
  ctx.fillRect(0, size - 3, size, 3);

  // Subtle inner asphalt drain border & outer concrete lip
  ctx.fillStyle = "#262b36";
  ctx.fillRect(0, 0, 14, size);
  ctx.fillRect(size - 16, 0, 16, size);

  // Light rubber scuffing along the racing apex ramp
  let seed = 3191;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 650; i++) {
    const x = 18 + rand() * 140;
    const y = rand() * size;
    ctx.fillStyle = `rgba(18, 20, 24, ${0.06 + rand() * 0.1})`;
    ctx.fillRect(x, y, 2 + rand() * 4, 1);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const nSize = 64;
  const nHeight = new Float32Array(nSize * nSize);
  for (let y = 0; y < nSize; y++) {
    const seamY = y < 2 || y > nSize - 3 || (y >= nSize / 2 - 1 && y <= nSize / 2);
    for (let x = 0; x < nSize; x++) {
      const u = x / nSize;
      const drain = u < 0.06 || u > 0.94;
      const ridge = Math.sin(u * Math.PI) * 0.36;
      let h = 0.5 + ridge;
      if (seamY) h -= 0.36;
      if (drain) h -= 0.24;
      nHeight[y * nSize + x] = h;
    }
  }
  const normalMap = buildNormalMapFromHeight(nHeight, nSize, {
    strength: 1.75,
    wrapX: false,
    wrapY: true,
    anisotropy: 2,
  });

  return { map, normalMap };
}

function buildBeveledKerbGeometry(samples, sideSign) {
  const n = samples.length;
  const positions = [];
  const uvs = [];
  const indices = [];
  const ds = samples[1].s - samples[0].s;

  // Emit continuous beveled 3D strips only where kerb width > 0.08m
  const getW = (s) => (sideSign < 0 ? s.kerbLeft : s.kerbRight);
  let i = 0;
  while (i < n) {
    if (getW(samples[i]) <= 0.08) {
      i += 1;
      continue;
    }
    const start = i;
    while (i < n && getW(samples[i]) > 0.08) i += 1;
    const end = i - 1;
    if (end - start < 1) continue;

    const baseOffset = positions.length / 3;
    const count = end - start + 1;
    for (let k = start; k <= end; k++) {
      const s = samples[k];
      const w = getW(s);
      const innerD = sideSign * (s.width * 0.5 - 0.05);
      // 4-point beveled profile: flush inner edge -> ramped crest -> outer shoulder -> runoff drop
      const vCoord = k * ds * 0.26;
      for (const [fraction, h] of KERB_PROFILE) {
        const d = innerD + sideSign * w * fraction;
        const u = Math.min(1, fraction);
        positions.push(
          s.position.x + s.right.x * d + s.normal.x * h,
          s.position.y + s.right.y * d + s.normal.y * h,
          s.position.z + s.right.z * d + s.normal.z * h,
        );
        uvs.push(sideSign < 0 ? 1 - u : u, vCoord);
      }
    }

    for (let j = 0; j < count - 1; j++) {
      const r0 = baseOffset + j * 4;
      const r1 = r0 + 4;
      for (let p = 0; p < 3; p++) {
        const a = r0 + p;
        const b = a + 1;
        const c = r1 + p;
        const d = c + 1;
        if (sideSign > 0) indices.push(a, b, c, b, d, c);
        else indices.push(a, c, b, b, c, d);
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createCheckeredTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const cols = 16;
  const rows = 4;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? "#f3eedc" : "#18181d";
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createRunoffTexture(art) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = art.apron;
  ctx.fillRect(0, 0, 256, 256);

  if (art.apronPattern === "slabs") {
    ctx.fillStyle = "#929991";
    ctx.fillRect(0, 0, 256, 3);
    ctx.fillRect(0, 128, 256, 3);
    ctx.fillRect(100, 0, 2, 128);
    ctx.fillRect(156, 128, 2, 128);
  } else if (art.apronPattern === "dock") {
    ctx.fillStyle = "#b5a17a";
    for (let y = 16; y < 256; y += 64) {
      ctx.fillRect(0, y, 43, 5);
      ctx.fillRect(213, y, 43, 5);
    }
  } else if (art.apronPattern === "drain") {
    ctx.fillStyle = "#535e54";
    for (const x of [16, 230]) {
      ctx.fillRect(x, 0, 10, 256);
      ctx.fillStyle = "#677165";
      for (let y = 4; y < 256; y += 12) ctx.fillRect(x, y, 10, 2);
      ctx.fillStyle = "#535e54";
    }
  } else if (art.apronPattern === "paint") {
    ctx.fillStyle = "#2c3344";
    ctx.fillRect(52, 0, 152, 256);
    ctx.fillStyle = "#5f6b80";
    ctx.fillRect(50, 0, 3, 256);
    ctx.fillRect(203, 0, 3, 256);
  }

  let seed = 8821;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 2400; i++) {
    const shade = 74 + Math.floor(rand() * 14);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.17)`;
    ctx.fillRect(rand() * 256, rand() * 256, 1, 2);
  }

  // Baked contact AO where runoff meets the outer barrier wall and inner kerb
  const aoEdge = ctx.createLinearGradient(0, 0, 56, 0);
  aoEdge.addColorStop(0, "rgba(10, 12, 16, 0.5)");
  aoEdge.addColorStop(1, "rgba(10, 12, 16, 0)");
  ctx.fillStyle = aoEdge;
  ctx.fillRect(0, 0, 56, 256);
  const aoEdgeR = ctx.createLinearGradient(256, 0, 200, 0);
  aoEdgeR.addColorStop(0, "rgba(10, 12, 16, 0.5)");
  aoEdgeR.addColorStop(1, "rgba(10, 12, 16, 0)");
  ctx.fillStyle = aoEdgeR;
  ctx.fillRect(200, 0, 56, 256);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const nSize = 128;
  const nHeight = new Float32Array(nSize * nSize);
  const nRand = makeSeededRandom(8821);
  for (let y = 0; y < nSize; y++) {
    const slabY = art.apronPattern === "slabs" && (y < 2 || (y >= 63 && y <= 65));
    for (let x = 0; x < nSize; x++) {
      const slabX =
        art.apronPattern === "slabs" &&
        ((y < 64 && x >= 49 && x <= 51) || (y >= 64 && x >= 77 && x <= 79));
      const drain = art.apronPattern === "drain" && (x < 12 || x > 116);
      let h = 0.5 + (nRand() - 0.5) * 0.24;
      if (slabY || slabX) h -= 0.34;
      if (drain) h -= 0.22;
      nHeight[y * nSize + x] = h;
    }
  }
  const normalMap = buildNormalMapFromHeight(nHeight, nSize, {
    strength: 1.4,
    anisotropy: 4,
  });

  return { map, normalMap };
}

function createBarrierTexture(art) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = art.wall;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 8 crisp championship sponsor panels matched 1:1 to 38.4m wall repeat (256x44 ~= 5.82:1)
  const sponsors = [
    { bg: "#1c222e", fg: "#f3eedc", accent: "#e8a825", label: "SECTOR 26" },
    { bg: "#b52626", fg: "#f7f3ea", accent: "#e8a825", label: "RUBRA" },
    { bg: "#e2a628", fg: "#1b1c22", accent: "#a82424", label: "SOLARE" },
    { bg: "#22467c", fg: "#f3eedc", accent: "#6cb8e6", label: "VECTOR" },
    { bg: "#e8e3d5", fg: "#1c222e", accent: "#b52626", label: "LINHA PRATA" },
    { bg: "#1b5954", fg: "#f3eedc", accent: "#e2a628", label: "KAIRO" },
    { bg: "#292c36", fg: "#e8a825", accent: "#f3eedc", label: "APEX X" },
    { bg: "#c45e28", fg: "#f7f3ea", accent: "#1c222e", label: "TURBO" },
  ];
  const bandW = canvas.width / sponsors.length;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < sponsors.length; i++) {
    const sp = sponsors[i];
    const x = i * bandW;
    ctx.fillStyle = sp.bg;
    ctx.fillRect(x, 8, bandW, 44);
    ctx.fillStyle = sp.accent;
    ctx.fillRect(x, 8, 10, 44);
    ctx.fillRect(x, 47, bandW, 5);
    ctx.fillStyle = sp.fg;
    ctx.font = "italic 700 28px Barlow Condensed, sans-serif";
    ctx.fillText(sp.label, x + bandW * 0.52, 29, bandW - 34);
  }

  ctx.fillStyle = art.rail;
  ctx.fillRect(0, 0, canvas.width, 8);
  ctx.fillRect(0, 52, canvas.width, 12);
  const panelCount = sponsors.length;
  const panelWidth = canvas.width / panelCount;
  for (let i = 0; i < panelCount; i++) {
    const x = i * panelWidth;
    ctx.fillStyle = "rgba(15, 18, 22, 0.5)";
    ctx.fillRect(x, 8, 4, 44);
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(x + 4, 8, 2, 44);
    ctx.fillStyle = art.reflector;
    ctx.fillRect(x + panelWidth / 2 - 9, 8, 18, 5);
  }

  // Baked Ambient Occlusion at barrier base (ground contact) and subtle lip under top rail
  const baseAo = ctx.createLinearGradient(0, 64, 0, 38);
  baseAo.addColorStop(0, "rgba(8, 10, 14, 0.7)");
  baseAo.addColorStop(0.55, "rgba(8, 10, 14, 0.22)");
  baseAo.addColorStop(1, "rgba(8, 10, 14, 0)");
  ctx.fillStyle = baseAo;
  ctx.fillRect(0, 38, canvas.width, 26);

  const topAo = ctx.createLinearGradient(0, 8, 0, 16);
  topAo.addColorStop(0, "rgba(8, 10, 14, 0.38)");
  topAo.addColorStop(1, "rgba(8, 10, 14, 0)");
  ctx.fillStyle = topAo;
  ctx.fillRect(0, 8, canvas.width, 8);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 8;

  // Compact 128x128 normal map matching rail bevels, vertical panel seams & reflector caps
  const nSize = 128;
  const nHeight = new Float32Array(nSize * nSize);
  const pW = nSize / Math.max(1, Math.round(art.panels / 4));
  for (let y = 0; y < nSize; y++) {
    const topRail = y < 16;
    const botPlinth = y > 104;
    for (let x = 0; x < nSize; x++) {
      const seam = x % pW < 2;
      let h = 0.5;
      if (topRail) h = 0.78;
      else if (botPlinth) h = 0.72;
      else if (seam) h = 0.16;
      nHeight[y * nSize + x] = h;
    }
  }
  const normalMap = buildNormalMapFromHeight(nHeight, nSize, {
    strength: 1.9,
    wrapX: true,
    wrapY: false,
    anisotropy: 4,
  });

  return { map, normalMap };
}

function buildRibbonGeometry(
  samples,
  getLeftOffset,
  getRightOffset,
  yLift = 0,
  uvScaleU = 1,
  uvScaleV = 0.08,
) {
  const n = samples.length;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= n; i++) {
    const sample = samples[i % n];
    const leftD = getLeftOffset(sample, i % n);
    const rightD = getRightOffset(sample, i % n);
    const vCoord = i * (samples[1].s - samples[0].s) * uvScaleV;

    const lx = sample.position.x + sample.right.x * leftD + sample.normal.x * yLift;
    const ly = sample.position.y + sample.right.y * leftD + sample.normal.y * yLift;
    const lz = sample.position.z + sample.right.z * leftD + sample.normal.z * yLift;

    const rx = sample.position.x + sample.right.x * rightD + sample.normal.x * yLift;
    const ry = sample.position.y + sample.right.y * rightD + sample.normal.y * yLift;
    const rz = sample.position.z + sample.right.z * rightD + sample.normal.z * yLift;

    positions.push(lx, ly, lz, rx, ry, rz);
    normals.push(
      sample.normal.x,
      sample.normal.y,
      sample.normal.z,
      sample.normal.x,
      sample.normal.y,
      sample.normal.z,
    );
    uvs.push(0, vCoord, uvScaleU, vCoord);

    if (i < n) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// A single transparent strip for both tire paths. Bend toward the apex,
// blending curvature over the entry and exit so short kinks don't zigzag.
function createRubberLine(samples) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 1;
  const ctx = canvas.getContext("2d");
  const worn = ctx.createLinearGradient(0, 0, 128, 0);
  worn.addColorStop(0, "transparent");
  worn.addColorStop(0.32, "rgba(18, 15, 12, 0.11)");
  worn.addColorStop(0.68, "rgba(18, 15, 12, 0.11)");
  worn.addColorStop(1, "transparent");
  ctx.fillStyle = worn;
  ctx.fillRect(0, 0, 128, 1);

  for (const center of [34, 94]) {
    const gradient = ctx.createLinearGradient(center - 32, 0, center + 32, 0);
    gradient.addColorStop(0, "transparent");
    gradient.addColorStop(0.5, "rgba(5, 7, 10, 0.24)");
    gradient.addColorStop(1, "transparent");
    ctx.fillStyle = gradient;
    ctx.fillRect(center - 32, 0, 64, 1);
  }
  const stride = Math.max(1, Math.round(8 / (samples[1].s - samples[0].s)));
  const offsets = samples.map((sample, i) => {
    let bend = 0;
    for (let j = -3; j <= 3; j++) {
      const index = THREE.MathUtils.euclideanModulo(i + j * stride, samples.length);
      bend += samples[index].curvature * (4 - Math.abs(j));
    }
    return Math.tanh((bend / 16) * 95) * (sample.width / 2 - 2.35);
  });
  const geometry = buildRibbonGeometry(
    samples,
    (_, i) => offsets[i] - 1.85,
    (_, i) => offsets[i] + 1.85,
    0.032,
  );
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
}

function buildWallGeometry(samples, sideSign, height = 1.2) {
  const n = samples.length;
  const ds = samples[1].s - samples[0].s;
  const WALL_THICKNESS = 0.36;
  const U_SCALE = 0.026; // 1 repeat ~= 38.46m -> 8 panels ~= 4.81m x 0.82m (matches 256x44)
  const positions = [];
  const uvs = [];
  const indices = [];

  // Emit three separate strip sets (inner, outer, top) so normals stay razor-sharp with no smooth shading bleed
  const emitFace = (latOffset, uDir, flipWinding) => {
    const baseVertex = positions.length / 3;
    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const bounds = classifyLateralSurface(s, 0);
      const wallInner = sideSign < 0 ? -bounds.wallHalfLeft : bounds.wallHalfRight;
      const offset = wallInner + sideSign * latOffset;
      const uCoord = uDir * i * ds * U_SCALE;
      const bx = s.position.x + s.right.x * offset;
      const by = s.position.y + s.right.y * offset - 0.1;
      const bz = s.position.z + s.right.z * offset;
      positions.push(
        bx,
        by,
        bz,
        bx + s.normal.x * height,
        by + s.normal.y * height,
        bz + s.normal.z * height,
      );
      uvs.push(uCoord, 0, uCoord, 1);
      if (i < n) {
        const b = baseVertex + i * 2;
        if (!flipWinding) indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        else indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
  };

  // Inner face (toward track): left wall faces +R (u=+1, +R), right wall faces -R (u=-1, -R)
  emitFace(0, sideSign < 0 ? 1 : -1, sideSign > 0);
  // Outer face (away from track): left wall faces -R (u=-1, -R), right wall faces +R (u=+1, +R)
  emitFace(WALL_THICKNESS, sideSign < 0 ? -1 : 1, sideSign < 0);

  // Solid top rail cap mapped cleanly to the top rail strip (v in [0.9, 0.99])
  const topBase = positions.length / 3;
  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const bounds = classifyLateralSurface(s, 0);
    const wallInner = sideSign < 0 ? -bounds.wallHalfLeft : bounds.wallHalfRight;
    const innerOff = wallInner;
    const outerOff = wallInner + sideSign * WALL_THICKNESS;
    const uCoord = i * ds * U_SCALE;
    positions.push(
      s.position.x + s.right.x * innerOff + s.normal.x * height,
      s.position.y + s.right.y * innerOff + s.normal.y * height - 0.1,
      s.position.z + s.right.z * innerOff + s.normal.z * height,
      s.position.x + s.right.x * outerOff + s.normal.x * height,
      s.position.y + s.right.y * outerOff + s.normal.y * height - 0.1,
      s.position.z + s.right.z * outerOff + s.normal.z * height,
    );
    uvs.push(uCoord, 0.92, uCoord, 0.98);
    if (i < n) {
      const b = topBase + i * 2;
      if (sideSign < 0) indices.push(b + 1, b, b + 3, b, b + 2, b + 3);
      else indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createClipZoneStrips(samples) {
  const n = samples.length;
  const ds = samples[1].s - samples[0].s;
  const positions = [];
  const uvs = [];
  const indices = [];
  const STRIP_WIDTH = 0.62;
  const LIFT = 0.036;

  let i = 0;
  while (i < n) {
    const side = getClipZoneSide(samples[i].curvature);
    if (side === 0) {
      i += 1;
      continue;
    }
    const start = i;
    while (i < n && getClipZoneSide(samples[i].curvature) === side) i += 1;
    const end = i - 1;
    // Skip tiny single-sample spikes so apex strips only mark true corners
    if (end - start < 2) continue;

    const baseOffset = positions.length / 3;
    const count = end - start + 1;
    for (let k = start; k <= end; k++) {
      const s = samples[k];
      const outerEdge = side * (s.width * 0.5 - 0.14);
      const innerEdge = side * (s.width * 0.5 - 0.14 - STRIP_WIDTH);
      const leftD = Math.min(innerEdge, outerEdge);
      const rightD = Math.max(innerEdge, outerEdge);
      const vCoord = (k - start) * ds * 0.35;
      positions.push(
        s.position.x + s.right.x * leftD + s.normal.x * LIFT,
        s.position.y + s.right.y * leftD + s.normal.y * LIFT,
        s.position.z + s.right.z * leftD + s.normal.z * LIFT,
        s.position.x + s.right.x * rightD + s.normal.x * LIFT,
        s.position.y + s.right.y * rightD + s.normal.y * LIFT,
        s.position.z + s.right.z * rightD + s.normal.z * LIFT,
      );
      uvs.push(0, vCoord, 1, vCoord);
    }
    for (let j = 0; j < count - 1; j++) {
      const b = baseOffset + j * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  if (positions.length === 0) return null;

  // Painted motorsport dashed amber-gold tarmac stripe (zero neon glow)
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 32, 64);
  ctx.fillStyle = "rgba(235, 174, 46, 0.88)";
  ctx.fillRect(3, 4, 26, 40);
  ctx.fillStyle = "rgba(248, 240, 218, 0.42)";
  ctx.fillRect(3, 4, 6, 40);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  return new THREE.Mesh(geo, mat);
}

function addStartGridBoxes(group, track) {
  const boxMat = new THREE.MeshBasicMaterial({ color: RRT4_PALETTE.IVORY });
  const barGeo = new THREE.PlaneGeometry(2.1, 0.22);
  const sideGeo = new THREE.PlaneGeometry(0.2, 1.8);

  for (let slot = 0; slot < 6; slot++) {
    const startS = track.length - 16 - slot * 8.5;
    const startD = slot % 2 === 0 ? -2.4 : 2.4;
    const s = sampleTrackAtS(track, startS);
    const yaw = Math.atan2(s.tangent.x, -s.tangent.z);

    const box = new THREE.Group();
    box.position.set(
      s.position.x + s.right.x * startD,
      s.position.y + 0.028,
      s.position.z + s.right.z * startD,
    );
    box.rotation.order = "YXZ";
    box.rotation.y = -yaw;
    box.rotation.x = -Math.PI / 2;

    const front = new THREE.Mesh(barGeo, boxMat);
    front.position.set(0, 1.6, 0);
    const left = new THREE.Mesh(sideGeo, boxMat);
    left.position.set(-0.95, 0.8, 0);
    const right = new THREE.Mesh(sideGeo, boxMat);
    right.position.set(0.95, 0.8, 0);
    box.add(front, left, right);
    group.add(box);
  }
}

export function addTrackSurfaceRibbons(group, track, quality = {}) {
  const useEnvNormals = Boolean(quality.envNormalMaps);
  const aniso = quality.anisotropy ?? 4;
  const art = getCircuitArt(track.id);
  const isWet = Boolean(getTrackTheme(track.id).wet);
  const asphaltMaps = createAsphaltMaps(isWet);
  const asphaltMicroNormal = createAsphaltMicroNormalMap(128);
  asphaltMicroNormal.anisotropy = aniso;
  asphaltMaps.map.anisotropy = aniso;
  asphaltMaps.roughnessMap.anisotropy = aniso;
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltMaps.map,
    color: isWet ? new THREE.Color(art.asphalt).multiplyScalar(0.84) : art.asphalt,
    roughnessMap: asphaltMaps.roughnessMap,
    normalMap: asphaltMicroNormal,
    normalScale: new THREE.Vector2(isWet ? 0.16 : 0.3, isWet ? 0.16 : 0.3),
    roughness: isWet ? 0.92 : 0.99,
    metalness: isWet ? 0.16 : 0.01,
    envMapIntensity: isWet ? 1.25 : 1.0,
  });
  const asphalt = new THREE.Mesh(
    buildRibbonGeometry(
      track.samples,
      (s) => -s.width * 0.5,
      (s) => s.width * 0.5,
      0.01,
      1,
      0.06,
    ),
    asphaltMat,
  );
  asphalt.receiveShadow = true;
  group.add(asphalt, createRubberLine(track.samples));

  const kerbMaps = createKerbTexture(art.kerb);
  kerbMaps.map.anisotropy = aniso;
  const kerbMat = new THREE.MeshStandardMaterial({
    map: kerbMaps.map,
    ...(useEnvNormals
      ? { normalMap: kerbMaps.normalMap, normalScale: new THREE.Vector2(0.55, 0.55) }
      : {}),
    roughness: isWet ? 0.42 : 0.58,
    metalness: isWet ? 0.08 : 0.06,
    envMapIntensity: isWet ? 0.95 : 0.72,
  });
  const kerbLeftGeo = buildBeveledKerbGeometry(track.samples, -1);
  const kerbRightGeo = buildBeveledKerbGeometry(track.samples, 1);
  if (kerbLeftGeo) {
    const mesh = new THREE.Mesh(kerbLeftGeo, kerbMat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (kerbRightGeo) {
    const mesh = new THREE.Mesh(kerbRightGeo, kerbMat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const clipStrip = createClipZoneStrips(track.samples);
  if (clipStrip) group.add(clipStrip);

  const runoffMaps = createRunoffTexture(art);
  const runoffMat = new THREE.MeshStandardMaterial({
    map: runoffMaps.map,
    ...(useEnvNormals
      ? { normalMap: runoffMaps.normalMap, normalScale: new THREE.Vector2(0.14, 0.14) }
      : {}),
    roughness: isWet ? 0.8 : 0.9,
    metalness: isWet ? 0.03 : 0,
  });
  const runoffL = new THREE.Mesh(
    buildRibbonGeometry(
      track.samples,
      (s) => -(s.width * 0.5 + 1.4 + s.runoffLeft),
      (s) => -s.width * 0.5,
      -0.01,
      1,
      0.16,
    ),
    runoffMat,
  );
  const runoffR = new THREE.Mesh(
    buildRibbonGeometry(
      track.samples,
      (s) => s.width * 0.5,
      (s) => s.width * 0.5 + 1.4 + s.runoffRight,
      -0.01,
      1,
      0.16,
    ),
    runoffMat,
  );
  runoffL.receiveShadow = true;
  runoffR.receiveShadow = true;
  group.add(runoffL, runoffR);

  const barrierMaps = createBarrierTexture(art);
  const barrierMat = new THREE.MeshStandardMaterial({
    map: barrierMaps.map,
    ...(useEnvNormals
      ? { normalMap: barrierMaps.normalMap, normalScale: new THREE.Vector2(0.65, 0.65) }
      : {}),
    roughness: 0.82,
    metalness: 0.045,
    side: THREE.FrontSide,
  });
  group.add(
    new THREE.Mesh(buildWallGeometry(track.samples, -1, 1.2), barrierMat),
    new THREE.Mesh(buildWallGeometry(track.samples, 1, 1.2), barrierMat),
  );

  const startStripe = sampleTrackAtS(track, 0);
  const stripeYaw = Math.atan2(startStripe.tangent.x, -startStripe.tangent.z);
  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(startStripe.width, 2.2),
    new THREE.MeshBasicMaterial({ map: createCheckeredTexture() }),
  );
  finishLine.position.set(
    startStripe.position.x,
    startStripe.position.y + 0.03,
    startStripe.position.z,
  );
  finishLine.rotation.order = "YXZ";
  finishLine.rotation.y = -stripeYaw;
  finishLine.rotation.x = -Math.PI / 2;
  group.add(finishLine);

  addStartGridBoxes(group, track);
}
