import type { Reward } from '../ui/messages';
import { DAY, WEAPONS, itemFor, items, price, standard, type Lot } from './items';
import { t } from '../../world/language';

interface Save {
  version: 1; wallet: number; carried: Lot[]; stash: Lot[];
  pack: boolean; villa: number | 'forever';
  /** A raid is going on: what was taken along is out of the backpack already ('out'; `true` in saves of the first version, where it was still in it). Found in a save it means that the page was left in the middle: that counts as failed. */
  raid?: 'out' | true;
  clues?: string[];
  wreckWait?: number;
}
type Bag = 'carried' | 'stash';
const fresh = (): Save => ({ version: 1, wallet: 40, carried: [], stash: [], pack: false, villa: 0 });
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const same = (a: Lot, b: Lot) => a.id === b.id && a.mm === b.mm && a.left === b.left;
const worn = (left: unknown) => Number.isSafeInteger(left) && (left as number) >= 0 && (left as number) < 100;
const total = (bag: Lot[], id: string) => bag.reduce((n, l) => n + (l.id === id ? l.count : 0), 0);
function capacity(s: Save) { return s.pack ? items.get('pack')!.effects.capacity! : 10; }
function slots(bag: Lot[]) {
  // Length is retained per catch, but different lengths of the same species share a slot.
  const counts = new Map<string, number>();
  for (const l of bag) counts.set(l.id, (counts.get(l.id) ?? 0) + l.count);
  let n = 0;
  for (const [id, count] of counts) {
    const i = itemFor(id);
    n += Math.ceil(count / i.stack) * i.slots;
  }
  return n;
}
function add(bag: Lot[], lot: Lot) {
  const existing = bag.find(l => same(l, lot));
  if (!existing) bag.push({ ...lot });
  else if (Number.isSafeInteger(existing.count + lot.count)) existing.count += lot.count;
  else return false;
  return true;
}
function remove(bag: Lot[], lot: Lot) {
  const index = bag.findIndex(l => same(l, lot));
  if (!positive(lot.count) || index < 0 || bag[index].count < lot.count) return false;
  bag[index].count -= lot.count;
  if (!bag[index].count) bag.splice(index, 1);
  return true;
}

function decode(raw: string | null, damaged: () => void, interrupted: () => void) {
  const s = fresh();
  if (raw === null) return s;
  let data;
  try { data = JSON.parse(raw); } catch { damaged(); return s; }
  const legacy = Array.isArray(data);
  if (!legacy && data?.version !== 1) { damaged(); return s; }
  if (!legacy) {
    if (Number.isSafeInteger(data.wallet) && data.wallet >= 0) s.wallet = data.wallet;
    else damaged();
    if (Array.isArray(data.clues)) s.clues = [...new Set<string>(data.clues.filter((id: string) => items.get(id)?.category === '线索'))];
    if (data.wreckWait > 0 && data.wreckWait <= 1800 && Number.isFinite(data.wreckWait)) s.wreckWait = data.wreckWait;
    if (typeof data.pack !== 'boolean') damaged();
    s.pack = data.pack === true;
    if (data.villa === 'forever' || (Number.isFinite(data.villa) && data.villa > 0 && data.villa <= DAY)) s.villa = data.villa;
    else if (data.villa !== 0) damaged();
  }
  function load(rows: unknown, where: Bag) {
    if (!Array.isArray(rows)) { damaged(); return; }
    for (const row of rows) {
      if (!row) { damaged(); continue; }
      const { id, count, mm, left } = legacy ? { id: row[0], count: row[1], mm: undefined, left: undefined } : row;
      if (typeof id !== 'string' || !id || !positive(count) || items.get(id)?.slots === 0) { damaged(); continue; }
      const lot: Lot = { id, count };
      if (id.startsWith('fish.') && positive(mm) && mm <= 5000) lot.mm = mm;
      else if (mm !== undefined) damaged();
      if (WEAPONS.has(id) && worn(left)) lot.left = left; else if (left !== undefined) damaged();
      // Preserve oversized legacy collections without silently increasing the carrying limit.
      const bag = where === 'carried' && slots([...s.carried, lot]) <= capacity(s) ? s.carried : s.stash;
      if (!add(bag, lot)) damaged();
    }
  }
  load(legacy ? data : data.carried, 'carried');
  if (!legacy) load(data.stash, 'stash');
  if (!legacy && data.raid) { if (data.raid === true) s.carried = s.carried.filter(l => !WEAPONS.has(l.id)); interrupted(); }
  return s;
}

/** Mutations return null on success or a player-facing reason. Publish only a complete, validated change. */
export class Economy {
  onReward?: (reward: Reward) => void;
  onExpiry?: () => void;
  private state: Save;
  private elapsed = 0;
  readonly needsBackup: boolean;
  /** The save was left in the middle of a raid; what that costs has been taken already. */
  readonly interrupted: boolean;
  private publish: (json: string, carried: readonly Lot[]) => void;
  constructor(raw: string | null = null, publish: (json: string, carried: readonly Lot[]) => void = () => {}) {
    let damaged = false, interrupted = false;
    this.state = decode(raw, () => { damaged = true; }, () => { interrupted = true; });
    this.interrupted = interrupted;
    this.needsBackup = damaged;
    this.publish = publish;
  }
  get wallet() { return this.state.wallet; }
  get villa() { return this.state.villa; }
  get limit() { return capacity(this.state); }
  get used() { return slots(this.state.carried); }
  get rod() {
    return this.state.carried.reduce((best, l) => {
      const r = items.get(l.id)?.effects.rod;
      return r && r.level > best.level ? r : best;
    }, standard);
  }
  list(where: Bag = 'carried'): readonly Readonly<Lot>[] { return this.state[where]; }
  count(id: string, where: Bag = 'carried') {
    if (where === 'carried') {
      if (this.state.clues?.includes(id)) return 1;
      if (id === 'pack') return Number(this.state.pack);
      if (id === 'villa.day') return Number(!!this.villa && this.villa !== 'forever');
      if (id === 'villa.forever') return Number(this.villa === 'forever');
    }
    return total(this.state[where], id);
  }
  save() { this.elapsed = 0; this.publish(JSON.stringify(this.state), this.state.carried); }
  private commit(next: Save, gained?: readonly Lot[], coins = 0) {
    if (slots(next.carried) > capacity(next)) return t('背包已满，先存放一些物品吧', 'Your bag is full. Put something in storage first');
    if (!Number.isSafeInteger(next.wallet) || next.wallet < 0) return t('金额有误', 'That amount is wrong');
    this.state = next;
    this.save();
    if (gained) for (const { id, count, mm } of gained) this.onReward?.({ kind: 'item', id, count, mm });
    if (coins) this.onReward?.({ kind: 'money', amount: coins });
    return null;
  }
  /** A reward or the contents of a chest. Its owner may clear the source only on success. */
  collect(lots: readonly Lot[], coins = 0) {
    if (!Number.isSafeInteger(coins) || coins < 0) return t('金额有误', 'That amount is wrong');
    const next = structuredClone(this.state);
    for (const { id, count, mm, left } of lots) {
      if (typeof id !== 'string' || !id.trim() || !itemFor(id).slots || !positive(count)) return t('物品或数量有误', 'Something is wrong with that item or count');
      if (mm !== undefined && (!id.startsWith('fish.') || !positive(mm) || mm > 5000)) return t('体长有误', 'Something is wrong with that length');
      if (left !== undefined && (!WEAPONS.has(id) || !worn(left))) return t('物品或数量有误', 'Something is wrong with that item or count');
      if (!add(next.carried, { id, count, mm, left })) return t('数量有误', 'Something is wrong with that count');
    }
    next.wallet += coins;
    return this.commit(next, lots, coins);
  }
  keep(id: string) {
    if (items.get(id)?.category !== '线索' || this.count(id)) return t('无法收取', 'You can’t take that');
    return this.commit({ ...this.state, clues: [...this.state.clues ?? [], id] }, [{ id, count: 1 }]);
  }
  get wreckReady() { return !this.state.wreckWait; }
  salvage() {
    if (!this.wreckReady) return;
    const coins = 60 + Math.floor(Math.random() * 61);
    return this.commit({ ...this.state, wallet: this.wallet + coins, wreckWait: 1800 }, [], coins);
  }
  credit(amount: number) { return this.collect([], amount); }
  /** Add loot or consume carried items. Fish length is in millimetres. */
  give(id: string, count = 1, mm?: number) {
    if (count >= 0) return this.collect([{id, count, mm}]);
    const next = structuredClone(this.state);
    if (!remove(next.carried, {id, count: -count, mm})) return t('数量有误', 'Something is wrong with that count');
    return this.commit(next);
  }
  move(lot: Lot, from: Bag) {
    const next = structuredClone(this.state);
    if (!remove(next[from], lot) || !add(next[from === 'stash' ? 'carried' : 'stash'], lot)) return t('数量有误', 'Something is wrong with that count');
    return this.commit(next);
  }
  sell(lot: Lot) {
    const unit = price(lot);
    if (!unit) return t('店里不收这件物品', 'The shop doesn’t buy that');
    const next = structuredClone(this.state);
    if (!remove(next.carried, lot)) return t('渔获不足', 'You haven’t that many');
    next.wallet += unit * lot.count;
    return this.commit(next, undefined, unit * lot.count);
  }
  private order(id: string): Save | string {
    const i = items.get(id);
    if (!i?.shop) return i?.later ? t('敬请期待', 'Coming later') : t('暂不出售', 'Not for sale');
    if (i.effects.pass && this.villa === 'forever') return t('已有永久卡', 'You have a permanent pass');
    if (i.effects.pass === 'day' && this.villa) return t('一日卡仍有效', 'Your day pass is still good');
    if (i.stack === 1 && (this.count(id) || this.count(id, 'stash'))) return t('已拥有', 'Already yours');
    const next = structuredClone(this.state);
    if (i.effects.pass) next.villa = i.effects.pass === 'day' ? DAY : 'forever';
    else if (i.effects.capacity) next.pack = true;
    else if (!add(next.carried, { id, count: 1 })) return t('数量有误', 'Something is wrong with that count');
    if (slots(next.carried) > capacity(next)) return t('背包已满，先存放一些物品吧', 'Your bag is full. Put something in storage first');
    next.wallet -= i.value;
    return next.wallet < 0 ? t(`还差 ${-next.wallet} 枚贝币`, `${-next.wallet} ${next.wallet === -1 ? 'cowrie' : 'cowries'} short`) : next;
  }
  reason(id: string) { const order = this.order(id); return typeof order === 'string' ? order : null; }
  buy(id: string) { const order = this.order(id); return typeof order === 'string' ? order : this.commit(order, [{ id, count: 1 }]); }
  loseCarried() {
    const lost = this.state.carried;
    this.commit({ ...this.state, carried: [] });
    return lost;
  }
  /** Takes what the player brings along out of the backpack. It comes back with endRaid(); leaving the page before that costs it. */
  beginRaid(taken: readonly Lot[] = []) {
    const next = structuredClone(this.state); next.raid = 'out';
    for (const { id, count, left } of taken) for (let n = count; n > 0;) {
      const row = next.carried.find(l => l.id === id && l.left === left) ?? next.carried.find(l => l.id === id && l.left === undefined); if (!row) break; // the torch that the desk hands out was never in it
      const m = Math.min(n, row.count); n -= m; row.count -= m; if (!row.count) next.carried.splice(next.carried.indexOf(row), 1);
    }
    return this.commit(next);
  }
  /**
   * The end of a raid in one step. `kit`: every tool and round the player has now, brought or found, or null when he was caught.
   * What does not fit into the backpack goes into the stash. Returns the rows that went there.
   */
  endRaid(kit: readonly Lot[] | null, coins = 0): Lot[] {
    const next = structuredClone(this.state), stored: Lot[] = []; delete next.raid;
    if (kit) {
      for (const lot of kit) if (positive(lot.count)) {
        if (slots([...next.carried, lot]) <= capacity(next)) add(next.carried, lot); else { add(next.stash, lot); stored.push(lot); }
      }
      next.wallet += Math.max(0, Math.round(coins) || 0);
    }
    this.commit(next); return stored;
  }
  /** Returns true only on expiry. Checkpoint play time occasionally and on pagehide. */
  advance(seconds: number) {
    if (!Number.isFinite(seconds) || seconds <= 0) return false;
    if (this.state.wreckWait) {
      this.state.wreckWait = Math.max(0, this.state.wreckWait - seconds);
      if (!this.villa || this.villa === 'forever') {
        this.elapsed += seconds;
        if (this.wreckReady || this.elapsed >= 15) this.save();
      }
    }
    if (!this.villa || this.villa === 'forever') return false;
    this.state.villa = Math.max(0, this.villa - seconds);
    this.elapsed += seconds;
    if (!this.villa || this.elapsed >= 15) this.save();
    if (!this.villa) this.onExpiry?.();
    return !this.villa;
  }
  sleep() { return this.advance(DAY); }
}

/** Preserve the first unreadable save verbatim. If reading or backing up fails,
 * disable writes for this session, including pagehide and periodic checkpoints. */
export function openEconomy(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined,
  sync: (carried: readonly Lot[]) => void, warn: () => void) {
  let raw = null;
  try { raw = storage?.getItem('items') ?? null; } catch { storage = undefined; }
  let warned = false;
  const e = new Economy(raw, (json, carried) => {
    sync(carried);
    try {
      if (storage) { storage.setItem('items', json); return; }
    } catch { /* quota exceeded */ }
    if (!warned) warn();
    warned = true;
  });
  if (storage && raw !== null && e.needsBackup) {
    try {
      if (storage.getItem('items.backup') === null) storage.setItem('items.backup', raw);
    } catch { storage = undefined; }
  }
  e.save();
  return e;
}
