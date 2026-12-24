import './menu.css';
import '../game/ui/english.css';
import { ABOUT, CONTACT, CREDITS, THANKS } from './contact';
import { DEFAULTS, settings, type Settings } from './store';
import { language, t, type Language } from '../world/language';

/** What the running game does for the menu. Set once it can be played. */
export interface Engine {
  /** From the start page or the pause into the game. */
  enter(): void;
  readonly guides: { id: string; title: string }[];
  replay(id: string): void;
  /** From the pause to the start page; the reason why that is not possible now, or null. */
  leave(): string | null | Promise<string | null>;
  /** From the start page into the raid. */
  raid(): void;
  /** Gives up the raid that is going on; null when there is none. */
  readonly quit: (() => void) | null;
  /** Why the page cannot be loaded again now, or null; and other keys for the pause, both while a raid is going on. */
  readonly held: string | null; readonly keys: readonly (readonly [string, string])[] | null;
  /** Loads the page again with the new settings; the player comes back to where he is. */
  reload(): void;
  /** Coins in the purse, null while it cannot be filled; puts some in. */
  readonly coins: number | null; grant(amount: number): void;
  /** A key or a click has arrived: the browser lets sound begin only then. */
  touched(): void;
  /** Keys of the sound (M, minus, equals) work in the menu as well. */
  soundKey(code: string): boolean;
  /** Preset with which this page was loaded, and the time of day now. */
  readonly tier: string; readonly time: string;
  readonly times: { id: string; name: string }[];
  /** One line about how the picture is drawn right now. */
  report(): string;
  /** Highest share of the resolution that this screen can show. */
  readonly sharpest: number;
}
type State = 'title' | 'pause' | 'hidden';
type Page = 'home' | 'settings' | 'contact';

const LEVEL = { low: t('低', 'Low'), medium: t('中', 'Medium'), high: t('高', 'High') };
const mark = `<svg viewBox="0 0 46 42" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M10 22a13 13 0 0 1 26 0M2 23q5-4 10 0t10 0 10 0 11 0M5 29q5-4 10 0t10 0 10 0 6 0M14 35q4 2 9 0t9 0"/><path d="M23 1v5M7 7l4 4M39 7l-4 4M1 17l5 1M45 17l-5 1"/></svg>`;
const escape = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

interface Row { key: string; name: string; text: string; options?: { value: unknown; name: string }[]; range?: { min: number; max: number; step: number; show(v: number): string }; get(): unknown; set(v: never): void }
const percent = { min: 0, max: 1, step: 0.05, show: (v: number) => `${Math.round(v * 100)}%` };
const KEYS = [['W A S D', t('走动', 'Walk')], ['Shift', t('跑', 'Run')], [t('空格', 'Space'), t('跳、上浮', 'Jump, surface')], ['E', t('互动', 'Interact')], ['X', t('游泳', 'Swim')], ['C', t('下潜', 'Dive')], ['B', t('背包', 'Bag')], ['J', t('图鉴', 'Field guide')], ['T', t('换时段', 'Time of day')], ['M', t('静音', 'Mute')], ['Q', t('按住看操作', 'Hold: controls')], ['V', t('手电筒', 'Torch')], ['G', t('取用茶点', 'Snacks')], ['F', t('飞行', 'Fly')]];

/**
 * The start page, the pause menu, the settings and the contact page. It is plain page text over the picture of the game and
 * knows nothing of the engine: it is there before the engine is loaded, and talks to it through `Engine`.
 */
export class Menu {
  state: State = 'title'; page: Page = 'home';
  private root = document.createElement('div'); private engine: Engine | null = null; private waiting: 'play' | 'raid' | null = null; private index = 0; private tab = 0; private row = 0; private opened = 0; private ask = false; private note = ''; private quitting = false; private timer = 0; private been = false;

  constructor() {
    this.root.id = 'menu'; this.root.lang = t('zh', 'en'); document.body.append(this.root);
    this.root.addEventListener('click', (e) => this.click(e)); this.root.addEventListener('input', (e) => this.slide(e));
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.addEventListener('pointermove', (e) => { const b = (e.target as Element).closest<HTMLElement>('.home button'); if (b && this.page === 'home') this.choose([...this.root.querySelectorAll('.home button')].indexOf(b)); });
    // on large screens the panels grow with the page, like the words beside them
    const fit = () => this.root.style.setProperty('--z', String(Math.max(1, Math.min(2, innerHeight / 960, innerWidth / 1600)))); fit(); addEventListener('resize', fit);
    settings.onChange(() => { if (this.state !== 'hidden' && this.page === 'settings') this.fill(); });
  }

  // ---------------------------------------------------------------- what the engine calls
  show(state: 'title' | 'pause') {
    this.state = state; this.page = 'home'; this.index = 0; this.ask = this.quitting = false; this.note = ''; this.opened = performance.now(); document.body.classList.add('menu');
    window.dispatchEvent(new Event('blur')); // lets go of keys that are held down
    for (const n of ['keydown', 'keyup', 'mousedown', 'mouseup', 'mousemove', 'wheel']) addEventListener(n, this.catch, { capture: true, passive: false });
    this.draw();
  }
  hide() {
    this.state = 'hidden'; document.body.classList.remove('menu'); this.root.className = 'hidden'; clearInterval(this.timer);
    for (const n of ['keydown', 'keyup', 'mousedown', 'mouseup', 'mousemove', 'wheel']) removeEventListener(n, this.catch, { capture: true });
    (document.activeElement as HTMLElement | null)?.blur?.();
  }
  /** Progress of loading, 0..1. */
  tell(text: string, done: number) { this.progress = { text, done }; this.bar(); }
  private took = 15; private broken = false;
  private progress = { text: t('正在靠近小岛…', 'Heading for the island…'), done: 0.03 };
  /** The game is ready: from now on "start" starts it. Returns what the player has already asked for. */
  ready(engine: Engine) { this.engine = engine; this.took = performance.now() / 1000; this.progress.done = 1; this.bar(); if (this.page === 'settings') this.fill(); const w = this.waiting; this.waiting = null; return w; }
  failed(text: string) { this.broken = true; this.progress = { text, done: -1 }; this.waiting = null; if (this.page !== 'home') this.go('home'); this.bar(); }

  // ---------------------------------------------------------------- pages
  private reading = false;
  private get items(): { name: string; act(): void }[] {
    const more = [{ name: t('设置', 'Settings'), act: () => this.go('settings') }];
    if (this.state === 'pause') {
      if (this.reading) return [...this.engine!.guides.map(({ id, title }) => ({ name: title, act: () => {
        this.reading = false; this.engine!.replay(id);
      } })), { name: t('返回', 'Back'), act: () => this.read(false) }];
      more.push({ name: t('新手指引', 'How to play'), act: () => this.read(true) });
    }
    const quit = this.state === 'pause' ? this.engine?.quit : null;
    if (quit && this.quitting) return [{ name: t('再想想', 'Not yet'), act: () => this.giveUp(false) }, { name: t('确定放弃', 'Yes, give up'), act: quit }];
    if (quit) return [{ name: t('继续', 'Resume'), act: () => this.start() }, ...more, { name: t('放弃行动', 'Abandon the heist'), act: () => this.giveUp(true) }];
    return this.state === 'pause' ? [{ name: t('继续', 'Resume'), act: () => this.start() }, ...more, { name: t('回到起始页', 'Title screen'), act: () => void this.back() }]
      : [{ name: this.been ? t('继续游戏', 'Continue') : t('启动游戏', 'Play'), act: () => this.start() }, { name: t('夺宝行动', 'The Heist'), act: () => this.start('raid') }, ...more, { name: t('关于游戏', 'About'), act: () => this.go('contact') }];
  }
  private read(on: boolean) { this.reading = on; this.index = on ? 0 : 2; this.draw(); }
  private start(what: 'play' | 'raid' = 'play') { if (this.engine) { this.been = true; if (what === 'raid') this.engine.raid(); else this.engine.enter(); return; } if (this.progress.done >= 0) { this.waiting = what; this.bar(); } }
  /** Asks once before a raid is given up, and takes the question back. */
  private giveUp(ask: boolean) { this.quitting = ask; this.note = ask ? t('找到的东西和身上的武器都会丢掉', 'You will lose what you found and the weapons you carry') : ''; this.index = ask ? 0 : 3; this.draw(); }
  private async back() { const no = await this.engine?.leave(); if (no) { this.note = no; this.draw(); } }
  private go(page: Page) { this.page = page; this.ask = false; this.row = this.firstRow; this.note = ''; this.draw(); }

  private draw() {
    const { root, state, page } = this, title = state === 'title'; root.className = `${state} at-${page}`; this.tint();
    root.innerHTML = `<div class="veil"></div>
      <div class="home"><h1>${title ? t('海上度假村', 'Overwater') : this.reading ? t('新手指引', 'How to play') : t('已暂停', 'Paused')}</h1><p class="sub">${title ? '' : this.reading ? t('选择一篇，随时可用 Esc 结束指引', 'Pick a topic. Esc closes a guide at any time') : escape(this.note)}</p>
        <nav aria-label="${t('主菜单', 'Main menu')}">${this.items.map((i) => `<button type="button">${i.name}</button>`).join('')}</nav>
        <div class="load" role="status"><i></i><span></span></div></div>
      ${state === 'pause' && !this.reading && page === 'home' ? `<dl class="keys">${(this.engine?.keys ?? KEYS.filter(([k]) => k !== 'F' || settings.get('fly'))).map(([k, t]) => `<div><dt>${k}</dt><dd>${t}</dd></div>`).join('')}</dl>` : ''}
      ${page === 'home' ? `<div class="foot"><kbd>↑ ↓</kbd>${t('选择', 'choose')}　<kbd>${t('回车', 'Enter')}</kbd>${t('确认', 'confirm')}${title ? '' : '　<kbd>Esc</kbd>' + (this.reading ? t('返回', 'back') : t('继续', 'resume'))}</div>` : `<section class="sheet" role="dialog" aria-label="${page === 'settings' ? t('设置', 'Settings') : t('关于游戏', 'About')}">
        <header>${mark}<h2>${page === 'settings' ? t('设置', 'Settings') : t('关于游戏', 'About')}</h2><small class="report"></small><button type="button" class="close" aria-label="${t('关闭', 'Close')}">×</button></header><div class="body"></div></section>`}`;
    this.bar(); clearInterval(this.timer);
    this.choose(this.index);
    if (page === 'home') return;
    if (page === 'contact') root.querySelector('.body')!.innerHTML = `<div class="contact">${ABOUT.map((t) => `<p class="about">${escape(t)}</p>`).join('')}<div class="links">${[...CONTACT, ...CREDITS].map((c) => `<p><small>${escape(c.name)}</small>${c.link && /^(https:|mailto:|licences)/.test(c.link) ? `<a href="${escape(c.link)}" target="_blank" rel="noopener">${escape(c.text)}</a>` : escape(c.text)}</p>`).join('')}</div></div><footer><span><kbd>Esc</kbd>${t('返回', 'back')}</span></footer>`;
    else { this.fill(); this.timer = window.setInterval(() => this.report(), 500); }
  }
  private choose(i: number) { this.index = i; this.root.querySelectorAll<HTMLElement>('.home button').forEach((b, k) => { b.classList.toggle('on', k === i); if (k === i && this.page === 'home') b.focus({ preventScroll: true }); }); }
  private bar() {
    this.root.classList.toggle('broken', this.broken);
    const l = this.root.querySelector<HTMLElement>('.load'); if (!l) return; const { text, done } = this.progress;
    l.className = `load${done >= 1 ? ' done' : ''}${this.waiting ? ' wait' : ''}${done < 0 ? ' bad' : ''}`; l.style.setProperty('--done', String(Math.max(0, done))); l.querySelector('span')!.textContent = done < 0 ? text : this.waiting ? t(`${text}　好了就出发`, `${text}\u2003we’ll set off as soon as it’s ready`) : text;
  }
  /** The veil behind the words takes its colour from the sky. */
  private tint() { this.root.dataset.time = this.engine?.time ?? settings.get('time'); }
  /** Something that the settings show has changed in the game. */
  refresh() { this.tint(); if (this.state !== 'hidden' && this.page === 'settings') this.fill(); }
  private report() { const r = this.root.querySelector('.report'); if (r) r.textContent = this.engine?.report() ?? ''; }

  // ---------------------------------------------------------------- settings
  private get tabs(): { name: string; rows: Row[] }[] {
    const e = this.engine, plain = <K extends keyof Settings>(key: K) => ({ key, get: () => settings.get(key), set: (v: never) => settings.set(key, v) }), m = settings.get('measured'), dpr = e?.sharpest ?? Math.max(1, devicePixelRatio);
    const effective = settings.get('detail') ?? e?.tier ?? settings.tier, auto = m ? t(`这块显卡测得每帧约 ${m.ms.toFixed(1)} 毫秒，适合「${LEVEL[m.tier]}」。`, `This graphics card needs about ${m.ms.toFixed(1)} ms a frame: ‘${LEVEL[m.tier]}’ suits it.`) : t('进入小岛后会量一次显卡，再推荐一档。', 'Your graphics card is measured once you are on the island, and a level suggested.');
    return [
      { name: t('画面', 'Picture'), rows: [
        ...(e?.held ? [] : [{ key: 'language', name: '语言 / Language', text: t('界面和剧情的文字。换语言会重新载入页面。', 'Text of the game and its story. The page reloads.'), options: [{ value: 'zh', name: '中文' }, { value: 'en', name: 'English' }], get: () => language, set: (v: never) => this.translate(v) }]),
        { ...plain('preset'), name: t('画面预设', 'Quality'), text: t(`一起决定阴影、水面和植被的精细程度。${settings.get('preset') === 'auto' ? auto : '换档要重新载入。'}`, `Shadows, water and planting together. ${settings.get('preset') === 'auto' ? auto : 'Changing it reloads the page.'}`), options: [{ value: 'auto', name: t('自动', 'Auto') }, ...Object.entries(LEVEL).map(([value, name]) => ({ value, name }))] },
        { ...plain('scale'), name: t('分辨率', 'Resolution'), text: t('画面渲染得多清晰。自适应会在显卡吃力时略微降低，保持流畅。', 'How sharp the picture is. Adaptive lowers it a little when the card is struggling.'), options: [{ value: 'auto', name: t('自适应', 'Adaptive') }, ...[0.5, 0.75, 1, ...(dpr > 1.1 ? [Math.min(2, dpr)] : [])].map((v) => ({ value: v, name: `${Math.round(v * 100)}%` }))] },
        { ...plain('detail'), get: () => effective, name: t('建模精度', 'Detail distance'), text: t('植物、房屋和小物件在多远处还保留细节。越高越耗显卡。', 'How far away plants, houses and small things keep their detail. Higher costs more.'), options: Object.entries(LEVEL).map(([value, name]) => ({ value, name })) },
        { ...plain('fps'), name: t('刷新率上限', 'Frame limit'), text: t('每秒最多画多少帧。限低一些更安静、更省电。', 'Most frames a second. A lower limit runs quieter and saves power.'), options: [30, 60, 120, 0].map((v) => ({ value: v, name: v ? String(v) : t('不限', 'None') })) },
        ...(e?.held ? [] : [{ ...plain('time'), get: () => e?.time ?? settings.get('time'), name: t('时段', 'Time of day'), text: t('岛上现在是什么时候：太阳、灯光和虫鸣都会跟着变。', 'The hour on the island: sun, lamps and insects follow.'), options: (e?.times ?? [{ id: 'noon', name: t('正午', 'Noon') }, { id: 'sunset', name: t('日落', 'Sunset') }, { id: 'dusk', name: t('黄昏', 'Dusk') }, { id: 'night', name: t('夜晚', 'Night') }]).map((t) => ({ value: t.id, name: t.name })) }]),
      ] },
      { name: t('声音', 'Sound'), rows: [
        { ...plain('muted'), name: t('声音', 'Sound'), text: t('关掉以后全部静音，游戏里按 M 也可以。', 'Mutes everything. M does the same in the game.'), options: [{ value: false, name: t('开', 'On') }, { value: true, name: t('静音', 'Muted') }] },
        { ...plain('volume'), name: t('总音量', 'Volume'), text: t('所有声音一起变大变小，游戏里用 - 和 = 调。', 'All sounds together. In the game, use - and =.'), range: percent },
        { ...plain('sea'), name: t('海浪和风', 'Sea and wind'), text: t('浪声、水声和树叶声。', 'Surf, water and leaves.'), range: percent },
        { ...plain('steps'), name: t('脚步和身边', 'Steps and nearby'), text: t('脚步、开门和手边的动静。', 'Footsteps, doors and things in your hands.'), range: percent },
        { ...plain('birds'), name: t('鸟鸣和虫声', 'Birds and insects'), text: t('白天的鸟、夜里的虫。', 'Birds by day, insects by night.'), range: percent },
      ] },
      { name: t('操作', 'Controls'), rows: [
        { ...plain('mouse'), name: t('鼠标灵敏度', 'Mouse sensitivity'), text: t('同样挪动鼠标，视线转得多快。', 'How fast the view turns as the mouse moves.'), range: { min: 0.3, max: 2.5, step: 0.1, show: (v) => t(`${v.toFixed(1)} 倍`, `${v.toFixed(1)}×`) } },
        { ...plain('bob'), name: t('镜头起伏', 'Head bob'), text: t('走动时画面随脚步轻轻起伏；容易头晕就关掉。按 N 也可以。', 'The view rises and falls with your steps. Turn it off if it makes you queasy (or press N).'), options: [{ value: true, name: t('开', 'On') }, { value: false, name: t('关', 'Off') }] },
        { ...plain('ui'), name: t('界面大小', 'Interface size'), text: t('调整字幕、提示、背包和图鉴的大小。', 'Size of subtitles, prompts, bag and field guide.'), options: [.9, 1, 1.2].map(value => ({ value, name: Math.round(value * 100) + '%' })) },
        { ...plain('debug'), name: t('调试信息', 'Debug figures'), text: t('左上角显示坐标、帧时间和全部按键。', 'Position, frame time and all keys in the top left corner.'), options: [{ value: true, name: t('显示', 'Show') }, { value: false, name: t('隐藏', 'Hide') }] },
      ] },
      { name: t('开挂', 'Cheats'), rows: [
        { key: 'coins', name: t('刷新币', 'Free cowries'), text: e?.coins == null ? (e?.held ? t('行动结束以后才能用。', 'Available once the heist is over.') : t('小岛准备好以后就能用。', 'Available once the island is ready.')) : t(`想要多少拿多少。钱包里现在有 ${e.coins} 枚贝币。`, `Take as many as you like. Your purse holds ${e.coins}.`), options: e?.coins == null ? [] : [1000, 10000, 100000].map((value) => ({ value, name: `+${value}` })), get: () => null, set: (v: never) => this.cheat(() => this.engine?.grant(v)) },
        { ...plain('fly'), name: t('飞行', 'Flying'), text: t('按 F 起飞和落地，空格升高，C 降低，数字键直接去各处。', 'F takes off and lands, Space rises, C sinks, number keys jump to places.'), options: [{ value: true, name: t('开', 'On') }, { value: false, name: t('关', 'Off') }], set: (v: never) => (v ? this.cheat(() => settings.set('fly', true)) : settings.set('fly', false)) },
      ] },
    ];
  }
  /** Another language: the page is loaded again, in the game at the same place. */
  private translate(to: Language) {
    if (to === language) return; settings.set('language', to);
    const url = new URL(location.href); if (url.searchParams.has('lang')) { url.searchParams.delete('lang'); history.replaceState(null, '', url); } // the address would win over the setting
    this.root.classList.add('leaving'); if (this.engine) this.engine.reload(); else location.reload();
  }
  /** Where the keys begin in a tab: below the language, so that a first press of an arrow does not change it. */
  private get firstRow() { return this.tab === 0 && !this.engine?.held ? 1 : 0; }
  private thanked = false; private pending: (() => void) | null = null;
  /** Says a word first, once a visit. However it is closed, the cheat takes effect. Its link opens beside the game and leaves the word standing. */
  private cheat(then: () => void) {
    if (this.thanked) { then(); this.fill(); return; } this.pending = then; const { title, text, button, link } = THANKS[language], d = document.createElement('div');
    d.className = 'thanks'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-label', title); d.innerHTML = `<div><h3>${title}</h3><p>${text}</p>${link ? `<a href="${escape(link.url)}" target="_blank" rel="noopener">${escape(link.text)}</a>` : ''}<button type="button" class="action">${button}</button></div>`; d.addEventListener('click', (e) => { e.stopPropagation(); if (!(e.target as Element).closest('a')) this.granted(); }); this.root.append(d); d.querySelector('button')!.focus();
  }
  private granted() { const { pending } = this; if (!pending) return; this.thanked = true; this.pending = null; this.root.querySelector('.thanks')?.remove(); pending(); this.fill(); }

  /** Does the page have to be loaded again for the preset that is chosen now? */
  private get stale() { return !!this.engine && settings.tier !== this.engine.tier; }

  private fill() {
    const body = this.root.querySelector('.sheet .body'); if (!body) return; const { tabs } = this, { rows } = tabs[this.tab]; this.row = Math.min(this.row, rows.length - 1);
    if (!this.stale) this.ask = false;
    const control = (r: Row) => { const v = r.get(); return r.range ? `<input type="range" tabindex="-1" aria-label="${r.name}" min="${r.range.min}" max="${r.range.max}" step="${r.range.step}" value="${v}" style="--at:${(((v as number) - r.range.min) / (r.range.max - r.range.min)) * 100}%"><output>${r.range.show(v as number)}</output>`
      : `<span class="pick">${r.options!.map((o, i) => `<button type="button" tabindex="-1" data-option="${i}" aria-pressed="${o.value === v}">${o.name}</button>`).join('')}</span>`; };
    const old = body.querySelector<HTMLInputElement>('input:active'); // a slider under the mouse must not be replaced while it is being pulled
    if (old) { const r = rows[Number(old.closest<HTMLElement>('.row')!.dataset.row)]; old.nextElementSibling!.textContent = r.range!.show(Number(old.value)); old.style.setProperty('--at', `${((Number(old.value) - r.range!.min) / (r.range!.max - r.range!.min)) * 100}%`); return; }
    body.innerHTML = `<nav class="tabs">${tabs.map((t, i) => `<button type="button" data-tab="${i}" aria-pressed="${i === this.tab}">${t.name}</button>`).join('')}</nav>
      <div class="rows">${rows.map((r, i) => `<div class="row" data-row="${i}" tabindex="0" role="group" aria-label="${r.name}"><div><b>${r.name}</b><small>${r.text}</small></div><div class="control">${control(r)}</div></div>`).join('')}</div>
      <footer class="${this.ask ? 'ask' : ''}">${this.ask && this.engine?.held ? `<em>${this.engine.held}</em><button type="button" class="action" data-do="keep">${t('知道了', 'OK')}</button>` : this.ask ? `<em>${t(`换成「${LEVEL[settings.tier]}」要重新载入，约需 ${Math.max(5, Math.round(this.took / 5) * 5)} 秒，之后回到现在的位置。`, `Switching to ‘${LEVEL[settings.tier]}’ reloads the page, about ${Math.max(5, Math.round(this.took / 5) * 5)} seconds, then you are back where you are now.`)}</em><button type="button" class="action" data-do="reload">${t('现在载入', 'Reload now')}</button><button type="button" data-do="keep">${t('先不换', 'Not now')}</button>`
        : `<button type="button" data-do="defaults">${t('恢复默认', 'Reset')}</button>${this.stale ? `<button type="button" data-do="ask">${t(`载入「${LEVEL[settings.tier]}」画质`, `Load ‘${LEVEL[settings.tier]}’`)}</button>` : ''}<span><kbd>↑ ↓</kbd>${t('选择', 'choose')}　<kbd>← →</kbd>${t('调整', 'adjust')}　<kbd>Q E</kbd>${t('切换', 'tabs')}　<kbd>Esc</kbd>${t('返回', 'back')}</span>`}</footer>`;
    (this.ask ? body.querySelector<HTMLElement>('.action') : body.querySelectorAll<HTMLElement>('.row')[this.row])?.focus({ preventScroll: true }); this.report();
  }
  private change(r: Row, value: unknown) {
    r.set(value as never); if (r.key === 'preset') settings.set('detail', null); this.ask = r.key === 'preset' && this.stale; this.fill();
  }
  private act(what: string) {
    if (what === 'reload') { this.root.classList.add('leaving'); this.engine?.reload(); }
    else if (what === 'ask') { this.ask = true; this.fill(); }
    else if (what === 'keep') { settings.set('preset', this.engine!.tier as Settings['preset']); this.ask = false; this.fill(); }
    else if (what === 'defaults') { for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (k !== 'measured' && k !== 'language') settings.set(k, DEFAULTS[k]); this.ask = this.stale; this.fill(); }
  }

  // ---------------------------------------------------------------- mouse and keys
  private click(e: Event) {
    const t = e.target as HTMLElement, b = t.closest<HTMLElement>('button'), r = t.closest<HTMLElement>('.row'); this.engine?.touched();
    if (r) { this.row = Number(r.dataset.row); if (b?.dataset.option) { const row = this.tabs[this.tab].rows[this.row]; this.change(row, row.options![Number(b.dataset.option)].value); } else if (!(t instanceof HTMLInputElement)) r.focus({ preventScroll: true }); return; }
    if (!b) return;
    if (b.closest('.home')) { const i = [...this.root.querySelectorAll('.home button')].indexOf(b); this.choose(i); this.items[i].act(); }
    else if (b.classList.contains('close')) this.go('home'); else if (b.dataset.tab) { this.tab = Number(b.dataset.tab); this.row = this.firstRow; this.ask = false; this.fill(); } else if (b.dataset.do) this.act(b.dataset.do);
  }
  private slide(e: Event) { const i = e.target as HTMLInputElement; this.row = Number(i.closest<HTMLElement>('.row')!.dataset.row); this.tabs[this.tab].rows[this.row].set(Number(i.value) as never); }

  /** While the menu is open nothing reaches the game. */
  private catch = (e: Event) => {
    e.stopImmediatePropagation(); if (e.type !== 'keydown') return; const k = e as KeyboardEvent, { code } = k;
    if (k.ctrlKey || k.metaKey || k.altKey || /^F\d+$/.test(code)) return; this.engine?.touched(); if (code === 'Tab') return;
    if (this.engine?.soundKey(code)) { k.preventDefault(); return; }
    const step = ({ ArrowUp: -1, KeyW: -1, ArrowDown: 1, KeyS: 1 } as Record<string, number>)[code] ?? 0, side = ({ ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 } as Record<string, number>)[code] ?? 0, press = ['Enter', 'NumpadEnter', 'Space'].includes(code), active = document.activeElement as HTMLElement | null;
    k.preventDefault();
    if (this.pending) { if (k.repeat) return; if (press && active?.matches('.thanks a')) active.click(); else if (press || code === 'Escape') this.granted(); return; }
    if (code === 'Escape') {
      if (k.repeat || performance.now() - this.opened < 250) return; // the same key may have opened the menu
      if (this.reading) this.read(false); else if (this.ask) this.act('keep'); else if (this.page !== 'home') this.go('home'); else if (this.quitting) this.giveUp(false); else if (this.state === 'pause') this.start(); else if (this.waiting) { this.waiting = null; this.bar(); } return;
    }
    if (this.page === 'home') { const n = this.items.length; if (step) this.choose((this.index + step + n) % n); else if (press && !k.repeat) { const i = [...this.root.querySelectorAll('.home button')].indexOf(active!); if (i >= 0) this.index = i; this.items[this.index].act(); } return; }
    if (press && active?.tagName === 'BUTTON') { if (!k.repeat) active.click(); return; } if (this.page !== 'settings') { if (press) this.go('home'); return; }
    if (this.ask) { if (side || step) { const l = [...this.root.querySelectorAll<HTMLElement>('footer button')]; l[(l.indexOf(active!) + 1) % l.length]?.focus(); } return; }
    const { rows } = this.tabs[this.tab];
    if (code === 'KeyQ' || code === 'KeyE') { this.tab = (this.tab + (code === 'KeyE' ? 1 : 3)) % 4; this.row = this.firstRow; this.fill(); return; }
    if (step) { this.row = (this.row + step + rows.length) % rows.length; const r = this.root.querySelectorAll<HTMLElement>('.row')[this.row]; r.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' }); return; }
    const r = rows[this.row], v = r.get(); if (!side && !press) return;
    if (r.range) { if (side) this.change(r, +Math.max(r.range.min, Math.min(r.range.max, (v as number) + side * r.range.step)).toFixed(3)); return; }
    if (!r.options!.length || (r.key === 'coins' && !press)) return;
    const o = r.options!, i = o.findIndex((q) => q.value === v), j = press ? (i + 1) % o.length : Math.max(0, Math.min(o.length - 1, i + side)); if (j !== i) this.change(r, o[j].value);
  };
}
