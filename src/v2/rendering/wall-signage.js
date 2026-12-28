import * as THREE from "three";
import { TRACK_ADS } from "../config/track-ads.js";

// [lap progress, side, sign, panel widths in metres], in driving order.
const layouts = {
  "aurora-prototype": {
    signs: {
      circuit: ["PONTE DO POENTE", "#20443e", "#f5ecd9", "venue"],
      bridge: ["VÃO CENTRAL", "#ede5d2", "#233a35", "location"],
      tunnel: ["TÚNEL DO PORTO", "#e7dfc6", "#293b36", "location"],
    },
    zones: [
      [0.013, 1, "circuit", [23, 14]],
      [0.055, -1, "LUME", [14, 11, 14]],
      [0.17, 1, "MARÉ 26", [12, 18, 12]],
      [0.29, -1, "MARÉ 26", [19, 13, 16]],
      [0.38, 1, "bridge", [11]],
      [0.48, -1, "bridge", [11]],
      [0.58, 1, "VÉRTICE", [14, 18, 14]],
      [0.695, -1, "tunnel", [13]],
      [0.83, 1, "LUME", [12, 12, 19]],
      [0.945, -1, "circuit", [22, 15]],
    ],
  },
  "port-meridian": {
    signs: {
      circuit: ["CAIS DO GUINDASTE", "#29464d", "#edf0dd", "venue"],
      docks: ["DOCA 02", "#eab549", "#292a26", "location"],
      viaduct: ["VIADUTO DO CAIS", "#dedbca", "#243d43", "location"],
      service: ["ACESSO DE SERVIÇO", "#1d353b", "#f1ca79", "location"],
    },
    zones: [
      [0.012, -1, "circuit", [24, 15, 14]],
      [0.055, 1, "docks", [10, 10]],
      [0.16, -1, "MARÉ 26", [17, 12, 15]],
      [0.25, 1, "service", [12]],
      [0.32, -1, "viaduct", [13]],
      [0.55, 1, "LUME", [14, 17, 13]],
      [0.66, -1, "docks", [12]],
      [0.81, 1, "MARÉ 26", [17, 10, 16]],
      [0.94, 1, "circuit", [20, 12]],
    ],
  },
  "hyperion-flats": {
    signs: {
      circuit: ["SALINAS", "#f0e4ca", "#553925", "venue"],
      straight: ["RETA DO SAL", "#78533c", "#fff3db", "location"],
      return: ["RETORNO", "#efe4ca", "#513824", "location"],
    },
    zones: [
      [0.012, -1, "circuit", [26, 18]],
      [0.05, 1, "SOLARIS", [22, 18, 22, 18]],
      [0.15, -1, "straight", [14]],
      [0.223, 1, "VÉRTICE", [20, 16, 20]],
      [0.32, -1, "straight", [15]],
      [0.58, -1, "SOLARIS", [19, 22, 19]],
      [0.69, 1, "return", [13]],
      [0.83, -1, "LUME", [18, 13, 18]],
      [0.932, 1, "circuit", [24, 16]],
    ],
  },
  "serra-apice": {
    signs: {
      circuit: ["SERRA DA AGULHA", "#35483c", "#f4efdc", "venue"],
      climb: ["SUBIDA DA SERRA", "#e2e6d8", "#293d33", "location"],
      summit: ["CUME", "#e2e6d8", "#293d33", "location"],
      descent: ["DESCIDA DA AGULHA", "#e2e6d8", "#293d33", "location"],
    },
    zones: [
      [0.014, 1, "circuit", [18, 14]],
      [0.07, -1, "climb", [13]],
      [0.19, 1, "VÉRTICE", [11, 13, 11]],
      [0.33, -1, "summit", [8]],
      [0.51, 1, "summit", [9]],
      [0.63, -1, "descent", [13]],
      [0.81, -1, "VÉRTICE", [12, 11, 14]],
      [0.91, 1, "LUME", [13, 10]],
      [0.954, -1, "circuit", [17, 11]],
    ],
  },
  "helios-arena": {
    signs: {
      circuit: ["AUTÓDROMO DO CARROSSEL", "#272b47", "#f3e9d0", "venue"],
      banking: ["CARROSSEL", "#353b61", "#eee9dc", "location"],
      straight: ["RETA DA ARENA", "#e3e5ec", "#292d47", "location"],
    },
    zones: [
      [0.012, 1, "circuit", [26, 21, 17]],
      [0.06, -1, "SOLARIS", [17, 14, 17]],
      [0.15, 1, "straight", [14, 12]],
      [0.26, -1, "VÉRTICE", [18, 15, 18]],
      [0.33, 1, "banking", [13]],
      [0.515, -1, "banking", [15]],
      [0.6, 1, "LUME", [14, 19, 14]],
      [0.84, -1, "SOLARIS", [19, 14, 19]],
      [0.921, 1, "circuit", [23, 18, 16]],
    ],
  },
};

const columns = 2;
const tileW = 512;
const tileH = 96;
const padding = 4;

function drawSign(ctx, x, y, text, bg, fg, style, accent) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, tileW, tileH);
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  if (style === "venue") {
    ctx.fillRect(20, 17, 4, 62);
    ctx.font = "bold 51px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(text, tileW / 2, 49, 335);
  } else if (style === "location") {
    ctx.lineWidth = 2;
    ctx.strokeStyle = fg;
    ctx.strokeRect(15, 12, tileW - 30, tileH - 24);
    ctx.font = "bold 43px monospace";
    ctx.textAlign = "center";
    ctx.fillText(text, tileW / 2, 49, 285);
  } else {
    ctx.font = style === "LUME" ? "bold 57px Georgia, serif" : "italic bold 57px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(text, tileW / 2, 46, 150);
    ctx.fillStyle = accent;
    ctx.fillRect(23, 79, tileW - 46, 4);
  }
  ctx.restore();
}

export function createWallSignage(track, anisotropy, sampleWallPoint) {
  const layout = layouts[track.id];
  if (!layout) return null;

  const signs = { ...layout.signs };
  for (const ad of TRACK_ADS) {
    if (ad.trackId === "*") {
      signs[ad.label] = [ad.label, ad.background, ad.foreground, ad.label, ad.accent];
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = columns * tileW;
  canvas.height = Math.ceil(Object.keys(signs).length / columns) * tileH;
  const ctx = canvas.getContext("2d");
  const tiles = {};
  Object.entries(signs).forEach(([id, sign], index) => {
    const x = (index % columns) * tileW;
    const y = Math.floor(index / columns) * tileH;
    drawSign(ctx, x, y, ...sign);
    tiles[id] = {
      left: (x + padding) / canvas.width,
      right: (x + tileW - padding) / canvas.width,
      bottom: 1 - (y + tileH - padding) / canvas.height,
      top: 1 - (y + padding) / canvas.height,
    };
  });

  const positions = [];
  const uvs = [];
  const indices = [];
  const samples = track.samples;
  const step = samples[1].s - samples[0].s;
  for (const [progress, side, id, widths] of layout.zones) {
    let start = track.length * progress;
    const tile = tiles[id];
    const venue = signs[id][3] === "venue";
    for (const width of widths) {
      const end = start + width;
      const first = Math.floor(start / step);
      const last = Math.ceil(end / step);
      const isOpen =
        last < samples.length &&
        samples.slice(first, last + 1).every(({ surface }) => surface !== "tunnel");
      if (isOpen) {
        const base = positions.length / 3;
        for (let i = first; i <= last; i++) {
          const distance = THREE.MathUtils.clamp(i * step, start, end);
          const fraction = (distance - start) / width;
          // Each face reads left to right when viewed from the racing surface.
          const u = THREE.MathUtils.lerp(tile.left, tile.right, side < 0 ? fraction : 1 - fraction);
          positions.push(...sampleWallPoint(distance, side, venue ? 0.18 : 0.28));
          positions.push(...sampleWallPoint(distance, side, venue ? 0.99 : 0.88));
          uvs.push(u, tile.bottom, u, tile.top);
          if (i < last) {
            const b = base + (i - first) * 2;
            if (side < 0) indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
            else indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          }
        }
      }
      start = end + (venue ? 2.5 : 1.2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "Wall signage";
  return mesh;
}
