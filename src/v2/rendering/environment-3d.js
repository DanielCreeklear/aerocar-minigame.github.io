import * as THREE from "three";
import { RRT4_PALETTE } from "../config/palette.js";

function createSunsetSkyDome() {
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

function createMountains() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2a2438,
    roughness: 0.95,
    flatShading: true,
  });

  const peaks = [
    { x: -320, z: -560, r: 190, h: 110 },
    { x: 40, z: -680, r: 230, h: 145 },
    { x: 420, z: -580, r: 200, h: 120 },
    { x: -450, z: 120, r: 210, h: 95 },
    { x: -340, z: 540, r: 220, h: 105 },
    { x: 180, z: 620, r: 240, h: 115 },
    { x: 640, z: 360, r: 180, h: 90 },
  ];

  for (const p of peaks) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(p.r, p.h, 7), mat);
    cone.position.set(p.x, p.h * 0.42 - 6, p.z);
    group.add(cone);
  }
  return group;
}

export function createEnvironment(scene) {
  scene.fog = new THREE.FogExp2(0x7c4a4c, 0.00115);

  const sky = createSunsetSkyDome();
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xed8956, 0x202c46, 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffcf88, 2.2);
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
      roughness: 0.25,
      metalness: 0.45,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -2.2;
  scene.add(sea);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(360, 40),
    new THREE.MeshStandardMaterial({
      color: RRT4_PALETTE.GRASS,
      roughness: 0.95,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(150, -0.35, -35);
  ground.receiveShadow = true;
  scene.add(ground);

  scene.add(createMountains());
}
