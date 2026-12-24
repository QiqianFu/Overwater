import type { Game } from '../game';
import type { Plot } from './plot';
import type { Reader } from './reader';
import { lines, text, ui } from './text';
import type { Line, Root } from './types';
import { t } from '../../world/language';

/** What a talk needs from the world. */
export interface Host {
  /** Something that has to happen before a sentence (`cues` in the data). False: it cannot happen, and the talk ends. */
  cue(name: string, node: Line): Promise<boolean>;
  /** Somebody begins a sentence that takes some seconds; null: a voice from nowhere. */
  speaks(person: string | null, seconds: number): void;
  /** The talk is over, however it ended. */
  over(): void;
  /** Riding along: the list can be closed and opened again. */
  readonly riding: boolean;
}
interface Said { who: string | null; words: string }
type State = 'off' | 'line' | 'wait' | 'list' | 'read' | 'quiet';
/** Something else that can be chosen beside the questions of the story, such as the menu. */
export interface Extra { label: string; act(): void }

const seconds = (words: string) => Math.min(12, Math.max(2.4, 1.5 + words.length / t(5, 15)));

/** Runs one talk at a time: sentences as subtitles, then the questions at the lower right. Leaving is possible at any moment; what was not heard to the end can be asked again. */
export class Talk {
  state: State = 'off'; node: Line | null = null; person = '';
  private queue: Said[] = []; private i = 0; private left = 0; private then: (() => void) | null = null; private due: Line | null = null; private turn = 0; private shown: Line | null = null;
  constructor(private game: Game, private plot: Plot, private reader: Reader, private host: Host) {}
  get active() { return this.state !== 'off'; }
  /** Sentences follow each other; E belongs to them. */
  get speaking() { return this.state === 'line' || this.state === 'wait'; }

  // ---------------------------------------------------------------- ways in
  /** The questions one can ask somebody, after a first sentence of his. */
  open(person: string, roots: Root[], greeting: string | null, extras: Extra[] = []) {
    this.stop(); this.person = person; if (greeting) this.say({ who: person, words: greeting }, 5);
    this.ask([...roots.map((r) => ({ label: text(`${r.id}.option`), heard: !this.plot.news(r), act: () => this.pick(r) })), ...extras.map((e) => ({ ...e, heard: false, act: () => { this.stop(); e.act(); } }))]);
  }
  /** One of his subjects: from the start, or where it was left. */
  pick(root: Root, afresh = false) {
    this.person = root.person; const met = !root.option && this.plot.heard.has(root.id) ? root : null, at = afresh ? null : this.plot.resume(root) ?? met; if (!at) return this.go(root);
    const all = lines(`${at.id}.lines`); this.node = at; this.run([this.parse(all[all.length - 1])], () => this.list(at));
  }
  /** The questions after a line that was heard before. */
  again(node: Line) { this.stop(); this.person = this.plot.root(node).person; const all = lines(`${node.id}.lines`); this.run([this.parse(all[all.length - 1])], () => this.list(node)); }
  /** Goes on with a certain line. */
  go(node: Line) {
    this.node = node; this.person = this.plot.root(node).person; const all = this.plot.saying(node, lines(`${node.id}.lines`)).map((l) => this.parse(l));
    this.run(all, () => this.after(node), node);
  }
  /** Sentences that belong to nobody's talk: things that are looked at. */
  tell(rows: string[], then?: () => void, last?: () => void) { this.stop(); this.node = null; this.person = ''; this.last = last ?? null; this.run(rows.map((l) => this.parse(l)), then ?? (() => this.stop())); }
  /** Something happened that a line waits for: it comes after the sentence that is being said. */
  happen(event: string) {
    const child = [...this.plot.nodes.values()].find((n) => n.auto === event); if (!child) return;
    if (this.state === 'line' || this.state === 'wait' || this.state === 'read') this.due = child; else { if (this.game.choosing) this.game.dismiss(); this.go(child); }
  }

  // ---------------------------------------------------------------- sentences
  private last: (() => void) | null = null;
  private parse(l: string): Said { if (l[0] === '~') return { who: null, words: l.slice(1) }; const m = /^@(\w+) (.*)$/s.exec(l); return m ? { who: m[1], words: m[2] } : { who: this.person || null, words: l }; }
  private say(s: Said, time = seconds(s.words)) { this.game.say(s.who ? ui('say', { name: text(`${s.who}.name`), line: s.words }) : s.words, time + 1.5); this.host.speaks(s.who, time); }
  private run(queue: Said[], then: () => void, node: Line | null = null) { this.queue = queue; this.i = -1; this.then = then; this.shown = node; void this.next(); }
  private async next() {
    const n = ++this.i, turn = ++this.turn;
    if (n >= this.queue.length) { const f = this.then; this.then = null; this.state = 'wait'; f?.(); return; }
    const cue = this.shown?.cues?.[n];
    if (cue) { this.state = 'wait'; const ok = await this.host.cue(cue, this.shown!); if (this.turn !== turn) return; if (!ok) return this.stop(); }
    this.state = 'line'; const s = this.queue[n]; this.left = seconds(s.words); this.say(s, this.left);
    if (n === this.queue.length - 1) { if (this.shown) this.plot.said(this.shown); else { const f = this.last; this.last = null; f?.(); } }
  }
  private after(node: Line) {
    const on = () => {
      if (this.due) { const d = this.due; this.due = null; return this.go(d); }
      if (node.end) return this.stop(); const back = this.plot.back(node); if (back) this.list(back); else this.stop();
    };
    if (!node.gives) return on(); this.state = 'read'; const { turn } = this; this.reader.paper(node.gives, () => {}, () => { if (this.turn === turn) on(); });
  }

  // ---------------------------------------------------------------- questions
  private list(node: Line) {
    this.node = node; this.plot.listed(node); const all = this.plot.options(node);
    this.ask(all.map((o) => ({ label: text(`${o.id}.option`), heard: !this.news(o), act: () => this.go(o) })));
  }
  private news(o: Line): boolean { return !this.plot.heard.has(o.id) || this.plot.options(o).some((c) => this.news(c)); }
  private ask(rows: { label: string; heard: boolean; act(): void }[]) {
    if (!rows.length) return this.stop(); this.state = 'list'; const turn = ++this.turn;
    this.game.choose(text(`${this.person}.name`), rows.map((r) => r.label), (i) => { if (this.turn !== turn) return; if (i !== null) rows[i].act(); else if (this.host.riding) { this.state = 'quiet'; this.game.messages.dialogue.length = 0; this.game.messages.changed = true; } else this.stop(); }, ui(this.host.riding ? 'quiet' : 'leave'), { heard: rows.map((r) => r.heard), look: true });
  }

  // ---------------------------------------------------------------- the player
  /** The next sentence at once, or the list again. */
  onward() { if (this.state === 'line') void this.next(); else if (this.state === 'quiet' && this.node) this.list(this.node); }
  key(code: string, down: boolean) {
    if (!this.speaking && this.state !== 'quiet') return false;
    if (code === 'KeyE' || code === 'Enter' || (code === 'Mouse0' && this.speaking)) { if (down) this.onward(); return true; }
    if (code === 'Backspace' && this.speaking && !this.host.riding) { if (down) this.stop(); return true; }
    return false;
  }
  update(dt: number) {
    if (this.state === 'line' && (this.left -= dt) <= 0) void this.next();
    else if (this.state === 'list' && !this.game.choosing) { if (this.host.riding) this.state = 'quiet'; else this.stop(); }
    this.game.setHint('story', this.state === 'line' ? ui(this.host.riding ? 'ride.next' : 'next') : this.state === 'quiet' ? ui('ride.help') : null, { area: 'help', seconds: this.state === 'quiet' ? 1e9 : 4 });
  }
  /** Ends it. Nothing is lost. */
  stop() {
    if (this.state === 'off') return; this.turn++; const { state } = this; this.state = 'off'; this.node = this.shown = this.due = null; this.then = this.last = null; this.queue = [];
    if (state === 'list' && this.game.choosing) this.game.dismiss(); if (state === 'read') this.reader.close(); this.game.setHint('story', null); this.host.over();
  }
}
