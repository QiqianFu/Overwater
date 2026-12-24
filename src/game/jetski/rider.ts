import * as T from 'three/webgpu';
import { CAMERA_ONLY } from '../../world/chunks';
import { grip, type Side } from '../hands/pose';
import { PRIORITY, type Hands } from '../hands/rig';
import type { People } from '../people/crowd';
import { LEGS } from '../people/body/mesh';
import { Shell, BAR, GRIP, SEAT, type Craft, liveries } from './model';
import type { Hull } from './hull';

const V = T.Vector3, { sin, cos } = Math;
const up = new V(), thumb = new V(), at = new V();

export function hold(hands: Hands, craft: Craft, b: Hull) {
  const bar = craft.bar.matrixWorld;
  for (const s of [-1, 1] as Side[]) {
    hands.claim(s, {
      key: 'vehicle jetski', priority: PRIORITY.vehicle, still: true, ease: .26, write(out) {
        hands.toView(at.set(s * GRIP, 0, 0).applyMatrix4(bar), at);
        hands.dirToView(thumb.set(-s, 0, 0).transformDirection(bar), thumb);
        hands.dirToView(up.set(0, .12, -1).transformDirection(bar), up);
        grip(out, at, thumb, up, 17);
        if (s === 1) out.straighten(0, .46 - .36 * Math.max(0, b.power));
        out.real = 1; out.aim = 0;
      }
    });
  }
}

function lifeVest(id: number) {
  const m = new Shell(1), fabric = id ? liveries[id][0] : 0xff6515;
  m.box(fabric, [0, .085, .008], [.362, .415, .287], .066);
  for (const s of [-1, 1]) {
    m.box(fabric, [.115 * s, .273, .041], [.099, .155, .276], .039);
    m.box(0xffeca9, [.108 * s, .227, .182], [.067, .05, .008]);
    m.box(0x192434, [0, .052 + .065 * s, .011], [.367, .028, .30], .014);
  }
  m.box(fabric, [0, .203, .138], [.307, .134, .075], .032);
  // Reflective strips on the back remain visible against a dark crest.
  for (const s of [-1, 1]) m.box(0xfffaca, [s * .103, .212, -.136], [.106, .061, .018]);
  const vest = new T.Mesh(m.build(), new T.MeshLambertMaterial({ vertexColors: true, emissive: fabric, emissiveIntensity: .22 }));
  vest.layers.set(CAMERA_ONLY);
  return vest;
}

/** Same skin, clothes, skeleton and hand IK as the people on shore. The
 * crowd faces +Z, so both X and Z are reversed relative to the hull. */
export function rider(crowd: People, craft: Craft, id: number) {
  const f = crowd.add({ role: 'guest', female: id === 2 || id === 4, seed: [11, 47, 26, 84, 71][id] });
  const { body, look } = crowd.inspect(f)!;
  f.action = 'drive'; f.self = { shown: true, whole: true, phase: null, shadow: false };
  look.parts &= 0b111110; look.scale = id === 0 ? 1.07 : 1.02; look.girth = 1;
  look.leg = LEGS[0]; look.shoe = 0; look.pattern = 0;
  const colours = id ? [0x243246, 0x1a2737, 0x262537] : [0x6d99a3, 0xb9a585, 0x4a3424];
  if (!id) [0xc88b69, 0x241a15].forEach((c, i) => new T.Color(c).toArray(look.colours, i * 3));
  colours.forEach((c, i) => new T.Color(c).toArray(look.colours, 6 + i * 3));
  const vest = lifeVest(id); craft.root.add(vest);
  const tilt = new T.Quaternion(), q = new T.Quaternion(), e = new T.Euler(), k = 1 / look.scale;
  let lean = 0, crouch = 0, steer = 0;
  body.saddle = ({ pelvis, chest, head, leg, grip }) => {
    pelvis(0, .088, 0); chest(0, crouch, lean); head(steer * .61, -crouch * .9, -lean * .4);
    for (const s of [-1, 1]) {
      leg(s, s * .365 * k, (.224 - SEAT[1]) * k + body.rest.ankle, .18 * k, .1 * s, 0, .43 * s, .26, 1);
      grip(s, s * GRIP * cos(steer) * k, (BAR[1] - SEAT[1]) * k, (SEAT[2] - BAR[2] - s * GRIP * sin(steer)) * k,
        -s * cos(steer), 0, s * sin(steer), 0, 1, .07, .8, -1, -.34);
    }
  };
  body.tilt = () => {
    for (let i = 0; i < body.q.length; i += 4) q.fromArray(body.q, i).premultiply(tilt).toArray(body.q, i);
    at.fromArray(body.p).applyQuaternion(tilt).toArray(body.p);
  };
  return {
    update(b: Hull, shown: boolean, near: boolean) {
      vest.visible = shown && near;
      if (!shown) { f.position.y = -900; return; }
      f.angle = b.yaw + Math.PI; f.position.set(...SEAT).applyMatrix4(craft.root.matrixWorld);
      steer = craft.bar.rotation.y; lean = -b.roll * .56; crouch = .28 + Math.min(.25, b.speed * .009) + .08 * b.slam;
      tilt.setFromEuler(e.set(-b.pitch, 0, -b.roll, 'YXZ'));
      vest.position.set(0, .646 + .218 * look.scale, .192);
      vest.rotation.set(-crouch, 0, -lean, 'YXZ');
    },
    remove() { crowd.remove(f); craft.root.remove(vest); vest.geometry.dispose(); vest.material.dispose(); },
  };
}
