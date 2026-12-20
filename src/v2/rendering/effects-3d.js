import * as THREE from "three";

const MAX_PUFFS = 72;
const MAX_SPARKS = 112;
const MAX_DEBRIS = 48;
const MAX_SKIDS = 180;
const MAX_VORTICES = 72;
const MAX_SPEED_STREAKS = 84;

const _up = new THREE.Vector3(0, 1, 0);
const _vel = new THREE.Vector3();
const _sparkHot = new THREE.Color(0xfff4c2);
const _sparkMid = new THREE.Color(0xffaa22);
const _sparkCool = new THREE.Color(0xd93818);

function createOrganicSmokeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");

  const lobes = [
    [64, 62, 34, 0.42],
    [46, 70, 26, 0.34],
    [82, 68, 25, 0.32],
    [58, 46, 22, 0.28],
    [72, 48, 20, 0.25],
    [50, 56, 20, 0.24],
    [80, 58, 19, 0.22],
  ];
  for (const [cx, cy, r, a] of lobes) {
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    grad.addColorStop(0, `rgba(255, 255, 255, ${a})`);
    grad.addColorStop(0.55, `rgba(235, 238, 246, ${a * 0.48})`);
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

function createSparkStreakTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const hGrad = ctx.createLinearGradient(0, 0, 32, 0);
  hGrad.addColorStop(0, "rgba(255,255,255,0)");
  hGrad.addColorStop(0.45, "rgba(255,255,255,0.85)");
  hGrad.addColorStop(0.5, "rgba(255,255,255,1)");
  hGrad.addColorStop(0.55, "rgba(255,255,255,0.85)");
  hGrad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 32, 128);
  ctx.globalCompositeOperation = "destination-in";
  const vGrad = ctx.createLinearGradient(0, 0, 0, 128);
  vGrad.addColorStop(0, "rgba(255,255,255,0)");
  vGrad.addColorStop(0.2, "rgba(255,255,255,1)");
  vGrad.addColorStop(0.85, "rgba(255,255,255,0.5)");
  vGrad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 32, 128);
  return new THREE.CanvasTexture(canvas);
}

function createWingVortexTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");

  const horiz = ctx.createLinearGradient(0, 0, 64, 0);
  horiz.addColorStop(0.0, "rgba(255, 255, 255, 0)");
  horiz.addColorStop(0.32, "rgba(255, 255, 255, 0.35)");
  horiz.addColorStop(0.5, "rgba(255, 255, 255, 0.95)");
  horiz.addColorStop(0.68, "rgba(255, 255, 255, 0.35)");
  horiz.addColorStop(1.0, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = horiz;
  ctx.fillRect(0, 0, 64, 128);

  ctx.globalCompositeOperation = "destination-in";
  const vert = ctx.createLinearGradient(0, 0, 0, 128);
  vert.addColorStop(0.0, "rgba(255, 255, 255, 0)");
  vert.addColorStop(0.18, "rgba(255, 255, 255, 0.95)");
  vert.addColorStop(0.65, "rgba(255, 255, 255, 0.5)");
  vert.addColorStop(1.0, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, 64, 128);

  return new THREE.CanvasTexture(canvas);
}

function createParticlePool(scene, count, geometry, material) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;

  const items = Array.from({ length: count }, () => ({
    alive: false,
    life: 0,
    maxLife: 1,
    x: 0,
    y: -100,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    groundY: 0,
    yaw: 0,
    spin: 0,
    scale: 1,
  }));

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let cursor = 0;
  let colorDirty = false;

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
    hasPendingColors: () => {
      if (!colorDirty) return false;
      colorDirty = false;
      return true;
    },
    spawn(x, y, z, vx, vy, vz, hexColor, scale, maxLife, yaw = 0) {
      const idx = cursor;
      cursor = (cursor + 1) % count;
      const p = items[idx];
      p.alive = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.groundY = Math.max(-1, y - 0.14);
      p.yaw = yaw;
      p.spin = Math.random() * Math.PI * 2;
      p.scale = scale;
      p.life = maxLife;
      p.maxLife = maxLife;
      mesh.setColorAt(idx, color.setHex(hexColor));
      colorDirty = true;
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
    map: createOrganicSmokeTexture(),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const puffs = createParticlePool(scene, MAX_PUFFS, new THREE.PlaneGeometry(1.05, 1.05), puffMat);

  const sparkMat = new THREE.MeshBasicMaterial({
    map: createSparkStreakTexture(),
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sparks = createParticlePool(
    scene,
    MAX_SPARKS,
    new THREE.PlaneGeometry(0.11, 0.72),
    sparkMat,
  );

  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.45,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  const debris = createParticlePool(
    scene,
    MAX_DEBRIS,
    new THREE.PlaneGeometry(0.18, 0.12),
    debrisMat,
  );

  const vortexTex = createWingVortexTexture();
  const vortexMat = new THREE.MeshBasicMaterial({
    map: vortexTex,
    color: 0xe6f2ff,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const vortices = createParticlePool(
    scene,
    MAX_VORTICES,
    new THREE.PlaneGeometry(0.13, 2.3),
    vortexMat,
  );

  const streakMat = new THREE.MeshBasicMaterial({
    map: vortexTex,
    color: 0xf4f8ff,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const speedStreaks = createParticlePool(
    scene,
    MAX_SPEED_STREAKS,
    new THREE.PlaneGeometry(0.062, 4.8),
    streakMat,
  );

  const skids = createPersistentSkidPool(scene);
  const lastGearByCar = new Map();
  const lastBurstSeqByCar = new Map();

  function spawnImpactBurst(car, fwdX, fwdZ) {
    const seq = car.hitBurstSeq || 0;
    const prevSeq = lastBurstSeqByCar.get(car.id) ?? 0;
    // Note: reset burst sequence tracker when cars are replaced (e.g. rematch)
    if (car.hitBurstSeq === 0 && prevSeq !== 0) {
      lastBurstSeqByCar.set(car.id, 0);
      return;
    }
    if (seq === prevSeq) return;
    lastBurstSeqByCar.set(car.id, seq);

    const sev = Math.max(0.15, Math.min(1, car.hitBurstSeverity || 0.4));
    const isWall = car.hitBurstKind === "wall";
    const bx = car.hitBurstX ?? car.x;
    const by = car.hitBurstY ?? car.y + 0.4;
    const bz = car.hitBurstZ ?? car.z;
    const nx = car.hitBurstNx || 0;
    const nz = car.hitBurstNz || 0;
    const tx = -nz;
    const tz = nx;

    // Directional spark fan right from the real world-space contact point
    const sparkCount = Math.round(6 + sev * (isWall ? 12 : 9));
    for (let k = 0; k < sparkCount; k++) {
      const fanSpread = (Math.random() - 0.5) * 9.0;
      const bounceSpd = 3.2 + Math.random() * (4.5 + sev * 5.0);
      const trailSpd = 3.5 + Math.random() * (4.5 + sev * 6.0);
      sparks.spawn(
        bx + (Math.random() - 0.5) * 0.25,
        by + Math.random() * 0.22,
        bz + (Math.random() - 0.5) * 0.25,
        nx * bounceSpd + tx * fanSpread - fwdX * trailSpd * 0.55,
        2.0 + Math.random() * (3.2 + sev * 3.8),
        nz * bounceSpd + tz * fanSpread - fwdZ * trailSpd * 0.55,
        Math.random() > 0.35 ? 0xffb808 : 0xfff4c2,
        0.95 + sev * 0.55,
        0.22 + sev * 0.14,
      );
    }

    // Carbon-fiber & paint shard debris on medium/hard impacts
    if (sev > 0.28) {
      const chipCount = Math.round(3 + sev * (isWall ? 7 : 6));
      for (let d = 0; d < chipCount; d++) {
        const chipColors = isWall
          ? [0x1c1e26, 0x383c48, 0xffb808, 0xd8dce6]
          : [0x1c1e26, 0xe52222, 0xffb808, 0xf3eedc];
        const colorHex = chipColors[d % chipColors.length];
        debris.spawn(
          bx + (Math.random() - 0.5) * 0.3,
          by + 0.08 + Math.random() * 0.25,
          bz + (Math.random() - 0.5) * 0.3,
          nx * (2.5 + Math.random() * 5.5) + (Math.random() - 0.5) * 6.5 - fwdX * (2 + Math.random() * 4),
          3.2 + Math.random() * (3.8 + sev * 4.2),
          nz * (2.5 + Math.random() * 5.5) + (Math.random() - 0.5) * 6.5 - fwdZ * (2 + Math.random() * 4),
          colorHex,
          0.75 + Math.random() * 0.75,
          0.42 + Math.random() * 0.32,
        );
      }
    }

    // Brief contact puff / dust cloud at the impact point
    const puffCount = sev > 0.5 ? 2 : 1;
    for (let p = 0; p < puffCount; p++) {
      puffs.spawn(
        bx + nx * 0.25,
        by + 0.12,
        bz + nz * 0.25,
        nx * (1.5 + Math.random() * 2.0) + (Math.random() - 0.5) * 2.0,
        0.9 + Math.random() * 1.1,
        nz * (1.5 + Math.random() * 2.0) + (Math.random() - 0.5) * 2.0,
        isWall ? 0xbfc4ce : 0xd8dce6,
        0.85 + sev * 0.65,
        0.3 + sev * 0.16,
      );
    }
  }

  function emitFromCars(cars) {
    for (const car of cars) {
      if (car.speed < 6) continue;
      const prevGear = lastGearByCar.get(car.id) ?? car.gear;
      lastGearByCar.set(car.id, car.gear);
      const fwdX = Math.sin(car.yaw);
      const fwdZ = -Math.cos(car.yaw);
      const rightX = Math.cos(car.yaw);
      const rightZ = Math.sin(car.yaw);

      // Downshift exhaust backfire pop while braking hard
      if (car.gear < prevGear && car.isBraking && car.speed > 18) {
        const popCount = car.isPlayer ? 4 : 2;
        for (let f = 0; f < popCount; f++) {
          sparks.spawn(
            car.x - fwdX * 2.18 + (Math.random() - 0.5) * 0.14,
            car.y + 0.36 + (Math.random() - 0.5) * 0.06,
            car.z - fwdZ * 2.18 + (Math.random() - 0.5) * 0.14,
            -fwdX * (10 + Math.random() * 6) + (Math.random() - 0.5) * 2.2,
            0.3 + (Math.random() - 0.5) * 1.1,
            -fwdZ * (10 + Math.random() * 6) + (Math.random() - 0.5) * 2.2,
            f % 2 === 0 ? 0xff9b26 : 0xfff4c2,
            car.isPlayer ? 1.05 : 0.78,
            0.14,
          );
        }
      }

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
      } else if (Math.abs(car.slipAngle) > 0.26 && car.speed > 26) {
        if (car.isPlayer && Math.random() < 0.7) {
          for (const side of [-0.82, 0.82]) {
            const wx = car.x - fwdX * 1.55 + rightX * side;
            const wz = car.z - fwdZ * 1.55 + rightZ * side;
            puffs.spawn(
              wx,
              car.y + 0.22,
              wz,
              (Math.random() - 0.5) * 1.2,
              0.45 + Math.random() * 0.5,
              (Math.random() - 0.5) * 1.2,
              0xd0d4de,
              0.75,
              0.28,
            );
            skids.stamp(wx, car.y, wz, car.yaw);
          }
        }
      } else if (
        car.isPlayer &&
        car.isBraking &&
        car.speed > 38 &&
        car.brakeHeat > 0.78 &&
        Math.random() < 0.55
      ) {
        for (const side of [-0.82, 0.82]) {
          skids.stamp(
            car.x - fwdX * 1.45 + rightX * side,
            car.y,
            car.z - fwdZ * 1.45 + rightZ * side,
            car.yaw,
          );
        }
      }

      // Launch tire smoke + golden burnout sparks off the grid
      const perfectLaunch = (car.launchFlashTimer || 0) > 0.35;
      const launchWheelspin = car.speed > 1.5 && car.speed < 26 && (car.throttle || 1) > 0.5;
      if ((perfectLaunch || launchWheelspin) && Math.random() < (perfectLaunch ? 0.92 : 0.42)) {
        for (const side of [-0.82, 0.82]) {
          const wx = car.x - fwdX * 1.48 + rightX * side;
          const wz = car.z - fwdZ * 1.48 + rightZ * side;
          puffs.spawn(
            wx + (Math.random() - 0.5) * 0.25,
            car.y + 0.16,
            wz + (Math.random() - 0.5) * 0.25,
            -fwdX * (2.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 1.4,
            0.6 + Math.random() * 0.9,
            -fwdZ * (2.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 1.4,
            perfectLaunch ? 0xffe4a8 : 0xd0d4de,
            perfectLaunch ? 1.15 : 0.8,
            0.34,
          );
          if (perfectLaunch) {
            sparks.spawn(
              wx,
              car.y + 0.16,
              wz,
              -fwdX * (8 + Math.random() * 6) + (Math.random() - 0.5) * 2.5,
              1.6 + Math.random() * 2.6,
              -fwdZ * (8 + Math.random() * 6) + (Math.random() - 0.5) * 2.5,
              0xffd24a,
              1.05,
              0.24,
            );
          }
        }
      }

      // Titanium skid block sparks under rear floor at high downforce load / kerbs
      const highLoadSparks =
        (car.speed > 65 && car.aeroMode === "Z") || (car.kerbIntensity > 0.3 && car.speed > 32);
      if (highLoadSparks && Math.random() < 0.72) {
        const sparkBurst = car.isPlayer ? 2 : 1;
        for (let s = 0; s < sparkBurst; s++) {
          sparks.spawn(
            car.x - fwdX * 1.9 + (Math.random() - 0.5) * 0.55,
            car.y + 0.14,
            car.z - fwdZ * 1.9 + (Math.random() - 0.5) * 0.55,
            -fwdX * (6 + Math.random() * 4) + (Math.random() - 0.5) * 4,
            1.4 + Math.random() * 2.2,
            -fwdZ * (6 + Math.random() * 4) + (Math.random() - 0.5) * 4,
            0xffc428,
            0.82,
            0.22,
          );
        }
      }

      // Fiery ERS afterburner tailpipe embers
      if (car.isBoosting && car.speed > 8 && Math.random() < 0.85) {
        sparks.spawn(
          car.x - fwdX * 2.18 + (Math.random() - 0.5) * 0.12,
          car.y + 0.38,
          car.z - fwdZ * 2.18 + (Math.random() - 0.5) * 0.12,
          -fwdX * (11 + Math.random() * 5) + (Math.random() - 0.5) * 1.8,
          0.35 + (Math.random() - 0.5) * 0.9,
          -fwdZ * (11 + Math.random() * 5) + (Math.random() - 0.5) * 1.8,
          Math.random() > 0.4 ? 0xff9b26 : 0xfff0a8,
          0.72,
          0.16,
        );
      }

      // Discrete one-shot impact burst at exact contact point (sparks + carbon debris + dust puff)
      spawnImpactBurst(car, fwdX, fwdZ);

      // Continuous metallic rooster-tail sparks while scraping along a barrier or tunnel wall
      if (car.isWallScraping) {
        const scrapeInt = Math.max(0.2, Math.min(1, car.wallScrapeIntensity || 0.5));
        const hitSide = car.hitSide || 1;
        const scrapeCount = car.isPlayer ? 3 : 2;
        for (let k = 0; k < scrapeCount; k++) {
          sparks.spawn(
            car.hitContactX + (Math.random() - 0.5) * 0.35,
            car.hitContactY + (Math.random() - 0.5) * 0.18,
            car.hitContactZ + (Math.random() - 0.5) * 0.35,
            -fwdX * (6 + Math.random() * 8 * scrapeInt) - rightX * hitSide * (1.5 + Math.random() * 2.8),
            1.4 + Math.random() * (2.6 * scrapeInt),
            -fwdZ * (6 + Math.random() * 8 * scrapeInt) - rightZ * hitSide * (1.5 + Math.random() * 2.8),
            Math.random() > 0.32 ? 0xffb808 : 0xfff4c2,
            0.78 + scrapeInt * 0.42,
            0.18 + Math.random() * 0.1,
          );
        }
      }

      // Silky Gaussian-feathered wingtip condensation ribbons + peripheral 3D wind streaks
      if (
        car.isPlayer &&
        car.speed > 55 &&
        (car.aeroMode === "X" || car.isBoosting || car.slipstreamActive || car.speed > 68)
      ) {
        const vortexColor = car.isBoosting ? 0xffa832 : car.slipstreamActive ? 0xffd24a : 0xdbeeff;
        for (const side of [-0.59, 0.59]) {
          vortices.spawn(
            car.x - fwdX * 2.15 + rightX * side,
            car.y + 0.94,
            car.z - fwdZ * 2.15 + rightZ * side,
            -fwdX * 16 - rightX * side * 0.28,
            0.24,
            -fwdZ * 16 - rightZ * side * 0.28,
            vortexColor,
            car.isBoosting ? 1.25 : 1.0,
            0.13,
            car.yaw,
          );
        }
      }

      const inTunnel = car.trackSurface === "tunnel";
      const burstEvent = (car.apexXFlashTimer || 0) > 0.65 || (car.nearMissTimer || 0) > 0.35;
      const showWind =
        car.isPlayer &&
        (car.speed > 46 || (inTunnel && car.speed > 32) || car.isBoosting || burstEvent);
      if (showWind) {
        const speedFactor = Math.max(0, Math.min(1, (car.speed - 44) / 48));
        const streakCount = Math.min(
          6,
          1 +
            (speedFactor > 0.45 ? 1 : 0) +
            (speedFactor > 0.8 ? 1 : 0) +
            (car.aeroMode === "X" && car.speed > 58 ? 1 : 0) +
            (car.slipstreamActive ? 1 : 0) +
            (car.isBoosting ? 2 : 0) +
            (inTunnel ? 2 : 0) +
            (burstEvent ? 2 : 0),
        );
        const streakSpeed = 28 + car.speed * 0.42 + (car.isBoosting ? 18 : 0) + (inTunnel ? 12 : 0);
        const life = Math.max(0.1, 0.16 - speedFactor * 0.045 - (inTunnel ? 0.015 : 0));

        for (let i = 0; i < streakCount; i++) {
          let lat;
          let elev;
          if (inTunnel) {
            // Arc wind ribbons closely along the tunnel walls and ceiling vault
            const arcAngle = Math.random() * Math.PI;
            const radius = 3.1 + Math.random() * 1.9;
            lat = Math.cos(arcAngle) * radius;
            elev = 0.6 + Math.sin(arcAngle) * radius * 0.72;
          } else {
            lat = (Math.random() > 0.5 ? 1 : -1) * (2.6 + Math.random() * 4.2);
            elev = 0.4 + Math.random() * 2.4;
          }
          const ahead = (inTunnel ? 9 : 8) + Math.random() * (inTunnel ? 15 : 13);
          const colorHex =
            burstEvent || car.isBoosting
              ? Math.random() > 0.35
                ? 0xffcf70
                : 0xfff0b8
              : car.slipstreamActive
                ? 0xffd24a
                : inTunnel
                  ? Math.random() > 0.32
                    ? 0xaee8ff
                    : 0xffdfb0
                  : 0xe4f1ff;
          const streakScale =
            (burstEvent ? 1.45 : car.isBoosting ? 1.28 : 0.9 + speedFactor * 0.35) *
            (inTunnel ? 1.18 : 1.0);
          speedStreaks.spawn(
            car.x + fwdX * ahead + rightX * lat,
            car.y + elev,
            car.z + fwdZ * ahead + rightZ * lat,
            -fwdX * streakSpeed,
            0,
            -fwdZ * streakSpeed,
            colorHex,
            streakScale,
            life,
            car.yaw,
          );
        }
      }
    }
  }

  function stepPool(pool, dt, cameraQuat, gravity, mode = "billboard") {
    const { items, dummy, mesh } = pool;
    let changed = false;
    let colorsDirty = pool.hasPendingColors();

    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.alive) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        changed = true;
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= gravity * dt;

      if (mode === "spark" && p.y < p.groundY + 0.03 && p.vy < 0) {
        p.y = p.groundY + 0.03;
        p.vy = -p.vy * 0.42;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }

      const remaining = Math.max(0, p.life / p.maxLife);
      dummy.position.set(p.x, p.y, p.z);

      if (mode === "debris") {
        if (p.y < p.groundY + 0.04 && p.vy < 0) {
          p.y = p.groundY + 0.04;
          p.vy = -p.vy * 0.38;
          p.vx *= 0.68;
          p.vz *= 0.68;
        }
        p.spin += dt * 11.5;
        dummy.rotation.set(p.spin * 1.7, p.spin * 2.3, p.spin * 1.3);
        dummy.scale.set(p.scale, p.scale * (0.55 + 0.45 * remaining), 1);
      } else if (mode === "spark") {
        _vel.set(p.vx, p.vy, p.vz);
        const spd = _vel.length();
        if (spd > 0.2) {
          _vel.divideScalar(spd);
          dummy.quaternion.setFromUnitVectors(_up, _vel);
        } else if (cameraQuat) {
          dummy.quaternion.copy(cameraQuat);
        }
        const width = p.scale * (0.45 + 0.55 * remaining);
        const length = p.scale * Math.min(2.6, Math.max(0.45, spd * 0.095));
        dummy.scale.set(width, length, 1);

        if (remaining > 0.6) {
          pool.color.lerpColors(_sparkMid, _sparkHot, (remaining - 0.6) / 0.4);
        } else {
          pool.color.lerpColors(_sparkCool, _sparkMid, remaining / 0.6);
        }
        mesh.setColorAt(i, pool.color);
        colorsDirty = true;
      } else if (mode === "wind") {
        _vel.set(p.vx, p.vy, p.vz);
        const spd = _vel.length();
        if (spd > 0.2) {
          _vel.divideScalar(spd);
          dummy.quaternion.setFromUnitVectors(_up, _vel);
        } else {
          dummy.rotation.order = "YXZ";
          dummy.rotation.set(-Math.PI / 2, -p.yaw, 0);
        }
        // Keep peripheral wind streaks thin while elongating with speed
        const w = 0.65 + 0.45 * remaining;
        const l = p.scale * Math.min(2.6, Math.max(0.85, spd * 0.026)) * (0.65 + 0.55 * remaining);
        dummy.scale.set(w, l, 1);
      } else if (mode === "streak") {
        _vel.set(p.vx, p.vy, p.vz);
        const spd = _vel.length();
        if (spd > 0.2) {
          _vel.divideScalar(spd);
          dummy.quaternion.setFromUnitVectors(_up, _vel);
        } else {
          dummy.rotation.order = "YXZ";
          dummy.rotation.set(-Math.PI / 2, -p.yaw, 0);
        }
        const w = p.scale * (0.65 + 0.35 * remaining);
        const l = p.scale * (0.8 + 0.7 * remaining);
        dummy.scale.set(w, l, 1);
      } else {
        // Organic expanding smoke/dust billboarding with per-particle spin
        const scale = p.scale * (1.85 - 0.9 * remaining);
        if (cameraQuat) dummy.quaternion.copy(cameraQuat);
        p.spin += dt * 0.9;
        dummy.rotateZ(p.spin);
        dummy.scale.set(scale, scale, 1);
      }

      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      changed = true;
    }
    if (colorsDirty && mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function update(cars, dt, camera) {
    emitFromCars(cars);
    const camQuat = camera ? camera.quaternion : null;
    stepPool(puffs, dt, camQuat, 1.2, "smoke");
    stepPool(sparks, dt, camQuat, 11.5, "spark");
    stepPool(debris, dt, camQuat, 14.5, "debris");
    stepPool(vortices, dt, camQuat, 0, "streak");
    stepPool(speedStreaks, dt, camQuat, 0, "wind");
  }

  return { update };
}
