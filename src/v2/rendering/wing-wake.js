import * as THREE from "three";

const SAMPLES = 12;
const SAMPLE_PERIOD = 1 / 45;
const SIDES = [-1, 1];
const WING_REAR_OFFSET = 2.14;

export function createWingWake(scene) {
  const positions = new THREE.BufferAttribute(new Float32Array(SIDES.length * SAMPLES * 6), 3);
  const colors = new THREE.BufferAttribute(new Float32Array(SIDES.length * SAMPLES * 8), 4);
  positions.setUsage(THREE.DynamicDrawUsage);
  colors.setUsage(THREE.DynamicDrawUsage);
  const indices = [];
  for (let side = 0; side < SIDES.length; side++) {
    for (let i = 0; i < SAMPLES - 1; i++) {
      const a = (side * SAMPLES + i) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colors);
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({
    color: 0xd2e0e6,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "rear-wing-wake";
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  const history = SIDES.map(() => Array.from({ length: SAMPLES }, () => new THREE.Vector3()));
  const tips = SIDES.map(() => new THREE.Vector3());
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  let head = 0;
  let count = 0;
  let timer = 0;
  let opacity = 0;

  function update(player, dt, cameraPosition) {
    if (!player || reducedMotion?.matches) {
      mesh.visible = false;
      count = 0;
      timer = 0;
      opacity = 0;
      return;
    }

    const boosting = player.isBoosting && player.speed > 36;
    const overtaking = boosting && Boolean(player.overtakeReady);
    const apexFlash = (player.apexXFlashTimer || 0) > 0;
    const aeroWake = player.aeroMode === "X" && player.speed > 52;
    const draftWake = player.slipstreamActive && player.speed > 44;
    const targetOpacity = apexFlash ? 0.85 : boosting ? 0.72 : aeroWake || draftWake ? 0.44 : 0;
    const frameTime = Math.min(dt, 0.05);
    opacity += (targetOpacity - opacity) * (1 - Math.exp(-12 * frameTime));
    if (opacity < 0.015) {
      mesh.visible = false;
      count = 0;
      timer = 0;
      return;
    }

    // Color-code the aero signature so ERS, Overtake, APEX X and Aero X pop instantly in clips
    if (apexFlash) material.color.setHex(0xffc933);
    else if (overtaking) material.color.setHex(0x4be8ff);
    else if (boosting) material.color.setHex(0xffb838);
    else material.color.setHex(0xdcf0ff);

    const sin = Math.sin(player.yaw);
    const cos = Math.cos(player.yaw);
    const cameraBehindWing =
      (player.x - cameraPosition.x) * sin + (cameraPosition.z - player.z) * cos - WING_REAR_OFFSET;
    // Keep the wake framed cleanly behind the car without clipping the lens
    const maxLen = apexFlash ? 8.2 : boosting ? 7.4 : 4.2;
    const trailLength = Math.min(maxLen, Math.max(1.2, cameraBehindWing * 0.88));
    for (let side = 0; side < SIDES.length; side++) {
      const tip = SIDES[side] * 0.56;
      tips[side].set(
        player.x - sin * WING_REAR_OFFSET + cos * tip,
        player.y + 0.91,
        player.z + cos * WING_REAR_OFFSET + sin * tip,
      );
    }

    timer += frameTime;
    if (count === 0 || timer >= SAMPLE_PERIOD) {
      timer %= SAMPLE_PERIOD;
      head = (head + 1) % SAMPLES;
      count = Math.min(count + 1, SAMPLES - 1);
      for (let side = 0; side < SIDES.length; side++) history[side][head].copy(tips[side]);
    }
    for (let side = 0; side < SIDES.length; side++) {
      for (let i = 0; i < SAMPLES; i++) {
        const point = i === 0
          ? tips[side]
          : history[side][(head + SAMPLES - Math.min(i, count) + 1) % SAMPLES];
        const age = Math.min(point.distanceTo(tips[side]) / trailLength, 1);
        const width = (boosting || apexFlash ? 0.038 : 0.022) + age * (boosting || apexFlash ? 0.072 : 0.038);
        const alpha = i > count ? 0 : opacity * Math.sin(Math.PI * Math.min(age * 1.1, 1)) * (1 - age * 0.42);
        const vertex = (side * SAMPLES + i) * 2;
        positions.setXYZ(vertex, point.x - width * cos, point.y - width * 0.55, point.z - width * sin);
        positions.setXYZ(vertex + 1, point.x + width * cos, point.y + width * 0.55, point.z + width * sin);
        colors.setXYZW(vertex, 1, 1, 1, alpha);
        colors.setXYZW(vertex + 1, 1, 1, 1, alpha);
      }
    }
    positions.needsUpdate = true;
    colors.needsUpdate = true;
    mesh.visible = count >= 2;
  }

  function dispose() {
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { update, dispose };
}
