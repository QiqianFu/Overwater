import * as THREE from 'three/webgpu';
import type { Game } from '../game/game';
import { bottle } from '../game/manta/bottle';
import type { Cast } from '../game/story/cast';
import { Papers } from '../game/places/paper';
import { places } from '../game/places/system';

export interface Mystery {
  /** The green lamp under the last house, with the golden ray circling in its light. */ lamp?: boolean;
  /** The two men on night watch. */ guards?: boolean;
  /** The empty house 316 is open. */ empty?: boolean;
  /** The bottle and the opened letter on the boards of a jetty: x and z, and the way they lie. */ letter?: { at: [number, number]; turn: number; text: string };
  /** The curtain of the empty house is drawn aside. */ light?: boolean;
  /** Somebody of the story in his place. */ person?: [id: string, place: string];
}
type Tale = { cast: Cast; plot: { flags: Set<string> } };

/** Scenes of the hidden story for the film: its places, lights and people, with nothing found, said or saved. */
export class MysteryStage {
  private o: Mystery | null = null; private table: THREE.Group | null = null; private back: (() => void) | null = null; private look: { bottle: ReturnType<typeof bottle>; papers: Papers } | null = null;
  constructor(private game: Game) {}
  private get tale() { return this.game.tale as unknown as Tale | undefined; }

  begin(o: Mystery, fault: (what: string) => void) {
    const { game } = this, p = places(game); if (!p) return fault('no places of the story'); this.o = o;
    if (o.lamp) { p.lamp(true); if (game.manta) game.manta.lamp = true; } if (o.guards) p.watch(true, () => {}); if (o.empty) { const { rooms } = game.ctx.world; rooms.unlock('wv_316', true); rooms.of('wv_316')?.lock(false); /* now: the screen is dark */ if (o.light) p.pull(true); }
    if (o.person) {
      const [id, place] = o.person, cast = this.tale?.cast; if (!cast) return fault('no story'); const now = cast.here.get(id), w = cast.person(id), { angle, action } = w, at = w.position.clone(), face = w.face.clone();
      if (now) cast.people.discharge(now.r); if (!cast.put(id, place)) fault(`no place for ${id}`);
      // Stage.leave puts the old list of people back as it was, so he only has to stand there again
      this.back = () => { const r = cast.here.get(id)?.r; if (r && r !== now?.r) cast.people.discharge(r); if (now) cast.here.set(id, now); else cast.here.delete(id); w.position.copy(at); w.face.copy(face); w.angle = angle; w.action = action; };
    }
    if (o.letter) {
      const g = (this.table = new THREE.Group()), { at, turn, text } = o.letter;
      this.look ??= { bottle: bottle('clue.dhoni', false), papers: new Papers() }; const b = this.look.bottle; g.position.set(at[0], game.ctx.world.physics.floor(at[0], at[1], 3) + 0.003, at[1]); g.rotation.y = turn;
      b.group.visible = true; for (const m of b.group.children) m.visible = ((m as THREE.Mesh).material as THREE.Material).transparent; /* only the glass: the cork is drawn and the roll is out */ b.gain.value = 0.55; b.group.position.set(-0.235, 0.062, -0.05); b.group.rotation.set(0, 0.35, Math.PI / 2 - 0.02, 'YXZ'); g.add(b.group);
      this.look.papers.add(g, 'letter', 0.3, 0.21, 0.02, 0.004, 0.03, 'paper', -0.12, true); this.look.papers.write('letter', text, 'paper'); this.sheet(this.look.papers.get('letter')); game.ctx.scene.add(g);
    }
  }
  /** Paper that was rolled up for years does not lie flat. */
  private sheet(m: THREE.Mesh) {
    const g = new THREE.PlaneGeometry(0.3, 0.21, 40, 20), v = g.attributes.position; for (let i = 0; i < v.count; i++) { const x = v.getX(i) / 0.15, y = v.getY(i) / 0.105; v.setZ(i, 0.03 * Math.abs(x) ** 3.2 + 0.0016 * Math.sin(y * 9) * (1 - x * x) + 0.004 * Math.max(0, y) ** 2); }
    g.computeVertexNormals(); m.geometry = g; (m.material as THREE.Material).side = THREE.DoubleSide;
  }
  end() {
    const { o, game } = this; if (!o) return; this.o = null; const p = places(game)!;
    if (o.lamp) { p.lamp(false); if (game.manta) game.manta.lamp = false; } if (o.guards) p.watch(false); if (o.light) p.pull(false); if (o.empty && !this.tale?.plot.flags.has('key316')) { const { rooms } = game.ctx.world; rooms.unlock('wv_316', false); rooms.of('wv_316')?.lock(true); }
    this.back?.(); this.back = null; if (this.table) { this.table.removeFromParent(); this.table.clear(); this.table = null; }
  }
}
