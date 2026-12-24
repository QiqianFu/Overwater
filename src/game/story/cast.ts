import * as THREE from 'three/webgpu';
import type { Game } from '../game';
import type { Place } from '../leisure/seats';
import { Person } from '../people/life/person';
import type { Post, Seat } from '../people/life/places';
import type { People, Resident } from '../people/system';
import type { Action, Role } from '../people/types';
import type { Plot } from './plot';
import { story, text } from './text';
import type { Hour } from './types';
import type { StoryWorld } from './world';

/** Who works there otherwise: the same place, and the same service. */
const OVER: Record<string, { venue: string; role: Role; n: number }> = { rafiq: { venue: 'lounge_bar', role: 'bartender', n: 0 }, zhouman: { venue: 'shop', role: 'shopkeeper', n: 0 }, sanjeev: { venue: 'main_hall', role: 'chef', n: 0 }, joy: { venue: 'main_hall', role: 'chef', n: 1 } };
/** Places on their feet, in the space of a building: x, z, the way they face, and what they do in turn. */
const STAND: Record<string, [string, number, number, number, Action[]]> = {
  'ibu hut': ['watersports', 2.9, -3.3, Math.PI, ['stand', 'talk', 'stand']],
  'nishan restaurant': ['main_hall', 3.4, -12.32, Math.PI, ['wipe', 'wipe', 'serve']],
  'areef restaurant': ['main_hall', -0.4, -5.2, 0, ['stand', 'talk', 'stand']],
  'sunita restaurant': ['main_hall', 7.6, -7.15, 0, ['stand', 'stand', 'talk']],
  'yining v404_gate': ['wv_404', 1.25, -6.9, Math.PI * 0.85, ['stand']],
  'musa v404_gate': ['wv_404', 0.95, -6.85, Math.PI * 0.9, ['stand']],
};

/** The people with names: who is where at which hour, and who stays away meanwhile. */
export class Cast {
  readonly people: People; readonly persons = new Map<string, Person>(); readonly here = new Map<string, { place: string; r: Resident }>();
  /** Seat beside somebody who sits, for the player. */ readonly beside = new Map<string, Place>();
  /** Posts that they share with somebody without a name. */ private works = new Map<string, Post>();
  constructor(private game: Game, private plot: Plot, private world: StoryWorld) {
    this.people = game.systems.find((s) => 'residents' in s) as unknown as People;
    for (const p of story.persons) { const l = this.world.look(text(`${p.id}.name`, 'zh')); if (!l) continue; const w = new Person(l, text(`${p.id}.name`), l.role === 'staff' ? 'staff' : l.role); w.story = p.id; this.persons.set(p.id, w); }
    for (const [id, o] of Object.entries(OVER)) { const r = this.people.residents.filter((q) => q.post?.venue === o.venue && q.post.role === o.role)[o.n]; if (r) this.works.set(id, r.post!); }
    this.beside.set('haris', world.bench[1]); this.beside.set('liang', world.guestChair);
  }
  person(id: string) { return this.persons.get(id)!; }

  private stand(id: string, place: string): Post | null {
    if (OVER[id]) return this.works.get(id) ?? null;
    const s = STAND[`${id} ${place}`]; if (!s) return null; const { world } = this.game.ctx, [plot, x, z, a, actions] = s, q = world.placed.find((p) => p.item.id === plot)!, at = new THREE.Vector3(x, 0, z).applyMatrix4(q.matrix); at.y = world.physics.floor(at.x, at.z, Math.max(q.matrix.elements[13] + 0.4, 2.2));
    return { venue: plot, position: at, angle: q.item.angle + a, role: this.person(id).look.role, name: text(`${id}.name`), actions };
  }
  private seat(id: string, place: string): { seat: Seat; table: Seat[] } | null {
    const { seats } = this.people;
    if (place === 'pitch') return { seat: this.world.bench[0], table: [this.world.bench[1]] }; if (place === 'v404_deck') return { seat: this.world.chair, table: [this.world.guestChair] };
    if (place === 'beach_bar') { // the stool nearest to the sea, and an empty one beside it
      const all = seats.filter((s) => s.venue === 'beach_bar').sort((a, b) => a.position.z - b.position.z), s = all[0], next = all.slice(1).sort((a, b) => a.position.distanceTo(s.position) - b.position.distanceTo(s.position))[0]; if (!s) return null; this.beside.set(id, next); return { seat: s, table: [next] };
    }
    if (place === 'lobby_bar') { const table = seats.filter((s) => s.group === 'lounge_bar:12'), [a, , c] = table; return a && c ? { seat: id === 'yicheng' ? a : c, table } : null; }
    return null;
  }

  /** Puts everybody where he belongs now. False when somebody has to wait for a free place. Musa and his buggy are in ride.ts. */
  arrange(hour: Hour, awake: boolean) {
    let done = true;
    for (const [id] of this.persons) {
      if (id === 'musa') continue; const place = this.plot.where(id, hour), now = this.here.get(id); if (now && now.place === place) continue;
      if (now) { this.people.discharge(now.r); this.here.delete(id); } if (place && awake && !this.put(id, place)) done = false;
    }
    return done;
  }
  put(id: string, place: string) {
    const who = this.person(id), post = this.stand(id, place), s = post ? null : this.seat(id, place); if (!post && !s) { console.warn('no place for', id, place); return true; }
    who.position.copy(post?.position ?? s!.seat.position); who.angle = post?.angle ?? s!.seat.angle; who.action = post?.actions[0] ?? 'sit'; who.face.copy(who.position); who.face.y += post ? 1.58 : 0.78; who.talking = 0; who.gaze = null;
    const r = this.people.enlist(who, post, s?.seat ?? null, s?.table); if (!r) return false; this.here.set(id, { place, r }); return true;
  }
  /** After the film has put everybody back: nobody of the story is there twice or against its will. */
  tidy(...others: (Resident | null)[]) { const own = new Set<Resident | null>([...[...this.here.values()].map((h) => h.r), ...others]); for (const r of [...this.people.residents]) if (r.who.story && !own.has(r)) this.people.discharge(r); }
  leave(id: string) { const now = this.here.get(id); if (now) { this.people.discharge(now.r); this.here.delete(id); } }
}
