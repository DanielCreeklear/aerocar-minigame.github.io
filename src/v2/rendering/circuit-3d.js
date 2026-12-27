import * as THREE from "three";
import { getCircuitArt, POENTE_MATERIALS } from "./circuit-art.js";
import { addTrackAds, isNearTrackAd } from "./track-ads.js";
import { RRT4_PALETTE } from "../config/palette.js";
import { classifyLateralSurface, sampleTrackAtS } from "../tracks/geometry.js";
import { freezeStaticTransforms, mergeStaticMeshesByMaterial } from "./mesh-optimizer.js";
import { addTrackSurfaceRibbons } from "./track-ribbons.js";
import { addPoenteArchitecture } from "./poente-architecture.js";
import { addTrackLandmark } from "./track-landmark.js";
import { createArchitecturalNormalMap, createTunnelMaps } from "./procedural-maps.js";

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
  ctx.fillText(label, width * 0.5, barColor ? 38 : 34, width - 12);
  return new THREE.CanvasTexture(canvas);
}

function addInstancedCollection(group, geometry, material, transforms) {
  if (transforms.length === 0) return;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  const dummy = new THREE.Object3D();
  dummy.rotation.order = "YXZ";
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    dummy.scale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  group.add(mesh);
}

function createCrowdTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#262934";
  ctx.fillRect(0, 0, 256, 128);

  const colors = ["#e52222", "#ffb808", "#f3eedc", "#3b65b0", "#ed8956", "#3d4252"];
  let seed = 5501;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const faces = ["#bc7d58", "#714b40", "#e9b383"];
  for (let row = 8; row < 124; row += 10) {
    ctx.fillStyle = "#454552";
    ctx.fillRect(0, row + 5, 256, 3);
    for (let col = 4; col < 252; col += 6) {
      if (col % 64 < 9 || rand() < 0.08) continue;
      const block = Math.floor(col / 64);
      const y = row - Math.floor(rand() * 3);
      ctx.fillStyle = colors[rand() < 0.5 ? block : Math.floor(rand() * colors.length)];
      ctx.fillRect(col, y, 5, 6);
      if (rand() < 0.22) ctx.fillRect(col - 1, y - 3, 1, 6);
      ctx.fillStyle = faces[Math.floor(rand() * faces.length)];
      ctx.fillRect(col + 1, y - 3, 3, 3);
      ctx.fillStyle = "#171824";
      ctx.fillRect(col + 1, y - 4, 3, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createArchitecturalPanelTexture(baseHex, accentHex = "#ffb900", repeatX = 2) {
  const w = 128;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Clean modular industrial cladding panels
  for (let y = 0; y < h; y += 32) {
    ctx.fillStyle = "rgba(8, 10, 16, 0.28)";
    ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fillRect(0, y + 2, w, 1);
  }
  for (let x = 0; x < w; x += 32) {
    ctx.fillStyle = "rgba(8, 10, 16, 0.34)";
    ctx.fillRect(x, 0, 2, h);
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    ctx.fillRect(x + 2, 0, 1, h);
  }

  // Subtle RRT4 accent trim band
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 14, w, 5);

  // Baked vertical Ambient Occlusion (top lip overhang + ground contact)
  const aoTop = ctx.createLinearGradient(0, 0, 0, 26);
  aoTop.addColorStop(0, "rgba(8, 10, 16, 0.5)");
  aoTop.addColorStop(1, "rgba(8, 10, 16, 0)");
  ctx.fillStyle = aoTop;
  ctx.fillRect(0, 0, w, 26);

  const aoBot = ctx.createLinearGradient(0, h, 0, h - 32);
  aoBot.addColorStop(0, "rgba(8, 10, 16, 0.62)");
  aoBot.addColorStop(1, "rgba(8, 10, 16, 0)");
  ctx.fillStyle = aoBot;
  ctx.fillRect(0, h - 32, w, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, 1);
  tex.anisotropy = 4;
  return tex;
}

function createGarageDoorTexture() {
  const w = 128;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // Warm illuminated interior glow spilling inside open RRT4 pit bay
  const bayGrad = ctx.createLinearGradient(0, 0, 0, h);
  bayGrad.addColorStop(0, "#191c26");
  bayGrad.addColorStop(0.28, "#252936");
  bayGrad.addColorStop(0.45, "#4d3524");
  bayGrad.addColorStop(0.82, "#d88a3e");
  bayGrad.addColorStop(1, "#ffbe68");
  ctx.fillStyle = bayGrad;
  ctx.fillRect(0, 0, w, h);

  // Horizontal roll-up shutter slats across top half
  for (let y = 0; y < 58; y += 6) {
    ctx.fillStyle = "rgba(10, 12, 18, 0.55)";
    ctx.fillRect(0, y, w, 2);
  }
  // Overhead pit bay light strip
  ctx.fillStyle = "#ffe6a8";
  ctx.fillRect(16, 60, w - 32, 6);

  // Dark frame jambs & contact AO
  ctx.fillStyle = "#14161e";
  ctx.fillRect(0, 0, 8, h);
  ctx.fillRect(w - 8, 0, 8, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createControlTowerTexture() {
  const w = 128;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#2b303e";
  ctx.fillRect(0, 0, w, h);

  // Structural concrete ribs
  for (let y = 0; y < h; y += 32) {
    ctx.fillStyle = "rgba(10, 12, 18, 0.42)";
    ctx.fillRect(0, y, w, 3);
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fillRect(0, y + 3, w, 2);
  }
  // Vertical amber/red motorsport stripe + slit windows
  ctx.fillStyle = "#ffb900";
  ctx.fillRect(14, 0, 8, h);
  for (let y = 24; y < h - 24; y += 44) {
    ctx.fillStyle = "#e8a85a";
    ctx.fillRect(42, y, 64, 10);
    ctx.fillStyle = "rgba(18, 22, 32, 0.55)";
    ctx.fillRect(62, y, 3, 10);
    ctx.fillRect(84, y, 3, 10);
  }

  // Base contact AO
  const ao = ctx.createLinearGradient(0, h, 0, h - 56);
  ao.addColorStop(0, "rgba(8, 10, 16, 0.72)");
  ao.addColorStop(1, "rgba(8, 10, 16, 0)");
  ctx.fillStyle = ao;
  ctx.fillRect(0, h - 56, w, 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function addStartGantryAndGrandstand(group, track, quality = {}) {
  const useEnvNormals = Boolean(quality.envNormalMaps);
  const isPoente = track.id === "aurora-prototype";
  const start = sampleTrackAtS(track, 0);
  const yaw = Math.atan2(start.tangent.x, -start.tangent.z);
  const gantry = new THREE.Group();
  gantry.position.set(start.position.x, start.position.y, start.position.z);
  gantry.rotation.y = -yaw;

  const darkMat = new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.GRAPHITE, roughness: 0.6 });
  const gantryArt = getCircuitArt(track.id).gantry;
  const gantryHex = `#${gantryArt.frame.toString(16).padStart(6, "0")}`;
  const trimHex = `#${gantryArt.trim.toString(16).padStart(6, "0")}`;
  const archNormalMap = useEnvNormals ? createArchitecturalNormalMap(64, 2, 1) : null;
  const frameMat = new THREE.MeshStandardMaterial({
    map: createArchitecturalPanelTexture(gantryHex, trimHex, 2),
    ...(archNormalMap ? { normalMap: archNormalMap, normalScale: new THREE.Vector2(0.55, 0.55) } : {}),
    roughness: 0.68,
    metalness: 0.16,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: gantryArt.trim, roughness: 0.61 });

  const wallL = start.width * 0.5 + 1.4 + start.runoffLeft;
  const wallR = start.width * 0.5 + 1.4 + start.runoffRight;
  const spanHalf = Math.max(wallL, wallR) + 0.95;
  const fullSpan = spanHalf * 2;
  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 6.2, gantryArt.depth), frameMat);
  pillarL.position.set(-spanHalf, 3.1, 0);
  pillarL.castShadow = true;
  const pillarR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 6.2, gantryArt.depth), frameMat);
  pillarR.position.set(spanHalf, 3.1, 0);
  pillarR.castShadow = true;
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(fullSpan + 1.0, 1.05, gantryArt.depth),
    frameMat,
  );
  beam.position.set(0, 5.4, 0);
  beam.castShadow = true;
  const gantryShadowStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(fullSpan, gantryArt.depth + 3.2),
    new THREE.MeshBasicMaterial({
      color: 0x060810,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
  );
  gantryShadowStrip.rotation.x = -Math.PI / 2;
  gantryShadowStrip.position.set(0, 0.036, 0);
  gantry.add(gantryShadowStrip);
  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(fullSpan + 1.2, 0.16, gantryArt.depth + 0.1),
    trimMat,
  );
  trim.position.set(0, 6.02, 0);
  const bannerText = `SECTOR 26 · ${(track.name || "AURORA").toUpperCase()}`;
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.min(11.5, fullSpan * 0.48), 1.1),
    new THREE.MeshBasicMaterial({
      map: createCanvasLabelTexture(
        isPoente ? "AUTÓDROMO DO POENTE" : bannerText,
        isPoente ? "#f3eedc" : "#ffb808",
        isPoente ? trimHex : "#e52222",
        34,
        512,
      ),
    }),
  );
  banner.position.set(0, 5.55, gantryArt.depth * 0.5 + 0.06);
  gantry.add(pillarL, pillarR, beam, trim, banner);
  if (gantryArt.braced) {
    for (const side of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.19, 2.05, 0.3), trimMat);
      brace.position.set(side * (spanHalf - 0.63), 4.37, 0);
      brace.rotation.z = -side * 0.72;
      gantry.add(brace);
    }
  }

  const startLights = [];
  const podHousing = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.48, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x111319, roughness: 0.48, metalness: 0.25 }),
  );
  podHousing.position.set(0, 4.45, 0.62);
  gantry.add(podHousing);
  const bezelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 16);
  bezelGeo.rotateX(Math.PI / 2);
  const lensGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.16, 16);
  lensGeo.rotateX(Math.PI / 2);
  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x2a2f3a,
    roughness: 0.4,
    metalness: 0.6,
  });
  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = 64;
  haloCanvas.height = 64;
  const hCtx = haloCanvas.getContext("2d");
  const hGrad = hCtx.createRadialGradient(32, 32, 2, 32, 32, 31);
  hGrad.addColorStop(0, "rgba(255,255,255,0.92)");
  hGrad.addColorStop(0.32, "rgba(255,255,255,0.38)");
  hGrad.addColorStop(1, "rgba(255,255,255,0)");
  hCtx.fillStyle = hGrad;
  hCtx.fillRect(0, 0, 64, 64);
  const startHaloTex = new THREE.CanvasTexture(haloCanvas);
  const haloGeo = new THREE.PlaneGeometry(1.55, 1.55);

  for (let i = -2; i <= 2; i++) {
    const bezel = new THREE.Mesh(bezelGeo, bezelMat);
    bezel.position.set(i * 1.25, 4.45, 0.8);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: RRT4_PALETTE.RACING_RED,
      emissive: 0xe52222,
      emissiveIntensity: 0.2,
    });
    const bulb = new THREE.Mesh(lensGeo, bulbMat);
    bulb.position.set(i * 1.25, 4.45, 0.83);
    const haloMat = new THREE.MeshBasicMaterial({
      map: startHaloTex,
      color: 0xff2424,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(i * 1.25, 4.45, 0.94);
    bulbMat.userData.haloMat = haloMat;
    gantry.add(bezel, bulb, halo);
    startLights.push(bulbMat);
  }
  // Secondary lower twin truss strut & vertical gold edge beacons
  const trussBar = new THREE.Mesh(new THREE.BoxGeometry(fullSpan + 0.8, 0.22, 0.35), darkMat);
  trussBar.position.set(0, 6.28, -0.35);
  const beaconL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.8, 0.28), trimMat);
  beaconL.position.set(-spanHalf + 0.42, 3.1, 0.5);
  const beaconR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.8, 0.28), trimMat);
  beaconR.position.set(spanHalf - 0.42, 3.1, 0.5);
  gantry.add(trussBar, beaconL, beaconR);
  group.add(gantry);

  // Sloped stadium grandstands with crowd texture, press glass box, and truss roof ribs
  const standMat = new THREE.MeshStandardMaterial({
    map: createArchitecturalPanelTexture("#2e3340", "#ffb900", 6),
    ...(archNormalMap ? { normalMap: archNormalMap, normalScale: new THREE.Vector2(0.5, 0.5) } : {}),
    roughness: 0.72,
  });
  const crowdMat = new THREE.MeshStandardMaterial({ map: createCrowdTexture(), roughness: 0.82 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x628ec4,
    roughness: 0.15,
    metalness: 0.7,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.IVORY, roughness: 0.45 });
  const fasciaMat = new THREE.MeshBasicMaterial({
    map: createCanvasLabelTexture(
      `${(track.name || "AURORA").toUpperCase()} · GRANDSTAND`,
      "#f3eedc",
      "#ffb808",
      24,
      512,
    ),
  });

  for (const offsetS of [-45, 35, 115]) {
    const s = sampleTrackAtS(track, offsetS);
    const sBounds = classifyLateralSurface(s, 0);
    const standDist = sBounds.wallHalfLeft + 6.5;
    const syaw = Math.atan2(s.tangent.x, -s.tangent.z);
    const stand = new THREE.Group();
    stand.position.set(
      s.position.x - s.right.x * standDist,
      s.position.y,
      s.position.z - s.right.z * standDist,
    );
    stand.rotation.y = -syaw;

    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.4, 54), standMat);
    baseWall.position.set(0.4, 0.7, 0);
    baseWall.castShadow = true;
    const slopedBowl = new THREE.Mesh(new THREE.PlaneGeometry(52, 8.6), crowdMat);
    slopedBowl.rotation.order = "YXZ";
    slopedBowl.rotation.y = Math.PI / 2;
    slopedBowl.rotation.x = -0.95;
    slopedBowl.position.set(-0.2, 3.3, 0);

    const pressBox = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.6, 48), glassMat);
    pressBox.position.set(-3.4, 6.0, 0);
    pressBox.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.28, 54), roofMat);
    roof.position.set(0.9, 7.65, 0);
    roof.rotation.z = -0.14;
    roof.castShadow = true;
    const fascia = new THREE.Mesh(new THREE.PlaneGeometry(52, 0.85), fasciaMat);
    fascia.rotation.y = Math.PI / 2;
    fascia.position.set(6.45, 6.82, 0);

    stand.add(baseWall, slopedBowl, pressBox, roof, fascia);
    for (const pz of [-24, -8, 8, 24]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.22, 0.35), darkMat);
      rib.position.set(0.8, 7.42, pz);
      rib.rotation.z = -0.14;
      const rearCol = new THREE.Mesh(new THREE.BoxGeometry(0.42, 7.4, 0.42), darkMat);
      rearCol.position.set(-4.3, 3.7, pz);
      stand.add(rib, rearCol);
    }
    group.add(stand);
  }

  if (isPoente) addPoenteArchitecture(group, track);
  else addStandardPitArchitecture(group, track, roofMat, glassMat, trimMat, archNormalMap);

  // Trackside LED Jumbotron billboard past the grandstand (strictly outside barrier wall)
  const jbS = sampleTrackAtS(track, 195);
  const jbYaw = Math.atan2(jbS.tangent.x, -jbS.tangent.z);
  const jbOff = -(jbS.width * 0.5 + 1.4 + jbS.runoffLeft + 10.2);
  const jumbotron = new THREE.Group();
  jumbotron.position.set(
    jbS.position.x + jbS.right.x * jbOff,
    jbS.position.y,
    jbS.position.z + jbS.right.z * jbOff,
  );
  jumbotron.rotation.y = -jbYaw + 0.36;

  const jbLegL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 8.2, 0.65), darkMat);
  jbLegL.position.set(-5.2, 4.1, 0);
  const jbLegR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 8.2, 0.65), darkMat);
  jbLegR.position.set(5.2, 4.1, 0);
  const jbFrame = new THREE.Mesh(new THREE.BoxGeometry(15.2, 6.6, 0.85), darkMat);
  jbFrame.position.set(0, 10.6, 0);
  const jbTrim = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.45, 0.95), trimMat);
  jbTrim.position.set(0, 14.05, 0);
  const jbTex = createJumbotronTexture(track.name || "AURORA");
  const jbScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(14.2, 5.7),
    new THREE.MeshBasicMaterial({ map: jbTex }),
  );
  jbScreen.position.set(0, 10.6, 0.45);
  const jbScreenBack = new THREE.Mesh(
    new THREE.PlaneGeometry(14.2, 5.7),
    new THREE.MeshBasicMaterial({ map: jbTex }),
  );
  jbScreenBack.rotation.y = Math.PI;
  jbScreenBack.position.set(0, 10.6, -0.45);
  jumbotron.add(jbLegL, jbLegR, jbFrame, jbTrim, jbScreen, jbScreenBack);
  group.add(jumbotron);

  return startLights;
}

function addStandardPitArchitecture(group, track, roofMat, glassMat, trimMat, archNormalMap) {
  // Opposite-side Pit Lane Garages + Race Control Tower for authentic circuit symmetry
  const pitMat = new THREE.MeshStandardMaterial({
    map: createArchitecturalPanelTexture("#363b4a", "#e52222", 6),
    ...(archNormalMap ? { normalMap: archNormalMap, normalScale: new THREE.Vector2(0.55, 0.55) } : {}),
    roughness: 0.68,
    metalness: 0.14,
  });
  const doorTex = createGarageDoorTexture();
  const doorMat = new THREE.MeshStandardMaterial({
    map: doorTex,
    emissiveMap: doorTex,
    emissive: 0xffa852,
    emissiveIntensity: 0.48,
    roughness: 0.55,
  });
  const canopyGlowMat = new THREE.MeshBasicMaterial({ color: 0xffdca0 });
  const pitFascia = new THREE.MeshBasicMaterial({
    map: createCanvasLabelTexture("PIT COMPLEX · SECTOR 26", "#ffb808", "#e52222", 26, 512),
  });
  for (const pitS of [-32, 32]) {
    const ps = sampleTrackAtS(track, pitS);
    const pBounds = classifyLateralSurface(ps, 0);
    const pitDist = pBounds.wallHalfRight + 7.2;
    const pyaw = Math.atan2(ps.tangent.x, -ps.tangent.z);
    const pit = new THREE.Group();
    pit.position.set(
      ps.position.x + ps.right.x * pitDist,
      ps.position.y,
      ps.position.z + ps.right.z * pitDist,
    );
    pit.rotation.y = -pyaw;

    const mainHall = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.6, 52), pitMat);
    mainHall.position.set(0, 2.3, 0);
    mainHall.castShadow = true;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.25, 52), roofMat);
    canopy.position.set(-4.4, 4.2, 0);
    canopy.castShadow = true;
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 49), canopyGlowMat);
    ledStrip.position.set(-5.4, 4.04, 0);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(50, 0.8), pitFascia);
    sign.rotation.y = -Math.PI / 2;
    sign.position.set(-6.52, 4.2, 0);
    pit.add(mainHall, canopy, ledStrip, sign);

    for (let bay = -20; bay <= 20; bay += 10) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.9, 6.4), doorMat);
      door.position.set(-4.3, 1.45, bay);
      pit.add(door);
    }
    group.add(pit);
  }

  // RRT4 paddock/grid parasols lined along the pit wall (strictly outside barrier envelope)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x262933, roughness: 0.55, metalness: 0.45 });
  const parasolColors = [0xe52222, 0xffb900, 0xf2eee4];
  const parasolMats = parasolColors.map(
    (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65, side: THREE.DoubleSide }),
  );
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.075, 2.9, 6);
  const coneGeo = new THREE.ConeGeometry(2.15, 0.65, 8);
  for (let i = 0; i < 6; i++) {
    const pS = -48 + i * 18;
    const ps = sampleTrackAtS(track, pS);
    const pBounds = classifyLateralSurface(ps, 0);
    const offset = pBounds.wallHalfRight + 2.6;
    const px = ps.position.x + ps.right.x * offset;
    const py = ps.position.y;
    const pz = ps.position.z + ps.right.z * offset;

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(px, py + 1.45, pz);
    pole.castShadow = true;

    const canopy = new THREE.Mesh(coneGeo, parasolMats[i % parasolMats.length]);
    canopy.position.set(px, py + 2.95, pz);
    canopy.castShadow = true;
    group.add(pole, canopy);
  }

  const tcS = sampleTrackAtS(track, 6);
  const tcBounds = classifyLateralSurface(tcS, 0);
  const tcDist = tcBounds.wallHalfRight + 6.5;
  const tcYaw = Math.atan2(tcS.tangent.x, -tcS.tangent.z);
  const tower = new THREE.Group();
  tower.position.set(
    tcS.position.x + tcS.right.x * tcDist,
    tcS.position.y,
    tcS.position.z + tcS.right.z * tcDist,
  );
  tower.rotation.y = -tcYaw;
  const towerTex = createControlTowerTexture();
  const towerMat = new THREE.MeshStandardMaterial({
    map: towerTex,
    ...(archNormalMap ? { normalMap: archNormalMap, normalScale: new THREE.Vector2(0.45, 0.45) } : {}),
    emissiveMap: towerTex,
    emissive: 0xffaa4d,
    emissiveIntensity: 0.24,
    roughness: 0.65,
    metalness: 0.16,
  });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(3.4, 13.5, 3.4), towerMat);
  shaft.position.set(0, 6.75, 0);
  shaft.castShadow = true;
  const pod = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.4, 5.6), glassMat);
  pod.position.set(0, 12.2, 0);
  pod.castShadow = true;
  const podCap = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.4, 6.0), trimMat);
  podCap.position.set(0, 13.6, 0);
  podCap.castShadow = true;
  tower.add(shaft, pod, podCap);
  group.add(tower);
}

function createJumbotronTexture(trackName) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 208;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#12151f";
  ctx.fillRect(0, 0, 512, 208);

  // Subtle LED pixel scanlines
  ctx.fillStyle = "rgba(255,255,255,0.03)";
  for (let y = 0; y < 208; y += 6) ctx.fillRect(0, y, 512, 2);

  // Header band
  ctx.fillStyle = "#ffb900";
  ctx.fillRect(0, 0, 512, 42);
  ctx.fillStyle = "#12151f";
  ctx.font = "italic 900 28px 'Barlow Condensed', sans-serif";
  ctx.fillText("SECTOR 26  //  LIVE", 18, 30);
  ctx.textAlign = "right";
  ctx.font = "700 22px 'Barlow Condensed', sans-serif";
  ctx.fillText(trackName.toUpperCase(), 494, 29);

  // Crisp mock leaderboard rows matching our 6 real teams
  const rows = [
    ["07", "RUBRA", "#e52222", "LIVE"],
    ["01", "LINHA PRATA", "#c9d2e3", "+0.18"],
    ["03", "VECTOR", "#2f6cff", "+0.42"],
    ["04", "SOLARE", "#ffb900", "+0.79"],
  ];
  ctx.textAlign = "left";
  rows.forEach(([pos, team, color, gap], idx) => {
    const y = 78 + idx * 32;
    ctx.fillStyle = idx % 2 === 0 ? "rgba(255,255,255,0.05)" : "transparent";
    ctx.fillRect(14, y - 22, 484, 28);
    ctx.fillStyle = color;
    ctx.fillRect(18, y - 18, 6, 20);
    ctx.fillStyle = "#f3eedc";
    ctx.font = "700 23px 'Barlow Condensed', sans-serif";
    ctx.fillText(pos, 34, y - 1);
    ctx.fillText(team, 82, y - 1);
    ctx.textAlign = "right";
    ctx.fillStyle = idx === 0 ? "#ffb900" : "#cfd5e2";
    ctx.fillText(gap, 488, y - 1);
    ctx.textAlign = "left";
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildContinuousTunnelShell(samples) {
  const positions = [];
  const uvs = [];
  const indices = [];
  // 7-point vaulted arch profile spanning wallL -> wallR without curve gaps
  const ARCH_SEGS = 6;
  const WALL_H = 4.0;
  const ARCH_RISE = 2.6;
  let segStart = -1;

  const emitSpan = (startIdx, endIdx) => {
    const count = endIdx - startIdx + 1;
    if (count < 2) return;
    const baseOffset = positions.length / 3;
    const ringPts = ARCH_SEGS + 3; // left foot + left knee + arch curve + right knee + right foot

    for (let k = startIdx; k <= endIdx; k++) {
      const s = samples[k];
      const { wallHalfLeft: wL, wallHalfRight: wR } = classifyLateralSurface(s, 0);
      const halfSpan = (wL + wR) * 0.5;
      const centerShift = (wR - wL) * 0.5;
      const uCoord = s.s * 0.085;
      let ptIdx = 0;

      const pushPt = (lat, up) => {
        const cx = s.position.x + s.right.x * lat + s.normal.x * up;
        const cy = s.position.y + s.right.y * lat + s.normal.y * up;
        const cz = s.position.z + s.right.z * lat + s.normal.z * up;
        positions.push(cx, cy, cz);
        uvs.push(uCoord, ptIdx / (ringPts - 1));
        ptIdx += 1;
      };

      pushPt(centerShift - halfSpan, -0.35);
      for (let a = 0; a <= ARCH_SEGS; a++) {
        const theta = Math.PI - (a / ARCH_SEGS) * Math.PI;
        pushPt(centerShift + Math.cos(theta) * halfSpan, WALL_H + Math.sin(theta) * ARCH_RISE);
      }
      pushPt(centerShift + halfSpan, -0.35);
    }

    for (let j = 0; j < count - 1; j++) {
      const r0 = baseOffset + j * ringPts;
      const r1 = r0 + ringPts;
      for (let p = 0; p < ringPts - 1; p++) {
        const a = r0 + p;
        const b = r0 + p + 1;
        const c = r1 + p;
        const d = r1 + p + 1;
        // Inward-facing winding (paired with DoubleSide for thick exterior read)
        indices.push(a, c, b, b, c, d);
      }
    }
  };

  for (let i = 0; i < samples.length; i++) {
    if (samples[i].surface === "tunnel") {
      if (segStart < 0) segStart = i;
    } else if (segStart >= 0) {
      emitSpan(segStart, i - 1);
      segStart = -1;
    }
  }
  if (segStart >= 0) emitSpan(segStart, samples.length - 1);

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBankedUndersideDeck(samples) {
  const positions = [];
  const indices = [];
  let segStart = -1;

  const emitSpan = (startIdx, endIdx) => {
    const count = endIdx - startIdx + 1;
    if (count < 2) return;
    const baseOffset = positions.length / 3;
    for (let k = startIdx; k <= endIdx; k++) {
      const s = samples[k];
      const wL = s.width * 0.5 + 1.4 + s.runoffLeft + 0.5;
      const wR = s.width * 0.5 + 1.4 + s.runoffRight + 0.5;
      // Follow exact banked normal so deck never slices through banked asphalt or runoff
      const topLift = -0.22;
      const botLift = -1.75;
      const lx = s.position.x - s.right.x * wL;
      const ly = s.position.y - s.right.y * wL;
      const lz = s.position.z - s.right.z * wL;
      const rx = s.position.x + s.right.x * wR;
      const ry = s.position.y + s.right.y * wR;
      const rz = s.position.z + s.right.z * wR;
      positions.push(
        lx + s.normal.x * topLift,
        ly + s.normal.y * topLift,
        lz + s.normal.z * topLift,
        rx + s.normal.x * topLift,
        ry + s.normal.y * topLift,
        rz + s.normal.z * topLift,
        lx + s.normal.x * botLift,
        ly + s.normal.y * botLift,
        lz + s.normal.z * botLift,
        rx + s.normal.x * botLift,
        ry + s.normal.y * botLift,
        rz + s.normal.z * botLift,
      );
    }
    for (let j = 0; j < count - 1; j++) {
      const a = baseOffset + j * 4;
      const b = a + 4;
      indices.push(a, a + 2, b, b, a + 2, b + 2);
      indices.push(a + 1, b + 1, a + 3, b + 1, b + 3, a + 3);
      indices.push(a + 2, a + 3, b + 2, b + 2, a + 3, b + 3);
    }
  };

  for (let i = 0; i < samples.length; i++) {
    if (samples[i].surface === "bridge") {
      if (segStart < 0) segStart = i;
    } else if (segStart >= 0) {
      emitSpan(segStart, i - 1);
      segStart = -1;
    }
  }
  if (segStart >= 0) emitSpan(segStart, samples.length - 1);

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildContinuousEmbankment(samples) {
  const positions = [];
  const indices = [];
  const GROUND_Y = -0.65;
  let segStart = -1;

  const emitSpan = (startIdx, endIdx) => {
    const count = endIdx - startIdx + 1;
    if (count < 2) return;
    const baseOffset = positions.length / 3;
    for (let k = startIdx; k <= endIdx; k++) {
      const s = samples[k];
      const bounds = classifyLateralSurface(s, 0);
      const wL = bounds.wallHalfLeft + 0.08;
      const wR = bounds.wallHalfRight + 0.08;
      const topY = s.position.y - 0.14;
      const botY = Math.min(topY - 0.1, GROUND_Y);

      const lx = s.position.x - s.right.x * wL;
      const lz = s.position.z - s.right.z * wL;
      const rx = s.position.x + s.right.x * wR;
      const rz = s.position.z + s.right.z * wR;
      // Slightly battered retaining wall flaring 0.65m outward at the base
      const blx = s.position.x - s.right.x * (wL + 0.65);
      const blz = s.position.z - s.right.z * (wL + 0.65);
      const brx = s.position.x + s.right.x * (wR + 0.65);
      const brz = s.position.z + s.right.z * (wR + 0.65);

      positions.push(lx, topY, lz, blx, botY, blz, rx, topY, rz, brx, botY, brz);
    }
    for (let j = 0; j < count - 1; j++) {
      const a = baseOffset + j * 4;
      const b = a + 4;
      // Left outer retaining face
      indices.push(a, a + 1, b, b, a + 1, b + 1);
      // Right outer retaining face
      indices.push(a + 2, b + 2, a + 3, b + 2, b + 3, a + 3);
    }
  };

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const isElevatedGround = s.surface !== "bridge" && s.surface !== "tunnel" && s.position.y > 0.25;
    if (isElevatedGround) {
      if (segStart < 0) segStart = i;
    } else if (segStart >= 0) {
      emitSpan(segStart, i - 1);
      segStart = -1;
    }
  }
  if (segStart >= 0) emitSpan(segStart, samples.length - 1);

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function collectTunnelSlices(track, targetStep = 11) {
  const n = track.samples.length;
  const step = n > 1 ? Math.max(0.5, track.samples[1].s - track.samples[0].s) : 2;
  const stride = Math.max(2, Math.round(targetStep / step));
  const raw = [];
  for (let i = 0; i < n; i++) {
    const s = track.samples[i];
    if (s.surface !== "tunnel") continue;
    const prevS = track.samples[(i - 1 + n) % n];
    const nextS = track.samples[(i + 1) % n];
    const isEdge = prevS.surface !== "tunnel" || nextS.surface !== "tunnel";
    if (!isEdge && i % stride !== 0) continue;
    const syaw = Math.atan2(s.tangent.x, -s.tangent.z);
    const { wallHalfLeft: wL, wallHalfRight: wR } = classifyLateralSurface(s, 0);
    const centerShift = (wR - wL) * 0.5;
    raw.push({
      s,
      syaw,
      wL,
      wR,
      cx: s.position.x + s.right.x * centerShift,
      cz: s.position.z + s.right.z * centerShift,
      spanLen: isEdge ? 8.5 : Math.max(12.2, stride * step + 1.8),
      isEdge,
    });
  }
  return raw.map((item, idx) => ({
    ...item,
    idx,
    total: raw.length,
    progress: raw.length > 1 ? idx / (raw.length - 1) : 0.5,
  }));
}

function addTunnelBaseEnvelope(slices, buttressW, deckH, targetList) {
  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen } = sl;
    for (const side of [-1, 1]) {
      const wallHalf = side < 0 ? wL : wR;
      const bOff = side * (wallHalf + buttressW * 0.5 - 0.15);
      const topY = s.position.y + 7.15;
      const botY = -0.75;
      const h = Math.max(2, topY - botY);
      targetList.push({
        x: s.position.x + s.right.x * bOff,
        y: botY + h * 0.5,
        z: s.position.z + s.right.z * bOff,
        ry: -syaw,
        sx: buttressW,
        sy: h,
        sz: spanLen,
      });
    }
    targetList.push({
      x: cx,
      y: s.position.y + 6.68 + deckH * 0.5,
      z: cz,
      ry: -syaw,
      sx: wL + wR + buttressW * 2 - 0.2,
      sy: deckH,
      sz: spanLen,
    });
  }
}

// 1. Ponte do Poente: Terraced coastal resort hotel + central observation lighthouse tower
function buildCoastalHotelTunnel(group, slices) {
  const baseList = [];
  const wallList = [];
  const glassList = [];
  const trimList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const deckH = 2.6;
  const buttressW = 7.8;
  addTunnelBaseEnvelope(slices, buttressW, deckH, baseList);

  const midIdx = Math.floor(slices.length * 0.5);
  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const deckW = wL + wR + buttressW * 2 - 0.2;
    const baseY = s.position.y + 6.68 + deckH;
    const archFactor = Math.sin(sl.progress * Math.PI); // taller in the middle like a coastal hotel
    const tiers = isEdge ? 2 : 3 + (archFactor > 0.65 ? 1 : 0);

    for (let t = 0; t < tiers; t++) {
      const tw = deckW * (0.94 - t * 0.14);
      const th = 3.2;
      const ty = baseY + t * th;
      wallList.push({ x: cx, y: ty + th * 0.5, z: cz, ry: -syaw, sx: tw, sy: th, sz: spanLen * 0.94 });
      glassList.push({
        x: cx,
        y: ty + th * 0.52,
        z: cz,
        ry: -syaw,
        sx: tw + 0.14,
        sy: 1.05,
        sz: spanLen * 0.95,
      });
      // Wide sunlit balcony overhang terrace
      trimList.push({
        x: cx,
        y: ty + th - 0.18,
        z: cz,
        ry: -syaw,
        sx: tw + 1.15,
        sy: 0.36,
        sz: spanLen + 0.25,
      });
    }

    if (idx === midIdx) {
      const topY = baseY + tiers * 3.2;
      // Central cylindrical seaside observation / lighthouse rotunda
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(5.6, 7.2, 13.5, 16),
        new THREE.MeshStandardMaterial({ color: 0xeae2cf, roughness: 0.55 }),
      );
      tower.position.set(cx, topY + 6.75, cz);
      const glassRing = new THREE.Mesh(
        new THREE.CylinderGeometry(6.1, 6.1, 2.2, 16),
        new THREE.MeshStandardMaterial({
          color: 0xffd580,
          emissive: 0xffb347,
          emissiveIntensity: 0.95,
          roughness: 0.22,
        }),
      );
      glassRing.position.set(cx, topY + 11.4, cz);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(1.4, 7.4, 2.8, 16),
        new THREE.MeshStandardMaterial({ color: 0xff7a2f, roughness: 0.42 }),
      );
      cap.position.set(cx, topY + 14.9, cz);
      group.add(tower, glassRing, cap);
    }
  }

  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x3b4354, roughness: 0.8 }), baseList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xede6d6, roughness: 0.62 }), wallList);
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({ color: 0x87b8d8, emissive: 0xffcf82, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.45 }),
    glassList,
  );
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xff8533, roughness: 0.48 }), trimList);
}

// 2. Cais do Guindaste: Industrial port cargo terminal + stacked shipping containers + gantry cranes
function buildPortTerminalTunnel(group, slices) {
  const baseList = [];
  const cRed = [];
  const cBlue = [];
  const cGold = [];
  const cDark = [];
  const craneList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const deckH = 2.8;
  const buttressW = 8.4;
  addTunnelBaseEnvelope(slices, buttressW, deckH, baseList);

  const containerPools = [cRed, cBlue, cGold, cDark];
  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const deckW = wL + wR + buttressW * 2 - 0.2;
    const deckTop = s.position.y + 6.68 + deckH;

    // Asymmetric stacked shipping container rows across the port viaduct slab
    const cols = [-0.34, -0.11, 0.12, 0.35];
    cols.forEach((latRatio, colIdx) => {
      if (isEdge && (colIdx === 1 || colIdx === 2)) return;
      const stackH = 1 + ((idx * 3 + colIdx * 5) % 3);
      for (let tier = 0; tier < stackH; tier++) {
        const pool = containerPools[(idx + colIdx * 2 + tier) % containerPools.length];
        const lat = latRatio * deckW;
        pool.push({
          x: cx + s.right.x * lat,
          y: deckTop + 1.45 + tier * 2.9,
          z: cz + s.right.z * lat,
          ry: -syaw,
          sx: 6.2,
          sy: 2.8,
          sz: Math.min(spanLen - 0.8, 10.6),
        });
      }
    });

    // Overhead yellow industrial gantry cranes straddling the cargo terminal
    if (!isEdge && idx % 3 === 1) {
      const legOff = deckW * 0.44;
      for (const side of [-1, 1]) {
        craneList.push({
          x: cx + s.right.x * (side * legOff),
          y: deckTop + 9.2,
          z: cz + s.right.z * (side * legOff),
          ry: -syaw,
          sx: 1.4,
          sy: 18.4,
          sz: 1.4,
        });
      }
      craneList.push({
        x: cx,
        y: deckTop + 18.0,
        z: cz,
        ry: -syaw,
        sx: deckW + 8.5,
        sy: 1.5,
        sz: 1.9,
      });
    }
  }

  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.86 }), baseList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xc92c2c, roughness: 0.65 }), cRed);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x26598f, roughness: 0.65 }), cBlue);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xe69f00, roughness: 0.6 }), cGold);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.72 }), cDark);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xffb900, roughness: 0.42, metalness: 0.35 }), craneList);
}

// 3. Salinas: Natural stratified desert sandstone mesa / canyon rock arch (NO building)
function buildDesertMesaTunnel(group, slices) {
  const rockDark = [];
  const rockMid = [];
  const rockLight = [];
  const mastList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const archH = Math.sin(sl.progress * Math.PI);
    const baseW = wL + wR + 22;

    // Stepped sloping canyon flanks grounded down to -0.9
    for (const side of [-1, 1]) {
      const wallHalf = side < 0 ? wL : wR;
      const tiers = 3;
      for (let t = 0; t < tiers; t++) {
        const w = 13.5 - t * 2.4 + (idx % 2) * 1.4;
        const topY = s.position.y + 4.8 + t * 3.4 + archH * 2.6;
        const botY = t === 0 ? -0.9 : s.position.y + 3.0 + (t - 1) * 3.2;
        const h = Math.max(2.5, topY - botY);
        const lat = side * (wallHalf + w * 0.5 - 0.35);
        const target = t === 0 ? rockDark : t === 1 ? rockMid : rockLight;
        target.push({
          x: s.position.x + s.right.x * lat,
          y: botY + h * 0.5,
          z: s.position.z + s.right.z * lat,
          ry: -syaw + ((idx + t) % 2 === 0 ? 0.04 : -0.04),
          sx: w,
          sy: h,
          sz: spanLen + 2.4,
        });
      }
    }

    // Stratified mesa plateau cap directly spanning the tunnel arch crown
    const strata = [
      { dy: 0, h: 3.1, wf: 1.0, pool: rockDark },
      { dy: 3.0, h: 3.6 + archH * 2.5, wf: 0.88, pool: rockMid },
      { dy: 6.4 + archH * 2.5, h: 2.8 + archH * 2.2, wf: 0.72, pool: rockLight },
    ];
    for (const st of strata) {
      if (isEdge && st.wf < 0.8) continue;
      st.pool.push({
        x: cx,
        y: s.position.y + 6.68 + st.dy + st.h * 0.5,
        z: cz,
        ry: -syaw,
        sx: baseW * st.wf + ((idx * 7) % 3) * 1.2,
        sy: st.h,
        sz: spanLen + (isEdge ? 0.4 : 2.6),
      });
    }

    // Sparse desert solar relay antenna tower perched atop the mesa center
    if (idx === Math.floor(slices.length * 0.55)) {
      const topY = s.position.y + 6.68 + 9.2 + archH * 4.7;
      mastList.push(
        { x: cx, y: topY + 6.5, z: cz, ry: -syaw, sx: 0.6, sy: 13, sz: 0.6 },
        { x: cx + s.right.x * 2.2, y: topY + 12.2, z: cz + s.right.z * 2.2, ry: -syaw, sx: 4.8, sy: 0.45, sz: 0.45 },
        { x: cx, y: topY + 13.4, z: cz, ry: -syaw, sx: 1.2, sy: 1.2, sz: 1.2 },
      );
    }
  }

  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x8f5534, roughness: 0.94 }), rockDark);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xb87648, roughness: 0.92 }), rockMid);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xd9a86c, roughness: 0.9 }), rockLight);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xe5e8ee, roughness: 0.45, metalness: 0.4 }), mastList);
}

// 4. Serra da Agulha: Dark slate mountain rock-cut gallery + mossy ridge + alpine pine trees
function buildMountainRidgeTunnel(group, slices) {
  const concreteList = [];
  const rockList = [];
  const mossList = [];
  const pineTrunkList = [];
  const pineCrownList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const deckH = 2.4;
  const buttressW = 8.8;
  addTunnelBaseEnvelope(slices, buttressW, deckH, concreteList);

  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const archH = Math.sin(sl.progress * Math.PI);
    const deckW = wL + wR + buttressW * 2;
    const ridgeBaseY = s.position.y + 6.68 + deckH;
    const ridgeH = isEdge ? 4.5 : 8.5 + archH * 10.5;

    // Rugged slate rock mass rising over the concrete gallery
    rockList.push({
      x: cx,
      y: ridgeBaseY + ridgeH * 0.5,
      z: cz,
      ry: -syaw,
      sx: deckW * (isEdge ? 0.95 : 1.06),
      sy: ridgeH,
      sz: spanLen + 1.8,
    });
    // Mossy alpine grass crest capping the mountain ridge
    const crestY = ridgeBaseY + ridgeH;
    mossList.push({
      x: cx,
      y: crestY + 1.1,
      z: cz,
      ry: -syaw,
      sx: deckW * 0.92,
      sy: 2.2,
      sz: spanLen + 1.4,
    });

    // Stylized alpine pine trees clustered along the ridge top and slopes
    if (!isEdge) {
      for (let t = 0; t < 3; t++) {
        const lat = (t - 1) * (deckW * 0.28) + ((idx + t) % 2 ? 1.8 : -1.8);
        const treeX = cx + s.right.x * lat;
        const treeZ = cz + s.right.z * lat;
        const treeY = crestY + 2.1;
        const scale = 0.85 + ((idx * 3 + t) % 3) * 0.35;
        pineTrunkList.push({
          x: treeX,
          y: treeY + 1.2 * scale,
          z: treeZ,
          ry: 0,
          sx: 0.7 * scale,
          sy: 2.4 * scale,
          sz: 0.7 * scale,
        });
        pineCrownList.push({
          x: treeX,
          y: treeY + 4.8 * scale,
          z: treeZ,
          ry: idx * 0.7 + t,
          sx: 2.6 * scale,
          sy: 6.2 * scale,
          sz: 2.6 * scale,
        });
      }
    }
  }

  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x525761, roughness: 0.88 }), concreteList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x3b3f47, roughness: 0.95 }), rockList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x3d5c3b, roughness: 0.92 }), mossList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x4d3a2c, roughness: 0.9 }), pineTrunkList);
  addInstancedCollection(
    group,
    new THREE.ConeGeometry(1, 1, 6),
    new THREE.MeshStandardMaterial({ color: 0x264a30, roughness: 0.85 }),
    pineCrownList,
  );
}

// 5. Autódromo do Carrossel: Covered racetrack stadium grandstand canopy + floodlight pylons
function buildArenaGrandstandTunnel(group, slices) {
  const baseList = [];
  const tierList = [];
  const glassList = [];
  const canopyList = [];
  const redRibList = [];
  const lightList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const deckH = 2.6;
  const buttressW = 8.0;
  addTunnelBaseEnvelope(slices, buttressW, deckH, baseList);

  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const deckW = wL + wR + buttressW * 2 - 0.2;
    const baseY = s.position.y + 6.68 + deckH;

    // Stepped stadium seating tiers rising on top of the tunnel deck
    for (let step = 0; step < 3; step++) {
      tierList.push({
        x: cx,
        y: baseY + step * 2.2 + 1.1,
        z: cz,
        ry: -syaw,
        sx: deckW * (0.94 - step * 0.1),
        sy: 2.2,
        sz: spanLen * 0.96,
      });
    }
    // VIP Hospitality smoked glass lounge ribbon above the seats
    glassList.push({
      x: cx,
      y: baseY + 8.3,
      z: cz,
      ry: -syaw,
      sx: deckW * 0.72,
      sy: 3.1,
      sz: spanLen * 0.94,
    });
    // Swept cantilevered stadium roof canopy overhanging both sides
    canopyList.push({
      x: cx,
      y: baseY + 11.4,
      z: cz,
      ry: -syaw,
      sx: deckW + 6.4,
      sy: 1.0,
      sz: spanLen + 0.5,
    });
    // Rhythmic racing-red structural truss ribs framing the canopy
    redRibList.push({
      x: cx,
      y: baseY + 12.1,
      z: cz,
      ry: -syaw,
      sx: deckW + 6.8,
      sy: 0.75,
      sz: 1.1,
    });

    // Stadium floodlight towers flanking the arena roof edges
    if (!isEdge && idx % 3 === 0) {
      for (const side of [-1, 1]) {
        const px = cx + s.right.x * (side * (deckW * 0.48));
        const pz = cz + s.right.z * (side * (deckW * 0.48));
        redRibList.push({ x: px, y: baseY + 16.5, z: pz, ry: -syaw, sx: 0.85, sy: 10.2, sz: 0.85 });
        lightList.push({
          x: px,
          y: baseY + 21.6,
          z: pz,
          ry: -syaw,
          sx: 3.8,
          sy: 1.6,
          sz: 0.9,
        });
      }
    }
  }

  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x2c303d, roughness: 0.82 }), baseList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x454a5c, roughness: 0.74 }), tierList);
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({ color: 0xffe29e, emissive: 0xffb94a, emissiveIntensity: 0.65, roughness: 0.24, metalness: 0.4 }),
    glassList,
  );
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xf0ece0, roughness: 0.48 }), canopyList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xe52222, roughness: 0.42 }), redRibList);
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0c8, emissiveIntensity: 1.4 }),
    lightList,
  );
}

function addTunnelOverbuildings(group, track) {
  const slices = collectTunnelSlices(track, 11);
  if (slices.length === 0) return;
  switch (track.id) {
    case "port-meridian":
      buildPortTerminalTunnel(group, slices);
      break;
    case "hyperion-flats":
      buildDesertMesaTunnel(group, slices);
      break;
    case "serra-apice":
      buildMountainRidgeTunnel(group, slices);
      break;
    case "helios-arena":
      buildArenaGrandstandTunnel(group, slices);
      break;
    case "aurora-prototype":
    default:
      buildCoastalHotelTunnel(group, slices);
      break;
  }
}

function addPoenteBridge(group, track) {
  const concrete = new THREE.MeshStandardMaterial({ color: POENTE_MATERIALS.concrete, roughness: 0.88 });
  const paintedSteel = new THREE.MeshStandardMaterial({
    color: POENTE_MATERIALS.oxide,
    roughness: 0.59,
    metalness: 0.24,
  });
  const stays = new THREE.MeshStandardMaterial({ color: 0xd7c8ae, roughness: 0.52 });
  const vertical = new THREE.Vector3(0, 1, 0);
  const bridge = new THREE.Group();
  bridge.name = "PoenteCableStayedBridge";

  function deckPoint(sample, side, margin, height) {
    const runoff = side < 0 ? sample.runoffLeft : sample.runoffRight;
    const distance = side * (sample.width / 2 + runoff + margin);
    return new THREE.Vector3(sample.position.x, sample.position.y, sample.position.z)
      .addScaledVector(sample.right, distance)
      .addScaledVector(vertical, height);
  }

  function member(start, end, material, radiusOrWidth, depth) {
    const direction = end.clone().sub(start);
    const length = direction.length();
    const geometry = depth
      ? new THREE.BoxGeometry(radiusOrWidth, length, depth)
      : new THREE.CylinderGeometry(radiusOrWidth, radiusOrWidth, length, 5);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.quaternion.setFromUnitVectors(vertical, direction.normalize());
    bridge.add(mesh);
  }

  for (const ratio of [0.411, 0.466]) {
    const tower = sampleTrackAtS(track, track.length * ratio);
    const crown = [];
    for (const side of [-1, 1]) {
      const foot = deckPoint(tower, side, 2.7, -13.2);
      const shoulder = deckPoint(tower, side, 2.7, -1.3);
      const top = deckPoint(tower, side, 2.0, 24.5);
      crown.push(top);
      member(foot, shoulder, concrete, 2.6, 3.4);
      member(shoulder, top, concrete, 1.55, 2.45);
      member(shoulder, deckPoint(tower, side, 0.3, -1.9), paintedSteel, 1.4, 1.7);

      for (const direction of [-1, 1]) {
        for (let stay = 0; stay < 5; stay++) {
          const anchor = sampleTrackAtS(track, tower.s + direction * (8 + stay * 8));
          const socket = deckPoint(anchor, side, 1.65, 0.36);
          const collar = deckPoint(tower, side, 2.0, 13.1 + stay * 2.3);
          member(collar, socket, stays, 0.1);
          member(socket, socket.clone().addScaledVector(vertical, -0.86), paintedSteel, 0.4, 0.5);
        }
      }
    }
    // The open portal frames the bay. A single crossbeam leaves a clear skyline between towers.
    const beam = crown.map((point) => point.clone().addScaledVector(vertical, -3.2));
    member(beam[0], beam[1], paintedSteel, 1.15, 1.4);
  }

  group.add(bridge);
}

function addBridgeAndTunnelStructures(group, track) {
  const pierTransforms = [];
  const pylonTopTransforms = [];
  const capTransforms = [];
  const isPoente = track.id === "aurora-prototype";
  const archTransforms = [];
  const cableTransforms = [];
  const stripTransforms = [];
  const portalTransforms = [];
  const tunnelRibTransforms = [];
  const tunnelMarkerTransforms = [];
  const fencePostTransforms = [];

  const n = track.samples.length;
  for (let i = 0; i < n; i++) {
    const s = track.samples[i];
    const prevS = track.samples[(i - 1 + n) % n];
    const nextS = track.samples[(i + 1) % n];
    const syaw = Math.atan2(s.tangent.x, -s.tangent.z);
    const wallL = s.width * 0.5 + 1.4 + s.runoffLeft;
    const wallR = s.width * 0.5 + 1.4 + s.runoffRight;

    if (s.surface === "bridge") {
      if (i % 16 === 0) {
        const pierOffL = wallL + 0.9;
        const pierOffR = wallR + 0.9;
        pierTransforms.push(
          {
            x: s.position.x - s.right.x * pierOffL,
            y: s.position.y - 10.6,
            z: s.position.z - s.right.z * pierOffL,
            ry: -syaw,
          },
          {
            x: s.position.x + s.right.x * pierOffR,
            y: s.position.y - 10.6,
            z: s.position.z + s.right.z * pierOffR,
            ry: -syaw,
          },
        );
        capTransforms.push({
          x: s.position.x,
          y: s.position.y - 2.35,
          z: s.position.z,
          ry: -syaw,
        });
        if (!isPoente && i % 32 === 0) {
          pylonTopTransforms.push(
            {
              x: s.position.x - s.right.x * pierOffL,
              y: s.position.y + 3.2,
              z: s.position.z - s.right.z * pierOffL,
              ry: -syaw,
            },
            {
              x: s.position.x + s.right.x * pierOffR,
              y: s.position.y + 3.2,
              z: s.position.z + s.right.z * pierOffR,
              ry: -syaw,
            },
          );
          archTransforms.push({
            x: s.position.x,
            y: s.position.y + 7.4,
            z: s.position.z,
            ry: -syaw,
          });
          for (const side of [-1, 1]) {
            const pOff = side < 0 ? pierOffL - 0.1 : pierOffR - 0.1;
            for (const dir of [-1, 1]) {
              cableTransforms.push({
                x: s.position.x + s.right.x * (side * pOff) + s.tangent.x * (dir * 3.8),
                y: s.position.y + 3.6,
                z: s.position.z + s.right.z * (side * pOff) + s.tangent.z * (dir * 3.8),
                rx: dir * 0.62,
                ry: -syaw,
              });
            }
          }
        }
      }
    } else if (s.surface === "tunnel") {
      // Tunnel entry & exit architectural RRT4 concrete portals
      if (prevS.surface !== "tunnel" || nextS.surface !== "tunnel") {
        portalTransforms.push({
          x: s.position.x,
          y: s.position.y + 5.7,
          z: s.position.z,
          ry: -syaw,
        });
      }
      if (i % 6 === 0) {
        stripTransforms.push({
          x: s.position.x,
          y: s.position.y + 6.05,
          z: s.position.z,
          ry: -syaw,
        });
        // Vertical wall-mounted architectural steel rib & amber speed reflector
        for (const side of [-1, 1]) {
          const ribOff = side < 0 ? -(wallL + 0.28) : wallR + 0.28;
          tunnelRibTransforms.push({
            x: s.position.x + s.right.x * ribOff,
            y: s.position.y + 2.2,
            z: s.position.z + s.right.z * ribOff,
            ry: -syaw,
          });
          tunnelMarkerTransforms.push({
            x: s.position.x + s.right.x * (ribOff - side * 0.22),
            y: s.position.y + 1.15,
            z: s.position.z + s.right.z * (ribOff - side * 0.22),
            ry: -syaw,
          });
        }
      }
    } else if (i % 5 === 0 && s.surface !== "bridge") {
      // FIA outer catch-fence stanchions at crisp cadence for real optical speed feel
      for (const side of [-1, 1]) {
        const fOff = side < 0 ? -(wallL + 0.12) : wallR + 0.12;
        fencePostTransforms.push({
          x: s.position.x + s.right.x * fOff,
          y: s.position.y + 2.05,
          z: s.position.z + s.right.z * fOff,
          ry: -syaw,
        });
      }
    }
  }

  const steelMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.DEEP_BLUE,
    roughness: 0.45,
    metalness: 0.5,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x3b404e,
    roughness: 0.85,
    metalness: 0.12,
    side: THREE.DoubleSide,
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
  const tunnelMaps = createTunnelMaps();
  const tunnelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tunnelMaps.map,
    normalMap: tunnelMaps.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.76,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const portalMat = new THREE.MeshStandardMaterial({ color: 0x2b303c, roughness: 0.72 });
  const stripMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.SUNSET_ORANGE,
    emissive: RRT4_PALETTE.SUNSET_ORANGE,
    emissiveIntensity: 1.4,
  });

  const bankedDeckGeo = buildBankedUndersideDeck(track.samples);
  if (bankedDeckGeo) {
    group.add(new THREE.Mesh(bankedDeckGeo, deckMat));
  }
  const embankmentGeo = buildContinuousEmbankment(track.samples);
  if (embankmentGeo) {
    group.add(new THREE.Mesh(embankmentGeo, deckMat));
  }
  addInstancedCollection(group, new THREE.BoxGeometry(26.8, 1.3, 2.2), deckMat, capTransforms);
  addInstancedCollection(group, new THREE.BoxGeometry(1.5, 18.5, 1.5), deckMat, pierTransforms);
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(1.35, 9.2, 1.35),
    steelMat,
    pylonTopTransforms,
  );
  addInstancedCollection(group, new THREE.BoxGeometry(25.8, 0.85, 1.2), archMat, archTransforms);
  addInstancedCollection(
    group,
    new THREE.CylinderGeometry(0.08, 0.08, 10.6, 6),
    cableMat,
    cableTransforms,
  );
  if (isPoente) addPoenteBridge(group, track);
  const tunnelShellGeo = buildContinuousTunnelShell(track.samples);
  if (tunnelShellGeo) {
    group.add(new THREE.Mesh(tunnelShellGeo, tunnelMat));
  }
  addTunnelOverbuildings(group, track);
  addInstancedCollection(group, new THREE.BoxGeometry(27.8, 2.2, 2.4), portalMat, portalTransforms);
  addInstancedCollection(group, new THREE.BoxGeometry(5.2, 0.14, 0.45), stripMat, stripTransforms);
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(0.38, 4.4, 0.48),
    steelMat,
    tunnelRibTransforms,
  );
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(0.14, 0.22, 1.35),
    stripMat,
    tunnelMarkerTransforms,
  );
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(0.11, 1.9, 0.11),
    new THREE.MeshStandardMaterial({ color: 0x3b414f, roughness: 0.52, metalness: 0.45 }),
    fencePostTransforms,
  );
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

function addSectorLandmarks(group, track) {
  const towerTransforms = [];
  const beaconTransforms = [];
  const containerTeal = [];
  const containerRed = [];
  const containerGraphite = [];
  const craneMasts = [];
  const craneBooms = [];

  for (let i = 0; i < track.samples.length; i++) {
    const s = track.samples[i];
    const syaw = Math.atan2(s.tangent.x, -s.tangent.z);

    // Poente has its own towers and deck-mounted lamps.
    if (track.id !== "aurora-prototype" && s.surface === "bridge" && i % 42 === 14) {
      for (const side of [-1, 1]) {
        const wallOff = s.width * 0.5 + 1.4 + (side < 0 ? s.runoffLeft : s.runoffRight) + 1.1;
        const bx = s.position.x + s.right.x * (side * wallOff);
        const bz = s.position.z + s.right.z * (side * wallOff);
        towerTransforms.push({ x: bx, y: s.position.y + 11.5, z: bz, ry: -syaw });
        beaconTransforms.push({ x: bx, y: s.position.y + 23.4, z: bz, ry: -syaw });
      }
    }

    // Sector 3 Harbor: stacked shipping containers and crane silhouettes off-track
    if (s.sector === 3 && s.surface !== "tunnel" && i % 24 === 8) {
      const outer = i % 48 === 8 ? 1 : -1;
      const baseOff = outer * (s.width * 0.5 + s.runoffRight + 10.5);
      const bx = s.position.x + s.right.x * baseOff;
      const bz = s.position.z + s.right.z * baseOff;
      const lower = { x: bx, y: s.position.y + 1.5, z: bz, ry: -syaw };
      const upper = { x: bx, y: s.position.y + 4.5, z: bz, ry: -syaw };
      const stackIdx = (i / 24) % 3;
      if (stackIdx < 1) {
        containerTeal.push(lower);
        containerRed.push(upper);
      } else if (stackIdx < 2) {
        containerGraphite.push(lower);
        containerTeal.push(upper);
      } else {
        containerRed.push(lower);
        containerGraphite.push(upper);
      }
      if (i % 48 === 8) {
        craneMasts.push({
          x: bx + s.right.x * (outer * 4.5),
          y: s.position.y + 12,
          z: bz + s.right.z * (outer * 4.5),
          ry: -syaw,
        });
        craneBooms.push({
          x: bx + s.right.x * (outer * 1.2),
          y: s.position.y + 23.6,
          z: bz + s.right.z * (outer * 1.2),
          ry: -syaw,
        });
      }
    }
  }

  const towerMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.IVORY,
    roughness: 0.45,
    metalness: 0.35,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.GOLD,
    emissive: 0xffa600,
    emissiveIntensity: 2.0,
  });
  addInstancedCollection(group, new THREE.BoxGeometry(1.1, 23, 1.1), towerMat, towerTransforms);
  addInstancedCollection(group, new THREE.BoxGeometry(1.4, 0.9, 1.4), beaconMat, beaconTransforms);

  const containerGeo = new THREE.BoxGeometry(4.2, 3.0, 11.5);
  addInstancedCollection(
    group,
    containerGeo,
    new THREE.MeshStandardMaterial({ color: 0x17675e, roughness: 0.72 }),
    containerTeal,
  );
  addInstancedCollection(
    group,
    containerGeo,
    new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.RACING_RED, roughness: 0.68 }),
    containerRed,
  );
  addInstancedCollection(
    group,
    containerGeo,
    new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.GRAPHITE, roughness: 0.7 }),
    containerGraphite,
  );

  const craneMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.GOLD,
    roughness: 0.42,
    metalness: 0.45,
  });
  addInstancedCollection(group, new THREE.BoxGeometry(1.2, 24, 1.2), craneMat, craneMasts);
  addInstancedCollection(group, new THREE.BoxGeometry(12.5, 1.1, 1.1), craneMat, craneBooms);
}

function addSectorPortals(group, track) {
  const darkMat = new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.GRAPHITE, roughness: 0.55 });
  const names = track.sectorNames || {};
  const sectorGates = [
    { sector: 2, label: names[2] || "SETOR 2", bar: "#ffb808" },
    { sector: 3, label: names[3] || "SETOR 3", bar: "#e52222" },
  ];

  for (const gate of sectorGates) {
    const sample = track.samples.find((s) => s.sector === gate.sector && s.surface !== "tunnel");
    if (!sample) continue;
    const yaw = Math.atan2(sample.tangent.x, -sample.tangent.z);
    const portal = new THREE.Group();
    portal.position.set(sample.position.x, sample.position.y, sample.position.z);
    portal.rotation.y = -yaw;

    const gBounds = classifyLateralSurface(sample, 0);
    const leftAnchor = -(gBounds.wallHalfLeft + 0.32);
    const rightAnchor = gBounds.wallHalfRight + 0.32;
    const centerX = (leftAnchor + rightAnchor) * 0.5;
    const fullSpan = rightAnchor - leftAnchor;
    const mastTopLocal = 6.0;
    const mastBotWorld =
      sample.surface === "bridge"
        ? sample.position.y - 1.65
        : Math.min(sample.position.y - 0.25, -0.65);
    const mastBotLocal = mastBotWorld - sample.position.y;
    const mastHeight = Math.max(6.0, mastTopLocal - mastBotLocal);
    const mastCenterY = mastBotLocal + mastHeight * 0.5;
    const mastGeo = new THREE.BoxGeometry(0.55, mastHeight, 0.55);

    const mastL = new THREE.Mesh(mastGeo, darkMat);
    mastL.position.set(leftAnchor, mastCenterY, 0);
    mastL.castShadow = true;
    const mastR = new THREE.Mesh(mastGeo, darkMat);
    mastR.position.set(rightAnchor, mastCenterY, 0);
    mastR.castShadow = true;
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(fullSpan + 0.8, 1.0, 0.4),
      new THREE.MeshBasicMaterial({
        map: createCanvasLabelTexture(
          gate.label,
          "#f3eedc",
          gate.bar,
          36,
          Math.round((fullSpan + 0.8) * 64),
        ),
      }),
    );
    signBoard.position.set(centerX, 5.65, 0);
    signBoard.castShadow = true;
    const portalShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(fullSpan, 3.0),
      new THREE.MeshBasicMaterial({
        color: 0x060810,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }),
    );
    portalShadow.rotation.x = -Math.PI / 2;
    portalShadow.position.set(centerX, 0.036, 0);
    portal.add(mastL, mastR, signBoard, portalShadow);
    group.add(portal);
  }
}

function addTracksideFurniture(group, track) {
  const lightStyle = getCircuitArt(track.id).lamp;
  const step = track.samples[1].s - track.samples[0].s;
  const lightStride = Math.max(1, Math.round(lightStyle.interval / step));
  const mastTransforms = [];
  const armTransforms = [];
  const lampTransforms = [];
  const chevronR = [];
  const chevronL = [];
  const chevronPostTransforms = [];

  for (let i = 0; i < track.samples.length; i++) {
    const s = track.samples[i];
    if (s.surface === "tunnel") continue;
    const yaw = Math.atan2(s.tangent.x, -s.tangent.z);
    const bounds = classifyLateralSurface(s, 0);
    if (i % lightStride === 0) {
      for (const side of [-1, 1]) {
        if (lightStyle.side && side !== lightStyle.side) continue;
        if (isNearTrackAd(track, s.s, side)) continue;
        const wallHalf = side < 0 ? bounds.wallHalfLeft : bounds.wallHalfRight;
        const hasTecpro =
          Math.abs(s.curvature) >= 0.0085 && (s.curvature > 0 ? -1 : 1) === side;
        // Seat lamp pole flush against outer face of barrier (or just behind Tecpro on tight outer corners)
        const extraClear = hasTecpro ? 1.08 : 0.08;
        const offset = side * (wallHalf + lightStyle.width * 0.5 + extraClear);
        const baseX = s.position.x + s.right.x * offset;
        const baseY = s.position.y;
        const baseZ = s.position.z + s.right.z * offset;
        const inward = -side;
        const mastTopY = baseY + lightStyle.height;
        const mastBotY =
          s.surface === "bridge" ? baseY - 1.65 : Math.min(baseY - 0.25, -0.65);
        const mastH = Math.max(lightStyle.height, mastTopY - mastBotY);

        mastTransforms.push({
          x: baseX,
          y: mastBotY + mastH * 0.5,
          z: baseZ,
          ry: -yaw,
          sy: mastH,
        });
        armTransforms.push({
          x: baseX + s.right.x * ((inward * lightStyle.arm) / 2),
          y: mastTopY,
          z: baseZ + s.right.z * ((inward * lightStyle.arm) / 2),
          ry: -yaw,
        });
        lampTransforms.push({
          x: baseX + s.right.x * (inward * lightStyle.arm),
          y: mastTopY - 0.1,
          z: baseZ + s.right.z * (inward * lightStyle.arm),
          ry: -yaw,
        });
      }
    }
    if (i % 9 === 0 && Math.abs(s.curvature) >= 0.009) {
      const outer = s.curvature > 0 ? -1 : 1;
      const wallHalf = outer < 0 ? bounds.wallHalfLeft : bounds.wallHalfRight;
      // Offset by board half-width (1.0m) + clearance so chevron NEVER slices through barrier wall
      const offset = outer * (wallHalf + 1.0 + 0.22);
      const cx = s.position.x + s.right.x * offset;
      const cz = s.position.z + s.right.z * offset;
      const entry = {
        x: cx,
        y: s.position.y + 1.68,
        z: cz,
        ry: -yaw,
      };
      if (s.curvature > 0) chevronR.push(entry);
      else chevronL.push(entry);

      const postTopY = s.position.y + 1.45;
      const postBotY =
        s.surface === "bridge" ? s.position.y - 1.65 : Math.min(s.position.y - 0.25, -0.65);
      const postH = Math.max(1.5, postTopY - postBotY);
      chevronPostTransforms.push({
        x: cx,
        y: postBotY + postH * 0.5,
        z: cz,
        ry: -yaw,
        sy: postH,
      });
    }
  }

  const poleMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.GRAPHITE,
    roughness: 0.45,
    metalness: 0.4,
  });
  const mastMat = new THREE.MeshStandardMaterial({
    color: lightStyle.color,
    roughness: 0.7,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.IVORY,
    emissive: 0xffc878,
    emissiveIntensity: 1.55,
  });
  const { width, arm } = lightStyle;
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(width, 1, width),
    mastMat,
    mastTransforms,
  );
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(arm + width, 0.14, width),
    mastMat,
    armTransforms,
  );
  addInstancedCollection(group, new THREE.BoxGeometry(0.62, 0.1, 0.34), lampMat, lampTransforms);

  const boardGeo = new THREE.BoxGeometry(2.0, 1.0, 0.15);
  const boardMats = {};
  for (const dist of [150, 100, 50]) {
    for (const direction of ["left", "right"]) {
      const arrow = direction === "right" ? ">" : "<";
      boardMats[`${dist}-${direction}`] = new THREE.MeshBasicMaterial({
        map: createCanvasLabelTexture(`${dist} ${arrow}`, "#f3eedc", "#ffb900", 30),
      });
    }
  }

  const skidTransforms = [];
  const brakeGateTransforms = [];
  const apexBollardTransforms = [];
  for (const apexS of findBrakingApexes(track.samples)) {
    const turnRight = sampleTrackAtS(track, apexS).curvature >= 0;
    const entrySide = turnRight ? -1 : 1;
    for (const dist of [150, 100, 50]) {
      const s = sampleTrackAtS(track, apexS - dist);
      const bYaw = -Math.atan2(s.tangent.x, -s.tangent.z);
      if (s.surface !== "tunnel") {
        const bBounds = classifyLateralSurface(s, 0);
        const wallHalf = entrySide < 0 ? bBounds.wallHalfLeft : bBounds.wallHalfRight;
        const sideOffset = entrySide * (wallHalf + 1.25);
        const bx = s.position.x + s.right.x * sideOffset;
        const bz = s.position.z + s.right.z * sideOffset;
        const board = new THREE.Mesh(
          boardGeo,
          boardMats[`${dist}-${turnRight ? "right" : "left"}`],
        );
        board.position.set(bx, s.position.y + 1.85, bz);
        board.rotation.y = bYaw;

        const postTopY = s.position.y + 1.5;
        const postBotY =
          s.surface === "bridge" ? s.position.y - 1.65 : Math.min(s.position.y - 0.25, -0.65);
        const postH = Math.max(1.8, postTopY - postBotY);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, postH, 0.12), poleMat);
        post.position.set(bx, postBotY + postH * 0.5, bz);
        post.rotation.y = bYaw;
        group.add(board, post);
      }

      if (dist <= 100) {
        // Subtle tarmac edge braking gate line for PRO mode visual reference
        brakeGateTransforms.push({
          x: s.position.x + s.right.x * (entrySide * (s.width * 0.5 - 1.15)),
          y: s.position.y + 0.032,
          z: s.position.z + s.right.z * (entrySide * (s.width * 0.5 - 1.15)),
          rx: -Math.PI / 2,
          ry: bYaw,
        });
      }
    }
    const apexSample = sampleTrackAtS(track, apexS);
    const innerSide = apexSample.curvature >= 0 ? 1 : -1;
    for (const dApex of [-6, 0, 6]) {
      const bs = sampleTrackAtS(track, apexS + dApex);
      if (bs.surface === "tunnel") continue;
      const bBounds = classifyLateralSurface(bs, 0);
      const wallHalf = innerSide < 0 ? bBounds.wallHalfLeft : bBounds.wallHalfRight;
      const bollardOff = innerSide * (wallHalf + 0.25);
      apexBollardTransforms.push({
        x: bs.position.x + bs.right.x * bollardOff,
        y: bs.position.y + 0.52,
        z: bs.position.z + bs.right.z * bollardOff,
        ry: -Math.atan2(bs.tangent.x, -bs.tangent.z),
      });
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
  addInstancedCollection(
    group,
    new THREE.PlaneGeometry(2.1, 0.36),
    new THREE.MeshBasicMaterial({
      color: RRT4_PALETTE.GOLD,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
    brakeGateTransforms,
  );
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(0.22, 0.84, 0.22),
    new THREE.MeshStandardMaterial({
      color: RRT4_PALETTE.RACING_RED,
      emissive: 0xff6200,
      emissiveIntensity: 0.85,
      roughness: 0.38,
    }),
    apexBollardTransforms,
  );
  const chevronGeo = new THREE.BoxGeometry(2.0, 0.88, 0.14);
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
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(0.14, 1, 0.14),
    poleMat,
    chevronPostTransforms,
  );

  // Red & ivory Tecpro impact barrier blocks reinforcing tight outer corners cleanly along barrier
  const tecproRed = [];
  const tecproIvory = [];
  const tecproWidth = 0.86;
  let tpIdx = 0;
  for (let i = 0; i < track.samples.length; i += 2) {
    const s = track.samples[i];
    if (Math.abs(s.curvature) < 0.0085 || s.surface === "tunnel") continue;
    const outer = s.curvature > 0 ? -1 : 1;
    const bounds = classifyLateralSurface(s, 0);
    const wall = outer < 0 ? bounds.wallHalfLeft : bounds.wallHalfRight;
    const offset = outer * (wall + tecproWidth * 0.5 + 0.1);
    const item = {
      x: s.position.x + s.right.x * offset,
      y: s.position.y + 0.62,
      z: s.position.z + s.right.z * offset,
      ry: -Math.atan2(s.tangent.x, -s.tangent.z),
    };
    if (tpIdx % 2 === 0) tecproRed.push(item);
    else tecproIvory.push(item);
    tpIdx += 1;
  }
  const tecproGeo = new THREE.BoxGeometry(tecproWidth, 1.24, 2.35);
  addInstancedCollection(
    group,
    tecproGeo,
    new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.RACING_RED, roughness: 0.62 }),
    tecproRed,
  );
  addInstancedCollection(
    group,
    tecproGeo,
    new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.IVORY, roughness: 0.62 }),
    tecproIvory,
  );
}

const _crowdDummyPos = new THREE.Vector3();
const _crowdDummyScale = new THREE.Vector3(1, 1, 1);
const _crowdDummyQuat = new THREE.Quaternion();
const _crowdMatrix = new THREE.Matrix4();
const _crowdColor = new THREE.Color();

function createJumpingCrowd(track) {
  const palette = [0xe52222, 0xffb808, 0xf3eedc, 0x2d68d8, 0x18a86b, 0xff7a22];
  const entries = [];
  const standOffsets = [-45, 35];
  let seed = 9187;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const offsetS of standOffsets) {
    const s = sampleTrackAtS(track, offsetS);
    const sBounds = classifyLateralSurface(s, 0);
    const standDist = sBounds.wallHalfLeft + 6.5;
    const syaw = Math.atan2(s.tangent.x, -s.tangent.z);
    const cosY = Math.cos(-syaw);
    const sinY = Math.sin(-syaw);
    const baseX = s.position.x - s.right.x * standDist;
    const baseY = s.position.y;
    const baseZ = s.position.z - s.right.z * standDist;

    for (let row = 0; row < 5; row++) {
      const localX = 3.2 - row * 1.45;
      const localY = 1.65 + row * 0.92;
      for (let z = -23; z <= 23; z += 1.75) {
        if (rand() < 0.08) continue;
        const jz = z + (rand() - 0.5) * 0.45;
        const wx = baseX + localX * cosY + jz * sinY;
        const wz = baseZ - localX * sinY + jz * cosY;
        const cluster = Math.floor((z + 25) / 13) % palette.length;
        const hex = rand() < 0.62 ? palette[cluster] : palette[Math.floor(rand() * palette.length)];
        entries.push({
          x: wx,
          y: baseY + localY,
          z: wz,
          phase: rand() * Math.PI * 2 + z * 0.14,
          speed: 5.5 + rand() * 3.8,
          amp: 0.24 + rand() * 0.34,
          sy: 0.85 + rand() * 0.38,
          color: hex,
        });
      }
    }
  }

  const geo = new THREE.BoxGeometry(0.42, 0.92, 0.36);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, entries.length);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  for (let i = 0; i < entries.length; i++) {
    _crowdColor.setHex(entries[i].color);
    mesh.setColorAt(i, _crowdColor);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  let lastVisible = true;
  function update(time, visible = false) {
    if (!visible) {
      if (lastVisible) {
        mesh.visible = false;
        lastVisible = false;
      }
      return;
    }
    if (!lastVisible) {
      mesh.visible = true;
      lastVisible = true;
    }
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const hop = Math.abs(Math.sin(time * e.speed + e.phase)) * e.amp;
      _crowdDummyPos.set(e.x, e.y + hop, e.z);
      _crowdDummyScale.set(1, e.sy + hop * 0.32, 1);
      _crowdMatrix.compose(_crowdDummyPos, _crowdDummyQuat, _crowdDummyScale);
      mesh.setMatrixAt(i, _crowdMatrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  return { mesh, update };
}

export function createCircuitMesh(track, quality = {}) {
  const group = new THREE.Group();
  group.name = "CircuitAurora";

  addTrackSurfaceRibbons(group, track, quality);
  const startLights = addStartGantryAndGrandstand(group, track, quality);
  addBridgeAndTunnelStructures(group, track);
  addSectorLandmarks(group, track);
  addTrackLandmark(group, track);
  addSectorPortals(group, track);
  addTracksideFurniture(group, track);
  addTrackAds(group, track);

  mergeStaticMeshesByMaterial(group, { spatialGridSize: 220 });
  freezeStaticTransforms(group);

  // Add animated jumping crowd AFTER static merge so it stays dynamic and can hide during racing
  const crowd = createJumpingCrowd(track);
  group.add(crowd.mesh);

  return { group, startLights, updateCrowd: crowd.update };
}
