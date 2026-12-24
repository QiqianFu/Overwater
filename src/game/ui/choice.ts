import type { Game } from '../game';
import { t } from '../../world/language';

/** Capture before Input records arrows as movement. A click includes both button events. */
export function capture(game: Game, key: (code: string) => void, move?: (index: number) => void, look = false) {
  const events = new AbortController();
  game.ctx.input.clear();
  game.cancelMouse?.();
  game.messages.help(false);
  const handle = (e: Event) => {
    if (look && e.type === 'mousemove' && document.pointerLockElement) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e instanceof KeyboardEvent && e.type === 'keydown' && (!e.repeat || (move && e.code.startsWith('Arrow')))) key(e.code);
    if (e instanceof WheelEvent && move && e.deltaY) key(e.deltaY > 0 ? 'ArrowDown' : 'ArrowUp');
    if (e instanceof MouseEvent && !document.pointerLockElement && move && (e.type === 'mousemove' || e.type === 'click')) {
      const row = (e.target as Element).closest?.<HTMLElement>('[data-choice]');
      if (row) move(Number(row.dataset.choice));
    }
    if (e.type === 'click' && (e as MouseEvent).button === 0) key('Mouse0');
  };
  for (const type of ['keydown','keyup','wheel','mousedown','mousemove','mouseup','click','contextmenu'])
    window.addEventListener(type, handle, { capture: true, passive: false, signal: events.signal });
  return () => { events.abort(); game.ctx.input.clear(); };
}

export class Choice {
  private done?: (index: number | null) => void;
  private release?: () => void;
  private list = document.createElement('section');
  private rows: HTMLElement[] = [];
  private index = 0;
  private game: Game;
  constructor(game: Game) { this.game = game; }
  get open() { return !!this.done; }

  show(title: string, options: string[], done: (index: number | null) => void, close: string, more?: { heard?: boolean[]; look?: boolean }) {
    if (this.open) this.finish(null);
    const { list } = this;
    this.done = done;
    this.game.messages.choosing(true);
    list.className = 'choices';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', title);
    list.innerHTML = t('<h3></h3><div></div><footer>滚轮 / ↑ ↓ 选择　<kbd>E</kbd> 确认　<kbd>退格</kbd> 返回</footer>', '<h3></h3><div></div><footer>Scroll / ↑ ↓ choose\u2003<kbd>E</kbd> confirm\u2003<kbd>Backspace</kbd> back</footer>');
    list.firstElementChild!.textContent = title;
    if (options.length > 6) list.firstElementChild!.append(document.createElement('small'));
    this.rows = [...options, close].map((label, i) => {
      const row = document.createElement('div'), cap = document.createElement('kbd');
      row.dataset.choice = String(i);
      row.id = 'choice-' + i;
      row.setAttribute('role', 'option');
      if (more?.heard?.[i]) row.classList.add('heard');
      cap.textContent = i === options.length ? '0' : i < 9 ? String(i + 1) : '·';
      row.append(cap, label);
      if (i === options.length) list.lastElementChild!.before(row);
      else list.children[1].append(row);
      return row;
    });
    document.body.append(list);
    this.select(Math.max(0, more?.heard?.indexOf(false) ?? 0)); // what has not been asked yet
    this.release = capture(this.game, code => this.key(code), i => this.select(i), more?.look);
  }
  private select(index: number) {
    if (index === this.index && this.rows[index]?.getAttribute('aria-selected') === 'true') return;
    this.rows[this.index]?.setAttribute('aria-selected', 'false');
    this.index = (index + this.rows.length) % this.rows.length;
    const row = this.rows[this.index];
    const count = this.list.querySelector('small');
    if (count) count.textContent = (this.index + 1) + ' / ' + this.rows.length;
    this.list.setAttribute('aria-activedescendant', row.id);
    row.setAttribute('aria-selected', 'true');
    row.scrollIntoView({ block: 'nearest' });
  }
  key(code: string) {
    const n = /^(Digit|Numpad)\d$/.test(code) ? Number(code.slice(-1)) : -1;
    if (code === 'ArrowUp' || code === 'ArrowDown') this.select(this.index + (code === 'ArrowUp' ? -1 : 1));
    else if (n === 0 || code === 'Backspace' || code === 'Escape') this.finish(null);
    else if (n > 0 && n < this.rows.length) this.finish(n - 1);
    else if (['KeyE','Enter','NumpadEnter','Mouse0'].includes(code)) this.finish(this.index === this.rows.length - 1 ? null : this.index);
  }
  private finish(index: number | null) {
    const done = this.done;
    this.dismiss();
    done?.(index);
  }
  dismiss() {
    if (!this.open) return;
    this.release?.();
    this.done = this.release = undefined;
    this.list.remove();
    this.rows = [];
    this.game.messages.choosing(false);
  }
}
