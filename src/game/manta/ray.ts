import * as T from 'three/webgpu';
import { attribute, cameraPosition, float, mix, normalWorld, positionGeometry, positionWorld, sin, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { Kit, type V3 } from '../../assets/kit';
import { day } from '../../world/daylight';
import type { plankton } from './lamp';
import { dapple } from '../fish/material';

const { sin: s, cos, PI, abs, pow, exp } = Math;
const V = T.Vector3;

// Leading and trailing edges, in metres. Local forward is -Z.
function chord(x: number) {
  const r = abs(x) / 5;
  const lead = -1.68 + 2.58 * pow(r, 1.63) - .11 * exp(-((r - .19) ** 2) * 95);
  const aft = .9 + 1.28 * (1 - r) ** 2 - .43 * s(PI * r) + .18 * exp(-r * r * 180);
  return [lead, aft];
}
function skin(x: number, a: number): V3 {
  const [l, h] = chord(x), u = (1 - cos(a)) / 2, r = abs(x) / 5;
  const y = (.155 * (1 - r) + .29 * exp(-x * x * .93)) * s(a) * (1.34 - .85 * u);
  return [x, y + .065 * r - .08 * u + .08 * s(PI * u), l + (h - l) * u];
}

function surface(w: number, n: number, point: (i: number, j: number) => V3) {
  const pos = [], ix = [];
  for (let i = 0; i <= w; i++) for (let j = 0; j <= n; j++) {
    pos.push(...point(i / w, j / n));
    const k = i * (n + 1) + j;
    if (i && j) ix.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}

export function anatomy(level: number) {
  const k = new Kit(), near = level === 2, n = [8, 16, 36][level], dark = 0x132734, ivory = 0xb9c9c6;
  const blob = (p: V3, size: V3, c: number) => k.add(new T.SphereGeometry(1, near ? 14 : 7, near ? 9 : 4).scale(...size).translate(...p), 'paint', c);
  const tube = (path: V3[], r: number, c: number) => k.add(new T.TubeGeometry(new T.CatmullRomCurve3(path.map(p => new V(...p))), near ? 16 : 6, r, near ? 7 : 4), 'paint', c);
  k.add(surface(n * 2, n, (u, a) => skin(10 * u - 5, a * PI * 2)), 'wood', dark);
  blob([0, -.066, -1.56], [.792, .162, .32], 0x061021);
  for (const side of [-1, 1]) {
    // A rolled horn, pale on the inside. Its leading lip turns in towards the mouth.
    const horn = (t: number, u: number): V3 => {
      const a = u * (2.2 + 2.45 * t) - .82, r = .28 - .111 * t;
      return [side * (.79 + .18 * s(t * 3.6) + r * s(a)), .035 + r * cos(a) - .31 * s(t * 2.6), -1.38 - 1.28 * t + .09 * cos(a)];
    };
    k.add(surface(n, n / 2, horn), 'paint', 0x294052);
    tube(Array.from({ length: 17 }, (_, i) => horn(i / 16, 0)), .019, 0xab8659);
    tube(Array.from({ length: 17 }, (_, i) => horn(i / 16, 1)), .012, 0x788a8a);
    if (!level) continue;
    blob([side * .93, .035, -1.53], [.205, .173, .25], dark);
    blob([side * 1.096, .046, -1.62], [.083, .109, .11], 0xd6a15a);
    blob([side * 1.14, .05, -1.649], [.056, .078, .076], 0x050c16);
    blob([side * 1.181, .086, -1.673], [.014, .019, .018], 0xefefde);
    if (near) for (let i = 0; i < 5; i++) {
      const u = .24 + i * .057;
      tube([.33, .6, .98, 1.22].map(x => skin(side * x, -Math.acos(1 - 2 * u) - .09 * s(2.6 * x))), .022, 0x172d36);
    }
  }
  if (level) for (const side of [-1, 1]) {
    const p: V3[] = [];
    for (let i = -8; i <= 8; i++) p.push([i * .087, -.07 + side * (.14 - .0009 * i * i), -1.82 + .0017 * i * i]);
    tube(p, .046, side < 0 ? ivory : 0x556275);
  }
  k.add(surface(n, 5, (u, v) => [(.052 - .049 * u) * s(2 * PI * v), .01 + (.066 - .062 * u) * cos(2 * PI * v), 2 + 4.5 * u]), 'paint', dark);
  for (const a of [-1, 1]) k.face([[a * .08, .06, 1.43], [0, .48, 2.02], [0, .12, 1.97], [a * .045, .03, 2.28]], 'paint', dark);
  return k.merge();
}

/** Paint on a flat pattern, also used for the field guide illustration. */
function pattern() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.translate(1024, 512); g.scale(200, 200);
  // Tapered veins, with a single continuous highlight along each one.
  for (const sign of [-1, 1]) {
    g.save(); g.scale(sign, 1);
    for (let j = 0; j < 4; j++) {
      const path = new Path2D();
      for (let side of [-1, 1]) for (let i = 0; i <= 160; i++) {
        const u = side < 0 ? i / 160 : 1 - i / 160, x = u * [4.96, 4.67, 4.14, 2.97][j];
        const [l, h] = chord(x);
        const t = .078 + j * .142 + .23 * exp(-x * x * 1.9) + .055 * s(x * 3.7 + j * .58) * exp(-x * .61);
        const width = [.048, .019, .032, .014][j] * (1 - u) ** .65 * (1.3 - .36 * cos(9 * x + j));
        path.lineTo(x, l + (h - l) * t + side * width);
      }
      const gold = g.createLinearGradient(0, 0, 4.9, 0);
      ['#b57c32', '#ffda91', '#cf8834', '#ffd88e', '#bc802d'].forEach((c, i) => gold.addColorStop(i / 4, c));
      g.fillStyle = gold; g.fill(path);
    }
    g.restore();
  }
  const map = new T.CanvasTexture(c); map.flipY = false;
  return map;
}

export function portrait() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 380;
  const g = c.getContext('2d')!;
  g.translate(317, 145); g.scale(60, 52);
  g.strokeStyle = '#f3d590'; g.lineWidth = .037; g.beginPath(); g.moveTo(0, 2); g.bezierCurveTo(0, 3, 1.6, 3, .85, 4.3); g.stroke();
  const colour = g.createLinearGradient(-3, -2, 2, 2);
  ['#a5752e', '#ffe7a3', '#af7930', '#f6cf73'].forEach((v, i) => colour.addColorStop(i / 3, v));
  for (const side of [-1, 1]) {
    g.save(); g.scale(side, 1);
    g.fillStyle = colour; g.beginPath(); g.moveTo(0, -1.63);
    g.lineTo(.63, -1.7); g.quadraticCurveTo(1, -2, .69, -2.58); g.quadraticCurveTo(1.25, -2.3, 1.11, -1.6);
    for (let x = 1.12; x <= 5; x += .02) g.lineTo(x, chord(x)[0]);
    for (let x = 5; x >= 0; x -= .02) g.lineTo(x, chord(x)[1]);
    g.lineTo(-.01, 2.34); g.fill(); g.stroke();
    g.strokeStyle = '#634a2f'; g.lineWidth = .04;
    for (let j = 0; j < 3; j++) { g.beginPath(); g.moveTo(.06, -.5 + j * .32); g.bezierCurveTo(1, -2 + j * .44, 2.4, -.83 + j * .32, 4.61, .73 + j * .04); g.stroke(); }
    g.restore();
  }
  return c.toDataURL();
}

export function ray(lamp: ReturnType<typeof plankton>) {
  const material = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
  const phase = uniform(0), swing = uniform(1), lit = uniform(0), curl = uniform(0);
  const p = positionGeometry, r = p.x.abs().div(5), u = r.mul(r), a = phase.sub(r.mul(1.65)).sub(p.z.mul(.3));
  const flap = sin(a).add(sin(a.mul(2)).mul(.19)).mul(swing).mul(u);
  const tail = smoothstep(2, 6.5, p.z).mul(sin(phase.sub(p.z.mul(.8)))).mul(.64);
  const length = p.z.sub(2).max(0), bend = length.mul(.65);
  material.positionNode = vec3(p.x.mul(float(1).sub(flap.mul(flap).mul(.034))).add(tail), p.y.add(flap).add(bend.cos().oneMinus().mul(curl).div(.65)),
    p.z.add(sin(bend).div(.65).sub(length).mul(curl)));
  const tint = attribute('tint', 'vec3'), top = attribute('mat', 'float').lessThan(.5), mark = texture(pattern(), p.xz.div(vec2(10.24, 5.12)).add(.5));
  const sun = normalWorld.dot(day.sun).max(0), caustic = dapple(positionWorld.xz);
  const delta = positionWorld.sub(lamp.origin), distance = delta.length();
  const cone = smoothstep(lamp.cone.x, lamp.cone.y, delta.normalize().dot(lamp.axis))
    .mul(smoothstep(lamp.cone.z.add(8), lamp.cone.z.mul(.61), distance)).mul(lit);
  const beam = vec3(1.18, 2.4, 2.25).mul(cone).mul(normalWorld.y.mul(.36).add(.89));
  const belly = smoothstep(.02, -.12, p.y).mul(smoothstep(22, 47, cameraPosition.distance(positionWorld))).mul(lit);
  const light = beam.add(vec3(11, 15, 14).mul(belly)).add(vec3(.036, .077, .118).mul(day.level.oneMinus()).add(day.skyLight.mul(normalWorld.y.mul(.11).add(.22)).add(day.sunLight.mul(sun).mul(caustic).mul(.32))));
  const pigment = mix(vec3(.49, .59, .58), tint.mul(mark.b.mul(2).add(1)), smoothstep(-.05, .04, p.y));
  const glint = sin(p.x.mul(4).add(phase).add(p.z.mul(6))).mul(.16).add(.84);
  const gilt = vec3(1, .56, .145).mul(glint).mul(day.daylight.mul(-.38).add(1.24)).mul(mark.r.pow(1.45));
  material.colorNode = top.select(pigment.mul(light).add(gilt.mul(smoothstep(0, .09, p.y))), tint.mul(light));
  const levels = [0, 1, 2].map(i => new T.Mesh(anatomy(i), material)), body = new T.Group();
  body.add(...levels);
  return { body, levels, phase, swing, lit, curl };
}
