import { createTutorialLine } from "./tutorial-line.js";
import * as THREE from "three";
import { createCarFleet } from "./car-fleet.js";
import { createChaseCamera, toggleCameraMode, updateChaseCamera } from "./camera-3d.js";
import { createCircuitMesh } from "./circuit-3d.js";
import { createEffects3D } from "./effects-3d.js";
import { createWingWake } from "./wing-wake.js";
import { createEnvironment, createSunsetSkyDome } from "./environment-3d.js";

function bakeSunsetEnvironment(renderer, trackId) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(createSunsetSkyDome(trackId));
  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return envRT;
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
  // Touch devices retain contact shadows under cars, without a second scene pass.
  const mobile = window.matchMedia("(pointer: coarse)").matches;
  renderer.shadowMap.enabled = !softwareRenderer && !mobile;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  let envRT = bakeSunsetEnvironment(renderer, track?.id);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.65;

  const { keySun, applyTheme } = createEnvironment(scene);
  applyTheme(track?.id, renderer);
  if (!renderer.shadowMap.enabled && keySun) {
    keySun.castShadow = false;
  }
  let { group: circuitGroup, startLights } = createCircuitMesh(track);
  scene.add(circuitGroup);

  function setTrack(nextTrack) {
    if (!nextTrack) return;
    applyTheme(nextTrack.id, renderer);
    if (!softwareRenderer) {
      const nextEnv = bakeSunsetEnvironment(renderer, nextTrack.id);
      scene.environment = nextEnv.texture;
      envRT?.dispose?.();
      envRT = nextEnv;
    }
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
  const wingWake = createWingWake(scene);

  const tutorialLine = createTutorialLine(scene);
  const fleet = createCarFleet(scene, { compactRivals: mobile });
  const { syncCars } = fleet;
  let lastPlayerSurface = "asphalt";
  let tunnelFlashTimer = 0;

  syncCars(cars);

  const camRig = createChaseCamera(
    canvas.clientWidth / Math.max(1, canvas.clientHeight),
    cameraMode,
  );

  let dprCap = softwareRenderer ? 0.65 : 1.25;
  let emaFrameMs = 16.6;
  let perfCheckTimer = 0;
  let stableFrameTime = 0;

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
    const simTime = isMenu || isCountdown ? performance.now() * 0.001 : race.elapsedTime;

    tutorialLine.update(race);
    const interpolatedPlayer = fleet.update(race, countdownState, blend, simTime);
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
      stableFrameTime = emaFrameMs < 18 ? stableFrameTime + dt : 0;
      perfCheckTimer += dt;
      if (perfCheckTimer >= 1.5) {
        perfCheckTimer = 0;
        const nextCap =
          emaFrameMs > 42 ? 0.65 : emaFrameMs > 34 ? 0.78 : emaFrameMs > 23 ? 1.0 : dprCap;
        if (nextCap < dprCap) {
          dprCap = nextCap;
          stableFrameTime = 0;
          applySize();
        } else if (stableFrameTime >= 15 && dprCap < 1.25) {
          dprCap = dprCap < 0.78 ? 0.78 : dprCap < 1 ? 1 : 1.25;
          stableFrameTime = 0;
          applySize();
        }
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
      race.player.finished ? "finished" : countdownState.phase,
      showcaseRect,
      countdownState,
    );
    wingWake.update(
      countdownState.phase === "racing" && !race.player.finished && camRig.mode !== "hood"
        ? interpolatedPlayer
        : null,
      dt,
      camRig.camera.position,
    );
    renderer.render(scene, camRig.camera);
  }

  const screenPoint = new THREE.Vector3();
  function projectDriver(car) {
    screenPoint.set(car.x, car.y + 1.65, car.z).project(camRig.camera);
    if (screenPoint.z < -1 || screenPoint.z > 1) return null;
    return screenPoint;
  }

  function dispose() {
    window.removeEventListener("resize", resize);
    tutorialLine.dispose();
    wingWake.dispose();
    fleet.dispose();
    envRT.dispose();
    renderer.dispose();
  }

  return {
    render,
    projectDriver,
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
