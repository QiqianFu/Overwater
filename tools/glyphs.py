"""Turns the letters of two fonts (SIL Open Font License 1.1, see THIRD_PARTY.md) into outlines for the signs: src/assets/signs/glyphs.ts.
Usage: glyphs.py <folder with Marcellus.ttf and Fredoka.ttf, from github.com/google/fonts/tree/main/ofl>
The heights are in thousandths of a capital letter, so a sign asks for its letters by the height of the capitals.
"""
import sys, pathlib
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.varLib.instancer import instantiateVariableFont
folder = pathlib.Path(sys.argv[1]); CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz&'
STEP = 14   # a chord may leave the curve by this much


def curve(p, q, out):
    """A chain of quadratic arcs, as TrueType stores it, cut into as few chords as the eye allows."""
    pts = list(q); ctrl = pts[:-1]; end = pts[-1]
    for i, c in enumerate(ctrl):
        e = end if i == len(ctrl) - 1 else ((c[0] + ctrl[i + 1][0]) / 2, (c[1] + ctrl[i + 1][1]) / 2)
        sag = ((p[0] - 2 * c[0] + e[0]) ** 2 + (p[1] - 2 * c[1] + e[1]) ** 2) ** 0.5 / 4
        n = 1
        while sag / (n * n) > STEP: n += 1
        for k in range(1, n + 1):
            t = k / n; out.append(tuple((1 - t) ** 2 * p[a] + 2 * t * (1 - t) * c[a] + t * t * e[a] for a in (0, 1)))
        p = e


def thin(r):
    """Leaves out points that lie on the straight line between their neighbours."""
    r = [p for i, p in enumerate(r) if p != r[i - 1]]; go = True
    while go:
        go = False
        for i in range(len(r)):
            a, b, c = r[i - 1], r[i], r[(i + 1) % len(r)]; L = ((c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2) ** 0.5
            if L and abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / L < 3: r.pop(i); go = True; break
    return r


def glyphs(font):
    s, cmap, table = font.getGlyphSet(), font.getBestCmap(), {}
    def rings(ch, scale):
        pen = DecomposingRecordingPen(s); s[cmap[ord(ch)]].draw(pen); out, ring = [], []
        for op, a in pen.value:
            a = [(x * scale, y * scale) for x, y in a if True] if a else a
            if op == 'moveTo': ring = [a[0]]
            elif op == 'lineTo': ring.append(a[0])
            elif op == 'qCurveTo': curve(ring[-1], a, ring)
            elif op == 'closePath': out.append(thin([(round(x), round(y)) for x, y in ring]))
            else: raise SystemExit(op)
        return out
    cap = max(y for r in rings('H', 1) for _, y in r); k = 1000 / cap
    for ch in CHARS:
        table[ch] = f"{round(s[cmap[ord(ch)]].width * k)}|" + '|'.join(' '.join(f'{x},{y}' for x, y in r) for r in rings(ch, k))
    return table


roman = TTFont(folder / 'Marcellus.ttf'); round_ = instantiateVariableFont(TTFont(folder / 'Fredoka.ttf'), {'wght': 600, 'wdth': 100})
text = '// Made by tools/glyphs.py. Outlines of letters from Marcellus and Fredoka, SIL Open Font License 1.1 (THIRD_PARTY.md).\n// Each entry: width | ring | ring ..., in thousandths of the height of a capital.\n'
for name, f in (('ROMAN', roman), ('ROUND', round_)):
    text += f'export const {name}: Record<string, string> = {{\n' + ''.join(f"  '{c}': '{v}',\n" for c, v in glyphs(f).items()) + '};\n'
out = pathlib.Path(__file__).resolve().parent.parent / 'src/assets/signs/glyphs.ts'; out.parent.mkdir(exist_ok=True); out.write_text(text); print(len(text))
