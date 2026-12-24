import * as THREE from 'three/webgpu';
import { details as west_pool } from '../../details/west_pool_bar';
import { details as lounge_bar } from '../../details/lobby_lounge';
import { details as beach_bar } from '../../details/beach_bar';
import { details as daybreak } from '../../details/daybreak_bar';
import type { Game } from '../game';
import type { People, Resident } from '../people/system';
import type { People as Crowd } from '../people/crowd';
import { DISH, MENUS } from '../people/life/lines';
import { Glass, Sip, sound } from './glass';
import { local, type Place } from './seats';
import { quote, t, t as say } from '../../world/language';

const V = THREE.Vector3, { smoothstep: ease } = THREE.MathUtils;
const { sin, cos, PI } = Math;

// Measure both rims of the worktop along the stool's axis. The beach bar is stretched.
const decor: Record<string,typeof west_pool> = { west_pool, lounge_bar, beach_bar, daybreak };
export function counter(game: Game, seat: Place, sign: number) {
  const { physics } = game.ctx.world;
  let first = 0, last = 0, y = 0;
  for (let i = 30; i <= 170; i += 2) {
    const p = local(seat,0,0,i/100), top = physics.floor(p.x,p.z,p.y+.41);
    if (top-p.y < .26 || top-p.y > .37) continue;
    if (!first) first = i/100;
    last = i/100; y = top;
  }
  const bar = game.ctx.world.placed.find(p => p.item.id === seat.venue)!;
  const obstacles = [];
  for (const d of decor[seat.venue]) {
    const p = new V(d.x,d.y,d.z).applyMatrix4(bar.matrix);
    if (Math.abs(p.y-y) < .015 && p.distanceToSquared(seat.position)<2.6)
      obstacles.push({ p, r: /menu|snacks|lantern|shakers|tumblers/.test(d.item) ? .115 : /fruit|draught|espresso/.test(d.item) ? .24 : .075 });
  }
  if (seat.venue === 'beach_bar') for (let i = 0; i < 6; i++) {
    const a = (i+.5)*PI/3;
    obstacles.push({ p: new V(1.602*sin(a),1.1,1.602*cos(a)).applyMatrix4(bar.matrix), r:.13 });
  }
  const at = new V();
  let best = -Infinity, side = 0;
  for (const offset of [.12,.17,.22,.26,.09]) for (const depth of [.145,.105,.19,.24]) {
    const p = local(seat,sign*offset,0,first+depth).setY(y+.001);
    let gap = .15;
    for (const o of obstacles) gap = Math.min(gap,p.distanceTo(o.p)-o.r);
    const score = gap-.18*offset-.17*Math.abs(.145-depth);
    if (score > best) { best = score; at.copy(p); side = sign*offset; }
  }
  const stand = local(seat,side+.12,0,last+.235);
  return { at, stand };
}

/** A trip from the back bar to a particular stool and back. */
class Trip {
  private home: THREE.Vector3; private prep: THREE.Vector3; private front: THREE.Vector3;
  private centre?: THREE.Vector3;
  private duration: number;
  private t = 0;
  private take: boolean;
  private hand = { height: 1.2, reach: 0, mix: 0, carrying: false };
  private glass?: Glass;
  private at: THREE.Vector3;
  constructor(private game: Game, private people: People, readonly staff: Resident, readonly seat: Place, private index: number, at: THREE.Vector3, stand: THREE.Vector3, glass?: Glass) {
    this.glass = glass; this.take = !!glass; this.at = at;
    if (glass) glass.clearing = true;
    staff.serving = true; staff.who.talking = 0;
    this.home = staff.post!.position;
    this.front = stand.clone().setY(this.home.y);
    this.prep = this.home.clone().addScaledVector(new V(sin(staff.base),0,cos(staff.base)),seat.venue === 'lounge_bar' ? -.52 : -.31);
    if (seat.venue === 'lounge_bar') {
      this.centre = this.home.clone().addScaledVector(new V(sin(staff.base),0,cos(staff.base)),-2.17);
    }
    this.duration = Math.max(.65,this.front.distanceTo(this.prep)*.87);
  }
  private body() {
    const f = this.staff.who.figure;
    return f && (this.people.crowd as Crowd).inspect(f)?.body;
  }
  end() {
    const r = this.staff, w = r.who, b = this.body();
    if (b) b.service = undefined;
    r.serving = false; w.position.copy(this.home); w.face.copy(this.home); w.face.y += 1.58;
    w.speed = 0; w.angle = r.base; w.gaze = null; w.action = 'stand'; w.show();
    if (this.glass) this.glass.remove();
  }
  private path(start: THREE.Vector3, end: THREE.Vector3, u: number) {
    const p = this.staff.who.position;
    p.lerpVectors(start,end,u);
    if (this.centre) {
      const radius = THREE.MathUtils.lerp(start.distanceTo(this.centre),end.distanceTo(this.centre),u);
      p.sub(this.centre).setLength(radius).add(this.centre);
    }
  }
  update(dt: number, here: boolean, glasses: Glass[]) {
    const { who: w, base } = this.staff, { seat, at, hand, front, home, prep, duration } = this;
    const b = this.body(), t = this.t += dt, lead = this.take ? 0 : 4.25, reach = t-lead-duration;
    const face = seat.angle + PI, p = w.position, before = p.clone();
    if (b) b.service = hand;
    w.gaze = null; hand.reach = 0;
    if (t < lead) {
      this.path(home,prep,ease(t,0,.66));
      w.turn(base+PI-.73,dt,5.5); w.action = t < .46 ? 'stand' : 'mix';
      hand.mix = (t-.46)*2.08;
    } else if (reach < 0) {
      this.path(this.take ? home : prep,front,ease(t-lead,0,duration));
      w.turn(reach > -.5 ? face : Math.atan2(p.x-before.x,p.z-before.z),dt,6);
      w.action = reach > -.43 ? 'serve' : 'walk';
      if (!this.take && !this.glass) this.glass = new Glass(this.game,seat,MENUS.drink[this.index][0],at,front);
    } else if (reach < 2) {
      p.copy(front); w.turn(face,dt,6); w.action = 'serve'; w.gaze = at;
      const u = this.take ? 2-reach : reach;
      hand.reach = ease(u,0,.88)*(1-ease(u,1.14,1.84));
    } else if (reach < 2+duration) {
      this.path(front,home,ease(reach-2,0,duration));
      w.turn(reach > 1.6+duration ? base : Math.atan2(p.x-before.x,p.z-before.z),dt,6);
      w.action = reach < 1.6+duration ? 'walk' : 'stand';
    } else {
      this.end(); return true;
    }
    w.speed = w.action === 'walk' ? p.distanceTo(before)/dt : 0;
    w.face.copy(p); w.face.y += 1.58;
    const g = this.glass;
    hand.carrying = !!g && t >= lead && (!this.take || reach > .87);
    if (g && t >= lead) {
      // On a deep bar slide the last few inches along the polished top.
      const u = this.take ? 2-reach : reach, slide = ease(u,.7,1.12);
      const height = at.y-home.y + .135*(1-ease(u,.1,.81));
      hand.height = height+g.grip.y;
      const d = .32 + .39*hand.reach;
      const carry = new V(-.12*cos(w.angle)+d*sin(w.angle),height,.12*sin(w.angle)+d*cos(w.angle)).add(p);
      g.root.position.lerpVectors(carry,at,slide);
      if (this.take && reach >= .9 && g.clearing && glasses.includes(g)) {
        glasses.splice(glasses.indexOf(g),1);
        if (here && !g.left) this.game.say(quote(say('调酒师', 'Bartender'), say('还想再来一杯吗？', 'Would you like another?')),3);
      }
      if (!this.take && reach >= 1.12) {
        g.put(); glasses.push(g); this.glass = undefined;
        if (here) { sound(false); this.game.say(quote(say('调酒师', 'Bartender'), MENUS.drink[this.index][1]),2.8); }
      }
    }
    return false;
  }
}

export class Bars {
  readonly glasses: Glass[] = [];
  private trips: Trip[] = [];
  sip?: Sip;
  constructor(private game: Game, private people: People, private rise: () => void) {}
  private staff(s: Place) {
    return this.people.residents.filter(r => r.post?.venue === s.venue && r.post.menu === 'drink')
      .sort((a,b) => a.post!.position.distanceToSquared(s.position)-b.post!.position.distanceToSquared(s.position))[0];
  }
  private busy(s: Place) { return this.trips.some(t => t.seat.venue === s.venue); }
  order(s: Place, index: number) {
    const staff = this.staff(s), here = this.glasses.filter(g => g.seat === s);
    if (!staff || this.busy(s) || here.length >= 2 || this.game.mode || this.people.reserved !== s) return;
    const side = here.length && here[0].at.clone().sub(s.position).dot(local(s,1,0,0).sub(s.position)) > 0 ? -1 : 1;
    const { at, stand } = counter(this.game,s,side);
    this.trips.push(new Trip(this.game,this.people,staff,s,index,at,stand));
    this.game.say(quote(t('调酒师', 'Bartender'), t(`好的，${MENUS.drink[index][0]}，请稍等。`, `${DISH[MENUS.drink[index][0]]}, certainly. One moment, please.`)),2.7);
  }
  menu(s: Place) {
    const r = this.staff(s); if (!r || this.busy(s)) return;
    const full = this.glasses.filter(g => g.seat === s).length >= 2;
    const options = full ? [] : MENUS.drink.map(m => DISH[m[0]]);
    this.game.choose(t('调酒师 · 全包酒单', 'Bartender · all-inclusive drinks'),[...options, t('和调酒师聊聊', 'Chat with the bartender'), t('起身', 'Stand up')], i => {
      if (i === null || this.people.reserved !== s || this.game.mode || r.serving) return;
      if (i === options.length) this.people.chat(r.who);
      else if (i === options.length+1) this.rise();
      else this.order(s,i);
    },t('不用了', 'No, thank you'));
  }
  focus(s: Place) {
    const { intent } = this.game.ctx.input;
    const yaw = intent.yaw-s.angle-PI;
    let best = .85, target: Glass | undefined;
    for (const g of this.glasses) {
      if (g.seat !== s || g.clearing || !g.left) continue;
      const d = g.at.clone().sub(this.game.controller.eye);
      const gap = Math.acos(THREE.MathUtils.clamp((-d.x*sin(intent.yaw)-d.z*cos(intent.yaw))/Math.hypot(d.x,d.z),-1,1));
      if (gap < best && intent.pitch < -.39) { target = g; best = gap; }
    }
    if (target) return { prompt: t('喝一口', 'Take a sip'), act: () => { this.sip = new Sip(this.game,target); } };
    if (Math.abs(yaw) < 1.07 && intent.pitch > -1.08 && !this.busy(s)) return { prompt: t('点饮品或聊天', 'Order or chat'), act: () => this.menu(s) };
    return null;
  }
  update(dt: number, current?: Place) {
    if (this.sip) {
      if (this.sip.glass.seat !== current) { this.sip.glass.put(); this.sip.glass.tilt(0,0); this.sip = undefined; }
      else if (this.sip.update(dt)) this.sip = undefined;
    }
    for (let i = this.trips.length-1; i >= 0; i--) {
      const t = this.trips[i];
      if (t.update(dt,t.seat === current,this.glasses)) this.trips.splice(i,1);
    }
    for (const g of this.glasses) {
      g.root.visible = g.at.distanceToSquared(this.game.controller.eye) < 24*24;
      if (g.clearing || this.sip?.glass === g) continue;
      if (g.seat === current && g.left) { g.idle = 0; continue; }
      if ((g.idle += dt) < (g.left ? 18 : 3) || this.busy(g.seat)) continue;
      const r = this.staff(g.seat);
      if (r) {
        this.trips.push(new Trip(this.game,this.people,r,g.seat,-1,g.at,g.stand,g));
      }
    }
  }
  clear() {
    for (const g of this.glasses) g.remove();
    for (const t of this.trips) t.end();
    this.sip = undefined; this.glasses.length = this.trips.length = 0;
  }
}
