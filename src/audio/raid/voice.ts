// A glottal pulse and turbulent air through the same moving vocal tract.
// Resonators in cascade, each with unity gain at DC. Bandwidths are in Hz.
function formant(rate: number, width: number) {
  const r = Math.exp(-Math.PI * width / rate), r2 = r * r;
  let one = 0, two = 0;
  return (x: number, hz: number) => {
    const a = 2 * r * Math.cos(2 * Math.PI * hz / rate);
    const y = x * (1 - a + r2) + a * one - r2 * two;
    two = one; one = y;
    return y;
  };
}
function curve(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

export function call(y: Float32Array, rate: number, rng: () => number, cue: 'shout' | 'answer' | 'lost', index: number) {
  const lost = cue === 'lost', reply = cue === 'answer';
  const scale = [1, .946, 1.035, .98][index];
  const pitch = (lost ? 115 : reply ? 182 : 211) * [1, .865, 1.09, .95][index];
  const length = (lost ? .32 : reply ? .33 : .39) * [1, 1.09, .93, .98][index];
  const [f1, f2, f3, f4, f5] = [90, 118, 155, 230, 330].map(w => formant(rate, w));
  const apex = [.33, .39, .30, .36][index];
  const bend = [.43, .37, .49, .4][index];
  let breath = 0;
  let phase = 0, jitter = 1, shimmer = 1, last = 0;
  for (let i = 0; i < length * rate; i++) {
    const t = i / rate / length;
    const turn = curve((t - bend) / .46), stress = curve((t - .11) / (apex - .11));
    // A sharp accent and falling command. The reply has a later, upward inflection.
    const contour = lost ? 1.09 - .43 * t : reply ? .77 + .18 * stress + .14 * turn - .16 * curve((t - .76) / .23)
      : .71 + .36 * stress - .11 * curve((t - apex) / .24) - .36 * curve((t - .54) / .42);
    const hz = pitch * (contour + .011 * Math.sin(23 * t + index) + .006 * Math.sin(55 * t));
    phase += hz * jitter / rate;
    if (phase >= 1) {
      phase -= 1;
      jitter = 1 + .022 * (rng() - .5);
      shimmer = 1 + .13 * (rng() - .5);
    }
    // Close fastest at the accent. Leave some air through the open part of each cycle.
    const close = lost ? .17 : .079 - .017 * stress - .012 * turn + .04 * curve((t - .8) / .2);
    const flow = phase < .41 ? curve(phase / .41) : 1 - curve((phase - .41) / close);
    breath += .39 * (rng() - .5 - breath);
    const air = (lost ? .045 : .185) * curve(t / .11) * (1 - .93 * curve((t - .125) / .19) + .16 * turn);
    const source = flow * shimmer * curve((t - .144) / .118) + air * breath * (1 + .65 * flow);
    let v = source - last;
    last = source;
    v = f1(v, scale * (lost ? 470 - 195 * turn : 535 + 62 * stress - 263 * curve((t - bend + .03) / .44)));
    v = f2(v, scale * (lost ? 1300 - 240 * turn : 1730 + 78 * stress + 495 * turn));
    v = f3(v, scale * (lost ? 2380 : 2525 + 365 * curve((t - .36) / .6)));
    v = f4(v, scale * 3450);
    v = f5(v, scale * 4510);
    y[i] = v * (1 - curve((t - .74) / .26));
  }
}
