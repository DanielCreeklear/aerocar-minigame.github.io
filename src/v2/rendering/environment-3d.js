import * as THREE from "three";
import { RRT4_PALETTE } from "../config/palette.js";

export function createSunsetSkyDome() {
  const skyGeo = new THREE.SphereGeometry(2200, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x23468c) },
      midColor: { value: new THREE.Color(0x8a436e) },
      horizonColor: { value: new THREE.Color(0xff9e44) },
      sunDir: { value: new THREE.Vector3(0.55, 0.16, -0.82).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.26, h));
        col = mix(col, topColor, smoothstep(0.26, 0.78, h));
        float sunAmt = max(dot(normalize(vWorldDir), sunDir), 0.0);
        col += vec3(1.0, 0.78, 0.36) * pow(sunAmt, 36.0) * 0.95;
        col += vec3(1.0, 0.92, 0.65) * smoothstep(0.9985, 0.9994, sunAmt);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  return new THREE.Mesh(skyGeo, skyMat);
}

function createCoastalMountainRange() {
  const segs = 88;
  const innerR = 760;
  const outerR = 1140;
  const positions = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const angle = (i / segs) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const ridge =
      52 +
      Math.sin(angle * 3.0 + 0.4) * 38 +
      Math.cos(angle * 7.0 - 1.1) * 24 +
      Math.abs(Math.sin(angle * 11.0 + 1.8)) * 18;
    const bayMask = Math.max(0.16, 1.0 - Math.max(0, cos) * 0.82);
    const height = Math.max(10, ridge * bayMask);

    positions.push(150 + cos * innerR, -6, -35 + sin * innerR);
    positions.push(150 + cos * outerR, height, -35 + sin * outerR);

    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0x3f365e,
    roughness: 0.86,
    metalness: 0.08,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
}

function createWindowStripTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#2b3044";
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 10; y < 118; y += 16) {
    for (let x = 8; x < 120; x += 18) {
      const lit = (x * 7 + y * 13) % 4 !== 0;
      ctx.fillStyle = lit ? "#ffc066" : "#1d2233";
      ctx.fillRect(x, y, 10, 8);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createHarborSilhouette() {
  const group = new THREE.Group();
  const winTex = createWindowStripTexture();
  const blockMat = new THREE.MeshStandardMaterial({
    map: winTex,
    emissiveMap: winTex,
    emissive: 0xffa64d,
    emissiveIntensity: 0.78,
    roughness: 0.78,
  });
  const craneMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.GOLD,
    roughness: 0.42,
    metalness: 0.25,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3020 });

  const buildings = [
    { x: 110, z: 330, w: 32, h: 24, d: 22 },
    { x: 165, z: 355, w: 46, h: 36, d: 24 },
    { x: 240, z: 345, w: 28, h: 20, d: 26 },
    { x: -120, z: 260, w: 36, h: 28, d: 28 },
    { x: -135, z: 185, w: 24, h: 40, d: 24 },
  ];

  for (const b of buildings) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), blockMat);
    mesh.position.set(b.x, b.h * 0.5 - 2, b.z);
    group.add(mesh);
  }

  for (const cx of [190, 265]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.2, 34, 2.2), craneMat);
    tower.position.set(cx, 15, 315);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, 28), craneMat);
    boom.position.set(cx, 31, 305);
    boom.rotation.x = -0.18;
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), beaconMat);
    beacon.position.set(cx, 33, 315);
    group.add(tower, boom, beacon);
  }

  return group;
}

function createCoastalTrees() {
  const spots = [];
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    if (Math.cos(angle) > 0.35) continue; // keep eastern bridge bay open
    const r = 336 + ((i * 37) % 24);
    spots.push({
      x: 150 + Math.cos(angle) * r,
      z: -35 + Math.sin(angle) * r,
      s: 0.85 + (i % 4) * 0.28,
      yaw: (i * 1.1) % (Math.PI * 2),
    });
  }
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382e, roughness: 0.92 });
  const lowerCanopyMat = new THREE.MeshStandardMaterial({
    color: 0x2b5a42,
    roughness: 0.82,
    flatShading: true,
  });
  const upperCanopyMat = new THREE.MeshStandardMaterial({
    color: 0x43764d,
    roughness: 0.78,
    flatShading: true,
  });
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.28, 0.48, 4.6, 5),
    trunkMat,
    spots.length,
  );
  const lowerCanopies = new THREE.InstancedMesh(
    new THREE.ConeGeometry(2.65, 4.6, 6),
    lowerCanopyMat,
    spots.length,
  );
  const upperCanopies = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.85, 3.8, 6),
    upperCanopyMat,
    spots.length,
  );
  const dummy = new THREE.Object3D();

  for (let i = 0; i < spots.length; i++) {
    const sp = spots[i];
    dummy.rotation.set(0.02, sp.yaw, 0.03);
    dummy.position.set(sp.x, 1.9 * sp.s, sp.z);
    dummy.scale.set(sp.s, sp.s, sp.s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sp.x, 4.9 * sp.s, sp.z);
    dummy.scale.set(sp.s, sp.s, sp.s);
    dummy.updateMatrix();
    lowerCanopies.setMatrixAt(i, dummy.matrix);

    dummy.rotation.set(0.02, sp.yaw + 0.5, 0.03);
    dummy.position.set(sp.x, 7.1 * sp.s, sp.z);
    dummy.scale.set(sp.s, sp.s, sp.s);
    dummy.updateMatrix();
    upperCanopies.setMatrixAt(i, dummy.matrix);
  }
  const group = new THREE.Group();
  group.add(trunks, lowerCanopies, upperCanopies);
  return group;
}

export function createEnvironment(scene) {
  scene.fog = new THREE.FogExp2(0xb26d5c, 0.00068);

  const sky = createSunsetSkyDome();
  scene.add(sky);

  // Bright RRT4 twilight fill: warm golden sky light + cool cobalt-indigo bounce
  const hemi = new THREE.HemisphereLight(0xffbe88, 0x3e5999, 1.55);
  scene.add(hemi);

  // Key sunlight angled from rear-left-high so the player's car back, wings, and sidepods catch crisp highlights
  const keySun = new THREE.DirectionalLight(0xffe1a8, 2.75);
  keySun.position.set(-220, 145, 190);
  keySun.castShadow = true;
  keySun.shadow.mapSize.set(1024, 1024);
  keySun.shadow.camera.near = 20;
  keySun.shadow.camera.far = 900;
  keySun.shadow.camera.left = -260;
  keySun.shadow.camera.right = 260;
  keySun.shadow.camera.top = 260;
  keySun.shadow.camera.bottom = -260;
  scene.add(keySun);

  // Sunset rim light from the horizon direction (-Z/+X) for dramatic edge separation
  const sunsetRim = new THREE.DirectionalLight(0xff9c52, 1.35);
  sunsetRim.position.set(220, 80, -340);
  scene.add(sunsetRim);

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(4500, 4500),
    new THREE.MeshStandardMaterial({
      color: 0x1e5288,
      roughness: 0.18,
      metalness: 0.62,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -2.2;
  scene.add(sea);

  const glitterCanvas = document.createElement("canvas");
  glitterCanvas.width = 64;
  glitterCanvas.height = 256;
  const gCtx = glitterCanvas.getContext("2d");
  const gGrad = gCtx.createLinearGradient(0, 0, 0, 256);
  gGrad.addColorStop(0, "rgba(255, 210, 125, 0.42)");
  gGrad.addColorStop(0.5, "rgba(255, 158, 86, 0.2)");
  gGrad.addColorStop(1, "rgba(255, 158, 86, 0)");
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 64, 256);
  const sunGlitter = new THREE.Mesh(
    new THREE.PlaneGeometry(210, 1450),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(glitterCanvas),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sunGlitter.rotation.order = "YXZ";
  sunGlitter.rotation.y = -0.58;
  sunGlitter.rotation.x = -Math.PI / 2;
  sunGlitter.position.set(360, -2.14, -460);
  scene.add(sunGlitter);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(370, 56),
    new THREE.MeshStandardMaterial({
      color: 0x456b4c,
      roughness: 0.92,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(150, -0.35, -35);
  ground.receiveShadow = true;
  scene.add(ground);

  const seawall = new THREE.Mesh(
    new THREE.CylinderGeometry(369, 374, 2.8, 56, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x5c606e,
      roughness: 0.85,
      side: THREE.DoubleSide,
    }),
  );
  seawall.position.set(150, -1.65, -35);
  scene.add(seawall);

  scene.add(createCoastalMountainRange());
  scene.add(createHarborSilhouette());
  scene.add(createCoastalTrees());
}
