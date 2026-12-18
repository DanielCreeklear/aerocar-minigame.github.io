import * as THREE from "three";
import { sampleTrackAtS } from "../tracks/geometry.js";
import { createChaseCamera, toggleCameraMode, updateChaseCamera } from "./camera-3d.js";
import { createCircuitMesh } from "./circuit-3d.js";
import { createEffects3D } from "./effects-3d.js";
import { createEnvironment, createSunsetSkyDome } from "./environment-3d.js";
import { createFormulaCarMesh, updateFormulaCarVisual } from "./formula-car-3d.js";

function bakeSunsetEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(createSunsetSkyDome());
  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return envRT;
}

function lerpWrappedAngle(from, to, alpha, period = Math.PI * 2) {
  const half = period * 0.5;
  let diff = (to - from) % period;
  if (diff > half) diff -= period;
  if (diff < -half) diff += period;
  return from + diff * alpha;
}

function createInterpolatedPose(car, alpha) {
  if (alpha >= 0.999 || car.prevX === undefined) return car;
  return {
    ...car,
    x: car.prevX + (car.x - car.prevX) * alpha,
    y: car.prevY + (car.y - car.prevY) * alpha,
    z: car.prevZ + (car.z - car.prevZ) * alpha,
    yaw: lerpWrappedAngle(car.prevYaw ?? car.yaw, car.yaw, alpha),
    pitch: (car.prevPitch ?? car.pitch) + (car.pitch - (car.prevPitch ?? car.pitch)) * alpha,
    roll: (car.prevRoll ?? car.roll) + (car.roll - (car.prevRoll ?? car.roll)) * alpha,
    wheelSpin: lerpWrappedAngle(car.prevWheelSpin ?? car.wheelSpin, car.wheelSpin, alpha),
  };
}

export function createRenderer3D(canvas, track, cars, { cameraMode = "chase" } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  const envRT = bakeSunsetEnvironment(renderer);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.88;

  createEnvironment(scene);
  const { group: circuitGroup, startLights } = createCircuitMesh(track);
  scene.add(circuitGroup);

  const effects = createEffects3D(scene);

  const carRigs = new Map();
  let ghostRig = null;
  let lastPlayerSurface = "asphalt";
  let tunnelFlashTimer = 0;

  function syncCars(nextCars) {
    for (const rig of carRigs.values()) {
      scene.remove(rig.root);
    }
    carRigs.clear();
    if (ghostRig) {
      scene.remove(ghostRig.root);
      ghostRig = null;
    }
    for (const car of nextCars) {
      const rig = createFormulaCarMesh(car.teamId, car.isPlayer);
      scene.add(rig.root);
      carRigs.set(car.id, rig);
      if (car.isPlayer) {
        ghostRig = createFormulaCarMesh(car.teamId, false, { ghostMode: true });
        ghostRig.root.visible = false;
        scene.add(ghostRig.root);
      }
    }
  }

  syncCars(cars);

  const camRig = createChaseCamera(
    canvas.clientWidth / Math.max(1, canvas.clientHeight),
    cameraMode,
  );

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camRig.camera.aspect = width / Math.max(1, height);
    camRig.camera.updateProjectionMatrix();
  }

  resize();
  window.addEventListener("resize", resize);

  function updateStartLights(litCount, isGo) {
    for (let i = 0; i < startLights.length; i++) {
      const mat = startLights[i];
      if (isGo) {
        mat.color.setHex(0x28e070);
        mat.emissive.setHex(0x28e070);
        mat.emissiveIntensity = 1.8;
      } else if (i < litCount) {
        mat.color.setHex(0xe52222);
        mat.emissive.setHex(0xe52222);
        mat.emissiveIntensity = 2.2;
      } else {
        mat.color.setHex(0x3a1010);
        mat.emissive.setHex(0x3a1010);
        mat.emissiveIntensity = 0.2;
      }
    }
  }

  function render(
    race,
    dt,
    countdownState = { phase: "racing", litCount: 0, isGo: true },
    showcaseRect = null,
    alpha = 1,
  ) {
    const isMenu = countdownState.phase === "menu";
    const isCountdown = countdownState.phase === "countdown";
    const blend = isMenu || isCountdown ? 1 : alpha;
    let interpolatedPlayer = race.player;

    for (const car of race.cars) {
      const rig = carRigs.get(car.id);
      if (!rig) continue;
      rig.root.visible = !isMenu || car.isPlayer;
      if (!rig.root.visible) continue;
      const pose = createInterpolatedPose(car, blend);
      if (car.isPlayer) interpolatedPlayer = pose;
      const sample = sampleTrackAtS(race.track, pose.s);
      updateFormulaCarVisual(
        rig,
        pose,
        sample,
        isMenu || isCountdown ? performance.now() * 0.001 : race.elapsedTime,
        isCountdown,
        dt,
      );
    }

    if (ghostRig) {
      if (!isMenu && race.ghostSample) {
        ghostRig.root.visible = true;
        updateFormulaCarVisual(ghostRig, race.ghostSample, null, race.elapsedTime, false);
      } else {
        ghostRig.root.visible = false;
      }
    }

    // RRT4 Signature: brief eye-adaptation exposure spike exiting the dark tunnel into sunset light
    const currSurf = race.player.trackSurface;
    if (lastPlayerSurface === "tunnel" && currSurf !== "tunnel") {
      tunnelFlashTimer = 0.58;
    }
    lastPlayerSurface = currSurf;
    if (tunnelFlashTimer > 0) {
      tunnelFlashTimer = Math.max(0, tunnelFlashTimer - dt);
      const t = tunnelFlashTimer / 0.58;
      renderer.toneMappingExposure = 1.18 + 0.56 * Math.sin(t * Math.PI * 0.85);
    } else if (currSurf === "tunnel") {
      renderer.toneMappingExposure += (0.94 - renderer.toneMappingExposure) * Math.min(1, 6 * dt);
    } else {
      renderer.toneMappingExposure += (1.18 - renderer.toneMappingExposure) * Math.min(1, 8 * dt);
    }

    effects.update(isMenu ? [] : race.cars, dt, camRig.camera);
    updateStartLights(countdownState.litCount, countdownState.isGo);
    updateChaseCamera(
      camRig,
      interpolatedPlayer,
      race.track,
      dt,
      race.elapsedTime,
      countdownState.phase,
      showcaseRect,
    );
    renderer.render(scene, camRig.camera);
  }

  function dispose() {
    window.removeEventListener("resize", resize);
    envRT.dispose();
    renderer.dispose();
  }

  return {
    render,
    resize,
    syncCars,
    toggleCamera: () => toggleCameraMode(camRig),
    getDrawCalls: () => renderer.info.render.calls,
    getTriangles: () => renderer.info.render.triangles,
    dispose,
  };
}
