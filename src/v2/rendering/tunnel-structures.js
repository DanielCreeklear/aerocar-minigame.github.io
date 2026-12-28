import * as THREE from "three";
import { classifyLateralSurface } from "../tracks/geometry.js";
import { addInstancedCollection } from "./mesh-optimizer.js";
import {
  createArchitecturalNormalMap,
  createCorrugatedSteelMaps,
  createHotelFacadeMaps,
  createStadiumSeatingMap,
  createStratifiedRockMaps,
} from "./procedural-maps.js";

const TUNNEL_CROWN_CLEARANCE = 6.72;
const WALL_OUTER_CLEARANCE = 0.42;

function hash11(x) {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Collects contiguous spline runs of tunnel samples (preserving full curve resolution
 * so swept architecture and terrain lofts never sawtooth or z-fight on corners).
 */
function collectTunnelRuns(track) {
  const samples = track.samples;
  const n = samples.length;
  const runs = [];
  let cur = [];

  for (let i = 0; i < n; i++) {
    const s = samples[i];
    if (s.surface === "tunnel") {
      const { wallHalfLeft: wL, wallHalfRight: wR } = classifyLateralSurface(s, 0);
      cur.push({
        s,
        syaw: Math.atan2(s.tangent.x, -s.tangent.z),
        wL,
        wR,
        halfSpan: (wL + wR) * 0.5,
        centerShift: (wR - wL) * 0.5,
      });
    } else if (cur.length >= 2) {
      runs.push(cur);
      cur = [];
    } else {
      cur = [];
    }
  }
  if (cur.length >= 2) runs.push(cur);

  // Annotate cumulative arc-length, normalized progress t (0..1), and world-safe baseY
  return runs.map((items) => {
    let totalLen = 0;
    const annotated = items.map((item, idx) => {
      if (idx > 0) {
        const prev = items[idx - 1].s.position;
        const p = item.s.position;
        totalLen += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
      }
      return {
        ...item,
        idx,
        dist: totalLen,
        t: 0,
        cx: item.s.position.x + item.s.right.x * item.centerShift,
        cz: item.s.position.z + item.s.right.z * item.centerShift,
      };
    });
    const safeTotal = Math.max(1, totalLen);
    for (const a of annotated) {
      a.t = a.dist / safeTotal;
      a.totalLen = safeTotal;
    }
    return annotated;
  });
}

function toWorldPoint(item, lat, up, useWorldGround = false) {
  const { s, centerShift } = item;
  const latOff = centerShift + lat;
  const x = s.position.x + s.right.x * latOff + s.normal.x * up;
  const z = s.position.z + s.right.z * latOff + s.normal.z * up;
  const y = useWorldGround ? up : s.position.y + s.right.y * latOff + s.normal.y * up;
  return [x, y, z];
}

/**
 * Sweeps a profile along a contiguous tunnel run with outward-facing winding,
 * clean start/end caps, continuous UVs, and optional vertex colors.
 * Profile points should order left-bottom -> left-top -> right-top -> right-bottom.
 */
function buildSweptProfile(run, profileFn, options = {}) {
  const {
    uScale = 0.08,
    vMode = "index", // "index" | "arc"
    closeCaps = true,
    flatShading = false,
    useVertexColors = false,
    capReturnFn = null,
    subStart = 0,
    subEnd = 1,
  } = options;

  const sub = run.filter((item) => item.t >= subStart - 0.001 && item.t <= subEnd + 0.001);
  if (sub.length < 2) return null;

  const positions = [];
  const uvs = [];
  const colors = useVertexColors ? [] : null;
  const indices = [];
  let ringPts = 0;

  for (let k = 0; k < sub.length; k++) {
    const item = sub[k];
    const pts = profileFn(item, k, sub.length);
    if (k === 0) ringPts = pts.length;
    if (pts.length !== ringPts) continue;

    let arcV = 0;
    const u = item.dist * uScale;
    for (let p = 0; p < ringPts; p++) {
      const pt = pts[p];
      if (vMode === "arc" && p > 0) {
        const prevPt = pts[p - 1];
        arcV += Math.hypot(pt.lat - prevPt.lat, pt.up - prevPt.up) * uScale;
      }
      const [wx, wy, wz] = pt.world
        ? [pt.world[0], pt.world[1], pt.world[2]]
        : toWorldPoint(item, pt.lat, pt.up, Boolean(pt.worldY));
      positions.push(wx, wy, wz);
      uvs.push(pt.u !== undefined ? pt.u : u, pt.v !== undefined ? pt.v : vMode === "arc" ? arcV : p / Math.max(1, ringPts - 1));
      if (colors) {
        const c = pt.color || [1, 1, 1];
        colors.push(c[0], c[1], c[2]);
      }
    }
  }

  const ringCount = Math.floor(positions.length / 3 / ringPts);
  if (ringCount < 2) return null;

  // Outward-facing quads for left-bottom -> top -> right-bottom profile
  for (let j = 0; j < ringCount - 1; j++) {
    const r0 = j * ringPts;
    const r1 = r0 + ringPts;
    for (let p = 0; p < ringPts - 1; p++) {
      const a = r0 + p;
      const b = r0 + p + 1;
      const c = r1 + p;
      const d = r1 + p + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  if (closeCaps) {
    const addCap = (ringIdx, item, isExit) => {
      const base = ringIdx * ringPts;
      const outline = [];
      const capVertices = [];
      const addPoint = (point, color) => {
        const { position, right, normal } = item.s;
        const x = point[0] - position.x;
        const y = point[1] - position.y;
        const z = point[2] - position.z;
        const lateral = x * right.x + y * right.y + z * right.z;
        const height = x * normal.x + y * normal.y + z * normal.z;
        outline.push(new THREE.Vector2(lateral, height));
        capVertices.push(positions.length / 3);
        positions.push(...point);
        uvs.push(lateral * uScale, height * uScale);
        if (colors) colors.push(...color);
      };

      for (let p = 0; p < ringPts; p++) {
        const i = (base + p) * 3;
        addPoint(positions.slice(i, i + 3), colors?.slice(i, i + 3));
      }
      const centerColor = (base + Math.floor(ringPts / 2)) * 3;
      const capColor = colors?.slice(centerColor, centerColor + 3);
      for (const pt of capReturnFn?.(item) ?? []) {
        addPoint(toWorldPoint(item, pt.lat, pt.up, Boolean(pt.worldY)), capColor);
      }

      // A center fan crosses the notch of a concave profile and closes the opening.
      // Ear clipping follows the outline; duplicate cap vertices keep hard end faces.
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outline, [])) {
        if (isExit) indices.push(capVertices[c], capVertices[b], capVertices[a]);
        else indices.push(capVertices[a], capVertices[b], capVertices[c]);
      }
    };
    addCap(0, sub[0], false);
    addCap(ringCount - 1, sub[ringCount - 1], true);
  }

  let geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  if (colors) {
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  }
  geo.setIndex(indices);
  if (flatShading) {
    const nonIdx = geo.toNonIndexed();
    geo.dispose();
    geo = nonIdx;
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: samples evenly spaced stations along a tunnel run by distance (meters).
 */
function sampleRunBySpacing(run, spacingM, marginStart = 0, marginEnd = 0) {
  const out = [];
  const total = run[run.length - 1]?.totalLen || 0;
  let nextDist = marginStart;
  const maxDist = total - marginEnd;
  for (let i = 0; i < run.length; i++) {
    const item = run[i];
    if (item.dist >= nextDist && item.dist <= maxDist) {
      out.push(item);
      nextDist = item.dist + spacingM;
    }
  }
  return out;
}

/**
 * Helper: returns a solid ground-anchored Y below the road.
 */
function groundAnchorY(item, depth = 2.0) {
  return Math.min(-depth, item.s.position.y - 3.6);
}

// Return underneath the landscape while leaving a notch around the tunnel shell.
function rockPortalReturn(item) {
  const half = item.halfSpan + WALL_OUTER_CLEARANCE;
  const bottom = groundAnchorY(item, 2.4);
  const roof = item.s.position.y + TUNNEL_CROWN_CLEARANCE + 0.25;
  return [
    { lat: half, up: bottom, worldY: true },
    { lat: half, up: roof, worldY: true },
    { lat: -half, up: roof, worldY: true },
    { lat: -half, up: bottom, worldY: true },
  ];
}

/**
 * Adds a solid U-shaped continuous base podium hugging outside the tunnel shell
 * (zero gaps, zero z-fighting, grounded into terrain below y=-2).
 */
function buildTunnelPodiumGeometry(run, flankWidth, deckTop) {
  return buildSweptProfile(
    run,
    (item) => {
      const inner = item.halfSpan + WALL_OUTER_CLEARANCE;
      const outer = inner + flankWidth;
      const bot = groundAnchorY(item, 2.2);
      const lowWallTop = Math.min(deckTop, TUNNEL_CROWN_CLEARANCE - 0.15);
      return [
        { lat: -outer, up: bot, worldY: true },
        { lat: -outer, up: deckTop },
        { lat: outer, up: deckTop },
        { lat: outer, up: bot, worldY: true },
        { lat: inner, up: bot, worldY: true },
        { lat: inner, up: lowWallTop },
        { lat: -inner, up: lowWallTop },
        { lat: -inner, up: bot, worldY: true },
      ];
    },
    { uScale: 0.09, vMode: "arc", closeCaps: true },
  );
}

function addPortalHeadwalls(group, run, widthExtra, topHeight, mat, accentMat, overhang = 1.6) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const frameList = [];
  const trimList = [];
  for (const edgeIdx of [0, run.length - 1]) {
    const item = run[edgeIdx];
    const dir = edgeIdx === 0 ? -1 : 1;
    const { s, syaw, halfSpan, centerShift } = item;
    const totalW = halfSpan * 2 + widthExtra * 2;
    const cx = s.position.x + s.right.x * centerShift + s.tangent.x * (dir * 0.45);
    const cz = s.position.z + s.right.z * centerShift + s.tangent.z * (dir * 0.45);
    const lintelH = Math.max(1.2, topHeight - 6.3);
    // Clean overhanging concrete brow lintel framing the portal entry
    frameList.push({
      x: cx + s.tangent.x * (dir * overhang * 0.35),
      y: s.position.y + 6.35 + lintelH * 0.5,
      z: cz + s.tangent.z * (dir * overhang * 0.35),
      ry: -syaw,
      sx: totalW + 1.1,
      sy: lintelH,
      sz: overhang + 1.4,
    });
    // Crisp recessed architectural fascia stripe
    trimList.push({
      x: cx + s.tangent.x * (dir * (overhang * 0.85 + 0.6)),
      y: s.position.y + 6.52,
      z: cz + s.tangent.z * (dir * (overhang * 0.85 + 0.6)),
      ry: -syaw,
      sx: totalW + 0.4,
      sy: 0.28,
      sz: 0.32,
    });
    // Wing cheek buttresses descending to ground
    for (const side of [-1, 1]) {
      const lat = side * (halfSpan + WALL_OUTER_CLEARANCE + widthExtra * 0.5);
      const bx = s.position.x + s.right.x * (centerShift + lat) + s.tangent.x * (dir * 0.7);
      const bz = s.position.z + s.right.z * (centerShift + lat) + s.tangent.z * (dir * 0.7);
      const bot = groundAnchorY(item, 2.2);
      const h = s.position.y + topHeight - bot;
      frameList.push({
        x: bx,
        y: bot + h * 0.5,
        z: bz,
        ry: -syaw,
        sx: widthExtra + 0.6,
        sy: h,
        sz: overhang + 1.8,
      });
    }
  }
  addInstancedCollection(group, unitBox, mat, frameList);
  if (accentMat && trimList.length > 0) {
    addInstancedCollection(group, unitBox, accentMat, trimList);
  }
}

// ---------------------------------------------------------------------------
// 1. Ponte do Poente: Riviera / Monaco Grand Resort Hotel + Seaside Belvedere
// ---------------------------------------------------------------------------
function buildCoastalHotelTunnel(group, runs) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const hotelMaps = createHotelFacadeMaps(256);
  const panelNormal = createArchitecturalNormalMap(64, 2, 1);

  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0xd9cfc0,
    normalMap: panelNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.74,
  });
  const darkRecessMat = new THREE.MeshStandardMaterial({ color: 0x262c38, roughness: 0.85 });
  const facadeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hotelMaps.map,
    emissive: 0xffd090,
    emissiveMap: hotelMaps.emissiveMap,
    emissiveIntensity: 0.85,
    normalMap: hotelMaps.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: hotelMaps.roughnessMap,
    roughness: 0.58,
    metalness: 0.14,
  });
  const slabMat = new THREE.MeshStandardMaterial({ color: 0xf1eadf, roughness: 0.6 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x45392f, roughness: 0.42, metalness: 0.62 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xb8613d, roughness: 0.68 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1d7c8f,
    roughness: 0.16,
    metalness: 0.35,
    emissive: 0x0c3c4c,
    emissiveIntensity: 0.25,
  });
  const warmTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xffc66e,
    emissiveIntensity: 1.0,
    roughness: 0.3,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x3b5972,
    emissive: 0xffc272,
    emissiveIntensity: 0.36,
    roughness: 0.16,
    metalness: 0.62,
  });
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x2e593c, roughness: 0.86 });
  const beaconRedMat = new THREE.MeshStandardMaterial({ color: 0xc23c2b, roughness: 0.48 });

  const pilasterList = [];
  const railList = [];
  const pergolaList = [];
  const cypressList = [];

  for (const run of runs) {
    const flankW = 7.4;
    const deckTop = 8.4;

    const podiumGeo = buildTunnelPodiumGeometry(run, flankW, deckTop);
    if (podiumGeo) group.add(new THREE.Mesh(podiumGeo, podiumMat));
    addPortalHeadwalls(group, run, flankW, deckTop + 0.6, podiumMat, warmTrimMat, 1.5);

    // Recessed colonnade shadow wall along both outer flanks
    for (const side of [-1, 1]) {
      const recessGeo = buildSweptProfile(
        run,
        (item) => {
          const xOut = side * (item.halfSpan + WALL_OUTER_CLEARANCE + flankW - 0.18);
          const xIn = side * (item.halfSpan + WALL_OUTER_CLEARANCE + flankW + 0.12);
          const bot = groundAnchorY(item, 1.0);
          return side < 0
            ? [
                { lat: xIn, up: bot, worldY: true },
                { lat: xIn, up: 6.85 },
                { lat: xOut, up: 6.85 },
                { lat: xOut, up: bot, worldY: true },
              ]
            : [
                { lat: xOut, up: bot, worldY: true },
                { lat: xOut, up: 6.85 },
                { lat: xIn, up: 6.85 },
                { lat: xIn, up: bot, worldY: true },
              ];
        },
        { closeCaps: false },
      );
      if (recessGeo) group.add(new THREE.Mesh(recessGeo, darkRecessMat));
    }

    // Rhythmic limestone colonnade pilasters framing the dark recessed promenade bays
    for (const item of sampleRunBySpacing(run, 8.5, 4, 4)) {
      const { s, syaw, halfSpan, centerShift } = item;
      const bot = groundAnchorY(item, 1.5);
      const h = s.position.y + 7.4 - bot;
      for (const side of [-1, 1]) {
        const lat = side * (halfSpan + WALL_OUTER_CLEARANCE + flankW + 0.25);
        pilasterList.push({
          x: s.position.x + s.right.x * (centerShift + lat),
          y: bot + h * 0.5,
          z: s.position.z + s.right.z * (centerShift + lat),
          ry: -syaw,
          sx: 1.1,
          sy: h,
          sz: 1.4,
        });
      }
    }

    // 3 swept terraced hotel wings with crisp setback balconies & bronze railings
    const tiers = [
      { subStart: 0.0, subEnd: 1.0, inset: 1.2, y0: deckTop, h: 4.8, slabOver: 1.35 },
      { subStart: 0.08, subEnd: 0.92, inset: 4.4, y0: deckTop + 5.15, h: 4.6, slabOver: 1.25 },
      { subStart: 0.20, subEnd: 0.80, inset: 7.4, y0: deckTop + 10.1, h: 4.2, slabOver: 1.15 },
    ];

    for (const tier of tiers) {
      const wallGeo = buildSweptProfile(
        run,
        (item) => {
          const hw = Math.max(4.5, item.halfSpan + WALL_OUTER_CLEARANCE + flankW - tier.inset);
          return [
            { lat: -hw, up: tier.y0, v: 0 },
            { lat: -hw, up: tier.y0 + tier.h, v: 1 },
            { lat: hw, up: tier.y0 + tier.h, v: 1 },
            { lat: hw, up: tier.y0, v: 0 },
          ];
        },
        { uScale: 0.055, vMode: "fixed", closeCaps: true, subStart: tier.subStart, subEnd: tier.subEnd },
      );
      if (wallGeo) group.add(new THREE.Mesh(wallGeo, facadeMat));

      // Projecting sunlit travertine balcony slab
      const slabGeo = buildSweptProfile(
        run,
        (item) => {
          const hw = Math.max(5.0, item.halfSpan + WALL_OUTER_CLEARANCE + flankW - tier.inset + tier.slabOver);
          const yBot = tier.y0 + tier.h - 0.1;
          const yTop = yBot + 0.48;
          return [
            { lat: -hw, up: yBot },
            { lat: -hw, up: yTop },
            { lat: hw, up: yTop },
            { lat: hw, up: yBot },
          ];
        },
        { uScale: 0.08, closeCaps: true, subStart: tier.subStart, subEnd: tier.subEnd },
      );
      if (slabGeo) group.add(new THREE.Mesh(slabGeo, slabMat));

      // Slender dark bronze balcony parapet railing capping the overhang edge
      for (const side of [-1, 1]) {
        const railGeo = buildSweptProfile(
          run,
          (item) => {
            const hw = Math.max(5.0, item.halfSpan + WALL_OUTER_CLEARANCE + flankW - tier.inset + tier.slabOver - 0.12);
            const rIn = side * (hw - 0.16);
            const rOut = side * hw;
            const y0 = tier.y0 + tier.h + 0.36;
            const y1 = y0 + 0.72;
            return side < 0
              ? [
                  { lat: rOut, up: y0 },
                  { lat: rOut, up: y1 },
                  { lat: rIn, up: y1 },
                  { lat: rIn, up: y0 },
                ]
              : [
                  { lat: rIn, up: y0 },
                  { lat: rIn, up: y1 },
                  { lat: rOut, up: y1 },
                  { lat: rOut, up: y0 },
                ];
          },
          { closeCaps: true, subStart: tier.subStart, subEnd: tier.subEnd },
        );
        if (railGeo) group.add(new THREE.Mesh(railGeo, bronzeMat));
      }
    }

    // Terraced rooftop infinity pool & pergola lounge on the top deck
    const topDeckY = deckTop + 14.68;
    const poolGeo = buildSweptProfile(
      run,
      (item) => {
        const pw = Math.min(5.2, Math.max(2.6, item.halfSpan * 0.44));
        return [
          { lat: -pw, up: topDeckY - 0.02 },
          { lat: -pw, up: topDeckY + 0.24 },
          { lat: pw, up: topDeckY + 0.24 },
          { lat: pw, up: topDeckY - 0.02 },
        ];
      },
      { closeCaps: true, subStart: 0.26, subEnd: 0.74 },
    );
    if (poolGeo) group.add(new THREE.Mesh(poolGeo, waterMat));

    // Terracotta coping deck & pergola rafters + slender Mediterranean cypress trees along terraces
    for (const item of sampleRunBySpacing(run, 6.2, 6, 6)) {
      const { s, syaw, halfSpan, centerShift, t } = item;
      const cx = s.position.x + s.right.x * centerShift;
      const cz = s.position.z + s.right.z * centerShift;
      if (t >= 0.26 && t <= 0.74) {
        pergolaList.push({
          x: cx,
          y: s.position.y + topDeckY + 2.55,
          z: cz,
          ry: -syaw,
          sx: halfSpan * 1.15,
          sy: 0.22,
          sz: 0.48,
        });
        for (const side of [-1, 1]) {
          railList.push({
            x: cx + s.right.x * (side * halfSpan * 0.56),
            y: s.position.y + topDeckY + 1.25,
            z: cz + s.right.z * (side * halfSpan * 0.56),
            ry: -syaw,
            sx: 0.28,
            sy: 2.5,
            sz: 0.28,
          });
        }
      }
      if (t >= 0.08 && t <= 0.92) {
        const edgeLat = halfSpan + WALL_OUTER_CLEARANCE + flankW - 3.6;
        for (const side of [-1, 1]) {
          if (hash11(item.idx * 7.3 + side) > 0.48) continue;
          const h = 2.8 + hash11(item.idx * 3.1 + side * 2) * 1.8;
          cypressList.push({
            x: cx + s.right.x * (side * edgeLat),
            y: s.position.y + deckTop + 5.2 + h * 0.5,
            z: cz + s.right.z * (side * edgeLat),
            ry: item.idx * 0.9,
            sx: 0.82,
            sy: h,
            sz: 0.82,
          });
        }
      }
    }

    // Refined octagonal seaside observation belvedere pavilion (offset on the central ridge)
    const mid = run[Math.floor(run.length * 0.5)];
    if (mid) {
      const bx = mid.cx;
      const by = mid.s.position.y + topDeckY;
      const bz = mid.cz;

      const rotunda = new THREE.Group();
      rotunda.position.set(bx, by, bz);

      const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 6.6, 2.2, 8), terracottaMat);
      basePlinth.position.y = 1.1;
      const coreShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.1, 6.4, 8), slabMat);
      coreShaft.position.y = 5.4;
      const obsGlass = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.1, 2.5, 8), glassMat);
      obsGlass.position.y = 9.4;
      const obsDeck = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.2, 0.55, 8), slabMat);
      obsDeck.position.y = 8.15;
      const obsRoof = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 7.6, 1.35, 8), terracottaMat);
      obsRoof.position.y = 11.25;
      const mastWhite = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 6.2, 6), slabMat);
      mastWhite.position.y = 14.8;
      const mastBand = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 1.6, 6), beaconRedMat);
      mastBand.position.y = 16.3;
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), warmTrimMat);
      beacon.position.y = 18.0;

      rotunda.add(basePlinth, coreShaft, obsDeck, obsGlass, obsRoof, mastWhite, mastBand, beacon);
      group.add(rotunda);
    }
  }

  addInstancedCollection(group, unitBox, podiumMat, pilasterList);
  addInstancedCollection(group, unitBox, bronzeMat, railList);
  addInstancedCollection(group, unitBox, terracottaMat, pergolaList);
  addInstancedCollection(group, new THREE.ConeGeometry(1, 1, 7), foliageMat, cypressList);
}

// ---------------------------------------------------------------------------
// 2. Cais do Guindaste: Maritime Container Terminal + Transit Shed + STS Cranes
// ---------------------------------------------------------------------------
function buildPortTerminalTunnel(group, runs) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const steelMaps = createCorrugatedSteelMaps(128);
  const concreteNormal = createArchitecturalNormalMap(64, 2, 2);

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.86,
  });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xd99b18, roughness: 0.58 });
  const steelDarkMat = new THREE.MeshStandardMaterial({ color: 0x2a303a, roughness: 0.52, metalness: 0.58 });
  const handrailMat = new THREE.MeshStandardMaterial({ color: 0x8994a3, roughness: 0.45, metalness: 0.7 });
  const craneMat = new THREE.MeshStandardMaterial({ color: 0xd18e14, roughness: 0.44, metalness: 0.42 });
  const craneTrimMat = new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.5 });
  const roofSkylightMat = new THREE.MeshStandardMaterial({
    color: 0xe8d5a8,
    emissive: 0xffb85c,
    emissiveIntensity: 0.55,
    roughness: 0.34,
  });
  const warehouseWallMat = new THREE.MeshStandardMaterial({
    color: 0x5c6673,
    map: steelMaps.map,
    normalMap: steelMaps.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: steelMaps.roughnessMap,
    roughness: 0.74,
    metalness: 0.34,
  });
  const warehouseRoofMat = new THREE.MeshStandardMaterial({ color: 0x3c4654, roughness: 0.68, metalness: 0.42 });
  const amberLightMat = new THREE.MeshStandardMaterial({
    color: 0xffb347,
    emissive: 0xff9224,
    emissiveIntensity: 1.3,
  });

  // Cohesive muted maritime container palette (no Lego rainbow)
  const containerProps = {
    map: steelMaps.map,
    normalMap: steelMaps.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: steelMaps.roughnessMap,
    roughness: 0.78,
    metalness: 0.25,
  };
  const cRust = [];
  const cNavy = [];
  const cTeal = [];
  const cCharcoal = [];
  const cOchre = [];
  const containerPools = [cRust, cNavy, cTeal, cCharcoal, cOchre];

  const pierList = [];
  const craneSteelList = [];
  const craneCabList = [];
  const cableList = [];
  const lightList = [];
  const railList = [];
  const doorList = [];

  for (const run of runs) {
    const flankW = 8.4;
    const deckTop = 8.6;

    const podiumGeo = buildTunnelPodiumGeometry(run, flankW, deckTop);
    if (podiumGeo) group.add(new THREE.Mesh(podiumGeo, deckMat));
    addPortalHeadwalls(group, run, flankW, deckTop + 0.55, deckMat, hazardMat, 1.4);

    // Steel edge catwalk handrail ribbon along both deck parapets
    for (const side of [-1, 1]) {
      const railGeo = buildSweptProfile(
        run,
        (item) => {
          const edge = item.halfSpan + WALL_OUTER_CLEARANCE + flankW - 0.15;
          const x0 = side * (edge - 0.16);
          const x1 = side * edge;
          return side < 0
            ? [
                { lat: x1, up: deckTop + 0.9 },
                { lat: x1, up: deckTop + 1.15 },
                { lat: x0, up: deckTop + 1.15 },
                { lat: x0, up: deckTop + 0.9 },
              ]
            : [
                { lat: x0, up: deckTop + 0.9 },
                { lat: x0, up: deckTop + 1.15 },
                { lat: x1, up: deckTop + 1.15 },
                { lat: x1, up: deckTop + 0.9 },
              ];
        },
        { closeCaps: true },
      );
      if (railGeo) group.add(new THREE.Mesh(railGeo, handrailMat));
    }

    // Exterior vertical viaduct buttress piers with chamfered upper haunches
    for (const item of sampleRunBySpacing(run, 10.5, 5, 5)) {
      const { s, syaw, halfSpan, centerShift } = item;
      const bot = groundAnchorY(item, 2.0);
      const h = s.position.y + deckTop - bot;
      for (const side of [-1, 1]) {
        const lat = side * (halfSpan + WALL_OUTER_CLEARANCE + flankW + 0.25);
        const px = s.position.x + s.right.x * (centerShift + lat);
        const pz = s.position.z + s.right.z * (centerShift + lat);
        pierList.push({ x: px, y: bot + h * 0.5, z: pz, ry: -syaw, sx: 1.25, sy: h, sz: 1.65 });
        // Handrail vertical stanchion
        railList.push({
          x: s.position.x + s.right.x * (centerShift + side * (halfSpan + WALL_OUTER_CLEARANCE + flankW - 0.22)),
          y: s.position.y + deckTop + 0.52,
          z: s.position.z + s.right.z * (centerShift + side * (halfSpan + WALL_OUTER_CLEARANCE + flankW - 0.22)),
          ry: -syaw,
          sx: 0.14,
          sy: 1.05,
          sz: 0.14,
        });
      }
    }

    // Central pitched-roof corrugated logistics transit shed spanning the middle ~36% of the deck
    const shedWallGeo = buildSweptProfile(
      run,
      (item) => {
        const hw = item.halfSpan + 2.2;
        return [
          { lat: -hw, up: deckTop },
          { lat: -hw, up: deckTop + 6.4 },
          { lat: hw, up: deckTop + 6.4 },
          { lat: hw, up: deckTop },
        ];
      },
      { uScale: 0.08, vMode: "arc", closeCaps: true, subStart: 0.30, subEnd: 0.68 },
    );
    if (shedWallGeo) group.add(new THREE.Mesh(shedWallGeo, warehouseWallMat));

    const shedRoofGeo = buildSweptProfile(
      run,
      (item) => {
        const hw = item.halfSpan + 3.0;
        return [
          { lat: -hw, up: deckTop + 6.2 },
          { lat: -hw, up: deckTop + 6.6 },
          { lat: -2.2, up: deckTop + 8.6 },
          { lat: 2.2, up: deckTop + 8.6 },
          { lat: hw, up: deckTop + 6.6 },
          { lat: hw, up: deckTop + 6.2 },
        ];
      },
      { uScale: 0.09, closeCaps: true, subStart: 0.29, subEnd: 0.69 },
    );
    if (shedRoofGeo) group.add(new THREE.Mesh(shedRoofGeo, warehouseRoofMat));

    // Raised clerestory monitor skylight along the shed ridge
    const monitorGeo = buildSweptProfile(
      run,
      (item) => [
        { lat: -2.0, up: deckTop + 8.5 },
        { lat: -2.0, up: deckTop + 9.65 },
        { lat: 2.0, up: deckTop + 9.65 },
        { lat: 2.0, up: deckTop + 8.5 },
      ],
      { closeCaps: true, subStart: 0.32, subEnd: 0.66 },
    );
    if (monitorGeo) group.add(new THREE.Mesh(monitorGeo, roofSkylightMat));

    // Roll-up steel cargo doors along the shed flanks
    for (const item of sampleRunBySpacing(run, 8.2, 6, 6)) {
      if (item.t < 0.33 || item.t > 0.65) continue;
      for (const side of [-1, 1]) {
        const lat = side * (item.halfSpan + 2.28);
        doorList.push({
          x: item.s.position.x + item.s.right.x * (item.centerShift + lat),
          y: item.s.position.y + deckTop + 2.1,
          z: item.s.position.z + item.s.right.z * (item.centerShift + lat),
          ry: -item.syaw,
          sx: 0.16,
          sy: 4.1,
          sz: 3.8,
        });
      }
    }

    // Neatly stacked weathered 40ft container yards on open front/back deck bays
    const yardStations = sampleRunBySpacing(run, 12.2, 7.5, 7.5);
    yardStations.forEach((item, idx) => {
      if (item.t >= 0.28 && item.t <= 0.70) return;
      const { s, syaw, halfSpan, centerShift } = item;
      const deckW = halfSpan * 2 + flankW * 2;
      const cols = [-0.36, -0.14, 0.14, 0.36];
      cols.forEach((ratio, colIdx) => {
        const seed = idx * 13.7 + colIdx * 5.3;
        const maxTiers = 1 + Math.floor(hash11(seed) * 3);
        const lat = ratio * deckW;
        for (let tier = 0; tier < maxTiers; tier++) {
          const pool = containerPools[Math.floor(hash11(seed + tier * 2.7) * containerPools.length)];
          pool.push({
            x: s.position.x + s.right.x * (centerShift + lat),
            y: s.position.y + deckTop + 1.38 + tier * 2.76,
            z: s.position.z + s.right.z * (centerShift + lat),
            ry: -syaw,
            sx: 3.2,
            sy: 2.66,
            sz: 10.8,
          });
        }
      });
    });

    // Authentic angled A-frame Ship-to-Shore gantry cranes straddling the terminal
    const craneSpots = [0.22, 0.77];
    for (const frac of craneSpots) {
      const idx = Math.min(run.length - 1, Math.max(0, Math.round(frac * (run.length - 1))));
      const item = run[idx];
      const { s, syaw, halfSpan, centerShift } = item;
      const legHalf = halfSpan + flankW * 0.72;
      const baseY = s.position.y + deckTop;
      const apexY = baseY + 18.8;
      const cx = s.position.x + s.right.x * centerShift;
      const cz = s.position.z + s.right.z * centerShift;

      // Angled twin A-frame legs on each side (fore/aft splayed 5.2m apart at deck)
      for (const side of [-1, 1]) {
        const lx = cx + s.right.x * (side * legHalf);
        const lz = cz + s.right.z * (side * legHalf);
        for (const fore of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 20.2, 0.95), craneMat);
          leg.position.set(
            lx + s.tangent.x * (fore * 2.6),
            baseY + 9.4,
            lz + s.tangent.z * (fore * 2.6),
          );
          leg.rotation.order = "YXZ";
          leg.rotation.y = -syaw;
          leg.rotation.x = fore * 0.25;
          group.add(leg);
        }
        // Horizontal lower tie-beam between A-frame feet
        craneSteelList.push({ x: lx, y: baseY + 6.4, z: lz, ry: -syaw, sx: 1.0, sy: 0.72, sz: 8.6 });
        // Aviation warning light at each leg apex
        lightList.push({ x: lx, y: apexY + 5.8, z: lz, ry: -syaw, sx: 0.52, sy: 0.52, sz: 0.52 });
        // Upper apex tower mast for forestay cables
        craneSteelList.push({ x: lx, y: apexY + 2.8, z: lz, ry: -syaw, sx: 0.82, sy: 5.8, sz: 0.82 });
      }

      // Cross-girders spanning over the cargo terminal
      const spanW = legHalf * 2 + 2.4;
      craneSteelList.push({ x: cx, y: apexY - 1.2, z: cz, ry: -syaw, sx: spanW, sy: 1.35, sz: 2.2 });
      // Cantilevered harbor boom projecting outward (+17m over water side)
      const boomLen = spanW + 17.5;
      const boomShift = 8.5;
      craneSteelList.push({
        x: cx + s.right.x * boomShift,
        y: apexY - 5.2,
        z: cz + s.right.z * boomShift,
        ry: -syaw,
        sx: boomLen,
        sy: 1.15,
        sz: 1.85,
      });
      // Machinery house cabin & suspended trolley operator cab
      craneCabList.push({
        x: cx - s.right.x * (legHalf * 0.2),
        y: apexY + 0.55,
        z: cz - s.right.z * (legHalf * 0.2),
        ry: -syaw,
        sx: 7.4,
        sy: 2.6,
        sz: 3.4,
      });
      craneCabList.push({
        x: cx + s.right.x * (legHalf * 0.85),
        y: apexY - 7.1,
        z: cz + s.right.z * (legHalf * 0.85),
        ry: -syaw,
        sx: 2.2,
        sy: 1.9,
        sz: 1.9,
      });

      // Diagonal forestay tension cables from upper apex mast down to the cantilevered boom
      const stayPairs = [
        { from: -legHalf, to: -legHalf - 2.5 },
        { from: legHalf, to: legHalf + 15.8 },
        { from: legHalf, to: legHalf + 8.5 },
      ];
      for (const pair of stayPairs) {
        const ax = cx + s.right.x * pair.from;
        const ay = apexY + 5.2;
        const az = cz + s.right.z * pair.from;
        const bx = cx + s.right.x * pair.to;
        const by = apexY - 4.7;
        const bz = cz + s.right.z * pair.to;
        const len = Math.hypot(bx - ax, by - ay, bz - az);
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, len, 5), steelDarkMat);
        cable.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
        cable.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(bx - ax, by - ay, bz - az).normalize(),
        );
        group.add(cable);
        cableList.push(cable); // tracked solely for clarity
      }
    }
  }
  void cableList;

  addInstancedCollection(group, unitBox, deckMat, pierList);
  addInstancedCollection(group, unitBox, handrailMat, railList);
  addInstancedCollection(group, unitBox, steelDarkMat, doorList);
  addInstancedCollection(group, unitBox, craneMat, craneSteelList);
  addInstancedCollection(group, unitBox, craneTrimMat, craneCabList);
  addInstancedCollection(group, unitBox, amberLightMat, lightList);

  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x8c322b, ...containerProps }), cRust);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x243e54, ...containerProps }), cNavy);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x2e5556, ...containerProps }), cTeal);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0x2f353d, ...containerProps }), cCharcoal);
  addInstancedCollection(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xa87826, ...containerProps }), cOchre);
}

// ---------------------------------------------------------------------------
// 3. Salinas: Sculpted Continuous Stratified Desert Sandstone Mesa Loft
// ---------------------------------------------------------------------------
function buildDesertMesaTunnel(group, runs) {
  const rockMaps = createStratifiedRockMaps(128);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: rockMaps.map,
    normalMap: rockMaps.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: rockMaps.roughnessMap,
    roughness: 0.96,
    metalness: 0.02,
    flatShading: true,
  });
  const portalRockMat = new THREE.MeshStandardMaterial({ color: 0x6e4128, roughness: 0.95 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd0d4dc, roughness: 0.42, metalness: 0.55 });
  const solarMat = new THREE.MeshStandardMaterial({ color: 0x1b3052, roughness: 0.22, metalness: 0.68 });
  const bunkerMat = new THREE.MeshStandardMaterial({ color: 0x8a745f, roughness: 0.88 });

  // Vertex color helper for warm sedimentary sandstone strata
  const mesaColor = (hNorm, distNorm, noise) => {
    const band = Math.sin(hNorm * Math.PI * 5.2 + noise * 0.9) * 0.5 + 0.5;
    // Deep iron-oxide base -> terracotta -> sunlit ochre-buff caprock
    let r = 0.44 + hNorm * 0.36 + band * 0.08;
    let g = 0.24 + hNorm * 0.28 + band * 0.06;
    let b = 0.14 + hNorm * 0.17 + band * 0.04;
    // Subtle dark AO crevice darkening near base & flanks
    const ao = 0.76 + 0.24 * Math.min(1, hNorm * 2.2) * (1 - 0.15 * distNorm);
    return [r * ao, g * ao, b * ao];
  };

  for (const run of runs) {
    // Low grounded concrete tunnel collar so portal frames cleanly into the cliff face
    addPortalHeadwalls(group, run, 2.2, 7.6, portalRockMat, null, 1.3);

    const profilePts = 13;
    const mesaGeo = buildSweptProfile(
      run,
      (item) => {
        const t = item.t;
        const dist = item.dist;
        // Soft natural longitudinal arch: taller mesa center, sloping slightly at portal ends
        const dome = Math.sin(t * Math.PI);
        const ridgeWave =
          Math.sin(dist * 0.085) * 1.9 +
          Math.cos(dist * 0.17 + 1.1) * 1.1;
        const peakH = 12.2 + dome * 9.5 + ridgeWave * (0.45 + 0.55 * dome);
        const apronW = item.halfSpan + 24.5 + Math.sin(dist * 0.07) * 3.2;
        const bot = groundAnchorY(item, 2.4);

        const pts = [];
        for (let p = 0; p < profilePts; p++) {
          const u = p / (profilePts - 1); // 0 = far left, 0.5 = center peak, 1 = far right
          const sym = u * 2 - 1; // -1 .. +1
          const absSym = Math.abs(sym);
          // Flat-topped terraced canyon mesa silhouette (steep cliff faces + flat cap + broad talus scree)
          let shape = 0;
          if (absSym < 0.28) {
            shape = 1.0 - absSym * 0.12;
          } else if (absSym < 0.48) {
            const k = (absSym - 0.28) / 0.2;
            shape = 0.96 - k * 0.22; // upper cliff step
          } else if (absSym < 0.62) {
            const k = (absSym - 0.48) / 0.14;
            shape = 0.74 - k * 0.16; // mid sandstone bench
          } else if (absSym < 0.78) {
            const k = (absSym - 0.62) / 0.16;
            shape = 0.58 - k * 0.28; // lower steep cliff
          } else {
            const k = (absSym - 0.78) / 0.22;
            shape = 0.30 * (1 - k); // broad desert talus slope to ground
          }
          const jitter = (hash11(item.idx * 5.7 + p * 11.3) - 0.5) * (absSym < 0.85 && absSym > 0.1 ? 1.55 : 0.4);
          let lat = sym * apronW + jitter * 0.65;
          let up = bot + (peakH + item.s.position.y - bot) * Math.max(0, shape) + jitter * 0.55;
          // Ensure the interior tunnel vault is never pierced
          const minLatKeep = item.halfSpan + WALL_OUTER_CLEARANCE + 0.6;
          if (Math.abs(lat) < minLatKeep && up < item.s.position.y + TUNNEL_CROWN_CLEARANCE + 0.6) {
            up = item.s.position.y + TUNNEL_CROWN_CLEARANCE + 0.65;
          }
          // Snap outer skirt strictly down into the terrain
          if (p === 0 || p === profilePts - 1) {
            up = bot;
            lat = Math.sign(sym) * apronW;
          }
          const hNorm = Math.max(0, Math.min(1, (up - bot) / Math.max(1, peakH + item.s.position.y - bot)));
          pts.push({
            lat,
            up,
            worldY: true,
            u: dist * 0.045,
            v: u * 2.2,
            color: mesaColor(hNorm, absSym, jitter),
          });
        }
        return pts;
      },
      {
        closeCaps: true,
        flatShading: true,
        useVertexColors: true,
        capReturnFn: rockPortalReturn,
      },
    );
    if (mesaGeo) {
      const mesh = new THREE.Mesh(mesaGeo, rockMat);
      group.add(mesh);
    }

    // Scattered grounded talus boulders along both portal shoulders
    const boulderGeo = new THREE.DodecahedronGeometry(1, 0);
    const boulderMat = new THREE.MeshStandardMaterial({
      color: 0x9b5d38,
      normalMap: rockMaps.normalMap,
      roughness: 0.96,
      flatShading: true,
    });
    const boulders = [];
    for (const item of sampleRunBySpacing(run, 10, 0, 0)) {
      const edgeNear = item.t < 0.22 || item.t > 0.78;
      for (const side of [-1, 1]) {
        if (!edgeNear && hash11(item.idx * 4.3 + side) > 0.45) continue;
        const distLat = item.halfSpan + (edgeNear ? 6.5 : 19.5) + hash11(item.idx * 9.1 + side) * 6.5;
        const sx = 1.6 + hash11(item.idx * 2.2 + side) * 2.4;
        const sy = 1.0 + hash11(item.idx * 6.1 + side) * 1.4;
        boulders.push({
          x: item.s.position.x + item.s.right.x * (item.centerShift + side * distLat),
          y: Math.max(-0.2, item.s.position.y * 0.2) + sy * 0.32,
          z: item.s.position.z + item.s.right.z * (item.centerShift + side * distLat),
          ry: hash11(item.idx * 13.3 + side) * Math.PI * 2,
          sx,
          sy,
          sz: sx * (0.8 + hash11(item.idx * 5.1) * 0.45),
        });
      }
    }
    addInstancedCollection(group, boulderGeo, boulderMat, boulders);

    // Grounded desert weather/solar relay station perched on the mesa plateau
    const mid = run[Math.floor(run.length * 0.56)];
    if (mid) {
      const dome = Math.sin(mid.t * Math.PI);
      const ridgeWave = Math.sin(mid.dist * 0.085) * 1.9 + Math.cos(mid.dist * 0.17 + 1.1) * 1.1;
      const topY = mid.s.position.y + 11.8 + dome * 9.2 + ridgeWave * (0.45 + 0.55 * dome);
      const station = new THREE.Group();
      station.position.set(mid.cx, topY, mid.cz);
      station.rotation.y = -mid.syaw;

      const bunker = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.4, 4.2), bunkerMat);
      bunker.position.y = 0.2;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.52, 12.2, 4), steelMat);
      mast.position.set(-1.1, 6.8, 0);
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 0.3, 0.45, 10), steelMat);
      dish.position.set(-0.2, 10.6, 0.5);
      dish.rotation.set(0.45, 0.3, Math.PI * 0.42);
      const solarStand = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.1, 0.25), steelMat);
      solarStand.position.set(1.6, 1.8, 0);
      const solarPanel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 2.0), solarMat);
      solarPanel.position.set(1.6, 2.9, 0);
      solarPanel.rotation.x = 0.42;

      station.add(bunker, mast, dish, solarStand, solarPanel);
      group.add(station);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Serra da Agulha: Alpine Avalanche Gallery & Asymmetric Slate Cliff
// ---------------------------------------------------------------------------
function buildMountainRidgeTunnel(group, runs) {
  const rockMaps = createStratifiedRockMaps(128);
  const concreteNormal = createArchitecturalNormalMap(64, 2, 1);

  const galleryMat = new THREE.MeshStandardMaterial({
    color: 0x5c626d,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.88,
  });
  const copingMat = new THREE.MeshStandardMaterial({ color: 0x383d46, roughness: 0.84 });
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x8792a0, roughness: 0.52, metalness: 0.65 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3828, roughness: 0.92 });
  const pineMats = [
    new THREE.MeshStandardMaterial({ color: 0x203e2c, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0x2a4d34, roughness: 0.86 }),
    new THREE.MeshStandardMaterial({ color: 0x1b3426, roughness: 0.9 }),
  ];
  const cliffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: rockMaps.map,
    normalMap: rockMaps.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: rockMaps.roughnessMap,
    roughness: 0.95,
    metalness: 0.04,
    flatShading: true,
  });

  const ribList = [];
  const fencePostList = [];
  const trunkList = [];
  const pineWhorls = [[], [], []];

  const mountainHeightAt = (item, sym, absSym) => {
    const dome = Math.sin(item.t * Math.PI);
    const wave =
      Math.sin(item.dist * 0.075) * 2.4 +
      Math.cos(item.dist * 0.16 + 0.7) * 1.3;
    // Asymmetric alpine peak: rises sharply on the left (-sym) mountainside, slopes toward valley (+sym)
    const sideBias = sym < 0 ? 1.18 : 0.82;
    const peakH = (12.8 + dome * 12.2 + wave * (0.4 + 0.6 * dome)) * sideBias;
    const slope = Math.pow(Math.max(0, 1 - absSym * 0.94), 0.76);
    const bot = groundAnchorY(item, 2.4);
    const rawH = bot + (peakH + item.s.position.y - bot) * slope;
    return rawH;
  };

  for (const run of runs) {
    // Grounded concrete avalanche-gallery shed base
    const podiumGeo = buildTunnelPodiumGeometry(run, 4.6, 7.6);
    if (podiumGeo) group.add(new THREE.Mesh(podiumGeo, galleryMat));
    addPortalHeadwalls(group, run, 4.6, 8.2, galleryMat, copingMat, 1.5);

    // Angled avalanche-gallery concrete buttress ribs + rockfall catch-fence posts above portals
    for (const item of sampleRunBySpacing(run, 9.0, 3, 3)) {
      const { s, syaw, halfSpan, centerShift } = item;
      const bot = groundAnchorY(item, 1.8);
      const h = s.position.y + 7.9 - bot;
      for (const side of [-1, 1]) {
        const lat = side * (halfSpan + WALL_OUTER_CLEARANCE + 4.8);
        ribList.push({
          x: s.position.x + s.right.x * (centerShift + lat),
          y: bot + h * 0.5,
          z: s.position.z + s.right.z * (centerShift + lat),
          ry: -syaw,
          sx: 1.1,
          sy: h,
          sz: 1.4,
        });
      }
    }

    // Rockfall barrier fence posts crowning the start/end retaining parapets
    for (const edgeIdx of [0, run.length - 1]) {
      const item = run[edgeIdx];
      const dir = edgeIdx === 0 ? -1 : 1;
      for (let k = -3; k <= 3; k++) {
        const lat = k * ((item.halfSpan + 3.0) / 3.2);
        fencePostList.push({
          x: item.s.position.x + item.s.right.x * (item.centerShift + lat) + item.s.tangent.x * (dir * 0.9),
          y: item.s.position.y + 9.2,
          z: item.s.position.z + item.s.right.z * (item.centerShift + lat) + item.s.tangent.z * (dir * 0.9),
          ry: -item.syaw,
          sx: 0.16,
          sy: 2.0,
          sz: 0.16,
        });
      }
    }

    // Continuous sculpted asymmetric alpine slate cliff loft
    const profilePts = 13;
    const cliffGeo = buildSweptProfile(
      run,
      (item) => {
        const apronW = item.halfSpan + 24.0 + Math.cos(item.dist * 0.065) * 3.0;
        const bot = groundAnchorY(item, 2.4);
        const pts = [];
        for (let p = 0; p < profilePts; p++) {
          const u = p / (profilePts - 1);
          const sym = u * 2 - 1;
          const absSym = Math.abs(sym);
          const jitter = (hash11(item.idx * 6.9 + p * 8.7) - 0.5) * (absSym < 0.85 ? 1.8 : 0.35);
          let lat = sym * apronW + jitter * 0.55;
          let up = mountainHeightAt(item, sym, absSym) + jitter * 0.75;
          const minLatKeep = item.halfSpan + WALL_OUTER_CLEARANCE + 0.6;
          if (Math.abs(lat) < minLatKeep && up < item.s.position.y + TUNNEL_CROWN_CLEARANCE + 1.0) {
            up = item.s.position.y + TUNNEL_CROWN_CLEARANCE + 1.05;
          }
          if (p === 0 || p === profilePts - 1) {
            lat = Math.sign(sym) * apronW;
            up = bot;
          }
          const hNorm = Math.max(0, Math.min(1, (up - bot) / 26));
          const moss = hNorm > 0.25 && hNorm < 0.72 && hash11(item.idx * 3.3 + p * 5.1) > 0.36 ? 1 : 0;
          const frost = hNorm > 0.8 ? (hNorm - 0.8) / 0.2 : 0;
          // Wet slate basalt + subtle alpine moss benches + subtle high-crest pale limestone dust
          let r = 0.24 + hNorm * 0.14 + frost * 0.24;
          let g = 0.27 + hNorm * 0.15 + moss * 0.08 + frost * 0.23;
          let b = 0.31 + hNorm * 0.16 - moss * 0.03 + frost * 0.22;
          pts.push({
            lat,
            up,
            worldY: true,
            u: item.dist * 0.05,
            v: u * 2.4,
            color: [r, g, b],
          });
        }
        return pts;
      },
      {
        closeCaps: true,
        flatShading: true,
        useVertexColors: true,
        capReturnFn: rockPortalReturn,
      },
    );
    if (cliffGeo) group.add(new THREE.Mesh(cliffGeo, cliffMat));

    // Natural multi-tier asymmetric conifers planted flush onto the sampled mountain slope
    for (const item of sampleRunBySpacing(run, 6.8, 3.5, 3.5)) {
      const apronW = item.halfSpan + 24.0 + Math.cos(item.dist * 0.065) * 3.0;
      for (let t = 0; t < 4; t++) {
        const seed = item.idx * 17.3 + t * 9.7;
        const sym = (hash11(seed) * 1.5 - 0.75);
        const absSym = Math.abs(sym);
        const lat = sym * apronW;
        const baseY = mountainHeightAt(item, sym, absSym) - 0.85;
        const minSafe = item.s.position.y + TUNNEL_CROWN_CLEARANCE + 1.4;
        if (Math.abs(lat) < item.halfSpan + 3.0 && baseY < minSafe) continue;

        const scale = 0.78 + hash11(seed + 1.9) * 0.72;
        const tx = item.s.position.x + item.s.right.x * (item.centerShift + lat);
        const tz = item.s.position.z + item.s.right.z * (item.centerShift + lat);
        const pool = pineWhorls[Math.floor(hash11(seed + 4.1) * pineWhorls.length)];

        trunkList.push({ x: tx, y: baseY + 1.5 * scale, z: tz, ry: seed, sx: 0.42 * scale, sy: 3.2 * scale, sz: 0.42 * scale });
        // 3 asymmetric overlapping foliage whorls with gentle tapering & yaw rotation
        const tiers = [
          { y: 2.9, r: 2.15, h: 3.4 },
          { y: 4.9, r: 1.65, h: 3.1 },
          { y: 6.7, r: 1.12, h: 2.8 },
        ];
        for (let w = 0; w < tiers.length; w++) {
          const wt = tiers[w];
          pool.push({
            x: tx + (hash11(seed + w * 2.2) - 0.5) * 0.25,
            y: baseY + wt.y * scale,
            z: tz + (hash11(seed + w * 3.7) - 0.5) * 0.25,
            ry: seed + w * 1.05,
            sx: wt.r * scale,
            sy: wt.h * scale,
            sz: wt.r * scale * (0.86 + hash11(seed + w) * 0.24),
          });
        }
      }
    }
  }

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const coneGeo = new THREE.ConeGeometry(1, 1, 7);
  addInstancedCollection(group, unitBox, galleryMat, ribList);
  addInstancedCollection(group, unitBox, fenceMat, fencePostList);
  addInstancedCollection(group, unitBox, trunkMat, trunkList);
  pineWhorls.forEach((list, idx) => addInstancedCollection(group, coneGeo, pineMats[idx], list));
}

// ---------------------------------------------------------------------------
// 5. Autódromo do Carrossel: Modern Motorsport Stadium Grandstand Canopy
// ---------------------------------------------------------------------------
function buildArenaGrandstandTunnel(group, runs) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const seatingMaps = createStadiumSeatingMap(256);
  const concNormal = createArchitecturalNormalMap(64, 2, 1);

  const bowlMat = new THREE.MeshStandardMaterial({
    color: 0x2c303d,
    normalMap: concNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.84,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({ color: 0xebe6db, roughness: 0.56 });
  const seatingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: seatingMaps.map,
    roughnessMap: seatingMaps.roughnessMap,
    roughness: 0.82,
  });
  const loungeGlassMat = new THREE.MeshStandardMaterial({
    color: 0x243447,
    emissive: 0xffc06a,
    emissiveIntensity: 0.42,
    roughness: 0.16,
    metalness: 0.65,
  });
  const mullionMat = new THREE.MeshStandardMaterial({ color: 0x1d222b, roughness: 0.44, metalness: 0.65 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf0ece3, roughness: 0.46, metalness: 0.12 });
  const redTrussMat = new THREE.MeshStandardMaterial({ color: 0xb52424, roughness: 0.42, metalness: 0.3 });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffecc0,
    emissiveIntensity: 1.35,
  });

  const colList = [];
  const mullionList = [];
  const trussList = [];
  const lampList = [];

  for (const run of runs) {
    const flankW = 8.0;
    const deckTop = 8.4;

    const podiumGeo = buildTunnelPodiumGeometry(run, flankW, deckTop);
    if (podiumGeo) group.add(new THREE.Mesh(podiumGeo, bowlMat));
    addPortalHeadwalls(group, run, flankW, deckTop + 0.55, fasciaMat, redTrussMat, 1.6);

    // Swept sloped stadium seating deck textured with tiered crimson/ivory/slate/amber rows
    const seatGeo = buildSweptProfile(
      run,
      (item) => {
        const hwBot = item.halfSpan + flankW - 0.8;
        const hwTop = item.halfSpan + 0.8;
        return [
          { lat: -hwBot, up: deckTop, v: 0 },
          { lat: -hwTop, up: deckTop + 6.2, v: 1 },
          { lat: hwTop, up: deckTop + 6.2, v: 1 },
          { lat: hwBot, up: deckTop, v: 0 },
        ];
      },
      { uScale: 0.045, vMode: "fixed", closeCaps: true },
    );
    if (seatGeo) group.add(new THREE.Mesh(seatGeo, seatingMat));

    // Recessed VIP Paddock Club glass hospitality suite crowning the seating tiers
    const loungeGeo = buildSweptProfile(
      run,
      (item) => {
        const hw = item.halfSpan + 0.6;
        return [
          { lat: -hw, up: deckTop + 6.2 },
          { lat: -hw, up: deckTop + 9.4 },
          { lat: hw, up: deckTop + 9.4 },
          { lat: hw, up: deckTop + 6.2 },
        ];
      },
      { closeCaps: true },
    );
    if (loungeGeo) group.add(new THREE.Mesh(loungeGeo, loungeGlassMat));

    // Crisp horizontal brise-soleil sun louver above the VIP glass
    const louverGeo = buildSweptProfile(
      run,
      (item) => {
        const hw = item.halfSpan + 2.2;
        return [
          { lat: -hw, up: deckTop + 9.3 },
          { lat: -hw, up: deckTop + 9.85 },
          { lat: hw, up: deckTop + 9.85 },
          { lat: hw, up: deckTop + 9.3 },
        ];
      },
      { closeCaps: true },
    );
    if (louverGeo) group.add(new THREE.Mesh(louverGeo, fasciaMat));

    // Swept curved aerodynamic cantilevered stadium roof canopy (smooth airfoil arc)
    const roofGeo = buildSweptProfile(
      run,
      (item) => {
        const hw = item.halfSpan + flankW + 3.8;
        const pts = [];
        const segs = 10;
        // Top airfoil curve (left -> right)
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const sym = u * 2 - 1;
          const arch = (1 - sym * sym) * 2.4;
          pts.push({ lat: sym * hw, up: deckTop + 12.1 + arch });
        }
        // Bottom soffit return (right -> left) and close loop
        for (let i = segs; i >= 0; i--) {
          const u = i / segs;
          const sym = u * 2 - 1;
          const arch = (1 - sym * sym) * 1.95;
          pts.push({ lat: sym * hw, up: deckTop + 11.25 + arch });
        }
        pts.push(pts[0]);
        return pts;
      },
      {
        uScale: 0.08,
        closeCaps: true,
      },
    );
    if (roofGeo) group.add(new THREE.Mesh(roofGeo, canopyMat));

    // Raked structural concrete columns, VIP curtain-wall mullions, curved racing-red roof arches & angled floodlights
    for (const item of sampleRunBySpacing(run, 8.8, 3, 3)) {
      const { s, syaw, halfSpan, centerShift, t } = item;
      const deckW = halfSpan + flankW;
      const bot = groundAnchorY(item, 2.0);
      const colTop = s.position.y + deckTop + 11.9;
      const colH = colTop - bot;

      for (const side of [-1, 1]) {
        // Flared outer structural concrete raker column
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.92, colH, 1.05), fasciaMat);
        col.position.set(
          s.position.x + s.right.x * (centerShift + side * (deckW + 0.55)),
          bot + colH * 0.5,
          s.position.z + s.right.z * (centerShift + side * (deckW + 0.55)),
        );
        col.rotation.order = "YXZ";
        col.rotation.y = -syaw;
        col.rotation.z = side * -0.09;
        group.add(col);

        // Dark anodized vertical curtain-wall mullions framing the VIP glass lounge
        mullionList.push({
          x: s.position.x + s.right.x * (centerShift + side * (halfSpan + 0.72)),
          y: s.position.y + deckTop + 7.8,
          z: s.position.z + s.right.z * (centerShift + side * (halfSpan + 0.72)),
          ry: -syaw,
          sx: 0.24,
          sy: 3.3,
          sz: 0.28,
        });
      }

      // Segmented racing-red structural arch rib hugging the curved roof canopy
      const roofHw = deckW + 3.8;
      const ribSegs = 6;
      for (let r = 0; r < ribSegs; r++) {
        const s0 = (r / ribSegs) * 2 - 1;
        const s1 = ((r + 1) / ribSegs) * 2 - 1;
        const x0 = s0 * roofHw;
        const x1 = s1 * roofHw;
        const y0 = (1 - s0 * s0) * 2.4;
        const y1 = (1 - s1 * s1) * 2.4;
        const xm = (x0 + x1) * 0.5;
        const ym = (y0 + y1) * 0.5;
        const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.25;
        const slopeAng = Math.atan2(y1 - y0, x1 - x0);
        trussList.push({
          x: item.cx + s.right.x * xm,
          y: s.position.y + deckTop + 12.25 + ym,
          z: item.cz + s.right.z * xm,
          ry: -syaw,
          rz: slopeAng,
          sx: segLen,
          sy: 0.68,
          sz: 0.92,
        });
      }

      // Angled parabolic stadium floodlight pylons leaning gracefully inward toward the track
      if (t > 0.12 && t < 0.88 && item.idx % 2 === 0) {
        for (const side of [-1, 1]) {
          const pylonX = s.position.x + s.right.x * (centerShift + side * (deckW + 2.4));
          const pylonZ = s.position.z + s.right.z * (centerShift + side * (deckW + 2.4));
          const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.68, 9.6, 0.72), redTrussMat);
          pylon.position.set(pylonX, s.position.y + deckTop + 16.5, pylonZ);
          pylon.rotation.order = "YXZ";
          pylon.rotation.y = -syaw;
          pylon.rotation.z = side * 0.22;
          group.add(pylon);

          // Multi-lamp LED bank angled downward toward the arena circuit
          lampList.push({
            x: pylonX - s.right.x * (side * 1.1),
            y: s.position.y + deckTop + 21.0,
            z: pylonZ - s.right.z * (side * 1.1),
            ry: -syaw,
            rz: side * -0.42,
            sx: 3.2,
            sy: 1.35,
            sz: 0.65,
          });
        }
      }
    }
  }

  void colList;
  addInstancedCollection(group, unitBox, mullionMat, mullionList);
  addInstancedCollection(group, unitBox, redTrussMat, trussList);
  addInstancedCollection(group, unitBox, lampHeadMat, lampList);
}

/**
 * Adds a unique, continuous swept architectural or geological superstructure
 * atop each circuit's tunnel section (zero slice z-fighting or sawtooth corners).
 */
export function addTunnelOverbuildings(group, track) {
  const runs = collectTunnelRuns(track);
  if (runs.length === 0) return;
  switch (track.id) {
    case "port-meridian":
      buildPortTerminalTunnel(group, runs);
      break;
    case "hyperion-flats":
      buildDesertMesaTunnel(group, runs);
      break;
    case "serra-apice":
      buildMountainRidgeTunnel(group, runs);
      break;
    case "helios-arena":
      buildArenaGrandstandTunnel(group, runs);
      break;
    case "aurora-prototype":
    default:
      buildCoastalHotelTunnel(group, runs);
      break;
  }
}
