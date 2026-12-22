import * as THREE from "three";
import { sampleTrackAtS } from "../tracks/geometry.js";

// One distant silhouette per circuit. Keep it clear of every part of the course,
// including nearby parallel sections, rather than relying only on the local wall.
export function findLandmarkPlacement(track) {
  for (const ratio of [0.42, 0.3, 0.58, 0.2, 0.7]) {
    const sample = sampleTrackAtS(track, track.length * ratio);
    if (sample.surface === "tunnel") continue;
    for (const side of [1, -1]) {
      const offset =
        side * (sample.width / 2 + (side > 0 ? sample.runoffRight : sample.runoffLeft) + 38);
      const x = sample.position.x + sample.right.x * offset;
      const z = sample.position.z + sample.right.z * offset;
      const clear = track.samples.every((other) => {
        const distance = Math.hypot(x - other.position.x, z - other.position.z);
        return distance > other.width / 2 + Math.max(other.runoffLeft, other.runoffRight) + 9;
      });
      if (clear) return { x, y: sample.position.y, z };
    }
  }
  return null;
}

const LANDMARK_STYLES = {
  "aurora-prototype": { color: 0xe7e4d6, accent: 0xc84935, top: "beacon" },
  "port-meridian": { color: 0x394c5a, accent: 0xffb808, top: "crane" },
  "hyperion-flats": { color: 0xd5c7aa, accent: 0xe58b42, top: "ring" },
  "serra-apice": { color: 0xb5aaa0, accent: 0xd94c35, top: "beacon" },
  "helios-arena": { color: 0xd5d1c5, accent: 0xffb808, top: "ring" },
};

export function addTrackLandmark(group, track) {
  const pos = findLandmarkPlacement(track);
  if (!pos) return;
  const style = LANDMARK_STYLES[track.id] || LANDMARK_STYLES["aurora-prototype"];
  const base = new THREE.Group();
  base.name = `landmark-${track.id}`;
  base.position.set(pos.x, pos.y, pos.z);
  const body = new THREE.MeshStandardMaterial({ color: style.color, roughness: 0.78 });
  const accent = new THREE.MeshStandardMaterial({ color: style.accent, roughness: 0.58 });
  const column = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.8, 17, 8), body);
  column.position.y = 8.5;
  base.add(column);
  if (style.top === "crane") {
    const boom = new THREE.Mesh(new THREE.BoxGeometry(11, 0.75, 0.75), accent);
    boom.position.set(3.5, 17, 0);
    base.add(boom);
  } else if (style.top === "ring") {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.38, 8, 20), accent);
    ring.position.y = 19;
    base.add(ring);
  } else {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2, 2.1, 8), accent);
    band.position.y = 12;
    const light = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.4, 8), accent);
    light.position.y = 18.2;
    base.add(band, light);
  }
  group.add(base);
}
