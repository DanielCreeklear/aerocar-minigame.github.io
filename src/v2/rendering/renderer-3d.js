import * as THREE from "three";
import { sampleTrackAtS } from "../tracks/geometry.js";
import { createChaseCamera, toggleCameraMode, updateChaseCamera } from "./camera-3d.js";
import { createCircuitMesh } from "./circuit-3d.js";
import { createEffects3D } from "./effects-3d.js";
import { createEnvironment } from "./environment-3d.js";
import { createFormulaCarMesh, updateFormulaCarVisual } from "./formula-car-3d.js";

export function createRenderer3D(canvas, track, cars, { cameraMode = "chase" } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  createEnvironment(scene);
  const { group: circuitGroup, startLights } = createCircuitMesh(track);
  scene.add(circuitGroup);

  const effects = createEffects3D(scene);

  const carRigs = new Map();

  function syncCars(nextCars) {
    for (const rig of carRigs.values()) {
      scene.remove(rig.root);
    }
    carRigs.clear();
    for (const car of nextCars) {
      const rig = createFormulaCarMesh(car.teamId, car.isPlayer);
      scene.add(rig.root);
      carRigs.set(car.id, rig);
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

  function render(race, dt, countdownState = { litCount: 0, isGo: true }) {
    for (const car of race.cars) {
      const rig = carRigs.get(car.id);
      if (!rig) continue;
      const sample = sampleTrackAtS(race.track, car.s);
      updateFormulaCarVisual(rig, car, sample, race.elapsedTime);
    }

    effects.update(race.cars, dt);
    updateStartLights(countdownState.litCount, countdownState.isGo);
    updateChaseCamera(camRig, race.player, race.track, dt, race.elapsedTime);
    renderer.render(scene, camRig.camera);
  }

  function dispose() {
    window.removeEventListener("resize", resize);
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
