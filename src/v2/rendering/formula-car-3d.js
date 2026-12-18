import * as THREE from "three";
import { RRT4_PALETTE, TEAMS } from "../config/palette.js";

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

function createExtrudedProfile(points, depth, bevel = 0.03) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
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
      roughness: 0.26,
      metalness: 0.36,
    }),
    secondary: new THREE.MeshStandardMaterial({
      color: team.secondary,
      roughness: 0.32,
      metalness: 0.24,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: team.accent,
      emissive: team.accent,
      emissiveIntensity: 0,
      roughness: 0.3,
      metalness: 0.32,
    }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x1b1c22, roughness: 0.58, metalness: 0.28 }),
    helmet: new THREE.MeshStandardMaterial({
      color: team.helmet,
      roughness: 0.14,
      metalness: 0.45,
    }),
    visor: new THREE.MeshStandardMaterial({ color: 0x0e1118, roughness: 0.08, metalness: 0.9 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x18181d, roughness: 0.88, metalness: 0.06 }),
    rim: new THREE.MeshStandardMaterial({
      color: RRT4_PALETTE.GOLD,
      roughness: 0.32,
      metalness: 0.72,
    }),
    brakeDisc: new THREE.MeshStandardMaterial({
      color: 0x35353a,
      emissive: 0xff4a10,
      emissiveIntensity: 0,
      roughness: 0.4,
      metalness: 0.7,
    }),
    numberMat: new THREE.MeshBasicMaterial({
      map: createTextDecalTexture(team.number, team.primary, team.secondary, 64, 64, 40),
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

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 18);
  tireGeo.rotateZ(Math.PI / 2);
  spinGroup.add(new THREE.Mesh(tireGeo, mats.tire));

  const coverGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 14);
  coverGeo.rotateZ(Math.PI / 2);
  spinGroup.add(new THREE.Mesh(coverGeo, mats.carbon));

  const discGeo = new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, width + 0.03, 12);
  discGeo.rotateZ(Math.PI / 2);
  spinGroup.add(new THREE.Mesh(discGeo, mats.brakeDisc));

  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.035, radius * 1.1, 0.055),
    mats.rim,
  );
  spinGroup.add(stripe);

  steerPivot.add(spinGroup);
  return { steerPivot, spinGroup };
}

function buildBodyAssembly(mats, isPlayer, ghostMode) {
  const body = new THREE.Group();
  body.name = "Body";

  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.06, 3.95), mats.carbon);
  floor.position.set(0, 0.13, 0.1);
  body.add(floor);

  const monocoqueGeo = createExtrudedProfile(
    [
      [-2.35, 0.16],
      [-1.35, 0.34],
      [-0.4, 0.45],
      [0.85, 0.48],
      [1.75, 0.3],
      [1.75, 0.14],
      [-2.2, 0.12],
    ],
    0.58,
    0.04,
  );
  monocoqueGeo.rotateY(Math.PI / 2);
  const chassis = new THREE.Mesh(monocoqueGeo, mats.paint);
  chassis.position.set(0, 0.32, -0.2);
  chassis.castShadow = isPlayer && !ghostMode;
  body.add(chassis);

  const noseGeo = new THREE.CylinderGeometry(0.14, 0.28, 1.45, 8);
  noseGeo.rotateX(Math.PI / 2);
  noseGeo.scale(1.0, 0.62, 1.0);
  const nose = new THREE.Mesh(noseGeo, mats.secondary);
  nose.position.set(0, 0.27, -1.72);
  body.add(nose);

  if (!ghostMode) {
    const noseBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), mats.numberMat);
    noseBadge.rotation.x = -Math.PI / 2 + 0.09;
    noseBadge.position.set(0, 0.37, -1.48);
    body.add(noseBadge);
  }

  const sidepodGeo = createExtrudedProfile(
    [
      [-0.65, 0.14],
      [-0.55, 0.42],
      [0.4, 0.4],
      [0.95, 0.2],
      [0.95, 0.14],
    ],
    0.42,
    0.03,
  );
  sidepodGeo.rotateY(Math.PI / 2);
  const sidepods = new THREE.Group();
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(sidepodGeo, mats.paint);
    pod.position.set(side * 0.56, 0.29, 0.34);
    const accent = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 1.35), mats.accent);
    accent.position.set(side * 0.56, 0.44, 0.3);
    sidepods.add(pod, accent);
  }
  body.add(sidepods);

  const engineCoverGeo = createExtrudedProfile(
    [
      [0.18, 0.46],
      [0.52, 0.78],
      [1.35, 0.62],
      [1.82, 0.36],
      [1.82, 0.26],
      [0.18, 0.26],
    ],
    0.22,
    0.02,
  );
  engineCoverGeo.rotateY(Math.PI / 2);
  const engineCover = new THREE.Mesh(engineCoverGeo, mats.secondary);
  engineCover.position.set(0, 0.52, 0.92);
  body.add(engineCover);

  // T-Cam pod & Aero State LED above the airbox
  const tCamPod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.1), mats.carbon);
  tCamPod.position.set(0, 0.94, 0.36);
  const tCamLedMat = ghostMode
    ? mats.paint
    : new THREE.MeshStandardMaterial({
        color: RRT4_PALETTE.PETROL_GREEN,
        emissive: 0x00e5ff,
        emissiveIntensity: 1.5,
      });
  const tCamLed = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.055, 0.11), tCamLedMat);
  tCamLed.position.set(0, 0.94, 0.36);
  body.add(tCamPod, tCamLed);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.85), mats.carbon);
  cockpit.position.set(0, 0.48, -0.08);
  body.add(cockpit);

  const halo = new THREE.Group();
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.032, 8, 16, Math.PI),
    mats.carbon,
  );
  haloRing.rotation.x = Math.PI / 2 + 0.16;
  haloRing.position.set(0, 0.67, -0.14);
  const haloPillar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.08), mats.carbon);
  haloPillar.position.set(0, 0.58, -0.4);
  haloPillar.rotation.x = 0.35;
  halo.add(haloRing, haloPillar);
  body.add(halo);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 0.42), mats.carbon);
  diffuser.position.set(0, 0.16, 1.98);
  body.add(diffuser);

  const exhaustMat = new THREE.MeshBasicMaterial({
    color: 0xff7b29,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const exhaustGlow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 8), exhaustMat);
  exhaustGlow.rotation.x = Math.PI / 2;
  exhaustGlow.position.set(0, 0.28, 2.26);
  body.add(exhaustGlow);

  const driver = new THREE.Group();
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), mats.helmet);
  helmet.position.set(0, 0.6, -0.05);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.065, 0.15), mats.visor);
  visor.position.set(0, 0.61, -0.15);
  driver.add(helmet, visor);
  body.add(driver);

  return { body, driver, tCamLedMat, exhaustMat };
}

function buildWingsAndSuspension(mats, isPlayer, ghostMode) {
  const frontWing = new THREE.Group();
  const fwMain = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.05, 0.44), mats.secondary);
  fwMain.position.set(0, 0.13, -2.3);
  const fwFlap = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.04, 0.24), mats.accent);
  fwFlap.position.set(0, 0.18, -2.14);
  fwFlap.rotation.x = 0.26;
  const fwEndL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.52), mats.paint);
  fwEndL.position.set(-0.96, 0.2, -2.26);
  const fwEndR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.52), mats.paint);
  fwEndR.position.set(0.96, 0.2, -2.26);
  frontWing.add(fwMain, fwFlap, fwEndL, fwEndR);

  const rearWing = new THREE.Group();
  const rwPylon = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.52, 0.28), mats.carbon);
  rwPylon.position.set(0, 0.62, 1.98);
  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.34), mats.paint);
  rwMain.position.set(0, 0.88, 2.02);
  rwMain.castShadow = isPlayer && !ghostMode;
  const rwFlap = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.16, 0.06), mats.accent);
  rwFlap.position.set(0, 0.96, 2.09);
  rwFlap.rotation.x = 0.35;
  if (!ghostMode) {
    const rwBrand = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.15), mats.wingBrandMat);
    rwBrand.position.set(0, 0, 0.036);
    rwFlap.add(rwBrand);
  }
  const rwEndL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.48), mats.secondary);
  rwEndL.position.set(-0.62, 0.82, 2.0);
  const rwEndR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.48), mats.secondary);
  rwEndR.position.set(0.62, 0.82, 2.0);
  rearWing.add(rwPylon, rwMain, rwFlap, rwEndL, rwEndR);

  const suspension = new THREE.Group();
  const armFront = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.045, 0.14), mats.carbon);
  armFront.position.set(0, 0.28, -1.42);
  const armRear = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.05, 0.16), mats.carbon);
  armRear.position.set(0, 0.28, 1.48);
  suspension.add(armFront, armRear);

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
    rig.root.rotation.x = slopePitch * 0.7;
    rig.root.rotation.z = slopeRoll;
  }

  if (rig.ghostMode) return;

  const gridRevVibe = isCountdown ? Math.sin(elapsedTime * 72) * 0.008 : 0;
  const kerbBounce =
    carState.kerbIntensity > 0 ? Math.sin(elapsedTime * 55) * 0.015 * carState.kerbIntensity : 0;
  rig.sprungGroup.position.y = kerbBounce + gridRevVibe;
  rig.sprungGroup.rotation.x = carState.pitch;
  rig.sprungGroup.rotation.z = -carState.roll;

  rig.driver.rotation.y = -carState.steerAngle * 0.45;
  rig.driver.rotation.z = -carState.roll * 1.4;

  rig.wheels.frontLeft.steerPivot.rotation.y = -carState.steerAngle;
  rig.wheels.frontRight.steerPivot.rotation.y = -carState.steerAngle;

  const spin = -carState.wheelSpin;
  rig.wheels.frontLeft.spinGroup.rotation.x = spin;
  rig.wheels.frontRight.spinGroup.rotation.x = spin;
  rig.wheels.rearLeft.spinGroup.rotation.x = spin;
  rig.wheels.rearRight.spinGroup.rotation.x = spin;

  const targetRearFlap = carState.aeroMode === "X" ? 0.05 : 0.44;
  const targetFrontFlap = carState.aeroMode === "X" ? 0.04 : 0.34;
  rig.rwFlap.rotation.x += (targetRearFlap - rig.rwFlap.rotation.x) * 0.25;
  rig.fwFlap.rotation.x += (targetFrontFlap - rig.fwFlap.rotation.x) * 0.25;

  // T-Cam Aero LED + Apex X golden wingtip flash
  rig.tCamLedMat.emissive.setHex(carState.aeroMode === "X" ? 0xe52222 : 0x00e5ff);
  rig.accentMat.emissiveIntensity = carState.apexXFlashTimer > 0.7 ? 1.8 : 0;

  // Glowing hot brake discs proportional to braking heat
  rig.brakeDiscMat.emissiveIntensity = (carState.brakeHeat || 0) * 2.4;

  // Downshift exhaust flare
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
