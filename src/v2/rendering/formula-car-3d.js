import * as THREE from "three";
import { RRT4_PALETTE, TEAMS } from "../config/palette.js";

function createTireMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0x1a1a1f,
    roughness: 0.88,
    metalness: 0.08,
  });
}

function createWheelAssembly(radius, width, tireMat, rimMat, castShadow = false) {
  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = castShadow;

  const rimGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.02, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);

  const spokeGeo = new THREE.BoxGeometry(width + 0.03, radius * 0.9, 0.06);
  const spokeMesh = new THREE.Mesh(spokeGeo, rimMat);

  spinGroup.add(tireMesh, rimMesh, spokeMesh);
  steerPivot.add(spinGroup);

  return { steerPivot, spinGroup };
}

function createBlobShadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 64, 6, 32, 64, 30);
  grad.addColorStop(0, "rgba(10, 10, 18, 0.65)");
  grad.addColorStop(0.6, "rgba(10, 10, 18, 0.28)");
  grad.addColorStop(1, "rgba(10, 10, 18, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

let sharedBlobTex = null;

export function createFormulaCarMesh(teamId = "apex", isPlayer = false) {
  const team = TEAMS.find((t) => t.id === teamId) ?? TEAMS[0];
  const root = new THREE.Group();
  root.name = "FormulaCar";

  const paintMat = new THREE.MeshStandardMaterial({
    color: team.primary,
    roughness: 0.32,
    metalness: 0.28,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: team.secondary,
    roughness: 0.36,
    metalness: 0.2,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: team.accent,
    roughness: 0.35,
    metalness: 0.25,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x1d1e24,
    roughness: 0.62,
    metalness: 0.25,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: team.helmet,
    roughness: 0.14,
    metalness: 0.4,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x10131c,
    roughness: 0.08,
    metalness: 0.85,
  });
  const tireMat = createTireMaterial();
  const rimMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.GOLD,
    roughness: 0.35,
    metalness: 0.7,
  });

  if (!sharedBlobTex) sharedBlobTex = createBlobShadowTexture();
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 5.2),
    new THREE.MeshBasicMaterial({
      map: sharedBlobTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  const sprungGroup = new THREE.Group();
  sprungGroup.name = "SprungAssembly";
  root.add(sprungGroup);

  const body = new THREE.Group();
  body.name = "Body";
  sprungGroup.add(body);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, 3.85), carbonMat);
  floor.position.set(0, 0.14, 0.1);
  floor.name = "Floor";
  body.add(floor);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.36, 2.35), paintMat);
  chassis.position.set(0, 0.34, 0.1);
  chassis.castShadow = isPlayer;
  chassis.name = "Chassis";
  body.add(chassis);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 1.35), secondaryMat);
  nose.position.set(0, 0.27, -1.68);
  nose.rotation.x = 0.07;
  nose.castShadow = false;
  nose.name = "Nose";
  body.add(nose);

  const noseTip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.55), paintMat);
  noseTip.position.set(0, 0.22, -2.25);
  body.add(noseTip);

  const sidepodGeo = new THREE.BoxGeometry(0.44, 0.28, 1.75);
  const leftSidepod = new THREE.Mesh(sidepodGeo, paintMat);
  leftSidepod.position.set(-0.56, 0.3, 0.32);
  leftSidepod.castShadow = false;
  const rightSidepod = new THREE.Mesh(sidepodGeo, paintMat);
  rightSidepod.position.set(0.56, 0.3, 0.32);
  rightSidepod.castShadow = false;
  const sidepods = new THREE.Group();
  sidepods.name = "Sidepods";
  sidepods.add(leftSidepod, rightSidepod);
  body.add(sidepods);

  const stripeGeo = new THREE.BoxGeometry(0.46, 0.06, 1.4);
  const leftStripe = new THREE.Mesh(stripeGeo, accentMat);
  leftStripe.position.set(-0.56, 0.45, 0.34);
  const rightStripe = new THREE.Mesh(stripeGeo, accentMat);
  rightStripe.position.set(0.56, 0.45, 0.34);
  body.add(leftStripe, rightStripe);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.85), carbonMat);
  cockpit.position.set(0, 0.49, -0.1);
  cockpit.name = "Cockpit";
  body.add(cockpit);

  const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.85), paintMat);
  airbox.position.set(0, 0.66, 0.52);
  airbox.castShadow = false;
  const engineCover = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 1.15), secondaryMat);
  engineCover.position.set(0, 0.5, 1.25);
  engineCover.name = "EngineCover";
  body.add(airbox, engineCover);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.42), carbonMat);
  diffuser.position.set(0, 0.17, 1.98);
  body.add(diffuser);

  const driver = new THREE.Group();
  driver.name = "Driver";
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), helmetMat);
  helmet.position.set(0, 0.62, -0.05);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.16), visorMat);
  visor.position.set(0, 0.63, -0.16);
  driver.add(helmet, visor);
  body.add(driver);

  const frontWing = new THREE.Group();
  frontWing.name = "FrontWing";
  const fwMain = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.06, 0.46), secondaryMat);
  fwMain.position.set(0, 0.13, -2.28);
  fwMain.castShadow = false;
  const fwFlap = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.04, 0.22), accentMat);
  fwFlap.position.set(0, 0.17, -2.14);
  fwFlap.rotation.x = 0.22;
  const fwEndL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.52), paintMat);
  fwEndL.position.set(-0.96, 0.2, -2.26);
  const fwEndR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.52), paintMat);
  fwEndR.position.set(0.96, 0.2, -2.26);
  frontWing.add(fwMain, fwFlap, fwEndL, fwEndR);
  sprungGroup.add(frontWing);

  const rearWing = new THREE.Group();
  rearWing.name = "RearWing";
  const rwPylon = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.52, 0.28), carbonMat);
  rwPylon.position.set(0, 0.62, 1.98);
  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.34), paintMat);
  rwMain.position.set(0, 0.88, 2.02);
  rwMain.castShadow = isPlayer;
  const rwFlap = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.04, 0.22), accentMat);
  rwFlap.position.set(0, 0.96, 2.09);
  rwFlap.rotation.x = 0.35;
  const rwEndL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.48), secondaryMat);
  rwEndL.position.set(-0.62, 0.82, 2.0);
  const rwEndR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.48), secondaryMat);
  rwEndR.position.set(0.62, 0.82, 2.0);
  rearWing.add(rwPylon, rwMain, rwFlap, rwEndL, rwEndR);
  sprungGroup.add(rearWing);

  const suspension = new THREE.Group();
  suspension.name = "Suspension";
  const armFront = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.045, 0.14), carbonMat);
  armFront.position.set(0, 0.28, -1.42);
  const armRear = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.05, 0.16), carbonMat);
  armRear.position.set(0, 0.28, 1.48);
  suspension.add(armFront, armRear);
  sprungGroup.add(suspension);

  const rearLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff1111,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  const rearLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.06), rearLightMat);
  rearLight.position.set(0, 0.34, 2.12);
  rearLight.name = "RearLight";
  sprungGroup.add(rearLight);

  const frontWheelRadius = 0.33;
  const rearWheelRadius = 0.35;
  const frontLeft = createWheelAssembly(frontWheelRadius, 0.32, tireMat, rimMat);
  frontLeft.steerPivot.position.set(-0.88, frontWheelRadius, -1.42);
  frontLeft.steerPivot.name = "FrontLeftWheel";

  const frontRight = createWheelAssembly(frontWheelRadius, 0.32, tireMat, rimMat);
  frontRight.steerPivot.position.set(0.88, frontWheelRadius, -1.42);
  frontRight.steerPivot.name = "FrontRightWheel";

  const rearLeft = createWheelAssembly(rearWheelRadius, 0.4, tireMat, rimMat);
  rearLeft.steerPivot.position.set(-0.9, rearWheelRadius, 1.48);
  rearLeft.steerPivot.name = "RearLeftWheel";

  const rearRight = createWheelAssembly(rearWheelRadius, 0.4, tireMat, rimMat);
  rearRight.steerPivot.position.set(0.9, rearWheelRadius, 1.48);
  rearRight.steerPivot.name = "RearRightWheel";

  root.add(frontLeft.steerPivot, frontRight.steerPivot, rearLeft.steerPivot, rearRight.steerPivot);

  return {
    root,
    sprungGroup,
    driver,
    rwFlap,
    rearLightMat,
    wheels: { frontLeft, frontRight, rearLeft, rearRight },
  };
}

export function updateFormulaCarVisual(rig, carState, sample, elapsedTime) {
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

  const kerbBounce =
    carState.kerbIntensity > 0 ? Math.sin(elapsedTime * 55) * 0.015 * carState.kerbIntensity : 0;
  rig.sprungGroup.position.y = kerbBounce;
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

  rig.rwFlap.rotation.x = carState.aeroMode === "X" ? 0.06 : 0.42;

  if (carState.isBraking) {
    rig.rearLightMat.emissive.setHex(0xff1e1e);
    rig.rearLightMat.emissiveIntensity = 2.4;
  } else if (carState.isBoosting) {
    rig.rearLightMat.emissive.setHex(0xffb900);
    rig.rearLightMat.emissiveIntensity = 2.0 + Math.sin(elapsedTime * 28) * 0.8;
  } else {
    rig.rearLightMat.emissive.setHex(0xff1111);
    rig.rearLightMat.emissiveIntensity = 0.25;
  }
}
