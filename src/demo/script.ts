import type { TIMES } from '../world/settings';
import type { Key } from './curve';
import type { Hud } from './overlay';
import type { Stage } from './stage';
import { t } from '../world/language';

/**
 * The film as data. Coordinates are metres, x east, y up, z south, as in docs/architecture.md; with `house` they lie in the
 * space of that building (front towards +z). Every key is [seconds, ...values].
 */
export type Subject = 'heron' | 'school' | 'buggy' | 'jetski';
type Deeds = 'door' | 'doors' | 'perch' | 'stalk' | 'stab' | 'startle' | 'shoal' | 'buggy' | 'angle' | 'torch' | 'jets' | 'heist' | 'mystery' | 'cry' | 'manta' | 'sound';
/** Something the stage hands do: the name of a method of Stage, then its arguments. */
export type Deed = { [K in Deeds]: [K, ...Parameters<Stage[K]>] }[Deeds];
export interface Caption { from: number; to: number; text: string; /** In large letters on the right, where both shots with a title show the deep sea, with `text` small below it. */ title?: string }

export type Move =
  /** A free camera along a curve, looking at a point that moves along another. */
  | { kind: 'path'; eye: Key[]; look: Key[] }
  /** Around something alive: metres ahead of it, up, and to its right, where it stands at the start or (`along`) wherever it goes. `look` is an offset too. */
  | { kind: 'track'; of: Subject; eye: Key[]; look: Key[]; along?: boolean; /** With `along`: the share of its way that the camera goes with it; 1 when left out. */ share?: number; /** Seconds by which the camera lags. */ soft?: number; /** The same for its height, when it must not hop with what it follows. */ calm?: number; /** Height from which `up` counts, instead of that of the subject. */ ground?: number }
  /** Behind the buggy, on its own track. */
  | { kind: 'road'; back: Key[]; up: Key[]; aim: number }
  /** At the wheel of the buggy: how far the head turns to the left and up, in radians. */
  | { kind: 'seat'; turn: Key[]; tilt: Key[] }
  /** Somebody else moves the body, for example a scene of the raid. `from`: where it stands at first. */
  | { kind: 'own'; from?: [number, number, number] }
  /** The player himself: walks and swims from point to point [x, z, pace 0..1] while he looks where `look` says. `up` as with the keys space and C. */
  | { kind: 'body'; from: [number, number, number]; way: [number, number, number][]; look: Key[]; up?: Key[]; wait?: number };

/** What must be in the picture between two moments, for an automatic test. */
export interface Expect { what: 'people' | 'heron' | 'school' | 'fish' | 'buggy' | 'point' | 'catch' | 'under' | 'torch' | 'jetski'; from: number; to: number; least?: number; within?: number; at?: [number, number, number] }

export interface Shot {
  id: string; name: string; seconds: number;
  /** Time of day; left out = that of the player. Where it changes the screen stays dark a little longer. */
  time?: keyof typeof TIMES;
  /** Opens (above 1) or closes the lens: a film of the night is exposed longer than an eye. 1 when left out. */
  gain?: number;
  house?: string; /** A named place of the outer reef (src/world/reef/slope.ts): x along the wall, y up, z to the open sea. */ reef?: string; move: Move;
  /** Opening angle of the lens from top to bottom, degrees; 50 when left out. */
  lens?: Key[];
  /** Clock of the sea at the start, which decides how the waves stand; clock of the schools of fish. */
  sea: number; tide?: number;
  /** Which people walk about, and how many at the most. */
  seed?: number; walkers?: number;
  /** Before the shot, in the dark; and during it. */
  cast?: Deed[]; cues?: { at: number; do: Deed }[];
  words: Caption[];
  /** What the interface of a mode shows. */ hud?: Hud[];
  /** Follows the shot before it without any darkness. */ cut?: boolean;
  /** What one hears, for the shot list; all of it comes from the game itself. */
  sound: string;
  expect: Expect[];
}

export const SHOTS: Shot[] = [
  // ---------------------------------------------------------------- noon
  {
    id: 'island', name: '全岛与礁盘', seconds: 12, time: 'noon', sea: 40, walkers: 0, lens: [[0, 44], [6, 46], [12, 52]],
    move: { kind: 'path', eye: [[0, -640, 300, 470], [4, -600, 215, 415], [8, -545, 78, 295], [12, -463, 9, 204]], look: [[0, -60, 0, 10], [4, -110, 0, 30], [8, -290, 0, 110], [12, -345, 2, 160]] },
    words: [{ from: 1.2, to: 5.4, title: t('海上度假村', 'Overwater'), text: t('灵感来自马尔代夫', 'Inspired by the Maldives') }, { from: 7, to: 11, text: t('浅的是沙，深的是海，礁石在中间画线', 'Pale is sand, deep is sea, and the reef draws the line') }],
    sound: '高空的风声，越往下海浪越清楚', expect: [{ what: 'point', from: 0, to: 8.6, at: [60, 5, 0] }, { what: 'point', from: 8.8, to: 12, at: [-355.7, 4, 167.7] }],
  },
  {
    id: 'arrival', name: '靠岸', seconds: 7, time: 'noon', sea: 80, seed: 3, lens: [[0, 52]],
    move: { kind: 'path', eye: [[0, 206, 2.4, 88], [3, 200, 3.3, 74.5], [7, 191.6, 3.3, 54.5]], look: [[0, 192, 3.2, 60], [3, 189, 3.7, 45], [7, 181, 4.6, 14]] },
    words: [{ from: 1, to: 5.9, text: t('快艇熄了火，往前走，就是岛了', 'The engine stops. Walk on: this is the island') }],
    sound: '木桩下的水声，海浪，岸上的鸟叫', expect: [{ what: 'point', from: 0, to: 6, at: [188, 3, 40], within: 1 }],
  },
  {
    id: 'hollows', name: '沙窝里的水', seconds: 5, time: 'noon', sea: 120.4, walkers: 0, lens: [[0, 44]],
    move: { kind: 'path', eye: [[0, 91, 1.25, -9], [5, 91.7, 1.05, -9.5]], look: [[0, 99, 0.3, -17.6], [5, 99.4, 0.2, -17.2]] },
    words: [{ from: 0.9, to: 4.4, text: t('浪走到躺椅脚下，把沙窝一个一个灌满', 'The waves reach the loungers and fill every hollow') }],
    sound: '浪退时的嘶声', expect: [{ what: 'point', from: 0, to: 5, at: [94.5, 0.5, -13.1] }],
  },
  {
    id: 'heron', name: '苍鹭', seconds: 6.6, time: 'noon', sea: 140, walkers: 0, lens: [[0, 29], [2.6, 29], [4, 32], [6.6, 32]],
    // seen from the beach against the open sea: a stab, and it takes off across the picture; the camera runs along beside it
    cast: [['perch', 114, -34, -2.7]],
    cues: [{ at: 0.3, do: ['stab'] }, { at: 2.2, do: ['startle', 0.2, 0.5] }],
    move: { kind: 'track', of: 'heron', along: true, share: 0.85, soft: 0.3, eye: [[0, 0.8, 1.75, -5.8], [2.2, 0.6, 1.6, -5.6], [8.5, 0.2, 1, -6.2]], look: [[0, 0.5, 0.62, 0], [2, 0.4, 0.62, 0], [3.5, 0.5, 0.5, 0], [8.5, 1, 0.3, 0]] },
    words: [{ from: 2.6, to: 6, text: t('岛上的老住户，说走就走', 'An old resident, off without a word') }],
    sound: '水边的细浪；起飞时一声粗哑的叫，翅膀扑动', expect: [{ what: 'heron', from: 0.5, to: 6.2 }],
  },
  {
    id: 'follow', name: '远处的电瓶车', seconds: 6.5, time: 'noon', sea: 245, walkers: 0, lens: [[0, 31]],
    // the camera stands over the lagoon and only turns; the buggy crosses the picture
    cast: [['buggy', [-62, 88], [-240, 111], false, 8]],
    move: { kind: 'track', of: 'buggy', soft: 0.5, eye: [[0, 22, 4, -46]], look: [[0, 0, 1.4, 0]] },
    words: [{ from: 0.9, to: 5.6, text: t('穿出林子，路就到了海上', 'Out of the trees, the road runs onto the sea') }],
    sound: '海浪，远处轻轻的电机声', expect: [{ what: 'buggy', from: 0, to: 6.5 }],
  },
  {
    id: 'door', name: '推门', seconds: 8.5, time: 'noon', sea: 260, walkers: 0, house: 'wv_309', lens: [[0, 56], [6, 60]],
    cast: [['doors', 'wv_309', ['bed-fold', 'bath-fold', 'bathroom', 'bedroom']]],
    cues: [{ at: 0.2, do: ['door', 'wv_309', 'entry', true] }],
    move: { kind: 'body', from: [0, 1.75, -7.5], wait: 1.1, way: [[0, -5.4, 0.62], [0, -3.7, 0.55]], look: [[0, 0, 3.25, 0], [2.4, 0, 3, 0], [4.4, 0, 0.7, -1.7], [6, 0.05, 0, -2], [8.5, 0, 0.3, -1.7]] },
    words: [{ from: 0.8, to: 3.6, text: t('推开门，海已经在屋子里了', 'Open the door and the sea is already indoors') }, { from: 4.6, to: 7.8, text: t('低头，鱼从脚下游过去', 'Look down: fish pass under your feet') }],
    sound: '木板上的脚步，开门声，玻璃下的水声', expect: [{ what: 'fish', from: 5.6, to: 8, least: 3, within: 8 }],
  },
  // ---------------------------------------------------------------- lunch: hard cuts
  {
    id: 'sushi', name: '冷菜台', seconds: 3, time: 'noon', sea: 180, seed: 7, walkers: 0, house: 'main_hall', lens: [[0, 40]],
    move: { kind: 'path', eye: [[0, -9.9, 1.62, -8.35], [3, -8.7, 1.62, -8.3]], look: [[0, -9.65, 1.1, -9.8], [3, -8.8, 1.1, -9.8]] },
    words: [{ from: 0.6, to: 2.9, text: t('饿了就来', 'Hungry? Come in') }], sound: '屋檐下变轻的海浪，餐厅里的脚步', expect: [],
  },
  {
    id: 'carvery', name: '切肉台', seconds: 2.6, time: 'noon', sea: 183, seed: 7, walkers: 0, cut: true, house: 'main_hall', lens: [[0, 38]],
    move: { kind: 'path', eye: [[0, 2.4, 1.6, -8.3], [2.6, 3.9, 1.6, -8.3]], look: [[0, 3.4, 1.1, -9.8], [2.6, 4.15, 1.1, -9.8]] },
    words: [], sound: '同上', expect: [],
  },
  {
    id: 'cook', name: '厨师', seconds: 2.8, time: 'noon', sea: 186, seed: 7, walkers: 0, cut: true, house: 'main_hall', lens: [[0, 26]], // his hands
    move: { kind: 'path', eye: [[0, -3.4, 1.7, -8.7], [2.8, -3.65, 1.69, -8.65]], look: [[0, -4.12, 1.2, -10.5], [2.8, -4.15, 1.2, -10.5]] },
    words: [{ from: 0.2, to: 2.6, text: t('热的一直有', 'There is always something hot') }], sound: '同上', expect: [],
  },
  {
    id: 'bar', name: '吧台', seconds: 3.2, time: 'noon', sea: 189, seed: 7, walkers: 0, cut: true, lens: [[0, 40]],
    move: { kind: 'path', eye: [[0, 164.4, 3.3, 41.2], [3.2, 163.3, 3.25, 41.4]], look: [[0, 160.7, 2.4, 34.5], [3.2, 160.4, 2.4, 34.5]] },
    words: [], sound: '屋檐下的轻声海浪', expect: [{ what: 'people', from: 0.4, to: 3, least: 2, within: 16 }],
  },
  {
    id: 'beachbar', name: '沙滩酒吧', seconds: 3.6, time: 'noon', sea: 192, seed: 7, walkers: 0, cut: true, lens: [[0, 33]],
    move: { kind: 'path', eye: [[0, 147.8, 2.1, -21.5], [3.6, 149.4, 2, -22.8]], look: [[0, 156.8, 2.6, -31.4], [3.6, 156.8, 2.5, -31.4]] },
    words: [{ from: 0.4, to: 3, text: t('也可以什么都不做', 'Or do nothing at all') }], sound: '棕榈叶，远处的浪', expect: [{ what: 'people', from: 0.4, to: 3, least: 1, within: 18 }],
  },
  // ---------------------------------------------------------------- under water
  {
    id: 'dive', name: '下海', seconds: 8, time: 'noon', sea: 280, tide: 60, walkers: 0, house: 'wv_309', lens: [[0, 60]],
    move: { kind: 'body', from: [2.4, 1.75, 5.86], way: [[4.6, 5.86, 0.75], [5.4, 8.4, 0.9], [6.2, 10.4, 0.7], [9.6, 14.6, 0.85]], up: [[0, 0], [3.4, 0], [4.1, -1], [6, -0.8], [8, -0.3]], look: [[0, 11, 0.6, 11], [2, 9, 0, 13], [4, 8.6, -0.9, 13.4], [5.8, 9.6, -1, 14.6], [8, 14, -0.9, 20]] },
    words: [{ from: 0.8, to: 3.4, text: t('露台的楼梯，直接走进海里', 'The stairs off the deck walk straight into the sea') }],
    sound: '踩木梯，入水声；没入水下后变闷，只剩气泡', expect: [{ what: 'under', from: 5.8, to: 8 }],
  },
  {
    id: 'school', name: '鱼群', seconds: 5.5, time: 'noon', sea: 300, tide: 100, walkers: 0, lens: [[0, 58]],
    cast: [['shoal', 'yellowback_fusilier', -314, -54, 0.62]],
    move: { kind: 'track', of: 'school', along: true, soft: 0.45, eye: [[0, 4.1, 0.97, -1.4], [2.2, 1.7, 0.9, -1.7], [5.5, -1.6, 0.7, -2.2]], look: [[0, 0, 0.1, 1.9], [2, 0, 0, 0.9], [5.5, 0.6, 0, 0]] },
    words: [{ from: 0.8, to: 4.8, text: t('别动，等它们自己过来', 'Keep still and let them come to you') }],
    sound: '水下的低鸣和气泡', expect: [{ what: 'school', from: 0.5, to: 5, within: 16 }],
  },
  {
    // from below: its white belly. The gold on its back is never near.
    id: 'manta', name: '金鳐', seconds: 4.8, time: 'noon', sea: 300, walkers: 0, lens: [[0, 62]],
    cast: [['manta', [[0, -302.5, -5.9, -61], [2, -308.5, -5.5, -59.6], [4, -314.5, -5.4, -59], [6, -320.5, -5.4, -59]], 1]],
    move: { kind: 'path', eye: [[0, -311, -9.6, -57.6], [4.8, -312.5, -9.4, -57.4]], look: [[0, -305, -5.7, -60.5], [2.4, -311, -5.2, -59.3], [4.8, -318, -5.2, -59]] },
    words: [{ from: 0.7, to: 4.2, text: t('头顶忽然暗了一下', 'Overhead, the light goes for a moment') }],
    sound: '水下的低鸣', expect: [{ what: 'under', from: 0, to: 4.8 }],
  },
  {
    id: 'jets', name: '追浪', seconds: 7.5, time: 'noon', sea: 430, walkers: 0, lens: [[0, 38], [7.5, 42]],
    // on the course of the race in the open sea: from beside the bow to behind the stern
    cast: [['jets', 10, 2]],
    move: { kind: 'track', of: 'jetski', along: true, soft: 0.3, calm: 1.1, eye: [[0, 6.5, 2.1, 7.6], [3.4, 0.5, 2.2, 8.4], [7.5, -8.5, 2.5, 6.6]], look: [[0, 0.2, 0.75, 0], [3.4, 0.8, 0.8, 0], [7.5, 2.5, 0.9, 0]] },
    words: [{ from: 1.2, to: 6.2, text: t('礁石外面，浪一道接着一道', 'Beyond the reef, wave after wave') }],
    sound: '摩托艇的引擎声，浪花打在艇上', expect: [{ what: 'jetski', from: 0, to: 7.5 }],
  },
  // ---------------------------------------------------------------- one sunset
  {
    id: 'sundown', name: '日落', seconds: 7.5, time: 'sunset', sea: 420, seed: 26, lens: [[0, 46], [7.5, 42]],
    move: { kind: 'path', eye: [[0, -188.5, 3.1, 122.8], [7.5, -200.5, 2.4, 123.2]], look: [[0, -255, 8.4, 143.5], [7.5, -266, 8.6, 145.5]] },
    words: [{ from: 1.4, to: 6.2, text: t('太阳往水屋后面走，谁也没有催它', 'The sun goes down behind the villas, in no hurry') }],
    sound: '栈桥下的水声，海浪', expect: [{ what: 'point', from: 0, to: 7.5, at: [-224.2, 5, 131.6] }],
  },
  // ---------------------------------------------------------------- dusk, the blue hour
  {
    id: 'lamps', name: '栈桥上灯', seconds: 6, time: 'dusk', gain: 1.25, sea: 480, seed: 26, lens: [[0, 48]],
    move: { kind: 'path', eye: [[0, -254, 3.3, 105], [6, -266, 3.2, 101.2]], look: [[0, -300, 2.4, 95], [6, -315, 2.5, 93]] },
    words: [{ from: 1.2, to: 5.2, text: t('灯一盏一盏亮了', 'One by one, the lamps come on') }],
    sound: '木桩之间的水声', expect: [{ what: 'point', from: 0, to: 6, at: [-330, 2.4, 92.4] }],
  },
  {
    id: 'sea_lantern', name: '水上餐厅', seconds: 5, time: 'dusk', gain: 1.2, sea: 500, house: 'sea_lantern', lens: [[0, 46]],
    move: { kind: 'path', eye: [[0, -24, 2.6, 25], [5, -18, 3, 25.4]], look: [[0, 2, 2.6, 0], [5, 2.5, 2.6, 0]] },
    words: [{ from: 0.8, to: 4.3, text: t('水上那间餐厅，像一只灯笼', 'The restaurant over the water, like a lantern') }],
    sound: '海浪', expect: [{ what: 'point', from: 0, to: 5, at: [-61.5, 3, 109] }],
  },
  // ---------------------------------------------------------------- night
  {
    id: 'palms', name: '灯下的椰树', seconds: 5, time: 'night', gain: 2, sea: 540, seed: 4, lens: [[0, 54]],
    move: { kind: 'path', eye: [[0, 145.4, 1.95, -20.8], [5, 148.6, 1.83, -22.1]], look: [[0, 160.5, 6.2, -31.5], [5, 160.5, 4.2, -31.5]] },
    words: [{ from: 1.2, to: 4.3, text: t('有人还不想回去', 'Some are not ready to turn in') }],
    sound: '棕榈叶沙沙响，夜里的虫鸣', expect: [{ what: 'people', from: 2, to: 4.5, least: 1, within: 22 }],
  },
  {
    id: 'glow', name: '夜里的水屋', seconds: 6, time: 'night', gain: 2.3, sea: 520, walkers: 0, house: 'wv_309', lens: [[0, 50]],
    move: { kind: 'path', eye: [[0, 5.5, 4.2, 12.5], [6, 1.6, 3.9, 9.9]], look: [[0, -3, 1.9, 4], [6, -4.3, 2.1, 3.6]] },
    words: [{ from: 1.5, to: 5.2, text: t('夜深了，岛上还有灯亮着', 'Late at night, a light still burns') }],
    sound: '桩柱间的水声', expect: [{ what: 'point', from: 0, to: 6, at: [-355.7, 3, 167.7], within: 1 }],
  },
  // ---------------------------------------------------------------- the race
  {
    // on the course of the race, straight at the low sun and over the first ramp
    id: 'leap', name: '飞越跳台', seconds: 5.6, time: 'sunset', gain: 1.1, sea: 640, walkers: 0, lens: [[0, 52]],
    cast: [['jets', 20, 5, true]],
    move: { kind: 'track', of: 'jetski', along: true, soft: 0.22, calm: 0.5, eye: [[0, -7.5, 1.5, 2.4], [2.6, -4.5, 1.2, 4.6], [5.6, 4, 1.1, 7]], look: [[0, 6, 1, 0], [2.6, 1.5, 0.9, 0], [5.6, -0.5, 0.7, 0]] },
    words: [], sound: '五艘艇的引擎声，腾空时一静，再砸回水面', expect: [{ what: 'jetski', from: 0, to: 5.6 }],
  },
  {
    id: 'bend', name: '压弯', seconds: 4.6, time: 'sunset', gain: 1.1, sea: 652, walkers: 0, cut: true, lens: [[0, 46]],
    cast: [['jets', 200, 5, true]],
    move: { kind: 'track', of: 'jetski', along: true, soft: 0.25, calm: 0.28, eye: [[0, 10, 1.5, 5.4], [4.6, 7, 1.7, 8.2]], look: [[0, -1.5, 0.3, 0], [4.6, -1, 0.2, 0]] },
    words: [], sound: '引擎声，水墙打在艇上', expect: [{ what: 'jetski', from: 0, to: 4.6 }],
  },
  // ---------------------------------------------------------------- the raid: hard cuts, nothing but the lock and the light
  {
    id: 'lane', name: '夺宝行动：屋后的小路', seconds: 3.8, time: 'night', gain: 2.2, sea: 540, walkers: 0, lens: [[0, 50], [3.8, 47]],
    cast: [['heist', { men: [{ path: [[0, 99.37, 31.75], [1, 98.19, 32.3], [2, 97.01, 32.85], [3, 95.83, 33.4], [4, 94.65, 33.94], [5, 93.47, 34.47]] }, { path: [[0, 84.33, 38.53], [1, 85.57, 38], [2, 86.8, 37.45], [3, 88.03, 36.9], [4, 89.27, 36.35], [5, 90.5, 35.8]] }] }]],
    move: { kind: 'path', eye: [[0, 101, 6.5, 24.5], [3.8, 100, 6.4, 25]], look: [[0, 88, 1.2, 37.5], [3.8, 87.4, 1.2, 37.6]] },
    words: [], hud: [{ kind: 'mode', from: 0.9, to: 3.6, title: t('夺宝行动', 'The Heist'), text: t('别被光照到', 'Stay out of the light') }],
    sound: '虫鸣，远处的脚步', expect: [],
  },
  {
    id: 'lock1', name: '撬锁', seconds: 2.6, time: 'night', gain: 2, sea: 544, walkers: 0, cut: true, lens: [[0, 45], [2.6, 42]],
    cast: [['heist', { pick: { door: 'bs_156_155', progress: [[0, 0.04], [2.6, 0.42]] } }]],
    move: { kind: 'own', from: [105.9, 1.63, 23.8] },
    words: [], hud: [{ kind: 'ring', from: 0, to: 2.6, progress: [[0, 0.04], [2.6, 0.42]], text: t('正在撬锁', 'Picking the lock'), y: 150 }],
    sound: '铁丝在锁芯里拨动', expect: [],
  },
  {
    id: 'patrol', name: '巡逻的光', seconds: 2.4, time: 'night', gain: 2, sea: 547, walkers: 0, cut: true, lens: [[0, 44]],
    cast: [['heist', { men: [{ path: [[0, 103.44, 29.84], [1, 102.09, 30.48], [2, 100.73, 31.11], [3, 99.37, 31.75]] }] }]],
    move: { kind: 'path', eye: [[0, 87.6, 1.95, 37.6], [2.4, 87.3, 1.9, 37.7]], look: [[0, 96, 2.4, 33.8]] },
    words: [], sound: '沙路上的脚步越来越近', expect: [],
  },
  {
    id: 'lock2', name: '再撬一点', seconds: 2, time: 'night', gain: 2, sea: 550, walkers: 0, cut: true, lens: [[0, 34], [2, 30]],
    cast: [['heist', { pick: { door: 'bs_156_155', progress: [[0, 0.46], [2, 0.78]] }, tension: [[0, 0.3]] }]],
    move: { kind: 'own', from: [105.9, 1.63, 23.8] },
    words: [], hud: [{ kind: 'ring', from: 0, to: 2, progress: [[0, 0.46], [2, 0.78]], text: t('正在撬锁', 'Picking the lock'), y: 190 }],
    sound: '铁丝声，心跳起来了', expect: [],
  },
  {
    id: 'seen', name: '被发现', seconds: 2.6, time: 'night', gain: 2, sea: 553, walkers: 0, cut: true, lens: [[0, 38], [2.6, 35]],
    cast: [['heist', { men: [{ path: [[0, 95.2, 33.9], [1, 94.4, 34.3], [1.5, 93.6, 34.6], [2.6, 91.2, 35.7]], alarm: [[0, 0], [0.5, 1], [1.1, 2]], run: true }], tension: [[0, 0.3], [1.1, 1]] }]],
    cues: [{ at: 0.9, do: ['cry', 'shout', 0] }],
    move: { kind: 'path', eye: [[0, 86.4, 1.9, 37.6]], look: [[0, 93, 2.4, 34.8]] },
    words: [], hud: [{ kind: 'say', from: 0.9, to: 2.6, who: t('员工', 'Staff'), text: t('站住！别跑！', 'Stop! Don’t run!') }, { kind: 'hunt', from: 1.1, to: 2.7 }],
    sound: '一声喊，跑步声', expect: [],
  },
  {
    id: 'run', name: '跑', seconds: 2.8, time: 'night', gain: 2, sea: 556, walkers: 0, cut: true, lens: [[0, 64]],
    cast: [['heist', { men: [{ path: [[0, 101.18, 30.9], [1, 98.19, 32.3], [2, 95.2, 33.69], [3, 92.19, 35.04], [4, 89.17, 36.39], [5, 86.16, 37.73]], alarm: [[0, 2]], run: true }, { path: [[0, 103.44, 30.64], [1, 100.45, 32.04], [2, 97.46, 33.44], [3, 94.47, 34.82], [4, 91.46, 36.17], [5, 88.44, 37.52]], alarm: [[0, 2]], run: true }], tension: [[0, 1]] }]],
    move: { kind: 'body', from: [97, 1.7, 33], way: [[85.2, 38.2, 1.9], [66, 47, 1.9]], look: [[0, 85, 2.4, 38.2], [4, 68, 2.6, 45]] },
    words: [], hud: [{ kind: 'hunt', from: -1, to: 2.9 }],
    sound: '自己的脚步和身后的脚步，心跳', expect: [],
  },
  {
    id: 'hide', name: '躲到墙后', seconds: 3.4, time: 'night', gain: 2, sea: 559, walkers: 0, cut: true, lens: [[0, 62]],
    cast: [['heist', { men: [{ path: [[0, 102.54, 30.27], [1, 101.09, 30.94], [2, 99.64, 31.62], [3, 98.19, 32.3], [4, 96.74, 32.98], [5, 95.29, 33.65]] }], tension: [[0, 0.7]] }]],
    move: { kind: 'body', from: [89.2, 1.6, 35.4], way: [[86.2, 33.1, 1.1]], look: [[0, 97, 2.4, 33.4], [1.2, 95, 2.2, 34.5], [2.4, 88, 2, 38.6], [3.4, 86, 2, 39]] },
    words: [], sound: '几步急跑，然后屏住呼吸', expect: [],
  },
  {
    id: 'sweep', name: '光从墙角扫过', seconds: 2.8, time: 'night', gain: 2.2, sea: 562, walkers: 0, cut: true, lens: [[0, 58], [2.8, 54]],
    cast: [['heist', { men: [{ path: [[0, 100.73, 31.11], [1, 99, 31.92], [2, 97.28, 32.72], [3, 95.56, 33.53], [4, 93.83, 34.31], [5, 92.1, 35.08]] }], tension: [[0, 0.4], [1.9, 0]] }]],
    move: { kind: 'body', from: [86.25, 1.66, 32.75], way: [], look: [[0, 86.7, 2.2, 38], [2.8, 86.3, 2.2, 38]] },
    words: [], sound: '脚步从面前经过', expect: [],
  },
  {
    id: 'lock3', name: '锁开了', seconds: 2, time: 'night', gain: 2, sea: 565, walkers: 0, cut: true, lens: [[0, 41], [2, 38]],
    cast: [['heist', { pick: { door: 'bs_156_155', progress: [[0, 0.8], [1.15, 1], [2, 1]] } }]],
    cues: [{ at: 1.15, do: ['cry', 'unlock'] }],
    move: { kind: 'own', from: [105.9, 1.63, 23.8] },
    words: [], hud: [{ kind: 'ring', from: 0, to: 1.5, progress: [[0, 0.8], [1.15, 1], [2, 1]], text: '', y: 150 }, { kind: 'note', from: 1.15, to: 2.1, text: t('锁开了', 'Unlocked') }],
    sound: '咔哒一声', expect: [],
  },
  {
    // seen from inside a water villa, whose door can really be shut
    id: 'shut', name: '门关上', seconds: 2.4, time: 'night', gain: 2, sea: 568, walkers: 0, cut: true, house: 'wv_309', lens: [[0, 50]],
    cast: [['doors', 'wv_309', ['entry']], ['heist', { men: [{path: [[0, -357.23, 154.79], [3, -356.78, 159.17]], alarm: [[0, 2]], run: true}], tension: [[0, 0.8], [1.3, 0]] }]],
    cues: [{ at: 0.35, do: ['door', 'wv_309', 'entry', false] }],
    move: { kind: 'path', eye: [[0, 0.1, 3.35, -2.6]], look: [[0, 0, 3.05, -7]] },
    words: [], sound: '门合上，外面的声音一下子远了', expect: [],
  },
  {
    id: 'chest', name: '开箱', seconds: 4, time: 'night', gain: 1.3, sea: 570, walkers: 0, cut: true, lens: [[0, 50], [2, 48], [4, 40]],
    cast: [['heist', { chest: { door: 'bs_160_159', plan: { kind: 'suite', mirrored: false, spots: [2] }, at: 0.55, away: 0.75 } }]],
    move: { kind: 'own' },
    words: [], hud: [{ kind: 'gain', from: 2, to: 4.1, text: t('贝币', 'Cowries'), count: '+186' }],
    sound: '箱盖吱呀一声，硬币轻响', expect: [],
  },
  // ---------------------------------------------------------------- the hidden story: quiet, nobody's face, and nothing given away
  {
    id: 'far', name: '早点上岸：尽头的屋子', seconds: 3.4, time: 'night', gain: 2, sea: 600, walkers: 0, lens: [[0, 36]],
    cast: [['mystery', { lamp: true }]],
    move: { kind: 'path', eye: [[0, -513, 1.8, 215], [3.4, -514.5, 1.8, 213]], look: [[0, -543.5, 4.4, 190.8]] },
    words: [], hud: [{ kind: 'mode', from: 0.6, to: 3.3, title: t('早点上岸', 'Come Ashore Early'), text: t('岛上还藏着一个故事', 'There is a story hidden on the island') }],
    sound: '桩柱间的水声，虫鸣', expect: [],
  },
  {
    id: 'letter', name: '漂流瓶里的信', seconds: 3.6, time: 'night', gain: 1.9, sea: 604, walkers: 0, cut: true, lens: [[0, 36]],
    cast: [['mystery', { letter: { at: [-263, 102.4], turn: 0.6, text: t('梁先生：\n有两个人打您那块表的主意。\n他们要趁您潜水，在水底下动手。', 'Mr Leong,\nTwo people have their eye on your watch.\nThey mean to do it while you are diving.') } }]],
    move: { kind: 'path', eye: [[0, -262.727, 2.3, 102.71], [3.6, -262.809, 2.11, 102.609]], look: [[0, -263.005, 1.73, 102.428], [3.6, -262.964, 1.72, 102.418]] },
    words: [], sound: '木板下的水声', expect: [],
  },
  {
    id: 'board', name: '无事故牌', seconds: 2.2, time: 'night', gain: 1.7, sea: 608, walkers: 0, cut: true, house: 'watersports', lens: [[0, 31], [2.2, 29]],
    cast: [['mystery', {}]],
    move: { kind: 'path', eye: [[0, -1.95, 1.62, -4.4], [2.2, -2, 1.66, -4.3]], look: [[0, -2.35, 1.86, -2.5]] },
    words: [], sound: '海浪', expect: [],
  },
  {
    id: 'ibu', name: '伊布', seconds: 2.8, time: 'night', gain: 1.9, sea: 611, walkers: 0, cut: true, lens: [[0, 30]],
    cast: [['mystery', { person: ['ibu', 'beach_bar'] }]],
    move: { kind: 'path', eye: [[0, 161.5, 2.75, -33.6], [2.8, 161.3, 2.75, -33.7]], look: [[0, 158.8, 2.62, -32.3]] },
    words: [], hud: [{ kind: 'say', from: 0.3, to: 2.7, who: t('伊布', 'Ibbe'), text: t('下去两个人，上来一个。', 'Two went down, one came up.') }],
    sound: '海浪，吧台的轻响', expect: [],
  },
  {
    id: 'desk', name: '空着的 316', seconds: 3, time: 'night', gain: 2, sea: 614, walkers: 0, cut: true, house: 'wv_316', lens: [[0, 54], [3, 48]],
    cast: [['mystery', { empty: true, light: true }]],
    move: { kind: 'path', eye: [[0, 0.24, 3.05, 0.36], [3, -0.02, 3, 0.37]], look: [[0, 0.2, 2.47, 0.82], [3, -0.02, 2.47, 0.83]] },
    words: [], sound: '屋里很静，只有水声', expect: [],
  },
  {
    id: 'watchman', name: '岔口的巡夜', seconds: 2.2, time: 'night', gain: 2, sea: 617, walkers: 0, cut: true, lens: [[0, 40]],
    cast: [['mystery', { guards: true }]],
    move: { kind: 'path', eye: [[0, -491, 0.8, 148.5], [2.2, -491.6, 0.78, 148.2]], look: [[0, -498, 3.1, 145]] },
    words: [], sound: '木桩间的水声', expect: [],
  },
  {
    id: 'swim', name: '水下的绿光', seconds: 3.6, time: 'night', gain: 2.1, sea: 612, walkers: 0, cut: true, lens: [[0, 40]],
    cast: [['mystery', { lamp: true }]],
    move: { kind: 'path', eye: [[0, -526, 0.3, 216], [3.6, -528, 0.27, 212]], look: [[0, -538.5, -0.1, 193]] },
    words: [], sound: '划水声，贴着耳朵的浪', expect: [],
  },
  {
    id: 'tea', name: '两杯茶', seconds: 3, time: 'night', gain: 1.9, sea: 606, walkers: 0, cut: true, house: 'wv_404', lens: [[0, 30], [3, 27]],
    // a chair stands beside the table; the picture ends before anybody could be seen
    cast: [['mystery', { lamp: true }]],
    move: { kind: 'path', eye: [[0, 0.06, 2.93, 4.12], [3, -0.02, 2.88, 4.2]], look: [[0, 0.02, 2.4, 5.4]] },
    words: [], sound: '露台下的水声', expect: [],
  },
  // ---------------------------------------------------------------- noon again, straight up
  {
    id: 'end', name: '拉升', seconds: 8.5, time: 'noon', sea: 390, walkers: 0, cut: true, lens: [[0, 54]],
    move: { kind: 'path', eye: [[0, -366, 12, 121], [2, -364, 70, 122], [6.4, -353, 400, 172], [8.5, -351, 450, 180]], look: [[0, -365.2, 2, 120.6], [2, -355, 0, 119], [6.4, -321, 0, 161], [8.5, -314, 0, 166]] },
    words: [{ from: 4.2, to: 7.6, title: t('海上度假村', 'Overwater'), text: t('灵感来自马尔代夫', 'Inspired by the Maldives') }],
    sound: '海浪渐远，风声', expect: [{ what: 'point', from: 0.5, to: 8.5, at: [-364, 2, 121] }],
  },
];
