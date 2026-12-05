/**
 * Finds the paper sheet on a play-screen capture: the largest block of non-background pixels in
 * the board band (between the minimap and the toolbar). The desk is a vertical gradient, so each
 * row's background colour is sampled at both screen edges, where nothing but desk ever is on an
 * unfolded board; any pixel far enough from it counts as paper. Works for any skin (paper against
 * the skin's own desk colour), the Notebook and Sunset skins included.
 *
 * Usage: node scripts/capture/detect-board.mjs <capture.png> [bandTop bandBottom]   (pixels)
 * Prints {"x","y","width","height"} in pixels, or exits 1 when no sheet is found.
 */
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';

/** Colour distance (RGB Euclidean) above which a pixel is not desk. */
const THRESHOLD = 14;
/** Edge columns sampled for the desk colour of each row. */
const EDGE = [3, 6, 9, 12];
/** A board row has at least this share of the width off-desk (the fold arrows stay below it). */
const ROW_SHARE = 0.3;
/** A board column is off-desk in at least this share of the board rows. */
const COL_SHARE = 0.5;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/**
 * @param {string} file PNG capture
 * @param {{ bandTop?: number, bandBottom?: number }} [band] rows to search (pixels)
 * @returns {Promise<{ x: number, y: number, width: number, height: number } | null>}
 */
export async function detectBoard(file, band = {}) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const top = Math.max(0, Math.round(band.bandTop ?? height * 0.16));
  const bottom = Math.min(height, Math.round(band.bandBottom ?? height * 0.86));
  const px = (x, y, c) => data[(y * width + x) * channels + c];

  const rowCounts = new Int32Array(height);
  const offDesk = new Uint8Array(width * height);
  for (let y = top; y < bottom; y++) {
    const columns = [...EDGE, ...EDGE.map((e) => width - 1 - e)];
    const ref = [0, 1, 2].map((c) => median(columns.map((x) => px(x, y, c))));
    let count = 0;
    for (let x = 0; x < width; x++) {
      const dr = px(x, y, 0) - ref[0];
      const dg = px(x, y, 1) - ref[1];
      const db = px(x, y, 2) - ref[2];
      if (dr * dr + dg * dg + db * db > THRESHOLD * THRESHOLD) {
        offDesk[y * width + x] = 1;
        count++;
      }
    }
    rowCounts[y] = count;
  }

  // Longest run of board rows.
  let best = { start: -1, end: -1 };
  let start = -1;
  for (let y = top; y <= bottom; y++) {
    const isRow = y < bottom && rowCounts[y] >= ROW_SHARE * width;
    if (isRow && start < 0) start = y;
    if (!isRow && start >= 0) {
      if (y - start > best.end - best.start) best = { start, end: y };
      start = -1;
    }
  }
  if (best.start < 0) return null;

  const rows = best.end - best.start;
  let x0 = -1;
  let x1 = -1;
  for (let x = 0; x < width; x++) {
    let n = 0;
    for (let y = best.start; y < best.end; y++) n += offDesk[y * width + x];
    if (n >= COL_SHARE * rows) {
      if (x0 < 0) x0 = x;
      x1 = x;
    }
  }
  if (x0 < 0) return null;
  return { x: x0, y: best.start, width: x1 - x0 + 1, height: rows };
}

/** Minimap holes are drawn in #3A3227; paper and desk are far lighter. */
const HOLE_LUMA = 130;

/**
 * Reads the Target minimap: for each cell, whether its centre is a dark hole. Compared with the
 * plan's target it proves the right level is open before anything is tapped.
 * @param {string} file PNG capture
 * @param {{ x: number, y: number, cell: number }} minimap top left and cell size, pixels
 * @param {number} w grid width
 * @param {number} h grid height
 * @returns {Promise<number[]>} 1 = hole, row-major
 */
export async function readTarget(file, minimap, w, h) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const cells = [];
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const cx = Math.round(minimap.x + (col + 0.5) * minimap.cell);
      const cy = Math.round(minimap.y + (row + 0.5) * minimap.cell);
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const i = ((cy + dy) * info.width + (cx + dx)) * info.channels;
          sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          n++;
        }
      }
      cells.push(sum / n < HOLE_LUMA ? 1 : 0);
    }
  }
  return cells;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [file, bandTop, bandBottom] = process.argv.slice(2);
  if (file === undefined) {
    console.error('usage: node scripts/capture/detect-board.mjs <capture.png> [bandTop bandBottom]');
    process.exit(2);
  }
  const rect = await detectBoard(file, {
    bandTop: bandTop === undefined ? undefined : Number(bandTop),
    bandBottom: bandBottom === undefined ? undefined : Number(bandBottom),
  });
  if (rect === null) {
    console.error('no paper sheet found');
    process.exit(1);
  }
  console.log(JSON.stringify(rect));
}
