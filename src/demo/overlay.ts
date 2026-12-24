import type { Key } from './curve';
import { curve } from './curve';
import { english, t } from '../world/language';

/** What the interface of a game mode shows in a shot. The game's own is a web page and cannot be recorded, so the film draws the few parts it needs itself, in the same colours and shapes (game/ui/hud.css). */
export type Hud = { from: number; to: number } & (
  | { kind: 'ring'; progress: Key[]; text: string; /** Moves it from the middle, in thousandths of the height. */ x?: number; y?: number }
  | { kind: 'say'; who: string; text: string }
  /** The edges of the picture glow: somebody is after the player. */
  | { kind: 'hunt' }
  | { kind: 'gain'; text: string; count: string }
  | { kind: 'note'; text: string }
  /** The name of a mode, large, with a line below. */
  | { kind: 'mode'; title: string; text: string }
  | { kind: 'clock'; seconds: number }
);
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const GOLD = '#ffdc96', PAPER = '#fffaf0', SANS = t('"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",system-ui,sans-serif', 'system-ui,"Segoe UI",Roboto,"Noto Sans",sans-serif'), SERIF = t('"Songti SC","Noto Serif CJK SC","Source Han Serif SC","SimSun",serif', '"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua","Noto Serif",Georgia,serif');
/** English is set without the wide spacing that suits Chinese characters. */
const spaced = (em: number, most = 0.04) => (english ? Math.min(em, most) : em);
const fade = (h: { from: number; to: number }, t: number, a = 0.14, b = 0.2) => Math.max(0, Math.min(1, (t - h.from) / a, (h.to - t) / b));

/** Draws everything that is to be seen at `t` seconds of a shot. The picture is `w` x `h`; `bar` is the height of each black bar. */
export function drawHud(x: Ctx, w: number, h: number, bar: number, cues: readonly Hud[], t: number) {
  const u = h / 1080, line = (text: string, size: number, cx: number, cy: number, o: { weight?: number; font?: string; colour?: string; space?: number; align?: 'center' | 'left' } = {}) => {
    const space = spaced(o.space ?? 0.02);
    x.font = `${o.weight ?? 600} ${size * u}px ${o.font ?? SANS}`; (x as unknown as { letterSpacing: string }).letterSpacing = `${space * size * u}px`; x.textBaseline = 'middle'; x.textAlign = 'left';
    const wide = x.measureText(text).width - space * size * u, left = o.align === 'left' ? cx : cx - wide / 2; x.shadowColor = '#00161acc'; x.shadowBlur = size * 0.45 * u; x.fillStyle = o.colour ?? PAPER; x.fillText(text, left, cy); x.shadowBlur = size * 0.12 * u; x.shadowColor = '#001013'; x.fillText(text, left, cy); x.shadowColor = 'transparent'; return wide;
  };
  /** A dark cloud behind words, without an edge. */
  const shade = (cx: number, cy: number, wide: number, high: number, strength = 0.68) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); for (const [p, a] of [[0, 1], [0.45, 0.82], [0.75, 0.3], [1, 0]]) g.addColorStop(p, `rgba(3,26,33,${a * strength})`); x.save(); x.translate(cx, cy); x.scale(wide / 2, high * 0.8); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); };
  for (const c of cues) {
    if (t < c.from || t >= c.to) continue; x.save(); const cx = w / 2, cy = h / 2;
    if (c.kind === 'hunt') {
      x.globalAlpha = fade(c, t, 0.2, 0.4) * (0.8 + 0.2 * Math.sin((t - c.from) * 7)); x.translate(cx, cy); x.scale(w / 2, (h - 2 * bar) / 2); const g = x.createRadialGradient(0, 0, 0.72, 0, 0, 1.42); g.addColorStop(0, 'rgba(226,84,38,0)'); g.addColorStop(1, 'rgba(226,84,38,.62)'); x.fillStyle = g; x.fillRect(-1, -1, 2, 2);
    } else if (c.kind === 'ring') {
      x.globalAlpha = fade(c, t); const px = cx + (c.x ?? 0) * h / 1000, py = cy + (c.y ?? 0) * h / 1000, r = 34 * u, p = Math.max(0, Math.min(1, curve(c.progress)(t)[0])); x.beginPath(); x.arc(px, py, r + 5 * u, 0, Math.PI * 2); x.fillStyle = 'rgba(9,44,53,.68)'; x.fill(); x.lineWidth = 6 * u; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.strokeStyle = 'rgba(255,250,240,.2)'; x.stroke(); x.beginPath(); x.arc(px, py, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); x.strokeStyle = GOLD; x.shadowColor = '#00161acc'; x.shadowBlur = 8 * u; x.stroke(); x.shadowColor = 'transparent';
      if (c.text) { shade(px, py + 62 * u, 330 * u, 38 * u); line(c.text, 21, px, py + 62 * u); }
    } else if (c.kind === 'say') { x.globalAlpha = fade(c, t, 0.08, 0.25); const y = h - bar - 96 * u; shade(cx, y, 620 * u, 96 * u, 0.55); line(c.who, 21, cx, y - 25 * u, { font: SERIF, colour: GOLD, space: 0.1 }); line(c.text, 34, cx, y + 16 * u); }
    else if (c.kind === 'note') { x.globalAlpha = fade(c, t); shade(cx, cy + 0.15 * h, 300 * u, 42 * u); line(c.text, 23, cx, cy + 0.15 * h, { colour: GOLD }); }
    else if (c.kind === 'gain') {
      const k = Math.min(1, (t - c.from) / 0.3), s = 1 - (1 - k) ** 3; x.globalAlpha = fade(c, t, 0.12, 0.3); const wide = c.text ? 270 : 200, px = w - (wide + 60) * u + (1 - s) * 60 * u, py = cy - 10 * u; const g = x.createLinearGradient(px, 0, px + 290 * u, 0); g.addColorStop(0, 'rgba(8,42,50,.72)'); g.addColorStop(1, 'rgba(8,42,50,.94)'); x.fillStyle = g; x.fillRect(px, py - 38 * u, wide * u, 76 * u); x.fillStyle = GOLD; x.fillRect(px, py - 38 * u, 3 * u, 76 * u);
      x.beginPath(); x.arc(px + 42 * u, py, 17 * u, 0, Math.PI * 2); x.strokeStyle = GOLD; x.lineWidth = 3 * u; x.stroke(); x.beginPath(); x.arc(px + 42 * u, py + 5 * u, 10 * u, Math.PI, 0); x.stroke(); if (c.text) line(c.text, 19, px + 76 * u, py - 15 * u, { align: 'left', weight: 500 }); line(c.count, c.text ? 30 : 36, px + 76 * u, py + (c.text ? 14 : 1) * u, { align: 'left', colour: GOLD });
    } else if (c.kind === 'clock') { x.globalAlpha = fade(c, t, 0.05, 0.05); const n = Math.ceil(c.seconds - (t - c.from)); line(`${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`, 25, cx, bar + 36 * u, { space: 0.06 }); }
    else if (c.kind === 'mode') { x.globalAlpha = fade(c, t, 0.18, 0.3); shade(cx, cy, 1150 * u, 230 * u, 0.5); line(c.title, 104, cx, cy - 18 * u, { font: SERIF, space: 0.3 }); x.fillStyle = GOLD; x.fillRect(cx - 40 * u, cy + 50 * u, 80 * u, 2 * u); line(c.text, 27, cx, cy + 80 * u, { font: SERIF, space: 0.24, colour: '#f3ead2' }); }
    x.restore();
  }
}

/** Words in the hand of the captions, with a glow that keeps them readable. */
export function serif(x: Ctx, text: string, size: number, space: number, cx: number, cy: number, glow: [number, string][]) {
  space = spaced(space, 0.06);
  x.font = `600 ${size}px ${SERIF}`; (x as unknown as { letterSpacing: string }).letterSpacing = `${space * size}px`; x.textAlign = 'left'; x.textBaseline = 'middle'; const left = cx - (x.measureText(text).width - space * size) / 2;
  for (const [blur, colour] of glow) { x.shadowBlur = blur * size * 2; x.shadowColor = colour; x.shadowOffsetX = 1e4; x.fillStyle = '#000'; x.fillText(text, left - 1e4, cy); }
  x.shadowColor = 'transparent'; x.shadowOffsetX = 0; x.fillStyle = '#fff'; x.fillText(text, left, cy);
}

/** The title of the film on a sheet of the whole picture, w x h. */
export function drawTitle(x: Ctx, W: number, H: number, title: string, text: string) {
  const big = H * 0.082, small = H * 0.026, y = H * 0.6 , cx = W - H * 0.1 - big * 3.1;
  // a soft shade, so that the small line can be read over white caps
  x.save(); x.translate(cx, y + big * 0.12); x.scale(big * 4.6, big * 2.1); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, '#00182eb0'); g.addColorStop(0.5, '#00182e78'); g.addColorStop(1, '#00182e00'); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore();
  serif(x, title, big, 0.3, cx, y - small * 0.8, [[0.5, '#0009'], [0.15, '#0007'], [0.05, '#0008']]); serif(x, text, small, 0.4, cx, y + big * 0.72, [[0.7, '#000c'], [0.3, '#000c'], [0.08, '#000d']]);
}
