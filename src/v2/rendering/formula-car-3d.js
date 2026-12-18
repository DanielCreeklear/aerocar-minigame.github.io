import * as THREE from "three";
import { RRT4_PALETTE, TEAMS } from "../config/palette.js";
import {
  createExtrudedProfile,
  createLoftedHullGeometry,
  createSculptedTireGeometry,
  createStrutMesh,
} from "./car-geometry.js";

let sharedBlobTex = null;
let sharedHaloTex = null;

function createRadialTexture(innerRgba, outerRgba, w = 64, h = 64) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, Math.min(w, h) * 0.48);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  return new THREE.CanvasTexture(canvas);
}

function createTextDecalTexture(text, bgHex, fgHex, w = 128, h = 64, fontSize = 32) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = `#${bgHex.toString(16).padStart(6, "0")}`;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = `#${fgHex.toString(16).padStart(6, "0")}`;
  ctx.font = `italic 700 ${fontSize}px 'Barlow Condensed', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 2);
  return new THREE.CanvasTexture(canvas);
}

function createCarMaterials(team, ghostMode) {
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
      secondary: ghostDark,
      accent: ghostMat,
      carbon: ghostDark,
      helmet: ghostMat,
      visor: ghostDark,
      tire: ghostDark,
      rim: ghostMat,
      brakeDisc: ghostMat,
      numberMat: ghostMat,
      wingBrandMat: ghostMat,
    };
  }

  return {
    paint: new THREE.MeshStandardMaterial({
      color: team.primary,
      roughness: 0.24,
      metalness: 0.32,
    }),
    secondary: new THREE.MeshStandardMaterial({
      color: team.secondary,
      roughness: 0.3,
      metalness: 0.22,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: team.accent,
      emissive: team.accent,
      emissiveIntensity: 0,
      roughness: 0.28,
      metalness: 0.32,
    }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x20222a, roughness: 0.52, metalness: 0.26 }),
    helmet: new THREE.MeshStandardMaterial({
      color: team.helmet,
      roughness: 0.14,
      metalness: 0.42,
    }),
    visor: new THREE.MeshStandardMaterial({ color: 0x0e1118, roughness: 0.08, metalness: 0.92 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x1c1d22, roughness: 0.84, metalness: 0.08 }),
    rim: new THREE.MeshStandardMaterial({
      color: RRT4_PALETTE.GOLD,
      roughness: 0.28,
      metalness: 0.78,
    }),
    brakeDisc: new THREE.MeshStandardMaterial({
      color: 0x45454e,
      emissive: 0xff4a10,
      emissiveIntensity: 0,
      roughness: 0.35,
      metalness: 0.75,
    }),
    numberMat: new THREE.MeshBasicMaterial({
      map: createTextDecalTexture(team.number, team.primary, team.secondary, 64, 64, 42),
    }),
    wingBrandMat: new THREE.MeshBasicMaterial({
      map: createTextDecalTexture(
        team.name.toUpperCase(),
        team.secondary,
        team.primary,
        256,
        64,
        42,
      ),
    }),
  };
}

function createWheelAssembly(radius, width, mats) {
  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();

  const tireMesh = new THREE.Mesh(createSculptedTireGeometry(radius, width, 22), mats.tire);
  spinGroup.add(tireMesh);

  const hubGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width * 0.84, 16);
  hubGeo.rotateZ(Math.PI / 2);
  spinGroup.add(new THREE.Mesh(hubGeo, mats.carbon));

  const discGeo = new THREE.CylinderGeometry(radius * 0.44, radius * 0.44, width * 0.9, 14);
  discGeo.rotateZ(Math.PI / 2);
  spinGroup.add(new THREE.Mesh(discGeo, mats.brakeDisc));

  // 5-spoke metallic racing rim pattern for unmistakable wheel spin readability
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.94, radius * 0.88, 0.045),
      mats.rim,
    );
    spoke.rotation.x = (i * Math.PI) / 5;
    spinGroup.add(spoke);
  }

  steerPivot.add(spinGroup);
  return { steerPivot, spinGroup };
}

function buildBodyAssembly(mats, isPlayer, ghostMode) {
  const body = new THREE.Group();
  body.name = "Body";

  // Sculpted Venturi floor & stepped bargeboard edges
  const floorGeo = createExtrudedProfile(
    [
      [-0.5, -1.6],
      [-0.82, -0.7],
      [-0.8, 1.3],
      [-0.58, 2.05],
      [0.58, 2.05],
      [0.8, 1.3],
      [0.82, -0.7],
      [0.5, -1.6],
    ],
    0.05,
    0.015,
  );
  floorGeo.rotateX(Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, mats.carbon);
  floor.position.set(0, 0.13, 0.2);
  body.add(floor);

  // Sculpted multi-station lofted F1 monocoque + tapered needle nose
  const hullGeo = createLoftedHullGeometry(
    [
      { z: -2.42, halfW: 0.08, topY: 0.24, chineY: 0.2, bottomY: 0.17 },
      { z: -1.9, halfW: 0.17, topY: 0.34, chineY: 0.26, bottomY: 0.18 },
      { z: -1.25, halfW: 0.26, topY: 0.45, chineY: 0.33, bottomY: 0.16 },
      { z: -0.55, halfW: 0.34, topY: 0.56, chineY: 0.38, bottomY: 0.16 },
      { z: 0.2, halfW: 0.36, topY: 0.55, chineY: 0.36, bottomY: 0.15 },
      { z: 0.72, halfW: 0.32, topY: 0.88, chineY: 0.46, bottomY: 0.15 },
      { z: 1.4, halfW: 0.24, topY: 0.7, chineY: 0.38, bottomY: 0.16 },
      { z: 1.98, halfW: 0.14, topY: 0.42, chineY: 0.28, bottomY: 0.2 },
    ],
    14,
  );
  const hull = new THREE.Mesh(hullGeo, mats.paint);
  hull.castShadow = isPlayer && !ghostMode;
  body.add(hull);

  // Secondary nose livery stripe & car number
  const noseCap = new THREE.Mesh(
    createLoftedHullGeometry(
      [
        { z: -2.43, halfW: 0.07, topY: 0.245, chineY: 0.21, bottomY: 0.19 },
        { z: -1.65, halfW: 0.19, topY: 0.38, chineY: 0.3, bottomY: 0.24 },
        { z: -0.85, halfW: 0.22, topY: 0.5, chineY: 0.4, bottomY: 0.32 },
      ],
      10,
    ),
    mats.secondary,
  );
  body.add(noseCap);

  if (!ghostMode) {
    const noseBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), mats.numberMat);
    noseBadge.rotation.x = -Math.PI / 2 + 0.14;
    noseBadge.position.set(0, 0.415, -1.48);
    body.add(noseBadge);
  }

  // Sculpted undercut sidepods with dark recessed radiator intakes
  for (const side of [-1, 1]) {
    const podGeo = createLoftedHullGeometry(
      [
        { z: -0.45, halfW: 0.22, topY: 0.46, chineY: 0.34, bottomY: 0.19, offsetX: side * 0.48 },
        { z: 0.05, halfW: 0.28, topY: 0.5, chineY: 0.36, bottomY: 0.17, offsetX: side * 0.54 },
        { z: 0.85, halfW: 0.24, topY: 0.45, chineY: 0.31, bottomY: 0.16, offsetX: side * 0.46 },
        { z: 1.55, halfW: 0.13, topY: 0.34, chineY: 0.24, bottomY: 0.16, offsetX: side * 0.28 },
      ],
      12,
    );
    const pod = new THREE.Mesh(podGeo, mats.paint);
    pod.castShadow = isPlayer && !ghostMode;
    body.add(pod);

    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), mats.carbon);
    intake.position.set(side * 0.49, 0.35, -0.46);
    intake.rotation.y = side * 0.15;
    body.add(intake);

    const podStripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 1.35), mats.accent);
    podStripe.position.set(side * 0.72, 0.42, 0.28);
    podStripe.rotation.y = -side * 0.14;
    body.add(podStripe);
  }

  // Shark fin + T-Cam aero LED
  const finGeo = createExtrudedProfile(
    [
      [0.52, 0.82],
      [1.45, 0.68],
      [1.82, 0.44],
      [1.45, 0.48],
      [0.52, 0.62],
    ],
    0.03,
    0.008,
  );
  finGeo.rotateY(Math.PI / 2);
  const fin = new THREE.Mesh(finGeo, mats.secondary);
  fin.position.set(0, 0.63, 1.16);
  body.add(fin);

  const tCamPod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.045, 0.1), mats.carbon);
  tCamPod.position.set(0, 0.94, 0.42);
  const tCamLedMat = ghostMode
    ? mats.paint
    : new THREE.MeshStandardMaterial({
        color: RRT4_PALETTE.PETROL_GREEN,
        emissive: 0x00e5ff,
        emissiveIntensity: 1.6,
      });
  const tCamLed = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.052, 0.11), tCamLedMat);
  tCamLed.position.set(0, 0.94, 0.42);
  body.add(tCamPod, tCamLed);

  // Cockpit tub + Halo
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.8), mats.carbon);
  cockpit.position.set(0, 0.5, -0.05);
  body.add(cockpit);

  const halo = new THREE.Group();
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.032, 8, 18, Math.PI),
    mats.carbon,
  );
  haloRing.rotation.x = Math.PI / 2 + 0.16;
  haloRing.position.set(0, 0.69, -0.1);
  const haloPillar = createStrutMesh([0, 0.53, -0.42], [0, 0.68, -0.34], 0.028, mats.carbon);
  halo.add(haloRing, haloPillar);
  body.add(halo);

  // Diffuser + contrast RRT4 rear lip & engine spine + exhaust glow cone
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.14, 0.36), mats.carbon);
  diffuser.position.set(0, 0.16, 1.98);
  const diffuserLip = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.032, 0.06), mats.accent);
  diffuserLip.position.set(0, 0.22, 2.13);
  const engineSpine = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.85), mats.secondary);
  engineSpine.position.set(0, 0.78, 1.04);
  engineSpine.rotation.x = -0.34;
  body.add(diffuser, diffuserLip, engineSpine);

  const exhaustMat = new THREE.MeshBasicMaterial({
    color: 0xff7b29,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const exhaustGlow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.58, 8), exhaustMat);
  exhaustGlow.rotation.x = Math.PI / 2;
  exhaustGlow.position.set(0, 0.28, 2.26);
  body.add(exhaustGlow);

  const driver = new THREE.Group();
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 14), mats.helmet);
  helmet.position.set(0, 0.62, -0.03);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.065, 0.15), mats.visor);
  visor.position.set(0, 0.63, -0.13);
  driver.add(helmet, visor);
  body.add(driver);

  return { body, driver, tCamLedMat, exhaustMat };
}

function buildWingsAndSuspension(mats, isPlayer, ghostMode) {
  // Swept gull-wing FrontWing with sculpted curved endplates
  const frontWing = new THREE.Group();
  const fwCenter = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.045, 0.44), mats.secondary);
  fwCenter.position.set(0, 0.13, -2.32);
  frontWing.add(fwCenter);

  for (const side of [-1, 1]) {
    const plane = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.042, 0.4), mats.secondary);
    plane.position.set(side * 0.64, 0.145, -2.26);
    plane.rotation.y = -side * 0.14;
    plane.rotation.z = side * 0.04;
    frontWing.add(plane);

    const endplateGeo = createExtrudedProfile(
      [
        [-0.3, -0.1],
        [0.24, -0.1],
        [0.28, 0.14],
        [-0.08, 0.12],
      ],
      0.035,
      0.01,
    );
    endplateGeo.rotateY(Math.PI / 2);
    const endplate = new THREE.Mesh(endplateGeo, mats.paint);
    endplate.position.set(side * 0.98, 0.21, -2.22);
    frontWing.add(endplate);
  }

  const fwFlap = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.035, 0.22), mats.accent);
  fwFlap.position.set(0, 0.18, -2.13);
  fwFlap.rotation.x = 0.28;
  frontWing.add(fwFlap);

  // Sculpted RearWing with swan-neck pylon and curved endplates
  const rearWing = new THREE.Group();
  const rwPylon = createStrutMesh([0, 0.36, 1.85], [0, 0.88, 2.02], 0.042, mats.carbon);
  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.045, 0.32), mats.paint);
  rwMain.position.set(0, 0.87, 2.02);
  rwMain.castShadow = isPlayer && !ghostMode;

  const rwFlap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.17, 0.055), mats.accent);
  rwFlap.position.set(0, 0.96, 2.1);
  rwFlap.rotation.x = 0.36;
  if (!ghostMode) {
    const rwBrand = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.15), mats.wingBrandMat);
    rwBrand.position.set(0, 0, 0.032);
    rwFlap.add(rwBrand);
  }

  const rwEndGeo = createExtrudedProfile(
    [
      [-0.26, -0.26],
      [0.24, -0.18],
      [0.28, 0.22],
      [-0.22, 0.22],
    ],
    0.035,
    0.01,
  );
  rwEndGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const endplate = new THREE.Mesh(rwEndGeo, mats.secondary);
    endplate.position.set(side * 0.63, 0.82, 2.0);
    rearWing.add(endplate);
  }
  rearWing.add(rwPylon, rwMain, rwFlap);

  // True double-wishbone diagonal carbon suspension A-arms
  const suspension = new THREE.Group();
  for (const side of [-1, 1]) {
    suspension.add(
      createStrutMesh([side * 0.2, 0.3, -1.25], [side * 0.82, 0.34, -1.42], 0.022, mats.carbon),
      createStrutMesh([side * 0.2, 0.24, -1.58], [side * 0.82, 0.32, -1.42], 0.022, mats.carbon),
      createStrutMesh([side * 0.18, 0.32, 1.32], [side * 0.84, 0.36, 1.48], 0.024, mats.carbon),
      createStrutMesh([side * 0.18, 0.22, 1.68], [side * 0.84, 0.34, 1.48], 0.024, mats.carbon),
    );
  }

  const rearLightMat = ghostMode
    ? mats.paint
    : new THREE.MeshStandardMaterial({
        color: 0xff2222,
        emissive: 0xff1111,
        emissiveIntensity: 0.4,
        roughness: 0.2,
      });
  const rearLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.06), rearLightMat);
  rearLight.position.set(0, 0.33, 2.12);

  if (!sharedHaloTex)
    sharedHaloTex = createRadialTexture("rgba(255, 110, 60, 0.7)", "rgba(255, 60, 20, 0)");
  const lightHaloMat = new THREE.MeshBasicMaterial({
    map: sharedHaloTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lightHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), lightHaloMat);
  lightHalo.position.set(0, 0.33, 2.17);

  return {
    frontWing,
    rearWing,
    suspension,
    rearLight,
    lightHalo,
    fwFlap,
    rwFlap,
    rearLightMat,
    lightHaloMat,
  };
}

export function createFormulaCarMesh(
  teamId = "apex",
  isPlayer = false,
  { ghostMode = false } = {},
) {
  const team = TEAMS.find((t) => t.id === teamId) ?? TEAMS[0];
  const root = new THREE.Group();
  root.name = ghostMode ? "GhostFormulaCar" : "FormulaCar";
  const mats = createCarMaterials(team, ghostMode);

  if (!ghostMode) {
    if (!sharedBlobTex)
      sharedBlobTex = createRadialTexture("rgba(10, 10, 18, 0.65)", "rgba(10, 10, 18, 0)", 64, 128);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 5.2),
      new THREE.MeshBasicMaterial({ map: sharedBlobTex, transparent: true, depthWrite: false }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.025;
    root.add(shadowPlane);
  }

  const sprungGroup = new THREE.Group();
  root.add(sprungGroup);

  const { body, driver, tCamLedMat, exhaustMat } = buildBodyAssembly(mats, isPlayer, ghostMode);
  const aero = buildWingsAndSuspension(mats, isPlayer, ghostMode);
  sprungGroup.add(
    body,
    aero.frontWing,
    aero.rearWing,
    aero.suspension,
    aero.rearLight,
    aero.lightHalo,
  );

  const frontLeft = createWheelAssembly(0.33, 0.32, mats);
  frontLeft.steerPivot.position.set(-0.88, 0.33, -1.42);
  const frontRight = createWheelAssembly(0.33, 0.32, mats);
  frontRight.steerPivot.position.set(0.88, 0.33, -1.42);
  const rearLeft = createWheelAssembly(0.35, 0.4, mats);
  rearLeft.steerPivot.position.set(-0.9, 0.35, 1.48);
  const rearRight = createWheelAssembly(0.35, 0.4, mats);
  rearRight.steerPivot.position.set(0.9, 0.35, 1.48);

  root.add(frontLeft.steerPivot, frontRight.steerPivot, rearLeft.steerPivot, rearRight.steerPivot);

  return {
    root,
    sprungGroup,
    driver,
    fwFlap: aero.fwFlap,
    rwFlap: aero.rwFlap,
    accentMat: mats.accent,
    brakeDiscMat: mats.brakeDisc,
    tCamLedMat,
    exhaustMat,
    rearLightMat: aero.rearLightMat,
    lightHaloMat: aero.lightHaloMat,
    wheels: { frontLeft, frontRight, rearLeft, rearRight },
    ghostMode,
  };
}

export function updateFormulaCarVisual(rig, carState, sample, elapsedTime, isCountdown = false) {
  rig.root.position.set(carState.x, carState.y, carState.z);
  rig.root.rotation.order = "YXZ";
  rig.root.rotation.y = -carState.yaw;

  if (sample) {
    const fwdX = Math.sin(carState.yaw);
    const fwdZ = -Math.cos(carState.yaw);
    const slopePitch = Math.asin(
      Math.max(
        -0.35,
        Math.min(
          0.35,
          sample.tangent.y * (fwdX * sample.tangent.x + fwdZ * sample.tangent.z) +
            sample.tangent.y * 0.5,
        ),
      ),
    );
    const rightX = Math.cos(carState.yaw);
    const rightZ = Math.sin(carState.yaw);
    const slopeRoll = -(sample.right.y * (rightX * sample.right.x + rightZ * sample.right.z));
    rig.root.rotation.x = slopePitch * 0.72;
    rig.root.rotation.z = slopeRoll;
  }

  if (rig.ghostMode) return;

  // Dynamic suspension travel, body roll/pitch amplification, and kerb wheel hop
  const gridRevVibe = isCountdown ? Math.sin(elapsedTime * 72) * 0.009 : 0;
  const kerbBump =
    carState.kerbIntensity > 0 ? Math.sin(elapsedTime * 58) * 0.028 * carState.kerbIntensity : 0;
  const downforceSquat = -Math.min(
    0.032,
    (carState.speed / 90) * (carState.aeroMode === "Z" ? 0.028 : 0.014),
  );

  rig.sprungGroup.position.y = kerbBump + gridRevVibe + downforceSquat;
  rig.sprungGroup.rotation.x = carState.pitch * 1.75;
  rig.sprungGroup.rotation.z = -carState.roll * 1.85;

  // Independent subtle wheel jounce over kerbs
  const wheelHopL = carState.kerbIntensity > 0 && carState.d < 0 ? Math.abs(kerbBump) * 0.8 : 0;
  const wheelHopR = carState.kerbIntensity > 0 && carState.d > 0 ? Math.abs(kerbBump) * 0.8 : 0;
  rig.wheels.frontLeft.steerPivot.position.y = 0.33 + wheelHopL;
  rig.wheels.rearLeft.steerPivot.position.y = 0.35 + wheelHopL * 0.9;
  rig.wheels.frontRight.steerPivot.position.y = 0.33 + wheelHopR;
  rig.wheels.rearRight.steerPivot.position.y = 0.35 + wheelHopR * 0.9;

  // Driver head leans actively toward the corner apex
  rig.driver.rotation.y = -carState.steerAngle * 0.65;
  rig.driver.rotation.z = -carState.roll * 2.2;

  rig.wheels.frontLeft.steerPivot.rotation.y = -carState.steerAngle;
  rig.wheels.frontRight.steerPivot.rotation.y = -carState.steerAngle;

  const spin = -carState.wheelSpin;
  rig.wheels.frontLeft.spinGroup.rotation.x = spin;
  rig.wheels.frontRight.spinGroup.rotation.x = spin;
  rig.wheels.rearLeft.spinGroup.rotation.x = spin;
  rig.wheels.rearRight.spinGroup.rotation.x = spin;

  const targetRearFlap = carState.aeroMode === "X" ? 0.05 : 0.44;
  const targetFrontFlap = carState.aeroMode === "X" ? 0.04 : 0.34;
  rig.rwFlap.rotation.x += (targetRearFlap - rig.rwFlap.rotation.x) * 0.28;
  rig.fwFlap.rotation.x += (targetFrontFlap - rig.fwFlap.rotation.x) * 0.28;

  rig.tCamLedMat.emissive.setHex(carState.aeroMode === "X" ? 0xe52222 : 0x00e5ff);
  rig.accentMat.emissiveIntensity = carState.apexXFlashTimer > 0.7 ? 1.8 : 0;
  rig.brakeDiscMat.emissiveIntensity = (carState.brakeHeat || 0) * 2.5;
  rig.exhaustMat.opacity = carState.downshiftPopTimer > 0 ? 0.85 : 0;

  if (carState.isHarvesting) {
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
    rig.rearLightMat.emissiveIntensity = 2.0 + Math.sin(elapsedTime * 28) * 0.8;
    rig.lightHaloMat.opacity = 0.55;
  } else {
    rig.rearLightMat.emissive.setHex(0xff1111);
    rig.rearLightMat.emissiveIntensity = 0.25;
    rig.lightHaloMat.opacity = 0;
  }
}
