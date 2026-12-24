import type { Vector3 } from 'three/webgpu';
import type { Game } from '../game';
import { capture } from './choice';
import { keys } from './keys';
import { NAMES } from '../../world/names';
import { t } from '../../world/language';

export interface GuidePage {
  text: string;
  /** A HUD selector or a live position in the world. */
  target?: string | Vector3;
  /** Show the control at its usual HUD position when it isn't currently available. */
  sample?: string;
  place?: 'focus' | 'controls' | 'meter' | 'race' | 'notices' | 'belt' | 'compass';
}
const book: Record<string, { title: string; pages: GuidePage[] }> = {
  island: { title: t('初到度假村', 'First steps'), pages: [
    { text: t('移动鼠标环顾四周。用 WASD 走动，按住 Shift 跑步。', 'Move the mouse to look around. Walk with WASD, hold Shift to run.'), sample: t('WASD 走动　Shift 跑步', 'WASD walk\u2003Shift run'), place: 'controls' },
    { text: t('靠近人或物，朝它看。准星旁出现提示时按 E 互动。', 'Go up to a person or thing and look at it. When a prompt appears by the crosshair, press E.'), target: '.use', sample: t('E 互动', 'E interact') },
    { text: t('新物品和新物种会在这里出现。按 B 看背包，按 J 翻图鉴。', 'New things and new species appear here. Press B for your bag, J for the field guide.'), target: '.notices button', sample: t('B 背包　J 图鉴', 'B bag\u2003J field guide'), place: 'notices' },
    { text: t('按 T 换个时段。天黑后按 V 拿出手电，左键开关。', 'Press T to change the time of day. After dark, press V for the torch; Left click switches it.'), sample: t('T 换时段　V 手电筒', 'T time of day\u2003V torch'), place: 'controls' },
    { text: t('按住 Q 重看当前操作，按 Esc 打开菜单。想飞起来看岛，去“设置 · 开挂”。', 'Hold Q to see the controls again, press Esc for the menu. To fly over the island, see ‘Settings · Cheats’.'), sample: t('Q 操作提示　Esc 菜单', 'Q controls\u2003Esc menu'), place: 'controls' },
    { text: t('不知道去哪玩，按 Esc，在“新手指引”里看“岛上玩什么”。', 'Not sure where to start? Press Esc and open ‘Things to do’ under ‘How to play’.'), sample: t('Esc 新手指引', 'Esc how to play'), place: 'controls' },
  ] },
  play: { title: t('岛上玩什么', 'Things to do'), pages: [
    { text: t('钓鱼：去码头或水屋栈桥，按提示拿起鱼竿。渔获能卖钱，普通的一条十几枚贝币。', 'Fishing: pick up a rod on the pier or a villa jetty. Your catch sells; a common fish fetches a dozen cowries or so.'), sample: t('钓鱼　抓鱼', 'Fishing\u2003catching by hand') },
    { text: t(`买卖：去潜水中心旁边的${NAMES.shop.zh}找周蔓。卖掉渔获，买更好的鱼竿、大背包和水屋房卡。`, `Trading: see Zhou Man at ${NAMES.shop.en}, beside the dive centre. Sell your catch; buy better rods, a bigger bag and a villa key card.`), sample: t('E 交谈', 'E talk') },
    { text: t('住进海屋：309 号水屋平时锁着。一日卡 40 贝币，睡一觉或玩 45 分钟后到期。永久卡 900 贝币。', 'Staying over the sea: Water Villa 309 is normally locked. A day pass is 40 cowries and ends when you sleep or after 45 minutes of play. A permanent pass is 900.'), sample: t('E 查看水屋门锁', 'E check the villa door') },
    { text: t('房卡买好就生效，直接去开 309 的门。叫电瓶车到“水屋栈桥 · 南”，下车就是。沙屋不用解锁，推门就进。', 'The card works as soon as you buy it: just open the door of 309. Call a buggy to ‘Water Villas South’ and you are there. Beach villas need no key; push the door and walk in.'), sample: t('E 打开房门', 'E open the door') },
    { text: t(`水上摩托：去沙滩上的${NAMES.watersports.zh}，可以比赛，也可以自由骑行。`, `Jet skis: go to ${NAMES.watersports.en} Water Sports on the beach, to race or to ride as you please.`), sample: t('E 骑水上摩托', 'E ride a jet ski') },
    { text: t('夺宝行动：在大堂前台或起始页出发。夜里撬门找箱子，十分钟内带回前台，贝币就归你。', 'The Heist: set off from the lobby desk or the title screen. Force doors by night, find the chests, and get back to reception within ten minutes to keep the cowries.'), sample: t('E 夺宝行动', 'E the heist') },
    { text: t('坐下歇歇：躺椅、餐椅和吧台凳都能坐。坐在吧台边可以点酒。', 'Take a seat: loungers, dining chairs and bar stools are all yours. At a bar you can order a drink.'), sample: t('E 坐下', 'E sit down') },
    { text: t('岛上还藏着一个故事。去到达码头东边的沙滩，等一只金色的鳐鱼游过来。找到的线索按 B 看。', 'There is also a story hidden on the island. Go to the beach east of the arrival jetty and wait for a golden ray. Press B to read the clues you find.'), sample: t('B 线索', 'B clues') },
  ] },
  villa: { title: t('海屋怎么解锁', 'Unlocking a villa'), pages: [
    { text: t(`309 号水屋要有房卡才能进。房卡在${NAMES.shop.zh}买，就是潜水中心旁边的纪念品店。`, `You need a key card for Water Villa 309. Buy one at ${NAMES.shop.en}, the souvenir shop beside the dive centre.`), sample: t('E 查看水屋门锁', 'E check the villa door') },
    { text: t('一日卡 40 贝币，睡一觉或玩 45 分钟后到期。永久卡 900 贝币，一直有效。买好直接来开门。', 'A day pass is 40 cowries and ends when you sleep or after 45 minutes of play. A permanent pass is 900 and never expires. Buy it and come straight to the door.'), sample: t('一日卡　永久卡', 'Day pass\u2003permanent pass') },
    { text: t('贝币不够就去钓鱼，三四条普通的鱼就能换一张一日卡。沙屋不用房卡，可以随便进。', 'Short of cowries? Go fishing: three or four common fish pay for a day pass. Beach villas need no card; come and go as you like.'), sample: t('钓鱼　卖鱼', 'Fish\u2003sell') },
  ] },
  swim: { title: t('游泳与潜水', 'Swimming and diving'), pages: [
    { text: t('在浅水里按 X 游泳，再按一次站起。水太深时会自动游泳。', 'In shallow water press X to swim, and again to stand. In deep water you swim without asking.'), target: '.controls[data-source=stroke]', sample: t('X 游泳', 'X swim'), place: 'controls' },
    { text: t('按 C 下潜，按空格上浮。这里显示深度和闭气时间。', 'Press C to dive, Space to come up. Depth and breath are shown here.'), target: '.reading', sample: t('水面 · 换气', 'Surface · breathing'), place: 'meter' },
    { text: t('慢慢靠近小鱼，瞄准后点左键抓鱼。按 E 收下，按 R 放生。', 'Creep up on a small fish, aim and Left click to grab it. E keeps it, R lets it go.'), sample: t('左键 抓鱼', 'Left click grab') },
  ] },
  fish: { title: t('海钓', 'Sea fishing'), pages: [
    { text: t('朝海面按住左键蓄力，松开抛竿。右键收竿。', 'Face the sea, hold Left click to wind up, let go to cast. Right click puts the rod away.'), target: '.controls[data-source=fish]', sample: t('左键 蓄力　右键 收竿', 'Left click cast\u2003Right click put away'), place: 'controls' },
    { text: t('浮漂轻晃时先等一等。沉下去时点左键提竿。', 'While the float only trembles, wait. When it goes under, Left click to strike.'), sample: t('左键 提竿', 'Left click strike') },
    { text: t('按住左键收线，让指针留在青色段。线太紧就松手。', 'Hold Left click to reel in, keeping the needle in the green. Let go if the line gets too tight.'), sample: t('张力', 'Tension'), place: 'meter' },
    { text: t('按 E 收下渔获，按 R 放生。两种选择都会记入图鉴。', 'E keeps your catch, R releases it. Either way it goes in the field guide.'), sample: t('E 收下　R 放生', 'E keep\u2003R release') },
  ] },
  buggy: { title: t('电瓶车', 'Buggies'), pages: [
    { text: t('看向站牌按 E 叫车。上车后用滚轮选目的地，按 E 确认。', 'Look at a stop sign and press E to call a buggy. Once aboard, pick a destination with the Scroll wheel and press E.'), sample: t('E 叫电瓶车', 'E call a buggy') },
    { text: t('也可以走近空车，按 E 自驾。用 WASD 驾驶，空格刹车。', 'Or walk up to an empty one and press E to drive it yourself. WASD drives, Space brakes.'), target: '.controls[data-source=drive]', sample: t('WASD 驾驶　空格 刹车', 'WASD drive\u2003Space brake'), place: 'controls' },
    { text: t('按 V 切换视角，L 开关车灯。按 E 停车下车。', 'V changes the view, L the lights. E stops and lets you out.'), target: '.speed', sample: t('E 下车', 'E get out') },
  ] },
  jetski: { title: t('水上摩托', 'Jet skis'), pages: [
    { text: t('按 W 加速，用 A 和 D 转向。按 S 刹车，停稳后继续按可倒车。', 'W accelerates, A and D steer. S brakes; keep holding it once stopped to reverse.'), target: '.controls[data-source=jetski-help]', sample: t('W 加速　AD 转向　S 刹车', 'W accelerate\u2003AD steer\u2003S brake'), place: 'controls' },
    { text: t('比赛时依次穿过检查点。这里显示名次、圈数和用时。', 'In a race, pass the checkpoints in order. Position, lap and time are shown here.'), target: '.race[style]', sample: t('名次　圈数　用时', 'Position\u2003lap\u2003time'), place: 'race' },
    { text: t('按 V 切换视角，比赛中按 R 重赛。减速到每小时 5 公里以下，按 E 返回。', 'V changes the view, R restarts a race. Slow below 5 km/h and press E to head back.'), target: '.controls[data-source=jetski-help]', sample: t('V 视角　E 返回泊位', 'V view\u2003E back to the berth'), place: 'controls' },
  ] },
  raid: { title: t('夺宝行动', 'The Heist'), pages: [
    { text: t('背包只有两格，按 1 或 2 切换道具，滚轮也行。室外和客房里都能找到宝箱。', 'You can carry only two things. Press 1 or 2 to switch, or use the Scroll wheel. Chests turn up outdoors and in guest rooms.'), target: '.raid .belt', sample: t('1　　2', '1\u2003\u20032'), place: 'belt' },
    { text: t('避开员工脚下的扇形光区。被发现就跑远，或进屋躲避。', 'Stay out of the fan of light at the staff’s feet. If you are spotted, run far or hide indoors.'), sample: t('Shift 跑步', 'Shift run'), place: 'controls' },
    { text: t('按 V 举起手电能冒充员工，电量只有 45 秒。被追、撬锁或拿武器时无效。', 'Press V to raise a torch and pass for staff; it has only 45 seconds of charge. No use while chased, picking a lock or holding a weapon.'), target: '.raid .belt', sample: t('手电筒', 'Torch'), place: 'belt' },
    { text: t('对准门锁按 E，有钳子会更快。连着没撬开，下一把更容易；移开视线，锁会卡死。', 'Aim at a lock and press E; pliers make it quicker. Each failure in a row makes the next try easier. Look away and the lock jams.'), sample: t('E 撬锁', 'E pick the lock') },
    { text: t('天亮前，跟着罗盘回前台按 E 撤离。超时或被铐会丢掉身上的一切。水屋区今晚封闭。', 'Before daybreak, follow the compass to reception and press E to get away. Run out of time or get cuffed and you lose everything you carry. The water villas are closed tonight.'), target: '.raid .goal', sample: t('前台', 'Reception'), place: 'compass' },
  ] },
};

export class Guides {
  private seen = new Set<string>();
  private panel?: HTMLElement;
  private release?: () => void;
  private frame = 0;
  private anchor?: Element | null;
  private index = 0;
  private pages: readonly GuidePage[] = [];
  private automatic = false;
  private lastEscape = -Infinity;
  private game: Game;
  constructor(game: Game) { this.game = game; }
  get open() { return !!this.panel; }
  get list() { return Object.entries(book).map(([id, entry]) => ({ id, title: entry.title })); }
  enable(value: boolean) { this.automatic = value; }

  show(id: string, pages?: readonly GuidePage[], replay = false) {
    if (!replay && this.seen.has(id)) return;
    const { game } = this, key = 'maldives.guide.' + id;
    if (!replay && !pages && !this.automatic) return;
    if (this.open || game.inventoryOpen || game.choosing || game.messages.film || document.body.classList.contains('menu')) return;
    if (!replay) {
      try { if (localStorage.getItem(key)) { this.seen.add(id); return; } } catch { /* session only */ }
    }
    this.pages = pages ?? book[id]?.pages ?? [];
    if (!this.pages.length) return;
    this.seen.add(id);
    try { localStorage.setItem(key, '1'); } catch { /* session only */ }
    const panel = this.panel = document.createElement('section');
    panel.className = 'guide';
    panel.dataset.guide = id;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', t('新手指引', 'How to play'));
    panel.innerHTML = '<div class="sample"></div><svg aria-hidden="true"><path/><path/></svg><article><header><span></span><b></b></header><p aria-live="polite"></p><footer></footer></article>';
    panel.querySelector('span')!.textContent = book[id]?.title ?? t(id, id === '金鳐' ? 'The golden ray' : id);
    document.body.append(panel);
    this.release = capture(game, code => {
      if (code === 'Escape') this.escape();
      else if (code === 'ArrowLeft' && this.index) this.page(this.index - 1);
      else if (['KeyE','ArrowRight','Mouse0'].includes(code)) this.page(this.index + 1);
    });
    this.page(0);
    window.addEventListener('resize', this.adjust);
  }

  /** Escape may arrive as a key, a lock change, or both in either order. */
  escape() {
    if (!this.open) return performance.now() - this.lastEscape < 300;
    this.lastEscape = performance.now();
    this.close();
    return true;
  }
  private close() {
    this.release?.();
    this.anchor?.classList.remove('guide-target');
    this.anchor = null;
    this.panel?.remove();
    this.panel = undefined;
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.adjust);
    if (!document.pointerLockElement) this.game.setHint('pointer', t('点击画面继续', 'Click the picture to carry on'), { seconds: 5 });
  }
  private page(index: number) {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (index >= this.pages.length) { this.close(); return; }
    const panel = this.panel!, page = this.pages[this.index = index];
    panel.querySelector('b')!.textContent = (index + 1) + ' / ' + this.pages.length;
    keys(panel.querySelector('p')!, page.text);
    keys(panel.querySelector('footer')!, (index ? t('← 上一页　', '← back\u2003') : '') + 'E / → ' + (index + 1 === this.pages.length ? t('完成', 'done') : t('下一页', 'next')) + t('　Esc 退出', '\u2003Esc close'));
    const sample = panel.querySelector<HTMLElement>('.sample')!;
    sample.dataset.place = page.place ?? 'focus';
    keys(sample, page.sample);
    this.adjust();
    if (!this.frame) this.frame = requestAnimationFrame(this.adjust);
  }
  private adjust = () => {
    cancelAnimationFrame(this.frame);
    const panel = this.panel!, { target } = this.pages[this.index];
    const sample = panel.querySelector<HTMLElement>('.sample')!, article = panel.querySelector('article')!;
    const node = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : null;
    this.anchor?.classList.remove('guide-target');
    const actual = node && node.getBoundingClientRect().width && node.getBoundingClientRect().height && !node.closest('.raid.off,.raid.indoors .compass');
    this.anchor = actual ? node.closest('.meter') ?? node : null;
    this.anchor?.classList.add('guide-target');
    const world = target && typeof target !== 'string';
    sample.hidden = !!actual || !!world || !sample.textContent;
    const rect = (this.anchor ?? sample).getBoundingClientRect();
    let x = rect.width ? rect.x + rect.width / 2 : innerWidth / 2;
    let y = rect.height ? rect.y + rect.height / 2 : innerHeight / 2;
    if (world) {
      const v = target.clone().project(this.game.ctx.camera);
      x = innerWidth * (.5 + v.x / 2); y = innerHeight * (.5 - v.y / 2);
      this.frame = requestAnimationFrame(this.adjust);
    }
    const clamp = (n: number, max: number) => Math.max(20, Math.min(max - 20, n));
    x = clamp(x, innerWidth); y = clamp(y, innerHeight);
    const side = x > innerWidth * .46 ? -1 : 1, box = article.getBoundingClientRect();
    const end = x + side * (rect.width / 2 + 12);
    const left = clamp(end + side * innerWidth * .12 - (side < 0 ? box.width : 0), innerWidth - box.width);
    const top = clamp(y - box.height / 2 + (y < innerHeight * .5 ? 1 : -1) * innerHeight * .13, innerHeight - box.height);
    article.style.left = left + 'px'; article.style.top = top + 'px';
    const start = left + (side < 0 ? box.width : 0), h = top + box.height / 2;
    const [line, tip] = panel.querySelectorAll('path');
    line.setAttribute('d', 'M' + start + ' ' + h + ' L' + (end + side * 42) + ' ' + y + ' H' + end);
    tip.setAttribute('d', 'M' + (end + side * 12) + ' ' + (y - 8) + ' L' + end + ' ' + y + ' l' + (side * 12) + ' 8');
  };
}
