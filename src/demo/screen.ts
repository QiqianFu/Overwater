import { keys } from '../game/ui/keys';
import { drawHud, type Hud } from './overlay';
import type { Caption } from './script';

const CSS = `
body.film > *:not(canvas):not(#film):not(.volume-level){visibility:hidden!important}
body.film{cursor:none}
#film{position:fixed;inset:0;z-index:2000;--bar:max(6.5vh,calc((100vh - 100vw / 2.35) / 2));color:#fff;font-family:"Songti SC","Noto Serif CJK SC","Source Han Serif SC","SimSun",serif;user-select:none;overflow:hidden}
#film .dark{position:absolute;inset:0;background:#000}
#film .bar{position:absolute;left:0;right:0;height:var(--bar);background:#000}
#film .text{position:absolute;left:0;right:0;bottom:calc(var(--bar) + 4.2vh);text-align:center;font-size:clamp(19px,3.4vh,48px);font-weight:600;letter-spacing:.16em;text-indent:.16em;line-height:1.6;text-shadow:0 0 .8em #000c,0 0 .3em #000b,0 1px 2px #000d}
#film .title{background:radial-gradient(closest-side,#00182eb0,#00182e78 50%,#00182e00);padding:5vh 14vh;margin-right:-14vh;position:absolute;right:8vw;top:60%;transform:translateY(-50%);text-align:center;text-shadow:0 0 .5em #0009,0 0 .15em #0007,0 2px 5px #0008}
#film .title b{display:block;font-weight:600;font-size:clamp(36px,8.2vh,130px);letter-spacing:.3em;text-indent:.3em;line-height:1.3}
#film .title span{font-size:clamp(15px,2.6vh,36px);font-weight:600;letter-spacing:.4em;text-indent:.4em}
html[lang=en] #film{font-family:"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua","Noto Serif",Georgia,serif}
html[lang=en] #film .text{letter-spacing:.03em;text-indent:0}
html[lang=en] #film .title b{letter-spacing:.06em;text-indent:0}
html[lang=en] #film .title span{letter-spacing:.06em;text-indent:0}
#film .keys{position:absolute;left:0;right:0;bottom:0;height:var(--bar);display:flex;align-items:center;justify-content:center;white-space:pre;font:var(--ui-size)/1 system-ui,"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif;letter-spacing:.08em;color:#fffaf0cc}
`;

/** What the film lays over the picture: black bars, captions, a title, the dark between two shots, and the keys. */
export class Screen {
  private root = document.createElement('div'); private part: Record<'text' | 'title' | 'dark' | 'keys', HTMLElement>; private style = document.createElement('style');
  private shown = { text: '', title: '', keys: '' };

  constructor() {
    this.style.textContent = CSS; this.root.id = 'film';
    this.root.innerHTML = '<div class="text"></div><div class="title"><b></b><span></span></div><div class="dark"></div><div class="bar" style="top:0"></div><div class="bar" style="bottom:0"></div><div class="keys"></div>';
    const q = (c: string) => this.root.querySelector<HTMLElement>(c)!; this.part = { text: q('.text'), title: q('.title'), dark: q('.dark'), keys: q('.keys') };
  }
  open() { document.head.append(this.style); document.body.append(this.root); document.body.classList.add('film'); }
  close() { document.body.classList.remove('film'); this.root.remove(); this.style.remove(); }

  /** 0 = the picture, 1 = black. */
  dark(v: number) { this.part.dark.style.opacity = String(v); }
  keys(text: string, strength = 1) { if (text !== this.shown.keys) keys(this.part.keys, this.shown.keys = text); this.part.keys.style.opacity = String(strength); }

  private sheet: HTMLCanvasElement | null = null;
  /** The interface of a mode, drawn on a sheet of its own. */
  hud(cues: readonly Hud[] | undefined, t: number) {
    if (!cues) { if (this.sheet) this.sheet.style.display = 'none'; return; }
    if (!this.sheet) { this.sheet = document.createElement('canvas'); this.sheet.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; this.root.insertBefore(this.sheet, this.part.text); }
    const c = this.sheet, k = Math.min(2, devicePixelRatio), w = Math.round(innerWidth * k), h = Math.round(innerHeight * k), x = c.getContext('2d')!; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else x.clearRect(0, 0, w, h);
    c.style.display = ''; drawHud(x, w, h, Math.max(0.065 * h, (h - w / 2.35) / 2), cues, t);
  }

  /** The words that belong to a moment of a shot, softly in and out. */
  words(captions: readonly Caption[], t: number) {
    const now = captions.find((c) => t >= c.from && t < c.to), kind = now?.title ? 'title' : 'text';
    for (const k of ['text', 'title'] as const) this.part[k].style.opacity = now && k === kind ? String(Math.min(1, (t - now.from) / 0.7, (now.to - t) / 0.6)) : '0';
    if (!now || this.shown[kind] === now.text) return; this.shown[kind] = now.text;
    if (kind === 'text') this.part.text.textContent = now.text; else { const [a, b] = this.part.title.children; a.textContent = now.title!; b.textContent = now.text; }
  }
}
