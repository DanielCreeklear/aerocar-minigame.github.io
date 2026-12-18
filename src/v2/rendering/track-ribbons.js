import * as THREE from "three";
import { RRT4_PALETTE } from "../config/palette.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

function createAsphaltTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#2b2c33";
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4000; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const shade = (i % 3 === 0 ? 52 : 34) + (i % 7);
    ctx.fillStyle = `rgb(${shade}, ${shade + 1}, ${shade + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = "#f3eedc";
  ctx.fillRect(6, 0, 6, 256);
  ctx.fillRect(244, 0, 6, 256);

  ctx.fillStyle = "rgba(243, 238, 220, 0.25)";
  for (let y = 0; y < 256; y += 64) {
    ctx.fillRect(126, y, 4, 30);
  }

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

function buildWallGeometry(samples, sideSign, height = 1.15) {
  const n = samples.length;
  const positions = [];
  const indices = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const half = s.width * 0.5;
    const offset = sideSign < 0 ? -(half + 1.4 + s.runoffLeft) : half + 1.4 + s.runoffRight;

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

    if (i < n) {
      const base = i * 2;
      if (sideSign < 0) indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      else indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function addTrackSurfaceRibbons(group, track) {
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: createAsphaltTexture(),
    roughness: 0.84,
    metalness: 0.05,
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

  const runoffMat = new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.RUNOFF, roughness: 0.95 });
  const runoffL = new THREE.Mesh(
    buildRibbonGeometry(
      track.samples,
      (s) => -(s.width * 0.5 + 1.4 + s.runoffLeft),
      (s) => -s.width * 0.5,
      -0.01,
    ),
    runoffMat,
  );
  const runoffR = new THREE.Mesh(
    buildRibbonGeometry(
      track.samples,
      (s) => s.width * 0.5,
      (s) => s.width * 0.5 + 1.4 + s.runoffRight,
      -0.01,
    ),
    runoffMat,
  );
  runoffL.receiveShadow = true;
  runoffR.receiveShadow = true;
  group.add(runoffL, runoffR);

  const barrierMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.IVORY,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  group.add(
    new THREE.Mesh(buildWallGeometry(track.samples, -1, 1.15), barrierMat),
    new THREE.Mesh(buildWallGeometry(track.samples, 1, 1.15), barrierMat),
  );

  const startStripe = sampleTrackAtS(track, 0);
  const stripeYaw = Math.atan2(startStripe.tangent.x, -startStripe.tangent.z);
  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(startStripe.width, 1.8),
    new THREE.MeshBasicMaterial({ color: RRT4_PALETTE.GOLD }),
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
}
