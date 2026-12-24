import * as THREE from 'three/webgpu';
import { steeringHub } from '../../assets/buggy';
import type { Detail, V3 } from '../../assets/kit';
import { keepSurface } from '../../world/materials';
import type { Game, GameSystem } from '../game';
import { buildPerson, type Person, type Pose } from '../shared/person';
import type { Rig } from './rig';
import type { Buggy } from './vehicle';

const uniform: Person = {
  skin: 0xc49468, hair: 0x211a19, build: 1, cap: 0x107572, pose: 'seated',
  outfit: { shirt: 0xf7f5ed, trim: 0x167372, trousers: 0x303747, sandals: 0x332924 },
};
const origin: V3 = [steeringHub.at[0], 0.84, 0.42];
const { smoothstep, clamp, damp } = THREE.MathUtils;
const { sin, abs } = Math;
const wheel = new THREE.Matrix4().makeRotationX(steeringHub.tilt).setPosition(...steeringHub.at);
const centre = new THREE.Vector3(...origin);
const pulse = (t: number, duration: number) => sin(Math.PI * clamp(t / duration, 0, 1)) ** 2;

interface Cart {
  car: Buggy;
  rig: Rig | null;
  role: string;
  pilot: object | null;
}
interface Fleet extends GameSystem { carts: Cart[] }

function driver(detail: Detail) {
  const person = buildPerson(uniform, detail, origin);
  // Baking building eaves onto animated skin leaves triangular stains.
  keepSurface(person.geometry);
  const grips = [new THREE.Matrix4(), new THREE.Matrix4()];
  const offset = new THREE.Matrix4();
  function pose(steer: number, expression: Pose) {
    // Follow Rig.follow exactly through small corrections. During a long
    // turn, slide one hand back along the rim while the other keeps pulling.
    const angle = -5.5 * steer;
    grips.forEach((m, i) => {
      const side = i ? 1 : -1;
      const start = side * angle > 0 ? 0.52 : 1.1;
      const travel = abs(angle) - start;
      const cycle = 1.72;
      const slips = travel <= 0 ? 0 : Math.floor(travel / cycle) + smoothstep(travel % cycle, 0, 0.55);
      const rotation = angle - Math.sign(angle) * cycle * slips;
      m.makeRotationZ(rotation + side * 0.18).multiply(offset.makeTranslation(side * 0.163, 0, 0)).premultiply(wheel);
    });
    person.pose({ ...expression, grips });
  }
  pose(0, {});
  return { geometry: person.geometry, pose };
}

function animate() {
  const levels = [driver(0), driver(1), driver(2)];
  // Both the visible mesh and moving shadow caster retain this geometry.
  // Copy the smaller LOD into the front of its buffers and draw just that range.
  const geometry = levels[2].geometry;
  const nearTint = geometry.getAttribute('tint').array.slice();
  const at = new THREE.Vector3();
  let level = 2, clock = 0, gesture = 10, yaw = 0, glance = 0;
  let previous: Cart | undefined, riding = false, enRoute = false;
  function update(dt: number, cart: Cart, eye: THREE.Vector3) {
    const { car, role, pilot } = cart;
    const guest = role === 'ride', moving = guest && !!pilot;
    if (cart !== previous) {
      previous = cart;
      clock = yaw = glance = 0;
      gesture = 10;
      riding = enRoute = false;
    }
    clock += dt;
    gesture += dt;
    const boarding = guest && !riding, departure = moving && !enRoute && gesture > 2.5;
    const arrival = guest && enRoute && !moving, gettingOff = riding && role === 'leaving' && gesture > 2.5;
    if (boarding || departure || arrival || gettingOff) gesture = 0;
    riding = guest;
    enRoute = moving;

    const d = at.copy(centre).applyQuaternion(car.body).add(car.bodyAt).distanceTo(eye);
    const next = d < 6 ? 2 : d < 19 ? 1 : 0;
    const current = levels[next], src = current.geometry;
    if (next !== level) {
      const tint = geometry.getAttribute('tint');
      tint.array.set(next === 2 ? nearTint : src.getAttribute('tint').array);
      tint.needsUpdate = true;
      if (next === 2) for (const name of ['position', 'normal']) {
        const attribute = geometry.getAttribute(name);
        if (attribute instanceof THREE.BufferAttribute) attribute.clearUpdateRanges();
      }
      level = next;
    }
    geometry.setDrawRange(0, src.getAttribute('position').count);
    const greeting = guest || role === 'leaving' ? smoothstep(gesture, 0, 0.53) * (1 - smoothstep(gesture, 1.3, 2.05)) : 0;
    const peek = guest ? pulse(clock % 13.7 - 8, 1.45) * (1 - smoothstep(abs(car.steer), 0.03, 0.2)) : 0;
    glance = damp(glance, greeting + 0.46 * peek * (1 - greeting), 12, dt);
    const road = 0.78 * car.steer + 0.026 * sin(clock * 1.8);
    yaw = damp(yaw, THREE.MathUtils.lerp(road, 1.15, glance), 9, dt);
    const blink = pulse(clock % 8.6 - 3.1, 0.19) + pulse(clock % 8.6 - 7.65, 0.17);
    current.pose(car.steer, {
      yaw, pitch: 0.026 + 0.012 * sin(2.1 * clock) + greeting * 0.17 * pulse(gesture - 0.56, 0.61),
      gaze: clamp(0.36 * car.steer + 0.44 * glance + 0.024 * sin(clock * 3), -0.42, 0.42),
      blink, breath: sin(clock * 1.61),
    });
    if (next !== 2) for (const name of ['position', 'normal']) {
      const attribute = geometry.getAttribute(name);
      const values = src.getAttribute(name).array;
      attribute.array.set(values);
      if (attribute instanceof THREE.BufferAttribute) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, values.length);
      }
      attribute.needsUpdate = true;
    }
  }
  return { geometry, update };
}

// The rig accepts only a BufferGeometry. Bind once after startGame has
// loaded the systems, then run after Buggies.draw, on the same simulation dt.
// The caster shares the exact geometry even when the fleet reassigns a rig.
const actors = new WeakMap<THREE.BufferGeometry, ReturnType<typeof animate>>();
let scheduled = false;
function connect() {
  const island = (window as Window & { island?: { game?: Game } }).island;
  if (!island) return;
  const game = island.game;
  if (!game) { requestAnimationFrame(connect); return; }
  const fleet = game.systems.find((s): s is Fleet => 'carts' in s);
  if (!fleet) return;
  game.systems.push({
    update(dt) {
      for (const cart of fleet.carts) {
        const figure = cart.rig?.casters[1];
        if (figure) actors.get(figure.geometry)?.update(dt, cart, game.controller.eye);
      }
    },
  });
}

export function buildDriver(detail?: Detail) {
  if (detail !== undefined) return driver(detail).geometry;
  const actor = animate();
  actors.set(actor.geometry, actor);
  if (!scheduled && typeof window !== 'undefined' && 'island' in window) {
    scheduled = true;
    requestAnimationFrame(connect);
  }
  return actor.geometry;
}
