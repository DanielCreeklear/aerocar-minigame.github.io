import * as THREE from "three";
import { TARGET_LANE } from "../game/tutorial.js";
import { trackCoordsToWorld } from "../tracks/geometry.js";

const COUNT = 7;
const SPACING = 5;
const COLORS = [0xffb808, 0xffb808, 0xff5038, 0xffb808, 0x46d5da];

// Recycle road markings only as the car passes them. All seven share one draw call.
export function createTutorialLine(scene) {
  const geometry = new THREE.BufferGeometry();
  const points = new THREE.BufferAttribute(new Float32Array(COUNT * 6 * 3), 3);
  geometry.setAttribute("position", points);
  const indices = [];
  for (let i = 0; i < COUNT; i++) {
    for (const n of [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]) indices.push(i * 6 + n);
  }
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
  const line = new THREE.Mesh(geometry, material);
  line.frustumCulled = false;
  line.visible = false;
  scene.add(line);
  let lastRace, lastStep, lastStart;

  function update(race) {
    line.visible = Boolean(race.tutorial);
    if (!line.visible) {
      lastRace = null;
      return;
    }
    const step = race.lesson ?? 0;
    const start = Math.floor(race.player.s / SPACING) + 1;
    material.color.setHex(race.lessonPassed ? 0x5de897 : COLORS[step]);
    if (lastRace === race && lastStep === step && lastStart === start) return;
    const refresh = lastRace !== race || lastStep !== step;
    const lane = step === 0 ? TARGET_LANE : 0;
    for (let i = start; i < start + COUNT; i++) {
      if (!refresh && i >= lastStart && i < lastStart + COUNT) continue;
      for (let j = 0; j < 6; j++) {
        const side = Math.floor(j / 2) - 1;
        const tip = side === 0 ? (step === 2 ? -1 : 1) : 0;
        const pos = trackCoordsToWorld(
          race.track,
          i * SPACING + tip + (j % 2) * 0.55,
          lane + side * 1.1,
          0.075,
        );
        points.setXYZ((i % COUNT) * 6 + j, pos.x, pos.y, pos.z);
      }
    }
    points.needsUpdate = true;
    lastStart = start;
    lastStep = step;
    lastRace = race;
  }

  function dispose() {
    scene.remove(line);
    geometry.dispose();
    material.dispose();
  }
  return { update, dispose };
}
