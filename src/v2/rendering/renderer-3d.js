import { createTutorialLine } from "./tutorial-line.js";
import * as THREE from "three";
import { createCarFleet } from "./car-fleet.js";
import { createChaseCamera, toggleCameraMode, updateChaseCamera } from "./camera-3d.js";
import { createCircuitMesh } from "./circuit-3d.js";
import { createEffects3D } from "./effects-3d.js";
import { createWingWake } from "./wing-wake.js";
import { createSpeedWarp } from "./speed-warp.js";
import { createEnvironment, createSunsetSkyDome } from "./environment-3d.js";
import { createLiveCutVisuals } from "./live-cut-visuals.js";
import { createVolta8Visuals } from "./volta8-visuals.js";
import { getTrackTheme } from "../config/track-themes.js";
import { createQualityProfile } from "./quality-profile.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

function bakeSunsetEnvironment(renderer, trackId) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const sky = createSunsetSkyDome(trackId);
  envScene.add(sky);

  // Zero-cost studio/GI bounce cards baked once into the PMREM cube map
  // so dark chassis colors (e.g. Kairo green) catch crisp highlights from every angle.
  const extras = [];
  const addCard = (color, intensity, pos, rot, w, h) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    envScene.add(mesh);
    extras.push(geo, mat);
  };
  addCard(0xffdfb0, 2.2, [-14, 7, 10], [0, Math.PI * 0.65, 0], 18, 9); // Warm sunset key card
  addCard(0x9ecbff, 1.45, [14, 8, -10], [0, -Math.PI * 0.35, 0], 20, 10); // Cool twilight fill card
  addCard(0xeaf2ff, 1.25, [0, 16, 0], [Math.PI / 2, 0, 0], 24, 24); // Overhead skylight diffuser
  addCard(0x46526c, 0.9, [0, -12, 0], [-Math.PI / 2, 0, 0], 36, 36); // Ground bounce fill

  try {
    return pmrem.fromScene(envScene, 0.035);
  } finally {
    sky.geometry.dispose();
    sky.material.dispose();
    for (const r of extras) r.dispose();
    pmrem.dispose();
  }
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

export function createRenderer3D(
  canvas,
  track,
  cars,
  { cameraMode = "chase", onResizeError, playerLivery } = {},
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.debug.onShaderError = (gl, program, glVertexShader, glFragmentShader) => {
    const pLog = gl.getProgramInfoLog(program) || "";
    const vLog = glVertexShader ? gl.getShaderInfoLog(glVertexShader) || "" : "";
    const fLog = glFragmentShader ? gl.getShaderInfoLog(glFragmentShader) || "" : "";
    throw new Error([pLog, vLog, fLog].filter(Boolean).join(" | ") || "Shader WebGL inválido.");
  };
  try {
    return createRaceScene(renderer, canvas, track, cars, cameraMode, onResizeError, playerLivery);
  } catch (error) {
    renderer.dispose();
    throw error;
  }
}

function createRaceScene(renderer, canvas, track, cars, cameraMode, onResizeError, playerLivery) {
  const softwareRenderer = isSoftwareWebGL(renderer.getContext());
  // Touch devices retain contact shadows under cars, without a second scene pass.
  const mobile = window.matchMedia("(pointer: coarse)").matches;
  const quality = createQualityProfile({ mobile, softwareRenderer });
  renderer.shadowMap.enabled = quality.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const envCache = new Map();
  const circuitCache = new Map();
  let currentTrackId = track?.id ?? "";

  function disposeCircuitGroup(group) {
    if (!group) return;
    const disposed = new Set();
    group.traverse((node) => {
      if (node.isMesh) {
        node.geometry?.dispose?.();
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const mat of mats) {
          if (!mat || disposed.has(mat)) continue;
          disposed.add(mat);
          for (const key of ["map", "normalMap", "roughnessMap", "aoMap", "emissiveMap"]) {
            const tex = mat[key];
            if (tex && (tex.isCanvasTexture || tex.isDataTexture) && !disposed.has(tex)) {
              disposed.add(tex);
              tex.dispose();
            }
          }
          mat.dispose?.();
        }
      }
    });
  }

  function getOrBakeEnvironment(trackId) {
    const key = trackId || "default";
    let cached = envCache.get(key);
    if (!cached) {
      cached = bakeSunsetEnvironment(renderer, trackId);
      envCache.set(key, cached);
    }
    return cached;
  }

  let envRT = getOrBakeEnvironment(currentTrackId);
  scene.environment = envRT.texture;
  scene.environmentIntensity = quality.environmentIntensity;

  const { keySun, hemi, sunsetRim, applyTheme, applyEnvOverrides, updateEnvironment } =
    createEnvironment(scene, quality);
  const liveCutVisuals = createLiveCutVisuals(scene);
  let volta8Visuals = null;
  let volta8TrackId = null;
  let currentLiveCutModel = null;
  let currentVolta8Directives = null;
  let activeModeId = "race";
  let lightTheme = getTrackTheme(track?.id);
  let weatherOverride = null;
  let weatherSunScale = 1.0;
  let weatherHemiScale = 1.0;
  let weatherExpScale = 1.0;
  let tunnelShade = 0;
  let forceShadowRefresh = true;
  let lastStartLightsKey = "";
  const tunnelLamp = new THREE.PointLight(0xffdba6, 0, 22, 2);
  scene.add(tunnelLamp);

  function syncWeatherScales() {
    if (weatherOverride === "storm") {
      weatherSunScale = 0.72;
      weatherHemiScale = 0.86;
      weatherExpScale = 0.93;
    } else if (weatherOverride === "clear" && lightTheme.rain > 0) {
      weatherSunScale = 1.1;
      weatherHemiScale = 1.0;
      weatherExpScale = 1.05;
    } else {
      weatherSunScale = 1.0;
      weatherHemiScale = 1.0;
      weatherExpScale = 1.0;
    }
  }

  function isTrackWet() {
    if (weatherOverride === "storm") return true;
    if (weatherOverride === "clear") return false;
    return Boolean(lightTheme.wet);
  }

  syncWeatherScales();
  applyTheme(track?.id, renderer, weatherOverride);
  if (renderer.domElement?.style) {
    renderer.domElement.style.filter = lightTheme.colorGrade || "";
  }
  if (keySun) {
    keySun.castShadow = quality.shadows;
    if (quality.shadows) {
      const f = quality.shadowFrustum || 62;
      keySun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
      keySun.shadow.camera.left = -f;
      keySun.shadow.camera.right = f;
      keySun.shadow.camera.top = f;
      keySun.shadow.camera.bottom = -f;
      keySun.shadow.camera.near = 140;
      keySun.shadow.camera.far = 420;
      keySun.shadow.camera.updateProjectionMatrix();
      keySun.shadow.radius = quality.shadowRadius ?? 2.0;
      keySun.shadow.intensity = quality.shadowIntensity ?? 0.85;
      keySun.shadow.bias = -0.0005;
      keySun.shadow.normalBias = 0.035;
      // Update manually so we can skip shadow rendering completely inside tunnels
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
    }
  }
  let { group: circuitGroup, startLights, updateCrowd } = createCircuitMesh(track, quality);
  circuitCache.set(currentTrackId, { group: circuitGroup, startLights, updateCrowd });
  scene.add(circuitGroup);

  function setTrack(nextTrack) {
    if (!nextTrack || nextTrack.id === currentTrackId) return;
    currentTrackId = nextTrack.id;
    lightTheme = getTrackTheme(nextTrack.id);
    tunnelShade = 0;
    syncWeatherScales();
    applyTheme(nextTrack.id, renderer, weatherOverride);
    if (renderer.domElement?.style) {
      renderer.domElement.style.filter = lightTheme.colorGrade || "";
    }
    effects.setWet(isTrackWet());
    envRT = getOrBakeEnvironment(nextTrack.id);
    scene.environment = envRT.texture;
    if (circuitGroup) {
      scene.remove(circuitGroup);
    }
    let entry = circuitCache.get(nextTrack.id);
    if (!entry) {
      // Keep GPU memory bounded on mobile by keeping up to 3 circuits cached
      if (circuitCache.size >= 3) {
        const oldestKey = circuitCache.keys().next().value;
        const oldest = circuitCache.get(oldestKey);
        if (oldest && oldestKey !== nextTrack.id) {
          circuitCache.delete(oldestKey);
          disposeCircuitGroup(oldest.group);
        }
      }
      entry = createCircuitMesh(nextTrack, quality);
      circuitCache.set(nextTrack.id, entry);
    }
    circuitGroup = entry.group;
    startLights = entry.startLights;
    updateCrowd = entry.updateCrowd;
    scene.add(circuitGroup);
    forceShadowRefresh = true;
    lastStartLightsKey = "";
  }

  function setWeather(nextWeather = null) {
    const normalized = nextWeather === "storm" || nextWeather === "clear" ? nextWeather : null;
    if (normalized === weatherOverride) return;
    weatherOverride = normalized;
    syncWeatherScales();
    applyTheme(currentTrackId, renderer, weatherOverride);
    effects.setWet(isTrackWet());
  }

  const effects = createEffects3D(scene);
  effects.setWet(isTrackWet());
  const wingWake = createWingWake(scene);
  const speedWarp = createSpeedWarp(scene);

  const tutorialLine = createTutorialLine(scene);
  const fleet = createCarFleet(scene, { compactRivals: mobile, quality, playerLivery });
  const { syncCars } = fleet;

  syncCars(cars);

  const camRig = createChaseCamera(
    canvas.clientWidth / Math.max(1, canvas.clientHeight),
    cameraMode,
  );

  let dprCap = quality.dprCap;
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
    try {
      applySize();
    } catch (error) {
      if (!onResizeError) throw error;
      onResizeError(error);
    }
  }

  applySize();
  window.addEventListener("resize", resize);

  function updateStartLights(litCount, isGo, beatPulse = 0) {
    const key = isGo ? "go" : `${litCount}:${Math.round(beatPulse * 20)}`;
    if (key === lastStartLightsKey) return;
    lastStartLightsKey = key;
    for (let i = 0; i < startLights.length; i++) {
      const mat = startLights[i];
      const haloMat = mat.userData?.haloMat;
      if (isGo) {
        mat.color.setHex(0x28e070);
        mat.emissive.setHex(0x28e070);
        mat.emissiveIntensity = 2.6;
        if (haloMat) {
          haloMat.color.setHex(0x28e070);
          haloMat.opacity = 0.65;
        }
      } else if (i < litCount) {
        mat.color.setHex(0xe52222);
        mat.emissive.setHex(0xff2424);
        mat.emissiveIntensity = 1.9 + beatPulse * 1.9;
        if (haloMat) {
          haloMat.color.setHex(0xff2424);
          haloMat.opacity = 0.42 + beatPulse * 0.34;
        }
      } else {
        mat.color.setHex(0x3a1010);
        mat.emissive.setHex(0x3a1010);
        mat.emissiveIntensity = 0.2;
        if (haloMat) haloMat.opacity = 0;
      }
    }
  }

  function updateDrivingLight(player, activeTrack, dt, isMenu = false) {
    const [sunX, sunY, sunZ] = lightTheme.sunPos;
    const lead = isMenu || !quality.shadows ? 0 : (quality.shadowFrustum || 56) * 0.58;
    const fwdX = Math.sin(player.yaw || 0);
    const fwdZ = -Math.cos(player.yaw || 0);
    const tx = player.x + fwdX * lead;
    const tz = player.z + fwdZ * lead;
    keySun.target.position.set(tx, player.y, tz);
    keySun.position.set(tx + sunX, player.y + sunY, tz + sunZ);

    const inTunnel = player.trackSurface === "tunnel";
    tunnelShade += ((inTunnel ? 1 : 0) - tunnelShade) * (1 - Math.exp(-5.5 * dt));
    keySun.intensity = lightTheme.sunIntensity * weatherSunScale * (1 - tunnelShade * 0.87);
    hemi.intensity = lightTheme.hemiIntensity * weatherHemiScale * (1 - tunnelShade * 0.52);
    sunsetRim.intensity = lightTheme.rimIntensity * (1 - tunnelShade * 0.8);
    scene.environmentIntensity = quality.environmentIntensity * (1 - tunnelShade * 0.68);
    renderer.toneMappingExposure = lightTheme.exposure * weatherExpScale * (1 - tunnelShade * 0.08);

    if (quality.shadows) {
      // Always update every frame outdoors so shadows never lag behind or strobe at high speed
      const shouldUpdateShadow = forceShadowRefresh || tunnelShade < 0.9;
      renderer.shadowMap.needsUpdate = shouldUpdateShadow;
      if (shouldUpdateShadow) forceShadowRefresh = false;
    }

    if (tunnelShade < 0.012) {
      tunnelLamp.intensity = 0;
      return;
    }
    // Match the spacing of the visible ceiling strips. Fade between lamps
    // before swapping the light position so there is no lighting jump.
    const spacing = activeTrack.spacing * 6;
    const lampS = Math.round(player.s / spacing) * spacing;
    const lamp = sampleTrackAtS(activeTrack, lampS);
    const phase = Math.abs(player.s - lampS) / (spacing * 0.5);
    tunnelLamp.position.set(lamp.position.x, lamp.position.y + 5.45, lamp.position.z);
    tunnelLamp.intensity =
      lamp.surface === "tunnel"
        ? 38 * Math.cos((Math.min(1, phase) * Math.PI) / 2) ** 2 * tunnelShade
        : 0;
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
    const isReplay = countdownState.phase === "replay";
    const isReplayPaused = isReplay && Boolean(countdownState.replayPaused);
    const isFinished = countdownState.phase === "finished";
    const blend = isMenu || isCountdown || isPaused || isReplay || isFinished ? 1 : alpha;
    const simTime = isMenu || isCountdown ? performance.now() * 0.001 : race.elapsedTime;
    const effectDt = isReplayPaused ? 0 : dt;

    tutorialLine.update(race);
    const interpolatedPlayer = fleet.update(race, countdownState, blend, simTime);
    updateDrivingLight(interpolatedPlayer, race.track, effectDt, isMenu);

    // Automatically step down pixel ratio gently if device struggles to hold 40+ FPS
    if (!softwareRenderer && dt > 0 && dt < 0.25) {
      emaFrameMs += (dt * 1000 - emaFrameMs) * 0.06;
      stableFrameTime = emaFrameMs < 18.5 ? stableFrameTime + dt : 0;
      perfCheckTimer += dt;
      if (perfCheckTimer >= 2.0) {
        perfCheckTimer = 0;
        const floor = quality.dprFloor;
        const nextCap =
          emaFrameMs > 44
            ? Math.max(floor, dprCap - 0.25)
            : emaFrameMs > 28
              ? Math.max(floor, Math.min(dprCap, 1.0))
              : dprCap;
        if (nextCap < dprCap) {
          dprCap = nextCap;
          stableFrameTime = 0;
          applySize();
        } else if (stableFrameTime >= 10 && dprCap < quality.dprCap) {
          dprCap = Math.min(quality.dprCap, dprCap + 0.25);
          stableFrameTime = 0;
          applySize();
        }
      }
    }

    // Subtle optical shutter pop on each live-broadcast camera cut during countdown
    if (isCountdown && (camRig.cutFlashTimer || 0) > 0) {
      const cutRatio = camRig.cutFlashTimer / 0.16;
      renderer.toneMappingExposure += Math.min(0.22, cutRatio * 0.24);
    }

    if (!isFinished && !isPaused && !isReplayPaused) {
      effects.update(isMenu ? [] : race.cars, effectDt, camRig.camera);
    }
    updateStartLights(countdownState.litCount, countdownState.isGo, countdownState.beatPulse || 0);
    updateChaseCamera(
      camRig,
      interpolatedPlayer,
      race.track,
      effectDt,
      race.elapsedTime,
      race.player.finished ? "finished" : countdownState.phase,
      showcaseRect,
      countdownState,
    );
    const showWingWake =
      !race.player.finished &&
      ((countdownState.phase === "racing" && camRig.mode !== "hood") ||
        (isReplay && camRig.lastReplayCam !== "onboard"));
    wingWake.update(showWingWake ? interpolatedPlayer : null, effectDt, camRig.camera.position);
    speedWarp.update(
      interpolatedPlayer,
      effectDt,
      camRig.camera.aspect,
      countdownState.phase === "racing" && !race.player.finished,
    );
    updateCrowd?.(simTime, isMenu || isCountdown || isFinished);
    const isFixedBroadcast = isMenu || isCountdown || (isReplay && camRig.lastReplayCam === "tv");
    const allowLensFx =
      !isMenu &&
      !isFinished &&
      !isFixedBroadcast &&
      (countdownState.phase === "racing" || (isReplay && camRig.lastReplayCam !== "heli"));

    const liveCutActive =
      activeModeId === "live_cut" && (countdownState.phase === "racing" || isCountdown);
    liveCutVisuals.setActive(liveCutActive);
    if (liveCutActive) {
      liveCutVisuals.update({ model: currentLiveCutModel, cars: race.cars, dt: effectDt });
    }

    const volta8Active =
      activeModeId === "volta8" && (countdownState.phase === "racing" || isCountdown);
    if (volta8Active && (!volta8Visuals || volta8TrackId !== race.track?.id)) {
      volta8Visuals?.dispose();
      volta8Visuals = createVolta8Visuals(scene, race.track);
      volta8TrackId = race.track?.id || null;
    }
    if (volta8Visuals) {
      volta8Visuals.setActive(volta8Active);
      if (volta8Active) {
        const envOverrides = volta8Visuals.getEnvOverrides(currentVolta8Directives);
        applyEnvOverrides(envOverrides, renderer);
        volta8Visuals.update({
          directives: currentVolta8Directives,
          playerCar: interpolatedPlayer,
          rivalCars: race.cars,
          elapsedTime: simTime,
          dt: effectDt,
        });
      } else if (currentVolta8Directives === null) {
        applyEnvOverrides(null, renderer);
      }
    }

    updateEnvironment(
      effectDt,
      camRig.camera,
      interpolatedPlayer,
      tunnelShade,
      canvas.clientWidth || 390,
      canvas.clientHeight || 844,
      Boolean(countdownState.replayReset),
      allowLensFx,
      isFixedBroadcast,
      renderer.getPixelRatio?.() || 1,
    );
    renderer.render(scene, camRig.camera);
  }

  const screenPoint = new THREE.Vector3();
  function projectDriver(car) {
    screenPoint.set(car.x, car.y + 1.65, car.z).project(camRig.camera);
    if (screenPoint.z < -1 || screenPoint.z > 1) return null;
    return screenPoint;
  }

  function setModeVisuals({ mode = "race", liveCutModel = null, volta8Directives = null } = {}) {
    const prevMode = activeModeId;
    activeModeId = mode;
    currentLiveCutModel = liveCutModel;
    currentVolta8Directives = volta8Directives;
    if (prevMode === "volta8" && mode !== "volta8") {
      applyEnvOverrides(null, renderer);
    }
  }

  function dispose() {
    window.removeEventListener("resize", resize);
    liveCutVisuals.dispose();
    volta8Visuals?.dispose();
    tutorialLine.dispose();
    wingWake.dispose();
    speedWarp.dispose();
    fleet.dispose();
    for (const entry of circuitCache.values()) {
      disposeCircuitGroup(entry.group);
    }
    circuitCache.clear();
    for (const rt of envCache.values()) {
      rt.dispose();
    }
    envCache.clear();
    renderer.dispose();
  }

  return {
    render,
    projectDriver,
    resize,
    syncCars,
    setTrack,
    setWeather,
    setModeVisuals,
    toggleCamera: () => toggleCameraMode(camRig),
    getShowcaseShot: () => camRig.showcaseShot || null,
    getReplayActiveCamera: () => camRig.lastReplayCam || null,
    getDrawCalls: () => renderer.info.render.calls,
    getTriangles: () => renderer.info.render.triangles,
    isSoftwareRenderer: () => softwareRenderer,
    dispose,
  };
}
