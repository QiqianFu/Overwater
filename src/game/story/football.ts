import * as THREE from 'three/webgpu';
import { rng } from '../../spike/geometry';
import type { Game } from '../game';
import { wrap } from '../people/life/person';
import type { Crowd, Figure } from '../people/types';

/** Half the part of the pitch they use, in the space of its model; how far away they are still there; the ball's radius. */
const WIDE = 7.2, LONG = 13, REACH = 85, BALL = 0.11, RUN = 3.6;
interface Player { f: Figure; x: number; z: number; vx: number; vz: number; tx: number; tz: number; wait: number }

/** Staff who play football after work, at dusk: they pass a ball around while Haris looks on. Everything lies in the plane of the pitch. */
export class Football {
  readonly players: Player[] = []; readonly ball: THREE.Mesh;
  private m: THREE.Matrix4; private turn: number; private floor: number; private random = rng(11); private p = new THREE.Vector3(); private last = new THREE.Vector3(); private axis = new THREE.Vector3();
  private bx = 0; private bz = 0; private ux = 0; private uz = 0; private owner = 0; private from = -1; private keep = 1.5;

  constructor(private game: Game, private crowd: Crowd) {
    const { world, scene } = game.ctx, q = world.placed.find((o) => o.item.id === 'football')!; this.m = q.matrix; this.turn = q.item.angle; this.floor = q.matrix.elements[13] + 0.045;
    // white with one broad dark band: seen from the bench it only has to roll
    const g = new THREE.SphereGeometry(BALL, 16, 12), n = g.getAttribute('position').count, tint = new Float32Array(n * 3); for (let i = 0; i < n; i++) tint.fill(Math.abs(g.getAttribute('position').getY(i)) < 0.025 ? 0.05 : 0.82, i * 3, i * 3 + 3); g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    this.ball = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6 })); this.ball.visible = false; scene.add(this.ball);
  }
  private spot(w: Player) { w.tx = (this.random() * 2 - 1) * WIDE; w.tz = (this.random() * 2 - 1) * LONG; w.wait = 2 + this.random() * 3; }
  private start() {
    for (let i = 0; i < 5; i++) { const w: Player = { f: this.crowd.add({ seed: 710 + i * 7, role: 'staff', female: false, outfit: { shirt: i % 2 ? 0xe8e2d0 : 0xd9772f, trousers: 0x2c3b55 } }), x: (i % 2 ? 1 : -1) * (2 + i), z: (i - 2) * 4.5, vx: 0, vz: 0, tx: 0, tz: 0, wait: 0 }; w.f.casual = true; this.spot(w); this.players.push(w); }
    this.bx = this.players[0].x; this.bz = this.players[0].z + 0.5; this.owner = 0; this.keep = 1; this.ball.visible = true;
  }
  stop() { if (!this.players.length) return; for (const w of this.players) this.crowd.remove(w.f); this.players.length = 0; this.ball.visible = false; }

  update(dt: number, on: boolean) {
    const eye = this.game.ctx.camera.position, far = Math.hypot(eye.x - this.m.elements[12], eye.z - this.m.elements[14]); if (!on || far > REACH) return this.stop(); if (!this.players.length) this.start();
    const step = Math.min(dt, 0.05), o = this.players[this.owner], near = Math.hypot(this.bx - o.x, this.bz - o.z);
    if (this.from < 0) {
      // he takes the ball along at his feet, then plays it to somebody who has room
      const v = Math.hypot(o.vx, o.vz); if (v > 0.2) { const k = 1 - Math.exp(-step * 9); this.bx += (o.x + (o.vx / v) * 0.55 - this.bx) * k; this.bz += (o.z + (o.vz / v) * 0.55 - this.bz) * k; }
      if ((this.keep -= step) <= 0) {
        let to = -1, best = -Infinity; this.players.forEach((w, i) => { const d = Math.hypot(w.x - this.bx, w.z - this.bz); if (i === this.owner || d < 3) return; const s = this.random() * 6 - Math.abs(d - 8); if (s > best) { best = s; to = i; } });
        if (to < 0) this.keep = 0.4; else { const w = this.players[to], d = Math.hypot(w.x - this.bx, w.z - this.bz), speed = 5 + d * 0.45, t = d / speed, ax = w.x + w.vx * t * 0.7 - this.bx, az = w.z + w.vz * t * 0.7 - this.bz, L = Math.hypot(ax, az) || 1; this.ux = (ax / L) * speed; this.uz = (az / L) * speed; this.from = this.owner; this.owner = to; }
      }
    } else {
      const slow = Math.exp(-step * 0.55); this.ux *= slow; this.uz *= slow; this.bx += this.ux * step; this.bz += this.uz * step;
      if (Math.abs(this.bx) > WIDE + 1) this.ux = -Math.sign(this.bx) * Math.abs(this.ux) * 0.5; if (Math.abs(this.bz) > LONG + 1) this.uz = -Math.sign(this.bz) * Math.abs(this.uz) * 0.5;
      if (near < 0.75) { this.from = -1; this.ux = this.uz = 0; this.keep = 0.9 + this.random() * 1.8; this.spot(o); }
    }
    this.players.forEach((w, i) => {
      const chasing = i === this.owner && this.from >= 0; if (!chasing && (w.wait -= step) < 0) this.spot(w);
      const gx = chasing ? this.bx + this.ux * 0.25 : w.tx, gz = chasing ? this.bz + this.uz * 0.25 : w.tz, d = Math.hypot(gx - w.x, gz - w.z), want = d < 0.4 ? 0 : Math.min(chasing ? RUN * 1.15 : i === this.owner ? RUN * 0.8 : RUN * 0.72, d * 1.6); let ax = d ? ((gx - w.x) / d) * want : 0, az = d ? ((gz - w.z) / d) * want : 0;
      for (const q of this.players) if (q !== w) { const x = w.x - q.x, z = w.z - q.z, r = Math.hypot(x, z); if (r < 1.5 && r > 0.01) { ax += (x / r) * (1.5 - r) * 3; az += (z / r) * (1.5 - r) * 3; } }
      const k = 1 - Math.exp(-step * 3.5); w.vx += (ax - w.vx) * k; w.vz += (az - w.vz) * k; w.x += w.vx * step; w.z += w.vz * step;
      const v = Math.hypot(w.vx, w.vz), { f } = w, look = v > 0.5 ? Math.atan2(w.vx, w.vz) : Math.atan2(this.bx - w.x, this.bz - w.z), to = wrap(this.turn + look - f.angle), most = 6 * step; f.angle = wrap(f.angle + Math.max(-most, Math.min(most, to)));
      f.position.set(w.x, 0, w.z).applyMatrix4(this.m).setY(this.floor); f.speed = v * 0.77; f.action = v > (f.action === 'chase' ? 1.5 : 2) ? 'chase' : v > 0.25 ? 'walk' : 'stand'; f.gaze = this.ball.position;
    });
    this.last.copy(this.ball.position); this.p.set(this.bx, 0, this.bz).applyMatrix4(this.m).setY(this.floor + BALL); this.ball.position.copy(this.p); const x = this.p.x - this.last.x, z = this.p.z - this.last.z, way = Math.hypot(x, z); if (way > 1e-4 && way < 1) this.ball.rotateOnWorldAxis(this.axis.set(z / way, 0, -x / way), way / BALL);
  }
}
