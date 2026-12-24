import './hud.css';
import { charge, NAMES, rows } from './loot';
import { inHand, type RaidState, type Thing } from './state';
import { RULES, type Tool } from './types';
import { t, t as say } from '../../world/language';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string, parent: HTMLElement) => { const e = document.createElement(tag); e.className = name; parent.append(e); return e; };
const icon = (path: string) => `<svg viewBox="0 0 30 20">${path}</svg>`, ICONS: Record<Tool, string> = {
  knife: icon('<path d="M2 12.5h9v3.4H3.4A1.6 1.6 0 0 1 2 14.3zM11 16V8.4C18 8.2 24 9.6 28 13.4 23 15.6 17 16 11 16z"/>'), pistol: icon('<path d="M3 5h23.5v4.2H15.6l-1.4 3.2H9.9L8.4 18H3.6L5.4 9.2H3z"/>'),
  pliers: icon('<path d="M2 4.2c5 .2 9.5 2.2 13 5M2 15.8c5-.2 9.5-2.2 13-5M15 9.2c3-3.7 7.5-5 12.5-4.2-1.5 2.3-3.5 3.7-6.5 4.3h6.5M15 10.8c3 3.7 7.5 5 12.5 4.2-1.5-2.3-3.5-3.7-6.5-4.3"/><circle cx="15" cy="10" r="1.7"/>'), raidtorch: icon('<path d="M2 7.5h14v5H2zM16 7.5l5-2.5h3v10h-3l-5-2.5zM8 7.5V6h4v1.5M27 6l2-1M27.5 10H30M27 14l2 1"/>'),
}, COIN = '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.6"/><path d="M5.8 12.4c1-4.6 7.4-4.6 8.4 0M10 9v3.4M7.7 9.6l.7 2.8M12.3 9.6l-.7 2.8"/></svg>';
/** Degrees that the band of the compass shows to either side, and its half width in em. */
const SIGHT = 62, HALF = 12.5;

/** What the raid shows: compass, time, aim, breath, belt, list of finds, the dark between two places. Text goes through game.say and game.setHint. */
export class RaidHud {
  private root = make('div', 'raid off', document.body); private hunt = make('div', 'hunt', this.root); private compass = make('div', 'compass', this.root); private band = make('div', 'band', this.compass); private goal = make('div', 'goal', this.compass); private metres: HTMLElement; private clock = make('div', 'clock', this.root);
  private aim = make('div', 'aim', this.root); private hit: SVGPathElement; private foot = make('div', 'foot', this.root); private breath = make('div', 'breath', this.foot); private air: HTMLElement; private sign = make('div', 'sign', this.foot); private belt = make('div', 'belt', this.foot); private bag = make('div', 'bag', this.root);
  private marks: { e: HTMLElement; at: number }[] = []; private shown = ''; private dark = make('div', 'raid-dark bare', document.body); private last = -1;
  /** Is the list of finds open? */ listing = false;

  constructor() {
    for (let a = 0; a < 360; a += 15) { const e = make('span', a % 90 ? 'tick' : '', this.band); e.textContent = a % 90 ? '|' : t('北东南西', 'NESW')[a / 90]; this.marks.push({ e, at: a }); }
    this.sign.textContent = t('看起来像值班的员工', 'You pass for staff on duty');
    this.goal.innerHTML = '<i></i><b></b>'; this.metres = this.goal.querySelector('b')!; this.air = make('i', '', this.breath);
    this.aim.innerHTML = '<svg viewBox="0 0 120 120"><circle class="dot" cx="60" cy="60" r="1.7"/><path class="cross" d="M60 51v9"/><path class="cross" d="M60 60v9"/><path class="cross" d="M51 60h9"/><path class="cross" d="M60 60h9"/><path class="lock" d="M36 46V36h10M74 36h10v10M84 74v10H74M46 84H36V74"/><path class="hit" d="M42 42l8 8M78 42l-8 8M42 78l8-8M78 78l-8-8"/></svg><div class="word"><kbd class="ui-key">' + t('左键', 'Left click') + '</kbd> ' + t('出刀', 'Strike') + '</div>'; this.hit = this.aim.querySelector('.hit')!; this.cross = [...this.aim.querySelectorAll<SVGPathElement>('.cross')];
    this.hit.addEventListener('animationend', () => this.hit.classList.remove('go', 'down')); this.dark.innerHTML = '<h1></h1><i></i><p></p>'; this.root.hidden = this.dark.hidden = true;
  }

  show(on: boolean) { if (on) this.root.hidden = false; this.root.classList.toggle('off', !on); if (!on) { this.list(null); this.hunted(false); this.lock(false); } }
  /** Takes it off the page, so that it costs nothing outside of a raid. */
  remove() { this.root.hidden = this.dark.hidden = true; this.shown = ''; }

  /** 0..1, with a title and lines of text or without. */
  shade(amount: number) { if (amount === this.last) return; this.last = amount; this.dark.hidden = amount <= 0; this.dark.style.opacity = String(amount); }
  words(title: string | null, lines: string[] = []) { this.dark.classList.toggle('bare', title === null); if (title === null) return; this.dark.querySelector('h1')!.textContent = title; this.dark.querySelector('p')!.replaceChildren(...lines.flatMap((l, i) => (i ? [document.createElement('br'), l] : [l]))); }

  /** `yaw`: where the player looks; dx, dz: from him to the desk. North is -z. */
  point(yaw: number, dx: number, dz: number) {
    const turn = (a: number) => ((((a % 360) + 540) % 360) - 180), look = (-yaw * 180) / Math.PI, to = turn((Math.atan2(dx, -dz) * 180) / Math.PI - look);
    for (const { e, at } of this.marks) { const a = turn(at - look), on = Math.abs(a) < SIGHT; if (e.hidden === on) e.hidden = !on; if (on) e.style.transform = `translateX(calc(${((a / SIGHT) * HALF).toFixed(3)} * var(--size)))`; }
    const far = Math.abs(to) > SIGHT * 0.86, x = Math.max(-SIGHT * 0.86, Math.min(SIGHT * 0.86, to)); this.goal.style.transform = `translateX(calc(${((x / SIGHT) * HALF).toFixed(3)} * var(--size)))`; this.goal.classList.toggle('left', far && to < 0); this.goal.classList.toggle('right', far && to > 0);
    const m = Math.round(Math.hypot(dx, dz)), text = t(`前台 ${m} 米`, `Reception ${m} m`); if (this.metres.textContent !== text) this.metres.textContent = text;
  }
  /** Seconds until daybreak. */
  time(left: number) { const n = Math.ceil(left); if (n === this.second) return; this.second = n; this.clock.textContent = `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; this.clock.classList.toggle('soon', n <= 60); }
  private second = -1;
  /** Opens the crosshair to `px` pixels around the middle. */
  spread(px: number) { const r = Math.round(px * 2) / 2; if (r === this.wide) return; this.wide = r; this.cross.forEach((e, i) => { e.style.transform = `translate(${[0, 0, -r, r][i]}px,${[-r, r, 0, 0][i]}px)`; }); }
  private wide = -1; private cross: SVGPathElement[] = [];
  indoors(on: boolean) { this.root.classList.toggle('indoors', on); }
  hunted(on: boolean) { this.hunt.classList.toggle('on', on); }
  lock(on: boolean) { this.aim.classList.toggle('locked', on); }
  struck(down: boolean) { this.hit.classList.remove('go', 'down'); void this.hit.getBoundingClientRect(); this.hit.classList.add('go'); this.hit.classList.toggle('down', down); }

  /** Bag and breath; writes to the page only when something has changed. `staff`: he is taken for one of the guards. */
  state(s: RaidState, staff: boolean) {
    const { kit, found } = s, held = inHand(s)?.id, one = (t: Thing | null) => (t ? `${t.id} ${t.id === 'raidtorch' ? charge(t) : t.left}` : '-'), key = `${s.hand} ${one(kit.places[0])} ${one(kit.places[1])} ${kit.rounds} ${found.coins} ${s.reloading}`;
    this.sign.classList.toggle('on', staff); this.breath.classList.toggle('on', s.breath < 0.985); this.breath.classList.toggle('tired', s.tired); this.air.style.transform = `scaleX(${Math.round(s.breath * 100) / 100})`; if (key === this.shown) return; this.shown = key;
    const pips = (n: number, of: number) => `<span class="pips">${Array.from({ length: of }, (_, i) => `<i${i < n ? '' : ' class="out"'}></i>`).join('')}</span>`;
    const more = (t: Thing) => (t.id === 'knife' ? pips(t.left, RULES.knife.uses) : t.id === 'pistol' ? `${pips(t.left, RULES.pistol.magazine)}<small>${s.reloading ? say('换弹中', 'Reloading') : say(`备弹 ${kit.rounds}`, `Spare ${kit.rounds}`)}</small>` : t.id === 'raidtorch' ? `<span class="charge${t.left <= 20 ? ' low' : ''}"><i style="transform:scaleX(${(t.left / RULES.torch).toFixed(3)})"></i></span>` : `<small>${NAMES[t.id]}</small>`);
    this.belt.innerHTML = kit.places.map((t, i) => `<div class="ui-slot${t ? '' : ' none'}"${t && s.hand === i ? ' aria-current="true"' : ''}><kbd class="ui-key">${i + 1}</kbd>${t ? ICONS[t.id] + more(t) : `<small>${say('空', 'Empty')}</small>`}</div>`).join('') + (kit.rounds && !kit.places.some((t) => t?.id === 'pistol') ? `<div><small>${say('子弹', 'Rounds')} ${kit.rounds}</small></div>` : '') + `<div class="coins">${COIN}${found.coins}</div>`;
    this.aim.classList.toggle('knife', held === 'knife'); this.aim.classList.toggle('pistol', held === 'pistol'); if (this.listing) this.list(s);
  }
  list(s: RaidState | null) {
    this.listing = !!s; this.bag.classList.toggle('on', !!s); if (!s) return;
    this.bag.innerHTML = `<h3>${t('身上的东西', 'On you')}</h3>${rows(s).map((r) => `<div><span>${r.name}</span><b>${r.count}</b></div>`).join('') || `<div><span>${t('什么都没有', 'Nothing')}</span></div>`}<p>${t('回到前台才算你的。被铐住或拖到天亮，就全丢了。', 'It’s only yours once you reach reception. Get cuffed or run past daybreak and you lose the lot.')}</p>`;
  }
}
