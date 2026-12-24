import type { Game } from '../game';
import { capturePanel } from '../ui/panel';
import './story.css';
import { lines, story, text, ui } from './text';

const seal = '<svg viewBox="-20 -14 40 28" aria-hidden="true"><path d="M-17-7Q-6-9 0-5Q6-9 17-7Q8 0 3 4Q0 6-3 4Q-8 0-17-7ZM0 5Q1 10 6 12"/></svg>';

/** One page of a paper as it lies on the table. The backpack shows the same. */
export function sheet(rows: string[], id: string) {
  const page = document.createElement('article'); page.className = 'story-sheet'; page.dataset.paper = id;
  for (const row of rows) {
    const p = document.createElement('p'), words = row.trim(); p.textContent = words || '\u00a0';
    if (words === ui('seal')) { p.className = 'seal'; p.innerHTML = seal; p.title = words; p.setAttribute('aria-label', words); }
    else { if (row.startsWith('\u3000')) p.classList.add('sign'); if (/^(\u3014.*\u3015|\[.*\])$/.test(words)) p.classList.add('aside'); }
    page.append(p);
  }
  return page;
}
export const pagesOf = (paper: string) => story.papers.find((p) => p.id === paper)?.pages.length ?? 1;

/** Papers and boards held before the eyes. The world waits for nobody meanwhile, but nothing in it can be used. */
export class Reader {
  open = false; /** What is read now, and its page. */ id = ''; page = 0;
  private root = document.createElement('div'); private release?: () => void; private done?: () => void; private pages: string[][] = []; private title = ''; private turned?: (page: number) => void;
  constructor(private game: Game) {
    this.root.className = 'story-reader'; this.root.setAttribute('role', 'dialog'); this.root.hidden = true; document.body.append(this.root);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  paper(id: string, turned: (page: number) => void, done?: () => void) { this.show(id, text(`${id}.title`), Array.from({ length: pagesOf(id) }, (_, i) => lines(`${id}.${i}`)), done, turned); }
  board(id: string, done?: () => void) { this.show(id, text(`${id.replace(/_after$/, '')}.name`), [lines(`${id}.lines`)], done); }

  private show(id: string, title: string, pages: string[][], done?: () => void, turned?: (page: number) => void) {
    if (this.open) this.close(); if (this.game.choosing) this.game.dismiss();
    this.open = true; this.id = id; this.title = title; this.pages = pages; this.done = done; this.turned = turned; this.page = 0; this.root.hidden = false; this.root.setAttribute('aria-label', title);
    this.release = capturePanel(this.game, (e) => { e.preventDefault(); if (!e.repeat) this.key(e.code); }, (dy) => this.key(dy > 0 ? 'ArrowDown' : 'ArrowUp'));
    const click = (e: Event) => { e.stopImmediatePropagation(); this.key('Mouse0'); }; addEventListener('click', click, true); const { release } = this; this.release = () => { removeEventListener('click', click, true); release!(); };
    this.draw();
  }
  private key(code: string) {
    if (['KeyE', 'Enter', 'NumpadEnter', 'Space', 'Mouse0'].includes(code)) { if (this.page < this.pages.length - 1) this.turn(1); else this.close(); }
    else if (['ArrowRight', 'ArrowDown', 'KeyD', 'PageDown'].includes(code)) this.turn(1); else if (['ArrowLeft', 'ArrowUp', 'KeyA', 'PageUp'].includes(code)) this.turn(-1);
    else if (['Escape', 'Backspace', 'KeyB'].includes(code)) this.close();
  }
  private turn(by: number) { const to = Math.max(0, Math.min(this.pages.length - 1, this.page + by)); if (to === this.page) return; this.page = to; this.draw(); }
  private draw() {
    const many = this.pages.length > 1, last = this.page === this.pages.length - 1, foot = document.createElement('footer'), key = (k: string, words: string) => { const b = document.createElement('kbd'); b.textContent = k; foot.append(b, ` ${words}\u3000`); };
    if (!last) key('E', ui('reader.next')); if (this.page) key('←', ui('reader.back')); key(last ? 'E' : 'Esc', ui('reader.close'));
    const head = document.createElement('h2'); head.textContent = this.title; if (many) { const n = document.createElement('small'); n.textContent = ui('page', { n: this.page + 1, of: this.pages.length }); head.append(n); }
    this.root.replaceChildren(head, sheet(this.pages[this.page], this.id), foot); this.turned?.(this.page);
  }
  close() {
    if (!this.open) return; this.open = false; this.root.hidden = true; this.root.replaceChildren(); this.release?.(); const { done } = this; this.done = undefined; done?.();
  }
}
