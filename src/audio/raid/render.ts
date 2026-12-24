import type { RaidCue } from '../../game/raid/types';
import { RULES } from '../../game/raid/types';
import { random, sampleRate as rate } from '../dsp';
import { call } from './voice';

export type Clip = RaidCue | 'stepsWood' | 'fallWood' | 'shotRoom' | 'tension';
// Duration, variants, loudest 100 ms RMS and peak at default scene volume, before panning.
export const clips: Record<Clip, [number, number, number, number]> = {
  shout: [.56, 4, .044, .16], answer: [.57, 3, .026, .1], lost: [.41, 3, .017, .07],
  cuffs: [RULES.cuff.seconds, 2, .021, .12], fall: [.69, 3, .018, .09], fallWood: [.69, 3, .019, .09],
  shot: [1.04, 3, .086, .34], shotRoom: [.34, 3, .078, .32], dry: [.15, 2, .013, .09],
  reload: [RULES.pistol.reload, 2, .018, .105], stab: [.43, 2, .017, .083], draw: [.38, 2, .012, .063],
  pick: [RULES.pick.seconds, 2, .008, .045], unlock: [.47, 2, .017, .095], jam: [.44, 2, .019, .1],
  door: [.78, 2, .021, .095], chest: [1.38, 2, .016, .08], breath: [1.22, 3, .012, .047],
  steps: [.29, 4, .0028, .012], stepsWood: [.27, 4, .0029, .012],
  escaped: [1.76, 1, .025, .085], failed: [1.57, 1, .021, .075], tension: [.84, 1, .01, .035],
  snip: [.24, 2, .018, .098],
};
const tau = Math.PI * 2;
const { sin, cos, exp, min, round } = Math;

// Remove rumble and round transients before matching the active part of each cue.
// Quiet gaps (between the teeth of a ratchet, for instance) mustn't raise the gain.
function finish(y: Float32Array, cutoff: number, rms: number, peak: number) {
  const k = 1 - exp(-tau * cutoff / rate), window = rate / 10;
  let a = 0, b = 0, dc = 0, sum = 0, loudest = 0;
  for (let i = 0; i < y.length; i++) {
    a += k * (y[i] - a);
    b += k * (a - b);
    dc += .004 * (b - dc);
    y[i] = (b - dc) * min(1, i / 32, (y.length - 1 - i) / 512);
    sum += y[i] ** 2 - (i >= window ? y[i - window] ** 2 : 0);
    loudest = Math.max(loudest, sum);
  }
  const gain = rms * Math.sqrt(window / loudest);
  for (let i = 0; i < y.length; i++) {
    const x = y[i] * gain, u = Math.abs(x) / peak;
    y[i] = u < .64 ? x : Math.sign(x) * peak * (.64 + .36 * Math.tanh((u - .64) / .36));
  }
  return y;
}

export function renderRaid(name: Clip, index: number) {
  const [seconds, , rms, peak] = clips[name], y = new Float32Array(round(seconds * rate));
  const rng = random(991 + index * 977 + Object.keys(clips).indexOf(name) * 3581);
  const range = (a: number, b: number) => a + (b - a) * rng();
  let cutoff = 5400;

  // Independent band-limited noise bursts. Times are seconds, including the attack.
  function noise(at: number, length: number, hz: number, level: number, rise: number, decay = 4, q = 1) {
    const w = tau * hz / rate, alpha = sin(w) / (2 * q), a = 1 / (1 + alpha);
    const b = 2 * cos(w) * a, c = (alpha - 1) * a, gain = level * Math.sqrt(3 * alpha * a);
    const start = round(at * rate), n = min(round(length * rate), y.length - start);
    let p = 0, pp = 0, x1 = 0, x2 = 0;
    for (let i = 0; i < n; i++) {
      const x = 2 * rng() - 1, v = gain * (x - x2) + b * p + c * pp;
      pp = p; p = v; x2 = x1; x1 = x;
      const t = i / rate;
      y[start + i] += v * (t < rise ? sin(1.57 * t / rise) : exp(-decay * (t - rise) / length) * min(1, 8 * (1 - i / n)));
    }
  }
  function ring(at: number, hz: number, life: number, level: number, rise = .0008, bend = 0) {
    const start = round(at * rate), n = min(round(7 * life * rate), y.length - start);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      phase += tau / rate * (hz + bend * exp(-t / life * 2));
      y[start + i] += level * sin(phase) * min(1, t / rise) * exp(-t / life);
    }
  }
  function click(at: number, f: number, g: number, life = .012) {
    noise(at, .033, f * 1.4, g * .46, .0012, 5);
    for (const r of [1, 1.59, 2.72]) ring(at, f * r * range(.96, 1.04), life / r, g / r);
  }
  function rub(at: number, length: number, f: number, g: number) {
    noise(at, length, f, .4 * g, length * .41, 3);
    for (let t = 0; t < length; t += range(.003, .012)) {
      noise(at + t, range(.008, .028), f * range(.65, 1.7), g * range(.17, .82) * sin(Math.PI * t / length), .002, 4, 2);
    }
  }
  function pad(at: number, g: number, wood: boolean) {
    noise(at, .108, range(110, 150), g, .017, 5, 1.3);
    noise(at + .003, .093, wood ? 245 : 191, g * .72, .015, 5, 1.2);
    if (wood) noise(at + .004, .12, 326, g * .36, .014, 5, 1.6);
    else rub(at + .009, .118, 940, g * .68);
  }
  // Reflections share the original attack, blurred and increasingly dark with distance.
  function echo(delay: number, gain: number, hz: number, dry = y.slice()) {
    const k = 1 - exp(-tau * hz / rate), start = round(delay * rate);
    let v = 0;
    for (let i = start; i < y.length; i++) {
      v += k * (dry[i - start] - v);
      y[i] += v * gain;
    }
  }
  switch (name) {
    case 'shout': case 'answer': case 'lost':
      call(y, rate, rng, name, index);
      if (name !== 'lost') {
        const dry = y.slice(), reply = name === 'answer';
        echo(.034, reply ? .21 : .105, 2150, dry);
        echo(.099, reply ? .15 : .06, 1480, dry);
        if (reply) { echo(.16, .1, 950, dry); cutoff = 2400; }
      } else cutoff = 1550;
      break;
    case 'cuffs':
      for (const start of [.065, .421]) {
        const f = range(1150, 1410);
        let t = start;
        for (let i = 0; i < 6; i++) {
          click(t, f * range(.92, 1.08), .49 + .06 * i, .007);
          t += .035 - .003 * i;
        }
        click(t, 540, 1.1); ring(t, f * 1.82, .041, .33);
        click(t + .037, 1670, .33, .032);
      }
      break;
    case 'steps': case 'stepsWood': case 'fall': case 'fallWood': {
      const wood = name.endsWith('Wood'), step = name.startsWith('steps');
      cutoff = wood ? 730 : 1660;
      if (step) {
        pad(.004, 1, wood); pad(range(.073, .096), range(.48, .73), wood);
        rub(.052, .126, wood ? 410 : 1270, wood ? .11 : .34);
      } else {
        rub(0, .29, 840, .55);
        pad(.127, .62, wood); pad(.234, 1.04, wood); pad(.389, .37, wood);
        noise(.22, .34, wood ? 97 : 82, 1.19, .024, 5);
        rub(.33, .29, 560, .46);
      }
      break;
    }
    case 'shot': case 'shotRoom': {
      // Muzzle crack, expansion, low pressure tail, then the slide returning.
      noise(.002, .045, 2430, .74, .0007, 6);
      noise(.0025, .094, 713, .88, .001, 5);
      noise(.004, .172, 197, .91, .003, 5);
      ring(.003, 83, .043, 1.3, .002, 138);
      noise(.012, .218, 99, .55, .009, 4);
      click(.071, 740, .24);
      if (name === 'shot') {
        const dry = y.slice();
        for (const [delay, gain, hz] of [[.056, .18, 1730], [.143, .21, 1230], [.241, .14, 800], [.396, .085, 630], [.61, .046, 510]]) {
          const t = delay * range(.96, 1.04);
          echo(t, gain, hz, dry); echo(t + .013, -gain * .54, hz, dry);
          noise(t, .34, hz * .44, gain * .51, .016, 4);
        }
      }
      cutoff = 3800;
      break;
    }
    case 'dry':
      click(.006, 1070, .54); click(.027, 676, 1.2); click(.045, 1350, .25);
      break;
    case 'reload':
      click(.07, 1090, .63); rub(.094, .208, 920, .42); click(.275, 645, .66);
      rub(.49, .31, 540, .23); click(.886, 825, .54); rub(.897, .158, 720, .58);
      click(1.033, 392, 1.3, .023); click(1.051, 1040, .82);
      rub(1.292, .132, 1610, .5); click(1.39, 760, .85); rub(1.402, .077, 1180, .66);
      click(1.465, 527, 1.3, .019); click(1.481, 1410, .6);
      break;
    case 'stab':
      rub(0, .143, 1310, .61); noise(.048, .203, 155, 1, .011); noise(.061, .19, 309, .63, .012);
      rub(.152, .212, 610, .4); cutoff = 1650;
      break;
    case 'draw':
      rub(.005, .239, 710, .56); rub(.061, .156, 2380, .23);
      click(.176, 1310, .41, .024); click(.245, 511, .66);
      break;
    case 'pick':
      for (let t = .025; t < seconds - .23; t += range(.167, .376)) {
        const span = range(.054, .165);
        rub(t, span, range(1260, 2350), range(.24, .51));
        click(t + span, range(840, 1530), range(.3, .95));
        if (rng() < .51) click(t + span + range(.019, .045), 1810, .36);
      }
      break;
    case 'snip':
      rub(0, .034, 1280, .28); click(.026, 540, 1.1, .024);
      noise(.032, .035, 3150, .78, .0006, 7); ring(.033, 1940, .06, .47, .001, 720);
      click(.078, 740, .38);
      break;
    case 'unlock':
      click(.018, 1270, .71); rub(.033, .176, 650, .46);
      click(.181, 437, 1.2, .022); click(.197, 924, .81); click(.26, 1170, .41);
      break;
    case 'jam':
      rub(0, .102, 1780, .33); noise(.088, .039, 2180, .84, .0009, 6);
      ring(.09, 1490, .037, .88, .001, 410); click(.094, 714, 1.1);
      click(.247, 1870, .38, .023); click(.301, 1680, .19);
      break;
    case 'door':
      noise(.001, .32, 245, .18, .21); rub(.122, .17, 525, .23);
      click(.262, 682, .86); noise(.29, .298, 116, 1, .009); noise(.292, .181, 257, .66, .007);
      ring(.293, 161, .056, .62, .011); click(.351, 479, 1.19); click(.367, 986, .72);
      echo(.036, .18, 1100);
      break;
    case 'chest':
      click(.021, 527, .88); click(.084, 640, .69);
      // Hinge friction catches and releases, then the coins settle.
      for (let i = 0; i < 32; i++) {
        const u = i / 32, at = .126 + .56 * u + .013 * sin(8 * u), f = 278 + 92 * sin(4.1 * u);
        ring(at, f * range(.96, 1.04), .018, .42 * sin(Math.PI * u));
        noise(at, .049, 2.08 * f, .19, .006, 4, 6);
      }
      noise(.706, .178, 187, .51, .012);
      for (let i = 0; i < 13; i++) {
        const t = rng();
        click(.692 + .47 * t * t, range(1470, 2750), (.45 - .24 * t) * range(.54, 1), range(.023, .059));
      }
      break;
    case 'breath':
      for (const [at, span, f] of [[.012, .45, 1030], [.496, .67, 575]]) {
        for (let i = 0; i < 12; i++) {
          const u = i / 12, g = sin(Math.PI * u) * range(.58, 1);
          noise(at + span * .82 * u, span * .24, f * (1.15 - .32 * u), g, .039, 3, 2);
          noise(at + span * .82 * u, span * .24, 1630 - 380 * u, g * .49, .042, 2, 2);
        }
      }
      cutoff = 2600;
      break;
    case 'escaped': case 'failed': {
      const notes = name === 'escaped' ? [196, 293.66, 369.99, 493.88] : [196, 146.83, 123.47];
      notes.forEach((f, i) => {
        const t = .018 + i * (name === 'escaped' ? .138 : .213);
        ring(t, f, .32, 1, .028); ring(t, f * 2.004, .2, .31, .019);
        ring(t, f * 3.01, .111, .13, .009); ring(t, f / 2, .29, .26, .071);
      });
      break;
    }
    case 'tension':
      for (const [t, f, g] of [[.009, 68, 1], [.214, 81, .57]]) {
        ring(t, f, .068, g, .023, 32); ring(t, f * 2, .051, g * .32, .02, 64);
        noise(t, .179, 142, .23 * g, .016);
      }
      cutoff = 540;
      break;
  }
  return finish(y, cutoff, rms, peak);
}
