import type { Game } from '../game';
import { capturePanel } from '../ui/panel';
import type { Models } from './models';
import { SPECIES } from './species';
import { t } from '../../world/language';

const KEY = 'maldives.catchlog';
export interface Entry { seen: boolean; count: number; kept: number; best: number; bestKg: number; hand: number; rod: number; first: string }
const blank = (): Entry => ({ seen: false, count: 0, kept: 0, best: 0, bestKg: 0, hand: 0, rod: 0, first: '' });

/** What the player has seen and caught, kept in localStorage, and the panel that shows it (key J). */
export class CatchLog {
  readonly entries = new Map<string, Entry>();
  private panel = document.createElement('div'); private pictures: { url: string; aspect: number }[] | null = null;
  open = false;
  /** Set while the film plays: what it shows is not the player's own. */
  frozen = false;

  private release?: () => void;
  private selected?: string;

  constructor(private models: Models, private game: Game) {
    try { const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}'); for (const sp of [...SPECIES, { id: 'golden' }]) if (saved[sp.id]) this.entries.set(sp.id, { ...blank(), ...saved[sp.id] }); } catch { /* a damaged log starts empty */ }
    this.panel.style.display = 'none';
    document.body.append(this.panel);
    this.panel.className = 'catch-log';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', t('渔获图鉴', 'Field guide'));
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.tabIndex = -1;
  }
  private entry(id: string) { let e = this.entries.get(id); if (!e) this.entries.set(id, (e = blank())); return e; }
  private save(id: string, first: boolean) {
    if (first) this.game.notify({ kind: 'species', id });
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(this.entries))); } catch { this.game.setHint('log-save', t('图鉴无法保存', 'The field guide can’t be saved'), { priority: 45 }); }
    if (this.open) this.render();
  }

  /** Notes that a species came into clear view. */
  see(id: string) { if (this.frozen || this.game.messages.film) return false; const e = this.entry(id); if (e.seen) return false; e.seen = true; this.save(id, true); return true; }
  /** Notes a catch; returns true when it is the largest of its species so far. */
  record(id: string, cm: number, kg: number, how: 'hand' | 'rod', kept: boolean) {
    if (this.frozen || this.game.messages.film) return false;
    const e = this.entry(id), first = !e.seen, record = cm > e.best;
    e.seen = true; e.count++; e[how]++; if (kept) e.kept++; if (record) { e.best = cm; e.bestKg = kg; } if (!e.first) e.first = new Date().toISOString().slice(0, 10);
    this.save(id, first);
    return record;
  }
  toggle(id?: string) {
    if (this.open) {
      this.release?.();
      this.panel.style.display = 'none';
      this.open = false;
      return;
    }
    if (this.game.inventoryOpen || this.game.choosing || this.frozen) return;
    this.open = true;
    this.selected = id;
    this.release = capturePanel(this.game, event => {
      event.preventDefault();
      if (!event.repeat && (event.code === 'KeyJ' || event.code === 'Escape')) this.toggle();
      const step = ({ ArrowDown: 80, ArrowUp: -80, PageDown: innerHeight * .8, PageUp: -innerHeight * .8 } as Record<string, number>)[event.code];
      if (step) this.panel.scrollTop += step;
    }, dy => this.panel.scrollTop += dy);
    this.panel.style.display = 'block';
    this.render();
    this.panel.focus({ preventScroll: true });
    this.panel.scrollTop = 0;
    this.panel.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
  }

  private render() {
    this.pictures ??= SPECIES.map((_, i) => this.models.portrait(i));
    const seen = SPECIES.filter((s) => this.entries.get(s.id)?.seen).length, caught = SPECIES.filter((s) => (this.entries.get(s.id)?.count ?? 0) > 0).length, total = [...this.entries.values()].reduce((n, e) => n + e.count, 0);
    const kg = (v: number) => (v < 1 ? t(`${Math.round(v * 1000)} 克`, `${Math.round(v * 1000)} g`) : t(`${v.toFixed(1)} 千克`, `${v.toFixed(1)} kg`));
    const unseen = t('<strong>？？？</strong>尚未见过', '<strong>???</strong>Not seen yet');
    const cards = SPECIES.map((sp, i) => {
      const e = this.entries.get(sp.id) ?? blank(), pic = this.pictures![i];
      const state = sp.guarded ? t('保护动物 · 只可观赏', 'Protected · look only') : e.count ?
        t(`捕获 ${e.count} 条 · 带走 ${e.kept} 条<br>最大 ${e.best.toFixed(1)} 厘米 · ${kg(e.bestKg)}<br>徒手 ${e.hand} · 竿钓 ${e.rod}${e.first ? ' · 首获 ' + e.first : ''}`,
          `Caught ${e.count} · kept ${e.kept}<br>Best ${e.best.toFixed(1)} cm · ${kg(e.bestKg)}<br>By hand ${e.hand} · by rod ${e.rod}${e.first ? ' · first ' + e.first : ''}`) :
        (sp.hand ? t('尚未捕获', 'Not yet caught') : sp.rod > 0 ? t('需用鱼竿', 'Needs a rod') : t('仅可观赏', 'Look only'));
      const body = e.seen ? `<strong>${sp.name}</strong><small>${sp.formal === sp.name ? '' : sp.formal + ' · '}<i>${sp.latin}</i></small>
        <p>${state}</p><small>${sp.note}</small>` : unseen;
      return `<section data-species="${sp.id}" class="${e.seen ? '' : 'unknown'}" ${sp.id === this.selected ? 'aria-current="true"' : ''}>
        <img src="${pic.url}" alt="">${body}</section>`;
    }).join('');
    const golden = this.entries.get('golden')?.seen;
    const special = `<section data-species="golden" class="${golden ? '' : 'unknown'}" ${this.selected === 'golden' ? 'aria-current="true"' : ''}
      style="border:2px solid #cba457;background:linear-gradient(145deg,#504122,#142e31);color:#ffda81">
      <img src="${this.game.fishPortrait?.('golden') ?? ''}" alt="">${golden ?
        t('<strong>金鳐</strong><p>见过 · 只可观赏</p><small>老船工说，背上有金线的那一尾，还记得一条早已没人走的航路。', '<strong>Golden ray</strong><p>Seen · look only</p><small>The old boatmen say the one with the gold line down its back still remembers a sea lane that nobody has sailed in years.') + this.game.story.golden + '</small>' : unseen}</section>`;
    const known = seen + Number(!!golden), all = SPECIES.length + 1;
    this.panel.innerHTML = `<header><h1>${t('渔获图鉴', 'Field guide')}</h1>${t(`见过 ${known} / ${all} 种　捕获 ${caught} 种 · 共 ${total} 条`, `Seen ${known} of ${all}\u2003Species caught ${caught} · fish in all ${total}`)}
      <span><kbd>↑ ↓</kbd> ${t('翻阅', 'scroll')}　<kbd>J</kbd> ${t('关闭', 'close')}</span></header><main>${special}${cards}</main>`;
  }
}
