import { story } from './text';
import type { Hour, Line, Places, Root, StoryData, ThingData } from './types';

export const KEY = 'maldives.story.v1';
interface Save { v: 1; flags: string[]; papers: string[]; heard: string[]; at: Record<string, string>; turn: Record<string, number>; since: number; settled: boolean }
const list = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
/** What is only true once a night has passed after the end: until then nobody can know about it. */
const LATER = new Set(['ended', 'end_a', 'end_b']);

/**
 * The state of the story and its rules, without a world: which flags stand, what can be asked, read and seen, and what
 * follows. Flags are only ever set, so nothing that was missed is lost, and every step can be reached from any state.
 */
export class Plot {
  readonly flags = new Set<string>(); readonly papers = new Set<string>(); readonly heard = new Set<string>();
  /** Where each talk was left. */ readonly at = new Map<string, string>();
  /** Seconds of play since the last step was done. */ since = 0;
  /** The day after the end has come. */ settled = false;
  /** Counts up with every change, so that others notice. */ version = 0;
  onStep?: (step: string) => void; onPaper?: (paper: string) => void;
  private turn = new Map<string, number>(); private parents = new Map<Line, Line | null>(); private roots = new Map<Line, Root>(); readonly nodes = new Map<string, Line>();
  private elapsed = 0;

  private store?: Pick<Storage, 'getItem' | 'setItem'>; readonly data: StoryData;
  constructor(store?: Pick<Storage, 'getItem' | 'setItem'>, data: StoryData = story) {
    this.store = store; this.data = data;
    const walk = (n: Line, up: Line | null, root: Root) => { this.nodes.set(n.id, n); this.parents.set(n, up); this.roots.set(n, root); n.options?.forEach((c) => walk(c, n, root)); };
    for (const d of data.dialogues) walk(d, null, d);
    this.load();
  }

  // ---------------------------------------------------------------- the save
  private load() {
    let raw: string | null = null; try { raw = this.store?.getItem(KEY) ?? null; } catch { this.store = undefined; }
    if (!raw) return;
    let s: Partial<Save> | null = null; try { s = JSON.parse(raw); } catch { /* damaged */ }
    if (!s || typeof s !== 'object' || s.v !== 1) { try { this.store?.setItem(`${KEY}.backup`, raw); } catch { /* no room for a copy */ } }
    if (!s || typeof s !== 'object') return;
    // whatever this version knows is taken over, the rest is left out
    const known = new Set([...this.data.objects, ...this.nodes.values()].flatMap((o) => o.sets ?? [])), strings = (x: unknown) => (Array.isArray(x) ? x.filter((q): q is string => typeof q === 'string') : []);
    for (const f of strings(s.flags)) if (known.has(f)) this.flags.add(f);
    for (const p of strings(s.papers)) if (this.data.papers.some((q) => q.id === p)) this.papers.add(p);
    for (const h of strings(s.heard)) if (this.nodes.has(h) || this.data.objects.some((o) => o.id === h)) this.heard.add(h);
    if (s.at && typeof s.at === 'object') for (const [k, v] of Object.entries(s.at)) { const n = this.nodes.get(v); if (n && this.roots.get(n)!.id === k) this.at.set(k, v); }
    if (s.turn && typeof s.turn === 'object') for (const [k, v] of Object.entries(s.turn)) if (this.nodes.has(k) && Number.isSafeInteger(v) && v >= 0) this.turn.set(k, v);
    if (Number.isFinite(s.since) && s.since! >= 0) this.since = s.since!;
    this.mend(); this.settled = s.settled === true && this.flags.has('ended');
  }
  save() {
    this.elapsed = 0;
    const s: Save = { v: 1, flags: [...this.flags], papers: [...this.papers], heard: [...this.heard], at: Object.fromEntries(this.at), turn: Object.fromEntries(this.turn), since: Math.round(this.since), settled: this.settled };
    try { this.store?.setItem(KEY, JSON.stringify(s)); } catch { /* it lasts until the page is left */ }
  }
  /** A step that is done takes everything with it that must have come before, in case a save lost some of it. */
  private mend() {
    const add = (f: string) => {
      if (this.flags.has(f) && done.has(f)) return; this.flags.add(f); done.add(f);
      for (const b of this.data.steps.find((s) => s.id === f)?.before ?? []) add(b);
      const known = (o: Line | ThingData) => o.sets!.filter((g) => this.flags.has(g)).length, by: (Line | ThingData)[] = [...this.data.objects, ...this.nodes.values()].filter((o) => o.sets?.includes(f)).sort((a, b) => known(b) - known(a));
      for (let n: Line | ThingData | null = by[0] ?? null; n; n = this.parents.get(n as Line) ?? null) {
        for (const g of n.sets ?? []) add(g); if (n.gives) this.papers.add(n.gives);
        for (const w of n.when ?? []) if (w[0] !== '!') add(w);
      }
    }, done = new Set<string>();
    for (const f of [...this.flags]) add(f);
  }
  reset() { for (const s of [this.flags, this.papers, this.heard, this.at, this.turn]) s.clear(); this.since = 0; this.settled = false; this.version++; this.save(); }
  /** For tests: as if everything before this step had been done. */
  jump(step: string) {
    this.reset(); const i = this.data.steps.findIndex((s) => s.id === step), n = i < 0 ? this.data.steps.length : i; if (i < 0 && step !== 'end_a' && step !== 'end_b') throw new Error(`unknown step ${step}`);
    if (i < 0) { this.flags.add(step); this.settled = true; }
    for (const s of this.data.steps.slice(0, n)) this.flags.add(s.id); this.mend(); this.version++; this.save();
  }

  // ---------------------------------------------------------------- what is true
  /** `now`: also what nobody else can know yet. */
  holds(when: string[] | undefined, now = false) {
    return (when ?? []).every((w) => { const not = w[0] === '!', f = not ? w.slice(1) : w, on = this.flags.has(f) && (now || not || this.settled || !LATER.has(f)); return on !== not; });
  }
  get started() { return this.flags.has(this.data.steps[0].id); }
  get ended() { return this.flags.has('ended'); }
  /** The step the player is at now, or null when all is done. */
  get step() { return this.data.steps.find((s) => !this.flags.has(s.id)) ?? null; }
  get last() { return this.data.steps.filter((s) => this.flags.has(s.id)).at(-1) ?? null; }

  /** Where somebody is at an hour, or null. */
  where(person: string, hour: Hour): string | null {
    const p = this.data.persons.find((q) => q.id === person)!; let at: Places = p.at;
    for (const a of p.after ?? []) if (this.holds(a.when)) at = a.at;
    return at[hour];
  }
  /** What can be asked of somebody at a place, new things first. */
  talks(person: string, place: string, hour: Hour) {
    const all = this.data.dialogues.filter((d) => d.person === person && list(d.place).includes(place) && (!d.times || d.times.includes(hour)) && this.holds(d.when));
    return [...all.filter((d) => !this.heard.has(d.id)), ...all.filter((d) => this.heard.has(d.id))];
  }
  /** Something else than old news to talk about. */
  news(d: Root) { const see = (n: Line): boolean => !this.heard.has(n.id) || this.options(n).some(see); return see(d); }
  options(n: Line) { return (n.options ?? []).filter((c) => !c.auto && this.holds(c.when, true)); }
  root(n: Line) { return this.roots.get(n)!; }
  /** Where a talk goes on after a sentence without questions of its own: the nearest list with something new, or the first one. */
  /** The line with which a way began that this one is said on. */
  private way(n: Line) { let top: Line | null = n; while (top && !(top.cues && Object.values(top.cues).some((c) => c === 'ride' || c === 'arrive'))) top = this.parents.get(top) ?? null; return top; }
  back(n: Line): Line | null {
    const top = this.way(n); // what was said before the way began belongs to another place
    let first: Line | null = null;
    for (let p: Line | null = n; p; p = this.parents.get(p) ?? null) { const o = this.options(p); if (o.length) { if (p === n || o.some((c) => !this.heard.has(c.id))) return p; first = p; } if (p === top) break; }
    return first;
  }
  /** Where a talk was left, when it can go on there; what was said on the way in the buggy cannot. */
  resume(root: Root) { const n = this.nodes.get(this.at.get(root.id) ?? ''); return n && n !== root && !this.way(n) && this.options(n).some((c) => !this.heard.has(c.id)) ? n : null; }
  /** Which sentences of a line are said this time. */
  saying(n: Line, all: string[]) { return n.rotate ? [all[(this.turn.get(n.id) ?? 0) % all.length]] : all; }

  thing(id: string, hour: Hour) { const o = this.data.objects.find((q) => q.id === id)!; return (!o.times || o.times.includes(hour)) && this.holds(o.when, id === 'o_watch') ? o : null; }

  // ---------------------------------------------------------------- what happens
  private effect(o: Line | ThingData) {
    this.heard.add(o.id); if (o.gives) this.paper(o.gives); if (!('text' in o && o.gives)) this.set(o.sets);
  }
  private set(flags: string[] = []) {
    for (const f of flags) if (!this.flags.has(f)) { this.flags.add(f); if (this.data.steps.some((s) => s.id === f)) { this.since = 0; this.onStep?.(f); } }
    this.version++; this.save();
  }
  private paper(id: string) { if (this.papers.has(id)) return; this.papers.add(id); this.onPaper?.(id); }
  /** The last sentence of a line has been said. */
  said(n: Line) { this.effect(n); }
  /** A list of questions is open. */
  listed(n: Line) { this.at.set(this.root(n).id, n.id); this.save(); }
  /** Something was looked at. What a paper leads to follows when its last page is open. */
  looked(o: ThingData) { this.effect(o); this.version++; this.save(); }
  /** Papers that have been open before the player since the page was loaded. */
  readonly opened = new Set<string>();
  read(paper: string, page: number) {
    if (Number.isFinite(page)) this.opened.add(paper);
    const p = this.data.papers.find((q) => q.id === paper); if (!p || page < p.pages.length - 1) return;
    for (const o of this.data.objects) if (o.gives === paper && this.holds(o.when, true)) this.set(o.sets);
  }
  /** Another time of day has come. */
  turned(hour: Hour) {
    if (this.ended) this.settled = true;
    if (hour === 'night') for (const n of this.nodes.values()) if (n.rotate && this.heard.has(n.id)) this.turn.set(n.id, (this.turn.get(n.id) ?? 0) + 1);
    this.version++; this.save();
  }
  tick(dt: number) { if (!this.started || this.ended) return; this.since += dt; if ((this.elapsed += dt) > 15) this.save(); }

  // ---------------------------------------------------------------- hints
  /** Whoever gives the first hint, once it is due. */
  hint(person: string) { const s = this.last; return s && !this.ended && s.hint1.by === person && s.hint1.lines.length && this.since >= s.hint1.delay ? `${s.id}.hint1` : null; }
  /** The notes: ids of texts, in order. The second hint comes last. */
  notes() {
    const out: { step: string; hint: boolean }[] = this.data.steps.filter((s) => this.flags.has(s.id)).map((s) => ({ step: s.id, hint: false })), s = this.last;
    if (s && !this.ended && s.hint2.text && this.since >= s.hint2.delay) out.at(-1)!.hint = true;
    return out;
  }
}
