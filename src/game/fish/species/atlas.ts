import * as THREE from 'three/webgpu';
import type { Model, Painter } from './build';

export const CELL_W = 256, CELL_H = 128, ATLAS_W = 2048, ATLAS_H = 1024;

/** One painted tile: colour in sRGB bytes with the shine in alpha, and where the animal is. */
export interface Tile { w: number; h: number; rgba: Uint8ClampedArray; mask: Uint8Array }

/** Paints the picture of a model: rows run from the belly (or the right side) upwards. */
export function paintTile(model: Model, paint: Painter, w: number, h: number): Tile {
  const rgba = new Uint8ClampedArray(w * h * 4), mask = new Uint8Array(w * h);
  for (const t of model.picture) {
    const x = t.x.map((v) => v * w), y = t.y.map((v) => v * h);
    const area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
    if (Math.abs(area) < 1e-9) continue;
    const i0 = Math.max(0, Math.floor(Math.min(...x) - 0.5)), i1 = Math.min(w - 1, Math.ceil(Math.max(...x))), j0 = Math.max(0, Math.floor(Math.min(...y) - 0.5)), j1 = Math.min(h - 1, Math.ceil(Math.max(...y)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5, py = j + 0.5;
      const a = ((x[1] - px) * (y[2] - py) - (x[2] - px) * (y[1] - py)) / area, b = ((x[2] - px) * (y[0] - py) - (x[0] - px) * (y[2] - py)) / area, c = 1 - a - b;
      // a little slack closes the seams between neighbouring triangles
      if (a < -0.02 || b < -0.02 || c < -0.02) continue;
      const col = paint(t.part, a * t.u[0] + b * t.u[1] + c * t.u[2], a * t.v[0] + b * t.v[1] + c * t.v[2]), k = (j * w + i) * 4;
      rgba[k] = col[0] * 255; rgba[k + 1] = col[1] * 255; rgba[k + 2] = col[2] * 255; rgba[k + 3] = col[3] * 255; mask[j * w + i] = 1;
    }
  }
  for (const e of model.eyes) {
    const rx = e.r * w, ry = e.r * e.aspect * h, cx = e.x * w, cy = e.y * h, iris = [(e.iris >> 16) & 255, (e.iris >> 8) & 255, e.iris & 255];
    for (let j = Math.max(0, Math.floor(cy - ry)); j <= Math.min(h - 1, cy + ry); j++) for (let i = Math.max(0, Math.floor(cx - rx)); i <= Math.min(w - 1, cx + rx); i++) {
      const dx = (i + 0.5 - cx) / rx, dy = (j + 0.5 - cy) / ry, d = Math.hypot(dx, dy), k = (j * w + i) * 4;
      if (d > 1) continue;
      const glint = Math.hypot(dx + 0.25, dy - 0.3) < 0.22, dark = d < 0.6;
      for (let c = 0; c < 3; c++) rgba[k + c] = glint ? 250 : dark ? 8 : iris[c] * (d > 0.86 ? 0.45 : 1);
      rgba[k + 3] = 200;
    }
  }
  // spread the colours outwards, so that neither filtering nor the coarse levels pick up an empty background
  const filled = Uint8Array.from(mask); let edge: number[] = [];
  for (let k = 0; k < w * h; k++) if (!filled[k]) edge.push(k);
  for (let pass = 0; pass < 64 && edge.length; pass++) {
    const next: number[] = [], done: number[] = [];
    for (const k of edge) {
      const i = k % w, j = (k - i) / w; let n = 0, r = 0, g = 0, b = 0, a = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = i + di, v = j + dj; if (u < 0 || v < 0 || u >= w || v >= h || !filled[v * w + u]) continue;
        const q = (v * w + u) * 4; r += rgba[q]; g += rgba[q + 1]; b += rgba[q + 2]; a += rgba[q + 3]; n++;
      }
      if (!n) { next.push(k); continue; }
      rgba[k * 4] = r / n; rgba[k * 4 + 1] = g / n; rgba[k * 4 + 2] = b / n; rgba[k * 4 + 3] = a / n; done.push(k);
    }
    for (const k of done) filled[k] = 1;
    edge = next;
  }
  return { w, h, rgba, mask };
}

/** Packs tiles of one or of 2 x 2 cells into the atlas. Returns where each went, in 0..1. */
export function pack(tiles: Tile[]) {
  const data = new Uint8Array(ATLAS_W * ATLAS_H * 4), cols = ATLAS_W / CELL_W, rows = ATLAS_H / CELL_H, used = new Uint8Array(cols * rows), where: [number, number, number, number][] = [];
  const order = tiles.map((t, i) => i).sort((a, b) => tiles[b].w - tiles[a].w);
  for (const i of order) {
    const t = tiles[i], cw = t.w / CELL_W, ch = t.h / CELL_H; let spot = -1;
    for (let k = 0; k < cols * rows && spot < 0; k++) {
      const cx = k % cols, cy = (k - cx) / cols; if (cx + cw > cols || cy + ch > rows) continue;
      let free = true; for (let a = 0; a < cw; a++) for (let b = 0; b < ch; b++) free &&= !used[(cy + b) * cols + cx + a];
      if (free) spot = k;
    }
    if (spot < 0) throw new Error('the fish atlas is full');
    const cx = spot % cols, cy = (spot - cx) / cols;
    for (let a = 0; a < cw; a++) for (let b = 0; b < ch; b++) used[(cy + b) * cols + cx + a] = 1;
    for (let j = 0; j < t.h; j++) data.set(t.rgba.subarray(j * t.w * 4, (j + 1) * t.w * 4), ((cy * CELL_H + j) * ATLAS_W + cx * CELL_W) * 4);
    where[i] = [(cx * CELL_W) / ATLAS_W, (cy * CELL_H) / ATLAS_H, t.w / ATLAS_W, t.h / ATLAS_H];
  }
  const texture = new THREE.DataTexture(data, ATLAS_W, ATLAS_H, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = THREE.SRGBColorSpace; texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true; texture.anisotropy = 4;
  texture.needsUpdate = true;
  return { texture, where };
}

/** A picture for the catch log: the animal on a clear background, nose to the left. */
export function portrait(t: Tile, aspect: number, top: boolean) {
  const c = document.createElement('canvas'); c.width = t.w; c.height = t.h;
  const g = c.getContext('2d')!, img = g.createImageData(t.w, t.h);
  for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w; i++) {
    const from = ((t.h - 1 - j) * t.w + i), k = (j * t.w + i) * 4;
    img.data[k] = t.rgba[from * 4]; img.data[k + 1] = t.rgba[from * 4 + 1]; img.data[k + 2] = t.rgba[from * 4 + 2]; img.data[k + 3] = t.mask[from] ? 255 : 0;
  }
  // the fins that the tile keeps in its corners are not part of the portrait
  if (!top) for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w * 0.11; i++) { const y = 1 - (j + 0.5) / t.h; if (y < 0.14 || y > 0.87) img.data[(j * t.w + i) * 4 + 3] = 0; }
  else for (let j = 0; j < t.h * 0.13; j++) for (let i = 0; i < t.w * 0.09; i++) img.data[(j * t.w + i) * 4 + 3] = 0;
  g.putImageData(img, 0, 0);
  return { url: c.toDataURL('image/png'), aspect };
}
