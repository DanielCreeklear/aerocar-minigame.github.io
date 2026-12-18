import * as THREE from "three";
import { RRT4_PALETTE } from "../config/palette.js";
import { sampleTrackAtS } from "../tracks/geometry.js";
import { addTrackSurfaceRibbons } from "./track-ribbons.js";

function createCanvasLabelTexture(
  label,
  fgColor = "#f3eedc",
  barColor = "#ffb900",
  fontSize = 34,
  width = 128,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#25252b";
  ctx.fillRect(0, 0, width, 64);
  if (barColor) {
    ctx.fillStyle = barColor;
    ctx.fillRect(0, 0, width, 10);
  }
  ctx.fillStyle = fgColor;
  ctx.font = `italic 700 ${fontSize}px 'Barlow Condensed', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, width * 0.5, barColor ? 38 : 34);
  return new THREE.CanvasTexture(canvas);
}

function addInstancedCollection(group, geometry, material, transforms) {
  if (transforms.length === 0) return;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  group.add(mesh);
}

function addStartGantryAndGrandstand(group, track) {
  const start = sampleTrackAtS(track, 0);
  const yaw = Math.atan2(start.tangent.x, -start.tangent.z);
  const gantry = new THREE.Group();
  gantry.position.set(start.position.x, start.position.y, start.position.z);
  gantry.rotation.y = -yaw;

  const darkMat = new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.GRAPHITE, roughness: 0.6 });
  const goldMat = new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.GOLD, roughness: 0.35 });

  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.5, 0.8), darkMat);
  pillarL.position.set(-8.2, 2.75, 0);
  const pillarR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.5, 0.8), darkMat);
  pillarR.position.set(8.2, 2.75, 0);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(17.2, 1.1, 1.0), darkMat);
  beam.position.set(0, 5.2, 0);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.25, 1.1), goldMat);
  trim.position.set(0, 5.8, 0);
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(8.5, 1.05),
    new THREE.MeshBasicMaterial({
      map: createCanvasLabelTexture("SECTOR 26 · AURORA", "#ffb808", "#e52222", 38, 512),
    }),
  );
  banner.position.set(0, 5.42, 0.53);
  gantry.add(pillarL, pillarR, beam, trim, banner);

  const startLights = [];
  for (let i = -2; i <= 2; i++) {
    const bulbMat = new THREE.MeshStandardMaterial({
      color: RRT4_PALETTE.RACING_RED,
      emissive: 0xe52222,
      emissiveIntensity: 0.15,
    });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.15), bulbMat);
    bulb.position.set(i * 1.0, 4.9, 0.52);
    gantry.add(bulb);
    startLights.push(bulbMat);
  }
  group.add(gantry);

  const standMat = new THREE.MeshStandardMaterial({ color: 0x333540, roughness: 0.78 });
  const tierSeatMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.RACING_RED,
    roughness: 0.68,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.IVORY, roughness: 0.45 });
  for (const offsetS of [-45, 35, 115]) {
    const s = sampleTrackAtS(track, offsetS);
    const syaw = Math.atan2(s.tangent.x, -s.tangent.z);
    const stand = new THREE.Group();
    stand.position.set(s.position.x - s.right.x * 19, s.position.y, s.position.z - s.right.z * 19);
    stand.rotation.y = -syaw;

    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(10, 1.5, 54), darkMat);
    baseWall.position.set(0, 0.75, 0);
    stand.add(baseWall);

    for (let t = 0; t < 4; t++) {
      const tier = new THREE.Mesh(
        new THREE.BoxGeometry(2.3, 1.1 + t * 1.1, 52),
        t % 2 === 0 ? standMat : tierSeatMat,
      );
      tier.position.set(3.2 - t * 2.1, 1.5 + t * 0.55, 0);
      stand.add(tier);
    }

    const roof = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.35, 54), roofMat);
    roof.position.set(0.8, 7.6, 0);
    roof.rotation.z = -0.14;
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.8, 0.4), darkMat);
    postL.position.set(-4.2, 4.0, -24);
    const postR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.8, 0.4), darkMat);
    postR.position.set(-4.2, 4.0, 24);
    stand.add(roof, postL, postR);
    group.add(stand);
  }

  return startLights;
}

function addBridgeAndTunnelStructures(group, track) {
  const pylonTransforms = [];
  const archTransforms = [];
  const cableTransforms = [];
  const wallTransforms = [];
  const ceilingTransforms = [];
  const stripTransforms = [];

  for (let i = 0; i < track.samples.length; i++) {
    const s = track.samples[i];
    const syaw = Math.atan2(s.tangent.x, -s.tangent.z);
    if (s.surface === "bridge" && i % 14 === 0) {
      pylonTransforms.push(
        {
          x: s.position.x - s.right.x * 9.5,
          y: s.position.y - 8,
          z: s.position.z - s.right.z * 9.5,
          ry: -syaw,
        },
        {
          x: s.position.x + s.right.x * 9.5,
          y: s.position.y - 8,
          z: s.position.z + s.right.z * 9.5,
          ry: -syaw,
        },
      );
      if (i % 28 === 0) {
        archTransforms.push({ x: s.position.x, y: s.position.y + 6.5, z: s.position.z, ry: -syaw });
        for (const side of [-1, 1]) {
          for (const dir of [-1, 1]) {
            cableTransforms.push({
              x: s.position.x + s.right.x * (side * 9.3) + s.tangent.x * (dir * 3.8),
              y: s.position.y + 3.6,
              z: s.position.z + s.right.z * (side * 9.3) + s.tangent.z * (dir * 3.8),
              rx: dir * 0.65,
              ry: -syaw,
            });
          }
        }
      }
    } else if (s.surface === "tunnel" && i % 3 === 0) {
      wallTransforms.push(
        {
          x: s.position.x - s.right.x * 10.5,
          y: s.position.y + 2.75,
          z: s.position.z - s.right.z * 10.5,
          ry: -syaw,
        },
        {
          x: s.position.x + s.right.x * 10.5,
          y: s.position.y + 2.75,
          z: s.position.z + s.right.z * 10.5,
          ry: -syaw,
        },
      );
      ceilingTransforms.push({
        x: s.position.x,
        y: s.position.y + 5.5,
        z: s.position.z,
        ry: -syaw,
      });
      if (i % 6 === 0)
        stripTransforms.push({
          x: s.position.x,
          y: s.position.y + 5.05,
          z: s.position.z,
          ry: -syaw,
        });
    }
  }

  const steelMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.DEEP_BLUE,
    roughness: 0.45,
    metalness: 0.5,
  });
  const archMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.GOLD,
    roughness: 0.35,
    metalness: 0.4,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.IVORY,
    roughness: 0.4,
    metalness: 0.65,
  });
  const tunnelMat = new THREE.MeshStandardMaterial({ color: 0x1d1e24, roughness: 0.8 });
  const stripMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.SUNSET_ORANGE,
    emissive: RRT4_PALETTE.SUNSET_ORANGE,
    emissiveIntensity: 1.4,
  });

  addInstancedCollection(group, new THREE.BoxGeometry(1.4, 18, 1.4), steelMat, pylonTransforms);
  addInstancedCollection(group, new THREE.BoxGeometry(20.5, 0.7, 1.1), archMat, archTransforms);
  addInstancedCollection(
    group,
    new THREE.CylinderGeometry(0.08, 0.08, 9.8, 6),
    cableMat,
    cableTransforms,
  );
  addInstancedCollection(group, new THREE.BoxGeometry(0.8, 5.5, 6.2), tunnelMat, wallTransforms);
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(21.8, 0.8, 6.2),
    tunnelMat,
    ceilingTransforms,
  );
  addInstancedCollection(group, new THREE.BoxGeometry(4.5, 0.12, 0.4), stripMat, stripTransforms);
}

function findBrakingApexes(samples) {
  const apexes = [];
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const curr = samples[i];
    const next = samples[(i + 1) % samples.length];
    const absC = Math.abs(curr.curvature);
    if (absC > 0.0085 && absC >= Math.abs(prev.curvature) && absC >= Math.abs(next.curvature)) {
      const lastS = apexes[apexes.length - 1];
      if (lastS === undefined || curr.s - lastS > 240) apexes.push(curr.s);
    }
  }
  return apexes;
}

function addTracksideFurniture(group, track) {
  const postTransforms = [];
  const chevronR = [];
  const chevronL = [];

  for (let i = 0; i < track.samples.length; i++) {
    const s = track.samples[i];
    const yaw = Math.atan2(s.tangent.x, -s.tangent.z);
    if (i % 12 === 0) {
      for (const side of [-1, 1]) {
        const offset =
          side < 0
            ? -(s.width * 0.5 + 1.4 + s.runoffLeft + 0.6)
            : s.width * 0.5 + 1.4 + s.runoffRight + 0.6;
        postTransforms.push({
          x: s.position.x + s.right.x * offset,
          y: s.position.y + 1.6,
          z: s.position.z + s.right.z * offset,
          ry: -yaw,
        });
      }
    }
    if (i % 9 === 0 && Math.abs(s.curvature) >= 0.009) {
      const outer = s.curvature > 0 ? -1 : 1;
      const offset =
        outer < 0
          ? -(s.width * 0.5 + 1.4 + s.runoffLeft + 0.35)
          : s.width * 0.5 + 1.4 + s.runoffRight + 0.35;
      const entry = {
        x: s.position.x + s.right.x * offset,
        y: s.position.y + 1.55,
        z: s.position.z + s.right.z * offset,
        ry: -yaw,
      };
      if (s.curvature > 0) chevronR.push(entry);
      else chevronL.push(entry);
    }
  }

  addInstancedCollection(
    group,
    new THREE.BoxGeometry(0.22, 3.2, 0.22),
    new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.GRAPHITE, roughness: 0.5 }),
    postTransforms,
  );

  const boardGeo = new THREE.BoxGeometry(2.0, 1.0, 0.15);
  const boardMats = {
    150: new THREE.MeshBasicMaterial({ map: createCanvasLabelTexture("150") }),
    100: new THREE.MeshBasicMaterial({ map: createCanvasLabelTexture("100") }),
    50: new THREE.MeshBasicMaterial({ map: createCanvasLabelTexture("50") }),
  };

  const skidTransforms = [];
  for (const apexS of findBrakingApexes(track.samples)) {
    const entrySide = sampleTrackAtS(track, apexS).curvature >= 0 ? -1 : 1;
    for (const dist of [150, 100, 50]) {
      const s = sampleTrackAtS(track, apexS - dist);
      const board = new THREE.Mesh(boardGeo, boardMats[dist]);
      const sideOffset = entrySide * (s.width * 0.5 + 1.4 + s.runoffRight + 0.5);
      board.position.set(
        s.position.x + s.right.x * sideOffset,
        s.position.y + 1.8,
        s.position.z + s.right.z * sideOffset,
      );
      board.rotation.y = -Math.atan2(s.tangent.x, -s.tangent.z);
      group.add(board);
    }
    for (let dBack = 12; dBack <= 115; dBack += 4) {
      const s = sampleTrackAtS(track, apexS - dBack);
      const yaw = Math.atan2(s.tangent.x, -s.tangent.z);
      const laneOffset = entrySide * (s.width * 0.28);
      for (const tireOff of [-0.72, 0.72]) {
        skidTransforms.push({
          x: s.position.x + s.right.x * (laneOffset + tireOff),
          y: s.position.y + 0.025,
          z: s.position.z + s.right.z * (laneOffset + tireOff),
          rx: -Math.PI / 2,
          ry: -yaw,
        });
      }
    }
  }

  addInstancedCollection(
    group,
    new THREE.PlaneGeometry(0.28, 3.6),
    new THREE.MeshBasicMaterial({
      color: 0x121318,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
    skidTransforms,
  );
  const chevronGeo = new THREE.BoxGeometry(2.2, 0.95, 0.14);
  addInstancedCollection(
    group,
    chevronGeo,
    new THREE.MeshBasicMaterial({ map: createCanvasLabelTexture(">>>", "#ffb900", null, 46) }),
    chevronR,
  );
  addInstancedCollection(
    group,
    chevronGeo,
    new THREE.MeshBasicMaterial({ map: createCanvasLabelTexture("<<<", "#ffb900", null, 46) }),
    chevronL,
  );
}

export function createCircuitMesh(track) {
  const group = new THREE.Group();
  group.name = "CircuitAurora";

  addTrackSurfaceRibbons(group, track);
  const startLights = addStartGantryAndGrandstand(group, track);
  addBridgeAndTunnelStructures(group, track);
  addTracksideFurniture(group, track);

  return { group, startLights };
}
