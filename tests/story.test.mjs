// node --test tests/story.test.mjs: the story without a world: all ways through it, wrong orders, saves cut anywhere.
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
registerHooks({ resolve(id, context, next) { return next(id.startsWith('.') && !/\.(ts|js|json)$/.test(id) ? id + '.ts' : id, context); } });
const { Plot, KEY } = await import('../src/game/story/plot.ts'), { story, text, lines, ui, setLanguage } = await import('../src/game/story/text.ts');
const { Story } = await import('../src/game/story/story.ts'), { Economy } = await import('../src/game/economy/logic.ts');
const HOURS = ['noon', 'sunset', 'dusk', 'night'], steps = story.steps.map((s) => s.id);
const disk = (raw) => { const m = new Map(raw === undefined ? [] : [[KEY, raw]]); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const rng = (n) => () => ((n = (n * 16807) % 2147483647) / 2147483647);

/** Everything that somebody in the world could do now. */
function moves(p, hour, avoid) {
  const out = [];
  for (const o of p.data.objects) if (p.thing(o.id, hour)) out.push({ id: o.id, new: !p.heard.has(o.id) || (o.sets ?? []).some((f) => !p.flags.has(f)), go: () => { p.looked(o); if (o.gives) for (let i = 0; i < p.data.papers.find((q) => q.id === o.gives).pages.length; i++) p.read(o.gives, i); } });
  const visit = (n) => { out.push({ id: n.id, new: !p.heard.has(n.id), go: () => p.said(n) }); if (p.heard.has(n.id)) { p.listed(n); for (const c of [...p.options(n), ...(n.options ?? []).filter((c) => c.auto)]) if (!c.choice || c.id !== avoid) visit(c); } };
  for (const q of p.data.persons) { const at = p.where(q.id, hour); if (at) for (const d of p.talks(q.id, at, hour)) visit(d); }
  return out;
}
const finished = (p) => steps.every((s) => p.flags.has(s));
function play(store, seed, avoid, each) {
  const random = rng(seed); let p = new Plot(store), hour = 'noon';
  for (let i = 0; i < 6000 && !(finished(p) && p.settled); i++) {
    if (random() < 0.15) { hour = HOURS[Math.floor(random() * 4)]; p.turned(hour); }
    const all = moves(p, hour, avoid), fresh = all.filter((m) => m.new), from = fresh.length && random() < 0.8 ? fresh : all; if (!from.length) continue;
    const before = steps.filter((s) => p.flags.has(s)).length; from[Math.floor(random() * from.length)].go(); const after = steps.filter((s) => p.flags.has(s)).length;
    assert.ok(after - before <= 1, 'one step at a time'); assert.deepEqual(steps.filter((s) => p.flags.has(s)), steps.slice(0, after), 'steps in order');
    p = each?.(p, i, random) ?? p;
  }
  assert.ok(finished(p), `finished with seed ${seed}: ${[...p.flags]}`); return p;
}

test('texts: every id has one, gaps are filled, an unknown language falls back', () => {
  assert.equal(text('ibu.name'), story.persons.find((p) => p.id === 'ibu').name); assert.equal(lines('p_binder.5').length, story.papers.find((p) => p.id === 'p_binder').pages[5].length);
  assert.equal(ui('say', { name: 'A', line: 'B' }), 'A：“B”'); setLanguage('en'); assert.ok(text('d_ibu_ask.option')); setLanguage('zh');
});
for (const avoid of ['d_end_b', 'd_end_a']) test(`random players finish the story without ${avoid}`, () => {
  for (let seed = 1; seed < 60; seed++) { const p = play(disk(), seed * 7919, avoid); assert.equal(p.flags.has('end_a'), avoid === 'd_end_b'); assert.equal(p.flags.has('end_b'), avoid === 'd_end_a'); assert.equal(p.notes().length, 9); }
});
test('the page may be closed after every single action', () => {
  for (let seed = 1; seed < 12; seed++) { const store = disk(); play(store, seed * 104729, seed % 2 ? 'd_end_a' : 'd_end_b', (p) => {
    const q = new Plot(store); assert.deepEqual([...q.flags].sort(), [...p.flags].sort()); assert.deepEqual([...q.papers].sort(), [...p.papers].sort()); assert.deepEqual([...q.heard].sort(), [...p.heard].sort()); assert.equal(q.settled, p.settled); return q; }); }
});
test('damaged and foreign saves: never an error, never a dead end', () => {
  const store = disk(); const good = []; play(store, 4242, 'd_end_b', () => { good.push(store.m.get(KEY)); });
  const random = rng(99);
  for (const raw of ['', 'x', '[]', 'null', '{}', '{"v":1}', '{"v":1,"flags":5,"papers":{},"at":[],"since":"x"}', '{"v":9,"flags":["s1_wreck","new_flag"],"heard":["zzz"]}', '{"v":0,"flags":["s3_restaurant"]}']) play(disk(raw), 31, 'd_end_a');
  for (let i = 0; i < 60; i++) { const raw = good[Math.floor(random() * good.length)], s = JSON.parse(raw); for (const k of ['flags', 'papers', 'heard']) s[k] = s[k].filter(() => random() < 0.6); play(disk(random() < 0.3 ? raw.slice(0, Math.floor(random() * raw.length)) : JSON.stringify(s)), i + 5, 'd_end_a'); }
  const kept = disk('{"v":9,"flags":["s1_wreck"]}'); assert.ok(new Plot(kept).started); assert.ok(kept.m.has(`${KEY}.backup`));
});
test('nothing is open before its time', () => {
  const p = new Plot(disk()); for (const h of HOURS) for (const q of story.persons) { const at = p.where(q.id, h); assert.equal(at ? p.talks(q.id, at, h).length : 0, 0); }
  assert.ok(!p.thing('o_guestbook', 'noon') && p.thing('o_door316_locked', 'noon') && !p.thing('o_duty_door', 'night') && p.thing('o_duty_locked', 'night') && p.thing('o_duty_day', 'dusk') && !p.thing('o_duty_day', 'night'));
  for (const [i, s] of steps.entries()) { p.jump(s); assert.equal(p.step.id, s); assert.equal(p.notes().length, i); }
  p.jump('s6_pitch'); const [d] = p.talks('haris', 'pitch', 'dusk'); assert.ok(!p.options(d).some((o) => o.id === 'd_haris_done')); for (const id of ['morning', 'tank', 'facequestion', 'last']) p.said(p.nodes.get(`d_haris_${id}`)); assert.ok(p.options(d).some((o) => o.id === 'd_haris_done'));
});
test('hints: the first after five minutes from the right person, the second after ten in the notes, neither before', () => {
  for (const [i, s] of story.steps.entries()) { if (!i) continue; const p = new Plot(disk()), b = story.steps[i - 1]; p.jump(s.id);
    p.tick(b.hint1.delay - 1); assert.equal(p.hint(b.hint1.by), null); p.tick(2); assert.equal(p.hint(b.hint1.by), `${b.id}.hint1`); assert.equal(p.hint('ibu'), null);
    assert.ok(!p.notes().at(-1).hint); p.tick(b.hint2.delay - b.hint1.delay); assert.ok(p.notes().at(-1).hint && text(`${b.id}.hint2`)); }
});
test('talks: a wrong answer leads back to the question, a talk that was left goes on, old men speak once a night', () => {
  const p = new Plot(disk()); p.jump('s7_bar'); const n = (id) => p.nodes.get(id), root = n('d_ibu_pair');
  p.said(root); p.said(n('d_pair1_a')); assert.equal(p.back(n('d_pair1_a')), root); p.said(n('d_pair1_ok')); p.said(n('d_pair2_b')); assert.equal(p.back(n('d_pair2_b')), n('d_pair1_ok'));
  p.listed(n('d_pair1_ok')); assert.equal(p.resume(root), n('d_pair1_ok'));
  p.jump('s5_sunset'); p.said(n('d_musa')); p.said(n('d_musa_wreck')); p.listed(n('d_musa_wreck')); assert.equal(p.resume(n('d_musa')), null, 'who gets out on the way starts again'); assert.equal(p.back(n('d_musa_wreck')), n('d_musa_wreck'));
  p.jump('end_a'); const later = n('d_liang_later_a'), said = []; for (let i = 0; i < 5; i++) { said.push(p.saying(later, later.lines)[0]); p.said(later); p.turned('noon'); p.turned('night'); } assert.deepEqual(said, [...later.lines, later.lines[0]]);
});
test('the end: known to others only after the next change of time; the old man does not begin again', () => {
  const p = new Plot(disk()); p.jump('s9_404'); p.turned('night'); for (const id of ['d_liang', 'd_liang_how', 'd_liang_why', 'd_liang_two', 'd_liang_folder', 'd_end_b']) p.said(p.nodes.get(id));
  assert.ok(p.ended && !p.talks('liang', 'v404_deck', 'night').length && !p.talks('rafiq', 'lobby_bar', 'night').some((d) => d.id === 'd_rafiq_after')); assert.ok(!p.thing('o_guard2', 'night'));
  p.turned('noon'); assert.ok(p.talks('rafiq', 'lobby_bar', 'noon').some((d) => d.id === 'd_rafiq_after')); assert.equal(p.where('nishan', 'noon'), null); assert.equal(p.where('yining', 'sunset'), 'v404_gate'); assert.ok(p.thing('o_board_after', 'noon'));
});
test('the letter of the wreck starts it, also one from an older save', () => {
  const e = new Economy(), s = new Story({ economy: e }); assert.ok(!s.plot.started); assert.ok(s.found('clue.dhoni') && !s.found('clue.dhoni')); assert.ok(s.plot.started && s.has('clue.dhoni'));
  const old = new Story({ economy: e }); assert.ok(old.has('clue.dhoni') && !old.plot.started); old.know('clue.dhoni'); assert.ok(old.plot.started);
});
