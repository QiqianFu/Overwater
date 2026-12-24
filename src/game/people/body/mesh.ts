import { face } from './face';
import * as THREE from 'three/webgpu';
import type { Detail } from '../../../assets/kit';
import { hair } from './hair';
import { BONE, INK, LENS, PART, REST } from './rig';
import { SKIN, Sculpt, cloth, fixed, type Ink, type Pt, type Ring } from './sculpt';

const { sin, cos, PI, abs, exp } = Math;
const { smoothstep, lerp } = THREE.MathUtils;
const bell = (x: number, width: number) => exp(-((x / width) ** 2));
const pick = <T>(detail: Detail, far: T, mid: T, near: T) => [far, mid, near][detail];
type Row = [number, number, number, number, number?]; // height over the hip, half width, half depth, centre z, shade

// Where sleeves and trouser legs can end, as a share of the limb. A second ring at the same place lets the cloth stand off the skin.
export const SLEEVES = [0.1, 0.34, 0.5], LEGS = [0.44, 0.72];
const STEEL = 0x9a9ca2, HIP = 885;
function torso(S: Sculpt, female: boolean, detail: Detail) {
  const near = detail === 2, n = pick(detail, 6, 12, 24);
  // Cut on the bias at the waist. Keep the front centre clear for the button stand.
  const rows: Row[] = female
    ? [[52, 148, 107, -6, 0.64], [67, 153, 110, -8], [82, 149, 109, -11, 0.82], [101, 146, 107, -14, 1.04], [117, 134, 97, -18, 0.78], [136, 135, 99, -19], [167, 125, 95, -22, 0.94], [221, 128, 98, -28], [275, 143, 108, -36], [320, 150, 115, -39], [360, 154, 112, -44], [398, 158, 102, -50], [436, 154, 88, -54], [463, 116, 71, -54], [482, 74, 59, -53, 0.91], [488, 51, 47, -52, 0.68]]
    : [[52, 153, 111, -9, 0.64], [67, 161, 118, -10], [82, 155, 111, -12, 0.81], [101, 165, 121, -15, 1.04], [117, 153, 110, -19, 0.78], [136, 160, 117, -22], [167, 155, 111, -25, 0.94], [221, 163, 115, -33], [275, 173, 118, -40], [320, 181, 121, -46], [360, 185, 122, -50], [398, 190, 114, -54], [436, 184, 96, -56], [463, 140, 80, -56], [482, 88, 65, -55, 0.91], [488, 60, 54, -54, 0.68]];
  const use = pick(detail, [1, 6, 10, 12, 15], [0, 1, 3, 6, 8, 10, 11, 12, 14, 15], rows.map((_, i) => i)).map(i => rows[i]);
  const bind = (y: number): Pt['w'] => [BONE.pelvis, BONE.chest, 1 - smoothstep(y, 60, 230)];
  S.part = 0; S.ink = cloth(INK.top);
  const start = S.index.length;
  S.loft(n, use.map(([y, w, d, z, shade]): Ring => ({ y: HIP + y, w, d, z, shade, bones: bind(y) })), 0, 0.82, (p, r, a) => {
    const y = r.y - HIP, side = sin(a), front = cos(a);
    if (female && front > 0) p.z += 16 * bell(y - 327, 48) * (0.38 + 0.62 * bell(abs(p.x) - 65, 46));
    const weight = (1 - smoothstep(y, 300, 418)) * Math.min(1, abs(side) * 2.4 + (front < 0 ? 0.85 : 0));
    const flute = (5.7 * sin(7 * a + y * 0.011) + 3.4 * sin(10 * a - y * 0.021)) * weight;
    if (detail) {
      p.y += (15 * sin(2 * a + y * 0.013) + 7 * sin(a * 4 - y * 0.02)) * weight * (1 - smoothstep(y, 140, 270));
      p.x += flute * side; p.z += flute * front - (front < 0 ? 9 * weight * bell(y - 174, 110) : 0);
      p.shade = (p.shade ?? 1) * (1 + flute * 0.025 - 0.25 * bell(y - 374, 79) * side ** 6 - 0.11 * bell(y - 436, 32) * bell(abs(side) - 0.35, 0.22));
    }
    if (y > 460) p.y -= smoothstep(y, 460, 488) * Math.max(0, front) ** 3 * (female ? 26 : 17);
  });
  // Raised binding round the neck opening, including on the plain tees.
  if (detail) S.grid(n, 2, (i, j) => {
    const a = 2 * PI * i / n, r = (female ? 49 : 57) + [0, 5, 15][j];
    return {x: r * sin(a), y: HIP + 490 - [0, 0, 4][j] - Math.max(0, cos(a)) ** 3 * (female ? 26 : 17),
      z: -53 + r * 0.95 * cos(a), shade: [0.57, 1.06, 0.74][j], w: bind(490)};
  }, true);
  // the neck, down into the collar
  const k = female ? 0.77 : 0.94, neck: Row[] = [[436, 70, 64, -54, 0.72], [495, 56, 52, -52, 0.85], [524, 50, 50, -47, 0.92], [564, 47, 49, -39, 0.8], [612, 48, 52, -33, 0.7]];
  S.ink = SKIN;
  S.loft(pick(detail, 4, 7, 14), pick(detail, [0, 4], [0, 2, 4], [0, 1, 2, 3, 4]).map((i) => neck[i]).map(([y, w, d, z, shade]): Ring => ({ y: HIP + y, w: w * k, d: d * k, z, shade, bones: [BONE.chest, BONE.head, 1 - smoothstep(y, 505, 585)] })));
  // trousers or shorts from the crotch up into the shirt
  const hips: Row[] = [[-77, 18, 17, 0, 0.74], [-55, 84, 52, 0, 0.93], [-13, 142, 83, -1, 0.95], [40, female ? 148 : 150, 104, -6], [95, female ? 130 : 142, 98, -12]];
  S.ink = cloth(INK.bottom);
  S.loft(pick(detail, 6, 8, 14), pick(detail, [1, 2, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]).map((i) => hips[i]).map(([y, w, d, z, shade]): Ring => ({ y: HIP + y, w, d, z, shade, cut: -1, bones: [BONE.pelvis, BONE.pelvis, 1] })), 0, 0.85);
  if (!detail) return;
  // Project the placket, pocket and yoke onto the sewn panels. Sample the same
  // diagonals as Sculpt.grid to avoid hovering edges on the curved front.
  function panel(x: number, y: number, lift: number, shade: number, back = false): Pt {
    const z = S.pos, sign = back ? -1 : 1;
    for (let t = start; t < start + (use.length - 1) * n * 6; t += 3) {
      const a = S.index[t] * 3, b = S.index[t + 1] * 3, c = S.index[t + 2] * 3;
      if ((z[a + 2] + 50) * sign < 0) continue;
      const u = z[b] - z[a], v = z[b + 1] - z[a + 1], r = z[c] - z[a], q = z[c + 1] - z[a + 1], det = u * q - v * r;
      const dx = x - z[a], dy = HIP + y - z[a + 1], f = (dx * q - dy * r) / det, g = (dy * u - dx * v) / det;
      if (f >= -0.0001 && g >= -0.0001 && f + g <= 1.0001)
        return {x, y: HIP + y, z: z[a + 2] + f * (z[b + 2] - z[a + 2]) + g * (z[c + 2] - z[a + 2]) + sign * lift, shade, w: bind(y)};
    }
    throw new Error(`Shirt panel outside torso at ${x}, ${y}`);
  }
  S.ink = cloth(INK.top);
  if (near) S.grid(10, 2, (i, j) => panel((i - 5) * 26, 393 - (i - 5) ** 2 * 0.36 + j * 2.8, 2, [0.66, 1.08, 0.88][j], true));
  S.part = PART.collar;
  const steps = near ? 10 : 5;
  for (const side of [-1, 1]) {
    S.grid(steps, 3, (i, j) => {
      const t = i / steps, a = 0.34 + t * (PI - 0.34), tip = (1 - t) ** 7, fold = [0, 0.14, 0.92, 1][j];
      const radius = (female ? 57 : 64) + [0, 8, 39, 41][j];
      return {x: side * (radius * sin(a) + tip * fold * 24), y: HIP + 513 - 13 * cos(a) - fold * (48 + tip * 46),
        z: -52 + (radius - 1) * cos(a) + tip * fold * 20, shade: [0.64, 1.09, 0.89, 0.54][j], w: bind(495)};
    });
  }
  S.part = PART.badge;
  S.grid(4,2,(i,j) => ({...panel(-112+16*i,363+11*j,5, j===0?.56:1),ink:fixed(i===0?0xefc679:0x087573)}));
  S.grid(3,1,(i,j) => ({...panel(-91+11*i,372+4*j,6,1),ink:fixed(0xffecb9)}));
  S.part = PART.collar;
  const heights = [104, 134, 167, 221, 275, 320, 360, 398, 436, 451, 460];
  S.grid(3, heights.length - 1, (i, j) => panel([-16, -12, 11, 14][i], heights[j], [2, 5, 5, 2][i], [0.51, 1.01, 0.91, 0.55][i]));
  if (!near) return;
  for (const y of [158, 224, 290, 356, 422, 450]) S.grid(6, 1, (i, j) => {
    const a = i * PI / 3, r = j ? 5.6 : 0.4;
    return {...panel(cos(a) * r, y + sin(a) * r, j ? 6 : 10, j ? 0.78 : 1.35), ink: fixed(0xbca88b)};
  }, true);
  S.grid(6, 6, (i, j) => {
    const x = [43, 46, 61, 78, 95, 110, 113][i], y = [286, 290, 320, 353, 358, 369, 372][j] + (j<2 ? abs(x - 78) * 0.38 : 0);
    return panel(x, y, [1, 4, 5, 5, 5, 4, 1][i] + (j >= 4 ? 2 : 0), i === 0||i === 6||j === 0||j === 3 ? 0.64 : j === 6 ? 1.13 : 0.96);
  });
}

function limbs(S: Sculpt, female: boolean, detail: Detail) {
  const R = REST[+female], near = detail === 2;
  for (const s of [-1, 1]) {
    const thigh = s < 0 ? BONE.thighR : BONE.thighL, arm = s < 0 ? BONE.armR : BONE.armL;
    // Distance from joint, radii of the skin, centre depth, ease of the cut, fold.
    type Section = [number, number, number, number, number, number ? ];
    const L = (R.hip - R.ankle) * 1000, A = (R.upper + R.fore) * 1000;
    const knee = LEGS[0] * L, calf = LEGS[1] * L;
    const legs: Section[] = [
      [-37, 76, 73, -5, 7], [0, 86, 88, -2, 7], [45, 86, 86, 0, 8, -3], [80, 83, 85, 0, 11, 4], [105, 81, 84, 0, 10, -5],
      [147, 77, 81, 2, 11, 2], [235, 69, 74, 4, 14], [knee - 19, 58, 63, 6, 19, -2], [knee - 15, 58, 63, 6, 20, 1], [knee, 56, 61, 7, 21],
      [376, 53, 56, 7, 20, 4], [394, 51, 54, 8, 19, -4], [410, 50, 54, 9, 18, 3], [435, 47, 49, 4, 19, -6], [458, 47, 48, 0, 19, 3],
      [510, 51, 56, -8, 15], [calf - 18, 48, 51, -9, 17, -2], [calf - 14, 48, 51, -9, 18, 1], [calf, 46, 49, -8, 19],
      [654, 37, 40, -6, 24], [725, 29, 33, -2, 29, -4], [754, 31, 33, 0, 32, 4], [780, 33, 34, 0, 30, -2], [802, 33, 38, 2, 31]];
    const [cap, short, half] = SLEEVES.map(f => f * A);
    const arms: Section[] = [
      [-49, 8, 13, 0, 1], [-35, 29, 39, 0, 3], [-12, 41, 50, 0, 5], [19, 46, 52, 0, 6], [cap - 12, 45, 51, 0, 7, -2], [cap, 44, 49, 0, 8],
      [97, 41, 47, 1, 9, 2], [145, 40, 46, 3, 10, -2], [short - 18, 38, 43, 3, 11, -2], [short - 14, 38, 43, 3, 12, 1], [short, 37, 42, 3, 12],
      [226, 34, 38, 1, 13, 1], [half - 16, 31, 33, -1, 13, -3], [half, 30, 31, -3, 14, 3], [299, 32, 31, -6, 12, -3], [316, 31, 32, -4, 14, 4],
      [340, 33, 35, -1, 11, -4], [363, 35, 36, 1, 13, 3], [399, 34, 34, 3, 11], [462, 28, 28, 2, 12], [501, 23, 23, 1, 14, -3],
      [519, 21, 20, 0, 17, 4], [529, 21, 19, 0, 10, -3], [556, 21, 18, 0, 10], [562, 20, 17, 0, 8]];
    function limb(leg: boolean, sections: Section[], mid: number[], far: number[]) {
      const n = pick(detail, 5, 6, 10), length = leg ? L: A, ends = (leg ? LEGS: SLEEVES).map(f => f * length);
      const x = s * (leg ? R.hipX: R.shoulder[0]) * 1000, y = leg ? HIP: R.shoulder[1] * 1000, z = leg ? 0 : R.shoulder[2] * 1000;
      const bone = leg ? thigh: arm, root = leg ? BONE.pelvis: BONE.chest;
      S.part = 0; S.ink = cloth(leg ? INK.bottom: INK.top); S.twins = true;
      const rows = near ? sections: (detail ? mid: far).map(i => sections[i]);
      // End each possible cuff with a return to the skin. The two faces of the
      // return have separate vertices, so no triangle interpolates cloth to skin.
      const rings: [Section, number][] = [];
      for (const row of rows) {
        if (detail && ends.includes(row[0])) rings.push([row, -1], [row, -2]);
        rings.push([row, 0]);
      }
      const start = S.count;
      S.grid(n, rings.length - 1, (i, j) => {
        const [[h, rx, rz, centre, ease, crease = 0], edge] = rings[j], a = 2 * PI * i / n, u = sin(a), v = cos(a);
        const k = female ? (leg ? 1 - 0.13 * smoothstep(h, 10, 300) : 0.84) : 1;
        const joint = leg ? 410 : 300, t = smoothstep(h, joint - 48, joint + 48), base = 1 - smoothstep(h, -35, leg ? 89 : 51);
        const w: Pt['w'] = base>0 ? [root, bone, base]: [bone, bone + 1, 1 - t];
        const seam = abs(u) ** 12, wave = sin(3 * a + 0.012 * h + s) * 1.8 + cos(5 * a - 0.014 * h) * 1.4;
        const fold = crease * (0.6 + 0.4 * cos(2 * a + 0.02 * h + s)), extra = ease + (near ? fold + wave : 0);
        const bias = near ? (leg ? 10 : 6) * sin(2 * a + s + h * 0.009) * smoothstep(h, 0, 90) : 0;
        // Spread the inseam across the fly instead of letting two rounds
        // intersect in a V. Ease back into the thigh below the crotch.
        const inner = leg && u * s < 0 ? (1 - smoothstep(h, 24, 127)) : 0;
        const shift = s * (leg ? -4 * bell(h - 192, 90) + 3 * bell(h - 535, 68) : 3 * bell(h - 370, 54));
        const px = x + shift + u * rx * k - (leg ? 0 : s * 19 * (1 - smoothstep(h, -46, 0))), pz = z + centre + v * rz * k;
        const fly = leg && u * s <= 0 && abs(u)>0.85;
        const fitted = leg ? 1 - smoothstep(h, 16, 126) : 0;
        const xp = fly ? -s * 1.8 : x + u * 79;
        const zp = -5 + Math.sign(v) * (111 - 17 * (xp / 90) ** 2);
        const dx = lerp(u * extra, xp - px, fitted);
        const dz = lerp(v * extra, zp - pz, inner);
        if (inner && detail) {
          // Share a continuous front normal over the centre seam.
          S.panelNormals.set(S.count, [s * abs(xp) * 0.003, 0, Math.sign(v), inner]);
          w[2] = lerp(w[2], 1, inner);
        }
        return {x: px, y: y - h + bias, z: pz, w,
          cut: Math.max(0, h / length) + (edge ? -0.002 : 0.002),
          tailor: [dx, 0, dz, edge === -2 ? -2 : near ? (fold * 0.041 + wave * 0.022 - 0.085 * seam) * (1 - inner) - 0.06 * inner : 0]};
      }, true);
      // Lids and limbs never overlap. On a sleeve or trouser leg use the
      // same channels for a cloth normal correction along the folded profile.
      if (near) for (let j = 1;j<rings.length - 1;j++) {
        const [row, edge] = rings[j];
        if (edge === -2) continue;
        const prev = rings[j - (edge === 0 && ends.includes(row[0]) ? 3 : 1)][0];
        const next = rings[j + (edge === -1 ? 3 : 1)][0];
        for (let i = 0;i<n;i++) {
          const id = start + j * n + i;
          const dr = (next[4] + (next[5]??0) - prev[4] - (prev[5]??0));
          const slope = dr / (next[0] - prev[0]) * (leg ? smoothstep(row[0], 30, 160): 1);
          S.cut[id * 3 + 1] = Math.max(-0.48, Math.min(0.48, slope)) * 1000;
        }
      }
      S.twins = false;
    }
    limb(true, legs, [0, 1, 3, 6, 9, 12, 15, 18, 20, 23], [0, 9, 12, 15, 23]);
    foot(S, s, R.hipX * 1000, female ? 0.9 : 1, thigh + 2, detail);
    limb(false, arms, [0, 2, 5, 7, 10, 13, 14, 17, 21, 24], [1, 10, 14, 24]);
    if (!female) hands(S, s, [s * R.shoulder[0] * 1000, (R.shoulder[1] - R.upper - R.fore) * 1000, R.shoulder[2] * 1000], 1, arm + 2, detail);
  }
}

function foot(S: Sculpt, s: number, x0: number, k: number, bone: number, detail: Detail) {
  const x = s * x0, w = (y: number, hw: number, d: number, z: number, cut = -1, shade = 1): Ring => ({ y, w: hw * k, d: d * k, z: z * k, cut, shade, bones: [bone, bone, 1] });
  S.part = 0; S.ink = cloth(INK.shoes);
  if (!detail) { S.loft(4, [w(0, 48, 122, 46, 0.5), w(22, 48, 118, 46, 0.5), w(70, 38, 55, 12, 0.5)], x); return; }
  const n = detail === 2 ? 10 : 6;
  S.loft(n, [w(0, 50, 126, 48, -1, 0.8), w(14, 53, 130, 48), w(15, 3, 4, 48)], x);
  S.loft(n, [w(12, 44, 118, 50, 0.5, 0.9), w(36, 48, 116, 51, 0.5), w(60, 42, 80, 20, 0.5), w(100, 34, 40, 2, 0.5)], x);
  for (const f of [35, 103]) {
    const steps = detail === 2 ? 8 : 4;
    S.grid(steps, 1, (i, j) => { const a = (i * PI) / steps; return { x: x + 52 * k * cos(a), y: 15 + (f > 50 ? 49 : 68) * k * sin(a), z: (f + j * 31) * k, cut: -1, w: [bone, bone, 1] }; }, false, false);
  }
}

function hands(S: Sculpt, s: number, wrist: [number, number, number], k: number, bone: number, detail: Detail) {
  const w: [number, number, number] = [bone, bone, 1], [wx, wy, wz] = wrist;
  // the closed hand of shared/person.ts: turned so that it hangs with the thumb forward, its wrist on the joint
  S.part = s < 0 ? PART.fistR : PART.fistL;
  S.graft('hand', detail, { side: s, place: (x, y, z) => [wx + (x - 20 * s) * k, wy + (-z - 57) * k, wz + (y + 41) * k], bones: () => w });
  // the open hand: fingers down, palm towards the leg, thumb forward
  S.part = s < 0 ? PART.openR : PART.openL; S.ink = SKIN; S.bones = w;
  const at = (x: number, y: number, z: number): [number, number, number] => [wx + s * x * k, wy + y * k, wz + z * k], side = new THREE.Vector3(1, 0, 0);
  if (!detail) { S.loft(3, [{ y: wy + 6, w: 14, d: 22, z: wz }, { y: wy - 80 * k, w: 13, d: 40, z: wz + 4 }, { y: wy - 172 * k, w: 7, d: 26, z: wz + 2 }], wx - s * 4); return; }
  const palm: Ring[] = [[8, 12, 22, 0], [-22, 14, 35, 2], [-60, 13, 42, 5], [-92, 11, 40, 5], [-100, 5, 34, 5]].map(([y, hw, d, z]) => ({ y: wy + y * k, w: hw * k, d: d * k, z: wz + z * k, shade: y < -95 ? 0.9 : 1 }));
  const first = S.count;
  S.loft(detail === 2 ? 10 : 6, palm, wx, 0.7);
  const thumb: [number, number, number, number][] = [[-2, -24, 30, 13], [-5, -48, 50, 11.5], [-9, -74, 61, 10], [-13, -94, 66, 8.5], [-14, -104, 67, 3]];
  S.tube(detail === 2 ? 7 : 4, thumb.map(([x, y, z, r]) => [...at(x, y, z), r * k] as [number, number, number, number]), side);
  if (detail === 1) {
    S.loft(6, [[-92, 10, 39, 5, 0], [-130, 9.5, 38, 4, -4], [-160, 8.5, 35, 3, -11], [-178, 5, 30, 3, -17]].map(([y, hw, d, z, x]) => ({ y: wy + y * k, w: hw * k, d: d * k, z: wz + z * k, x: s * x * k })), wx, 0.6);
    return;
  }
  [[33, 70, 8.6], [11, 79, 8.8], [-11, 73, 8.3], [-31, 56, 7.2]].forEach(([z, length, r], f) => {
    const curl = 1 + f * 0.25, path: [number, number, number, number, number?][] = [[0, -90, r * 1.05], [-1.5 * curl, -98 - length * 0.36, r], [-6 * curl, -98 - length * 0.7, r * 0.95], [-13 * curl, -98 - length * 0.95, r * 0.85], [-15 * curl, -98 - length, r * 0.35]]
      .map(([x, y, q], j) => [...at(x, y, z + (f < 2 ? 1 : -1) * j * 0.7), q * k, j === 1 || j === 2 ? 0.94 : 1] as [number, number, number, number, number]);
    S.tube(6, path, side);
  });
  // Relax the open fingers progressively from the knuckles to the tips.
  for (let i = first;i<S.count;i++) {
    const depth = wy - S.pos[i * 3 + 1], finger = 1 - smoothstep(S.pos[i * 3 + 2] - wz, 40, 57);
    const flex = smoothstep(depth, 84, 184) * finger;
    S.tailor[4 * i] = -s * 0.027 * flex;
    S.tailor[4 * i + 1] = 0.017 * flex * flex;
    S.tailor[4 * i + 2] = -0.009 * (1 - finger);
  }
}

/** Head-space millimetres (origin between the eyes) to the rest pose. */
const headPlace = (female: boolean) => { const [y, z] = REST[+female].eyes; return (x: number, hy: number, hz: number): [number, number, number] => [x, y * 1000 + hy, z * 1000 + hz]; };

function head(S: Sculpt, female: boolean, detail: Detail) {
  const place = headPlace(female), H: [number, number, number] = [BONE.head, BONE.head, 1];
  S.part = 0;
  if (detail === 2) face(S, female, place); else S.graft('face', detail, { female, place, bones: (iris) => (iris < 0 ? H : [BONE.irisR + iris, BONE.irisR + iris, 1]) });
  hair(S, female, detail, place);
  if (female) return; // hats and glasses are shared
  S.part = PART.cap; S.graft('crown', detail ? 1 : 0, { cap: true, hat: INK.hat, place, bones: () => H });
  S.bones = H;
  const P = (x: number, y: number, z: number, more: Partial<Pt> = {}): Pt => { const [px, py, pz] = place(x, y, z); return { x: px, y: py, z: pz, ...more }; };
  // hats enclose the short hair, which stays visible below them
  const round = pick(detail, 6, 10, 14), brimmed = (rows: [number, number, number ? , Ink ? ][], rx: number, rz: number) => S.grid(round, rows.length - 1, (i, j) => { const a = (i * 2 * PI) / round, [y, r, shade, ink] = rows[j]; return P(rx * r * sin(a), y + (r > 1.05 ? 5 * cos(2 * a) * (r - 1) : 0), -6 + rz * r * cos(a), { shade, ink }); }, true);
  S.part = PART.toque; S.ink = fixed(0xf1efe8);
  brimmed(pick(detail, [[42, 1], [112, 1.02], [165, 1.2], [200, 0.05]], [[42, 1], [112, 1.02], [140, 1.22], [180, 1.16], [200, 0.05]], [[42, 1.0, 0.9], [46, 1.01], [108, 1.02], [114, 1.0, 0.85], [124, 1.16], [150, 1.25], [178, 1.2], [194, 0.95], [201, 0.5], [203, 0.02]]), 85, 109);
  S.part = PART.straw; S.ink = fixed(0xd3b176);
  const band = cloth(INK.hat);
  brimmed(pick(detail, [[30, 1.95, 0.9], [44, 1.0], [118, 0.86], [124, 0.03]], [[30, 1.95, 0.85], [40, 1.5], [44, 1.0, 0.8], [70, 0.99, 1, band], [118, 0.88], [124, 0.03]],
    [[28, 2.0, 0.8], [33, 1.75, 0.95], [39, 1.4, 1.03], [43, 1.06, 0.9], [44, 1.0, 0.75], [45, 1.0, 1, band], [68, 0.99, 1, band], [69, 0.99, 0.85], [98, 0.96], [114, 0.88, 1.04], [122, 0.6], [125, 0.03]]), 86, 110);
  if (!detail) return;
  S.part = PART.glasses; S.ink = fixed(0x0b0b0d);
  const lens = detail === 2 ? 12 : 6;
  for (const s of [-1, 1]) {
    S.grid(lens, 1, (i, j) => { const a = (i * 2 * PI) / lens, r = j ? 1 : 0.02, x = 33 + 25 * r * cos(a), y = -2 + 19 * r * sin(a) - 0.1 * abs(x - 33); return P(s * x, y, 99 - 0.004 * x * x - (j ? 1.5 : 0), { shade: j ? 1 : 2.5 }); }, true, false);
    S.grid(1, 3, (i, j) => { const t = j / 3; return P(s * lerp(57, 77, t), 3 + (i ? 4 : 0) - 4 * t * t, lerp(90, -8, t)); }, false, false);
  }
  S.grid(2, 1, (i, j) => P((i - 1) * 9, 4 + j * 4, 100 - (i === 1 ? 0 : 1)), false, false);
}

function clothes(S: Sculpt, female: boolean, detail: Detail) {
  const n = pick(detail, 6, 10, 16);
  const hang = (y: number, x: number, share: number): [number, number, number] => [BONE.pelvis, x < 0 ? BONE.thighR : BONE.thighL, 1 - share * smoothstep(-y, 20, 330) * smoothstep(abs(x), 0, 60)];
  // Pleats open from a fitted waistband. The seated shape wraps around
  // the lap, with a shorter return under the knees and a flattened back.
  if (female) {
    S.part = PART.skirt; S.ink = cloth(INK.extra);
    const skirt: Row[] = [[133, 137, 103, -19, 0.68], [129, 143, 109, -18, 1.07], [99, 154, 118, -14, 0.93], [94, 153, 117, -14, 0.68],
      [63, 170, 126, -9], [0, 187, 137, -2], [-84, 197, 142, 0], [-180, 208, 150, 4], [-321, 222, 155, 6],
      [-423, 235, 167, 9, 0.84], [-428, 236, 168, 9, 1.04], [-445, 238, 169, 9], [-444, 233, 164, 9, 0.43], [-426, 231, 161, 9, 0.55]];
    const rows = pick(detail, [1, 5, 7, 11], [0, 2, 4, 5, 6, 7, 8, 9, 11, 12], skirt.map((_, i) => i)).map(i => skirt[i]);
    const count = pick(detail, 8, 14, 28);
    S.grid(count, rows.length - 1, (i, j) => {
      const a = i * 2 * PI / count, [y, w, d, z, shade = 1] = rows[j], u = sin(a), v = cos(a);
      const fall = smoothstep(-y, -25, 320), ripple = detail === 2 ? (0.65 * sin(a * 9 + y * 0.002) + 0.35 * sin(5 * a - y * 0.007)) * fall : 0;
      const x = (w + ripple * 16) * u, depth = z + (d + ripple * 17) * v, height = y + fall * (7 * cos(3 * a) + ripple * 5);
      const side = x < 0 ? BONE.thighR : BONE.thighL, weight = smoothstep(-y, 0, 300) * smoothstep(abs(x), 0, 92);
      const lap = smoothstep(-y, -65, 115), rear = Math.max(0, -v);
      const hem = smoothstep(-y, 330, 445);
      const sy = height + hem * (rear * 115 - 43 + Math.max(0, v) ** 4 * 22);
      const sz = (v > 0 ? 134 : 86) * Math.sign(v) * abs(v) ** 0.55 + 7 * ripple - hem * 65 * Math.max(0, v);
      // Keep the turned-under edge distinct after wrapping it round the knee.
      const inset = y === -444 || y === -426 ? 6 : 0;
      return {x, y: HIP + height, z: depth, w: [BONE.pelvis, side, 1 - weight * 0.74],
        tailor: [lap * ((210 - inset + 6 * ripple) * u - x), sy - height + lap * inset, lap * (sz - depth - inset * v), 1 - smoothstep(-y, -57, 106)],
        shade: shade * (1 + 0.18 * ripple)};
    }, true);
  }
  if (detail) {
    S.part = 0; S.ink = cloth(INK.bottom);
    S.loft(n, [[23, 163, 114, 0.64], [28, 168, 118, 1.06], [53, 165, 117, 0.95], [58, 158, 114, 0.72]].map(([y, w, d, shade]) => (
      {y: HIP + y, w, d, z: -8, shade, bones: [BONE.pelvis, BONE.pelvis, 1]})), 0, 0.83);
  }
  // Belt loops, with a top-stitched edge on each side.
  if (detail === 2) {
    for (const angle of [-2.62, -1.24, -0.52, 0.52, 1.24, 2.62]) S.grid(2, 2, (i, j) => {
      const a = angle + (i - 1) * 0.045, c = cos(a);
      return {x: (170 - 2 * j) * sin(a), y: HIP + 22 + j * 19, z: -8 + (122 - j) * Math.sign(c) * abs(c) ** 0.83,
        shade: i === 1 ? 1.13 : 0.7, w: [BONE.pelvis, BONE.pelvis, 1]};
    });
  }
  // an apron tied at the waist
  S.part = PART.apron; S.ink = cloth(INK.extra);
  const m = pick(detail, 2, 4, 8), lap: Row[] = [[100, 158, 118, -10], [40, 166, 122, -4], [-60, 178, 124, 0], [-200, 182, 122, 6], [-330, 184, 120, 8, 0.93]];
  const flap = pick(detail, [0, 2, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]).map((i) => lap[i]);
  S.grid(m, flap.length - 1, (i, j) => {
    const a = (i / m - 0.5) * 2.2, [y, w, d, z, shade = 1] = flap[j], grow = 1 + smoothstep(-y, -60, 120) * 0.12, x = w * 1.08 * grow * sin(a);
    return { x, y: HIP + y, z: z + d * 1.14 * grow * cos(a) + 4, cut: -1, shade: shade * (0.96 + 0.06 * cos(a * 5)), w: hang(y, x, 0.3) };
  }, false);
  if (detail) S.loft(n, [{ y: HIP + 88, w: 161, d: 118, z: -11, cut: -1, bones: [BONE.pelvis, BONE.pelvis, 1] }, { y: HIP + 104, w: 160, d: 117, z: -13, cut: -1, bones: [BONE.pelvis, BONE.pelvis, 1] }], 0, 0.85);
}

/** What people hold. Things in a fist are built in grip space: the handle along y towards the thumb, z through the palm. */
function props(S: Sculpt, detail: Detail) {
  const R = REST[0], near = detail === 2, n = near ? 9 : 6;
  const grip = (s: number) => { const wx = s * R.shoulder[0] * 1000, wy = (R.shoulder[1] - R.upper - R.fore) * 1000, wz = R.shoulder[2] * 1000; return (x: number, y: number, z: number): [number, number, number] => [wx + x - 20 * s, wy - z - 57, wz + y + 41]; };
  const steel = fixed(STEEL), right = grip(-1), left = grip(1);
  /** Sections along the handle: y, radius. */
  const turned = (place: ReturnType<typeof grip>, bone: number, rows: [number, number, number?, Ink?][], sides = n, squash = 1, dz = 0) => S.grid(sides, rows.length - 1, (i, j) => {
    const a = (i * 2 * PI) / sides, [y, r, shade, ink] = rows[j], [x, py, z] = place(r * sin(a), y, dz + r * squash * cos(a)); return { x, y: py, z, shade, ink, w: [bone, bone, 1] };
  }, true);
  if (near) {
    const x = R.shoulder[0]*1000, y = (R.shoulder[1]-R.upper-R.fore)*1000+12, z = R.shoulder[2]*1000;
    const gold = fixed(0xffbd50,2.3), face = fixed(0xffefc1);
    S.part = PART.watch; S.ink = gold;
    turned((u,v,w)=>[x+u,y+v,z+w], BONE.handL, [[-14,24],[-11,33],[10,33],[13,25]],12);
    turned((u,v,w)=>[x+v,y+u,z+w], BONE.handL, [[26,24],[39,24],[41,20],[41,.1,1,face]],16);
    turned((u,v,w)=>[x+v,y+u,z+w], BONE.handL, [[41,17,1,face],[42,.1,1,face]],12);
    S.ink = fixed(0x412818);
    for (const [dy,dz] of [[-7,9],[13,4]]) S.grid(1,1,(i,j)=>({
      x:x+43, y:y+dy*i+dz*j*.18, z:z+dz*i-dy*j*.18, w:[BONE.handL,BONE.handL,1],
    }),false,false);
  }
  S.part = PART.torch;
  const tube = fixed(0x173a42), band = fixed(0xe4bc76), lens = fixed(0xffe9b5,6);
  S.ink = tube;
  turned(right,BONE.handR, near ?
    [[-76,1],[-74,19],[-64,19,1,band],[-61,19],[60,18],[70,21],[84,31],[94,31,1,band],[98,32],[122,32],[LENS,27,1,steel],[LENS,21,1,lens],[LENS,.1,1,lens]] :
    detail ? [[-74,17],[65,17],[85,31],[118,31],[LENS,24,1,lens],[LENS,.1,1,lens]] :
      [[-74,19],[LENS,29],[LENS,.1,1,lens]], near?10:detail?6:3);
  if (!detail) return;
  S.part = PART.finger; S.ink = SKIN; S.bones = [BONE.handL,BONE.handL,1];
  S.tube(near?7:4,[[158,661,-16,10],[157,602,-15,9],[150,573,-15,8],[149,567,-15,2]]);
  S.part = PART.cutlery; S.ink = steel;
  // fork in the right hand, knife in the left
  turned(right, BONE.handR, [[-55, 1], [-52, 6], [45, 5], [70, 4], [95, 11], [150, 11, 1.2], [152, 1]], 4, 0.3);
  turned(left, BONE.handL, [[-55, 1], [-52, 6], [45, 6], [50, 9], [150, 8, 1.25], [168, 1]], 4, 0.25);
  S.part = PART.cookware;
  const iron = fixed(0x17171a), wood = fixed(0x3a2a1e);
  turned(left, BONE.handL, [[-50, 1, 1, wood], [-48, 11, 1, wood], [60, 10, 1, wood], [62, 7], [170, 7]], near ? 6 : 4, 1, 0);
  // the pan lies beyond the handle and opens towards -z of the grip, which is up when the handle is held level
  S.ink = iron;
  const pan = near ? 12 : 8;
  S.grid(pan, 4, (i, j) => { const a = (i * 2 * PI) / pan, [r, z, shade] = [[2, 22, 0.8], [112, 22, 0.8], [128, -18, 1], [124, -18, 1.4], [108, 14, 1.8]][j], [x, y, pz] = left(r * sin(a), 292 + r * cos(a), z); return { x, y, z: pz, shade, w: [BONE.handL, BONE.handL, 1] }; }, true, false);
  S.grid(pan, 1, (i, j) => { const a = (i * 2 * PI) / pan, r = j ? 108 : 2, [x, y, z] = left(r * sin(a), 292 + r * cos(a), 14); return { x, y, z, shade: 2, w: [BONE.handL, BONE.handL, 1] }; }, true, false);
  // spatula
  turned(right, BONE.handR, [[-50, 1, 1, wood], [-48, 9, 1, wood], [70, 8, 1, wood], [72, 4, 1, steel], [210, 4, 1, steel], [215, 34, 1, steel], [300, 38, 1.2, steel], [302, 1, 1, steel]], 4, 0.12);
  // a folded cloth under the open right hand
  S.part = PART.cloth; S.ink = fixed(0xc9d6da);
  const wx = -R.shoulder[0] * 1000, wy = (R.shoulder[1] - R.upper - R.fore) * 1000, wz = R.shoulder[2] * 1000;
  S.grid(near ? 4 : 2, near ? 4 : 2, (i, j) => { const m = near ? 4 : 2, u = i / m, v = j / m; return { x: wx + 15 + 9 * (0.5 + 0.5 * sin(u * 9 + v * 5)) * (near ? 1 : 0.5), y: wy - 25 - 170 * v, z: wz - 80 + 175 * u, shade: 0.9 + 0.12 * sin(u * 7) * cos(v * 6), w: [BONE.handR, BONE.handR, 1] }; }, false, false);
  // on the free bone: a round tray with two glasses, and an open book
  const free: [number, number, number] = [BONE.prop, BONE.prop, 1];
  S.part = PART.tray; S.bones = free; S.ink = fixed(0x8f9094);
  const tray = near ? 14 : 10;
  S.grid(tray, 4, (i, j) => { const a = (i * 2 * PI) / tray, [r, y, shade] = [[2, 0, 1], [160, 0, 1], [168, 9, 1.25], [165, 10, 0.9], [150, 3, 0.95]][j]; return { x: r * sin(a), y, z: r * cos(a), shade }; }, true, false);
  S.grid(tray, 1, (i, j) => { const a = (i * 2 * PI) / tray, r = j ? 150 : 2; return { x: r * sin(a), y: 3, z: r * cos(a), shade: 1.1 }; }, true, false);
  for (const [gx, gz, drink] of [[-55, 35, 0xd98a2b], [62, -30, 0xb8d9c8], [5, -80, 0xc43d3a]] as const) {
    const sides = near ? 7 : 5;
    S.grid(sides, 3, (i, j) => { const a = (i * 2 * PI) / sides, [r, y] = [[24, 3], [30, 92], [30, 118], [2, 92]][j]; return { x: gx + r * sin(a), y, z: gz + r * cos(a), ink: j === 2 ? fixed(0xdfe9ea) : fixed(drink), shade: j === 0 ? 0.7 : 1 }; }, true);
  }
  S.part = PART.shaker; S.ink = steel;
  const can: [number, number, number?][] = near ? [[-98, 1], [-96, 33, 0.8], [-40, 37], [32, 41], [36, 42, 1.3], [40, 40, 0.8], [68, 30], [72, 24, 0.8], [104, 22], [108, 1]] : [[-96, 33], [36, 41], [72, 26], [108, 2]];
  S.grid(n, can.length - 1, (i, j) => { const a = (i * 2 * PI) / n, [y, r, shade] = can[j]; return { x: r * sin(a), y, z: r * cos(a), shade }; }, true);
  S.part = PART.book;
  const cover = cloth(INK.hat), paper = fixed(0xe9e4d6), lines = near ? 10 : 2;
  for (const s of [-1, 1]) {
    // boards open towards +z; the pages carry faint lines
    S.grid(1, 1, (i, j) => ({ x: s * (4 + i * 146), y: (j - 0.5) * 216, z: -8 + i * 36, ink: cover, cut: -1 }), false, false);
    S.grid(1, lines, (i, j) => ({ x: s * (3 + i * 140), y: (j / lines - 0.5) * 204, z: -4 + i * 36, ink: paper, shade: near && j % 2 && j < lines ? 0.78 : 1 }), false, false);
  }
}

const made = new Map<string, THREE.BufferGeometry>();
/** The whole figure with everything anybody might wear or hold, in the rest pose. */
function buildBody(female: boolean, detail: Detail) {
  const key = `${female}${detail}`, old = made.get(key); if (old) return old;
  const S = new Sculpt();
  torso(S, female, detail); limbs(S, female, detail); head(S, female, detail); clothes(S, female, detail); if (!female) props(S, detail);
  const g = S.finish(); made.set(key, g);
  return g;
}

/** Men and women in one geometry, so that a level of detail is one draw call: the part numbers of the women are raised by 32. */
export function buildBoth(detail: Detail) {
  const key = `both${detail}`, old = made.get(key); if (old) return old;
  const man = buildBody(false, detail), woman = buildBody(true, detail), g = new THREE.BufferGeometry(), n = man.getAttribute('position').count;
  for (const name of Object.keys(man.attributes)) {
    const a = man.getAttribute(name), b = woman.getAttribute(name), v = new Float32Array(a.array.length + b.array.length); v.set(a.array as Float32Array); v.set(b.array as Float32Array, a.array.length);
    if (name === 'skin') for (let i = 3; i < v.length; i += 4) {
      const part = v[i];
      if (i >= a.array.length) v[i] += 32;
      else if (part >= PART.cap && part <= PART.glasses || part >= PART.shaker && part <= PART.openL || part === PART.torch || part === PART.finger) v[i] += 64;
    }
    g.setAttribute(name, new THREE.BufferAttribute(v, a.itemSize));
  }
  const i = man.index!, j = woman.index!, index = new Uint32Array(i.count + j.count); index.set(i.array); for (let k = 0; k < j.count; k++) index[i.count + k] = j.array[k] + n;
  g.setIndex(new THREE.BufferAttribute(index, 1)); const skin = g.getAttribute('skin');
  let shared = 0;
  for (let k = 0; k < i.count; k += 3) if (skin.getW(index[k]) >= 64) shared++;
  g.userData.triangles = [i.count / 3, j.count / 3 + shared];
  made.set(key, g); return g;
}
