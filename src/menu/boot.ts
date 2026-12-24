import { Menu } from './menu';
import { query, straight } from './route';
import { settings } from './store';
import { t } from '../world/language';

// The first script of the page. It is small: the menu stands on the screen while the engine is still on its way.
const cover = document.querySelector<HTMLElement>('#cover'), poster = document.querySelector<HTMLElement>('#poster');
const returning = (() => { try { return JSON.parse(sessionStorage.getItem('maldives.resume') ?? 'null') as { title: boolean } | null; } catch { return null; } })();
const plain = straight || (returning && !returning.title), menu = new Menu();
const tell = (text: string, done: number) => { if (!plain) menu.tell(text, done); else if (cover) { cover.querySelector('span')!.textContent = text; cover.style.setProperty('--done', `${Math.round(done * 100)}%`); } };
const gone = (e: HTMLElement | null) => { if (!e) return; e.style.opacity = '0'; e.style.pointerEvents = 'none'; setTimeout(() => e.remove(), 1500); };

if (plain) { menu.hide(); poster?.remove(); } else { cover?.remove(); menu.show('title'); }
const HELP = t('当前可用：最新版的 Chrome 或 Edge（Windows、macOS），或 macOS 26 以上的 Safari。如果已经是这些浏览器，请在浏览器设置里打开“硬件加速”（也叫“图形加速”），更新显卡驱动，再重新打开本页。', 'It works in an up-to-date Chrome or Edge (Windows, macOS), or in Safari on macOS 26 or later. If you are already using one of these, switch on ‘hardware acceleration’ (also called ‘graphics acceleration’) in the browser’s settings, update your graphics driver and open this page again.');
export interface Host { menu: Menu; plain: boolean; tell(text: string, done: number): void; lift(): void; fail(e: unknown): void }
const host: Host = {
  menu, plain: !!plain, tell, lift: () => { gone(cover); gone(poster); },
  fail(e) {
    const text = String((e as Error)?.message ?? e), graphics = /WebGPU|WebGL|adapter|device/i.test(text);
    const words = graphics ? t(`这个浏览器打不开小岛：游戏要用 WebGPU（浏览器调用显卡的新接口），这里没有。${HELP}`, `This browser can’t open the island. The game needs WebGPU (the browser’s new way of using the graphics card), and it isn’t available here. ${HELP}`) : t(`小岛没能载入：${text}`, `The island failed to load: ${text}`);
    if (plain) { if (cover) { cover.className = 'bad'; cover.querySelector('span')!.textContent = words; } } else menu.failed(words);
    Object.assign(window, { failed: String((e as Error)?.stack ?? e) }); console.error(e);
  },
};
settings.onChange((k) => { if (k === 'time' && !plain && poster?.isConnected) poster.style.backgroundImage = `url(menu/${settings.get('time')}.webp)`; });

if (!('gpu' in navigator) || query.get('nogpu') === '1') host.fail(new Error('WebGPU'));
else {
  // the engine works in long steps: let the page be drawn first
  requestAnimationFrame(() => setTimeout(() => { import('../world/main').then((m) => m.run(host)).catch(host.fail); }));
}
