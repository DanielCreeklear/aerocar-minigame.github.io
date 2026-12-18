import * as THREE from "three";
import { RRT4_PALETTE } from "../config/palette.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

function createAsphaltTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#292e38";
  ctx.fillRect(0, 0, 256, 256);

  const rubberLeft = ctx.createLinearGradient(50, 0, 108, 0);
  rubberLeft.addColorStop(0, "rgba(15, 18, 25, 0)");
  rubberLeft.addColorStop(0.5, "rgba(15, 18, 25, 0.24)");
  rubberLeft.addColorStop(1, "rgba(15, 18, 25, 0)");
  ctx.fillStyle = rubberLeft;
  ctx.fillRect(50, 0, 58, 256);

  const rubberRight = ctx.createLinearGradient(148, 0, 206, 0);
  rubberRight.addColorStop(0, "rgba(15, 18, 25, 0)");
  rubberRight.addColorStop(0.5, "rgba(15, 18, 25, 0.24)");
  rubberRight.addColorStop(1, "rgba(15, 18, 25, 0)");
  ctx.fillStyle = rubberRight;
  ctx.fillRect(148, 0, 58, 256);

  // Stochastic mineral aggregate grain instead of synthetic modulo tiling
  let seed = 4099;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const shade = 34 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 11})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // Subtle dashed centerline for peripheral speed perception + crisp ivory edge lines
  ctx.fillStyle = "rgba(140, 152, 174, 0.24)";
  ctx.fillRect(126, 20, 4, 72);
  ctx.fillRect(126, 148, 4, 72);

  ctx.fillStyle = "#f4efe0";
  ctx.fillRect(5, 0, 6, 256);
  ctx.fillRect(245, 0, 6, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createKerbTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#e52222";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "#f3eedc";
  ctx.fillRect(0, 64, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  return tex;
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
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

function createGravelTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#525866";
  ctx.fillRect(0, 0, 256, 256);

  // Cool coastal concrete / crushed-basalt runoff apron (distinct from warm muddy gravel)
  let seed = 8821;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 4200; i++) {
    const shade = 72 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 12})`;
    ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }

  ctx.fillStyle = "rgba(28, 32, 42, 0.24)";
  ctx.fillRect(0, 127, 256, 2);
  ctx.fillRect(127, 0, 2, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createBarrierTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");

  const sponsors = [
    { label: "SECTOR 26", bg: "#25252b", fg: "#ffb808", bar: "#e52222" },
    { label: "STRADA", bg: "#cfc9b8", fg: "#1d1e24", bar: "#ffb808" },
    { label: "VECTOR", bg: "#204080", fg: "#f3eedc", bar: "#e52222" },
    { label: "SOLARE", bg: "#e6a808", fg: "#1d1e24", bar: "#e52222" },
    { label: "ARDENT", bg: "#25252b", fg: "#ed8956", bar: "#f3eedc" },
    { label: "KAIRO", bg: "#17675e", fg: "#f3eedc", bar: "#ffb808" },
  ];

  const blockW = canvas.width / sponsors.length;
  ctx.font = "italic 700 24px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < sponsors.length; i++) {
    const sp = sponsors[i];
    const x = i * blockW;
    ctx.fillStyle = sp.bg;
    ctx.fillRect(x, 0, blockW, 64);
    // Steel guardrail top cap & dark seam divider
    ctx.fillStyle = "#181920";
    ctx.fillRect(x, 0, blockW, 12);
    ctx.fillStyle = sp.bar;
    ctx.fillRect(x, 12, blockW, 5);
    ctx.fillStyle = "#18181d";
    ctx.fillRect(x, 54, blockW, 10);
    ctx.fillRect(x, 0, 4, 64);
    ctx.fillStyle = sp.fg;
    ctx.fillText(sp.label, x + blockW * 0.5, 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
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
    const leftD = getLeftOffset(sample);
    const rightD = getRightOffset(sample);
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

function buildWallGeometry(samples, sideSign, height = 1.2) {
  const n = samples.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const half = s.width * 0.5;
    const offset = sideSign < 0 ? -(half + 1.4 + s.runoffLeft) : half + 1.4 + s.runoffRight;
    const uCoord = (sideSign > 0 ? -1 : 1) * i * (samples[1].s - samples[0].s) * 0.015;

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
      const base = i * 2;
      if (sideSign < 0) indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      else indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addStartGridBoxes(group, track) {
  const boxMat = new THREE.MeshBasicMaterial({ color: RRT4_PALETTE.IVORY });
  const barGeo = new THREE.PlaneGeometry(2.1, 0.22);
  const sideGeo = new THREE.PlaneGeometry(0.2, 1.8);

  for (let slot = 0; slot < 6; slot++) {
    const startS = track.length - 18 - slot * 9;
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

export function addTrackSurfaceRibbons(group, track) {
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: createAsphaltTexture(),
    roughness: 0.84,
    metalness: 0.06,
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
  group.add(asphalt);

  const kerbMat = new THREE.MeshStandardMaterial({ map: createKerbTexture(), roughness: 0.72 });
  group.add(
    new THREE.Mesh(
      buildRibbonGeometry(
        track.samples,
        (s) => -(s.width * 0.5 + s.kerbLeft),
        (s) => -s.width * 0.5,
        0.025,
        1,
        0.25,
      ),
      kerbMat,
    ),
    new THREE.Mesh(
      buildRibbonGeometry(
        track.samples,
        (s) => s.width * 0.5,
        (s) => s.width * 0.5 + s.kerbRight,
        0.025,
        1,
        0.25,
      ),
      kerbMat,
    ),
  );

  const runoffMat = new THREE.MeshStandardMaterial({
    map: createGravelTexture(),
    roughness: 0.94,
  });
  const runoffL = new THREE.Mesh(
    buildRibbonGeometry(
      track.samples,
      (s) => -(s.width * 0.5 + 1.4 + s.runoffLeft),
      (s) => -s.width * 0.5,
      -0.01,
      1.5,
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
      1.5,
      0.16,
    ),
    runoffMat,
  );
  runoffL.receiveShadow = true;
  runoffR.receiveShadow = true;
  group.add(runoffL, runoffR);

  const barrierMat = new THREE.MeshStandardMaterial({
    map: createBarrierTexture(),
    roughness: 0.52,
    metalness: 0.15,
    side: THREE.DoubleSide,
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
