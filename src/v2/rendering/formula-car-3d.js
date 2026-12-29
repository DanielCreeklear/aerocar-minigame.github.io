import * as THREE from "three";
import { drawTeamMark, drawTeamWordmark, getTeamPaint } from "../art/team-marks.js";
import { RRT4_PALETTE, TEAMS } from "../config/palette.js";
import {
  createAeroWishboneMesh,
  createCurvedHaloGeometry,
  createExtrudedProfile,
  createLoftedHullGeometry,
  createLoftedWingGeometry,
  createSculptedTireGeometry,
  createStrutMesh,
  createWheelRimGeometry,
  subdivideHullStations,
} from "./car-geometry.js";
import { mergeStaticMeshesByMaterial } from "./mesh-optimizer.js";
import { createCarbonNormalMap, createTireNormalMap } from "./procedural-maps.js";

let sharedBlobTex = null;
let sharedCoreAoTex = null;
let sharedHaloTex = null;
let sharedCarbonTex = null;
let sharedCarbonNormalTex = null;
let sharedTireNormalTex = null;
let sharedPaintRoughness = null;
const REAR_FLAP_CORNER_ANGLE = -0.64;
const REAR_FLAP_STRAIGHT_ANGLE = -0.08;
const _trackNormal = new THREE.Vector3();
const _carForward = new THREE.Vector3();
const _carRight = new THREE.Vector3();
const _carBack = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();

function createRadialTexture(innerRgba, outerRgba, w = 64, h = 64) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  // Draw in square coordinates, then stretch with the canvas so the contact shadow
  // follows the car's full wheelbase instead of ending halfway along the chassis.
  ctx.scale(w / 64, h / 64);
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30.72);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function createCarbonWeaveTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1a1d26";
  ctx.fillRect(0, 0, size, size);

  // Subtle 90s arcade diagonal twill carbon weave (6-8% contrast so satin sheen stays clean)
  const step = 8;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const parity = ((x + y) / step) % 2 === 0;
      ctx.fillStyle = parity ? "#252936" : "#14161e";
      ctx.fillRect(x, y, step * 0.5, step * 0.5);
      ctx.fillStyle = parity ? "#1e212c" : "#2b3040";
      ctx.fillRect(x + step * 0.5, y + step * 0.5, step * 0.5, step * 0.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 4;
  return tex;
}

function createTireSidewallTexture(accentHex) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const color = `#${accentHex.toString(16).padStart(6, "0")}`;

  // Subtle dark rubber sidewall base ring with micro bevel shading
  const baseGrad = ctx.createRadialGradient(cx, cy, 80, cx, cy, 124);
  baseGrad.addColorStop(0, "rgba(14, 15, 20, 0.92)");
  baseGrad.addColorStop(0.5, "rgba(28, 30, 38, 0.25)");
  baseGrad.addColorStop(1, "rgba(12, 13, 18, 0.72)");
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  // Iconic F1 / RRT4 arcade segmented compound arcs (high readability while spinning)
  ctx.lineWidth = 8;
  ctx.lineCap = "butt";
  ctx.strokeStyle = color;
  for (const [start, end] of [
    [-0.58, 0.58],
    [Math.PI - 0.58, Math.PI + 0.58],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 102, start, end);
    ctx.stroke();
  }

  // Secondary thin ivory bracket arcs framing the compound bands
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(243, 238, 220, 0.82)";
  for (const [start, end] of [
    [0.76, Math.PI - 0.76],
    [Math.PI + 0.76, Math.PI * 2 - 0.76],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 102, start, end);
    ctx.stroke();
  }

  // Crisp subtle sidewall ticks so low-speed showroom spin feels mechanical
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "rgba(243, 238, 220, 0.92)";
  ctx.font = "italic 700 17px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("S26 · APEX", 0, -101);
  ctx.rotate(Math.PI);
  ctx.fillText("S26 · RRT4", 0, -101);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSidepodDecalTexture(team) {
  const w = 256;
  const h = 64;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);

  const fg = `#${team.secondary.toString(16).padStart(6, "0")}`;
  drawTeamMark(ctx, team.id, 3, 9, 46, fg);

  ctx.fillStyle = fg;
  ctx.font = "italic 700 34px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`#${team.number}`, 55, 33, 53);

  ctx.fillStyle = "rgba(18, 19, 24, 0.72)";
  ctx.fillRect(114, 46, 136, 5);

  drawTeamWordmark(ctx, team, 114, 30, 136, 32, fg);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

function createNoseNumberTexture(text, fgHex) {
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(18, 19, 24, 0.82)";
  ctx.font = "italic 700 64px 'Barlow Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeText(text, size / 2, size / 2 + 2);
  ctx.fillStyle = `#${fgHex.toString(16).padStart(6, "0")}`;
  ctx.fillText(text, size / 2, size / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

function createPaintRoughness() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(64, 64);
  let seed = 2607;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const shade = 206 + (seed >>> 27);
    pixels.data[i] = shade;
    pixels.data[i + 1] = shade;
    pixels.data[i + 2] = shade;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 5);
  return texture;
}

function createChassisLivery(team, bodyColor, pattern = "factory") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const hex = (color) => "#" + color.toString(16).padStart(6, "0");
  ctx.fillStyle = hex(bodyColor);
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = hex(team.secondary);
  if (pattern === "stripe") ctx.fillRect(115, 0, 26, 512);
  if (pattern === "split") ctx.fillRect(128, 0, 128, 512);

  // U wraps both shoulders. V runs from the nose to the gearbox.
  ctx.beginPath();
  ctx.moveTo(54, 0);
  ctx.lineTo(78, 0);
  ctx.lineTo(76, 204);
  ctx.lineTo(100, 331);
  ctx.lineTo(81, 433);
  ctx.lineTo(74, 512);
  ctx.lineTo(61, 512);
  ctx.lineTo(63, 417);
  ctx.lineTo(35, 304);
  ctx.lineTo(52, 211);
  ctx.closePath();
  ctx.fill();

  // Fine seam lines follow the moulded engine cover and its removable tail panel.
  ctx.fillStyle = "rgba(18, 22, 23, .25)";
  ctx.fillRect(0, 266, 256, 2);
  ctx.fillRect(0, 453, 256, 2);
  ctx.fillStyle = "rgba(251, 241, 218, .13)";
  ctx.fillRect(0, 268, 256, 1);
  ctx.fillRect(0, 455, 256, 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 4;
  return texture;
}

function createSidepodPaint(team, bodyColor, pattern = "factory") {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#" + bodyColor.toString(16).padStart(6, "0");
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = "#303336";
  ctx.beginPath();
  ctx.moveTo(0, 29);
  ctx.lineTo(33, 156);
  ctx.lineTo(54, 256);
  ctx.lineTo(128, 256);
  ctx.lineTo(128, 0);
  ctx.lineTo(64, 0);
  ctx.lineTo(64, 80);
  ctx.lineTo(45, 231);
  ctx.lineTo(0, 119);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#" + team.secondary.toString(16).padStart(6, "0");
  if (pattern === "split") ctx.fillRect(18, 94, 42, 76);
  if (pattern === "stripe") ctx.fillRect(24, 0, 8, 224);
  for (const [edge, direction] of [[3, 1], [61, -1]]) {
    ctx.beginPath();
    ctx.moveTo(edge, 13);
    ctx.lineTo(edge + 10 * direction, 13);
    ctx.lineTo(edge + 24 * direction, 175);
    ctx.lineTo(edge + 19 * direction, 195);
    ctx.closePath();
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 4;
  return texture;
}

function createRearFlapTexture(team) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  const { paint, ink } = getTeamPaint(team.id);
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, width, height);
  drawTeamMark(ctx, team.id, 28, 20, 88, ink);
  drawTeamWordmark(ctx, team, 131, height * 0.54, 349, 63, ink);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createCarMaterials(team, ghostMode, quality = {}) {
  if (ghostMode) {
    const ghostMat = new THREE.MeshBasicMaterial({
      color: RRT4_PALETTE.GOLD,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const ghostDark = new THREE.MeshBasicMaterial({
      color: 0xffdf70,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    return {
      paint: ghostMat,
      chassis: ghostMat,
      pod: ghostMat,
      secondary: ghostDark,
      accent: ghostMat,
      carbon: ghostDark,
      helmet: ghostMat,
      visor: ghostDark,
      tire: ghostDark,
      rim: ghostMat,
      brakeDisc: ghostMat,
      numberMat: ghostMat,
      rearFlap: ghostMat,
      sidepodDecalMat: ghostMat,
      sidewallMat: ghostMat,
    };
  }

  const useClearcoat = Boolean(quality.carClearcoat);
  const useCarNormals = quality.carNormalMap !== false;
  if (!sharedCarbonTex) sharedCarbonTex = createCarbonWeaveTexture();
  if (useCarNormals && !sharedCarbonNormalTex) sharedCarbonNormalTex = createCarbonNormalMap(64);
  if (useCarNormals && !sharedTireNormalTex) sharedTireNormalTex = createTireNormalMap(64);

  if (useCarNormals && !sharedPaintRoughness) sharedPaintRoughness = createPaintRoughness();
  const paintRoughness = useCarNormals ? sharedPaintRoughness : null;
  const bodyColor = team.id === "apex" ? 0xb1302e : team.primary;
  const paintMat = useClearcoat
    ? new THREE.MeshPhysicalMaterial({
        color: bodyColor,
        roughness: paintRoughness ? 0.45 : 0.39,
        roughnessMap: paintRoughness,
        metalness: 0.12,
        clearcoat: 0.72,
        clearcoatRoughness: 0.23,
        envMapIntensity: 1.0,
      })
    : new THREE.MeshStandardMaterial({
        color: bodyColor,
        roughness: paintRoughness ? 0.44 : 0.38,
        roughnessMap: paintRoughness,
        metalness: 0.13,
        envMapIntensity: 0.98,
      });

  const helmetMat = useClearcoat
    ? new THREE.MeshPhysicalMaterial({
        color: team.helmet,
        roughness: 0.14,
        metalness: 0.42,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.4,
      })
    : new THREE.MeshStandardMaterial({
        color: team.helmet,
        roughness: 0.12,
        metalness: 0.48,
        envMapIntensity: 1.35,
      });

  const chassisMat = paintMat.clone();
  chassisMat.color.set(0xffffff);
  chassisMat.map = createChassisLivery(team, bodyColor);
  const podMat = paintMat.clone();
  podMat.color.set(0xffffff);
  podMat.map = createSidepodPaint(team, bodyColor);
  return {
    paint: paintMat,
    chassis: chassisMat,
    pod: podMat,
    secondary: new THREE.MeshStandardMaterial({
      color: team.secondary,
      roughness: 0.32,
      metalness: 0.18,
      envMapIntensity: 1.2,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: team.accent,
      emissive: team.accent,
      emissiveIntensity: 0,
      roughness: 0.3,
      metalness: 0.22,
    }),
    carbon: new THREE.MeshStandardMaterial({
      color: 0x5c626e,
      map: sharedCarbonTex,
      ...(useCarNormals
        ? { normalMap: sharedCarbonNormalTex, normalScale: new THREE.Vector2(0.55, 0.55) }
        : {}),
      roughness: 0.42,
      metalness: 0.34,
    }),
    helmet: helmetMat,
    visor: new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.06, metalness: 0.96 }),
    tire: new THREE.MeshStandardMaterial({
      color: 0x32343d,
      ...(useCarNormals
        ? { normalMap: sharedTireNormalTex, normalScale: new THREE.Vector2(0.52, 0.52) }
        : {}),
      roughness: 0.66,
      metalness: 0.14,
    }),
    rim: new THREE.MeshStandardMaterial({
      color: team.id === "apex" ? 0xc19444 : 0x888d92,
      roughness: 0.37,
      metalness: 0.62,
    }),
    brakeDisc: new THREE.MeshStandardMaterial({
      color: 0x45454e,
      emissive: 0xff4a10,
      emissiveIntensity: 0,
      roughness: 0.35,
      metalness: 0.75,
    }),
    numberMat: new THREE.MeshBasicMaterial({
      map: createNoseNumberTexture(team.number, 0xf3eedc),
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
    }),
    rearFlap: new THREE.MeshStandardMaterial({
      map: createRearFlapTexture(team),
      roughness: 0.52,
      metalness: 0.14,
    }),
    sidepodDecalMat: new THREE.MeshBasicMaterial({
      map: createSidepodDecalTexture(team),
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
    }),
    sidewallMat: new THREE.MeshBasicMaterial({
      map: createTireSidewallTexture(team.accent === 0x25252b ? team.secondary : team.accent),
      transparent: true,
      alphaTest: 0.06,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  };
}

function createWheelAssembly(radius, width, mats, side = 1, ghostMode = false) {
  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  const rimR = radius * 0.64;

  // F1 2026 18-inch low-profile slick tire with wide flat tread
  const tireMesh = new THREE.Mesh(createSculptedTireGeometry(radius, width, 28), mats.tire);
  spinGroup.add(tireMesh);

  // Recessed dark carbon inner barrel + glowing brake disc nested inside rim cavity
  const innerBarrelGeo = new THREE.CylinderGeometry(rimR * 0.92, rimR * 0.92, width * 0.72, 24);
  innerBarrelGeo.rotateZ(Math.PI / 2);
  spinGroup.add(new THREE.Mesh(innerBarrelGeo, mats.carbon));

  const discGeo = new THREE.CylinderGeometry(rimR * 0.74, rimR * 0.74, width * 0.62, 20);
  discGeo.rotateZ(Math.PI / 2);
  const discMesh = new THREE.Mesh(discGeo, mats.brakeDisc);
  discMesh.position.x = side * (width * 0.04);
  spinGroup.add(discMesh);

  // Sculpted concave motorsport rim barrel + machined outer lip flange
  const rimMesh = new THREE.Mesh(createWheelRimGeometry(radius, width, side, 28), mats.rim);
  spinGroup.add(rimMesh);

  // Flush segmented F1/RRT4 compound sidewall graphic (replaces floating torus ring)
  if (!ghostMode) {
    const swGeo = new THREE.PlaneGeometry(radius * 1.94, radius * 1.94);
    const swMesh = new THREE.Mesh(swGeo, mats.sidewallMat);
    swMesh.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    swMesh.position.x = side * (width * 0.514);
    spinGroup.add(swMesh);
  }

  // 5 paired Y-spoke aero blades (10 flattened struts) angled inward into the recessed center hub
  const spokeCount = 5;
  const spokeLen = rimR * 0.68;
  const spokeGeo = new THREE.BoxGeometry(0.018, spokeLen, 0.022);
  for (let i = 0; i < spokeCount; i++) {
    const baseAngle = (i * Math.PI * 2) / spokeCount;
    for (const splay of [-0.17, 0.17]) {
      const spoke = new THREE.Mesh(spokeGeo, mats.rim);
      const midAngle = baseAngle + splay * 0.55;
      const midR = rimR * 0.49;
      spoke.position.set(
        side * (width * 0.315),
        Math.cos(midAngle) * midR,
        Math.sin(midAngle) * midR,
      );
      spoke.rotation.order = "XZY";
      spoke.rotation.x = baseAngle + splay;
      // Slight dish angle pulling spokes forward to the outer rim flange
      spoke.rotation.z = side * -0.18;
      spinGroup.add(spoke);
    }
  }

  // Recessed machined center hub collar + tapered anodized centerlock nut
  const hubCollarGeo = new THREE.CylinderGeometry(rimR * 0.28, rimR * 0.32, width * 0.24, 16);
  hubCollarGeo.rotateZ(Math.PI / 2);
  const hubCollar = new THREE.Mesh(hubCollarGeo, mats.carbon);
  hubCollar.position.x = side * (width * 0.27);
  spinGroup.add(hubCollar);

  const nutBaseGeo = new THREE.CylinderGeometry(0.044, 0.056, 0.075, 10);
  nutBaseGeo.rotateZ(Math.PI / 2);
  const nutBase = new THREE.Mesh(nutBaseGeo, mats.rim);
  nutBase.position.x = side * (width * 0.34);
  spinGroup.add(nutBase);

  const centerNutGeo = new THREE.CylinderGeometry(0.028, 0.04, 0.085, 6);
  centerNutGeo.rotateZ(Math.PI / 2);
  const centerNut = new THREE.Mesh(centerNutGeo, mats.accent);
  centerNut.position.x = side * (width * 0.375);
  spinGroup.add(centerNut);

  // Inner carbon brake cooling duct drum (tucked cleanly inside the wheel)
  if (!ghostMode) {
    const ductGeo = new THREE.CylinderGeometry(rimR * 0.72, rimR * 0.78, width * 0.26, 16);
    ductGeo.rotateZ(Math.PI / 2);
    const duct = new THREE.Mesh(ductGeo, mats.carbon);
    duct.position.set(-side * (width * 0.44), 0.0, 0.0);
    steerPivot.add(duct);

    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, radius * 0.56, radius * 0.34),
      mats.carbon,
    );
    caliper.position.set(-side * (width * 0.42), 0.04, 0.09);
    steerPivot.add(caliper);
  }

  steerPivot.add(spinGroup);
  mergeStaticMeshesByMaterial(spinGroup);
  return { steerPivot, spinGroup };
}

function buildBodyAssembly(mats, isPlayer, ghostMode) {
  const body = new THREE.Group();

  // Contoured Venturi floor with real coke-bottle cutout clearing both rear tires cleanly
  const floorGeo = createExtrudedProfile(
    [
      [-0.36, -1.68],
      [-0.78, -0.78],
      [-0.76, 0.72],
      [-0.53, 0.94],
      [-0.52, 1.96],
      [0.52, 1.96],
      [0.53, 0.94],
      [0.76, 0.72],
      [0.78, -0.78],
      [0.36, -1.68],
    ],
    0.045,
    0.015,
  );
  floorGeo.rotateX(Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, mats.carbon);
  floor.position.set(0, 0.125, 0.14);
  body.add(floor);

  // Smooth Catmull-Rom lofted monocoque -> airbox roll-hoop -> coke-bottle tail
  const hullStations = subdivideHullStations(
    [
      { z: -2.44, halfW: 0.058, topY: 0.215, chineY: 0.195, bottomY: 0.175, crownExp: 0.85 },
      { z: -2.02, halfW: 0.145, topY: 0.305, chineY: 0.235, bottomY: 0.175, crownExp: 0.78 },
      { z: -1.38, halfW: 0.225, topY: 0.43, chineY: 0.3, bottomY: 0.145, crownExp: 0.72 },
      { z: -0.68, halfW: 0.295, topY: 0.54, chineY: 0.35, bottomY: 0.13, crownExp: 0.7 },
      { z: -0.08, halfW: 0.33, topY: 0.52, chineY: 0.34, bottomY: 0.125, crownExp: 0.7 },
      { z: 0.38, halfW: 0.29, topY: 0.90, chineY: 0.45, bottomY: 0.125, crownExp: 0.52 },
      { z: 0.91, halfW: 0.215, topY: 0.71, chineY: 0.39, bottomY: 0.128, crownExp: 0.68 },
      { z: 1.49, halfW: 0.137, topY: 0.45, chineY: 0.29, bottomY: 0.14, crownExp: 0.73 },
      { z: 2.04, halfW: 0.092, topY: 0.33, chineY: 0.24, bottomY: 0.17, crownExp: 0.68 },
    ],
    3,
  );
  const hull = new THREE.Mesh(createLoftedHullGeometry(hullStations, 20), mats.chassis);
  hull.castShadow = !ghostMode;
  body.add(hull);

  if (!ghostMode) {
    const noseBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), mats.numberMat);
    // Negative pitch tilt aligns plane normal [0, +0.975, -0.223] parallel to rising nosecone slope
    noseBadge.rotation.x = -Math.PI / 2 - 0.225;
    noseBadge.position.set(0, 0.412, -1.56);
    body.add(noseBadge);
  }

  // Sculpted undercut F1 sidepods + curved floor edge wing blades
  for (const side of [-1, 1]) {
    const podStations = subdivideHullStations(
      [
        { z: -0.44, halfW: 0.2, topY: 0.47, chineY: 0.35, bottomY: 0.2, offsetX: side * 0.45 },
        { z: 0.04, halfW: 0.275, topY: 0.51, chineY: 0.36, bottomY: 0.165, offsetX: side * 0.51 },
        { z: 0.65, halfW: 0.25, topY: 0.47, chineY: 0.33, bottomY: 0.155, offsetX: side * 0.47 },
        { z: 1.25, halfW: 0.18, topY: 0.39, chineY: 0.27, bottomY: 0.15, offsetX: side * 0.36 },
        { z: 1.72, halfW: 0.095, topY: 0.3, chineY: 0.22, bottomY: 0.155, offsetX: side * 0.21 },
      ],
      3,
    );
    const pod = new THREE.Mesh(createLoftedHullGeometry(podStations, 16), mats.pod);
    pod.castShadow = !ghostMode;
    body.add(pod);

    // Sculpted wide F1 radiator scoop: overhanging painted brow lip above dark recessed inlet cavity
    const intakeCavityGeo = createExtrudedProfile(
      [
        [-0.205, -0.068],
        [0.205, -0.048],
        [0.185, 0.056],
        [-0.185, 0.06],
      ],
      0.09,
      0.008,
    );
    const intake = new THREE.Mesh(intakeCavityGeo, mats.carbon);
    intake.position.set(side * 0.465, 0.345, -0.435);
    intake.rotation.y = side * 0.08;
    body.add(intake);

    const browGeo = createExtrudedProfile(
      [
        [-0.225, -0.02],
        [0.225, -0.015],
        [0.21, 0.03],
        [-0.21, 0.034],
      ],
      0.14,
      0.01,
    );
    const intakeBrow = new THREE.Mesh(browGeo, mats.paint);
    intakeBrow.position.set(side * 0.465, 0.422, -0.455);
    intakeBrow.rotation.y = side * 0.08;
    intakeBrow.rotation.x = 0.08;
    body.add(intakeBrow);

    // Sidepod undercut floor bargeboard vane framing the cooling mouth
    const vaneGeo = createExtrudedProfile(
      [
        [-0.16, -0.14],
        [0.14, -0.14],
        [0.08, 0.14],
        [-0.08, 0.12],
      ],
      0.02,
      0.005,
    );
    vaneGeo.rotateY(Math.PI / 2);
    const vane = new THREE.Mesh(vaneGeo, mats.carbon);
    vane.position.set(side * 0.675, 0.255, -0.53);
    vane.rotation.y = -side * 0.14;
    body.add(vane);

    // Curved upturned outer Venturi floor edge wing
    const edgeWing = createStrutMesh(
      [side * 0.77, 0.16, -0.58],
      [side * 0.77, 0.15, 0.92],
      0.024,
      mats.carbon,
    );
    body.add(edgeWing);

    // Sculpted teardrop aero mirror pod on dual vane stays + sidepod cooling louver vents
    const mirrorGeo = new THREE.SphereGeometry(0.068, 12, 8);
    mirrorGeo.scale(1.25, 0.48, 0.72);
    const mirror = new THREE.Mesh(mirrorGeo, mats.paint);
    mirror.position.set(side * 0.49, 0.615, -0.42);
    const mirrorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.026, 0.014), mats.carbon);
    mirrorGlass.position.set(side * 0.49, 0.615, -0.37);
    const stalk = createAeroWishboneMesh(
      [side * 0.25, 0.49, -0.4],
      [side * 0.485, 0.612, -0.42],
      0.018,
      0.008,
      mats.carbon,
    );
    const outerVane = createAeroWishboneMesh(
      [side * 0.5, 0.43, -0.42],
      [side * 0.49, 0.612, -0.42],
      0.016,
      0.007,
      mats.carbon,
    );
    body.add(mirror, mirrorGlass, stalk, outerVane);

    for (let g = 0; g < 4; g++) {
      const gill = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.016, 0.045), mats.carbon);
      gill.position.set(side * (0.48 - g * 0.012), 0.485 - g * 0.012, 0.14 + g * 0.11);
      gill.rotation.x = 0.25;
      body.add(gill);
    }

    // Crisp arcade RRT4 number + fictional sponsor graphic decal along both outer sidepod flanks
    if (!ghostMode) {
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.135), mats.sidepodDecalMat);
      decal.position.set(side * 0.785, 0.302, 0.22);
      decal.rotation.y = side * (Math.PI / 2 - 0.1);
      body.add(decal);
    }
  }

  // Recessed airbox intake arch seated flush against the roll-hoop front slope (zero protruding cylinder)
  const airboxHole = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.09, 0.06, 14), mats.carbon);
  airboxHole.rotation.x = Math.PI / 2;
  airboxHole.scale.set(1.06, 0.88, 1.0);
  airboxHole.position.set(0, 0.822, 0.295);
  const airboxArch = new THREE.Mesh(
    new THREE.TorusGeometry(0.098, 0.02, 8, 16, Math.PI),
    mats.paint,
  );
  airboxArch.position.set(0, 0.812, 0.278);
  airboxArch.rotation.x = -0.22;
  body.add(airboxHole, airboxArch);

  // Subtle recessed cockpit collar nested cleanly inside the tub shoulders (zero floating red crescent)
  const cockpitCollar = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.026, 8, 18), mats.carbon);
  cockpitCollar.rotation.x = Math.PI / 2;
  cockpitCollar.scale.set(0.92, 1.32, 0.65);
  cockpitCollar.position.set(0, 0.512, -0.02);
  body.add(cockpitCollar);

  // Thin removable spine panel, dropping away to expose the exhaust and gearbox.
  const finGeo = createExtrudedProfile(
    [
      [-0.50, 0.22],
      [-0.25, 0.15],
      [0.43, -0.04],
      [0.51, -0.15],
      [-0.5, -0.15],
    ],
    0.018,
    0.005,
  );
  finGeo.rotateY(-Math.PI / 2);
  const fin = new THREE.Mesh(finGeo, mats.carbon);
  fin.position.set(0, 0.688, 0.98);
  body.add(fin);

  // T-Cam mounted directly into airbox roll-hoop with zero air gap or protruding notch
  const tCamStalk = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.056, 0.064), mats.carbon);
  tCamStalk.position.set(0, 0.916, 0.38);
  const tCamPod = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.034, 0.088), mats.carbon);
  tCamPod.position.set(0, 0.946, 0.38);
  const tCamLedMat = ghostMode
    ? mats.paint
    : new THREE.MeshStandardMaterial({
        color: RRT4_PALETTE.PETROL_GREEN,
        emissive: 0x00e5ff,
        emissiveIntensity: 1.6,
      });
  const tCamLed = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.096), tCamLedMat);
  tCamLed.position.set(0, 0.946, 0.38);
  body.add(tCamStalk, tCamPod, tCamLed);

  // Integrated recessed cockpit survival cell + padded headrest + F1 steering wheel + Halo
  const cockpitRim = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.036, 8, 22), mats.carbon);
  cockpitRim.rotation.x = Math.PI / 2;
  cockpitRim.scale.set(0.88, 1.48, 0.68);
  cockpitRim.position.set(0, 0.515, -0.07);
  body.add(cockpitRim);

  // Deep recessed carbon tub floor and side bolsters (eliminates flat floating disc look)
  const cockpitFloor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.66), mats.carbon);
  cockpitFloor.position.set(0, 0.42, -0.06);
  const cockpitWallL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.62), mats.carbon);
  cockpitWallL.position.set(-0.19, 0.48, -0.06);
  cockpitWallL.rotation.z = -0.14;
  const cockpitWallR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.62), mats.carbon);
  cockpitWallR.position.set(0.19, 0.48, -0.06);
  cockpitWallR.rotation.z = 0.14;
  const cockpitBulkhead = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.05), mats.carbon);
  cockpitBulkhead.position.set(0, 0.48, -0.37);
  body.add(cockpitFloor, cockpitWallL, cockpitWallR, cockpitBulkhead);

  // Sculpted U-shaped F1 headrest padding framing the helmet
  const headrestBack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.135, 0.11), mats.carbon);
  headrestBack.position.set(0, 0.58, 0.185);
  const headrestPadL = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.115, 0.25), mats.secondary);
  headrestPadL.position.set(-0.168, 0.562, 0.065);
  headrestPadL.rotation.y = 0.1;
  const headrestPadR = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.115, 0.25), mats.secondary);
  headrestPadR.position.set(0.168, 0.562, 0.065);
  headrestPadR.rotation.y = -0.1;
  const headrestTrim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.022, 0.08), mats.accent);
  headrestTrim.position.set(0, 0.642, 0.175);
  body.add(headrestBack, headrestPadL, headrestPadR, headrestTrim);

  // Driver shoulders / fireproof suit torso + HANS device collar + twin racing harness straps
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.11, 0.22), mats.carbon);
  torso.position.set(0, 0.495, 0.02);
  const shoulderGeo = new THREE.SphereGeometry(0.085, 10, 8);
  shoulderGeo.scale(1.15, 0.68, 1.05);
  const shoulderL = new THREE.Mesh(shoulderGeo, mats.secondary);
  shoulderL.position.set(-0.11, 0.535, 0.0);
  const shoulderR = new THREE.Mesh(shoulderGeo, mats.secondary);
  shoulderR.position.set(0.11, 0.535, 0.0);
  const hansCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.105, 0.02, 7, 16, Math.PI * 1.25),
    mats.carbon,
  );
  hansCollar.rotation.x = Math.PI / 2 - 0.2;
  hansCollar.rotation.z = -Math.PI * 0.125;
  hansCollar.position.set(0, 0.56, 0.02);
  const harnessL = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.24), mats.accent);
  harnessL.position.set(-0.072, 0.558, -0.055);
  harnessL.rotation.x = 0.28;
  const harnessR = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.24), mats.accent);
  harnessR.position.set(0.072, 0.558, -0.055);
  harnessR.rotation.x = 0.28;
  body.add(torso, shoulderL, shoulderR, hansCollar, harnessL, harnessR);

  // Tilted steering column + F1 butterfly steering wheel with glowing OLED telemetry screen & shift LEDs
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0, 0.565, -0.255);
  wheelGroup.rotation.x = -0.32;
  const wheelColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.16, 8), mats.carbon);
  wheelColumn.rotation.x = Math.PI / 2;
  wheelColumn.position.set(0, -0.01, -0.07);
  const wheelPlate = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.1, 0.022), mats.carbon);
  const gripGeo = new THREE.BoxGeometry(0.032, 0.095, 0.03);
  const gripL = new THREE.Mesh(gripGeo, mats.tire);
  gripL.position.set(-0.102, -0.004, 0.005);
  gripL.rotation.z = 0.08;
  const gripR = new THREE.Mesh(gripGeo, mats.tire);
  gripR.position.set(0.102, -0.004, 0.005);
  gripR.rotation.z = -0.08;
  const oledMat = ghostMode
    ? mats.paint
    : new THREE.MeshBasicMaterial({ color: 0x2de2e6 });
  const oledScreen = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.046, 0.008), oledMat);
  oledScreen.position.set(0, 0.012, 0.012);
  const shiftLedMat = ghostMode
    ? mats.paint
    : new THREE.MeshBasicMaterial({ color: 0xffb900 });
  const shiftLeds = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.01, 0.008), shiftLedMat);
  shiftLeds.position.set(0, 0.042, 0.013);
  wheelGroup.add(wheelColumn, wheelPlate, gripL, gripR, oledScreen, shiftLeds);
  body.add(wheelGroup);

  const haloGeo = createCurvedHaloGeometry(
    [
      [-0.22, 0.51, 0.26],
      [-0.26, 0.65, -0.02],
      [-0.17, 0.72, -0.28],
      [0, 0.73, -0.37],
      [0.17, 0.72, -0.28],
      [0.26, 0.65, -0.02],
      [0.22, 0.51, 0.26],
    ],
    26,
    0.026,
  );
  const haloPillar = createStrutMesh([0, 0.49, -0.52], [0, 0.725, -0.37], 0.024, mats.carbon);
  const haloBaseFairing = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.045, 0.14), mats.carbon);
  haloBaseFairing.position.set(0, 0.495, -0.495);
  haloBaseFairing.rotation.x = 0.25;
  body.add(new THREE.Mesh(haloGeo, mats.carbon), haloPillar, haloBaseFairing);

  // Exposed gearbox and open diffuser channels under the removable rear bodywork.
  const gearbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.185, 0.16, 0.46),
    mats.carbon,
  );
  gearbox.position.set(0, 0.259, 1.86);
  gearbox.rotation.x = -0.16;
  const ramp = new THREE.Mesh(
    createLoftedWingGeometry([
      { x: -0.482, y: 0.14, z: 1.91, chord: 0.60, thickness: 0.023, camber: 0.018 },
      { x: 0, y: 0.187, z: 1.94, chord: 0.66, thickness: 0.023, camber: 0.027 },
      { x: 0.482, y: 0.14, z: 1.91, chord: 0.60, thickness: 0.023, camber: 0.018 },
    ]),
    mats.carbon,
  );
  ramp.geometry.translate(0, 0, -1.94);
  ramp.rotation.x = -0.12;
  ramp.position.z = 1.94;
  body.add(gearbox, ramp);

  for (const x of [-0.47, -0.32, -0.153, 0.153, 0.32, 0.47]) {
    const strake = new THREE.Mesh(
      createExtrudedProfile([[-0.21, -0.032], [0.24, -0.031], [0.30, 0.033], [0.18, 0.102], [-0.21, 0.018]], 0.012, 0.003),
      mats.carbon,
    );
    strake.rotation.y = -Math.PI / 2 + x * 0.17;
    strake.position.set(x, 0.089, 1.92);
    body.add(strake);
  }

  const exhaustRing = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.054, 0.16, 14), mats.rim);
  exhaustRing.rotation.x = Math.PI / 2;
  exhaustRing.position.set(0, 0.32, 1.98);
  const exhaustBore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.17, 12),
    mats.carbon,
  );
  exhaustBore.rotation.x = Math.PI / 2;
  exhaustBore.position.set(0, 0.32, 1.985);
  body.add(exhaustRing, exhaustBore);

  const exhaustMat = new THREE.MeshBasicMaterial({
    color: 0xff8a24,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const exhaustGlow = new THREE.Mesh(
    new THREE.ConeGeometry(0.068, 0.52, 10).translate(0, 0.26, 0),
    exhaustMat,
  );
  exhaustGlow.rotation.x = Math.PI / 2;
  exhaustGlow.position.set(0, 0.32, 2.06);
  const exhaustCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff0c4,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const exhaustCore = new THREE.Mesh(
    new THREE.ConeGeometry(0.04, 0.24, 8).translate(0, 0.12, 0),
    exhaustCoreMat,
  );
  exhaustCore.rotation.x = Math.PI / 2;
  exhaustCore.position.set(0, 0.32, 2.06);
  body.add(exhaustGlow, exhaustCore);

  const driver = new THREE.Group();
  driver.position.set(0, 0.535, -0.02);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.142, 20, 16), mats.helmet);
  helmet.scale.set(0.95, 1.0, 1.12);
  helmet.position.set(0, 0.095, 0);
  // Closed flush glossy visor hugging helmet curvature (zero open cylinder edges)
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 18, 12, Math.PI * 0.16, Math.PI * 0.68, 1.08, 0.42),
    mats.visor,
  );
  visor.scale.set(0.95, 1.0, 1.13);
  visor.position.set(0, 0.095, 0);
  visor.rotation.y = Math.PI;
  const brow = new THREE.Mesh(
    new THREE.SphereGeometry(0.144, 20, 3, 0, Math.PI * 2, 0.93, 0.14),
    mats.secondary,
  );
  brow.scale.copy(helmet.scale);
  brow.position.copy(helmet.position);
  // Modern F1 rear helmet aero spoiler lip
  const helmetSpoiler = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.032, 0.085), mats.accent);
  helmetSpoiler.position.set(0, 0.165, 0.115);
  helmetSpoiler.rotation.x = -0.35;
  driver.add(helmet, visor, brow, helmetSpoiler);
  body.add(driver);

  return {
    body,
    driver,
    tCamLed,
    tCamLedMat,
    exhaustMat,
    exhaustCoreMat,
    exhaustGlow,
    exhaustCore,
  };
}

function buildWingsAndSuspension(mats, isPlayer, ghostMode) {
  // Inverted-camber swept gull-wing multi-element F1 Front Wing (downforce rake: low front, high rear)
  const frontWing = new THREE.Group();
  const fwMainGeo = createLoftedWingGeometry([
    { x: -0.94, y: 0.14, z: -2.28, chord: 0.36, thickness: 0.026, camber: -0.016 },
    { x: -0.45, y: 0.125, z: -2.38, chord: 0.42, thickness: 0.03, camber: -0.02 },
    { x: 0.0, y: 0.118, z: -2.44, chord: 0.46, thickness: 0.032, camber: -0.022 },
    { x: 0.45, y: 0.125, z: -2.38, chord: 0.42, thickness: 0.03, camber: -0.02 },
    { x: 0.94, y: 0.14, z: -2.28, chord: 0.36, thickness: 0.026, camber: -0.016 },
  ]);
  const fwMain = new THREE.Mesh(fwMainGeo, mats.secondary);
  frontWing.add(fwMain);

  // Split upper front wing flaps flanking the nosecone (front low, rear pitched UP for downforce)
  const fwFlap = new THREE.Group();
  fwFlap.position.set(0, 0.178, -2.18);
  fwFlap.rotation.x = -0.24;
  const fwFlapLeftGeo = createLoftedWingGeometry([
    { x: -0.945, y: 0.008, z: 0.04, chord: 0.2, thickness: 0.02, camber: -0.016 },
    { x: -0.42, y: 0.0, z: -0.04, chord: 0.22, thickness: 0.022, camber: -0.018 },
    { x: -0.105, y: -0.005, z: -0.05, chord: 0.17, thickness: 0.018, camber: -0.012 },
  ]);
  const fwFlapRightGeo = createLoftedWingGeometry([
    { x: 0.105, y: -0.005, z: -0.05, chord: 0.17, thickness: 0.018, camber: -0.012 },
    { x: 0.42, y: 0.0, z: -0.04, chord: 0.22, thickness: 0.022, camber: -0.018 },
    { x: 0.945, y: 0.008, z: 0.04, chord: 0.2, thickness: 0.02, camber: -0.016 },
  ]);
  fwFlap.add(
    new THREE.Mesh(fwFlapLeftGeo, mats.accent),
    new THREE.Mesh(fwFlapRightGeo, mats.accent),
  );
  frontWing.add(fwFlap);

  // Sculpted F1 2026 front wing endplates: low swept leading edge (-Z), tall upright trailing edge (+Z)
  const fwEndGeo = createExtrudedProfile(
    [
      [-0.36, -0.09],
      [0.24, -0.09],
      [0.32, 0.04],
      [0.28, 0.16],
      [-0.04, 0.135],
      [-0.24, 0.05],
    ],
    0.026,
    0.01,
  );
  fwEndGeo.rotateY(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const endplate = new THREE.Mesh(fwEndGeo, mats.paint);
    endplate.position.set(side * 0.945, 0.205, -2.24);
    endplate.rotation.z = -side * 0.1;
    const diveplane = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.014, 0.25), mats.accent);
    diveplane.position.set(side * 0.968, 0.21, -2.22);
    diveplane.rotation.x = -0.14;
    diveplane.rotation.z = -side * 0.1;
    // Slim vertical blade pylons tucked cleanly beneath the narrow nose tip (never bulging out the sides)
    const fwPylon = createAeroWishboneMesh(
      [side * 0.038, 0.192, -2.26],
      [side * 0.042, 0.118, -2.36],
      0.011,
      0.036,
      mats.carbon,
    );
    frontWing.add(endplate, diveplane, fwPylon);
  }

  // Sculpted Rear Wing + Lower Beam Wing + Twin Swan-Neck Pylons
  const rearWing = new THREE.Group();

  const beamGeo = createLoftedWingGeometry([
    { x: -0.585, y: 0.388, z: 1.98, chord: 0.22, thickness: 0.024, camber: 0.02 },
    { x: 0.0, y: 0.405, z: 2.02, chord: 0.24, thickness: 0.026, camber: 0.022 },
    { x: 0.585, y: 0.388, z: 1.98, chord: 0.22, thickness: 0.024, camber: 0.02 },
  ]);
  rearWing.add(new THREE.Mesh(beamGeo, mats.carbon));

  const rwMainGeo = createLoftedWingGeometry([
    { x: -0.59, y: 0.85, z: 2.02, chord: 0.28, thickness: 0.032, camber: 0.028 },
    { x: 0.0, y: 0.875, z: 2.05, chord: 0.32, thickness: 0.036, camber: 0.034 },
    { x: 0.59, y: 0.85, z: 2.02, chord: 0.28, thickness: 0.032, camber: 0.028 },
  ]);
  const rwMain = new THREE.Mesh(rwMainGeo, mats.carbon);
  rwMain.castShadow = !ghostMode;

  const rwFlap = new THREE.Group();
  rwFlap.name = "RearWingFlap";
  rwFlap.position.set(0, 0.934, 2.035);
  rwFlap.rotation.x = REAR_FLAP_CORNER_ANGLE;
  const rwFlapGeo = createLoftedWingGeometry([
    { x: -0.575, y: 0, z: 0.099, chord: 0.198, thickness: 0.016, camber: 0.012 },
    { x: 0.0, y: 0, z: 0.115, chord: 0.23, thickness: 0.022, camber: 0.016 },
    { x: 0.575, y: 0, z: 0.099, chord: 0.198, thickness: 0.016, camber: 0.012 },
  ]);
  const rwFlapMesh = new THREE.Mesh(rwFlapGeo, mats.rearFlap);
  rwFlapMesh.castShadow = !ghostMode;
  rwFlap.add(rwFlapMesh);
  const hingeGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.052, 8);
  hingeGeo.rotateZ(Math.PI / 2);

  // Cutaway under the trailing edge exposes the separate beam wing.
  const rwEndGeo = createExtrudedProfile(
    [
      [0.09, -0.31],
      [0.22, -0.31],
      [0.26, -0.1],
      [0.29, 0.14],
      [0.15, 0.31],
      [-0.08, 0.32],
      [-0.26, 0.24],
      [-0.24, 0.09],
      [-0.11, -0.035],
    ],
    0.026,
    0.01,
  );
  rwEndGeo.rotateY(Math.PI / 2);

  for (const side of [-1, 1]) {
    const pylon = createAeroWishboneMesh(
      [side * 0.075, 0.42, 1.76],
      [side * 0.09, 0.87, 2.01],
      0.018,
      0.048,
      mats.carbon,
    );
    const endplate = new THREE.Mesh(rwEndGeo, mats.paint);
    endplate.position.set(side * 0.59, 0.72, 2.0);
    const hinge = new THREE.Mesh(hingeGeo.clone(), mats.carbon);
    hinge.position.copy(rwFlap.position);
    hinge.position.x = side * 0.58;
    rearWing.add(pylon, endplate, hinge);
    if (!ghostMode) {
      const raceNumber = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), mats.numberMat);
      raceNumber.rotation.y = (side * Math.PI) / 2;
      raceNumber.position.set(side * 0.606, 0.735, 1.94);
      rearWing.add(raceNumber);
    }
  }
  hingeGeo.dispose();
  rearWing.add(rwMain, rwFlap);

  // Flattened carbon airfoil double-wishbone A-arms, front pushrods, and rear pull-rods
  // Grouped into 4 corner pivots anchored at the monocoque mount so arms articulate live with wheel travel.
  const suspension = new THREE.Group();
  const suspArms = {};

  function buildCornerArmPivot(key, side, pivotX, pivotY, pivotZ, span, struts) {
    const pivot = new THREE.Group();
    pivot.position.set(pivotX, pivotY, pivotZ);
    for (const [from, to, width, height] of struts) {
      pivot.add(
        createAeroWishboneMesh(
          [from[0] - pivotX, from[1] - pivotY, from[2] - pivotZ],
          [to[0] - pivotX, to[1] - pivotY, to[2] - pivotZ],
          width,
          height,
          mats.carbon,
        ),
      );
    }
    mergeStaticMeshesByMaterial(pivot);
    suspension.add(pivot);
    suspArms[key] = { pivot, side, span };
    return pivot;
  }

  for (const side of [-1, 1]) {
    const sideKey = side < 0 ? "Left" : "Right";
    buildCornerArmPivot(`front${sideKey}`, side, side * 0.16, 0.31, -1.48, 0.5, [
      [[side * 0.18, 0.34, -1.28], [side * 0.665, 0.35, -1.48], 0.028, 0.012],
      [[side * 0.14, 0.22, -1.64], [side * 0.665, 0.32, -1.48], 0.028, 0.012],
      [[side * 0.17, 0.39, -1.36], [side * 0.66, 0.26, -1.48], 0.018, 0.009],
    ]);
    buildCornerArmPivot(`rear${sideKey}`, side, side * 0.1, 0.28, 1.52, 0.53, [
      [[side * 0.11, 0.34, 1.32], [side * 0.63, 0.36, 1.52], 0.03, 0.013],
      [[side * 0.08, 0.21, 1.7], [side * 0.63, 0.33, 1.52], 0.03, 0.013],
      [[side * 0.12, 0.22, 1.48], [side * 0.625, 0.39, 1.52], 0.017, 0.009],
    ]);
  }

  const rearLightMat = ghostMode
    ? mats.paint
    : new THREE.MeshStandardMaterial({
        color: 0xff2222,
        emissive: 0xff1111,
        emissiveIntensity: 0.4,
        roughness: 0.2,
      });
  const rearLight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.085, 0.045), rearLightMat);
  rearLight.position.set(0, 0.23, 2.12);

  if (!sharedHaloTex)
    sharedHaloTex = createRadialTexture("rgba(255, 110, 60, 0.7)", "rgba(255, 60, 20, 0)");
  const lightHaloMat = new THREE.MeshBasicMaterial({
    map: sharedHaloTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lightHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), lightHaloMat);
  lightHalo.position.set(0, 0.23, 2.16);

  return {
    frontWing,
    rearWing,
    suspension,
    suspArms,
    rearLight,
    lightHalo,
    fwFlap,
    rwFlap,
    rearLightMat,
    lightHaloMat,
  };
}

function pruneEmptyGroups(node) {
  for (const child of [...node.children]) {
    pruneEmptyGroups(child);
    if (child.isGroup && !child.children.length) node.remove(child);
  }
}

export function createFormulaCarMesh(
  teamId = "apex",
  isPlayer = false,
  { ghostMode = false, compact = false, quality = {} } = {},
) {
  const team = TEAMS.find((t) => t.id === teamId) ?? TEAMS[0];
  const root = new THREE.Group();
  root.name = ghostMode ? "GhostFormulaCar" : "FormulaCar";
  const mats = createCarMaterials(team, ghostMode, quality);
  function setLivery({ primary, secondary, pattern } = {}) {
    if (ghostMode) return;
    const bodyColor = primary ?? (team.id === "apex" ? 0xb1302e : team.primary);
    const scheme = { ...team, secondary: secondary ?? team.secondary };
    mats.paint.color.set(bodyColor);
    mats.secondary.color.set(scheme.secondary);
    mats.chassis.map.dispose();
    mats.chassis.map = createChassisLivery(scheme, bodyColor, pattern);
    mats.pod.map.dispose();
    mats.pod.map = createSidepodPaint(scheme, bodyColor, pattern);
  }

  if (!ghostMode) {
    if (!sharedBlobTex)
      sharedBlobTex = createRadialTexture("rgba(1, 2, 5, 0.96)", "rgba(1, 2, 5, 0)", 64, 128);
    if (!sharedCoreAoTex)
      sharedCoreAoTex = createRadialTexture("rgba(0, 0, 2, 1.0)", "rgba(0, 0, 2, 0)", 64, 128);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.65, 6.75),
      new THREE.MeshBasicMaterial({
        map: sharedBlobTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.044;
    shadowPlane.renderOrder = 2;
    const coreAoPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.68, 5.25),
      new THREE.MeshBasicMaterial({
        map: sharedCoreAoTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    coreAoPlane.rotation.x = -Math.PI / 2;
    coreAoPlane.position.y = 0.052;
    coreAoPlane.renderOrder = 3;
    const tireShadowMat = new THREE.MeshBasicMaterial({
      map: sharedCoreAoTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    const tireShadowGeo = new THREE.PlaneGeometry(0.95, 1.38);
    const tireSpots = [
      [-0.86, -1.62],
      [0.86, -1.62],
      [-0.92, 1.54],
      [0.92, 1.54],
    ];
    for (const [tx, tz] of tireSpots) {
      const ts = new THREE.Mesh(tireShadowGeo, tireShadowMat);
      ts.rotation.x = -Math.PI / 2;
      ts.position.set(tx, 0.056, tz);
      ts.renderOrder = 4;
      root.add(ts);
    }
    root.add(shadowPlane, coreAoPlane);
  }

  const sprungGroup = new THREE.Group();
  root.add(sprungGroup);

  const {
    body,
    driver,
    tCamLed,
    tCamLedMat,
    exhaustMat,
    exhaustCoreMat,
    exhaustGlow,
    exhaustCore,
  } = buildBodyAssembly(mats, isPlayer, ghostMode);
  const aero = buildWingsAndSuspension(mats, isPlayer, ghostMode);
  sprungGroup.add(
    body,
    aero.frontWing,
    aero.rearWing,
    aero.suspension,
    aero.rearLight,
    aero.lightHalo,
  );

  mergeStaticMeshesByMaterial(sprungGroup, {
    exclude: new Set([
      driver,
      tCamLed,
      exhaustGlow,
      exhaustCore,
      aero.fwFlap,
      aero.rwFlap,
      aero.rearLight,
      aero.lightHalo,
      aero.suspArms.frontLeft.pivot,
      aero.suspArms.frontRight.pivot,
      aero.suspArms.rearLeft.pivot,
      aero.suspArms.rearRight.pivot,
    ]),
  });

  const frontLeft = createWheelAssembly(0.34, 0.295, mats, -1, ghostMode);
  frontLeft.steerPivot.position.set(-0.80, 0.34, -1.48);
  const frontRight = createWheelAssembly(0.34, 0.295, mats, 1, ghostMode);
  frontRight.steerPivot.position.set(0.80, 0.34, -1.48);
  const rearLeft = createWheelAssembly(0.355, 0.395, mats, -1, ghostMode);
  rearLeft.steerPivot.position.set(-0.815, 0.355, 1.52);
  const rearRight = createWheelAssembly(0.355, 0.395, mats, 1, ghostMode);
  rearRight.steerPivot.position.set(0.815, 0.355, 1.52);

  root.add(frontLeft.steerPivot, frontRight.steerPivot, rearLeft.steerPivot, rearRight.steerPivot);

  // Group rival static parts by paint on small screens while keeping wheels, wing flap, and exhaust live.
  if (compact) {
    mergeStaticMeshesByMaterial(root, {
      exclude: new Set([
        exhaustGlow,
        exhaustCore,
        aero.rwFlap,
        frontLeft.steerPivot,
        frontRight.steerPivot,
        rearLeft.steerPivot,
        rearRight.steerPivot,
      ]),
    });
    pruneEmptyGroups(root);
  }

  return {
    root,
    compact,
    sprungGroup,
    driver,
    fwFlap: aero.fwFlap,
    rwFlap: aero.rwFlap,
    accentMat: mats.accent,
    surfaceMaterials: [
      mats.paint,
      mats.chassis,
      mats.pod,
      mats.secondary,
      mats.carbon,
      mats.helmet,
      mats.rim,
      mats.rearFlap,
    ].map((material) => ({
      material,
      color: material.color.clone(),
      envIntensity: material.envMapIntensity ?? 1,
    })),
    shade: 0,
    shadeTime: null,
    brakeDiscMat: mats.brakeDisc,
    tCamLedMat,
    exhaustMat,
    exhaustCoreMat,
    exhaustGlow,
    rearLightMat: aero.rearLightMat,
    lightHaloMat: aero.lightHaloMat,
    wheels: { frontLeft, frontRight, rearLeft, rearRight },
    suspArms: aero.suspArms,
    susp: {
      y: 0,
      vy: 0,
      pitch: 0,
      vPitch: 0,
      roll: 0,
      vRoll: 0,
      wheelY: { fl: 0, fr: 0, rl: 0, rr: 0 },
      wheelVy: { fl: 0, fr: 0, rl: 0, rr: 0 },
      rearSpinOffset: 0,
      lastGear: 1,
      lastWallHit: 0,
      lastCarHit: 0,
      lastTime: null,
    },
    setLivery,
    ghostMode,
  };
}

export function updateFormulaCarVisual(
  rig,
  carState,
  sample,
  elapsedTime,
  isCountdown = false,
  beatPulse = 0,
) {
  if (sample) {
    _trackNormal.set(sample.normal.x, sample.normal.y, sample.normal.z).normalize();
    const surfaceLift = 0.015;
    rig.root.position.set(
      carState.x + _trackNormal.x * surfaceLift,
      carState.y + _trackNormal.y * surfaceLift,
      carState.z + _trackNormal.z * surfaceLift,
    );

    _carForward.set(Math.sin(carState.yaw), 0, -Math.cos(carState.yaw));
    _carForward.addScaledVector(_trackNormal, -_carForward.dot(_trackNormal)).normalize();
    _carRight.crossVectors(_carForward, _trackNormal).normalize();
    _carBack.copy(_carForward).negate();
    _basisMat.makeBasis(_carRight, _trackNormal, _carBack);
    rig.root.quaternion.setFromRotationMatrix(_basisMat);
  } else {
    rig.root.position.set(carState.x, carState.y + 0.015, carState.z);
    rig.root.rotation.order = "YXZ";
    rig.root.rotation.set(0, -carState.yaw, 0);
  }

  if (rig.ghostMode) return;

  const dt = updateLocalCarLight(rig, sample?.surface, elapsedTime);
  if (!rig.compact) {
    updateSuspension(rig, carState, elapsedTime, isCountdown, beatPulse);
  } else {
    updateCompactWheels(rig, carState);
  }
  const targetAngle = carState.aeroMode === "X" ? REAR_FLAP_STRAIGHT_ANGLE : REAR_FLAP_CORNER_ANGLE;
  rig.rwFlap.rotation.x += (targetAngle - rig.rwFlap.rotation.x) * (1 - Math.exp(-16 * dt));
  updateCarLights(rig, carState, elapsedTime, isCountdown, beatPulse);
}

function updateCompactWheels(rig, carState) {
  const steer = carState.steerAngle || 0;
  const flSteer = steer > 0 ? steer * 1.12 : steer * 0.9;
  const frSteer = steer > 0 ? steer * 0.9 : steer * 1.12;
  rig.wheels.frontLeft.steerPivot.rotation.y = -flSteer;
  rig.wheels.frontRight.steerPivot.rotation.y = -frSteer;

  const baseSpin = -(carState.wheelSpin || 0);
  rig.wheels.frontLeft.spinGroup.rotation.x = baseSpin;
  rig.wheels.frontRight.spinGroup.rotation.x = baseSpin;
  rig.wheels.rearLeft.spinGroup.rotation.x = baseSpin;
  rig.wheels.rearRight.spinGroup.rotation.x = baseSpin;
}

function updateLocalCarLight(rig, surface, elapsedTime) {
  const dt =
    rig.shadeTime === null ? 1 / 60 : Math.max(0, Math.min(0.05, elapsedTime - rig.shadeTime));
  rig.shadeTime = elapsedTime;
  const target = surface === "tunnel" ? 1 : 0;
  rig.shade += (target - rig.shade) * (1 - Math.exp(-10 * dt));
  for (const { material, color, envIntensity } of rig.surfaceMaterials) {
    material.color.copy(color).multiplyScalar(1 - rig.shade * 0.24);
    material.envMapIntensity = envIntensity * (1 - rig.shade * 0.6);
  }
  return dt;
}

function updateSuspension(rig, carState, elapsedTime, isCountdown, beatPulse) {
  // Spring-damped 4-corner F1 suspension travel (purely visual — never touches deterministic sim).
  const susp = rig.susp;
  const rawDt = susp.lastTime === null ? 1 / 60 : elapsedTime - susp.lastTime;
  susp.lastTime = elapsedTime;
  // When paused or scrubbed backwards (rawDt <= 0), keep wheels synced without advancing springs
  if (rawDt <= 0) {
    updateCompactWheels(rig, carState);
    return;
  }
  const sDt = rawDt < 0.12 ? rawDt : 1 / 60;

  const speedNorm = Math.min(1.15, Math.max(0, carState.speed / 90));
  const isBoosting = Boolean(carState.isBoosting);

  // Impact impulse compresses the hit-side wheels firmly and settles through a damped spring
  const wallHit = carState.wallHitTimer || 0;
  const carHit = carState.carHitTimer || 0;
  if (wallHit > susp.lastWallHit + 0.08 || carHit > susp.lastCarHit + 0.08) {
    const sideSign = carState.hitSide || 1;
    const hitKick = wallHit > susp.lastWallHit ? 1.05 : 0.78;
    if (sideSign > 0) {
      susp.wheelVy.fr += hitKick;
      susp.wheelVy.rr += hitKick * 0.8;
    } else {
      susp.wheelVy.fl += hitKick;
      susp.wheelVy.rl += hitKick * 0.8;
    }
    susp.vRoll += sideSign * 0.85;
    susp.vy -= 0.24;
  }
  susp.lastWallHit = wallHit;
  susp.lastCarHit = carHit;

  const [targetWheelFL, targetWheelFR, targetWheelRL, targetWheelRR] =
    carState.wheelVisualBump ?? carState.wheelRoadHeight;

  const stepSpring = (pos, vel, target, k, c) => {
    const nextVel = vel + ((target - pos) * k - vel * c) * sDt;
    return [pos + nextVel * sDt, nextVel];
  };

  // Near-critically damped wheel springs so kerbs/impacts compress crisply without bouncy jitter
  [susp.wheelY.fl, susp.wheelVy.fl] = stepSpring(
    susp.wheelY.fl,
    susp.wheelVy.fl,
    targetWheelFL,
    420,
    38,
  );
  [susp.wheelY.fr, susp.wheelVy.fr] = stepSpring(
    susp.wheelY.fr,
    susp.wheelVy.fr,
    targetWheelFR,
    420,
    38,
  );
  [susp.wheelY.rl, susp.wheelVy.rl] = stepSpring(
    susp.wheelY.rl,
    susp.wheelVy.rl,
    targetWheelRL,
    400,
    37,
  );
  [susp.wheelY.rr, susp.wheelVy.rr] = stepSpring(
    susp.wheelY.rr,
    susp.wheelVy.rr,
    targetWheelRR,
    400,
    37,
  );

  const wheelOffsetFL = Math.max(-0.038, Math.min(0.13, susp.wheelY.fl));
  const wheelOffsetFR = Math.max(-0.038, Math.min(0.13, susp.wheelY.fr));
  const wheelOffsetRL = Math.max(-0.038, Math.min(0.13, susp.wheelY.rl));
  const wheelOffsetRR = Math.max(-0.038, Math.min(0.13, susp.wheelY.rr));

  const kerbChassisPush = (wheelOffsetFL + wheelOffsetFR + wheelOffsetRL + wheelOffsetRR) * 0.27;
  const roadPitch = (wheelOffsetFL + wheelOffsetFR - wheelOffsetRL - wheelOffsetRR) * 0.18;
  const roadRoll = (wheelOffsetFR + wheelOffsetRR - wheelOffsetFL - wheelOffsetRL) * 0.38;
  const downforceSquat = -speedNorm * (carState.aeroMode === "Z" ? 0.052 : 0.026);
  const porpoise =
    carState.aeroMode === "Z" && carState.speed > 72
      ? Math.sin(elapsedTime * 22) * 0.006 * Math.min(1.0, (carState.speed - 72) / 18)
      : 0;
  const revVib = isCountdown
    ? beatPulse * 0.018 + Math.sin(elapsedTime * 74) * 0.0032 + Math.cos(elapsedTime * 118) * 0.0016
    : 0;

  // Gear-shift & launch/boost suspension pitch kicks
  const currGear = carState.gear || 1;
  if (!isCountdown && carState.speed > 10 && currGear !== susp.lastGear) {
    susp.vPitch += currGear > susp.lastGear ? 0.62 : -0.48;
    susp.vy += currGear > susp.lastGear ? -0.2 : 0.12;
  }
  susp.lastGear = currGear;

  // Note: Right-hand rule around +X means NEGATIVE rotation.x dips the nose (-Z) DOWN under braking.
  const boostSquat = isBoosting ? 0.032 : 0;
  const launchSquat =
    (carState.launchFlashTimer || 0) > 0 ? 0.038 * (carState.launchFlashTimer / 0.9) : 0;
  const targetY = downforceSquat + kerbChassisPush + porpoise + revVib;
  const targetPitch = Math.max(
    -0.078,
    Math.min(
      0.068,
      -carState.pitch * 1.15 +
        roadPitch +
        boostSquat +
        launchSquat +
        (carState.hitPitchImpulse || 0) * 1.6,
    ),
  );
  const targetRoll = Math.max(
    -0.098,
    Math.min(0.098, carState.roll * 1.2 + roadRoll + (carState.hitRollImpulse || 0) * 1.55),
  );

  [susp.y, susp.vy] = stepSpring(susp.y, susp.vy, targetY, 200, 15.5);
  [susp.pitch, susp.vPitch] = stepSpring(susp.pitch, susp.vPitch, targetPitch, 155, 13);
  [susp.roll, susp.vRoll] = stepSpring(susp.roll, susp.vRoll, targetRoll, 165, 13);

  const chassisY = Math.max(-0.062, Math.min(0.105, susp.y));
  const chassisPitch = Math.max(-0.085, Math.min(0.072, susp.pitch));
  const chassisRoll = Math.max(-0.105, Math.min(0.105, susp.roll));

  rig.sprungGroup.position.y = chassisY;
  rig.sprungGroup.rotation.x = chassisPitch;
  rig.sprungGroup.rotation.z = chassisRoll;

  rig.wheels.frontLeft.steerPivot.position.y = 0.34 + wheelOffsetFL;
  rig.wheels.rearLeft.steerPivot.position.y = 0.355 + wheelOffsetRL;
  rig.wheels.frontRight.steerPivot.position.y = 0.34 + wheelOffsetFR;
  rig.wheels.rearRight.steerPivot.position.y = 0.355 + wheelOffsetRR;

  // Clean static negative camber with subtle YXZ order so steering never wobbles or pitches the wheel hub
  const steer = carState.steerAngle || 0;
  const camberLoad = chassisRoll * 0.28;
  rig.wheels.frontLeft.steerPivot.rotation.order = "YXZ";
  rig.wheels.frontRight.steerPivot.rotation.order = "YXZ";
  rig.wheels.rearLeft.steerPivot.rotation.order = "YXZ";
  rig.wheels.rearRight.steerPivot.rotation.order = "YXZ";

  rig.wheels.frontLeft.steerPivot.rotation.z = -0.024 + camberLoad;
  rig.wheels.frontRight.steerPivot.rotation.z = 0.024 + camberLoad;
  rig.wheels.rearLeft.steerPivot.rotation.z = -0.016 + camberLoad * 0.7;
  rig.wheels.rearRight.steerPivot.rotation.z = 0.016 + camberLoad * 0.7;

  // Articulate wishbones, pushrods & pull-rods so inner ends stay glued to monocoque and outer ends track each hub
  if (rig.suspArms) {
    const cornerData = [
      ["frontLeft", -0.81, -1.48, wheelOffsetFL],
      ["frontRight", 0.81, -1.48, wheelOffsetFR],
      ["rearLeft", -0.82, 1.52, wheelOffsetRL],
      ["rearRight", 0.82, 1.52, wheelOffsetRR],
    ];
    for (const [key, wx, wz, wheelDY] of cornerData) {
      const arm = rig.suspArms[key];
      if (!arm) continue;
      const chassisCornerDY = chassisY - chassisPitch * wz + chassisRoll * wx;
      const relY = wheelDY - chassisCornerDY;
      arm.pivot.rotation.z = Math.max(-0.34, Math.min(0.34, arm.side * Math.atan2(relY, arm.span)));
    }
  }

  // Driver head counter-rolls slightly to hold level sightline and nods subtly with G-forces
  const headResponse = 1 - Math.exp(-10 * sDt);
  rig.driver.rotation.y += (-steer * 0.5 - rig.driver.rotation.y) * headResponse;
  rig.driver.rotation.z = -chassisRoll * 0.65;
  const nod = chassisPitch * 0.55 + (carState.isBraking ? 0.095 : 0);
  rig.driver.rotation.x += (nod - rig.driver.rotation.x) * headResponse;

  // Ackermann front steering geometry: inside wheel turns sharper than outside wheel
  const flSteer = steer > 0 ? steer * 1.12 : steer * 0.9;
  const frSteer = steer > 0 ? steer * 0.9 : steer * 1.12;
  rig.wheels.frontLeft.steerPivot.rotation.y = -flSteer;
  rig.wheels.frontRight.steerPivot.rotation.y = -frSteer;

  // Subtle visual launch/boost rear wheelspin (front wheels roll smoothly with zero stutter)
  const rearWheelspin =
    ((carState.launchFlashTimer || 0) > 0.1 || (isBoosting && carState.speed < 48)) &&
    carState.speed > 1.5
      ? 12 * sDt
      : 0;
  susp.rearSpinOffset = (susp.rearSpinOffset + rearWheelspin) % (Math.PI * 2);

  const baseSpin = -carState.wheelSpin;
  const rearSpin = baseSpin - susp.rearSpinOffset;
  rig.wheels.frontLeft.spinGroup.rotation.x = baseSpin;
  rig.wheels.frontRight.spinGroup.rotation.x = baseSpin;
  rig.wheels.rearLeft.spinGroup.rotation.x = rearSpin;
  rig.wheels.rearRight.spinGroup.rotation.x = rearSpin;

  const targetFrontFlap = carState.aeroMode === "X" ? -0.06 : -0.24;
  const flapResponse = 1 - Math.exp(-16 * sDt);
  rig.fwFlap.rotation.x += (targetFrontFlap - rig.fwFlap.rotation.x) * flapResponse;
}

function updateCarLights(rig, carState, elapsedTime, isCountdown, beatPulse) {
  rig.tCamLedMat.emissive.setHex(carState.aeroMode === "X" ? 0xe52222 : 0x00e5ff);
  rig.accentMat.emissiveIntensity =
    carState.apexXFlashTimer > 0.7 ? 2.2 : carState.isBoosting ? 0.55 : 0;
  rig.brakeDiscMat.emissiveIntensity = (carState.brakeHeat || 0) * 3.8;
  const revPulse = isCountdown ? 0.24 + beatPulse * 0.72 : 0;
  const boostFlame = carState.isBoosting ? 0.72 + Math.sin(elapsedTime * 48) * 0.24 : 0;
  const popFlame = carState.downshiftPopTimer > 0 ? 0.95 : 0;
  const flamePower = Math.max(boostFlame, popFlame, revPulse);
  rig.exhaustMat.opacity = flamePower;
  rig.exhaustCoreMat.opacity = Math.max(boostFlame * 0.95, revPulse * 0.72);
  // Skip transparent passes when the engine isn't firing a visible plume.
  rig.exhaustMat.visible = flamePower > 0;
  rig.exhaustCoreMat.visible = rig.exhaustCoreMat.opacity > 0;
  const flameStretch = isCountdown
    ? 0.34 + beatPulse * 0.56
    : popFlame > boostFlame
      ? 0.75
      : 0.75 + Math.sin(elapsedTime * 62) * 0.22;
  rig.exhaustGlow.scale.set(
    carState.isBoosting ? 1.15 : isCountdown ? 0.76 + beatPulse * 0.38 : 0.85,
    flameStretch,
    carState.isBoosting ? 1.15 : isCountdown ? 0.76 + beatPulse * 0.38 : 0.85,
  );

  const apexPrimed =
    !isCountdown &&
    carState.aeroMode === "Z" &&
    (carState.cornerMemoryTimer || 0) > 0.1 &&
    (carState.speed || 0) > 26;
  const overtakeActive = Boolean(carState.overtakeReady && carState.isBoosting);

  if (isCountdown) {
    rig.rearLightMat.emissive.setHex(beatPulse > 0.45 ? 0xffb900 : 0xff4518);
    rig.rearLightMat.emissiveIntensity = 0.75 + beatPulse * 2.1;
    rig.lightHaloMat.opacity = 0.16 + beatPulse * 0.48;
  } else if (overtakeActive) {
    const shimmer = 0.65 + Math.sin(elapsedTime * 28) * 0.12;
    rig.rearLightMat.emissive.setHex(0x00e5ff);
    rig.rearLightMat.emissiveIntensity = 2.6;
    rig.lightHaloMat.opacity = shimmer;
  } else if (carState.isHarvesting) {
    const blink = Math.floor(elapsedTime * 8) % 2 === 0;
    rig.rearLightMat.emissive.setHex(blink ? 0x00e5ff : 0xff1e1e);
    rig.rearLightMat.emissiveIntensity = blink ? 2.1 : 1.4;
    rig.lightHaloMat.opacity = blink ? 0.55 : 0.25;
  } else if (carState.isBraking) {
    rig.rearLightMat.emissive.setHex(0xff1e1e);
    rig.rearLightMat.emissiveIntensity = 2.4;
    rig.lightHaloMat.opacity = 0.65;
  } else if (carState.isBoosting) {
    rig.rearLightMat.emissive.setHex(0xffb900);
    rig.rearLightMat.emissiveIntensity = 2.0 + Math.sin(elapsedTime * 22) * 0.6;
    rig.lightHaloMat.opacity = 0.55;
  } else if (apexPrimed) {
    // Expressive visual charge cue: rear rain-light pulses bright gold when ready to snap into APEX X
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 18);
    rig.rearLightMat.emissive.setHex(0xffc428);
    rig.rearLightMat.emissiveIntensity = 1.65 + pulse * 0.95;
    rig.lightHaloMat.opacity = 0.36 + pulse * 0.32;
  } else {
    rig.rearLightMat.emissive.setHex(0xff1111);
    rig.rearLightMat.emissiveIntensity = 0.25;
    rig.lightHaloMat.opacity = 0;
  }
  rig.lightHaloMat.visible = rig.lightHaloMat.opacity > 0;
}
