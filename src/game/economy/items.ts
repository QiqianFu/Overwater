import { NOTES, clues } from '../story/clues';
import { ui } from '../story/text';
import { SPECIES } from '../fish/species';
import { NAMES } from '../../world/names';
import { t } from '../../world/language';

export const DAY = 45 * 60;
export const VILLA = 'wv_309';
export interface RodEffect { level: 0 | 1 | 2; speed: number; line: number; strength: number; bite: number }
export const standard: RodEffect = { level: 0, speed: 1, line: 34, strength: 1, bite: 0 };
export interface Item {
  id: string; name: string; text: string; category: string;
  value: number; stack: number; slots: number; shop?: boolean; later?: boolean;
  effects: { rod?: RodEffect; bite?: number; capacity?: number; pass?: 'day' | 'forever' };
}

const goods: Item[] = [
  { id: 'rod.lagoon', name: t('浅湾竿', 'Lagoon rod'), text: t('轻巧好抛，鱼线长 40 米，更容易咬钩。', 'Light and easy to cast. 40 m of line, and more bites.'), category: '渔具', value: 240, stack: 1, slots: 1,
    effects: { rod: { level: 1, speed: 1.09, line: 40, strength: 1.16, bite: 0.10 } } },
  { id: 'rod.ocean', name: t('远洋竿', 'Ocean rod'), text: t('抛得最远，48 米强韧鱼线，咬钩更频繁。', 'Casts furthest. 48 m of strong line, and more bites still.'), category: '渔具', value: 560, stack: 1, slots: 1,
    effects: { rod: { level: 2, speed: 1.18, line: 48, strength: 1.32, bite: 0.18 } } },
  { id: 'bait', name: t('鲜虾饵', 'Shrimp bait'), text: t('让鱼更快咬钩。浮漂入水时自动用一份。', 'Fish bite sooner. One is used each time the float lands.'), category: '渔具', value: 3, stack: 12, slots: 1, effects: { bite: 0.16 } },
  { id: 'pack', name: t('帆布大背包', 'Large canvas pack'), text: t('随身空间从 10 格增至 18 格，永久有效。', 'Carry space grows from 10 slots to 18, for good.'), category: '行装', value: 300, stack: 1, slots: 0, effects: { capacity: 18 } },
  { id: 'villa.day', name: t('水屋一日卡', 'Villa day pass'), text: t('入住 309 号水屋。睡一觉或游玩 45 分钟后到期。', 'Stay in Water Villa 309. Ends when you sleep or after 45 minutes of play.'), category: '房卡', value: 40, stack: 1, slots: 0, effects: { pass: 'day' } },
  { id: 'villa.forever', name: t('水屋永久卡', 'Villa permanent pass'), text: t('随时回到 309 号水屋，睡醒后也能继续使用。', 'Return to Water Villa 309 whenever you like, however often you sleep.'), category: '房卡', value: 900, stack: 1, slots: 0, effects: { pass: 'forever' } },
];
export const shop = goods.map(i => i.id);
export const items = new Map<string, Item>(goods.map(i => [i.id, { ...i, shop: true }]));
for (const [id, name, text, stack, slots] of [
  ['torch', t('手电筒', 'Torch'), t('照亮夜路', 'Lights the way at night'), 1, 2], ['lockpick', t('开锁器', 'Lock pick'), t('试着打开门锁', 'For trying a lock'), 5, 1], ['medkit', t('急救包', 'First-aid kit'), t('处理伤口', 'Patches you up'), 2, 2],
] as const) items.set(id, { id, name, text: text + t(' · 敬请期待', ' · coming later'), category: '工具', stack, slots, later: true, value: 0, effects: {} });
/** What a raid takes from somebody who is caught. They are here and not in the raid, because saves are read before that part is loaded. */
export const WEAPONS: ReadonlySet<string> = new Set(['knife', 'pistol', 'rounds', 'pliers', 'raidtorch']);
for (const [id, name, text, stack, slots] of [
  ['knife', t('刀', 'Knife'), t('夺宝行动用。贴近锁定的人才能使用，用满次数就坏。', 'For the heist. Works only up close on a locked-on target, and breaks when used up.'), 1, 1], ['pistol', t('手枪', 'Pistol'), t('夺宝行动用。一匣 6 发，R 换弹。', 'For the heist. Six rounds to a magazine; R reloads.'), 1, 2], ['rounds', t('子弹', 'Rounds'), t('夺宝行动用，手枪的子弹。', 'For the heist: ammunition for the pistol.'), 24, 1],
  ['pliers', t('钳子', 'Pliers'), t('夺宝行动用。带在身上，撬锁快得多。', 'For the heist. Carry them and locks give way much faster.'), 1, 1], ['raidtorch', t('值班手电', 'Duty torch'), t('夺宝行动用。举着它走，像值班的员工。电量约 45 秒，每次出发前充满。', 'For the heist. Hold it up and you look like staff on duty. About 45 seconds of charge, full at every start.'), 1, 1],
] as const) items.set(id, { id, name, text, category: '行动', stack, slots, value: 0, effects: {} });
for (const id of ['coffee', '冰水', '可乐', '腰果', '巧克力'])
  items.set(id, { id, name: id === 'coffee' ? t('咖啡', 'Coffee') : ({ 冰水: t('冰水', 'Iced water'), 可乐: t('可乐', 'Cola'), 腰果: t('腰果', 'Cashews'), 巧克力: t('巧克力', 'Chocolate') } as Record<string, string>)[id], text: t('房间里的茶点', 'A treat from the room'), category: '茶点', stack: 6, slots: 1, value: 0, effects: {} });

// Base offers reflect local abundance and difficulty. About 16–20 common catches per ten minutes.
const base = new Map(Object.entries({
  fry: 3, bluestripe_snapper: 11, powder_blue_tang: 10, butterflyfish: 12, moorish_idol: 16,
  triggerfish: 15, yellowback_fusilier: 14, parrotfish: 19, sweetlips: 20, batfish: 22, trevally: 36,
}));
const sizes = new Map<string, [number, number]>();
for (const s of SPECIES) {
  const id = 'fish.' + s.id, value = s.guarded || (!s.hand && !s.rod) ? 0 : base.get(s.id) ?? 0;
  sizes.set(id, s.size);
  items.set(id, { id, name: s.name, text: value ? t(`${NAMES.shop.zh}收购`, `${NAMES.shop.en} buys these`) : t('只可观赏', 'For looking at only'), category: '渔获', value, stack: 6, slots: 1, effects: {} });
}

/** Categories are ids (saves, style sheet); this is what the player reads. */
const CATEGORIES: Record<string, string> = { 渔具: t('渔具', 'Tackle'), 行装: t('行装', 'Kit'), 房卡: t('房卡', 'Key card'), 工具: t('工具', 'Tool'), 行动: t('行动', 'Heist'), 茶点: t('茶点', 'Refreshment'), 渔获: t('渔获', 'Catch'), 线索: t('线索', 'Clue'), 图鉴: t('图鉴', 'Field guide'), 其他: t('其他', 'Other') };
export const categoryName = (c: string) => CATEGORIES[c] ?? c;

export type ItemDefinition = Pick<Item, 'id' | 'name' | 'text' | 'category' | 'stack' | 'slots'>;

/** Register once at module startup, before loading saves that use custom stack sizes. */
export function defineItem({ id, name, text, category, stack, slots }: ItemDefinition) {
  if (!id.trim() || !name.trim() || !Number.isSafeInteger(stack) || stack < 1 || !Number.isSafeInteger(slots) || slots < (category === '线索' ? 0 : 1))
    throw new Error('Invalid item definition');
  if (items.has(id)) throw new Error('Item already defined: ' + id);
  items.set(id, { id, name, text, category, stack, slots, value: 0, effects: {} });
}

for (const { id, title, text } of clues) defineItem({ id, name: title, text, category: '线索', stack: 1, slots: 0 });
defineItem({ id: NOTES, name: ui('notes'), text: ui('notes.text'), category: '线索', stack: 1, slots: 0 });
items.set('fish.golden', { id: 'fish.golden', name: t('金鳐', 'Golden ray'), category: '图鉴', text: '', stack: 1, slots: 0, value: 0, effects: {} });

// Leave unknown ids unregistered so their owner can still supply a definition.
export function itemFor(id: string): Item {
  return items.get(id) ?? { id, name: id, text: '', category: '其他', stack: 1, slots: 1, value: 0, effects: {} };
}

export interface Lot { id: string; count: number; /** Length of a fish. */ mm?: number; /** Uses left of a knife, or rounds in the magazine of a pistol. */ left?: number }
export function price({ id, mm }: Pick<Lot, 'id' | 'mm'>) {
  const size = sizes.get(id), value = items.get(id)?.value ?? 0;
  if (!size || !value) return 0;
  if (!mm) return value;
  const rank = Math.max(0, Math.min(1, (mm / 1000 - size[0]) / (size[1] - size[0])));
  return Math.round(value * (0.75 + rank * 0.5));
}
