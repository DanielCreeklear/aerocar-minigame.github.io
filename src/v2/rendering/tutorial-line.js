import * as THREE from "three";
import { TARGET_LANE } from "../game/tutorial.js";
import { trackCoordsToWorld } from "../tracks/geometry.js";

const COUNT = 4;
const SPACING = 6;

// Reuse a short set of road markers for the steering and braking exercises.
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
  function update(race) {
    const step = race.lesson ?? 0;
    line.visible = Boolean(race.tutorial && !race.lessonPassed && (step === 0 || step === 3));
    if (!line.visible) return;
    material.opacity = 0.84;
    material.color.setHex(step === 3 ? 0xf2eee4 : 0xffbb08);
    const start = Math.ceil((race.player.s + 8) / SPACING);
    const lane = step === 0 ? TARGET_LANE : 0;
    for (let i = start; i < start + COUNT; i++) {
      for (let j = 0; j < 6; j++) {
        const side = Math.floor(j / 2) - 1;
        const tip = side === 0 ? 1.2 : 0;
        const pos = trackCoordsToWorld(
          race.track,
          i * SPACING + tip + (j % 2) * 0.42,
          lane + side * 0.9,
          0.09,
        );
        points.setXYZ((i % COUNT) * 6 + j, pos.x, pos.y, pos.z);
      }
    }
    points.needsUpdate = true;
  }

  function dispose() {
    scene.remove(line);
    geometry.dispose();
    material.dispose();
  }
  return { update, dispose };
}
