import * as THREE from "three";
import { RRT4_PALETTE } from "../config/palette.js";

export function createSunsetSkyDome() {
  const skyGeo = new THREE.SphereGeometry(2200, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(RRT4_PALETTE.DEEP_BLUE) },
      midColor: { value: new THREE.Color(RRT4_PALETTE.DARK_WINE) },
      horizonColor: { value: new THREE.Color(RRT4_PALETTE.SUNSET_ORANGE) },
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
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
        col = mix(col, topColor, smoothstep(0.24, 0.78, h));
        float sunAmt = max(dot(normalize(vWorldDir), sunDir), 0.0);
        col += vec3(1.0, 0.72, 0.32) * pow(sunAmt, 42.0) * 0.9;
        col += vec3(1.0, 0.88, 0.55) * smoothstep(0.9985, 0.9994, sunAmt);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  return new THREE.Mesh(skyGeo, skyMat);
}

function createCoastalMountainRange() {
  const segs = 144;
  const innerR = 760;
  const outerR = 1120;
  const positions = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const angle = (i / segs) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const ridge =
      42 +
      Math.sin(angle * 3.0 + 0.4) * 32 +
      Math.cos(angle * 7.0 - 1.1) * 18 +
      Math.sin(angle * 13.0 + 2.2) * 9;
    // Lower the mountain ridge toward the eastern ocean bay (+X) so the sea horizon opens up
    const bayMask = Math.max(0.18, 1.0 - Math.max(0, cos) * 0.78);
    const height = Math.max(8, ridge * bayMask);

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
    color: 0x2a2338,
    roughness: 0.96,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
}

function createWindowStripTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#232533";
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 10; y < 118; y += 16) {
    for (let x = 8; x < 120; x += 18) {
      const lit = (x * 7 + y * 13) % 5 !== 0;
      ctx.fillStyle = lit ? "#ffae52" : "#171822";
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
    emissive: 0xff9f45,
    emissiveIntensity: 0.7,
    roughness: 0.82,
  });
  const craneMat = new THREE.MeshStandardMaterial({
    color: RRT4_PALETTE.GOLD,
    roughness: 0.55,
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

export function createEnvironment(scene) {
  scene.fog = new THREE.FogExp2(0x7c4a4c, 0.0011);

  const sky = createSunsetSkyDome();
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xed8956, 0x202c46, 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffcf88, 2.25);
  sun.position.set(220, 95, -340);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 900;
  sun.shadow.camera.left = -260;
  sun.shadow.camera.right = 260;
  sun.shadow.camera.top = 260;
  sun.shadow.camera.bottom = -260;
  scene.add(sun);

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(4500, 4500),
    new THREE.MeshStandardMaterial({
      color: RRT4_PALETTE.WATER,
      roughness: 0.18,
      metalness: 0.65,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -2.2;
  scene.add(sea);

  // Sunset sun-glitter reflection strip across the bay
  const glitterCanvas = document.createElement("canvas");
  glitterCanvas.width = 64;
  glitterCanvas.height = 256;
  const gCtx = glitterCanvas.getContext("2d");
  const gGrad = gCtx.createLinearGradient(0, 0, 0, 256);
  gGrad.addColorStop(0, "rgba(255, 195, 110, 0.35)");
  gGrad.addColorStop(0.5, "rgba(237, 137, 86, 0.16)");
  gGrad.addColorStop(1, "rgba(237, 137, 86, 0)");
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 64, 256);
  const sunGlitter = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 1400),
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
      color: RRT4_PALETTE.GRASS,
      roughness: 0.95,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(150, -0.35, -35);
  ground.receiveShadow = true;
  scene.add(ground);

  // Concrete coastal seawall framing the island edge
  const seawall = new THREE.Mesh(
    new THREE.CylinderGeometry(369, 374, 2.8, 56, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x45464e,
      roughness: 0.88,
      side: THREE.DoubleSide,
    }),
  );
  seawall.position.set(150, -1.65, -35);
  scene.add(seawall);

  scene.add(createCoastalMountainRange());
  scene.add(createHarborSilhouette());
}
