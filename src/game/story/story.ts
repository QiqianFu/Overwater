import type { Game } from '../game';
import { clues } from './clues';
import { Plot } from './plot';
import { ui } from './text';

const storage = () => { try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; } };

/** The store of the clues, for everybody; what the story does with them is in system.ts. */
export class Story {
  readonly plot = new Plot(storage());
  private listeners = new Set<(id: string) => void>();
  private game: Game;
  constructor(game: Game) { this.game = game; }
  has(id: string) { return clues.some(c => c.id === id) && (this.plot.papers.has(id) || !!this.game.economy?.count(id)); }
  available(id: string) {
    const c = clues.find(c => c.id === id);
    return !!c && !this.has(id) && (!c.after || this.has(c.after));
  }
  /** Something was found outside of the story's own places: the letter in the wreck. */
  found(id: string) {
    if (!this.available(id) || this.game.economy?.keep(id) !== null) return false;
    this.know(id);
    for (const f of this.listeners) f(id);
    return true;
  }
  /** The letter opens the story, also one that was found before there was a story. */
  know(id: string) {
    const o = this.plot.data.objects.find(o => o.gives === id && !o.when.length && o.sets?.some(f => this.plot.data.steps[0].id === f));
    if (!o || this.plot.started) return;
    this.plot.looked(o); this.plot.read(id, Infinity);
  }
  onFound(f: (id: string) => void) { this.listeners.add(f); return () => this.listeners.delete(f); }
  /** What the book of fishes adds about the golden ray in the end. */
  get golden() { return this.plot.ended && this.plot.settled ? ui('golden') : ''; }
}
