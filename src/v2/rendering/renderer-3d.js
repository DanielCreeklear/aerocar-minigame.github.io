import * as THREE from "three";
import { wrapAngle } from "../../utils/math.js";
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

const _poseScratch = {};
const _playerPoseScratch = {};

function fillInterpolatedPose(car, alpha, target = _poseScratch) {
  if (alpha >= 0.999 || car.prevX === undefined) return car;
  Object.assign(target, car);
  target.x = car.prevX + (car.x - car.prevX) * alpha;
  target.y = car.prevY + (car.y - car.prevY) * alpha;
  target.z = car.prevZ + (car.z - car.prevZ) * alpha;
  target.yaw = (car.prevYaw ?? car.yaw) + wrapAngle(car.yaw - (car.prevYaw ?? car.yaw)) * alpha;
  target.pitch = (car.prevPitch ?? car.pitch) + (car.pitch - (car.prevPitch ?? car.pitch)) * alpha;
  target.roll = (car.prevRoll ?? car.roll) + (car.roll - (car.prevRoll ?? car.roll)) * alpha;
  target.wheelSpin =
    (car.prevWheelSpin ?? car.wheelSpin) +
    wrapAngle(car.wheelSpin - (car.prevWheelSpin ?? car.wheelSpin)) * alpha;
  return target;
}

function isSoftwareWebGL(gl) {
  if (!gl) return false;
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
    return /swiftshader|llvmpipe|software|warp|basic render driver/i.test(rendererStr);
  } catch {
    return false;
  }
}

export function createRenderer3D(canvas, track, cars, { cameraMode = "chase" } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  const softwareRenderer = isSoftwareWebGL(renderer.getContext());
  renderer.shadowMap.enabled = !softwareRenderer;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  const envRT = bakeSunsetEnvironment(renderer);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.65;

  const { keySun } = createEnvironment(scene);
  if (softwareRenderer && keySun) {
    keySun.castShadow = false;
  }
  let { group: circuitGroup, startLights } = createCircuitMesh(track);
  scene.add(circuitGroup);

  function setTrack(nextTrack) {
    if (!nextTrack) return;
    if (circuitGroup) {
      scene.remove(circuitGroup);
      circuitGroup.traverse((node) => {
        if (node.isMesh) {
          node.geometry?.dispose?.();
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const mat of mats) {
            if (mat?.map?.isCanvasTexture) mat.map.dispose();
            mat?.dispose?.();
          }
        }
      });
    }
    const rebuilt = createCircuitMesh(nextTrack);
    circuitGroup = rebuilt.group;
    startLights = rebuilt.startLights;
    scene.add(circuitGroup);
  }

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

  let dprCap = softwareRenderer ? 0.65 : 1.25;
  let emaFrameMs = 16.6;
  let perfCheckTimer = 0;

  function applySize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camRig.camera.aspect = width / Math.max(1, height);
    camRig.camera.updateProjectionMatrix();
  }

  function resize() {
    applySize();
  }

  resize();
  window.addEventListener("resize", resize);

  function updateStartLights(litCount, isGo, beatPulse = 0) {
    for (let i = 0; i < startLights.length; i++) {
      const mat = startLights[i];
      if (isGo) {
        mat.color.setHex(0x28e070);
        mat.emissive.setHex(0x28e070);
        mat.emissiveIntensity = 2.6;
      } else if (i < litCount) {
        mat.color.setHex(0xe52222);
        mat.emissive.setHex(0xff2424);
        mat.emissiveIntensity = 1.9 + beatPulse * 1.9;
      } else {
        mat.color.setHex(0x3a1010);
        mat.emissive.setHex(0x3a1010);
        mat.emissiveIntensity = 0.2;
      }
    }
  }

  function updateTunnelExposure(currSurface, dt) {
    // RRT4 Signature: brief eye-adaptation exposure spike exiting the dark tunnel into sunset light
    if (lastPlayerSurface === "tunnel" && currSurface !== "tunnel") {
      tunnelFlashTimer = 0.58;
    }
    lastPlayerSurface = currSurface;
    if (tunnelFlashTimer > 0) {
      tunnelFlashTimer = Math.max(0, tunnelFlashTimer - dt);
      const t = tunnelFlashTimer / 0.58;
      renderer.toneMappingExposure = 1.06 + 0.5 * Math.sin(t * Math.PI * 0.85);
    } else if (currSurface === "tunnel") {
      renderer.toneMappingExposure += (0.86 - renderer.toneMappingExposure) * Math.min(1, 6 * dt);
    } else {
      renderer.toneMappingExposure += (1.06 - renderer.toneMappingExposure) * Math.min(1, 8 * dt);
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
    const isPaused = countdownState.phase === "paused";
    const isFinished = countdownState.phase === "finished";
    const blend = isMenu || isCountdown || isPaused || isFinished ? 1 : alpha;
    let interpolatedPlayer = race.player;
    const simTime = isMenu || isCountdown ? performance.now() * 0.001 : race.elapsedTime;

    for (const car of race.cars) {
      const rig = carRigs.get(car.id);
      if (!rig) continue;
      rig.root.visible = !isMenu || car.isPlayer;
      if (!rig.root.visible) continue;
      const pose = fillInterpolatedPose(
        car,
        blend,
        car.isPlayer ? _playerPoseScratch : _poseScratch,
      );
      if (car.isPlayer) interpolatedPlayer = pose;
      const sample = sampleTrackAtS(race.track, pose.s);
      updateFormulaCarVisual(
        rig,
        pose,
        sample,
        simTime,
        isCountdown,
        countdownState.beatPulse || 0,
      );
    }

    if (keySun && interpolatedPlayer) {
      keySun.target.position.set(interpolatedPlayer.x, interpolatedPlayer.y, interpolatedPlayer.z);
      keySun.position.set(
        interpolatedPlayer.x - 135,
        interpolatedPlayer.y + 115,
        interpolatedPlayer.z + 115,
      );
    }

    // Automatically step down pixel ratio if device struggles to hold 45+ FPS
    if (!softwareRenderer && dt > 0 && dt < 0.25) {
      emaFrameMs += (dt * 1000 - emaFrameMs) * 0.08;
      perfCheckTimer += dt;
      if (perfCheckTimer >= 1.5) {
        perfCheckTimer = 0;
        const nextCap =
          emaFrameMs > 42 ? 0.65 : emaFrameMs > 34 ? 0.78 : emaFrameMs > 23 ? 1.0 : dprCap;
        if (nextCap < dprCap) {
          dprCap = nextCap;
          applySize();
        }
      }
    }

    if (ghostRig) {
      if (!isMenu && race.ghostSample) {
        ghostRig.root.visible = true;
        updateFormulaCarVisual(ghostRig, race.ghostSample, null, race.elapsedTime, false);
      } else {
        ghostRig.root.visible = false;
      }
    }

    updateTunnelExposure(race.player.trackSurface, dt);

    // Subtle optical shutter pop on each live-broadcast camera cut during countdown
    if (isCountdown && (camRig.cutFlashTimer || 0) > 0) {
      const cutRatio = camRig.cutFlashTimer / 0.16;
      renderer.toneMappingExposure += Math.min(0.22, cutRatio * 0.24);
    }

    if (!isFinished && !isPaused) {
      effects.update(isMenu ? [] : race.cars, dt, camRig.camera);
    }
    updateStartLights(countdownState.litCount, countdownState.isGo, countdownState.beatPulse || 0);
    updateChaseCamera(
      camRig,
      interpolatedPlayer,
      race.track,
      dt,
      race.elapsedTime,
      countdownState.phase,
      showcaseRect,
      countdownState,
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
    setTrack,
    toggleCamera: () => toggleCameraMode(camRig),
    getDrawCalls: () => renderer.info.render.calls,
    getTriangles: () => renderer.info.render.triangles,
    isSoftwareRenderer: () => softwareRenderer,
    dispose,
  };
}
