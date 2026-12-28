import * as THREE from "three";
import { getCircuitArt, POENTE_MATERIALS, POENTE_TERRACES } from "./circuit-art.js";
import { addTrackAds, isNearTrackAd } from "./track-ads.js";
import { RRT4_PALETTE } from "../config/palette.js";
import { classifyLateralSurface, sampleTrackAtS } from "../tracks/geometry.js";
import {
  addInstancedCollection,
  freezeStaticTransforms,
  mergeStaticMeshesByMaterial,
} from "./mesh-optimizer.js";
import { addTunnelOverbuildings } from "./tunnel-structures.js";
import { addTrackSurfaceRibbons } from "./track-ribbons.js";
import { addStartArchitecture } from "./start-architecture.js";
import { addTrackLandmark } from "./track-landmark.js";
import {
  createArchitecturalNormalMap,
  createCorrugatedSteelMaps,
  createTunnelMaps,
} from "./procedural-maps.js";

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
  ctx.fillText(label, width * 0.5, barColor ? 38 : 34, width - 24);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCrowdTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  // Muted architectural dark-concrete seating bowl base
  ctx.fillStyle = "#1f232d";
  ctx.fillRect(0, 0, 256, 128);

  const colors = ["#b8322c", "#d9a028", "#dcd6c8", "#2d4c7a", "#3a404f", "#5b6172"];
  let seed = 5501;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const skinTones = ["#a97050", "#6e4b3c", "#d8a882"];
  for (let row = 6; row < 124; row += 10) {
    // Concrete terrace step + subtle shadow groove under each row
    ctx.fillStyle = "#323745";
    ctx.fillRect(0, row + 6, 256, 3);
    ctx.fillStyle = "rgba(8, 10, 14, 0.55)";
    ctx.fillRect(0, row + 9, 256, 1);
    for (let col = 4; col < 252; col += 5) {
      // Clean concrete stair aisles every 64px
      if (col % 64 < 8) {
        ctx.fillStyle = "#484d5c";
        ctx.fillRect(col, row, 4, 8);
        continue;
      }
      if (rand() < 0.14) continue; // Natural empty seat gaps
      const cluster = Math.floor(col / 32);
      const y = row + Math.floor(rand() * 2);
      ctx.fillStyle = rand() < 0.35 ? colors[cluster % colors.length] : colors[Math.floor(rand() * colors.length)];
      ctx.fillRect(col, y + 1, 3.5, 4.5);
      ctx.fillStyle = skinTones[Math.floor(rand() * skinTones.length)];
      ctx.fillRect(col + 0.8, y - 1.5, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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

function addStartGantryAndGrandstand(group, track, quality = {}) {
  const useEnvNormals = Boolean(quality.envNormalMaps);
  const isPoente = track.id === "aurora-prototype";
  const start = sampleTrackAtS(track, 0);
  const yaw = Math.atan2(start.tangent.x, -start.tangent.z);
  const gantry = new THREE.Group();
  gantry.position.set(start.position.x, start.position.y, start.position.z);
  gantry.rotation.y = -yaw;

  const darkMat = new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.GRAPHITE, roughness: 0.6 });
  const art = getCircuitArt(track.id);
  const gantryArt = art.gantry;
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
  if (!quality.shadows) {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const shadow = ctx.createLinearGradient(0, 0, 0, 64);
    shadow.addColorStop(0, "rgba(9, 12, 14, 0)");
    shadow.addColorStop(0.46, "rgba(9, 12, 14, 0.32)");
    shadow.addColorStop(0.62, "rgba(9, 12, 14, 0.28)");
    shadow.addColorStop(1, "rgba(9, 12, 14, 0)");
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, 4, 64);
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(fullSpan, gantryArt.depth + 4.4),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(canvas),
        transparent: true,
        depthWrite: false,
      }),
    );
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, 0.036, 0);
    gantry.add(strip);
  }
  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(fullSpan + 1.2, 0.16, gantryArt.depth + 0.1),
    trimMat,
  );
  trim.position.set(0, 6.02, 0);
  const bannerText = isPoente ? "PONTE DO POENTE" : track.name.toUpperCase();
  const bannerWidth = fullSpan + 0.6;
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(bannerWidth, 1.02),
    new THREE.MeshBasicMaterial({
      map: createCanvasLabelTexture(
        bannerText,
        "#f3eedc",
        trimHex,
        36,
        1024,
      ),
    }),
  );
  banner.position.set(0, 5.56, gantryArt.depth * 0.5 + 0.06);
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
    new THREE.BoxGeometry(6.3, 1.32, 0.48),
    new THREE.MeshStandardMaterial({ color: 0x1d222e, roughness: 0.46, metalness: 0.34 }),
  );
  podHousing.position.set(0, 4.18, 0.62);
  gantry.add(podHousing);
  const podRim = new THREE.Mesh(
    new THREE.BoxGeometry(6.48, 0.08, 0.56),
    trimMat,
  );
  podRim.position.set(0, 4.86, 0.66);
  gantry.add(podRim);
  const bezelGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.16, 16);
  bezelGeo.rotateX(Math.PI / 2);
  const lensGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.18, 16);
  lensGeo.rotateX(Math.PI / 2);
  const visorGeo = new THREE.BoxGeometry(0.76, 0.1, 0.28);
  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x5c667d,
    roughness: 0.38,
    metalness: 0.62,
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
  const haloGeo = new THREE.PlaneGeometry(1.6, 1.6);

  for (let i = -2; i <= 2; i++) {
    const bezel = new THREE.Mesh(bezelGeo, bezelMat);
    bezel.position.set(i * 1.12, 4.18, 0.82);
    const visor = new THREE.Mesh(visorGeo, bezelMat);
    visor.position.set(i * 1.12, 4.56, 0.92);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: RRT4_PALETTE.RACING_RED,
      emissive: 0xe52222,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(lensGeo, bulbMat);
    bulb.position.set(i * 1.12, 4.18, 0.85);
    const haloMat = new THREE.MeshBasicMaterial({
      map: startHaloTex,
      color: 0xff2424,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(i * 1.12, 4.18, 0.96);
    bulbMat.userData.haloMat = haloMat;
    gantry.add(bezel, visor, bulb, halo);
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

  addStartArchitecture(group, track);
  if (isPoente) return startLights;

  addStandardGrandstands(group, track, art, darkMat, archNormalMap);
  // Trackside LED Jumbotron billboard past the grandstand (strictly outside barrier wall).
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

function addStandardGrandstands(group, track, art, darkMat, archNormalMap) {
  const { frame, trim } = art.gantry;
  const trimHex = `#${trim.toString(16).padStart(6, "0")}`;
  // Sloped stadium grandstands with crowd texture, press glass box, and truss roof ribs
  const standMat = new THREE.MeshStandardMaterial({
    map: createArchitecturalPanelTexture(art.rail, trimHex, 6),
    ...(archNormalMap ? { normalMap: archNormalMap, normalScale: new THREE.Vector2(0.5, 0.5) } : {}),
    roughness: 0.72,
  });
  const crowdMat = new THREE.MeshStandardMaterial({ map: createCrowdTexture(), roughness: 0.82 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: frame,
    roughness: 0.41,
    metalness: 0.33,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: art.standRoof.color,
    roughness: 0.79,
  });
  const fasciaMat = new THREE.MeshBasicMaterial({
    map: createCanvasLabelTexture(
      `${track.name.toUpperCase()} · ARQUIBANCADA`,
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
    const { depth, pitch, height } = art.standRoof;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(depth, 0.28, 54), roofMat);
    roof.position.set((depth - 9.8) / 2, height, 0);
    roof.rotation.z = pitch;
    roof.castShadow = true;
    const fascia = new THREE.Mesh(new THREE.PlaneGeometry(52, 0.85), fasciaMat);
    fascia.rotation.y = Math.PI / 2;
    fascia.position.set(5.25, 6.0, 0);

    stand.add(baseWall, slopedBowl, pressBox, roof, fascia);
    // Solid architectural end gable walls enclosing the grandstand bowl cleanly
    for (const endZ of [-26.7, 26.7]) {
      const gable = new THREE.Mesh(new THREE.BoxGeometry(9.2, 6.2, 0.55), standMat);
      gable.position.set(0.1, 3.1, endZ);
      gable.castShadow = true;
      stand.add(gable);
    }
    for (const pz of [-24, -8, 8, 24]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(depth - 0.28, 0.24, 0.38), darkMat);
      rib.position.set(roof.position.x, height - 0.22, pz);
      rib.rotation.z = pitch;
      const columnHeight = height + Math.tan(pitch) * (-4.3 - roof.position.x) - 0.22;
      const rearCol = new THREE.Mesh(new THREE.BoxGeometry(0.54, columnHeight, 0.54), darkMat);
      rearCol.position.set(-4.3, columnHeight / 2, pz);
      // Angled structural gusset bracing the cantilevered roof overhang from the rear column
      const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.2, 0.32), darkMat);
      gusset.position.set(-2.5, height - 1.55, pz);
      gusset.rotation.z = -0.92;
      stand.add(rib, rearCol, gusset);
    }
    group.add(stand);
  }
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
  const jetFanTransforms = [];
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
      // Grounded tunnel entry & exit architectural concrete portals with cheek piers
      if (prevS.surface !== "tunnel" || nextS.surface !== "tunnel") {
        portalTransforms.push({
          x: s.position.x,
          y: s.position.y + 6.0,
          z: s.position.z,
          ry: -syaw,
        });
        for (const side of [-1, 1]) {
          const pierOff = side < 0 ? -(wallL + 0.55) : wallR + 0.55;
          tunnelRibTransforms.push({
            x: s.position.x + s.right.x * pierOff,
            y: s.position.y + 2.8,
            z: s.position.z + s.right.z * pierOff,
            ry: -syaw,
            sx: 3.1,
            sy: 1.45,
            sz: 3.6,
          });
        }
      }
      if (i % 6 === 0) {
        stripTransforms.push({
          x: s.position.x,
          y: s.position.y + 6.18,
          z: s.position.z,
          ry: -syaw,
        });
        // Interior structural concrete pilasters anchored cleanly inside the tunnel lining
        for (const side of [-1, 1]) {
          const ribOff = side < 0 ? -(wallL - 0.14) : wallR - 0.14;
          tunnelRibTransforms.push({
            x: s.position.x + s.right.x * ribOff,
            y: s.position.y + 2.05,
            z: s.position.z + s.right.z * ribOff,
            ry: -syaw,
          });
          tunnelMarkerTransforms.push({
            x: s.position.x + s.right.x * (ribOff - side * 0.18),
            y: s.position.y + 1.1,
            z: s.position.z + s.right.z * (ribOff - side * 0.18),
            ry: -syaw,
          });
        }
        // Overhead twin jet-fan ventilation turbines every ~24m (authentic Monaco / Tokyo C1 detail)
        if (i % 12 === 0 && prevS.surface === "tunnel" && nextS.surface === "tunnel") {
          for (const side of [-1, 1]) {
            const fanOff = side * 2.8;
            jetFanTransforms.push({
              x: s.position.x + s.right.x * fanOff,
              y: s.position.y + 5.62,
              z: s.position.z + s.right.z * fanOff,
              ry: -syaw,
            });
          }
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
    roughnessMap: tunnelMaps.roughnessMap,
    roughness: 0.92,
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
  if (jetFanTransforms.length > 0) {
    const jetFanGeo = new THREE.CylinderGeometry(0.46, 0.46, 2.35, 10);
    jetFanGeo.rotateX(Math.PI / 2);
    addInstancedCollection(
      group,
      jetFanGeo,
      new THREE.MeshStandardMaterial({ color: 0x262b35, roughness: 0.48, metalness: 0.65 }),
      jetFanTransforms,
    );
  }
  addInstancedCollection(
    group,
    new THREE.BoxGeometry(0.11, 1.9, 0.11),
    new THREE.MeshStandardMaterial({ color: 0x3b414f, roughness: 0.52, metalness: 0.45 }),
    fencePostTransforms,
  );
  // Continuous translucent FIA catch-fence mesh ribbon linking the stanchions (no isolated bare sticks)
  const fenceCanvas = document.createElement("canvas");
  fenceCanvas.width = 64;
  fenceCanvas.height = 64;
  const fCtx = fenceCanvas.getContext("2d");
  fCtx.clearRect(0, 0, 64, 64);
  fCtx.strokeStyle = "rgba(44, 52, 64, 0.55)";
  fCtx.lineWidth = 1.5;
  for (let d = -64; d <= 128; d += 12) {
    fCtx.beginPath();
    fCtx.moveTo(d, 0);
    fCtx.lineTo(d + 64, 64);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.moveTo(d + 64, 0);
    fCtx.lineTo(d, 64);
    fCtx.stroke();
  }
  // 3 horizontal tension cables + top rail
  fCtx.fillStyle = "rgba(32, 38, 48, 0.85)";
  fCtx.fillRect(0, 0, 64, 4);
  fCtx.fillRect(0, 20, 64, 2);
  fCtx.fillRect(0, 42, 64, 2);
  fCtx.fillRect(0, 61, 64, 3);
  const fenceTex = new THREE.CanvasTexture(fenceCanvas);
  fenceTex.wrapS = THREE.RepeatWrapping;
  fenceTex.wrapT = THREE.ClampToEdgeWrapping;
  fenceTex.anisotropy = 2;
  const fenceMat = new THREE.MeshBasicMaterial({
    map: fenceTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fencePos = [];
  const fenceUvs = [];
  const fenceIdx = [];
  const emitFenceSide = (side) => {
    let runStart = -1;
    const flush = (a, b) => {
      if (b - a < 2) return;
      const base = fencePos.length / 3;
      for (let k = a; k <= b; k++) {
        const sk = track.samples[k];
        const bk = classifyLateralSurface(sk, 0);
        const off = side < 0 ? -(bk.wallHalfLeft + 0.12) : bk.wallHalfRight + 0.12;
        const bx = sk.position.x + sk.right.x * off;
        const bz = sk.position.z + sk.right.z * off;
        const u = sk.s * 0.25;
        fencePos.push(bx, sk.position.y + 1.15, bz, bx, sk.position.y + 2.98, bz);
        fenceUvs.push(u, 0, u, 1);
      }
      for (let j = 0; j < b - a; j++) {
        const r = base + j * 2;
        fenceIdx.push(r, r + 1, r + 2, r + 1, r + 3, r + 2);
      }
    };
    for (let i = 0; i < track.samples.length; i++) {
      const open = track.samples[i].surface !== "tunnel" && track.samples[i].surface !== "bridge";
      if (open && runStart < 0) runStart = i;
      else if (!open && runStart >= 0) {
        flush(runStart, i - 1);
        runStart = -1;
      }
    }
    if (runStart >= 0) flush(runStart, track.samples.length - 1);
  };
  emitFenceSide(-1);
  emitFenceSide(1);
  if (fencePos.length > 0) {
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute("position", new THREE.Float32BufferAttribute(fencePos, 3));
    fGeo.setAttribute("uv", new THREE.Float32BufferAttribute(fenceUvs, 2));
    fGeo.setIndex(fenceIdx);
    fGeo.computeVertexNormals();
    group.add(new THREE.Mesh(fGeo, fenceMat));
  }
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
  const pierSlabs = [];
  const pierCurbs = [];
  const bollards = [];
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

    // Sector 3 Harbor: stacked shipping containers and cranes anchored on concrete quay piers
    if (track.id === "port-meridian" && s.sector === 3 && s.surface !== "tunnel" && i % 24 === 8) {
      const outer = i % 48 === 8 ? 1 : -1;
      const baseOff = outer * (s.width * 0.5 + s.runoffRight + 10.5);
      const bx = s.position.x + s.right.x * baseOff;
      const bz = s.position.z + s.right.z * baseOff;
      const hasCrane = i % 48 === 8;
      // Solid quay slab reaching down into harbor seabed so containers NEVER float on water
      const pierTop = s.position.y + 0.04;
      const pierBot = Math.min(-2.8, s.position.y - 4.2);
      const pierH = pierTop - pierBot;
      const pierCenterOff = hasCrane ? outer * 2.1 : 0;
      const px = bx + s.right.x * pierCenterOff;
      const pz = bz + s.right.z * pierCenterOff;
      const pierW = hasCrane ? 13.8 : 9.4;
      const pierL = 16.5;
      pierSlabs.push({ x: px, y: pierBot + pierH * 0.5, z: pz, ry: -syaw, sx: pierW, sy: pierH, sz: pierL });
      pierCurbs.push({
        x: px + s.right.x * (outer * (pierW * 0.5 - 0.35)),
        y: pierTop + 0.18,
        z: pz + s.right.z * (outer * (pierW * 0.5 - 0.35)),
        ry: -syaw,
        sx: 0.72,
        sy: 0.36,
        sz: pierL + 0.1,
      });
      for (const zOff of [-5.8, 5.8]) {
        bollards.push({
          x: px + s.right.x * (outer * (pierW * 0.5 - 0.9)) + s.tangent.x * zOff,
          y: pierTop + 0.62,
          z: pz + s.right.z * (outer * (pierW * 0.5 - 0.9)) + s.tangent.z * zOff,
          ry: -syaw,
        });
      }

      const lower = { x: bx, y: s.position.y + 1.54, z: bz, ry: -syaw };
      const upper = { x: bx, y: s.position.y + 4.54, z: bz, ry: -syaw };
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
      if (hasCrane) {
        craneMasts.push({
          x: bx + s.right.x * (outer * 4.5),
          y: s.position.y + 12.04,
          z: bz + s.right.z * (outer * 4.5),
          ry: -syaw,
        });
        craneBooms.push({
          x: bx + s.right.x * (outer * 1.2),
          y: s.position.y + 23.64,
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

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.9 }),
    pierSlabs,
  );
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({ color: 0xc99624, roughness: 0.65 }),
    pierCurbs,
  );
  addInstancedCollection(
    group,
    new THREE.CylinderGeometry(0.32, 0.38, 0.72, 8),
    new THREE.MeshStandardMaterial({ color: 0x20252d, roughness: 0.52, metalness: 0.6 }),
    bollards,
  );

  const containerSteel = createCorrugatedSteelMaps(128);
  const cSteelProps = {
    map: containerSteel.map,
    normalMap: containerSteel.normalMap,
    normalScale: new THREE.Vector2(0.78, 0.78),
    roughnessMap: containerSteel.roughnessMap,
    roughness: 0.78,
    metalness: 0.24,
  };
  const containerGeo = new THREE.BoxGeometry(4.2, 3.0, 11.5);
  addInstancedCollection(
    group,
    containerGeo,
    new THREE.MeshStandardMaterial({ color: 0x17675e, ...cSteelProps }),
    containerTeal,
  );
  addInstancedCollection(
    group,
    containerGeo,
    new THREE.MeshStandardMaterial({ color: 0xb6322c, ...cSteelProps }),
    containerRed,
  );
  addInstancedCollection(
    group,
    containerGeo,
    new THREE.MeshStandardMaterial({ color: RRT4_PALETTE.GRAPHITE, ...cSteelProps }),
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
    { ratio: 0.075, label: "SECTOR 26", bar: "#ffb808" },
    { sector: 2, label: names[2] || "SETOR 2", bar: "#ffb808" },
    { ratio: 0.52, label: "APEX ZONE", bar: "#f3eedc" },
    { sector: 3, label: names[3] || "SETOR 3", bar: "#e52222" },
  ];

  for (const gate of sectorGates) {
    const sample =
      gate.ratio !== undefined
        ? sampleTrackAtS(track, track.length * gate.ratio)
        : track.samples.find((s) => s.sector === gate.sector && s.surface !== "tunnel");
    if (!sample || sample.surface === "tunnel") continue;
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
  if ((track.id === "helios-arena" || track.id === "port-meridian") && lampTransforms.length > 0) {
    const poolCanvas = document.createElement("canvas");
    poolCanvas.width = 64;
    poolCanvas.height = 64;
    const pCtx = poolCanvas.getContext("2d");
    const isNight = track.id === "helios-arena";
    const grad = pCtx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, isNight ? "rgba(186, 214, 255, 0.24)" : "rgba(255, 206, 132, 0.18)");
    grad.addColorStop(0.55, isNight ? "rgba(130, 170, 240, 0.08)" : "rgba(255, 182, 92, 0.06)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    pCtx.fillStyle = grad;
    pCtx.fillRect(0, 0, 64, 64);
    const poolMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(poolCanvas),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const poolTransforms = lampTransforms.map((t) => ({
      x: t.x,
      y: Math.max(0.032, t.y - lightStyle.height + 0.135),
      z: t.z,
      rx: -Math.PI / 2,
      ry: t.ry,
      sx: isNight ? 11.5 : 8.5,
      sy: isNight ? 18.0 : 12.5,
      sz: 1,
    }));
    addInstancedCollection(group, new THREE.PlaneGeometry(1, 1), poolMat, poolTransforms);
  }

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
    new THREE.PlaneGeometry(0.32, 3.8),
    new THREE.MeshBasicMaterial({
      color: 0x0a0c10,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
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

  // Red & ivory Tecpro impact barrier blocks + black rubber tire stacks reinforcing tight outer corners
  const tecproRed = [];
  const tecproIvory = [];
  const tireStacks = [];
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
    if (tpIdx % 3 === 0) {
      const tireOff = outer * (wall + tecproWidth + 0.68);
      const tx = s.position.x + s.right.x * tireOff;
      const tz = s.position.z + s.right.z * tireOff;
      for (const ty of [0.34, 0.92, 1.48]) {
        tireStacks.push({ x: tx, y: s.position.y + ty, z: tz, ry: tpIdx * 0.5 });
      }
    }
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
  addInstancedCollection(
    group,
    new THREE.CylinderGeometry(0.46, 0.46, 0.52, 8),
    new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.92 }),
    tireStacks,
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
  const isPoente = track.id === "aurora-prototype";
  const stands = isPoente ? POENTE_TERRACES : [{ distance: -45 }, { distance: 35 }];
  let seed = 9187;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const { distance, span = 52 } of stands) {
    const s = sampleTrackAtS(track, distance);
    const sBounds = classifyLateralSurface(s, 0);
    const standDist = sBounds.wallHalfLeft + (isPoente ? 7.6 : 6.5);
    const syaw = Math.atan2(s.tangent.x, -s.tangent.z);
    const cosY = Math.cos(-syaw);
    const sinY = Math.sin(-syaw);
    const baseX = s.position.x - s.right.x * standDist;
    const baseY = s.position.y;
    const baseZ = s.position.z - s.right.z * standDist;

    for (let row = 0; row < 5; row++) {
      const localX = isPoente ? 4.78 - row * 1.35 : 3.2 - row * 1.45;
      const localY = isPoente ? 1.30 + row * 0.48 : 1.65 + row * 0.92;
      const extent = Math.min(23, span / 2 - 2.5);
      for (let z = -extent; z <= extent; z += 1.75) {
        if ((isPoente && Math.abs(z) < 1.7) || rand() < (isPoente ? 0.55 : 0.08)) continue;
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

  mergeStaticMeshesByMaterial(group, { spatialGridSize: 420 });
  freezeStaticTransforms(group);

  // Add animated jumping crowd AFTER static merge so it stays dynamic and can hide during racing
  const crowd = createJumpingCrowd(track);
  group.add(crowd.mesh);

  return { group, startLights, updateCrowd: crowd.update };
}
