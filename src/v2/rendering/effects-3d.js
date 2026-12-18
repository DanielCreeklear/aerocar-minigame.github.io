import * as THREE from "three";

const MAX_PUFFS = 72;
const MAX_SPARKS = 44;
const MAX_SKIDS = 180;
const MAX_VORTICES = 48;

function createRadialPuffTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.85)");
  grad.addColorStop(0.5, "rgba(255, 255, 255, 0.38)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function createParticlePool(scene, count, geometry, material) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;

  const items = Array.from({ length: count }, () => ({
    life: 0,
    maxLife: 1,
    x: 0,
    y: -100,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    scale: 1,
  }));

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let cursor = 0;

  for (let i = 0; i < count; i++) {
    dummy.position.set(0, -100, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.setHex(0xffffff));
  }
  scene.add(mesh);

  return {
    mesh,
    items,
    dummy,
    color,
    spawn(x, y, z, vx, vy, vz, hexColor, scale, maxLife, yaw = 0) {
      const idx = cursor;
      cursor = (cursor + 1) % count;
      const p = items[idx];
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.yaw = yaw;
      p.scale = scale;
      p.life = maxLife;
      p.maxLife = maxLife;
      mesh.setColorAt(idx, color.setHex(hexColor));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}

function createPersistentSkidPool(scene) {
  const geo = new THREE.PlaneGeometry(0.22, 1.05);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x14151b,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_SKIDS);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let cursor = 0;

  for (let i = 0; i < MAX_SKIDS; i++) {
    dummy.position.set(0, -100, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  scene.add(mesh);

  return {
    stamp(x, y, z, yaw) {
      const idx = cursor;
      cursor = (cursor + 1) % MAX_SKIDS;
      dummy.position.set(x, y + 0.028, z);
      dummy.rotation.order = "YXZ";
      dummy.rotation.set(-Math.PI / 2, -yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createEffects3D(scene) {
  const puffMat = new THREE.MeshBasicMaterial({
    map: createRadialPuffTexture(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const puffs = createParticlePool(scene, MAX_PUFFS, new THREE.PlaneGeometry(0.9, 0.9), puffMat);

  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffd24a,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const sparks = createParticlePool(
    scene,
    MAX_SPARKS,
    new THREE.PlaneGeometry(0.08, 0.45),
    sparkMat,
  );

  const vortexMat = new THREE.MeshBasicMaterial({
    color: 0xf3eedc,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const vortices = createParticlePool(
    scene,
    MAX_VORTICES,
    new THREE.PlaneGeometry(0.022, 1.15),
    vortexMat,
  );

  const skids = createPersistentSkidPool(scene);

  function emitFromCars(cars) {
    for (const car of cars) {
      if (car.speed < 6) continue;
      const fwdX = Math.sin(car.yaw);
      const fwdZ = -Math.cos(car.yaw);
      const rightX = Math.cos(car.yaw);
      const rightZ = Math.sin(car.yaw);

      if (car.surfaceType === "runoff") {
        for (const side of [-0.9, 0.9]) {
          puffs.spawn(
            car.x - fwdX * 1.6 + rightX * side,
            car.y + 0.3,
            car.z - fwdZ * 1.6 + rightZ * side,
            (Math.random() - 0.5) * 3.0 - fwdX * 1.5,
            1.2 + Math.random() * 1.4,
            (Math.random() - 0.5) * 3.0 - fwdZ * 1.5,
            0x9a8466,
            1.45,
            0.52,
          );
        }
      } else if (Math.abs(car.slipAngle) > 0.24 && car.speed > 24) {
        const allowVisual = car.isPlayer || Math.abs(car.slipAngle) > 0.32;
        if (allowVisual && Math.random() < 0.72) {
          for (const side of [-0.9, 0.9]) {
            const wx = car.x - fwdX * 1.55 + rightX * side;
            const wz = car.z - fwdZ * 1.55 + rightZ * side;
            puffs.spawn(
              wx,
              car.y + 0.22,
              wz,
              (Math.random() - 0.5) * 1.4,
              0.5 + Math.random() * 0.6,
              (Math.random() - 0.5) * 1.4,
              0xe0dcd0,
              0.85,
              0.32,
            );
            skids.stamp(wx, car.y, wz, car.yaw);
          }
        }
      } else if (car.isBraking && car.speed > 34 && car.brakeHeat > 0.74 && Math.random() < 0.65) {
        for (const side of [-0.9, 0.9]) {
          skids.stamp(
            car.x - fwdX * 1.45 + rightX * side,
            car.y,
            car.z - fwdZ * 1.45 + rightZ * side,
            car.yaw,
          );
        }
      }

      // Titanium skid block sparks under rear floor at high downforce load / kerbs
      const highLoadSparks =
        (car.speed > 68 && car.aeroMode === "Z") || (car.kerbIntensity > 0.35 && car.speed > 35);
      if (highLoadSparks && Math.random() < 0.45) {
        sparks.spawn(
          car.x - fwdX * 1.85 + (Math.random() - 0.5) * 0.4,
          car.y + 0.14,
          car.z - fwdZ * 1.85 + (Math.random() - 0.5) * 0.4,
          -fwdX * 5 + (Math.random() - 0.5) * 3,
          1.2 + Math.random() * 1.8,
          -fwdZ * 5 + (Math.random() - 0.5) * 3,
          0xffb808,
          0.65,
          0.18,
        );
      }

      if (car.wallHitTimer > 0.25 || car.carHitTimer > 0.18) {
        for (let k = 0; k < 2; k++) {
          sparks.spawn(
            car.x + (Math.random() - 0.5) * 1.0,
            car.y + 0.4,
            car.z + (Math.random() - 0.5) * 1.0,
            (Math.random() - 0.5) * 12,
            2.8 + Math.random() * 4.2,
            (Math.random() - 0.5) * 12,
            0xffb900,
            0.85,
            0.22,
          );
        }
      }

      // Rear wingtip aero vortices above 230 km/h in Mode X / ERS or slipstream
      if (
        car.isPlayer &&
        car.speed > 62 &&
        (car.aeroMode === "X" || car.isBoosting || car.slipstreamActive)
      ) {
        const vortexColor = car.slipstreamActive ? 0xffb808 : 0xf3eedc;
        for (const side of [-0.64, 0.64]) {
          vortices.spawn(
            car.x - fwdX * 2.18 + rightX * side,
            car.y + 0.96,
            car.z - fwdZ * 2.18 + rightZ * side,
            -fwdX * 14,
            0,
            -fwdZ * 14,
            vortexColor,
            1.0,
            0.08,
            car.yaw,
          );
        }
      }
    }
  }

  function stepPool(pool, dt, cameraQuat, gravity, growWithAge, alignGround = false) {
    const { items, dummy, mesh } = pool;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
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
      p.vy -= gravity * dt;

      const remaining = Math.max(0, p.life / p.maxLife);
      const scale = growWithAge
        ? p.scale * (1.7 - 0.8 * remaining)
        : p.scale * (0.35 + 0.65 * remaining);

      dummy.position.set(p.x, p.y, p.z);
      if (alignGround) {
        dummy.rotation.order = "YXZ";
        dummy.rotation.set(-Math.PI / 2, -p.yaw, 0);
      } else if (cameraQuat) {
        dummy.quaternion.copy(cameraQuat);
      }
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function update(cars, dt, camera) {
    emitFromCars(cars);
    const camQuat = camera ? camera.quaternion : null;
    stepPool(puffs, dt, camQuat, 1.5, true, false);
    stepPool(sparks, dt, camQuat, 9.5, false, false);
    stepPool(vortices, dt, camQuat, 0, false, true);
  }

  return { update };
}
