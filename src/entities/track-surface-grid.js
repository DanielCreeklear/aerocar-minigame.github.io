import {
  CURB_HALF,
  PHYSICS_TRACK_HALF,
  SURFACE_TYPES,
  TRACK_GRID_CELL_SIZE,
} from "../constants/index.js";

function createSurfaceGrid(trackData, lapLength) {
  if (trackData.length === 0) return null;

  const cellSize = TRACK_GRID_CELL_SIZE;
  const margin = CURB_HALF + cellSize;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const point of trackData) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
  }

  const gridMinX = minX - margin;
  const gridCols = Math.ceil((maxX + margin - gridMinX) / cellSize) + 1;
  const gridRows = Math.ceil(lapLength / cellSize) + 1;
  const data = new Uint8Array(gridRows * gridCols);

  for (const point of trackData) {
    const row = Math.floor(point.z / cellSize);
    if (row >= gridRows) continue;

    if (Math.abs(point.rawCurve ?? point.curve ?? 0) > 0.001) {
      const curbLeft = Math.max(0, Math.floor((point.x - CURB_HALF - gridMinX) / cellSize));
      const curbRight = Math.min(
        gridCols - 1,
        Math.ceil((point.x + CURB_HALF - gridMinX) / cellSize),
      );
      for (let col = curbLeft; col <= curbRight; col += 1) {
        const index = row * gridCols + col;
        if (data[index] === SURFACE_TYPES.GRASS) data[index] = SURFACE_TYPES.CURB;
      }
    }

    const trackLeft = Math.max(0, Math.floor((point.x - PHYSICS_TRACK_HALF - gridMinX) / cellSize));
    const trackRight = Math.min(
      gridCols - 1,
      Math.ceil((point.x + PHYSICS_TRACK_HALF - gridMinX) / cellSize),
    );
    for (let col = trackLeft; col <= trackRight; col += 1) {
      data[row * gridCols + col] = SURFACE_TYPES.TRACK;
    }
  }

  return { data, cols: gridCols, rows: gridRows, minX: gridMinX };
}

function getSurfaceType(grid, worldX, lapZ) {
  if (!grid) return SURFACE_TYPES.GRASS;

  const row = Math.floor(lapZ / TRACK_GRID_CELL_SIZE);
  const col = Math.floor((worldX - grid.minX) / TRACK_GRID_CELL_SIZE);
  if (row < 0 || row >= grid.rows || col < 0 || col >= grid.cols) {
    return SURFACE_TYPES.GRASS;
  }
  return grid.data[row * grid.cols + col];
}

export { createSurfaceGrid, getSurfaceType };
