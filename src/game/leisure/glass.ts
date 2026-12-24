import * as THREE from 'three/webgpu';
import type { Game } from '../game';
import type { SoundPlayer } from '../../world/sound';
import { settings } from '../../menu/store';
import { served } from '../hands/served';
import { grip } from '../hands/pose';
import { PRIORITY } from '../hands/rig';
import { local, type Place } from './seats';

const V = THREE.Vector3, { smoothstep: ease } = THREE.MathUtils;

// Little bubbles and the clink of the heel against the counter, through the island mixer.
export function sound(sip: boolean) {
  const { island } = window as unknown as { island: { sound?: SoundPlayer } };
  const output = island.sound?.audio?.sceneInput;
  if (!output) return;
  const c = output.context;
  for (const [delay,hz,level,length] of sip ? [[0,355,.028,.1],[.075,490,.022,.08],[.14,292,.035,.14],[.245,225,.023,.1]] :
    [[0,370,.035,.07],[.004,1970,.016,.16],[.007,3210,.007,.093]]) {
    const osc = c.createOscillator(), g = c.createGain(), at = c.currentTime+delay;
    osc.frequency.setValueAtTime(hz,at); osc.frequency.exponentialRampToValueAtTime(hz*(sip ? 1.82 : .99),at+length);
    g.gain.setValueAtTime(0,at); g.gain.linearRampToValueAtTime(level*settings.get('volume'),at+.006);
    g.gain.exponentialRampToValueAtTime(.00001,at+length);
    osc.connect(g).connect(output); osc.start(at); osc.stop(at+length); osc.onended = () => g.disconnect();
  }
}

// Same material as the items already drawn during loading. Only the contents move in glass space.
export class Glass {
  readonly root = new THREE.Group();
  private shell: THREE.Mesh; private juice: THREE.Mesh;
  readonly grip; readonly rim; private level: number;
  private still: Float32Array; private next?: Float32Array; private lower = 0;
  left = 5; idle = 0; clearing = false;
  constructor(game: Game, readonly seat: Place, readonly name: string, readonly at: THREE.Vector3, readonly stand: THREE.Vector3) {
    const model = served(name,1,true)!, material = game.hands.items.mesh.material;
    this.shell = new THREE.Mesh(model.body,material);
    this.juice = new THREE.Mesh(model.parts[0],material);
    this.shell.receiveShadow = this.juice.receiveShadow = true;
    this.grip = model.grip; this.rim = model.rim;
    this.level = model.level!;
    this.still = new Float32Array(this.juice.geometry.attributes.position.array);
    this.root.rotation.order = 'YXZ'; this.root.add(this.shell,this.juice);
    this.put(); game.ctx.scene.add(this.root);
  }
  put() {
    this.root.position.copy(this.at); this.root.rotation.set(0,this.seat.angle+Math.PI,0);
  }
  remove() {
    this.root.removeFromParent(); this.shell.geometry.dispose(); this.juice.geometry.dispose();
  }
  // Corresponding rings in the two servings move together, including the floating ice.
  lowerToNext() {
    const model = served(this.name,(this.left-1)/5,true)!;
    this.next = new Float32Array(model.parts[0].attributes.position.array);
    this.lower = model.level!;
  }
  tilt(angle: number, sip: number) {
    const p = this.juice.geometry.attributes.position, src = this.still, dst = this.next ?? src;
    const level = this.level + (this.lower-this.level)*sip;
    // Fade the slope down the wall, leave the foot planted. Limit it at the lip.
    const slope = Math.min(Math.tan(angle), (this.rim.y-level)/this.rim.r, (level-.01)/this.rim.r);
    for (let i = 0; i < p.count; i++) {
      const j = 3*i;
      const x = src[j]+(dst[j]-src[j])*sip, y = src[j+1]+(dst[j+1]-src[j+1])*sip, z = src[j+2]+(dst[j+2]-src[j+2])*sip;
      p.setXYZ(i,x,y + slope*z*ease(y,level-.041,level-.004),z);
    }
    p.needsUpdate = true;
    if (sip === 1 && this.next) {
      this.left--; this.still = this.next; this.level = this.lower; this.next = undefined;
      // Leave the last ice cubes behind.
      if (!this.left && !['莫吉托','日出鸡尾酒','柠檬气泡水'].includes(this.name)) this.juice.visible = false;
    }
  }
}

export class Sip {
  t = 0;
  private pitch: number; private yaw: number; private tip: number;
  constructor(private game: Game, readonly glass: Glass) {
    const { intent } = game.ctx.input;
    this.pitch = intent.pitch; this.yaw = intent.yaw;
    this.tip = .68 + (5-glass.left)*.07; glass.lowerToNext();
  }
  update(dt: number) {
    const { game, glass: g } = this, { hands, ctx: { input: { intent } } } = game;
    const was = this.t, t = this.t += dt;
    const up = ease(t,.55,1.22)*(1-ease(t,1.85,2.57)), tip = ease(t,1,1.48)*(1-ease(t,1.75,2.19));
    const focus = ease(t,0,.44)*(1-ease(t,2.57,3));
    const side = g.at.clone().sub(g.seat.position).dot(local(g.seat,1,0,0).sub(g.seat.position));
    const heading = g.seat.angle + Math.PI;
    intent.yaw = THREE.MathUtils.lerp(this.yaw,heading-side*(1-up)*1.4,focus);
    intent.pitch = THREE.MathUtils.lerp(this.pitch,-.77+.095*up,focus);
    const straw = !['日出鸡尾酒','柠檬气泡水'].includes(g.name);
    const tilt = up*.12 + tip*(straw ? .29 : this.tip);
    const root = g.root;
    root.rotation.set(tilt,heading,0);
    const lip = straw ? new V(g.name === '鲜椰子' ? .016 : .032,g.rim.y+(g.name === '鲜椰子' ? .064 : .052),-.008) : new V(0,g.rim.y,g.rim.r);
    const mouth = local(g.seat,.012,.733,.267).sub(lip.applyQuaternion(root.quaternion));
    root.position.lerpVectors(g.at,mouth,up);
    root.position.y += .073*Math.sin(Math.PI*up);
    if (was < 1.57 && t >= 1.57) sound(true);
    if (was < 2.57 && t >= 2.57) sound(false);
    g.tilt(tilt,ease(t,1.29,1.8));
    if (t < 2.76) hands.claim(1, {
      key: 'sip', priority: PRIORITY.act, still: true, ease: .42,
      write(out) {
        const open = 1 - ease(t,.36,.55)*(1-ease(t,2.57,2.76));
        const arc = 1-ease(t,.25,.55)*(1-ease(t,2.57,2.95));
        const at = new V(.037*open,g.grip.y+.125*arc,.12*arc).applyQuaternion(root.quaternion).add(root.position);
        const axis = (x: number,y: number,z: number) => hands.dirToView(new V(x,y,z).normalize().applyQuaternion(root.quaternion),new V());
        grip(out,hands.toView(at,at),axis(0,1,0),axis(-.26,0,-1),g.grip.r*1000,open*.8);
        out.aim = 0; out.real = 1;
      },
    });
    if (t < 3) return false;
    g.put(); g.idle = 0; return true;
  }
}
