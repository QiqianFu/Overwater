import * as THREE from 'three/webgpu';
import { Kit } from '../../assets/kit';
import { CAMERA_ONLY } from '../../world/chunks';
import { bakeSurface } from '../../world/materials';
import type { Torch } from '../../world/torch';
import type { Game } from '../game';
import type { Place } from '../leisure/seats';
import type { Look } from '../people/types';
import { looks, places, type Places } from '../places/system';
import { lines, ui } from './text';
import type { Hour } from './types';
import { t } from '../../world/language';

// The only file that knows how the places of the story are built (src/game/places/) and how the golden ray comes to the lamp.

/** How the story wants the world to be. */
export interface Scene { hour: Hour; awake: boolean; key316: boolean; tube: boolean; office: boolean; guards: boolean; lamp: boolean; tray: boolean; /** His papers lie on the table. */ folder: boolean; after: boolean; letter: boolean }
export interface Spot { at: THREE.Vector3; radius: number; /** Seen through walls: the player stands before it in any case. */ through?: boolean }

const V = THREE.Vector3;
export class StoryWorld {
  readonly places: Places; readonly material: THREE.Material;
  private group = new THREE.Group(); private plots = new Map<string, THREE.Matrix4>(); private spots = new Map<string, Spot>(); private second: THREE.Object3D | null = null;
  onLit?: (post: 'bridge' | 'office') => void;
  /** The old man's chair on the deck of 404, the one that is put beside it in the end, and the bench beside the pitch: his half and the player's. */
  readonly chair: Place; readonly guestChair: Place; readonly bench: [Place, Place];
  /** Where the lamp under the deck of 404 is. */ readonly lamp = new V();

  constructor(private game: Game) {
    const { scene } = game.ctx; this.places = places(game)!;
    const p = this.places; scene.add(this.group); // the material of the places has been drawn once while loading
    this.material = (p.deck.box.children.find((o) => o instanceof THREE.Mesh) as THREE.Mesh).material as THREE.Material; this.lamp.copy(p.lampPosition);
    const at = (o: THREE.Object3D) => { o.updateWorldMatrix(true, false); return new V().setFromMatrixPosition(o.matrixWorld); }, spot = (id: string, where: THREE.Vector3 | [string, number, number, number], radius = 2, through = false) => this.spots.set(id, { at: Array.isArray(where) ? this.point(where[0], where[1], where[2], where[3]) : where, radius, through });
    // boards on the outer wall of the watersports hut
    spot('o_board', at(p.wall.safety), 2.9); spot('o_board_after', this.spots.get('o_board')!.at, 2.9); spot('o_log', at(p.wall.tide), 2.3); spot('o_hut_closed', ['watersports', 2.05, 1.5, -2.5], 2.4);
    // the empty house
    spot('o_door316_locked', at(p.villa.sign), 2.5, true);
    spot('o_order316', at(p.villa.desk), 1.9); spot('o_guestbook', at(p.villa.guest), 1.9); spot('o_curtain', at(p.villa.curtain), 2.6); spot('o_tube', at(p.villa.tube), 2.3, true);
    // the owner's door
    spot('o_sign404', at(p.deck.sign), 2.2, true); spot('o_box404', at(p.deck.box), 1.9, true); this.spots.set('o_sign404_after', this.spots.get('o_sign404')!); spot('o_owner_note', this.spots.get('o_box404')!.at.clone().add(new V(0, 0.12, 0)), 1.9, true);
    // the duty office
    const door = at(p.office.handle); for (const id of ['o_duty_locked', 'o_duty_day', 'o_duty_door']) spot(id, door, 1.9, true);
    spot('o_lost', ['staff_q4', 1.15, 1.45, 1.13], 1.9); spot('o_roster', at(p.office.roster), 1.9); spot('o_binder', at(p.office.book), 1.9);

    // seats
    const owner = at(p.deck.owner), face = this.turn('wv_404') - 0.38;
    const seat = (venue: string, position: THREE.Vector3, angle: number): Place => ({ venue, kind: 'sofa', style: 'bench', group: venue, position, angle });
    this.chair = seat('wv_404', owner, face); this.guestChair = seat('wv_404', this.point('wv_404', 1, 2.205, 5.1), this.turn('wv_404') - 0.05); this.spots.set('o_watch', { at: owner.clone().add(new V(Math.cos(face) * 0.28, 0.12, -Math.sin(face) * 0.28).add(new V(Math.sin(face) * 0.24, 0, Math.cos(face) * 0.24))), radius: 2.4, through: true });
    this.bench = this.buildBench(seat); this.buildSign();
    const chair = p.deck.owner.parent!; { this.second = chair.clone(true); this.second.position.set(1, 0, 5.1); this.second.rotation.y = -0.05; this.second.visible = false; chair.parent!.add(this.second); }
    const f = new Kit().box([0.3, 0.012, 0.22], [0, 0.006, 0], 'fabric', 0x24506b).box([0.2, 0.004, 0.27], [0.03, 0.014, 0.01], 'paint', 0xf3ecd8, 0.12).box([0.19, 0.004, 0.26], [-0.05, 0.018, -0.01], 'paint', 0xe9dfc4, -0.2); this.folder = this.mesh(f, p.deck.near); this.folder.position.set(0.03, 2.341, 5.47); this.folder.rotation.y = -0.15; this.folder.visible = false;
    p.onLit = (post) => this.onLit?.(post);
  }
  /** The place and turn of a building, without its stretching: small things keep their shape. */
  plot(id: string) {
    let m = this.plots.get(id); if (!m) { const q = this.game.ctx.world.placed.find((o) => o.item.id === id)!; m = new THREE.Matrix4().makeRotationY(q.item.angle).setPosition(q.item.x, q.matrix.elements[13], q.item.z); this.plots.set(id, m); } return m;
  }
  turn(id: string) { return this.game.ctx.world.placed.find((o) => o.item.id === id)!.item.angle; }
  point(id: string, x: number, y: number, z: number) { return new V(x, y, z).applyMatrix4(this.plot(id)); }
  spot(id: string) { return this.spots.get(id) ?? null; }

  /** A mesh of its own out of simple parts, for the few things that belong to the story itself. */
  mesh(k: Kit, parent: THREE.Object3D = this.group) { const g = k.merge(); bakeSurface(g); const m = new THREE.Mesh(g, this.material); m.layers.set(CAMERA_ONLY); m.receiveShadow = true; parent.add(m); return m; }
  private near: THREE.Mesh[] = [];
  private buildBench(seat: (venue: string, position: THREE.Vector3, angle: number) => Place): [Place, Place] {
    const { physics } = this.game.ctx.world, x = 311.2, z = -40.1, angle = 1.996, y = physics.floor(x, z, 3), k = new Kit(), wood = 0x7d5a3d;
    for (const d of [-0.16, 0, 0.16]) k.box([1.7, 0.04, 0.14], [0, 0.43, d], 'wood', wood);
    for (const s of [-0.7, 0.7]) { k.box([0.07, 0.41, 0.4], [s, 0.205, 0], 'wood', 0x5f432e); k.box([0.06, 0.5, 0.06], [s, 0.62, -0.23], 'wood', 0x5f432e); }
    for (const h of [0.62, 0.79]) k.box([1.7, 0.11, 0.035], [0, h, -0.215], 'wood', wood);
    // a post with a lantern in front of one end
    k.cylinder(0.03, 0.025, 1.75, [-1.25, 0, 0.75], 'metal', 0x2b2622, 8).box([0.15, 0.03, 0.15], [-1.25, 1.99, 0.75], 'metal', 0x2b2622).box([0.12, 0.2, 0.12], [-1.25, 1.87, 0.75], 'lamp', 0xffd699);
    const m = this.mesh(k); m.position.set(x, y, z); m.rotation.y = angle; m.updateMatrixWorld(true); physics.add(m.geometry, m.matrixWorld); this.near.push(m);
    this.lantern(new V(-1.1, 1.85, 0.75).applyMatrix4(m.matrixWorld), new V(-0.1, 0.9, 0.05).applyMatrix4(m.matrixWorld));
    const place = (s: number) => seat('pitch', new V(s, 0.45, 0.03).applyMatrix4(m.matrixWorld), angle); return [place(-0.4), place(0.4)];
  }

  /** The sign on the closed hut: a small board that can be read by night. */
  private buildSign() {
    const m = this.mesh(new Kit().box([0.66, 0.34, 0.03], [0, 0, 0], 'wood', 0x5b3a26)), page = document.createElement('canvas'), g = page.getContext('2d')!; page.width = 512; page.height = 256; g.fillStyle = '#efe2bd'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#33403c'; g.textAlign = 'center';
    lines('o_hut_closed.lines')[0].split(t(/(?<=\u3002)/, /(?<=sunrise\.) /)).forEach((l, i, all) => { g.font = `600 ${i ? 38 : 60}px "Noto Serif CJK SC","Songti SC",serif`; g.fillText(l, 256, all.length > 1 ? 105 + i * 85 : 145, 470); });
    const map = new THREE.CanvasTexture(page); map.colorSpace = THREE.SRGBColorSpace; const face = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.28).translate(0, 0, 0.017), new THREE.MeshStandardNodeMaterial({ map, emissiveMap: map, emissive: 0x5a4a30, roughness: 0.8 })); face.layers.set(CAMERA_ONLY); m.add(face);
    m.position.copy(this.point('watersports', 2.05, 1.5, -2.47)); m.rotation.y = this.turn('watersports') + Math.PI; this.near.push(m);
  }

  private written = false; private lit = false;
  /** Brings everything in line with the story; called after every change. */
  arrange(s: Scene) {
    const p = this.places, { world } = this.game.ctx, night = s.hour === 'night' && s.awake; if ((night && s.lamp) !== this.lit) { this.lit = night && s.lamp; this.places.lamp(this.lit); if (this.game.manta) this.game.manta.lamp = this.lit; }
    world.rooms.unlock('wv_316', s.key316); p.tube.visible = s.tube; if (s.after) p.pull(true);
    p.office.open(night && s.office); p.watch(night && s.guards); p.tray.visible = s.tray && s.awake; p.deck.letter.visible = s.letter; this.second!.visible = s.after && s.awake; this.folder.visible = s.folder && night;
    if (s.after === this.written) return; this.written = s.after; p.paper.write('safety', s.after ? ui('face.board_after') : undefined); p.paper.write('suite', s.after ? ui('face.404_after') : undefined); p.paper.write('letter', s.after ? lines('p_owner_a.0').join('\n') : undefined, s.after ? 'paper' : undefined);
    if (s.after && !this.solid) { this.solid = true; this.second!.updateWorldMatrix(true, true); const m = this.second!.children.find((o): o is THREE.Mesh => o instanceof THREE.Mesh); if (m) world.physics.add(m.geometry, m.matrixWorld); }
  }
  private solid = false; private folder: THREE.Mesh;
  look(name: string): Look | undefined { return (looks as Record<string, Look>)[name]; }
  pull(on: boolean) { this.places.pull(on); }
  /** Somebody inside steps up to the door: the light behind the curtains goes down and up again. */
  dim(on: boolean) { this.places.deck.dim(on); }
  /** The deck of 404 and the water before its steps: 2 on the deck, 1 close by, 0 elsewhere. */
  private q = new V();
  atDeck(p: THREE.Vector3) { const q = this.q.copy(p).applyMatrix4(this.inverse ??= this.plot('wv_404').clone().invert()); return q.x > -8.6 && q.x < 4 && q.z > 2.4 && q.z < 8.2 && q.y > 1.5 ? 2 : Math.hypot(q.x - 4, q.z - 6) < 15 && q.z > 0 ? 1 : 0; }
  private inverse?: THREE.Matrix4;
  /** Whether the player is in the empty house. */
  inside() { const { rooms } = this.game.ctx.world; return rooms.inside >= 0 && rooms.current?.placed.item.id === 'wv_316'; }
  /** Two small lanterns, so that the faces of those who sit there at dusk can be seen: on the arm of the bench and over the seaward stools. */
  private lanterns: { at: THREE.Vector3; torch: Torch }[] = [];
  lantern(from: THREE.Vector3, to: THREE.Vector3) { const torch = this.game.ctx.world.torch(); torch.shadow = torch.beam = false; torch.angle = 1.25; torch.edge = 0.95; torch.range = 4.5; torch.power = 0.12; torch.color.setRGB(1, 0.75, 0.49); torch.position.copy(from); torch.direction.subVectors(to, from); this.lanterns.push({ at: from.clone(), torch }); }
  update() {
    const eye = this.game.ctx.camera.position, dark = this.game.ctx.world.time.lamps > 0.6; for (const m of this.near) m.visible = m.position.distanceToSquared(eye) < 70 * 70;
    for (const l of this.lanterns) l.torch.on = dark && l.at.distanceToSquared(eye) < 25 * 25;
  }
}
