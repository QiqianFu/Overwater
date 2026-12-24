import * as THREE from 'three/webgpu';
import type { Controller, Intent } from '../../world/player';
import type { Game } from '../game';
import type { People } from '../people/system';
import { wrap } from '../people/life/person';
import { press } from '../hands/shapes';
import { PRIORITY } from '../hands/rig';
import { local, type Place } from './seats';

const { clamp, smoothstep } = THREE.MathUtils, V = THREE.Vector3;

// Search outward from where the guest walked up. Keep both feet on the same dry floor.
export function landing(game: Game, people: People, seat: Place, start: THREE.Vector3) {
  const { physics } = game.ctx.world, p = new V(), test = new V(), head = local(seat, 0, .74, 0);
  const drop = seat.style === 'pool' ? 0 : seat.kind === 'stool' ? .8 : .44;
  const floor = seat.position.y - drop;
  for (let i = 0; i < 180; i++) {
    const r = .14*Math.sqrt(i), a = 2.4*i, x = start.x + r*Math.cos(a), z = start.z + r*Math.sin(a);
    const y = physics.floor(x,z,floor+.32);
    if (y < .04 || Math.abs(y-floor) > .32 || physics.basin(x,y+.25,z)) continue;
    p.set(x,y,z);
    if (p.distanceToSquared(seat.position) > 6 || !people.clearOfPeople(p) || physics.push(test.copy(p),.13,1.78,.29,true) > .003) continue;
    // Opposing pushes can cancel in a tight gap. Check the actual walking radius too.
    if (physics.push(test.copy(p),.13,1.78,.28,true) > .003) continue;
    if (physics.floor(x,z,y+1.65) > y+.025 || !physics.clear(head, test.set(x,y+1.55,z),false)) continue;
    if (i && !physics.clear(test, new V(start.x,start.y+1.55,start.z),false)) continue;
    if ([[.17,0],[-.17,0],[0,.17],[0,-.17]].every(([dx,dz]) => Math.abs(physics.floor(x+dx,z+dz,y+.35)-y) < .21 && !physics.basin(x+dx,y+.25,z+dz))) return p;
  }
  return null;
}

export class Rest implements Controller {
  readonly mode = 'walk';
  readonly leisure = true;
  readonly eye: THREE.Vector3;
  readonly feet: THREE.Vector3;
  readonly heading: number;
  readonly lying: boolean;
  readonly recline: { back: number; heel: number };
  private from: THREE.Vector3; private to: THREE.Vector3;
  private yaw: number; private pitch: number; private age = 0;
  private phase = 0;
  leaving = false; get ready() { return !this.leaving && this.phase === 1; }
  get bodyVisible() { return this.leaving ? this.phase < .17 : this.phase > .76; }
  get quiet() { return this.lying && this.age > 7; }
  wantsUp = false;
  constructor(readonly seat: Place, readonly exit: THREE.Vector3, private game: Game) {
    const { walker, input: { intent } } = game.ctx;
    this.lying = seat.kind === 'lounger'; this.heading = seat.angle + Math.PI;
    this.recline = { back: seat.style === 'steamer' ? .78 : seat.style === 'hammock' ? .41 : .53,
      heel: seat.style === 'towel' ? .17 : seat.style === 'hammock' ? .23 : 0 };
    this.eye = walker.eye.clone(); this.from = this.eye.clone(); this.feet = seat.position.clone();
    this.to = this.lying ? local(seat, 0, .56 + (this.recline.back-.53)*.55, -.61) : local(seat, 0, .815, seat.kind === 'stool' ? .17 : .133);
    this.yaw = wrap(this.heading-intent.yaw);
    this.pitch = (this.lying ? -.075 : seat.kind === 'stool' ? -.32 : -.2) - intent.pitch;
  }
  rise(p: THREE.Vector3) {
    this.leaving = true; this.phase = 0; this.from.copy(this.eye); this.to.copy(p); this.to.y += 1.65;
    const { intent } = this.game.ctx.input; this.pitch = clamp(intent.pitch,-.42,.34) - intent.pitch;
  }
  update(dt: number, want: Intent) {
    const { input: { intent }, walker } = this.game.ctx;
    this.age += dt;
    if (this.phase < 1) {
      const before = this.phase;
      this.phase = Math.min(1,this.phase + dt/(this.leaving ? .72 : this.lying ? 1.26 : .95));
      const k = smoothstep(this.phase,0,1), step = k - smoothstep(before,0,1);
      this.eye.lerpVectors(this.from,this.to,k);
      this.eye.y += (this.lying ? .25 : .085)*Math.sin(Math.PI*k);
      if (!this.leaving) intent.yaw += this.yaw*step;
      intent.pitch += this.pitch*step;
      if (this.leaving && this.phase === 1) { walker.place(this.to,true); this.game.vehicle = null; }
    }
    if (!this.ready) return;
    if (want.forward || want.right || want.up) this.wantsUp = true;
    const side = this.lying ? 1.24 : 1.8;
    intent.yaw = this.heading + clamp(wrap(intent.yaw-this.heading),-side,side);
    intent.pitch = clamp(intent.pitch,this.lying ? -.74 : -1.46,1.25);
    this.eye.copy(this.to); this.eye.y += Math.sin(this.age*1.48)*.003;
  }
  place() {}
  hands() {
    const { hands } = this.game, seat = this.seat;
    for (const side of [-1,1] as const) hands.claim(side, {
      priority: PRIORITY.vehicle, key: 'rest', ease: .55, still: true,
      write: out => {
        const at = this.lying ? local(seat,side*.276,.085,.075) : local(seat,side*.139,seat.kind === 'stool' ? .16 : .227,.21);
        const f = local(seat,-side*.2,-.08,1).sub(seat.position);
        press(out, hands.toView(at,at), hands.dirToView(f,f), hands.dirToView(new V(0,-1,0),new V()),.31);
        out.real = 1; out.aim = 0;
      },
    });
  }
}
