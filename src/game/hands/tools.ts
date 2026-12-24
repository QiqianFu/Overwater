import * as THREE from 'three/webgpu';
import { model } from '../economy/models';
import { defineHeld, type Carried } from './items';
import { frameOf } from './pose';
import { pinch, press } from './shapes';
import { t } from '../../world/language';

const V = THREE.Vector3, { sin, cos, PI } = Math, ease = (t: number, a: number, b: number) => THREE.MathUtils.smoothstep(t, a, b);

/** How the tools of later games are held and used. Nothing here is sold or gives anything; tests and later systems call `Carried.take`. */
export function defineTools(carried: () => Carried) {
  // a hand's length of tube with the switch under the thumb; its light belongs to whoever makes the night (Carried.torch)
  const rest: [number, number, number] = [31, 58, 56], pressed: [number, number, number] = [31, 53, 58];
  defineHeld({ id: 'torch', name: t('手电筒', 'Torch'), model: () => model('torch'), main: 1, hold: { how: 'grip', at: [0, 52, 0], T: [0, 1, 0], F: [-0.9, 0, -0.3], radius: 15.5, thumb: rest }, at: [150, -196, -345], turn: [-1.42, 0.13, 0],
    use: { seconds: 0.34, hint: t('开关手电筒', 'switch the torch'), done: () => {}, move: (t, m) => { const k = ease(t, 0.02, 0.13) * (1 - ease(t, 0.2, 0.33)); m.thumb = rest.map((v, i) => v + (pressed[i] - v) * k) as typeof rest; m.at.y -= 2.5 * k; const c = carried(); if (t > 0.13 && !flipped) { c.torch.on = !c.torch.on; flipped = true; } if (t < 0.1) flipped = false; } } });
  let flipped = false;
  // the right hand turns the pick in small steps while the left keeps the handle steady
  defineHeld({ id: 'lockpick', name: t('开锁器', 'Lock pick'), model: () => model('lockpick'), main: 1, hold: { how: 'grip', at: [0, 34, 0], T: [0, 1, 0], F: [-0.92, 0, -0.25], radius: 9 }, at: [118, -196, -372], turn: [-1.2, 0.3, 0],
    use: { seconds: 2.6, hint: t('试着开锁', 'try the lock'), move: (t, m) => {
      const k = ease(t, 0, 0.4) * (1 - ease(t, 2.2, 2.6)), feel = k * (0.1 * sin(t * 9.4) * ease(sin(t * 2.3), -0.4, 0.5) + 0.05 * sin(t * 23)); m.at.lerp(new V(26, -142, -392), k); m.turn.x -= 0.2 * k; m.turn.y -= 0.2 * k; m.turn.z += feel + 0.5 * ease(t, 1.95, 2.15) * k; m.at.z -= 5 * k * sin(t * 5.1);
      m.off = t < 2.3 ? (out, eye) => pinch(out, new V(-23, 88, 2).applyMatrix4(eye), new V(0.72, 0.05, -0.55), new V(0.5, -0.1, 0.7), 8) : null;
    } } });
  // the bag lies on the left hand; the right opens it, takes a dressing out and lays it on the left forearm
  defineHeld({ id: 'medkit', name: t('急救包', 'First-aid kit'), model: () => model('medkit'), main: -1, hold: { how: 'under', at: [0, 0, 6], T: [1, 0, 0], F: [0.45, 0, -1], radius: 60 }, at: [-66, -322, -500], turn: [0.1, 0.28, 0],
    use: { seconds: 3.4, hint: t('包扎', 'bandage'), move: (t, m) => {
      const away = ease(t, 0.5, 0.85) * (1 - ease(t, 2.8, 3.2)); m.at.y -= 330 * away; m.hidden = t > 0.86 && t < 2.8; m.turn.y += 0.1 * ease(t, 0, 0.3);
      if (t > 0.86 && t < 2.72) m.bare = (out) => out.frame(frameOf(-1, new V(38, -168 + 3 * sin(t * 7), -452), new V(1, 0.28, -0.12), new V(0.1, -0.35, -1))).shape(0.05, 0.3, null);
      m.off = t > 2.72 ? null : (out, eye) => {
        if (t < 0.6) { press(out, new V(20, 172 + 34 * (1 - ease(t, 0.22, 0.4)), 30).applyMatrix4(eye), new V(-0.75, -0.15, -0.6), new V(-0.1, -1, -0.15), 0.1); return; }
        // round and round the forearm, from the wrist towards the elbow
        const go = ease(t, 0.95, 2.6), c = carried().forearm(new V(), 0.84 - 0.34 * go), axis = carried().forearm(new V(), 1).sub(c).normalize(), u = new V(0, 1, 0).projectOnPlane(axis).normalize(), w = axis.clone().cross(u), a = go * PI * 2 * 3, r = 58, at = c.addScaledVector(u, r * cos(a)).addScaledVector(w, -r * sin(a));
        pinch(out, at, new V(-0.55, -0.15 - 0.3 * cos(a), -0.75), new V(-0.35, 0.25, 0.8), 14);
      };
    } } });
}
