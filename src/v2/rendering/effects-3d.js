import * as THREE from "three";

const MAX_PUFFS = 120;
const MAX_SPARKS = 112;
const MAX_DEBRIS = 48;
const MAX_SKIDS = 180;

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
    spawn(x, y, z, vx, vy, vz, hexColor, scale, maxLife, yaw = 0, keepColor = false) {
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
      p.keepColor = keepColor;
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
    opacity: 0.26,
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

  const debrisMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  });
  const debris = createParticlePool(
    scene,
    MAX_DEBRIS,
    new THREE.PlaneGeometry(0.18, 0.12),
    debrisMat,
  );

  const skids = createPersistentSkidPool(scene);
  const lastGearByCar = new Map();
  const lastBurstSeqByCar = new Map();
  let wetTrack = false;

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

      // Downshift exhaust backfire pop while braking hard OR crisp high-RPM upshift flame bark
      const isDownshiftPop = car.gear < prevGear && car.isBraking && car.speed > 18;
      const isUpshiftPop = car.gear > prevGear && car.speed > 32;
      if (isDownshiftPop || isUpshiftPop) {
        const popCount = car.isPlayer ? (isDownshiftPop ? 4 : 3) : 2;
        for (let f = 0; f < popCount; f++) {
          const popColor =
            isUpshiftPop && car.isBoosting && car.overtakeReady
              ? 0x4be8ff
              : f % 2 === 0
                ? 0xff9b26
                : 0xfff4c2;
          sparks.spawn(
            car.x - fwdX * 2.18 + (Math.random() - 0.5) * 0.14,
            car.y + 0.36 + (Math.random() - 0.5) * 0.06,
            car.z - fwdZ * 2.18 + (Math.random() - 0.5) * 0.14,
            -fwdX * (10 + Math.random() * 6) + (Math.random() - 0.5) * 2.0,
            0.3 + (Math.random() - 0.5) * 1.0,
            -fwdZ * (10 + Math.random() * 6) + (Math.random() - 0.5) * 2.0,
            popColor,
            car.isPlayer ? (isDownshiftPop ? 1.05 : 0.92) : 0.78,
            isDownshiftPop ? 0.14 : 0.11,
            0,
            isUpshiftPop && car.isBoosting && car.overtakeReady,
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
      } else if (wetTrack && car.speed > 14) {
        const sp = Math.min(1.2, (car.speed - 14) / 56);
        if (Math.random() < (car.isPlayer ? 0.45 + sp * 0.45 : 0.34 + sp * 0.38)) {
          for (const side of [-0.82, 0.82]) {
            puffs.spawn(
              car.x - fwdX * 1.72 + rightX * side + (Math.random() - 0.5) * 0.16,
              car.y + 0.16 + Math.random() * 0.12,
              car.z - fwdZ * 1.72 + rightZ * side + (Math.random() - 0.5) * 0.16,
              -fwdX * (8.5 + sp * 8.0 + Math.random() * 3.5) + rightX * (side * (0.4 + sp * 0.9)),
              0.42 + sp * 0.95 + Math.random() * 0.45,
              -fwdZ * (8.5 + sp * 8.0 + Math.random() * 3.5) + rightZ * (side * (0.4 + sp * 0.9)),
              0xd8e8f8,
              (car.isPlayer ? 0.48 : 0.56) + sp * 0.58 + Math.random() * 0.16,
              0.20 + sp * 0.16,
            );
          }
          // Center diffuser rooster-tail softly backlit by the red rain light (iconic F1 wet wake)
          if (car.speed > 26 && Math.random() < (car.isPlayer ? 0.52 : 0.68)) {
            puffs.spawn(
              car.x - fwdX * 2.15 + (Math.random() - 0.5) * 0.24,
              car.y + 0.32 + Math.random() * 0.16,
              car.z - fwdZ * 2.15 + (Math.random() - 0.5) * 0.24,
              -fwdX * (10.0 + sp * 8.5) + (Math.random() - 0.5) * 1.1,
              0.72 + sp * 1.05 + Math.random() * 0.42,
              -fwdZ * (10.0 + sp * 8.5) + (Math.random() - 0.5) * 1.1,
              car.isHarvesting ? 0xd2e9ff : 0xead4dc,
              0.62 + sp * 0.66,
              0.24 + sp * 0.14,
            );
          }
        }
        // Wet kerb splash droplets fanning cleanly off the tires
        if (car.kerbIntensity > 0.25 && car.speed > 20 && Math.random() < 0.72) {
          for (const side of [-0.9, 0.9]) {
            sparks.spawn(
              car.x - fwdX * 1.3 + rightX * side,
              car.y + 0.14,
              car.z - fwdZ * 1.3 + rightZ * side,
              -fwdX * (6 + Math.random() * 5) + rightX * side * (1.8 + Math.random() * 2.2),
              1.6 + Math.random() * 2.2,
              -fwdZ * (6 + Math.random() * 5) + rightZ * side * (1.8 + Math.random() * 2.2),
              0xcfe9ff,
              0.78,
              0.22,
              0,
              true,
            );
          }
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
              0xd8dce6,
              0.62,
              0.24,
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
      const launchWheelspin = car.speed > 1.5 && car.speed < 18 && (car.throttle || 1) > 0.5;
      if ((perfectLaunch || launchWheelspin) && Math.random() < (perfectLaunch ? 0.78 : 0.35)) {
        for (const side of [-0.82, 0.82]) {
          const wx = car.x - fwdX * 1.48 + rightX * side;
          const wz = car.z - fwdZ * 1.48 + rightZ * side;
          puffs.spawn(
            wx + (Math.random() - 0.5) * 0.22,
            car.y + 0.14,
            wz + (Math.random() - 0.5) * 0.22,
            -fwdX * (2.5 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.2,
            0.48 + Math.random() * 0.65,
            -fwdZ * (2.5 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.2,
            perfectLaunch ? 0xfff0d0 : 0xe4e8f0,
            perfectLaunch ? 0.72 : 0.52,
            0.24,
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

      // Tiered titanium & telemetry sparks under rear floor (APEX X gold-ivory / Overtake cyan / Mode Z amber)
      const isApexBurst = (car.apexXFlashTimer || 0) > 0 || (car.clipZoneFlashTimer || 0) > 0.25;
      const isOvertakeBoost = Boolean(car.isBoosting && car.overtakeReady);
      const highLoadSparks =
        isApexBurst ||
        (car.speed > 65 && car.aeroMode === "Z") ||
        (car.kerbIntensity > 0.3 && car.speed > 32);
      if (highLoadSparks && Math.random() < (isApexBurst ? 0.92 : 0.72)) {
        const sparkBurst = isApexBurst ? 3 : car.isPlayer ? 2 : 1;
        for (let s = 0; s < sparkBurst; s++) {
          sparks.spawn(
            car.x - fwdX * 1.9 + (Math.random() - 0.5) * 0.55,
            car.y + 0.14,
            car.z - fwdZ * 1.9 + (Math.random() - 0.5) * 0.55,
            -fwdX * (isApexBurst ? 11 + Math.random() * 5 : 6 + Math.random() * 4) +
              (Math.random() - 0.5) * 4,
            1.4 + Math.random() * (isApexBurst ? 2.8 : 2.2),
            -fwdZ * (isApexBurst ? 11 + Math.random() * 5 : 6 + Math.random() * 4) +
              (Math.random() - 0.5) * 4,
            isApexBurst ? 0xfff0a0 : 0xffc428,
            isApexBurst ? 1.15 : 0.85,
            isApexBurst ? 0.28 : 0.22,
          );
        }
      }

      // Fiery ERS / electric-cyan Overtake / golden-white Overdrive afterburner tailpipe embers
      const isOverdrive = (car.overdriveTimer || 0) > 0.02;
      if (car.isBoosting && car.speed > 8 && Math.random() < (isOverdrive ? 0.98 : 0.88)) {
        const count = isOverdrive ? 2 : 1;
        for (let b = 0; b < count; b++) {
          sparks.spawn(
            car.x - fwdX * 2.18 + (Math.random() - 0.5) * (isOverdrive ? 0.24 : 0.12),
            car.y + 0.38,
            car.z - fwdZ * 2.18 + (Math.random() - 0.5) * (isOverdrive ? 0.24 : 0.12),
            -fwdX * (isOverdrive ? 15 + Math.random() * 6 : 11 + Math.random() * 5) +
              (Math.random() - 0.5) * 1.8,
            0.35 + (Math.random() - 0.5) * 0.9,
            -fwdZ * (isOverdrive ? 15 + Math.random() * 6 : 11 + Math.random() * 5) +
              (Math.random() - 0.5) * 1.8,
            isOverdrive
              ? Math.random() > 0.38
                ? 0xffea75
                : 0xffffff
              : isOvertakeBoost
                ? 0x4be8ff
                : Math.random() > 0.4
                  ? 0xff9b26
                  : 0xfff0a8,
            isOverdrive ? 1.18 : isOvertakeBoost ? 0.9 : 0.74,
            isOverdrive ? 0.24 : 0.18,
            0,
            isOvertakeBoost || isOverdrive,
          );
        }
      }

      // Diegetic drift mini-turbo charge sparks directly off the rear outside tire (cyan -> gold)
      const driftCharge = car.driftCharge || 0;
      const isDriftCharging =
        car.isPlayer && driftCharge >= 0.28 && car.speed > 24 && Math.abs(car.slipAngle || 0) > 0.08;
      if (isDriftCharging && Math.random() < (driftCharge >= 0.85 ? 0.92 : 0.72)) {
        const outside = (car.steerInput || car.slipAngle || 1) >= 0 ? -0.92 : 0.92;
        const chargeColor = driftCharge >= 0.85 ? 0xffae18 : 0x38dcff;
        sparks.spawn(
          car.x - fwdX * 1.55 + rightX * outside,
          car.y + 0.14,
          car.z - fwdZ * 1.55 + rightZ * outside,
          -fwdX * (8.5 + Math.random() * 4.5) + rightX * (outside * 1.8),
          1.15 + Math.random() * 1.9,
          -fwdZ * (8.5 + Math.random() * 4.5) + rightZ * (outside * 1.8),
          chargeColor,
          driftCharge >= 0.85 ? 1.08 : 0.88,
          0.24,
          0,
          true,
        );
      } else {
        // Expressive APEX X primed sparks on outside rear corner (readable Mario Kart-style charge cue)
        const isApexPrimed =
          car.isPlayer &&
          car.aeroMode === "Z" &&
          (car.cornerMemoryTimer || 0) > 0.15 &&
          car.speed > 28 &&
          Math.abs(car.steerInput || 0) > 0.18;
        if (isApexPrimed && Math.random() < 0.78) {
          const outside = car.steerInput > 0 ? -0.92 : 0.92;
          const chargeColor = (car.cornerMemoryTimer || 0) > 0.45 ? 0xffe875 : 0xff9d1a;
          sparks.spawn(
            car.x - fwdX * 1.55 + rightX * outside,
            car.y + 0.14,
            car.z - fwdZ * 1.55 + rightZ * outside,
            -fwdX * (8 + Math.random() * 4) + rightX * (outside * 1.6),
            1.1 + Math.random() * 1.8,
            -fwdZ * (8 + Math.random() * 4) + rightZ * (outside * 1.6),
            chargeColor,
            0.92,
            0.22,
            0,
            true,
          );
        }
      }

      // Clean Duel Win overtaking burst radiating golden-cyan sparks behind the car
      if (car.isPlayer && (car.duelWinTimer || 0) > 1.05 && Math.random() < 0.95) {
        for (const side of [-1, 1]) {
          sparks.spawn(
            car.x - fwdX * 1.4 + rightX * (side * 0.9),
            car.y + 0.52,
            car.z - fwdZ * 1.4 + rightZ * (side * 0.9),
            -fwdX * 10 + rightX * side * (4.2 + Math.random() * 2.4),
            1.6 + Math.random() * 1.6,
            -fwdZ * 10 + rightZ * side * (4.2 + Math.random() * 2.4),
            Math.random() > 0.45 ? 0xffc428 : 0x4be8ff,
            1.12,
            0.28,
            0,
            true,
          );
        }
      }

      // Celebratory P1 checkered-flag victory spark fireworks
      if (car.isPlayer && car.finished && car.positionRank === 1 && Math.random() < 0.75) {
        const palette = [0xffc428, 0xf3eedc, 0xe52222, 0x4be8ff];
        for (let f = 0; f < 2; f++) {
          const c = palette[Math.floor(Math.random() * palette.length)];
          sparks.spawn(
            car.x - fwdX * 1.9 + (Math.random() - 0.5) * 1.2,
            car.y + 0.85 + Math.random() * 0.4,
            car.z - fwdZ * 1.9 + (Math.random() - 0.5) * 1.2,
            -fwdX * 5 + (Math.random() - 0.5) * 8,
            4.2 + Math.random() * 4.5,
            -fwdZ * 5 + (Math.random() - 0.5) * 8,
            c,
            1.1,
            0.48,
            0,
            true,
          );
        }
      }

      // Electric-cyan slipstream airburst sparks on high-speed near-miss passes
      if (car.isPlayer && (car.nearMissTimer || 0) > 0.88 && Math.random() < 0.85) {
        for (const side of [-1, 1]) {
          sparks.spawn(
            car.x + rightX * (side * 0.95),
            car.y + 0.48 + Math.random() * 0.25,
            car.z + rightZ * (side * 0.95),
            -fwdX * 9 + rightX * side * (3.5 + Math.random() * 2.5),
            0.9 + Math.random() * 1.2,
            -fwdZ * 9 + rightZ * side * (3.5 + Math.random() * 2.5),
            0x4be8ff,
            0.95,
            0.22,
            0,
            true,
          );
        }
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

    }
  }

  function stepPool(pool, dt, cameraQuat, gravity, mode = "billboard") {
    const { items, dummy, mesh } = pool;
    let changed = false;
    let aliveCount = 0;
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

      aliveCount += 1;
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

        if (!p.keepColor) {
          if (remaining > 0.6) {
            pool.color.lerpColors(_sparkMid, _sparkHot, (remaining - 0.6) / 0.4);
          } else {
            pool.color.lerpColors(_sparkCool, _sparkMid, remaining / 0.6);
          }
          mesh.setColorAt(i, pool.color);
          colorsDirty = true;
        }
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
    mesh.visible = aliveCount > 0;
    if (colorsDirty && mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function setWet(enabled) {
    wetTrack = Boolean(enabled);
  }

  function update(cars, dt, camera) {
    emitFromCars(cars);
    const camQuat = camera ? camera.quaternion : null;
    stepPool(puffs, dt, camQuat, 1.2, "smoke");
    stepPool(sparks, dt, camQuat, 11.5, "spark");
    stepPool(debris, dt, camQuat, 14.5, "debris");
  }

  return { update, setWet };
}
