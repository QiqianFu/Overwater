/** A value at a moment: seconds, then one number per axis. */
export type Key = readonly [number, ...number[]];

/**
 * The curve through some keys whose speed and acceleration never jump (a natural cubic spline), one per axis. Before the
 * first and after the last key it goes on in a straight line, so a shot does not come to a halt before the cut.
 */
export function curve(keys: readonly Key[]) {
  const n = keys.length, axes = keys[0].length - 1, t = keys.map((k) => k[0]);
  const bend = Array.from({ length: axes }, (_, a) => {
    const m = new Array<number>(n).fill(0); if (n < 3) return m;
    // the usual three-term system for the second derivatives, solved from front to back and back again
    const c = new Array<number>(n).fill(0), d = new Array<number>(n).fill(0), v = (i: number) => keys[i][a + 1];
    for (let i = 1; i < n - 1; i++) {
      const h = t[i] - t[i - 1], k = t[i + 1] - t[i], p = 2 * (h + k) - h * c[i - 1];
      c[i] = k / p; d[i] = (6 * ((v(i + 1) - v(i)) / k - (v(i) - v(i - 1)) / h) - h * d[i - 1]) / p;
    }
    for (let i = n - 2; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1];
    return m;
  });
  return (s: number, out: number[] = []) => {
    if (n === 1) { for (let a = 0; a < axes; a++) out[a] = keys[0][a + 1]; return out; }
    let i = 0; while (i < n - 2 && s > t[i + 1]) i++;
    const h = t[i + 1] - t[i], u = Math.max(0, Math.min(1, (s - t[i]) / h)), w = 1 - u, past = s - t[i] - u * h;
    for (let a = 0; a < axes; a++) {
      const p = keys[i][a + 1], q = keys[i + 1][a + 1], m = bend[a][i], k = bend[a][i + 1];
      out[a] = p * w + q * u + ((w ** 3 - w) * m + (u ** 3 - u) * k) * h * h / 6;
      if (past) out[a] += past * ((q - p) / h + ((1 - 3 * w * w) * m + (3 * u * u - 1) * k) * h / 6);
    }
    return out;
  };
}
