import * as THREE from "three";

const MAX_PARTICLES = 96;

export function createEffects3D(scene) {
  const geo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.78,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
  mesh.frustumCulled = false;

  const particles = Array.from({ length: MAX_PARTICLES }, () => ({
    life: 0,
    maxLife: 1,
    x: 0,
    y: -100,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    scale: 1,
  }));

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let cursor = 0;

  for (let i = 0; i < MAX_PARTICLES; i++) {
    dummy.position.set(0, -100, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.setHex(0xffffff));
  }
  scene.add(mesh);

  function spawn(x, y, z, vx, vy, vz, hexColor, scale = 1, maxLife = 0.45) {
    const p = particles[cursor];
    cursor = (cursor + 1) % MAX_PARTICLES;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.scale = scale;
    p.life = maxLife;
    p.maxLife = maxLife;
    mesh.setColorAt(cursor === 0 ? MAX_PARTICLES - 1 : cursor - 1, color.setHex(hexColor));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function emitFromCars(cars) {
    for (const car of cars) {
      if (car.speed < 6) continue;
      const fwdX = Math.sin(car.yaw);
      const fwdZ = -Math.cos(car.yaw);
      const rightX = Math.cos(car.yaw);
      const rightZ = Math.sin(car.yaw);

      if (car.surfaceType === "runoff") {
        for (const side of [-0.9, 0.9]) {
          spawn(
            car.x - fwdX * 1.55 + rightX * side,
            car.y + 0.25,
            car.z - fwdZ * 1.55 + rightZ * side,
            (Math.random() - 0.5) * 3.5 - fwdX * 2,
            1.4 + Math.random() * 1.6,
            (Math.random() - 0.5) * 3.5 - fwdZ * 2,
            0x8c775c,
            1.4,
            0.48,
          );
        }
      } else if (Math.abs(car.slipAngle) > 0.12 && car.speed > 18) {
        for (const side of [-0.9, 0.9]) {
          spawn(
            car.x - fwdX * 1.5 + rightX * side,
            car.y + 0.2,
            car.z - fwdZ * 1.5 + rightZ * side,
            (Math.random() - 0.5) * 1.8,
            0.7 + Math.random() * 0.9,
            (Math.random() - 0.5) * 1.8,
            0xdcd8cc,
            1.05,
            0.35,
          );
        }
      }

      if (car.wallHitTimer > 0.25 || car.carHitTimer > 0.18) {
        for (let k = 0; k < 2; k++) {
          spawn(
            car.x + (Math.random() - 0.5) * 1.2,
            car.y + 0.4,
            car.z + (Math.random() - 0.5) * 1.2,
            (Math.random() - 0.5) * 10,
            2.5 + Math.random() * 4,
            (Math.random() - 0.5) * 10,
            0xffb900,
            0.55,
            0.25,
          );
        }
      }
    }
  }

  function update(cars, dt) {
    emitFromCars(cars);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (p.life <= 0) {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 4.5 * dt;

      const t = Math.max(0, p.life / p.maxLife);
      const s = p.scale * (0.4 + 0.8 * t);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(t * 2, t * 3, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  }

  return { update };
}
