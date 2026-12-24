import { NOTES, clues } from './clues';
import { lines, ui } from './text';
import { english } from '../../world/language';

/** More than this does not fit on the one sheet that is held in the hands; such papers show an empty one. */
const MOST = 170;

const pages = new Map<string, HTMLCanvasElement>();

/** English: rows of words, in the largest size at which they all fit; the crease runs between the lines of the sheet. */
function byWords(g: CanvasRenderingContext2D, text: string) {
  const paragraphs = text.split('\n').map(p => p.trim()).filter(Boolean), font = (size: number) => `italic ${size}px "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`;
  for (let size = 46; ; size -= 2) {
    g.font = font(size);
    const rows: { words: string; right: boolean }[] = [];
    for (const [i, p] of paragraphs.entries()) {
      let row = '';
      for (const word of p.split(' ')) {
        const longer = row ? row + ' ' + word : word;
        if (row && g.measureText(longer).width > 780) { rows.push({ words: row, right: false }); row = word; } else row = longer;
      }
      rows.push({ words: row, right: i > 0 && i === paragraphs.length - 1 }); // the signature
    }
    if (rows.length * size * 1.34 <= 560 || size <= 16) return { rows, size, leading: size * 1.34 };
  }
}

// Each row has two equal halves and a clear strip at the crease.
export function paperLayout(text: string) {
  const paragraphs = text.replace(/^[ \n]+|[ \n]+$/g, '').split(/[ \n]*\n[ \n]*/); // wide spaces set the signature to the right
  for (let half = 7; ; half++) {
    const lines: string[][] = [];
    for (const p of paragraphs) {
      const chars = [...p];
      while (chars.length) {
        let n = 2 * half;
        while (n > 1 && chars[n] && /[，。！？；：、”）》]/.test(chars[n])) n--;
        lines.push(chars.splice(0, n));
      }
    }
    const step = 391 / half, leading = step * 1.33;
    if (lines.length * leading <= 548) return { lines, half, step, leading };
  }
}

/** The same ink, crease and salt stains in the diver's hands and in the backpack. */
export function paper(id: string, blank = false) {
  const clue = id === NOTES ? { text: '' } : clues.find(c => c.id === id);
  blank ||= id === NOTES;
  if (!clue) return;
  const words = clue.text.split('\n').filter(l => l.trim() !== ui('seal')).join('\n'), sealed = words !== clue.text;
  // which sheets show writing is the same in both languages: it goes by the length of the Chinese
  blank ||= id !== NOTES && lines(`${id}.0`, 'zh').join('\n').length > MOST;
  const key = blank ? 'blank' : id;
  if (pages.has(key)) return pages.get(key)!;
  const page = document.createElement('canvas'), g = page.getContext('2d')!;
  page.width = 960; page.height = 720;
  let seed = 98;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const wash = g.createRadialGradient(480, 370, 100, 480, 370, 624);
  wash.addColorStop(0, '#fff5cd'); wash.addColorStop(.8, '#e5cd96'); wash.addColorStop(1, '#aa7644');
  g.fillStyle = wash; g.fillRect(0, 0, 960, 720);
  for (let i = 0; i < 62000; i++) {
    g.fillStyle = random() < .5 ? '#6632110c' : '#fffef323';
    g.fillRect(random() * 960, random() * 720, random() * 5, 2);
  }
  for (let i = 0; i < 100; i++) {
    const x = random() * 960, y = random() ** 3 * 230, r = random() ** 4 * 82 + 2;
    g.fillStyle = '#81391215'; g.beginPath(); g.arc(x, i % 2 ? y : 720 - y, r, 0, 7); g.fill();
  }
  const fold = g.createLinearGradient(455, 0, 510, 0);
  for (const [k, c] of [ [0, '#693d1800'], [.43, '#64361144'], [.5, '#fffbe7aa'], [1, '#fffcdd00'] ] as const) fold.addColorStop(k, c);
  g.fillStyle = fold; g.fillRect(455, 0, 55, 720);
  pages.set(key, page);
  if (blank) return page;
  g.fillStyle = '#34231e';
  if (english) {
    const { rows, size, leading } = byWords(g, words);
    const start = 330 - (rows.length - 1) * leading / 2 + size * .32;
    g.textAlign = 'left';
    rows.forEach(({ words, right }, j) => {
      g.save(); g.translate(right ? 870 - g.measureText(words).width : 90, start + j * leading);
      g.rotate(random() * .006 - .003); g.fillText(words, 0, 0); g.restore();
    });
  } else {
    const { lines, half, step, leading } = paperLayout(words);
    g.font = step * .93 + 'px "Kaiti SC", KaiTi, STKaiti, "Noto Serif CJK SC", serif';
    const start = 330 - (lines.length - 1) * leading / 2 + step * .32;
    lines.forEach((line, j) => line.forEach((c, i) => {
      g.save(); g.translate(80 + (i >= half ? 18 : 0) + i * step, start + j * leading + random() * 3 - i * .24);
      g.rotate(random() * .055 - .027); g.fillText(c, 0, 0); g.restore();
    }));
  }
  if (sealed) {
    g.translate(773, 640); g.rotate(-.16);
    g.lineWidth = 3.4; g.lineCap = 'round'; g.strokeStyle = '#4d392c';
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(side * 11, -26);
      g.bezierCurveTo(side * 8, -6, side * 41, -24, side * 71, -28);
      g.bezierCurveTo(side * 43, -12, side * 35, 12, 0, 12); g.stroke();
    }
    g.beginPath(); g.moveTo(0, 9); g.bezierCurveTo(1, 34, 41, 27, 34, 53); g.stroke();
  }
  return page;
}
