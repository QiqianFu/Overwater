import type { Lot } from '../economy/items';
import { itemFor } from '../economy/items';
import type { Game } from '../game';
import { capturePanel } from '../ui/panel';
import type { rows } from './loot';
import type { RaidState } from './state';
import { t } from '../../world/language';

/** How it ended: at the desk, in handcuffs, given up, or by daybreak. */
export type Why = 'out' | 'caught' | 'quit' | 'late';
const LINES: Record<Why, string> = { out: t('你像散步回来一样，走进了前台。', 'You strolled into reception as if back from a walk.'), caught: t('你被员工铐住，客客气气地送回了前台。', 'The staff cuffed you and walked you back to reception, ever so politely.'), quit: t('你放弃了行动，把东西留下，走回了前台。', 'You called it off, left the things behind and walked back to reception.'), late: t('天亮了，换班的员工到处都是，你只好丢下东西走回来。', 'Day broke, the morning shift was everywhere, and you had to drop it all and walk back.') };
export interface Outcome { state: RaidState; /** What he had at the end. */ list: ReturnType<typeof rows>; won: boolean; why: Why; /** Things that went into the stash. */ stored: readonly Lot[]; wallet: number }

/** The page after a raid: what was won or lost, and the time. `closed` runs when the player has read it. */
export function showResult(game: Game, o: Outcome, closed: () => void) {
  const { state: s, won, list } = o, page = document.createElement('dialog'); page.className = `raid-end${won ? '' : ' lost'}`; page.setAttribute('aria-label', won ? t('撤离成功', 'You got away') : t('行动失败', 'The heist failed'));
  const f = s.found, tools = list.some((r) => r.id !== 'money'), rooms = Object.values(s.doors).filter((d) => d === 'open').length;
  const picture = (id: string) => game.messages.picture?.(id) ?? '', time = `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`;
  const note = won ? [f.coins ? t(`贝币已放进钱包，现在共有 ${o.wallet} 枚。`, `The cowries are in your purse; you now have ${o.wallet}. `) : '', o.stored.length ? t(`背包放不下，${[...new Set(o.stored.map((l) => itemFor(l.id).name))].join('、')}已放进存放箱。`, `No room in your bag, so these went into storage: ${[...new Set(o.stored.map((l) => itemFor(l.id).name))].join(', ')}.`) : tools ? t('身上的东西已放进背包。', 'What you carried is in your bag.') : ''].join('') : t('钱包、存放箱和背包里的其他东西都还在。', 'Your purse, your storage and the rest of your bag are all still there.');
  page.innerHTML = `<header><h1>${won ? t('撤离成功', 'You got away') : t('行动失败', 'The heist failed')}</h1><p>${LINES[o.why]}</p></header>
    <dl><div><dt>${t('用时', 'Time')}</dt><dd>${time}</dd></div><div><dt>${t('撬开的房门', 'Doors forced')}</dt><dd>${rooms}</dd></div><div><dt>${t('打开的箱子', 'Chests opened')}</dt><dd>${s.chests.length}</dd></div><div><dt>${t('放倒的员工', 'Staff downed')}</dt><dd>${s.downs}</dd></div></dl>
    <section><h2>${won ? t('带回来的', 'Brought back') : t('丢掉的', 'Lost')}</h2>${list.length ? `<ul>${list.map((r) => `<li><img alt="" src="${picture(r.id)}"><span>${r.name}</span><b>${r.count}</b></li>`).join('')}</ul>` : `<p class="none">${won ? t('这次两手空空。', 'Empty-handed this time.') : t('身上什么都没有，也就没丢什么。', 'You had nothing on you, so nothing was lost.')}</p>`}<p class="note">${note}</p></section>
    <footer><span><kbd>${t('回车', 'Enter')}</kbd>${t('继续', 'continue')}</span><button type="button">${t('回到小岛', 'Back to the island')}</button></footer>`;
  document.body.append(page); const lock = document.pointerLockElement, began = performance.now(); let release: (() => void) | null = null;
  const close = () => { if (!release || performance.now() - began < 400) return; release(); release = null; page.close(); page.remove(); if (lock) void (lock.requestPointerLock() as unknown as Promise<void> | undefined)?.catch(() => game.setHint('pointer', t('点击画面继续', 'Click the picture to carry on'), { seconds: 4 })); closed(); };
  release = capturePanel(game, (e) => { e.preventDefault(); if (!e.repeat && ['Enter', 'NumpadEnter', 'Space', 'Escape', 'KeyE'].includes(e.code)) close(); });
  page.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); page.querySelector('button')!.onclick = close; if (lock) document.exitPointerLock(); page.showModal(); page.querySelector('button')!.focus();
}
