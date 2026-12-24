import { keys } from './keys';
import { itemFor } from '../economy/items';
import { Messages, type Card, type Reward } from './messages';
import { t } from '../../world/language';

function div(name: string, parent: HTMLElement) {
  const node = document.createElement('div');
  node.className = name;
  parent.append(node);
  return node;
}

export class MessageHud extends Messages {
  readonly root = div('game-messages', document.body);
  private speech = div('dialogue', this.root);
  private hintsBox = div('hints', this.root);
  private focus = div('focus', this.hintsBox);
  private ring = div('ui-ring', this.focus);
  private use = div('use', this.focus);
  private controls = div('controls', this.hintsBox);
  private speed = div('speed', this.hintsBox);
  private race = div('race', this.hintsBox);
  private notice = div('warning', this.hintsBox);
  private action = div('action', this.hintsBox);
  private status = div('status', this.hintsBox);
  private meter = div('meter', this.hintsBox);
  private label = div('reading', this.meter);
  private track = div('track', this.meter);
  private zone = div('zone', this.track);
  private needle = div('needle', this.track);
  private stack = div('notices', this.root);
  private renderedCards = -1;
  private buttons = new Map<Card, HTMLButtonElement>();
  picture?: (id: string) => string;
  /** During a raid what is found is not in the backpack yet. */ found = false;
  bag?: (reward?: Reward) => void;
  log?: (id?: string) => void;

  constructor() {
    super();
    this.speech.setAttribute('role', 'status');
    this.stack.setAttribute('aria-live', 'polite');
    this.track.hidden = this.ring.hidden = true;
    window.addEventListener('blur', () => this.help(false));
  }

  freeze(value: boolean) {
    this.frozen = this.root.hidden = value;
    if (!value) this.update(0);
  }

  choosing(value: boolean) {
    if (value) this.update(0);
    this.frozen = value;
    this.root.classList.toggle('choosing', value);
    if (!value) this.update(0);
  }

  open(key: 'B' | 'J', card = this.latest(key)) {
    const target = card?.notice;
    if (this.film || this.frozen) return;
    if (key === 'J' && this.log) this.log(target?.kind === 'species' ? target.id : undefined);
    else if (key === 'B' && this.bag && target?.kind !== 'species') this.bag(target);
    else return;
    if (card) this.remove(card);
  }

  private button(card: Card) {
    const button = document.createElement('button'), n = card.notice;
    const fish = n.kind === 'species', key = fish ? 'J' : 'B';
    const id = fish ? 'fish.' + n.id : n.kind === 'item' ? n.id : 'money';
    button.type = 'button';
    button.innerHTML = '<img alt=""><span><small></small><strong></strong></span><kbd></kbd>';
    button.querySelector('img')!.src = this.picture?.(id) ?? '';
    button.querySelector('small')!.textContent = fish ? t('图鉴新增', 'New in the guide') : n.kind === 'money' ? this.found ? t('找到贝币', 'Cowries found') : t('收到贝币', 'Cowries received') : n.kind === 'item' && n.label || (this.found ? t('找到了', 'Found') : t('已放入背包', 'In your bag'));
    button.querySelector('kbd')!.textContent = key;
    button.dataset.id = id;
    if (n.kind === 'item') {
      button.dataset.category = itemFor(id).category;
      if (button.dataset.category === '线索' && !n.label) button.querySelector('small')!.textContent = t('获得', 'New clue');
    }
    button.setAttribute('aria-keyshortcuts', key);
    button.onclick = () => this.open(key, card);
    this.buttons.set(card, button);
    this.stack.append(button);
    return button;
  }

  update(dt: number) {
    this.tick(dt);
    if (!this.changed || this.frozen || this.film) return;
    this.changed = false;
    const write = (el: HTMLElement, value = '') => { if (el.textContent !== value) el.textContent = value; };
    const text = this.dialogue[0]?.text ?? '';
    if (this.speech.dataset.line !== text) {
      this.speech.dataset.line = text;
      const mark = t('：“', ': “'), at = text.indexOf(mark), split = t(at, at > 30 ? -1 : at); // further in, it is a quotation in a sentence
      if (split < 0) this.speech.textContent = text;
      else {
        const name = document.createElement('span');
        name.textContent = text.slice(0, split);
        this.speech.replaceChildren(name, text.slice(split + mark.length).replace(/”$/, ''));
      }
    }
    keys(this.action, this.first?.text);
    keys(this.status, this.second?.text);
    const focus = this.areas.get('focus'), race = this.areas.get('race');
    keys(this.use, focus?.text);
    this.focus.classList.toggle('person', !!focus?.person);
    this.focus.classList.toggle('decision', focus?.source === 'decision');
    if (this.ring.hidden !== (focus?.progress === undefined)) this.ring.hidden = focus?.progress === undefined;
    if (focus?.progress !== undefined) this.ring.style.setProperty('--progress', String(focus.progress));
    const help = this.areas.get('help');
    keys(this.controls, help?.text);
    if (help && this.controls.dataset.source !== help.source) this.controls.dataset.source = help.source;
    this.controls.classList.toggle('fading', this.fading);
    keys(this.notice, this.areas.get('warning')?.text);
    const speed = race?.speed ?? this.areas.get('speed')?.speed;
    write(this.speed, speed == null ? '' : String(speed));
    write(this.race, race?.text);
    if (race?.progress !== undefined) this.race.style.setProperty('--distance', String(race.progress));
    else if (this.race.style.length) this.race.removeAttribute('style');
    const gauge = this.areas.get('meter');
    keys(this.label, gauge?.text);
    if (this.track.hidden !== (gauge?.progress === undefined)) this.track.hidden = gauge?.progress === undefined;
    if (gauge?.progress !== undefined) {
      const { progress, zone, alarm } = gauge;
      const start = zone?.[0] ?? 0, width = zone ? zone[1] - start : progress;
      this.zone.style.transform = `translateX(${start * 100}%) scaleX(${width})`;
      this.needle.style.transform = `translateX(${progress * 100}%)`;
      this.needle.classList.toggle('alarm', !!alarm);
    }
    if (this.renderedCards === this.cardVersion) return;
    this.renderedCards = this.cardVersion;
    for (const [card, button] of this.buttons) {
      if (this.holding || !this.cards.includes(card)) { button.remove(); this.buttons.delete(card); }
    }
    for (let i = 0; i < (this.holding ? 0 : Math.min(3, this.cards.length)); i++) {
      const card = this.cards[i], button = this.buttons.get(card) ?? this.button(card), n = card.notice;
      button.classList.toggle('expiring', card.left <= .15);
      const count = n.kind === 'item' && n.count > 1 ? ' ×' + n.count : '';
      write(button.querySelector('strong')!, n.kind === 'money' ? '+' + n.amount : itemFor(button.dataset.id!).name + count);
    }
  }
}
