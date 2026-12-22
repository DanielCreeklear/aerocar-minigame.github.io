import * as THREE from "three";
import { TARGET_LANE } from "../game/tutorial.js";
import { trackCoordsToWorld } from "../tracks/geometry.js";

const COUNT = 8;
const SPACING = 5.5;
const COLORS = [0xffcf33, 0xffa818, 0xffe45c, 0xff4d3b, 0x3ce0eb];

// Recycle animated glowing road chevrons ahead of the car in a single draw call.
export function createTutorialLine(scene) {
  const geometry = new THREE.BufferGeometry();
  const points = new THREE.BufferAttribute(new Float32Array(COUNT * 6 * 3), 3);
  geometry.setAttribute("position", points);
  const indices = [];
  for (let i = 0; i < COUNT; i++) {
    for (const n of [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]) indices.push(i * 6 + n);
  }
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
    toneMapped: false,
    transparent: true,
    opacity: 0.92,
  });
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
    const t = race.elapsedTime || 0;
    // Animate pulsing brightness synced to the track forward motion.
    material.opacity = race.lessonPassed ? 0.95 : 0.68 + 0.28 * Math.sin(t * 7.5);
    material.color.setHex(race.lessonPassed ? 0x5de897 : COLORS[step]);
    const scrollOffset = (t * 14) % SPACING;
    const start = Math.floor((race.player.s - scrollOffset) / SPACING) + 1;
    const lane = step === 0 ? TARGET_LANE : 0;
    for (let i = start; i < start + COUNT; i++) {
      for (let j = 0; j < 6; j++) {
        const side = Math.floor(j / 2) - 1;
        const tip = side === 0 ? (step === 2 ? -1.4 : 1.5) : 0;
        const pos = trackCoordsToWorld(
          race.track,
          i * SPACING + scrollOffset + tip + (j % 2) * 0.72,
          lane + side * 1.35,
          0.09,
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
