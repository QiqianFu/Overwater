import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith('.') && !/\.(ts|js|json)$/.test(id) ? id + '.ts' : id, context);
  }
});
const { Story } = await import('../src/game/story/story.ts');
const { clues } = await import('../src/game/story/clues.ts');
const { Economy } = await import('../src/game/economy/logic.ts');
const { defineItem } = await import('../src/game/economy/items.ts');
const { render, sampleRate } = await import('../src/audio/dsp.ts');
const id = clues[0].id;
test('a permanent clue fits a full pack, survives raids, and gates the next clue', () => {
  let save;
  const e = new Economy(null, json => save = json), story = new Story({ economy: e }), events = [];
  const follow = 'clue.test';
  clues.push({ id: follow, title: '第二页', text: '', after: id });
  defineItem({ id: follow, name: '第二页', text: '', category: '线索', stack: 1, slots: 0 });
  assert.equal(e.give('torch', 5), null);
  assert.equal(e.used, e.limit);
  const unsubscribe = story.onFound(id => events.push(id));
  assert(!story.found(follow) && !story.found('missing'));
  assert(story.found(id) && !story.found(id));
  assert.deepEqual(events, [id]); unsubscribe();
  assert(story.found(follow)); assert.deepEqual(events, [id]);
  for (const cmd of ['move', 'sell']) assert(e[cmd]({ id, count: 1 }, 'carried'));
  assert(e.give(id, -1));
  e.loseCarried(); e.beginRaid(); e.endRaid(null);
  const recovered = new Economy(save);
  assert.equal(recovered.used, 0); assert.equal(recovered.count(id), 1); assert.equal(recovered.count(follow), 1);
});
test('money and cooldown are committed together, including across reload', () => {
  let save;
  const e = new Economy(null, json => save = json);
  e.salvage(); const wallet = e.wallet;
  assert(wallet >= 100 && wallet <= 160);
  const next = new Economy(save);
  next.advance(1799); next.salvage(); assert.equal(next.wallet, wallet);
  next.advance(1); next.salvage(); assert(next.wallet > wallet);
  next.sleep(); assert(next.wreckReady);
});
test('each water cue has a bounded, audible waveform', () => {
  for (const name of ['mantaWing', 'wreck', 'deepCall']) {
    const samples = render(name, 529, sampleRate);
    assert(samples.every(x => Math.abs(x) < 1)); assert(samples.some(x => Math.abs(x) > .1));
  }
});
test('a long note fits above the drawing with whole characters either side of the crease', async () => {
  const { paperLayout } = await import('../src/game/story/paper.ts');
  for (const text of [clues[0].text, '我在这座岛上做事，名字不便留。'.repeat(10), '纸'.repeat(150), ('纸'.repeat(37) + '。\n\n').repeat(5)]) {
    const { lines, step, leading, half } = paperLayout(text);
    assert.equal(lines.flat().join(''), text.replace(/\n/g, ''));
    assert(half * step <= 391 && step >= 35);
    assert(lines.length * leading <= 548);
    assert(lines.every(line => line.length <= 2 * half && !/^[，。！？]/.test(line.join(''))));
  }
});
test('the glide stays forward, with no change to the crossing time or return trip', async () => {
  const { sample, OUT, BACK } = await import('../src/game/manta/route.ts');
  for (const site of [0, 1]) {
    let prev = sample(site, 37, false);
    for (let i = 1; i <= 2300; i++) {
      const next = sample(site, 37 + i / 100, false);
      const speed = next.p.distanceTo(prev.p) * 100;
      assert(speed > 1 && speed < 10); prev = next;
    }
    assert.equal(prev.k, (60 - 2.5) / (OUT - 6.5));
    assert.equal(sample(site, 40, true).k, 1 - 37 / (BACK - 5.5));
    assert.equal(sample(site, OUT, false).k, 1);
  }
});

test('two moving laps, gentle surface return and a feeding turn over deep water', async () => {
  const { patrol, circle, lap } = await import('../src/game/manta/patrol.ts');
  for (const site of [0, 1]) for (const rider of [false, true]) {
    let prior = patrol(site, 0, rider), speed = 0, travel = 0, inverted = false;
    for (let i = 1; i <= 2 * lap * 30; i++) {
      const q = patrol(site, i / 30, rider), step = prior.p.distanceTo(q.p);
      speed = Math.max(speed, step * 30); travel += step;
      inverted ||= Math.cos(q.pitch) < -.9;
      prior = q;
    }
    assert(travel > 90 && speed < 4, 'travel ' + travel + ' speed ' + speed);
    assert.equal(inverted, !rider);
    assert(prior.p.distanceTo(patrol(site, 0, rider).p) < 1e-6);
  }
  assert(circle(0).p.distanceTo(circle(32).p) < 1e-6 && Math.cos(circle(16).roll) < -.98);
});

test('whale voice has no low glide and decays into a long quiet tail', async () => {
  const { seedFor, variants } = await import('../src/audio/dsp.ts');
  const power = a => a.reduce((v, x) => v + x * x, 0) / a.length;
  for (let k = 0; k < variants; k++) {
    const a = render('deepCall', seedFor('deepCall', k), sampleRate);
    const peak = power(a.subarray(sampleRate, 2 * sampleRate)), tail = power(a.subarray(5 * sampleRate, 6 * sampleRate));
    assert(tail > peak * 1e-7 && tail < peak * .02);
    for (let j = 1; j < 14; j++) {
      const at = j * sampleRate / 5;
      let cycles = 0;
      for (let i = at; i < at + sampleRate / 5; i++) if (a[i] < 0 && a[i + 1] >= 0) cycles++;
      assert(cycles * 5 >= 280 && cycles * 5 <= 520, k + ' Hz ' + cycles * 5);
    }
  }
});

test('the original wreck save keeps the letter, wallet and remaining cooldown', async () => {
  const { SCENE } = await import('../src/game/manta/route.ts');
  const { itemFor } = await import('../src/game/economy/items.ts');
  const e = new Economy(JSON.stringify({
    version: 1, wallet: 456, pack: false, villa: 0, carried: [], stash: [], clues: ['clue.dhoni'], wreckWait: 12
  }));
  const story = new Story({ economy: e });
  assert.equal(SCENE, 12);
  assert(!e.needsBackup && story.has(id) && !story.found(id));
  assert.equal(itemFor(id).name, '漂流瓶里的信');
  assert.equal(e.used, 0);
  assert(!e.wreckReady);
  e.advance(12);
  assert(e.wreckReady && e.wallet === 456);
});
