import * as THREE from "three";
import { classifyLateralSurface } from "../tracks/geometry.js";
import { addInstancedCollection } from "./mesh-optimizer.js";
import {
  createArchitecturalNormalMap,
  createCorrugatedSteelMaps,
  createStratifiedRockMaps,
} from "./procedural-maps.js";

function collectTunnelSlices(track, targetStep = 11) {
  const n = track.samples.length;
  const step = n > 1 ? Math.max(0.5, track.samples[1].s - track.samples[0].s) : 2;
  const stride = Math.max(2, Math.round(targetStep / step));
  const raw = [];
  for (let i = 0; i < n; i++) {
    const s = track.samples[i];
    if (s.surface !== "tunnel") continue;
    const prevS = track.samples[(i - 1 + n) % n];
    const nextS = track.samples[(i + 1) % n];
    const isEdge = prevS.surface !== "tunnel" || nextS.surface !== "tunnel";
    if (!isEdge && i % stride !== 0) continue;
    const syaw = Math.atan2(s.tangent.x, -s.tangent.z);
    const { wallHalfLeft: wL, wallHalfRight: wR } = classifyLateralSurface(s, 0);
    const centerShift = (wR - wL) * 0.5;
    raw.push({
      s,
      syaw,
      wL,
      wR,
      cx: s.position.x + s.right.x * centerShift,
      cz: s.position.z + s.right.z * centerShift,
      spanLen: isEdge ? 8.5 : Math.max(12.2, stride * step + 1.8),
      isEdge,
    });
  }
  return raw.map((item, idx) => ({
    ...item,
    idx,
    total: raw.length,
    progress: raw.length > 1 ? idx / (raw.length - 1) : 0.5,
  }));
}

function addTunnelBaseEnvelope(slices, buttressW, deckH, targetList) {
  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen } = sl;
    for (const side of [-1, 1]) {
      const wallHalf = side < 0 ? wL : wR;
      const bOff = side * (wallHalf + buttressW * 0.5 - 0.15);
      const topY = s.position.y + 7.15;
      const botY = -0.75;
      const h = Math.max(2, topY - botY);
      targetList.push({
        x: s.position.x + s.right.x * bOff,
        y: botY + h * 0.5,
        z: s.position.z + s.right.z * bOff,
        ry: -syaw,
        sx: buttressW,
        sy: h,
        sz: spanLen,
      });
    }
    targetList.push({
      x: cx,
      y: s.position.y + 6.68 + deckH * 0.5,
      z: cz,
      ry: -syaw,
      sx: wL + wR + buttressW * 2 - 0.2,
      sy: deckH,
      sz: spanLen,
    });
  }
}

// 1. Ponte do Poente: Terraced coastal resort hotel + central observation lighthouse tower
function buildCoastalHotelTunnel(group, slices) {
  const baseList = [];
  const wallList = [];
  const glassList = [];
  const trimList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const deckH = 2.6;
  const buttressW = 7.8;
  addTunnelBaseEnvelope(slices, buttressW, deckH, baseList);

  const midIdx = Math.floor(slices.length * 0.5);
  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const deckW = wL + wR + buttressW * 2 - 0.2;
    const baseY = s.position.y + 6.68 + deckH;
    const archFactor = Math.sin(sl.progress * Math.PI); // taller in the middle like a coastal hotel
    const tiers = isEdge ? 2 : 3 + (archFactor > 0.65 ? 1 : 0);

    for (let t = 0; t < tiers; t++) {
      const tw = deckW * (0.94 - t * 0.14);
      const th = 3.2;
      const ty = baseY + t * th;
      wallList.push({ x: cx, y: ty + th * 0.5, z: cz, ry: -syaw, sx: tw, sy: th, sz: spanLen * 0.94 });
      glassList.push({
        x: cx,
        y: ty + th * 0.52,
        z: cz,
        ry: -syaw,
        sx: tw + 0.14,
        sy: 1.05,
        sz: spanLen * 0.95,
      });
      // Wide sunlit balcony overhang terrace
      trimList.push({
        x: cx,
        y: ty + th - 0.18,
        z: cz,
        ry: -syaw,
        sx: tw + 1.15,
        sy: 0.36,
        sz: spanLen + 0.25,
      });
    }

    if (idx === midIdx) {
      const topY = baseY + tiers * 3.2;
      // Central cylindrical seaside observation / lighthouse rotunda
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(5.6, 7.2, 13.5, 16),
        new THREE.MeshStandardMaterial({ color: 0xeae2cf, roughness: 0.55 }),
      );
      tower.position.set(cx, topY + 6.75, cz);
      const glassRing = new THREE.Mesh(
        new THREE.CylinderGeometry(6.1, 6.1, 2.2, 16),
        new THREE.MeshStandardMaterial({
          color: 0xffd580,
          emissive: 0xffb347,
          emissiveIntensity: 0.95,
          roughness: 0.22,
        }),
      );
      glassRing.position.set(cx, topY + 11.4, cz);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(1.4, 7.4, 2.8, 16),
        new THREE.MeshStandardMaterial({ color: 0xff7a2f, roughness: 0.42 }),
      );
      cap.position.set(cx, topY + 14.9, cz);
      group.add(tower, glassRing, cap);
    }
  }

  const hotelPanelNormal = createArchitecturalNormalMap(64, 2, 1);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x3b4354, roughness: 0.8 }), baseList);
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({
      color: 0xede6d6,
      normalMap: hotelPanelNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.62,
    }),
    wallList,
  );
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({ color: 0x6f98b8, emissive: 0xffc670, emissiveIntensity: 0.24, roughness: 0.22, metalness: 0.48 }),
    glassList,
  );
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xb55d3a, roughness: 0.56 }), trimList);
}

// 2. Cais do Guindaste: Industrial port cargo terminal + stacked shipping containers + gantry cranes
function buildPortTerminalTunnel(group, slices) {
  const baseList = [];
  const cRed = [];
  const cBlue = [];
  const cGold = [];
  const cDark = [];
  const craneList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const deckH = 2.8;
  const buttressW = 8.4;
  addTunnelBaseEnvelope(slices, buttressW, deckH, baseList);

  const containerPools = [cRed, cBlue, cGold, cDark];
  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const deckW = wL + wR + buttressW * 2 - 0.2;
    const deckTop = s.position.y + 6.68 + deckH;

    // Asymmetric stacked shipping container rows across the port viaduct slab
    const cols = [-0.34, -0.11, 0.12, 0.35];
    cols.forEach((latRatio, colIdx) => {
      if (isEdge && (colIdx === 1 || colIdx === 2)) return;
      const stackH = 1 + ((idx * 3 + colIdx * 5) % 3);
      for (let tier = 0; tier < stackH; tier++) {
        const pool = containerPools[(idx + colIdx * 2 + tier) % containerPools.length];
        const lat = latRatio * deckW;
        pool.push({
          x: cx + s.right.x * lat,
          y: deckTop + 1.45 + tier * 2.9,
          z: cz + s.right.z * lat,
          ry: -syaw,
          sx: 6.2,
          sy: 2.8,
          sz: Math.min(spanLen - 0.8, 10.6),
        });
      }
    });

    // Overhead yellow industrial gantry cranes straddling the cargo terminal
    if (!isEdge && idx % 3 === 1) {
      const legOff = deckW * 0.44;
      for (const side of [-1, 1]) {
        craneList.push({
          x: cx + s.right.x * (side * legOff),
          y: deckTop + 9.2,
          z: cz + s.right.z * (side * legOff),
          ry: -syaw,
          sx: 1.4,
          sy: 18.4,
          sz: 1.4,
        });
      }
      craneList.push({
        x: cx,
        y: deckTop + 18.0,
        z: cz,
        ry: -syaw,
        sx: deckW + 8.5,
        sy: 1.5,
        sz: 1.9,
      });
    }
  }

  const steelMaps = createCorrugatedSteelMaps(128);
  const cProps = {
    map: steelMaps.map,
    normalMap: steelMaps.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: steelMaps.roughnessMap,
    roughness: 0.78,
    metalness: 0.22,
  };
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.86 }), baseList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xb6322c, ...cProps }), cRed);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x265480, ...cProps }), cBlue);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xc98b16, ...cProps }), cGold);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x343a44, ...cProps }), cDark);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xe6a80e, roughness: 0.44, metalness: 0.38 }), craneList);
}

// 3. Salinas: Natural stratified desert sandstone mesa / canyon rock arch (NO building)
function buildDesertMesaTunnel(group, slices) {
  const rockDark = [];
  const rockMid = [];
  const rockLight = [];
  const mastList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const archH = Math.sin(sl.progress * Math.PI);
    const baseW = wL + wR + 22;

    // Stepped sloping canyon flanks grounded down to -0.9
    for (const side of [-1, 1]) {
      const wallHalf = side < 0 ? wL : wR;
      const tiers = 3;
      for (let t = 0; t < tiers; t++) {
        const w = 13.5 - t * 2.4 + (idx % 2) * 1.4;
        const topY = s.position.y + 4.8 + t * 3.4 + archH * 2.6;
        const botY = t === 0 ? -0.9 : s.position.y + 3.0 + (t - 1) * 3.2;
        const h = Math.max(2.5, topY - botY);
        const lat = side * (wallHalf + w * 0.5 - 0.35);
        const target = t === 0 ? rockDark : t === 1 ? rockMid : rockLight;
        target.push({
          x: s.position.x + s.right.x * lat,
          y: botY + h * 0.5,
          z: s.position.z + s.right.z * lat,
          ry: -syaw + ((idx + t) % 2 === 0 ? 0.04 : -0.04),
          sx: w,
          sy: h,
          sz: spanLen + 2.4,
        });
      }
    }

    // Stratified mesa plateau cap directly spanning the tunnel arch crown
    const strata = [
      { dy: 0, h: 3.1, wf: 1.0, pool: rockDark },
      { dy: 3.0, h: 3.6 + archH * 2.5, wf: 0.88, pool: rockMid },
      { dy: 6.4 + archH * 2.5, h: 2.8 + archH * 2.2, wf: 0.72, pool: rockLight },
    ];
    for (const st of strata) {
      if (isEdge && st.wf < 0.8) continue;
      st.pool.push({
        x: cx,
        y: s.position.y + 6.68 + st.dy + st.h * 0.5,
        z: cz,
        ry: -syaw,
        sx: baseW * st.wf + ((idx * 7) % 3) * 1.2,
        sy: st.h,
        sz: spanLen + (isEdge ? 0.4 : 2.6),
      });
    }

    // Sparse desert solar relay antenna tower perched atop the mesa center
    if (idx === Math.floor(slices.length * 0.55)) {
      const topY = s.position.y + 6.68 + 9.2 + archH * 4.7;
      mastList.push(
        { x: cx, y: topY + 6.5, z: cz, ry: -syaw, sx: 0.6, sy: 13, sz: 0.6 },
        { x: cx + s.right.x * 2.2, y: topY + 12.2, z: cz + s.right.z * 2.2, ry: -syaw, sx: 4.8, sy: 0.45, sz: 0.45 },
        { x: cx, y: topY + 13.4, z: cz, ry: -syaw, sx: 1.2, sy: 1.2, sz: 1.2 },
      );
    }
  }

  const rockMaps = createStratifiedRockMaps(128);
  const rockGeo = new THREE.CylinderGeometry(0.72, 1.0, 1, 7);
  rockGeo.scale(0.58, 1, 0.62);
  const rProps = {
    map: rockMaps.map,
    normalMap: rockMaps.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: rockMaps.roughnessMap,
    roughness: 0.96,
  };
  addInstancedCollection(group, rockGeo, new THREE.MeshStandardMaterial({ color: 0x8f5534, ...rProps }), rockDark);
  addInstancedCollection(group, rockGeo, new THREE.MeshStandardMaterial({ color: 0xb87648, ...rProps }), rockMid);
  addInstancedCollection(group, rockGeo, new THREE.MeshStandardMaterial({ color: 0xd9a86c, ...rProps }), rockLight);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xe5e8ee, roughness: 0.45, metalness: 0.4 }), mastList);
}

// 4. Serra da Agulha: Dark slate mountain rock-cut gallery + mossy ridge + alpine pine trees
function buildMountainRidgeTunnel(group, slices) {
  const concreteList = [];
  const rockList = [];
  const mossList = [];
  const pineTrunkList = [];
  const pineCrownList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const deckH = 2.4;
  const buttressW = 8.8;
  addTunnelBaseEnvelope(slices, buttressW, deckH, concreteList);

  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const archH = Math.sin(sl.progress * Math.PI);
    const deckW = wL + wR + buttressW * 2;
    const ridgeBaseY = s.position.y + 6.68 + deckH;
    const ridgeH = isEdge ? 4.5 : 8.5 + archH * 10.5;

    // Rugged slate rock mass rising over the concrete gallery
    rockList.push({
      x: cx,
      y: ridgeBaseY + ridgeH * 0.5,
      z: cz,
      ry: -syaw,
      sx: deckW * (isEdge ? 0.95 : 1.06),
      sy: ridgeH,
      sz: spanLen + 1.8,
    });
    // Mossy alpine grass crest capping the mountain ridge
    const crestY = ridgeBaseY + ridgeH;
    mossList.push({
      x: cx,
      y: crestY + 1.1,
      z: cz,
      ry: -syaw,
      sx: deckW * 0.92,
      sy: 2.2,
      sz: spanLen + 1.4,
    });

    // Stylized alpine pine trees clustered along the ridge top and slopes
    if (!isEdge) {
      for (let t = 0; t < 3; t++) {
        const lat = (t - 1) * (deckW * 0.28) + ((idx + t) % 2 ? 1.8 : -1.8);
        const treeX = cx + s.right.x * lat;
        const treeZ = cz + s.right.z * lat;
        const treeY = crestY + 2.1;
        const scale = 0.85 + ((idx * 3 + t) % 3) * 0.35;
        pineTrunkList.push({
          x: treeX,
          y: treeY + 1.2 * scale,
          z: treeZ,
          ry: 0,
          sx: 0.7 * scale,
          sy: 2.4 * scale,
          sz: 0.7 * scale,
        });
        pineCrownList.push({
          x: treeX,
          y: treeY + 4.4 * scale,
          z: treeZ,
          ry: idx * 0.7 + t,
          sx: 2.5 * scale,
          sy: 4.8 * scale,
          sz: 2.5 * scale,
        });
        pineCrownList.push({
          x: treeX,
          y: treeY + 6.9 * scale,
          z: treeZ,
          ry: idx * 0.7 + t + 0.52,
          sx: 1.75 * scale,
          sy: 4.0 * scale,
          sz: 1.75 * scale,
        });
      }
    }
  }

  const slateMaps = createStratifiedRockMaps(128);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x525761, roughness: 0.88 }), concreteList);
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({
      color: 0x434852,
      map: slateMaps.map,
      normalMap: slateMaps.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: slateMaps.roughnessMap,
      roughness: 0.96,
    }),
    rockList,
  );
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x3d5c3b, roughness: 0.92 }), mossList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x4d3a2c, roughness: 0.9 }), pineTrunkList);
  addInstancedCollection(
    group,
    new THREE.ConeGeometry(1, 1, 6),
    new THREE.MeshStandardMaterial({ color: 0x264a30, roughness: 0.85 }),
    pineCrownList,
  );
}

// 5. Autódromo do Carrossel: Covered racetrack stadium grandstand canopy + floodlight pylons
function buildArenaGrandstandTunnel(group, slices) {
  const baseList = [];
  const tierList = [];
  const glassList = [];
  const canopyList = [];
  const redRibList = [];
  const lightList = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const deckH = 2.6;
  const buttressW = 8.0;
  addTunnelBaseEnvelope(slices, buttressW, deckH, baseList);

  for (const sl of slices) {
    const { s, syaw, wL, wR, cx, cz, spanLen, isEdge, idx } = sl;
    const deckW = wL + wR + buttressW * 2 - 0.2;
    const baseY = s.position.y + 6.68 + deckH;

    // Stepped stadium seating tiers rising on top of the tunnel deck
    for (let step = 0; step < 3; step++) {
      tierList.push({
        x: cx,
        y: baseY + step * 2.2 + 1.1,
        z: cz,
        ry: -syaw,
        sx: deckW * (0.94 - step * 0.1),
        sy: 2.2,
        sz: spanLen * 0.96,
      });
    }
    // VIP Hospitality smoked glass lounge ribbon above the seats
    glassList.push({
      x: cx,
      y: baseY + 8.3,
      z: cz,
      ry: -syaw,
      sx: deckW * 0.72,
      sy: 3.1,
      sz: spanLen * 0.94,
    });
    // Swept cantilevered stadium roof canopy overhanging both sides
    canopyList.push({
      x: cx,
      y: baseY + 11.4,
      z: cz,
      ry: -syaw,
      sx: deckW + 6.4,
      sy: 1.0,
      sz: spanLen + 0.5,
    });
    // Rhythmic racing-red structural truss ribs framing the canopy
    redRibList.push({
      x: cx,
      y: baseY + 12.1,
      z: cz,
      ry: -syaw,
      sx: deckW + 6.8,
      sy: 0.75,
      sz: 1.1,
    });

    // Stadium floodlight towers flanking the arena roof edges
    if (!isEdge && idx % 3 === 0) {
      for (const side of [-1, 1]) {
        const px = cx + s.right.x * (side * (deckW * 0.48));
        const pz = cz + s.right.z * (side * (deckW * 0.48));
        redRibList.push({ x: px, y: baseY + 16.5, z: pz, ry: -syaw, sx: 0.85, sy: 10.2, sz: 0.85 });
        lightList.push({
          x: px,
          y: baseY + 21.6,
          z: pz,
          ry: -syaw,
          sx: 3.8,
          sy: 1.6,
          sz: 0.9,
        });
      }
    }
  }

  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x2c303d, roughness: 0.82 }), baseList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x454a5c, roughness: 0.74 }), tierList);
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({ color: 0xf4cf8c, emissive: 0xffb242, emissiveIntensity: 0.42, roughness: 0.22, metalness: 0.46 }),
    glassList,
  );
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xe6e2d6, roughness: 0.52 }), canopyList);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xb32626, roughness: 0.46, metalness: 0.2 }), redRibList);
  addInstancedCollection(
    group,
    unitBox,
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0c8, emissiveIntensity: 1.2 }),
    lightList,
  );
}

/**
 * Adds a unique theme-matched architectural or geological superstructure atop each circuit's tunnel section.
 */
export function addTunnelOverbuildings(group, track) {
  const slices = collectTunnelSlices(track, 11);
  if (slices.length === 0) return;
  switch (track.id) {
    case "port-meridian":
      buildPortTerminalTunnel(group, slices);
      break;
    case "hyperion-flats":
      buildDesertMesaTunnel(group, slices);
      break;
    case "serra-apice":
      buildMountainRidgeTunnel(group, slices);
      break;
    case "helios-arena":
      buildArenaGrandstandTunnel(group, slices);
      break;
    case "aurora-prototype":
    default:
      buildCoastalHotelTunnel(group, slices);
      break;
  }
}
