import * as THREE from 'three/webgpu';
import type { World } from '../../world/world';
import { toWorld, type Seat } from '../people/life/places';
import { t } from '../../world/language';

export interface Place extends Seat {
  style?: 'deck' | 'towel' | 'steamer' | 'daybed' | 'hammock' | 'bench' | 'pool';
}

const { PI, sin, cos } = Math;
export function local(s: Seat, right: number, up: number, front: number) {
  const x = sin(s.angle), z = cos(s.angle);
  return s.position.clone().add(new THREE.Vector3(front*x - right*z, up, front*z + right*x));
}

// The crowd leaves the smaller terraces and the player's stretch of beach alone.
export function places(world: World, shared: Seat[]) {
  const all: Place[] = [...shared], known = new Set(shared.map(s => s.venue));
  for (const { asset, item, matrix } of world.placed) {
    if (asset.room || item.id === 'wv_404' || world.rooms.villa(item.id)) continue;
    const venue = item.id;
    const add = (kind: Seat['kind'], x: number, y: number, z: number, a = 0, style?: Place['style']) =>
      all.push({ venue, kind, style, group: venue, ...toWorld({ x, y, z, a }, matrix) });
    const pair = (cx: number, back: number) => {
      for (const dx of [-.63, .63]) add('lounger', cx + dx, .772, back + .99, 0, 'towel');
    };
    switch (asset.name) {
      case 'sunbed': if (!known.has(venue)) add('lounger', 0, .375, 0); break;
      case 'hammock':
        // These two nets run into the hedge. Sit sideways at the open end.
        if (venue === 'hammock_1' || venue === 'hammock_3') add('sofa', -.62, .68, -.09, PI, 'hammock');
        else add('lounger', 0, .55, 0, PI/2, 'hammock');
        break;
      case 'beach_villa': pair(.49, 5.266); break;
      case 'family_villa': pair(-2.22, 5.766); pair(2.22, 5.766); break;
      case 'beach_suite': pair(2.16, -1.13); add('sofa', -2.41, .794, -.82); break;
      case 'beach_residence_small': pair(2.62, -.04); add('sofa', -3.02, .794, 1.714); break;
      case 'beach_residence': pair(4.694, -.4); add('sofa', -5.05, .794, 1.89); break;
      case 'lagoon_villa':
        for (const x of [1.08, 2.28]) add('lounger', x, 2.20, 5.71, 0, 'steamer');
        for (const x of [-2.51, -1.46]) add('table', x, 2.11, 4.54);
        break;
      case 'water_villa': case 'sunset_suite': {
        const suite = asset.name === 'sunset_suite';
        for (const side of [-1, 1]) {
          add('lounger', (suite ? -.39 : 4.45) + side*.69, 2.166, suite ? 5.18 : 3.02, 0, 'deck');
          add('table', (suite ? 5.12 : -1.69) + side*.69, 2.21, suite ? 3.49 : 3.47, -side*PI/2);
        }
        break;
      }
      case 'daybreak_bar':
        for (const z of [1.64, 9.06]) for (const d of [-.53,.53]) add('lounger', -8.02, .678, z+d, PI/2, 'daybed');
        for (const z of [2, 0, 11, 14]) add('sofa', 3.66, .325, z, -PI/2, 'pool');
        break;
      case 'lobby': for (const x of [-4.36,-2.26]) add('sofa', x, .583, -5.37, PI); break;
      case 'tennis_court': for (const z of [-1.92,1.92]) add('sofa', 7.56, .496, z, -PI/2, 'bench'); break;
      case 'jetty_pavilion_small': case 'jetty_pavilion_shore':
        for (const side of [-1, 1]) add('sofa', side*.89, 2.027, -1.147, -side*.24);
        break;
      case 'jetty_pavilion':
        for (const side of [-1, 1]) {
          for (const dx of [-.41,.41]) add('sofa', side*2.635+dx, 2.027, -1.55, 0, 'bench');
          add('sofa', side*3.81, 2.027, -.681, -side*PI/2);
        }
        break;
      case 'spa_reception':
        for (const i of [1,3,4,5,7,8,9,11]) for (const dx of [-.79,0,.79]) {
          const a = i*PI/6 - .545;
          add('sofa', -3.11 + sin(a)*5.51 + cos(a)*dx, 2.339, 5.755 + cos(a)*5.51 - sin(a)*dx, a, 'bench');
        }
    }
  }
  return all;
}

export const cue = (s: Place) => s.style === 'pool' ? t('坐在池边', 'Sit by the pool') : s.style === 'daybed' ? t('躺上日床', 'Lie on the daybed') :
  s.style === 'hammock' ? s.kind === 'sofa' ? t('坐上吊床', 'Sit in the hammock') : t('躺进吊床', 'Lie in the hammock') : s.kind === 'lounger' ? t('躺下', 'Lie down') : s.kind === 'stool' ? t('坐上吧凳', 'Take a bar stool') : t('坐下', 'Sit down');

// One interaction for the seat under the crosshair, even in a hall with dozens of chairs.
export class Seats {
  readonly all: Place[];
  private cells = new Map<number, Place[]>();
  private eye = new THREE.Vector3();
  private nearby: Place[] = [];
  private key(x: number, z: number) { return Math.floor(x/5)*10000 + Math.floor(z/5); }
  constructor(world: World, seats: Seat[]) {
    this.all = places(world, seats);
    for (const s of this.all) this.file(s);
    this.eye.y = -100;
  }
  private file(s: Place) {
    const k = this.key(s.position.x, s.position.z);
    if (!this.cells.has(k)) this.cells.set(k, []);
    this.cells.get(k)!.push(s);
  }
  /** One more seat, such as the bench beside the pitch (story/). */
  add(s: Place) { this.all.push(s); this.file(s); this.eye.y = -100; }
  find(camera: THREE.Camera, occupied: (s: Place) => boolean) {
    const p = camera.position;
    if (this.eye.distanceToSquared(p) > 1) {
      this.eye.copy(p); this.nearby.length = 0;
      const key = this.key(p.x, p.z);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const seats = this.cells.get(key+i*10000+j);
        if (seats) for (const s of seats) if (s.position.distanceToSquared(p) < 14) this.nearby.push(s);
      }
    }
    if (!this.nearby.length) return null;
    const dir = camera.getWorldDirection(this.dir);
    let best = .88, target: Place | null = null;
    for (const s of this.nearby) {
      const to = this.to.subVectors(s.position, p); to.y += .13;
      const d = to.length();
      if (d > 2.48 || to.y > -.25) continue;
      const score = dir.dot(to)/d - d*.018;
      if (score > best) { best = score; target = s; }
    }
    return target && !occupied(target) ? target : null;
  }
  private dir = new THREE.Vector3(); private to = new THREE.Vector3();
}
