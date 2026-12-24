import * as T from 'three/webgpu';
import { now } from '../../world/daylight';
import type { Game } from '../game';
import { press, pinch, grip } from '../hands/shapes';
import { clues } from '../story/clues';
import { bottle } from './bottle';
import { chest, ease, SCENE } from './route';
import { coffer } from './wreck';

const V = T.Vector3;
export const note = clues[0].id;

const stowed = 9.14;

export class Dive {
  box = coffer();
  readonly bottle;
  repeat = false;
  coins = false;
  taken = false;
  constructor(private game: Game, low: boolean) {
    this.bottle = bottle(note, low);
    this.box.group.position.copy(chest);
  }

  begin() {
    this.repeat = this.game.story.has(note);
    this.coins = this.repeat && !!this.game.economy?.wreckReady;
    this.taken = false;
    this.props(0);
  }

  award() {
    if (this.taken) return;
    this.taken = true;
    if (!this.repeat) this.game.story.found(note);
    else if (this.coins) this.game.economy?.salvage();
  }

  props(t: number) {
    const { box, bottle, repeat } = this;
    box.lid.rotation.x = -1.93 * (repeat ? 1 : ease(3.67, 4.88, t));
    box.money.visible = this.coins && !this.taken;
    const b = bottle.group;
    b.visible = !repeat && t >= 3.67 && t < stowed;
    if (!b.visible) return;
    const up = ease(5.72, 7.1, t), turn = ease(6.34, 8.67, t), lower = ease(8.37, stowed, t);
    bottle.gain.value = (.86 + .38 * up) / (1 + 2.7 * (now.time.night ?? 0) ** 2);
    b.position.set(-.017 + .008 * up + .245 * lower, .344 + .54 * up + .018 * turn - .58 * lower,
      .038 + .129 * up + .016 * turn + .287 * lower).add(chest);
    b.rotation.set(-.86 + .46 * up, -.62 + 1.17 * turn, -1.48 + .36 * up + .28 * turn - .63 * lower, 'XZY');
  }

  // Interpolate from the moving eye, so the first and last frames stay exactly on the ray.
  swim(t: number, eye: T.Vector3, view: T.Quaternion) {
    const u = ease(0, 3.43, t) * (1 - ease(9.04, SCENE, t));
    const lift = Math.sin(Math.PI * u);
    eye.lerp(new V(0, 1.016, .502).add(chest), u);
    eye.y += lift * .29; eye.x += lift * (t < 7 ? -.4 : .57);
    const pitch = -.83 + .43 * ease(5.7, 7.07, t) * (1 - ease(8.53, 9.64, t));
    view.slerp(new T.Quaternion().setFromEuler(new T.Euler(pitch, 0, 0)), u * u);
    this.props(t);
    if (t >= (this.repeat ? 6.45 : stowed)) this.award();
  }

  hands(body: T.Group, t: number, board: number) {
    const { hands } = this.game, { box, bottle, repeat } = this;
    hands.wet = 1;
    for (const side of [-1, 1] as const) {
      const swim = board < .944 || (t > .36 && t < SCENE - .6);
      const action = !swim ? 'grip' : t > 2.99 && t < 4.64 && !repeat ? 'lid' :
        side < 0 ? 'swim' : !repeat && t > 5 && t < stowed ? 'bottle' :
        this.coins && t > 5.75 && t < 6.7 ? 'coin' : 'swim';
      hands.claim(side, {
        key: 'manta ' + action, priority: 65, ease: .45, viewOnly: action === 'grip', still: true, write(out, rig) {
          out.real = 1; out.aim = 0;
          const pt = (p: T.Vector3) => rig.toView(p, new V()), dir = (d: T.Vector3) => rig.dirToView(d, new V());
          if (action === 'grip') {
            out.real = 0; const q = body.quaternion;
            press(out, pt(new V(side * .352, .216, -1.515).applyQuaternion(q).add(body.position)),
              dir(new V(.16 * side, -.74, -1).applyQuaternion(q)), dir(new V(-.19 * side, -1, .48).applyQuaternion(q)), .41);
          } else if (action === 'lid') {
            const q = box.lid.quaternion;
            press(out, pt(new V(side * .216, .048, .656).applyQuaternion(q).add(box.lid.position).add(chest)),
              dir(new V(0, 0, -1).applyQuaternion(q)), dir(new V(0, -1, 0).applyQuaternion(q)));
          } else if (action === 'bottle') {
            const q = bottle.group.quaternion;
            const neck = new V(0, .116, 0).applyQuaternion(q).add(bottle.group.position);
            grip(out, pt(neck), dir(new V(0, -1, 0).applyQuaternion(q)), dir(new V(-.8, 0, -.6).applyQuaternion(q)),
              22, 1 - ease(5.39, 5.72, t), new V(43, 51, 39));
          } else if (action === 'coin') {
            pinch(out, pt(new V(.065, .35, .08).add(chest)), dir(new V(-.44, .04, -.91)), dir(new V(-1, .1, .44)), 5);
          } else {
            out.aim = 1; out.real = 0;
            const stroke = t * 3 + board * 5;
            const rest = side < 0 ? ease(5, 6, t) * (1 - ease(8.8, 9.7, t)) : 0;
            press(out, new V(side * (350 + 80 * Math.sin(stroke)), -293 - 92 * rest, -378 + 110 * Math.cos(stroke)), new V(side * .19, .2, -1), new V(0, -1, 0));
          }
        }
      });
    }
  }
}
