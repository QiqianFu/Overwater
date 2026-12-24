import * as T from 'three/webgpu';
import { details } from '../../details/beach_villa_open';
import { guestDeck, mirror, width } from '../../assets/rooms/beach_deck';
import { Kit, MAT, type V3 } from '../../assets/kit';
import { CHUNK, lod, placeChunked } from '../chunks';
import type { Placed } from '../assets';
import type { TimeOfDay } from '../settings';
import { keepSurface } from '../materials';
import type { CollisionWorld } from '../physics';
import { classOf, join, split } from './parts';
import { suiteFront } from './suites';
import { RoomVolume } from './light';
import type { Room, DoorGroup } from './index';
import type { LeafCells, VoxelGrid } from './grid';

const COUNT = 4;
const spots = [
  ['desk', -1.71, 1.102, -1.61, 'wood'],
  ['nightstand', -1.78, .81, -.42, 'wood'],
  ['pillow', -1.61, .99, .34, 'fabric'],
  ['shelf', 1.95, 1.029, 1.64, 'wood'],
  ['basin', -1.19, 1.059, -2.76, 'marble'],
  ['safe', 1.765, .672, -1.9, 'metal'],
] as const;

export function places(p: Placed) {
  return spots.map(([id, x, y, z, surface]) => ({ id, position: new T.Vector3(x, y, z).applyMatrix4(p.matrix), surface }));
}

// The outside stays in the same batch, including its night lighting. Only the two leaves turn.
// The back of each curtain is open to the guest's view of the sea.
function blinds(door: boolean) {
  const k = new Kit();
  const panel = (a: number,b: number,dark = false) => {
    const count = dark ? 1 : 14;
    for (let i=0;i<count;i++) {
      const l = a+(b-a)*i/count, r = a+(b-a)*(i+1)/count;
      const tint = dark ? 0x21464b : i%2 ? 0xd4d3c7 : 0xbebfb5;
      if (door) k.face([[l,.06,-.037],[l,2.35,-.037],[r,2.35,-.037],[r,.06,-.037]],'glass',tint);
      else k.face([[l,.35,4.817],[r,.35,4.817],[r,2.78,4.817],[l,2.78,4.817]],'glass',tint);
    }
  };
  if (door) panel(.04,.98);
  else { panel(-1.86,-1.02); panel(-1.02,-.18,true); panel(-.18,.66); }
  return k.merge();
}

// Only the structure and the terrace face outwards. The walled courtyard can be seen from above.
export function separate(body: T.BufferGeometry) {
  const p = body.attributes.position, n = body.attributes.normal;
  // The deck and roof come first, followed by the foundation at the back of the court.
  let end = 0;
  while (end < p.count && p.getZ(end) > -8) end+=3;
  const [interior, shell] = split(body, t => {
    const i = t*3;
    if (i < end) return true;
    const x = (p.getX(i)+p.getX(i+1)+p.getX(i+2))/3, y = (p.getY(i)+p.getY(i+1)+p.getY(i+2))/3, z = (p.getZ(i)+p.getZ(i+1)+p.getZ(i+2))/3;
    // The whole garden, including the inner wall faces, takes light from this room's probes.
    if (z < -4.69) return y > 3.03;
    if (y < .32 || z > 4.75 || Math.abs(x) > 2.16) return true;
    if (z > 4.73 && n.getZ(i) > 0) return true;
    return x > 1.84 && z > -.84 && z < .53 && y < 3.04 && (x > 1.85 || n.getX(i) > 0);
  });
  // Back of the roof above the vaulted ceiling. The sun shadow pass draws the back faces.
  const under = new Kit();
  for (const s of [-1,1]) {
    const a: V3 = [s*2.3,3.22,-4.69], b: V3 = [s*2.3,3.22,4.9];
    const c: V3 = [0,4.76,4.9], d: V3 = [0,4.76,-2.58];
    under.face(s>0 ? [a,b,c,d] : [d,c,b,a],'wood',0x593b2a);
  }
  under.face([[-2.3,3.22,-4.69],[2.3,3.22,-4.69],[0,4.76,-2.58]],'wood',0x593b2a);
  const out = join([shell, under.merge()]); keepSurface(out);
  return { interior, shell: out };
}

type Write = (matrix: T.Matrix4) => void;
const toPlot = new T.Vector3(-width,1,1);

function facade(group: T.Group, rooms: Room[], shell: T.BufferGeometry, court: T.BufferGeometry, far: T.BufferGeometry[], material: T.Material, scale: number) {
  const cells = new Map<string, Room[]>(), write = new Map<DoorGroup, Write>();
  const entrance = rooms[0].doors.find(g=>g.id==='entrance')!.leaves[0].geometry;
  const deck = rooms[0].doors.find(g=>g.id==='deck')!.leaves[0];
  const door = join([deck.geometry,blinds(true)]), fixed = mirror(blinds(false),1/width);
  const drawn = join([shell,fixed]);
  const guest = join([fixed,...guestDeck(split(shell,t => {
    const i = t*3, p = shell.attributes.position, m = classOf(shell,t);
    return p.getZ(i)>4.91 && p.getY(i)>1.9 && p.getY(i)<2.4 && (m===MAT.metal || m===MAT.lamp);
  })[0])]);
  [door,drawn,guest,entrance].forEach(keepSurface);
  for (const r of rooms) {
    const { x, z } = r.placed.item;
    const key = [Math.floor(x/CHUNK), Math.floor(z/CHUNK), Math.sign(r.lod.scale.x)].join();
    const list = cells.get(key) ?? []; list.push(r); cells.set(key, list);
  }
  for (const list of cells.values()) {
    const center = list.reduce((c,r) => c.add(r.lod.position), new T.Vector3()).divideScalar(list.length);
    // Keep the reflection in the batch transform. Instance matrices must have positive determinant.
    const sign = Math.sign(list[0].lod.scale.x);
    const relative = (s: number) => new T.Matrix4().makeScale(s,1,1).setPosition(center).invert();
    const local = list.map(r => relative(sign).multiply(r.placed.matrix));
    // The shader reads the original model coordinates for tiles and timber grain.
    const plots = list.map(r => relative(-sign).multiply(r.placed.matrix).scale(toPlot));
    const batch = (g: T.BufferGeometry, door = false) => {
      const mesh = new T.InstancedMesh(g, material, list.length);
      mesh.scale.x = door ? sign : -sign;
      if (!door) plots.forEach((m,i) => mesh.setMatrixAt(i,m));
      return mesh;
    };
    const hero = list[0] === rooms[0];
    const block = lod([hero ? guest : drawn, ...far].map(g => batch(g)), center, { near: Math.max(35, 62*scale), far: 173*scale });
    group.add(block);
    const near = new T.Group(), first = block.levels[0];
    near.add(first.object); first.object = near; block.add(near);
    // From the lane and above, keep the original open court. Withdraw it when the room is visible.
    const yard = batch(court), hidden = new T.Matrix4().makeTranslation(0,-50,0);
    yard.instanceMatrix.setUsage(T.DynamicDrawUsage);
    yard.castShadow = yard.receiveShadow = true;
    yard.computeBoundingSphere(); near.add(yard);
    list.forEach((r,i) => r.showCourt = on => {
      yard.setMatrixAt(i,on ? plots[i] : hidden); yard.instanceMatrix.needsUpdate = true;
    });
    [entrance, door].forEach((g,k) => {
      const mesh = batch(g,true); mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.userData.door = true;
      list.forEach((r,i) => {
        const door = r.doors.find(d => d.id === (k ? 'deck' : 'entrance'))!, pose = new T.Matrix4();
        const set = (m: T.Matrix4) => { mesh.setMatrixAt(i, pose.multiplyMatrices(local[i], m)); mesh.instanceMatrix.needsUpdate = true; };
        set(door.leaves[0].home); write.set(door,set);
      });
      mesh.computeBoundingSphere(); mesh.boundingSphere!.radius += 1.2;
      near.add(mesh);
    });
  }
  return write;
}

/** Each plan shares one grid and a small pool of probe sets. */
export class Beach {
  readonly houses = new Map<string, Room>();
  readonly cache: Room[] = [];
  private free: RoomVolume[] = [];
  private cells: LeafCells[] = [];
  private write!: Map<DoorGroup, Write>;
  private local = new T.Vector3(); private direction = new T.Vector3(); private to = new T.Vector3();
  private lastEye = new T.Vector3(); private step = new T.Vector3();
  private original: T.LOD[] = []; private row = new T.Group();
  private closed: (on: boolean) => void; private holiday: (on: boolean) => void;
  private inRaid = false;
  private grid: VoxelGrid;
  requested?: Room;
  private bounds = new T.Box3();
  private clip = new T.Matrix4();
  private frustum = new T.Frustum();
  private opening = new T.Box3();

  constructor(readonly model: Room, all: Room[], scenery: T.Group, closed: Placed[], physics: CollisionWorld,
    private time: TimeOfDay, material: T.Material, scale: number, renderer: T.WebGPURenderer) {
    const old = closed[0].asset.levels;
    this.grid = model.volume.grid;

    for (const r of all) { r.beach = this; this.houses.set(r.placed.item.id,r); this.bounds.expandByPoint(r.lod.position); }
    this.bounds.expandByScalar(27);
    if (model.suite) {
      const front = suiteFront(this.row,all,closed,physics,material,scale);
      this.write = front.write;
      model.collisions.push(...front.solids);
    } else {
      // The hero plot has no closed copy.
      const hero = model.placed.matrix.clone().scale(new T.Vector3(width,1,1));
      placeChunked(scenery,old,material,[hero],{near:62*scale,far:173*scale});
      physics.add(old[0],hero);
    }
    scenery.traverse(o => { if (o instanceof T.LOD && (o.levels[0].object as T.Mesh).geometry === old[0]) this.original.push(o); });
    this.closed = physics.switchable(new Set([old[0]]));
    this.holiday = physics.switchable(new Set(model.collisions));
    this.closed(false);
    if (!model.suite) {
      for (const r of all) {
        const p = new T.Vector3(2.96, .35, -.155).applyMatrix4(r.placed.matrix);
        p.y = physics.floor(p.x,p.z,p.y+.2);
        r.blocked = physics.push(p,.32,1.78,.29,true) > .03 ||
          !physics.clear(p.clone().setY(p.y+1.4),new T.Vector3(2.04,1.42,-.15).applyMatrix4(r.placed.matrix),false);
      }
      const p = old[0].attributes.position;
      const court = split(old[0],t => {
        const i = t*3;
        return Math.max(p.getZ(i),p.getZ(i+1),p.getZ(i+2)) < -4.64 && Math.min(p.getZ(i),p.getZ(i+1),p.getZ(i+2)) < -4.7 && p.getY(i)<2.5;
      })[1];
      const rear = new Kit();
      rear.box([5.42,3.04,.04],[0,1.52,-4.67],'plaster',0xeee3ce);
      const yard = join([court,rear.merge()]); keepSurface(yard);
      const shell = mirror(model.shell!,1/width);
      this.write = facade(this.row, all, shell, yard, old.slice(1), material, scale);
      // Keep the island light grid's original order when it groups nearby fixtures.
      const lamps = split(shell, t => classOf(shell,t) === MAT.lamp)[1];
      const [porch,entry] = split(lamps,t => lamps.attributes.position.getZ(t*3)<0);
      const garden = split(yard,t => classOf(yard,t) === MAT.lamp)[1];
      this.lanterns = join([entry,garden,porch]);
    }
    scenery.add(this.row);
    this.cache.push(model); this.cells = model.allCells();
    for (let i = 1; i < COUNT; i++) {
      const v = new RoomVolume(this.grid, model.placed.matrix, model.module.lights, time, model.volume.setting, model.volume);
      v.clear(renderer); this.free.push(v);
    }
  }

  // Move the entrance lamps with the doors. Keep the original light layout on the unscaled guest plot.
  private lanterns!: T.BufferGeometry;
  lampPlots(placed: Placed[]) {
    const original = placed.find(p => p.asset.name === 'beach_villa')!.asset;
    const asset = { ...original, levels: [this.lanterns] };
    return placed.map(p => p.asset === original ? { ...p, asset } : p);
  }

  async furnish(itemsToPlace = details) {
    const files = import.meta.glob<{ build(): T.BufferGeometry }>('/src/assets/details/*.ts');
    const items = new Map<string,T.BufferGeometry>(), groups = new Map<string,T.BufferGeometry[]>();
    await Promise.all([...new Set(itemsToPlace.map(d => d.item))].map(async id => {
      const file = await files['/src/assets/details/'+id+'.ts'](); items.set(id,file.build());
    }));
    for (const d of itemsToPlace) {
      const key = d.z > 4.8 ? 'terrace' : this.model.gate(d)?.key ?? 'room', parts = groups.get(key) ?? [];
      const g = items.get(d.item)!.clone(), s = d.scale ?? 1;
      parts.push(g.scale(s,s,s).rotateY(d.angle).translate(d.x,d.y,d.z)); groups.set(key,parts);
    }
    for (const [key,parts] of groups) {
      const g = join(parts); keepSurface(g);
      if (key === 'terrace') this.model.addDetail(g,key);
      else for (const r of this.houses.values()) r.addDetail(g,key);
    }
  }

  // Both sets must be drawn once during warm-up. The raid also surveys the original doors at startup.
  mode(raid: boolean) {
    this.inRaid = raid;
    const show = (o: T.Object3D, on: boolean) => {
      o.visible = on; o.traverse(m => { if (m instanceof T.Mesh && !m.userData.door) m.castShadow = on; });
    };
    show(this.row,!raid); for (const o of this.original) show(o,raid);
    this.closed(raid); this.holiday(!raid);
    if (raid) {
      this.requested = undefined;
      for (const r of this.houses.values()) r.shown = false;
    }
  }
  get raid() { return this.inRaid; }
  turn(g: DoorGroup) { this.write.get(g)?.(g.leaves[0].group.matrix); }
  get memory() {
    return { houses: this.cache.map(r => r.placed.item.id), free: this.free.length, voxelBytes: this.grid.data.byteLength,
      probeBytesPerSlot: this.model.volume.info.probes * (3*32 + 2*8) };
  }

  /** Patch only the slices where leaves differ from the previous dispatch. */
  select(r: Room) {
    const next = r.allCells(), old: LeafCells[] = [], moved: LeafCells[] = [];
    for (let i=0;i<next.length;i++) if (next[i] !== this.cells[i]) { old.push(this.cells[i]); moved.push(next[i]); }
    if (old.length) r.volume.patch(this.grid.doors(old,moved,next));
    this.cells = next;
  }

  retime(t: TimeOfDay) {
    // On leaving a raid the holiday clock returns before control does, still behind the dark screen.
    if (this.inRaid && this.time !== t) this.mode(false);
    this.time = t;
  }
  private prepare(r: Room, renderer: T.WebGPURenderer, eye: T.Vector3, force: boolean) {
    if (r.resident) return;
    if (!this.free.length) {
      const old = this.cache.find(q => !q.shown && !q.entered && (force || q.lod.position.distanceTo(eye) > 18))
        ?? this.cache.find(q => !q.shown && q.lod.position.distanceTo(eye) > 22)
        ?? (force ? this.cache.find(q => !q.shown) : undefined);
      if (!old) return;
      this.cache.splice(this.cache.indexOf(old),1); this.free.push(old.release());
    }
    this.cache.push(r); r.attach(this.free.pop()!, renderer, this.time);
  }

  // An open door on the other side of a party wall is not a view into the room.
  visible(r: Room, eye: T.Vector3, camera: T.PerspectiveCamera | null) {
    const q = r.local(eye,this.local);
    if (r.contains(q)) return true;
    const inView = (box: T.Box3) => !camera || this.frustum.intersectsBox(box.applyMatrix4(r.placed.matrix));
    if (!r.suite && q.y > 2.76 && q.y < 6 && q.z < -3 && Math.abs(q.x) < 8 && q.z > -13) {
      this.opening.min.set(-2.2,2.75,-7.9); this.opening.max.set(2.2,2.9,-5.2);
      if (inView(this.opening)) return true;
    }
    for (const g of r.outdoors) {
      if (g.at <= 0 || !r.outsideDoor(g,q)) continue;
      // The side door looks into a narrow recess, the windows on the deck do not.
      if (!r.suite && g.id === 'entrance' && Math.abs(q.z+.15) > 1+2.4*(q.x-1.8)) continue;
      if (inView(this.opening.copy(g.leaves[0].closed).expandByScalar(.08))) return true;
    }
    return false;
  }

  update(eye: T.Vector3, camera: T.PerspectiveCamera | null, renderer: T.WebGPURenderer) {
    if (this.inRaid) return null;
    this.step.subVectors(eye,this.lastEye).setY(0).normalize(); this.lastEye.copy(eye);
    if (!this.bounds.containsPoint(eye) && !this.cache.some(r => r.entered || r.shown)) return null;
    let nearest: Room | null = null, best = 7*7;
    if (camera) {
      camera.getWorldDirection(this.direction);
      this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse), camera.coordinateSystem);
    }
    for (const r of this.cache) {
      r.shown = this.visible(r,eye,camera);
      if (r.entered && !r.pending && r.lod.position.distanceToSquared(eye) > 20*20) {
        for (const g of r.doors) if (g.goal && !g.cabinet) r.setDoor(g,false);
        r.entered = false;
      }
    }
    for (const r of this.houses.values()) {
      if (r.lod.position.distanceToSquared(eye) > 14*14) continue;
      const q = r.local(eye,this.local);
      if (r.contains(q)) { nearest = r; best = -1; break; }
      if (q.y > 3 || q.y < 0) continue;
      for (const g of r.outdoors) {
        const side = !r.suite && g.id === 'entrance';
        if (!r.outsideDoor(g,q)) continue;
        const door = g.leaves[0].closed.getCenter(this.to);
        const dx = door.x-q.x, dz = door.z-q.z, distance = dx*dx+dz*dz;
        if (distance >= best) continue;
        if (distance > 2.4**2) {
          // Further out, approach the door head on, with a clear path to its outer face.
          door.y = q.y;
          if (Math.abs(side ? dz : dx) > 1.5) continue;
          door.applyMatrix4(r.placed.matrix).sub(eye);
          const range = Math.sqrt(distance);
          if (door.dot(this.step) < .8*range || camera && door.dot(this.direction) < .86*range) continue;
          if (!r.resident && !r.physics.clear(eye,door.set(q.x+.95*dx,q.y,q.z+.95*dz).applyMatrix4(r.placed.matrix),false)) continue;
        }
        nearest = r; best = distance;
      }
    }
    const target = best < 0 ? nearest : this.requested ?? nearest;
    if (!target) return null;
    this.prepare(target,renderer,eye,best < 2.4**2 || !!this.requested);
    if (!target.resident) return null;
    if (this.cache.at(-1) !== target) {
      this.cache.splice(this.cache.indexOf(target),1); this.cache.push(target);
    }
    return target;
  }
}
