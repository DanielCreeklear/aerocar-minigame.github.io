import * as THREE from "three";

const LINE_COUNT = 26;

/**
 * Ultra-lightweight single-draw-call arcade speed lines framed around the camera
 * during high speed, Aero Mode X, slipstream or ERS boost (inspired by RRT4).
 */
export function createSpeedLines3D(scene) {
  const geo = new THREE.PlaneGeometry(0.018, 1.0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffe8b8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, LINE_COUNT);
  mesh.name = "rrt4-speed-lines";
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;

  const lines = Array.from({ length: LINE_COUNT }, (_, i) => {
    const angle = (i / LINE_COUNT) * Math.PI * 2 + (i % 3) * 0.14;
    return {
      angle,
      radius: 1.55 + ((i * 37) % 100) / 100 * 1.15,
      z: -((i * 19) % 100) / 100 * 7.5,
      speed: 24 + ((i * 23) % 10) * 1.9,
      length: 0.75 + ((i * 13) % 10) * 0.11,
    };
  });

  const dummy = new THREE.Object3D();
  const group = new THREE.Group();
  group.add(mesh);
  scene.add(group);

  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const _colorNormal = new THREE.Color(0xfff0d0);
  const _colorBoost = new THREE.Color(0xffb900);
  const _colorAeroX = new THREE.Color(0xff785a);
  let opacity = 0;

  function update(player, dt, camera, enabled = true) {
    if (!enabled || !player || !camera || reducedMotion?.matches) {
      opacity = 0;
      mesh.visible = false;
      return;
    }

    const speed = player.speed || 0;
    const isBoosting = Boolean(player.isBoosting);
    const isAeroX = player.aeroMode === "X" && speed > 58;
    const speedFactor = Math.max(0, Math.min(1, (speed - 56) / 34));
    const targetOpacity =
      speed < 44
        ? 0
        : isBoosting
          ? 0.42
          : isAeroX
            ? Math.max(0.24, speedFactor * 0.34)
            : speedFactor * 0.2;

    const frameDt = Math.min(0.05, Math.max(0, dt));
    opacity += (targetOpacity - opacity) * (1 - Math.exp(-8 * frameDt));

    if (opacity < 0.015) {
      mesh.visible = false;
      return;
    }

    mesh.visible = true;
    mat.opacity = opacity;
    mat.color.copy(isBoosting ? _colorBoost : isAeroX ? _colorAeroX : _colorNormal);

    group.position.copy(camera.position);
    group.quaternion.copy(camera.quaternion);

    const stretch = isBoosting ? 1.55 : isAeroX ? 1.25 : 0.95;
    const velocityScale = 0.7 + speed / 85;
    for (let i = 0; i < LINE_COUNT; i++) {
      const l = lines[i];
      l.z += l.speed * velocityScale * frameDt;
      if (l.z > -0.45) {
        l.z = -8.0 - (i % 5) * 0.6;
      }
      const x = Math.cos(l.angle) * l.radius;
      const y = Math.sin(l.angle) * (l.radius * 0.68);
      dummy.position.set(x, y, l.z);
      // Orient line radially along screen tunnel direction toward vanishing point
      dummy.rotation.set(Math.PI / 2, 0, l.angle + Math.PI / 2);
      dummy.scale.set(isBoosting ? 1.25 : 1.0, l.length * stretch, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    scene.remove(group);
    geo.dispose();
    mat.dispose();
  }

  return { update, dispose };
}
