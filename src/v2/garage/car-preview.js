import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createFormulaCarMesh } from "../rendering/formula-car-3d.js";

export function createCarPreview(container, onContextLost) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const reflections = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = reflections.texture;
  scene.environmentIntensity = 0.54;
  scene.add(new THREE.HemisphereLight(0xf1f2ea, 0x6e5a43, 1.15));
  const key = new THREE.DirectionalLight(0xfff0d5, 2.8);
  key.position.set(-4, 7, -3);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xccdfff, 1.6);
  fill.position.set(5, 3, 5);
  scene.add(fill);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 45);
  const rigs = new Map();
  let activeRig;
  let rearView = false;
  let lost = false;

  function render() {
    if (lost || !activeRig || !container.clientWidth || !container.clientHeight) return;
    const { clientWidth: width, clientHeight: height } = container;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const distance = Math.max(1, 1.52 / camera.aspect);
    camera.position.set(7.05 * distance, 3.65 * distance, (rearView ? 6.15 : -4.63) * distance);
    camera.lookAt(0, 0.45, 0);
    renderer.render(scene, camera);
  }

  const resize = new ResizeObserver(render);
  resize.observe(container);
  renderer.domElement.addEventListener("webglcontextlost", () => {
    lost = true;
    resize.disconnect();
    onContextLost();
  });
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.append(renderer.domElement);

  return {
    paint(livery) {
      const { teamId: team, primary, secondary, pattern } = livery;
      const key = `${primary}|${secondary}|${pattern}`;
      if (lost) return;
      if (!rigs.has(team)) {
        rigs.set(team, {
          rig: createFormulaCarMesh(team, true, { quality: { carClearcoat: true } }),
          key: "null|null|factory",
        });
      }
      if (activeRig) scene.remove(activeRig.root);
      const entry = rigs.get(team);
      activeRig = entry.rig;
      if (key !== entry.key) {
        activeRig.setLivery(livery);
        entry.key = key;
      }
      scene.add(activeRig.root);
      render();
    },
    rotate() {
      rearView = !rearView;
      render();
      return rearView;
    },
  };
}
