import * as THREE from "three";

/**
 * Generates a linear tangent-space normal map from a square scalar height array (0..1)
 * using a wrapped 3x3 Sobel filter. Lightweight & mobile-friendly (runs once on load).
 */
export function buildNormalMapFromHeight(
  heightData,
  size,
  {
    strength = 1.6,
    wrapX = true,
    wrapY = true,
    repeatX = 1,
    repeatY = 1,
    anisotropy = 4,
  } = {},
) {
  const rgba = new Uint8Array(size * size * 4);
  const sample = (x, y) => {
    const ix = wrapX
      ? ((x % size) + size) % size
      : Math.max(0, Math.min(size - 1, x));
    const iy = wrapY
      ? ((y % size) + size) % size
      : Math.max(0, Math.min(size - 1, y));
    return heightData[iy * size + ix];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      rgba[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      rgba[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      rgba[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = wrapX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrapY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deterministic fast PRNG for reproducible procedural textures across runs.
 */
export function makeSeededRandom(seedInit) {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/**
 * Tileable diagonal twill carbon-fiber normal map (shared across cars).
 */
export function createCarbonNormalMap(size = 64) {
  const height = new Float32Array(size * size);
  const step = 8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = x % step;
      const gy = y % step;
      const cell = (Math.floor(x / step) + Math.floor(y / step)) & 1;
      const waveA = Math.sin((gx / step) * Math.PI);
      const waveB = Math.sin((gy / step) * Math.PI);
      height[y * size + x] = cell === 0 ? 0.35 + waveA * 0.55 : 0.25 + waveB * 0.5;
    }
  }
  return buildNormalMapFromHeight(height, size, {
    strength: 1.35,
    repeatX: 8,
    repeatY: 8,
    anisotropy: 4,
  });
}

/**
 * Subtle motorsport slick tire rubber & micro-seam normal map (shared across cars).
 */
export function createTireNormalMap(size = 64) {
  const height = new Float32Array(size * size);
  const rand = makeSeededRandom(9001);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Circumferential faint mold lines + fine rubber grain
      const seam = x % 32 === 0 ? -0.18 : 0;
      const rib = Math.sin((x / size) * Math.PI * 10) * 0.08;
      height[y * size + x] = 0.5 + rib + seam + (rand() - 0.5) * 0.16;
    }
  }
  return buildNormalMapFromHeight(height, size, {
    strength: 0.9,
    repeatX: 1,
    repeatY: 4,
    anisotropy: 2,
  });
}

/**
 * Tileable ocean wave normal map for sunset bay glitter & gentle motion.
 */
export function createWaterNormalMap(size = 128) {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      // Layered wrapped sine ripples avoid visible grid seams
      const w1 = Math.sin(u * 2 + v * 1) * 0.34;
      const w2 = Math.cos(u * 3 - v * 2 + 0.7) * 0.24;
      const w3 = Math.sin(u * 5 + v * 4 + 1.9) * 0.16;
      const w4 = Math.cos(u * 7 - v * 5 + 0.3) * 0.11;
      const w5 = Math.sin(u * 11 + v * 3 + 2.4) * 0.07;
      height[y * size + x] = 0.5 + (w1 + w2 + w3 + w4 + w5) * 0.5;
    }
  }
  return buildNormalMapFromHeight(height, size, {
    strength: 1.5,
    repeatX: 34,
    repeatY: 34,
    anisotropy: 4,
  });
}

/**
 * Organic low-frequency terrain normal map (shared for grass/sand).
 */
export function createTerrainNormalMap(size = 128) {
  const height = new Float32Array(size * size);
  const rand = makeSeededRandom(4217);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const macro =
        Math.sin(u * 2 + 0.5) * Math.cos(v * 2 - 0.3) * 0.25 +
        Math.sin(u * 4 - v * 3) * 0.14;
      height[y * size + x] = 0.5 + macro + (rand() - 0.5) * 0.26;
    }
  }
  return buildNormalMapFromHeight(height, size, {
    strength: 1.15,
    repeatX: 22,
    repeatY: 22,
    anisotropy: 4,
  });
}

/**
 * Clean zero-noise geometric normal map for modular industrial panels
 * (gantry, pit complex, grandstands, control tower). Shared & tiny (64x64).
 */
export function createArchitecturalNormalMap(size = 64, repeatX = 2, repeatY = 1) {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const jointY = y % 16 === 0;
    const trim = y >= 7 && y <= 10;
    for (let x = 0; x < size; x++) {
      const jointX = x % 16 === 0;
      let h = 0.56;
      if (jointX || jointY) h = 0.14;
      else if (trim) h = 0.78;
      height[y * size + x] = h;
    }
  }
  return buildNormalMapFromHeight(height, size, {
    strength: 1.5,
    wrapX: true,
    wrapY: false,
    repeatX,
    repeatY,
    anisotropy: 2,
  });
}

/**
 * Ribbed concrete tunnel texture + clean zero-noise normal map with RRT4 warm grime & corner AO.
 */
export function createTunnelMaps() {
  const w = 256;
  const h = 256;
  const albedo = document.createElement("canvas");
  albedo.width = w;
  albedo.height = h;
  const ctx = albedo.getContext("2d");

  const rand = makeSeededRandom(7331);

  ctx.fillStyle = "#262832";
  ctx.fillRect(0, 0, w, h);

  // Concrete horizontal panel bands & ribbed vertical expansion joints
  for (let y = 0; y < h; y++) {
    const vNorm = y / h;
    const panelJointY = y % 64 < 3;
    const isDado = vNorm < 0.26 || vNorm > 0.74;
    const isStripe = (vNorm > 0.18 && vNorm < 0.205) || (vNorm > 0.795 && vNorm < 0.82);

    if (isStripe) {
      ctx.fillStyle = "#d98236";
      ctx.fillRect(0, y, w, 1);
    } else if (isDado) {
      ctx.fillStyle = "#343744";
      ctx.fillRect(0, y, w, 1);
    }
    if (panelJointY) {
      ctx.fillStyle = "#121319";
      ctx.fillRect(0, y, w, 1);
    }
  }

  for (let x = 0; x < w; x += 64) {
    ctx.fillStyle = "rgba(14, 15, 22, 0.78)";
    ctx.fillRect(x, 0, 3, h);
    ctx.fillStyle = "rgba(255, 214, 158, 0.06)";
    ctx.fillRect(x + 3, 0, 2, h);
  }
  for (let x = 0; x < w; x += 16) {
    ctx.fillStyle = "rgba(10, 12, 18, 0.22)";
    ctx.fillRect(x, 0, 2, h);
  }

  // Subtle grime & mineral speckle (albedo only — keeps normal map razor clean)
  for (let i = 0; i < 2200; i++) {
    const shade = 24 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 8}, 0.26)`;
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }

  // Baked Ambient Occlusion darkening at tunnel feet & arch knees
  const aoBot = ctx.createLinearGradient(0, 0, 0, 48);
  aoBot.addColorStop(0, "rgba(8, 9, 14, 0.78)");
  aoBot.addColorStop(1, "rgba(8, 9, 14, 0)");
  ctx.fillStyle = aoBot;
  ctx.fillRect(0, 0, w, 48);

  const aoTop = ctx.createLinearGradient(0, h, 0, h - 48);
  aoTop.addColorStop(0, "rgba(8, 9, 14, 0.78)");
  aoTop.addColorStop(1, "rgba(8, 9, 14, 0)");
  ctx.fillStyle = aoTop;
  ctx.fillRect(0, h - 48, w, 48);

  // Subtle ceiling grime strip
  const aoCeil = ctx.createLinearGradient(0, h * 0.4, 0, h * 0.6);
  aoCeil.addColorStop(0, "rgba(10, 11, 16, 0)");
  aoCeil.addColorStop(0.5, "rgba(10, 11, 16, 0.35)");
  aoCeil.addColorStop(1, "rgba(10, 11, 16, 0)");
  ctx.fillStyle = aoCeil;
  ctx.fillRect(0, h * 0.4, w, h * 0.2);

  // Compact 128x128 zero-noise geometric normal map matching concrete ribs & seams
  const nSize = 128;
  const nHeight = new Float32Array(nSize * nSize);
  const rCanvas = document.createElement("canvas");
  rCanvas.width = nSize;
  rCanvas.height = nSize;
  const rCtx = rCanvas.getContext("2d");
  for (let y = 0; y < nSize; y++) {
    const vNorm = y / nSize;
    const jointY = y % 32 < 2;
    const isDado = vNorm < 0.26 || vNorm > 0.74;
    // Painted dado walls are smoother (0.48), raw concrete vault is rougher (0.90), seams damp (0.64)
    const baseR = jointY ? 162 : isDado ? 124 : 228;
    rCtx.fillStyle = `rgb(${baseR},${baseR},${baseR})`;
    rCtx.fillRect(0, y, nSize, 1);
    for (let x = 0; x < nSize; x++) {
      const jointX = x % 32 < 2;
      const rib = x % 8 === 0 ? -0.16 : 0.04;
      let val = 0.54 + rib + (isDado ? 0.08 : 0);
      if (jointX || jointY) val = 0.12;
      nHeight[y * nSize + x] = val;
    }
  }
  rCtx.fillStyle = "rgb(160,160,160)";
  for (let x = 0; x < nSize; x += 32) {
    rCtx.fillRect(x, 0, 2, nSize);
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = 2;

  const normalMap = buildNormalMapFromHeight(nHeight, nSize, {
    strength: 1.7,
    wrapX: true,
    wrapY: false,
    anisotropy: 2,
  });

  return { map, normalMap, roughnessMap };
}

/**
 * Tileable corrugated shipping-container steel PBR set (albedo AO, normal, roughness).
 * Eliminates flat "Lego block" appearance on port terminal & tunnel cargo stacks.
 */
export function createCorrugatedSteelMaps(size = 128) {
  const albedo = document.createElement("canvas");
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext("2d");

  const rough = document.createElement("canvas");
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext("2d");

  const height = new Float32Array(size * size);
  const rand = makeSeededRandom(3109);

  for (let x = 0; x < size; x++) {
    const wave = Math.sin((x / 8) * Math.PI * 2);
    const isFrameEdge = x < 6 || x >= size - 6;
    const hVal = isFrameEdge ? 0.78 : 0.5 + wave * 0.34;
    const shade = Math.round(isFrameEdge ? 205 : 212 + wave * 28);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(x, 0, 1, size);

    const rVal = Math.round(isFrameEdge ? 148 : 165 - wave * 18);
    rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.fillRect(x, 0, 1, size);

    for (let y = 0; y < size; y++) {
      const frameY = y < 6 || y >= size - 6;
      height[y * size + x] = frameY ? 0.8 : hVal;
    }
  }

  // Painted structural steel corner frames + subtle vertical weathering grime
  const grimeBot = ctx.createLinearGradient(0, size, 0, size - 28);
  grimeBot.addColorStop(0, "rgba(28, 26, 24, 0.42)");
  grimeBot.addColorStop(1, "rgba(28, 26, 24, 0)");
  ctx.fillStyle = grimeBot;
  ctx.fillRect(0, size - 28, size, 28);

  const grimeTop = ctx.createLinearGradient(0, 0, 0, 18);
  grimeTop.addColorStop(0, "rgba(24, 24, 28, 0.25)");
  grimeTop.addColorStop(1, "rgba(24, 24, 28, 0)");
  ctx.fillStyle = grimeTop;
  ctx.fillRect(0, 0, size, 18);

  ctx.fillStyle = "rgba(180,180,180,0.9)";
  ctx.fillRect(0, 0, size, 5);
  ctx.fillRect(0, size - 5, size, 5);

  for (let i = 0; i < 420; i++) {
    const px = rand() * size;
    const py = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(20,18,16,0.1)";
    ctx.fillRect(px, py, 2, 4);
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = 2;

  const normalMap = buildNormalMapFromHeight(height, size, {
    strength: 2.0,
    wrapX: true,
    wrapY: false,
    anisotropy: 4,
  });

  return { map, normalMap, roughnessMap };
}

/**
 * Tileable fine-aggregate asphalt micro-normal map so tarmac breaks up sun & floodlight sheen.
 */
export function createAsphaltMicroNormalMap(size = 128) {
  const height = new Float32Array(size * size);
  const rand = makeSeededRandom(6143);
  for (let y = 0; y < size; y++) {
    const seamY = y % 32 === 0 ? -0.14 : 0;
    for (let x = 0; x < size; x++) {
      height[y * size + x] = 0.5 + seamY + (rand() - 0.5) * 0.28;
    }
  }
  return buildNormalMapFromHeight(height, size, {
    strength: 1.05,
    wrapX: true,
    wrapY: true,
    repeatX: 2,
    repeatY: 3,
    anisotropy: 4,
  });
}

/**
 * Stratified sedimentary rock PBR set for desert sandstone mesas & alpine slate tunnel ridges.
 */
export function createStratifiedRockMaps(size = 128) {
  const albedo = document.createElement("canvas");
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext("2d");

  const rough = document.createElement("canvas");
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext("2d");

  const height = new Float32Array(size * size);
  const rand = makeSeededRandom(8837);

  for (let y = 0; y < size; y++) {
    const strata =
      Math.sin((y / size) * Math.PI * 10) * 0.28 +
      Math.sin((y / size) * Math.PI * 24 + 1.1) * 0.14;
    const tone = Math.round(206 + strata * 34);
    ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
    ctx.fillRect(0, y, size, 1);

    const rVal = Math.round(224 - strata * 20);
    rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.fillRect(0, y, size, 1);

    for (let x = 0; x < size; x++) {
      const crack = Math.sin((x / size) * Math.PI * 6 + strata * 2.2) * 0.08;
      height[y * size + x] = 0.5 + strata * 0.6 + crack + (rand() - 0.5) * 0.18;
    }
  }

  for (let i = 0; i < 600; i++) {
    const px = rand() * size;
    const py = rand() * size;
    ctx.fillStyle = rand() > 0.45 ? "rgba(255,255,255,0.08)" : "rgba(18,14,10,0.14)";
    ctx.fillRect(px, py, 3 + rand() * 8, 1 + rand() * 2);
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 2;

  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 2;

  const normalMap = buildNormalMapFromHeight(height, size, {
    strength: 1.65,
    wrapX: true,
    wrapY: true,
    anisotropy: 2,
  });

  return { map, normalMap, roughnessMap };
}

/**
 * Tileable Mediterranean / Art-Deco resort hotel facade PBR set
 * (warm lit windows, recessed mullions, limestone spandrels, balcony floor AO).
 */
export function createHotelFacadeMaps(size = 256) {
  const albedo = document.createElement("canvas");
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext("2d");

  const emissive = document.createElement("canvas");
  emissive.width = size;
  emissive.height = size;
  const eCtx = emissive.getContext("2d");

  const rough = document.createElement("canvas");
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext("2d");

  const height = new Float32Array(size * size);
  const rand = makeSeededRandom(5519);

  // Warm limestone stucco base
  ctx.fillStyle = "#e8dfd0";
  ctx.fillRect(0, 0, size, size);
  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#cfcfcf";
  rCtx.fillRect(0, 0, size, size);
  height.fill(0.76);

  const floors = 2;
  const bays = 8;
  const floorH = size / floors;
  const bayW = size / bays;

  for (let f = 0; f < floors; f++) {
    const fy = f * floorH;
    // Slab shadow AO under each floor line
    const ao = ctx.createLinearGradient(0, fy, 0, fy + 16);
    ao.addColorStop(0, "rgba(42, 34, 28, 0.34)");
    ao.addColorStop(1, "rgba(42, 34, 28, 0)");
    ctx.fillStyle = ao;
    ctx.fillRect(0, fy, size, 16);

    // Limestone spandrel band along floor base
    ctx.fillStyle = "#ded3c0";
    ctx.fillRect(0, fy + floorH - 22, size, 22);
    ctx.fillStyle = "#b8aa95";
    ctx.fillRect(0, fy + floorH - 24, size, 3);

    for (let b = 0; b < bays; b++) {
      const bx = b * bayW;
      const wx = bx + 5;
      const wy = fy + 24;
      const ww = bayW - 10;
      const wh = floorH - 52;

      // Dark recessed glass window cavity
      const lit = rand() > 0.42;
      const warm = lit ? 0.55 + rand() * 0.45 : 0;
      const grad = ctx.createLinearGradient(0, wy, 0, wy + wh);
      if (lit) {
        grad.addColorStop(0, `rgb(${Math.round(84 + warm * 90)},${Math.round(78 + warm * 68)},${Math.round(68 + warm * 38)})`);
        grad.addColorStop(1, `rgb(${Math.round(145 + warm * 82)},${Math.round(115 + warm * 64)},${Math.round(76 + warm * 32)})`);
      } else {
        grad.addColorStop(0, "#243447");
        grad.addColorStop(1, "#3b536b");
      }
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);

      // Curtain / interior depth divider
      if (lit) {
        ctx.fillStyle = "rgba(40, 32, 24, 0.25)";
        ctx.fillRect(wx, wy, 4, wh);
        ctx.fillRect(wx + ww - 4, wy, 4, wh);
        const eg = eCtx.createLinearGradient(0, wy, 0, wy + wh);
        eg.addColorStop(0, `rgba(255, 198, 120, ${(0.22 * warm).toFixed(2)})`);
        eg.addColorStop(1, `rgba(255, 178, 92, ${(0.55 * warm).toFixed(2)})`);
        eCtx.fillStyle = eg;
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      }

      // Glossy window roughness & recessed height
      rCtx.fillStyle = "#3c3c3c";
      rCtx.fillRect(wx, wy, ww, wh);
      for (let py = Math.floor(wy); py < Math.min(size, Math.ceil(wy + wh)); py++) {
        for (let px = Math.floor(wx); px < Math.min(size, Math.ceil(wx + ww)); px++) {
          height[py * size + px] = 0.22;
        }
      }

      // Dark bronze frame + vertical center mullion
      ctx.strokeStyle = "#3f3831";
      ctx.lineWidth = 2;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.fillStyle = "#3f3831";
      ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      ctx.fillRect(wx, wy + wh * 0.34, ww, 2);
      for (let py = Math.floor(wy); py < Math.min(size, Math.ceil(wy + wh)); py++) {
        const mx = Math.floor(wx + ww * 0.5);
        height[py * size + mx] = 0.45;
      }
    }
  }

  // Subtle plaster micro-variation
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(255,250,240,0.06)" : "rgba(60,48,36,0.06)";
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emissive);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const normalMap = buildNormalMapFromHeight(height, size, {
    strength: 1.5,
    wrapX: true,
    wrapY: true,
    anisotropy: 4,
  });

  return { map, emissiveMap, normalMap, roughnessMap };
}

/**
 * Tileable motorsport stadium grandstand seating texture (tiered rows, aisles, and subtle crowd color accents).
 */
export function createStadiumSeatingMap(size = 256) {
  const albedo = document.createElement("canvas");
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext("2d");

  const rough = document.createElement("canvas");
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext("2d");

  const rand = makeSeededRandom(9203);

  ctx.fillStyle = "#2b303b";
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#d8d8d8";
  rCtx.fillRect(0, 0, size, size);

  const rows = 16;
  const rowH = size / rows;
  const seatColors = ["#c8322c", "#d8d2c5", "#353c4a", "#e6a622", "#a82925", "#f0ece0"];

  for (let r = 0; r < rows; r++) {
    const ry = r * rowH;
    // Concrete riser shadow
    ctx.fillStyle = "#1f232c";
    ctx.fillRect(0, ry, size, 4);

    // Subtle graphic band across stadium tiers (like real F1 grandstand seat patterns)
    const bandColor = r < 4 ? "#a82c27" : r < 8 ? "#d7d0c0" : r < 12 ? "#2f3848" : "#c48d1f";
    ctx.fillStyle = bandColor;
    ctx.fillRect(0, ry + 4, size, rowH - 5);

    // Individual seat / spectator speckle
    for (let sx = 0; sx < size; sx += 4) {
      const occ = rand();
      if (occ > 0.36) {
        ctx.fillStyle = seatColors[Math.floor(rand() * seatColors.length)];
        ctx.fillRect(sx, ry + 5, 3, rowH - 7);
      } else {
        ctx.fillStyle = "rgba(18, 22, 28, 0.45)";
        ctx.fillRect(sx, ry + 5, 3, rowH - 7);
      }
    }
    // Thin dark aisle line separating risers
    ctx.fillStyle = "rgba(12, 14, 18, 0.48)";
    ctx.fillRect(0, ry + rowH - 1, size, 1);
  }

  // Vertical concrete stair aisles with yellow safety edge ticks
  for (let ax = 0; ax < size; ax += 64) {
    ctx.fillStyle = "#626772";
    ctx.fillRect(ax + 2, 0, 8, size);
    ctx.fillStyle = "#d9b44a";
    for (let r = 0; r < rows; r++) {
      ctx.fillRect(ax + 3, r * rowH + 4, 6, 2);
    }
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap };
}
