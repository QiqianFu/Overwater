import type { Reward } from '../ui/messages';
import { capturePanel } from '../ui/panel';
import { Vector3 } from 'three/webgpu';
import type { Game } from '../game';
import type { Economy } from './logic';
import { categoryName, itemFor, items, price, shop, type Lot } from './items';
import { NOTES, clues } from '../story/clues';
import { pagesOf, sheet } from '../story/reader';
import { lines, text, ui } from '../story/text';
import { picture } from './pictures';
import './panel.css';
import { NAMES, venue } from '../../world/names';
import { t } from '../../world/language';

const coins = (n: number) => t(n+' 贝币', n+(n === 1 ? ' cowrie' : ' cowries'));
const escapeText = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

type Tab = '选购' | '出售' | '随身' | '存放箱' | '线索';
/** The tabs are ids; this is what stands on them. */
const TABS: Record<Tab, string> = { 选购: t('选购', 'Buy'), 出售: t('出售', 'Sell'), 随身: t('随身', 'Carried'), 存放箱: t('存放箱', 'Storage'), 线索: t('线索', 'Clues') };
const mark = `<svg width="46" height="42" viewBox="0 0 46 42" fill="none" stroke="currentColor" stroke-width="1.7">
  <path d="M10 22a13 13 0 0 1 26 0M2 23q5-4 10 0t10 0 10 0 11 0M5 29q5-4 10 0t10 0 10 0 6 0M14 35q4 2 9 0t9 0"/>
  <path d="M23 1v5M7 7l4 4M39 7l-4 4M1 17l5 1M45 17l-5 1"/></svg>`;

export class Panel {
  private root = document.createElement('dialog');
  private game: Game;
  private e: Economy;
  private tabs: Tab[] = [];
  private tab: Tab = '随身';
  private index = 0;
  private rows: Lot[] = [];
  private page = 0;
  private lock: Element | null = null;
  private release?: () => void;
  private note = '';
  private trading = false;
  private dealt: Tab | null = null;
  private lastClick = -Infinity;
  constructor(game: Game, e: Economy) {
    this.game = game; this.e = e;
    this.root.className = 'isle';
    this.root.setAttribute('aria-label',t(`背包与${NAMES.shop.zh}`, `Bag and ${NAMES.shop.en}`));
    document.body.append(this.root);
    this.root.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
  }
  private greeting = '';
  /** `greeting`: what the shopkeeper says this time. */
  open(store: boolean, greeting = t('欢迎光临，这里也收新鲜渔获。', 'Welcome in! We buy fresh fish, too.'), reward?: Reward) {
    this.greeting = greeting;
    if (this.root.open) return;
    this.tabs = store ? ['选购','出售','随身','存放箱'] : ['随身','存放箱','线索'];
    this.tab = !store && reward?.kind === 'item' && itemFor(reward.id).category === '线索' ? '线索' : this.tabs[0]; this.index = this.page = 0; this.note = '';
    if (reward?.kind === 'item') {
      const rows = this.list();
      this.index = rows.findIndex(l => l.id === reward.id && l.mm === reward.mm);
      if (this.index < 0) this.index = rows.findIndex(l => l.id === reward.id);
    }
    this.release = capturePanel(this.game, this.key);
    this.lock = document.pointerLockElement;
    if (this.lock) document.exitPointerLock();
    this.root.showModal();
    this.refresh();
  }
  private close() {
    if (!this.root.open) return;
    this.release?.(); this.root.close(); this.root.replaceChildren();
    if (this.dealt && this.tabs[0] === '选购') { const { hands, ctx: { camera } } = this.game; hands.acts?.offer(camera.getWorldDirection(new Vector3()).setY(0).setLength(0.75).add(camera.position).add(new Vector3(0, -0.42, 0)), undefined, this.dealt === '出售'); } // pays with the palm down, is paid into the open hand
    this.dealt = null;
    if (this.lock) void this.lock.requestPointerLock()?.catch(() => this.game.setHint('pointer', t('点击画面继续', 'Click the picture to carry on'), { seconds: 4 }));
  }
  private switch(tab: Tab) {
    this.tab = tab; this.index = this.page = 0; this.note = ''; this.refresh();
  }
  private key = (ev: KeyboardEvent) => {
    if (ev.code === 'Tab') return;
    ev.preventDefault();
    if (ev.repeat && !ev.code.startsWith('Arrow')) return;
    if (this.tab === '线索' && (ev.code === 'ArrowLeft' || ev.code === 'ArrowRight')) { this.turn(ev.code === 'ArrowLeft' ? -1 : 1); return; }
    const delta = ({ ArrowRight:1, ArrowLeft:-1, ArrowUp:-2, ArrowDown:2 } as Record<string,number>)[ev.code];
    if (ev.code === 'KeyB' || ev.code === 'Escape') this.close();
    else if (delta && this.rows.length) {
      this.index = Math.min(this.rows.length - 1, Math.max(0, this.index + (this.tab === '线索' ? Math.sign(delta) : delta))); this.page = 0;
      this.note = ''; this.refresh();
    } else if (ev.code === 'KeyQ' || ev.code === 'KeyE') {
      this.switch(this.tabs[(this.tabs.indexOf(this.tab) + (ev.code === 'KeyQ' ? -1 : 1) + this.tabs.length) % this.tabs.length]);
    } else if (['Enter','NumpadEnter','Space'].includes(ev.code)) {
      const focus = document.activeElement;
      if (focus instanceof HTMLButtonElement && focus.dataset.item !== String(this.index)) focus.click();
      else this.root.querySelector<HTMLButtonElement>('.action')?.click();
    }
  };
  private image(id: string) {
    return `<img alt="" src="${picture(this.game.ctx.renderer,id,this.game.fishPortrait)}">`;
  }
  private list(): Lot[] {
    if (this.tab === '线索') { const { story } = this.game; return [...(story.plot.started ? [NOTES] : []), ...clues.map(c => c.id).filter(id => story.has(id))].map(id => ({ id, count: 1 })); }
    if (this.tab === '选购') return shop.map(id => ({ id, count:1 }));
    if (this.tab === '出售') return this.e.list().filter(l => price(l));
    if (this.tab === '存放箱') return [...this.e.list('stash')];
    return [...this.e.list(), ...shop.filter(id => !items.get(id)!.slots && this.e.count(id)).map(id => ({id,count:1}))];
  }
  private turn(by: number) { const id = this.rows[this.index]?.id, n = id && id !== NOTES ? pagesOf(id) : 1, to = Math.max(0, Math.min(n - 1, this.page + by)); if (to !== this.page) { this.page = to; this.refresh(); } }
  /** A paper of the story, or the notes, on the right. */
  private paper(id: string) {
    const aside = this.root.querySelector('aside')!, { plot } = this.game.story;
    if (id === NOTES) {
      const page = sheet([], 'notes');
      for (const n of plot.notes()) {
        const head = document.createElement('h3'); head.textContent = text(`${n.step}.title`); page.append(head);
        for (const l of [...lines(`${n.step}.note`), ...(n.hint ? [text(`${n.step}.hint2`)] : [])]) { const p = document.createElement('p'); p.textContent = l; page.append(p); }
      }
      aside.append(page); page.scrollTop = page.scrollHeight; return;
    }
    const n = pagesOf(id); aside.append(sheet(lines(`${id}.${this.page}`), id)); plot.read(id, this.page); if (n < 2) return;
    const bar = document.createElement('div'); bar.className = 'turn';
    for (const by of [-1, 0, 1]) { const b = document.createElement(by ? 'button' : 'span'); b.textContent = by ? (by < 0 ? '←' : '→') : ui('page', { n: this.page + 1, of: n }); if (by) { (b as HTMLButtonElement).disabled = by < 0 ? !this.page : this.page === n - 1; b.onclick = () => this.turn(by); } bar.append(b); }
    aside.append(bar);
  }
  refresh() {
    const { root, e, tab } = this;
    if (!root.open || this.trading) return;
    const store = this.tabs[0] === '选购', buy = tab === '选购', sell = tab === '出售', stored = tab === '存放箱';
    const rows = this.rows = this.list(), papers = tab === '线索';
    this.index = Math.max(0,Math.min(rows.length-1,this.index));
    const row = rows[this.index];
    const cost = (l: Lot) => sell ? price(l)*l.count : items.get(l.id)?.value;
    const grid = rows.map((l, j) => {
      const i = itemFor(l.id);
      if (papers) return `<button data-item="${j}" aria-pressed="${j === this.index}"><strong>${escapeText(i.name)}</strong></button>`;
      const owned = e.count(l.id) + e.count(l.id,'stash');
      const status = buy && owned ? i?.stack === 1 ? t('已拥有', 'Owned') : t('已有 ', 'Have ')+owned : '';
      return `<button data-item="${j}" aria-pressed="${j === this.index}">
        ${this.image(l.id)}<strong>${escapeText(i.name)}</strong>
        <small>${buy || sell ? coins(cost(l)!) : l.mm ? (l.mm/10)+t(' 厘米', ' cm') : escapeText(categoryName(i.category))}</small>
        <span>${status || (l.count > 1 ? '× '+l.count : '')}</span></button>`;
    }).join('');
    const empty = papers ? ui('tab.empty') : sell ? t('还没有渔获。去栈桥拿起鱼竿试试吧。', 'No catch yet. Pick up a rod on a jetty and try your luck.') : stored ? t('存放箱里还没有物品。', 'Nothing in storage yet.') : t('背包空空，去海边走走吧。', 'Your bag is empty. Go and take a walk by the sea.');
    const i = row && itemFor(row.id), fixed = i?.slots === 0;
    const reason = row && buy ? e.reason(row.id) : '';
    const count = row && e.count(row.id), saved = row && e.count(row.id,'stash');
    const info = i?.effects.rod ? t('取竿时自动选随身最好的竿。', ' The best rod you carry is picked for you.') :
      i?.effects.pass === 'day' && typeof e.villa === 'number' && e.villa ? t(`剩余约 ${Math.ceil(e.villa/60)} 分钟`, ` About ${Math.ceil(e.villa/60)} min left`) :
      row?.left !== undefined ? (row.id === 'knife' ? t(`还能用 ${row.left} 次`, ` Uses left: ${row.left}`) : t(`弹匣里 ${row.left} 发`, ` In the magazine: ${row.left}`)) :
      i?.category === '渔获' ? (row.mm ? row.mm/10+t(' 厘米', ' cm') : t('未记录体长', ' Length not recorded'))+' · '+t(row.count+' 条', '× '+row.count) : '';
    const action = buy ? t('购买', 'Buy') : sell ? t('出售', 'Sell') : stored ? t('取回', 'Take out') : t('存入', 'Store');
    const greeting = papers ? ui('tab.kept') : store ? this.greeting : t('存进箱里的物品不会丢失。', 'Whatever you put in storage is safe.');
    const previous = root.querySelector('.grid')?.scrollTop ?? 0;
    root.innerHTML = `
      <header>${mark}<h1>${store ? venue(NAMES.shop) : t('我的背包', 'My bag')}</h1>
        <span class="welcome">${greeting}</span>
        <div class="wallet">${this.image('money')}<b>${e.wallet}</b> ${t('贝币', 'cowries')}</div>
        <button class="close" aria-label="${t('关闭', 'Close')}">×</button></header>
      <nav>${this.tabs.map(id => `<button aria-pressed="${tab === id}">${TABS[id]}</button>`).join('')}
        <span>${t(`背包　${e.used} / ${e.limit} 格`, `Bag\u2003${e.used} / ${e.limit} slots`)} <meter min="0" max="${e.limit}" value="${e.used}"></meter></span></nav>
      <main><div class="grid${papers && grid ? ' papers' : ''}">${grid || `<div class="empty">${empty}</div>`}</div>
        <aside${papers ? ' class="paper"' : ''}>${papers ? '' : row ? `<div class="hero">${this.image(row.id)}</div>
          <small>${escapeText(categoryName(i.category))}　·　${fixed ? (count ? t('已生效', 'In effect') : t('不占格', 'Takes no slot')) : t('随身 '+count+'　存放 '+saved, 'carried '+count+'\u2003stored '+saved)}</small>
          <h2>${escapeText(i.name)}</h2><p>${escapeText(i.text)}<span class="extra">${info}</span></p>
          <div role="status">${escapeText(this.note || reason || '')}</div>
          ${buy || !fixed ? `<button class="action" ${reason ? 'disabled' : ''}>${action}${buy || sell ? '　'+coins(cost(row)!) : row.count > 1 ? '　× '+row.count : ''}</button>` : ''}
          ` : `<div class="hero">${this.image(stored ? 'chest' : sell ? 'rod.lagoon' : 'pack')}</div>
          <h2>${stored ? t('安心存放', 'Safe keeping') : sell ? t('收购渔获', 'We buy fish') : t('随身物品', 'What you carry')}</h2><p>${stored ? t('存放的物品不会随身丢失。', 'What is stored can’t be lost along the way.') : t(`在${NAMES.shop.zh}出售渔获，换些贝币。`, `Sell your catch at ${NAMES.shop.en} for cowries.`)}</p><div role="status">${escapeText(this.note)}</div>`}</aside>
      </main>
      <footer><kbd>${t('方向键', 'Arrow keys')}</kbd>${t('选择', 'choose')}　 <kbd>Q / E</kbd>${t('切换', 'tabs')}　 <kbd>${t('回车', 'Enter')}</kbd>${t('确认', 'confirm')} <span><kbd>B / Esc</kbd>${t('关闭', 'close')}</span></footer>`;
    if (papers && row) this.paper(row.id);
    root.querySelector<HTMLButtonElement>('.close')!.onclick = () => this.close();
    root.querySelectorAll('nav button').forEach((b,j) => b.addEventListener('click', () => this.switch(this.tabs[j])));
    root.querySelectorAll('.grid button').forEach((b,j) => b.addEventListener('click', () => { this.index = j; this.page = 0; this.note = ''; this.refresh(); }));
    const button = root.querySelector<HTMLButtonElement>('.action');
    if (button) button.onclick = event => {
      // The next lot can move under the pointer when a sale removes a row.
      if (event.detail && performance.now() - this.lastClick < 300) return;
      if (event.detail) this.lastClick = performance.now();
      button.disabled = true;
      this.trading = true;
      const error = buy ? e.buy(row.id) : sell ? e.sell(row) : e.move(row,stored ? 'stash' : 'carried');
      this.trading = false;
      if (!error && (buy || sell)) this.dealt = tab;
      this.note = error ?? (sell ? t(`已售出，收到 ${cost(row)} 枚贝币`, `Sold for ${coins(cost(row)!)}`) : t((buy ? '已买到' : '已'+action)+i.name, `${buy ? 'Bought' : stored ? 'Taken out' : 'Stored'}: ${i.name}`));
      this.refresh();
    };
    root.querySelector('.grid')!.scrollTop = previous;
    const selected = root.querySelector<HTMLButtonElement>('.grid [aria-pressed=true]');
    selected?.focus({preventScroll:true}); selected?.scrollIntoView({block:'nearest'});
  }
}
