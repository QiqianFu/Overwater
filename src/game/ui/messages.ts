import { english, t } from '../../world/language';
export type Reward = { kind: 'item'; id: string; count: number; mm?: number; /** Instead of "put into the backpack". */ label?: string } | { kind: 'money'; amount: number };
export type Notice = Reward | { kind: 'species'; id: string };
export interface Card { notice: Notice; left: number; order: number }
type Area = 'focus' | 'help' | 'meter' | 'race' | 'warning' | 'speed';
export interface HintOptions {
  area?: Area;
  speed?: number;
  warning?: string;
  person?: boolean;
  priority?: number;
  seconds?: number;
  progress?: number;
  zone?: readonly [number, number] | null;
  alarm?: boolean;
}
interface Hint extends HintOptions { source: string; text: string; priority: number; left: number }

/** 只给看得见的消息计时。同种渔获合并后，保留最新一条的体长。 */
export class Messages {
  readonly dialogue: { text: string; left: number }[] = [];
  readonly cards: Card[] = [];
  cardVersion = 0;
  private hints = new Map<string, Hint>();
  readonly areas = new Map<Area, Hint>();
  private held = false;
  help(held: boolean) {
    if (held === this.held) return;
    this.held = held;
    this.rank();
  }
  get fading() {
    const hint = this.areas.get('help');
    return !!hint && !this.held && hint.left <= .24;
  }
  remind(source: string, seconds = 4) {
    const hint = this.hints.get(source);
    if (hint?.area === 'help') { hint.left = seconds; this.rank(); }
  }
  first?: Hint;
  second?: Hint;
  frozen = false;
  private holders = new Set<string>();
  /** Keeps the cards on the right back while somebody speaks or a scene plays; none of them is lost, and their time does not run. */
  hold(source: string, on: boolean) {
    if (on === this.holders.has(source)) return;
    if (on) this.holders.add(source); else this.holders.delete(source);
    this.cardVersion++; this.changed = true;
  }
  get holding() { return this.holders.size > 0; }
  film = false;
  changed = false;

  say(text: string, seconds = Math.min(t(6, 8), Math.max(4, text.length / t(6, 14)))) {
    if (this.film || !text) return;
    if (english) seconds = Math.max(seconds, Math.min(8, 1 + text.length / 18)); // English is longer to read than the times given for Chinese
    // whoever speaks last is heard: the player has turned to somebody else
    this.dialogue.length = 0; this.dialogue.push({ text, left: seconds });
    this.changed = true;
  }

  notify(notice: Notice) {
    if (this.film) return;
    const order = ++this.cardVersion, left = notice.kind === 'species' ? 8 : 6;
    if (notice.kind === 'item') {
      for (const card of this.cards) {
        const old = card.notice;
        if (old.kind !== 'item' || old.id !== notice.id) continue;
        card.notice = { ...notice, count: old.count + notice.count };
        card.left = left;
        card.order = order;
        this.changed = true;
        return;
      }
    }
    this.cards.push({ notice, order, left });
    this.changed = true;
  }

  latest(key: 'B' | 'J') {
    // 连买多件时，B 选最新的。J 只取已显示的物种。
    let item: Card | undefined, money: Card | undefined, species: Card | undefined;
    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      if (card.notice.kind === 'item' && (!item || card.order > item.order)) item = card;
      if (i < 3 && card.notice.kind === 'money') money = card;
      if (i < 3 && card.notice.kind === 'species') species = card;
    }
    return key === 'B' ? item ?? money : species;
  }

  remove(card: Card) {
    const i = this.cards.indexOf(card);
    if (i >= 0) { this.cards.splice(i, 1); this.cardVersion++; this.changed = true; }
  }

  setHint(source: string, text: string | null, options?: HintOptions) {
    if (this.film) return;
    const old = this.hints.get(source);
    if (!text) {
      if (!old) return;
      this.hints.delete(source);
    } else {
      const priority = options?.priority ?? 30;
      const area = options?.area ?? (source === 'jetski-warn' ? 'warning' :
        options?.progress !== undefined || /^E\s/.test(text) ? 'focus' : undefined);
      if (old && old.person === options?.person && old.area === area && old.speed === options?.speed && old.warning === options?.warning && old.text === text && old.priority === priority && old.progress === options?.progress &&
          old.zone?.[0] === options?.zone?.[0] && old.zone?.[1] === options?.zone?.[1] && old.alarm === options?.alarm) {
        if (old.area !== 'help') old.left = options?.seconds ?? Infinity;
        return;
      }
      this.hints.set(source, { ...options, area, source, text, priority, left: options?.seconds ?? Infinity });
    }
    this.rank();
  }

  private rank() {
    let first: Hint | undefined, second: Hint | undefined;
    this.areas.clear();
    for (const hint of this.hints.values()) {
      if (hint.area) {
        if (hint.left > 0 || this.held) {
          const current = this.areas.get(hint.area);
          if (!current || hint.priority > current.priority) this.areas.set(hint.area, hint);
        }
        continue;
      }
      if (!first || hint.priority > first.priority) { second = first; first = hint; }
      else if (!second || hint.priority > second.priority) second = hint;
    }
    this.changed = true;
    this.first = first;
    this.second = second;
  }

  tick(dt: number) {
    if (this.frozen || this.film || (!this.dialogue.length && !this.cards.length && !this.hints.size)) return;
    const line = this.dialogue[0];
    if (line && (line.left -= dt) <= 0) { this.dialogue.shift(); this.changed = true; }
    // 倒着处理，刚补位的卡片从下一帧开始计时。
    if (!this.holding) for (let i = Math.min(3, this.cards.length) - 1; i >= 0; i--) {
      const card = this.cards[i], before = card.left;
      card.left -= dt;
      if (card.left <= 0) this.remove(card);
      else if (before > .15 && card.left <= .15) { this.changed = true; this.cardVersion++; }
    }
    const fading = this.fading;
    let expired = false;
    for (const hint of this.areas.values()) {
      if (hint.left > 0 && hint.left !== Infinity && (hint.left -= dt) <= 0) expired = true;
    }
    if (this.first && this.first.left !== Infinity && (this.first.left -= dt) <= 0) expired = true;
    if (this.second && this.second.left !== Infinity && (this.second.left -= dt) <= 0) expired = true;
    if (this.fading !== fading) this.changed = true;
    if (expired) {
      for (const [key, hint] of this.hints) if (hint.left <= 0 && hint.area !== 'help') this.hints.delete(key);
      this.rank();
    }
  }
}
