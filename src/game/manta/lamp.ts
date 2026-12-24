import * as T from 'three/webgpu';
import { cameraFar, cameraNear, cameraPosition, perspectiveDepthToViewZ, positionView, screenUV, float, instanceIndex, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { frameDepth } from '../../world/water/frame';
import type { Torch } from '../../world/torch';
import { noiseAt } from '../../world/noise';
import type { Game, GameSystem } from '../game';
import { feeding } from './patrol';

type Pavilion = GameSystem & { deck: { light: { light: Torch; root: T.Group } }; lamp(on: boolean): void };

export function plankton(game: Game, low: boolean) {
  const { world, camera } = game.ctx;
  // Match places/suite while running without the story scenery.
  const deck = world.placed.find(p => p.item.id === 'wv_404')!.matrix;
  const source = world.torch();
  source.position.set(-8.2, -1.2, 7.91).applyMatrix4(deck);
  source.direction.set(.61, -.19, 1).transformDirection(deck);
  source.power = 1.92; source.angle = 1.04; source.range = 19; source.edge = .82;
  source.shadow = source.beam = false;
  source.color.setRGB(.1, 1, .62);
  const origin = uniform(source.position.clone()), axis = uniform(source.direction.clone());
  const cone = uniform(new T.Vector3());
  const m = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  const clock = uniform(0), i = float(instanceIndex), phase = clock.mul(.48).add(i.mul(5.73));
  const z = i.mul(.618).add(clock.mul(.014)).fract().mul(18).add(1);
  const x = i.mul(.2727).fract().sub(.31).mul(z).mul(.91).add(sin(phase).mul(.3));
  const y = i.mul(.442).fract().sub(1).mul(z).mul(.34).add(sin(phase.mul(.53)).mul(.38));
  m.positionNode = vec3(x, y, z);
  m.scaleNode = vec2(.087, .024).mul(sin(phase).mul(.32).add(1));
  m.opacityNode = smoothstep(.5, .04, uv().sub(.5).length()).mul(smoothstep(1, 5, z)).mul(smoothstep(19, 10, z));
  m.colorNode = vec3(.42, 1, .85);
  const motes = new T.Sprite(m);
  motes.count = low ? 34 : 64;

  const group = new T.Group(), clouds = new T.Group();
  const add = { transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending } as const;
  const green = vec3(.048, 1, .57), u = uv().sub(.5).mul(2), r = u.length();
  const soft = smoothstep(1, 0, r);
  // Use the sea's existing depth copy. Near waves should not cut through the glow,
  // but posts and wings in the light must occlude it.
  const surface = { ...add, depthTest: false };
  const depth = perspectiveDepthToViewZ(frameDepth(screenUV), cameraNear, cameraFar);
  const gap = positionView.z.sub(depth);
  const clear = smoothstep(-.25, .19, gap);
  // Scattering in the water, brightest near the lens. No end cap on the beam.
  const haze = new T.SpriteNodeMaterial(surface);
  haze.colorNode = green; haze.opacityNode = soft.pow(3).mul(.095).mul(smoothstep(-1.4, .9, gap));
  for (const d of [0, 1.6, 4, 7.4]) {
    const cloud = new T.Sprite(haze);
    cloud.userData.distance = d;
    cloud.scale.setScalar(2.3 + 1.61 * d);
    cloud.scale.y *= .81;
    clouds.add(cloud);
  }
  const far = smoothstep(19, 45, cameraPosition.distance(vec3(feeding.x, 0, feeding.z)));
  const ripple = noiseAt(u.mul(vec2(2, 3)).add(clock.mul(.041)), .57).r;
  const water = new T.MeshBasicNodeMaterial(surface);
  water.colorNode = green.mul(soft.pow(2)).mul(ripple.mul(.27).add(.27)).mul(clear);
  const pool = new T.Mesh(new T.PlaneGeometry(20, 24).rotateX(-Math.PI / 2), water);
  pool.renderOrder = 11;
  const shoal = new T.MeshBasicNodeMaterial(surface);
  shoal.colorNode = green.mul(soft.pow(2)).mul(ripple.mul(.19).add(.09)).mul(far.add(.19)).mul(clear);
  const patch = new T.Mesh(new T.PlaneGeometry(21, 22).rotateX(-Math.PI / 2), shoal);
  patch.position.copy(feeding).setY(.035);
  patch.renderOrder = 11;
  // A broader halo just below the surface at grazing angles.
  const mist = new T.SpriteNodeMaterial(surface);
  const shimmer = noiseAt(u.mul(vec2(.62, 1.42)).sub(clock.mul(.028)), .62).r;
  mist.colorNode = green.mul(soft.pow(2)).mul(far).mul(shimmer.mul(.29).add(.35)).mul(smoothstep(3, 7, gap));
  const bloom = new T.Sprite(mist);
  bloom.position.copy(feeding).setY(-.52); bloom.scale.set(26, 6.2, 1);
  bloom.renderOrder = 11;
  group.add(motes, clouds, pool, patch, bloom);

  let places: Pavilion | undefined, active = false;
  let overlays: T.Object3D[] = [];
  function bind() {
    places = game.systems.find((s): s is Pavilion => 'deck' in s && 'lamp' in s);
    if (places) {
      source.dispose();
      // Keep the fixture and lens. The ray needs the water and shaft drawn together,
      // with the same occlusion test, even as the water crosses the light.
      overlays = places.deck.light.root.children.filter(o => o instanceof T.Mesh && o.material.blending === T.AdditiveBlending);
    }
    const lamp = places?.deck.light.light ?? source;
    origin.value.copy(lamp.position); axis.value.copy(lamp.direction);
    cone.value.set(Math.cos(lamp.angle), Math.cos(lamp.angle * (1 - lamp.edge)), lamp.range);
    motes.position.copy(lamp.position);
    pool.position.copy(lamp.position).addScaledVector(lamp.direction, 5).setY(.035);
    for (const cloud of clouds.children) cloud.position.copy(lamp.position).addScaledVector(lamp.direction, cloud.userData.distance);
  }
  function update(on: boolean, t: number) {
    group.visible = on;
    if (active !== on) {
      active = on;
      if (places) places.lamp(on);
      else source.on = on;
    }
    if (!on) return;
    clock.value = t;
    const above = !world.water.under(camera);
    motes.visible = camera.position.distanceToSquared(feeding) < 36 ** 2;
    clouds.visible = !above;
    pool.visible = above;
    patch.visible = above;
    bloom.visible = above && camera.position.distanceToSquared(feeding) > 15 ** 2;
  }
  function late() {
    if (active) for (const o of overlays) o.visible = false;
  }
  return { group, origin, axis, cone, late, get source() { return places?.deck.light.light ?? source; }, motes, bind, update };
}
