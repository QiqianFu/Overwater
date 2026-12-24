import * as T from 'three/webgpu';
import { CAMERA_ONLY } from '../../world/chunks';
import type { Hull } from './hull';

/** One upload at load time. Speed changes move only a few vertices and texture coordinates
 * of the two digits, gear indicator and illuminated rev strip. */
export function instrument() {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 640;
  const pen = canvas.getContext('2d')!, map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  pen.fillStyle = '#061621'; pen.fillRect(0, 0, 512, 640);
  pen.textAlign = 'center';
  pen.font = 'bold 32px sans-serif'; pen.fillStyle = '#aceaea'; pen.fillText('km/h', 396, 179);
  pen.fillStyle = '#345266'; pen.fillRect(26, 204, 460, 3);
  pen.fillStyle = '#bdff63';
  for (const [i, gear] of ['N', 'F', 'R'].entries()) pen.fillText(gear, 32 + 64 * i, 585);
  for (let i = 0; i < 24; i++) {
    pen.fillStyle = '#2a424e'; pen.fillRect(22 + i * 19.6, 46 - i, 15, 12 + i);
    pen.fillStyle = i > 19 ? '#ff744c' : '#36ebdf';
    pen.fillRect(22 + i * 19.6, 286 - i, 15, 12 + i);
  }
  pen.font = 'bold italic 134px sans-serif'; pen.fillStyle = '#f0ffff';
  for (let i = 0; i < 10; i++) pen.fillText(String(i), 47 + i % 5 * 102, 414 + (i < 5 ? 0 : 128));
  const g = new T.BufferGeometry(), positions: number[] = [], indices: number[] = [];
  const coords = new T.BufferAttribute(new Float32Array(5 * 8), 2);
  function panel(x: number, y: number, w: number, h: number) {
    const i = positions.length / 3, z = i ? .0003 : 0;
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    for (const [a, b] of [[x, y], [x, y+h], [x+w, y+h], [x+w, y]]) positions.push((a - 256) * .00075, (112 - b) * .00075, z);
    return (u: number, v: number, width = w) => {
      const l = u / 512, r = (u + width) / 512, t = 1 - v / 640, b = t - h / 640;
      coords.setXY(i, l, t); coords.setXY(i+1, l, b); coords.setXY(i+2, r, b); coords.setXY(i+3, r, t);
    };
  }
  panel(0, 0, 512, 224)(0, 0);
  const digits = [panel(162, 72, 84, 128), panel(246, 72, 84, 128)], gear = panel(38, 103, 64, 52);
  const strip = panel(20, 17, 470, 48);
  const vertex = new T.Float32BufferAttribute(positions, 3);
  g.setAttribute('position', vertex); g.setAttribute('uv', coords); g.setIndex(indices);
  const screen = new T.Mesh(g, new T.MeshBasicMaterial({ map, toneMapped: false }));
  screen.layers.set(CAMERA_ONLY); screen.position.set(0, 1.043, -.687); screen.rotation.x = -.56;
  let prev = -1;
  return {
    screen, update(b: Hull) {
      const n = Math.min(99, Math.round(b.speed * 3.6)), bars = Math.min(24, Math.round(2 + 9 * Math.abs(b.power) + n * .14));
      const reverse = b.forward < -.4, key = n + bars * 1000 + (reverse ? 100000 : 0);
      if (key === prev) return; prev = key;
      for (let i = 0; i < 2; i++) {
        const d = i ? n % 10 : Math.floor(n / 10);
        digits[i](d % 5 * 102 + 3, d < 5 ? 300 : 428, 96);
      }
      gear(reverse ? 128 : n ? 64 : 0, 544);
      const w = bars * 19.6;
      strip(20, 257, w); vertex.setX(18, (w - 236) * .00075); vertex.setX(19, (w - 236) * .00075);
      coords.needsUpdate = vertex.needsUpdate = true;
    }
  };
}
