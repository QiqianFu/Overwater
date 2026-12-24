// node --test tests/raid.test.mjs: the rules of the raid (src/game/raid/state.ts) and what it does to the save.
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
registerHooks({ resolve(id, context, next) { return next(id.startsWith('.') && !/\.(ts|js|json)$/.test(id) ? id + '.ts' : id, context); } });
const S = await import('../src/game/raid/state.ts'), { RULES } = await import('../src/game/raid/types.ts'), { Economy } = await import('../src/game/economy/logic.ts');
const play = (seed = 7, kit) => { const s = S.createRaid(seed, kit); s.phase = 'play'; return s; };
const find = (test) => { for (let i = 0; ; i++) if (test(`d${i}`)) return `d${i}`; };
const work = (s, id) => { assert.ok(S.startPick(s, id)); let r = null; for (let t = 0; !r && t < 99; t++) r = S.pick(s, 0.1); return r; };

test('locks: time, chance, jammed for good, open for good, interruption', () => {
  const s = play(), good = find((d) => S.opens(7, d)), bad = find((d) => !S.opens(7, d));
  assert.ok(S.startPick(s, good)); assert.equal(S.pick(s, RULES.pick.seconds - 0.1), null); assert.ok(S.stopPick(s)); assert.equal(S.doorState(s, good), 'untouched'); assert.equal(s.phase, 'play');
  assert.equal(work(s, good), 'open'); assert.equal(S.startPick(s, good), false);
  assert.equal(work(s, bad), 'jammed'); assert.equal(S.startPick(s, bad), false); assert.equal(S.goIn(s, bad), false);
  for (let i = 0; i < 2; i++) { assert.ok(S.goIn(s, good)); assert.equal(s.phase, 'inside'); assert.equal(S.goOut(s), good); }
  let n = 0; for (let i = 0; i < 4000; i++) n += S.opens(i, 'x'); assert.ok(Math.abs(n / 4000 - 0.15) < 0.03, String(n));
});
test('locks: the chance rises with every failure in a row and falls back when one opens; walking away changes nothing', () => {
  assert.deepEqual([...RULES.pick.chances], [0.15, 0.2, 0.35, 0.6, 0.9, 0.95, 1]); const tries = RULES.pick.chances.map(() => [0, 0]); let locks = 0, doors = 0, longest = 0;
  for (let k = 0; k < 3000; k++) { const r = play(k); for (let i = 0; i < 12; i++) { S.startPick(r, `e${i}`); S.pick(r, 1); const n = r.streak; S.stopPick(r); assert.equal(r.streak, n); const open = work(r, `e${i}`) === 'open'; tries[n][0]++; tries[n][1] += open; assert.equal(r.streak, open ? 0 : n + 1); longest = Math.max(longest, r.streak); locks++; doors += open; } }
  tries.forEach(([n, o], i) => { if (n > 300) assert.ok(Math.abs(o / n - RULES.pick.chances[i]) < 0.07, `${i}: ${o / n}`); }); assert.ok(longest <= 6); assert.equal(S.opens(1, 'any', 6) && S.opens(2, 'any', 9), true);
  console.log(`     ${(locks / doors).toFixed(2)} locks to an open door in raids of twelve; after 0, 1, 2 ... failures ${tries.map(([n, o]) => (n ? (o / n).toFixed(2) : '-')).join(' ')}`);
});
test('locks: eyes off for a fifth of a second jam it, a glance does not, and spoilt ones do not earn the sure one; pliers', () => {
  const s = play(), good = find((d) => S.opens(7, d)); S.startPick(s, good); assert.equal(S.pick(s, 0.1, 1), null); assert.equal(S.pick(s, 0.1, 0.9), null); assert.equal(S.pick(s, 0.1, 1), null); assert.equal(S.pick(s, 0.11, 1), 'slipped'); assert.equal(S.doorState(s, good), 'jammed'); assert.equal(s.phase, 'play'); assert.equal(s.streak, 0); s.streak = 3; S.startPick(s, 'other'); S.pick(s, 0.2, 1); assert.equal(s.streak, 3);
  const p = play(7, { places: [S.thing('pliers'), null], rounds: 0 }); S.startPick(p, good); assert.equal(S.pick(p, RULES.pliers.seconds - 0.05), null); assert.equal(S.pick(p, 0.1), 'open'); assert.ok(S.has(p, 'pliers'));
});
test('rooms and chests: the same seed deals the same, no chest twice, sensible amounts', () => {
  assert.deepEqual(S.planRoom(5, 'wv_310', 'water_villa'), S.planRoom(5, 'wv_310', 'water_villa'));
  const chests = [0, 0, 0], kinds = new Set(); for (let i = 0; i < 3000; i++) { const p = S.planRoom(i, 'a', ['beach_villa', 'lagoon_villa', 'beach_suite', 'family_villa'][i % 4]); chests[p.spots.length]++; kinds.add(p.kind); assert.equal(new Set(p.spots).size, p.spots.length); }
  assert.equal(kinds.size, 3); S.CHESTS.forEach((c, i) => assert.ok(Math.abs(chests[i] / 3000 - c) < 0.04));
  const mean = (value) => { let coins = 0, rounds = 0; const n = {}; for (let i = 0; i < 6000; i++) { const h = S.contents(i, 'c#1', [], value); assert.ok(h.coins > 0 && h.coins <= 260 && h.rounds <= 3); coins += h.coins; rounds += h.rounds; if (h.thing) n[h.thing.id] = (n[h.thing.id] ?? 0) + 1; const o = S.contents(i, 'c#1', ['pistol', 'pliers'], value); assert.ok(!['pistol', 'pliers'].includes(o.thing?.id)); } console.log(`     ${value === undefined ? 'room' : `outdoors, value ${value}`}: ${(coins / 6000).toFixed(0)} coins, ${(rounds / 6000).toFixed(2)} rounds, ${Object.entries(n).map(([k, v]) => `${k} ${(v / 60).toFixed(0)} %`).join(', ')}`); return coins / 6000; };
  const room = mean(), near = mean(1), half = mean(0.5), far = mean(0); assert.ok(near > half && half > far && far < 20 && room > half);
  const s = play(), d = find((d) => S.opens(7, d)); assert.equal(S.openChest(s, d + '#0'), null); work(s, d); S.goIn(s, d); const h = S.openChest(s, d + '#0'); assert.equal(s.found.coins, h.coins); assert.equal(S.openChest(s, d + '#0'), null); assert.equal(s.found.coins, h.coins);
  assert.equal(S.openChest(s, 'ground-1', 0.5), null); S.goOut(s); assert.ok(S.openChest(s, 'ground-1', 0.5)); assert.equal(S.openChest(s, 'ground-1', 0.5), null);
});
test('the bag: two places, nothing is lost without a word, what is swapped stays in the chest', () => {
  const s = play(3, { places: [S.thing('knife', 2), null], rounds: 1 }), full = find((c) => S.contents(3, c, ['knife', 'pliers'], 0.5).thing?.id === 'raidtorch'); assert.ok(S.stow(s, S.thing('pliers'))); assert.equal(S.stow(s, S.thing('pistol', 3)), false);
  S.openChest(s, full, 0.5); assert.deepEqual(s.left[full], { id: 'raidtorch', left: RULES.torch }); s.hand = 0; assert.ok(S.swap(s, full, 0)); assert.equal(s.hand, null); assert.deepEqual(s.left[full], { id: 'knife', left: 2 }); assert.equal(s.kit.places[0].id, 'raidtorch');
  assert.ok(S.swap(s, full, 0)); assert.equal(s.kit.places[0].left, 2); s.kit.places[1] = null; assert.ok(S.swap(s, full, 1)); assert.equal(s.left[full], undefined); assert.equal(S.swap(s, full, 1), false);
  s.hand = 1; let t = 0; while (!S.burn(s, 0.1)) t += 0.1; assert.ok(Math.abs(t - RULES.torch) < 0.3, String(t)); assert.equal(S.burn(s, 1), false); assert.equal(s.kit.places[1].left, 0); assert.ok(S.has(s, 'raidtorch'));
});
test('places outdoors: 14 to 18 all over the island, never near the start, others in another raid', async () => {
  const { readFileSync, existsSync } = await import('node:fs'), file = new URL('../data/raid-spots.json', import.meta.url), { closed } = await import('../src/game/raid/zone.ts'); if (!existsSync(file)) { console.log('     data/raid-spots.json is missing'); return; }
  const all = JSON.parse(readFileSync(file, 'utf8')); assert.ok(all.every((p) => !closed(p.x, p.z)), 'none in the part that is shut'); let west = 0, sum = 0, n = 0; const used = new Set();
  for (let i = 0; i < 300; i++) { const l = S.dealSpots(i, all, [32.4, 74]); assert.ok(l.length >= 14 && l.length <= 18); assert.ok(l.every((p) => Math.hypot(p.x - 32.4, p.z - 74) > 45)); assert.deepEqual(l, S.dealSpots(i, all, [32.4, 74])); const x = l.map((p) => p.x); assert.ok(Math.min(...x) < 90 && Math.max(...x) > 290, String(x)); for (const p of l) { used.add(p.id); west += p.x < 191; sum += p.value; n++; } }
  console.log(`     ${used.size} of ${all.length} places used in 300 raids, ${(n / 300).toFixed(1)} a raid, ${((west / n) * 100).toFixed(0)} % west of the desk, mean value ${(sum / n).toFixed(2)}`);
});
test('what a raid brings: `locks` doors and `ground` chests outdoors', async () => {
  const { readFileSync, existsSync } = await import('node:fs'), file = new URL('../data/raid-spots.json', import.meta.url); const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [{ id: 'a', x: 999, z: 0, value: 0.5 }];
  const sim = (locks, ground) => { const l = []; for (let k = 0; k < 3000; k++) { const s = play(k * 7 + 1); for (let i = 0; i < locks; i++) if (work(s, `d${i}`) === 'open') { S.goIn(s, `d${i}`); for (const c of S.planRoom(s.seed, `d${i}`, 'beach_villa').spots) S.openChest(s, S.chestId(`d${i}`, c)); S.goOut(s); } const spots = all.length > 1 ? S.dealSpots(s.seed, all, [32.4, 74]) : Array.from({ length: 16 }, (_, i) => ({ id: `g${i}`, value: 0.5 })); for (const p of spots.slice(0, ground)) S.openChest(s, p.id, p.value); l.push(s.found.coins); } l.sort((a, b) => a - b); const q = (f) => l[Math.floor(l.length * f)]; console.log(`     ${locks} locks, ${ground} outdoors: 10 % ${q(0.1)}, median ${q(0.5)}, 90 % ${q(0.9)}`); return q(0.5); };
  sim(2, 2); const middle = sim(4, 4), good = sim(8, 7); sim(10, 9); assert.ok(middle >= 200 && middle <= 350, String(middle)); assert.ok(good >= 400 && good <= 700, String(good));
});
test('breath: 16 seconds of running, slower when it is gone, not before a quarter is back', () => {
  const s = play(); let t = 0; for (let f = 1; !s.tired && t < 99; t += 0.1) { assert.equal(f, 1); f = S.breathe(s, 0.1, true, true); } assert.ok(Math.abs(t - RULES.breath.run) < 0.3, String(t));
  assert.ok(Math.abs(S.breathe(s, 0.1, true, true) * 5.5 - RULES.tired) < 1e-9); assert.equal(s.breath, 0);
  t = 0; while (s.tired) { S.breathe(s, 0.1, false, false); t += 0.1; } assert.ok(Math.abs(t - RULES.breath.rest * RULES.breath.again) < 0.3, String(t)); while (s.breath < 1) { S.breathe(s, 0.1, false, false); t += 0.1; } assert.ok(Math.abs(t - RULES.breath.rest) < 0.3);
});
test('pistol: rate, empty click, reload in part and broken off; knife wears out; wounds', () => {
  const s = play(1, { places: [S.thing('knife', 2), S.thing('pistol', 2)], rounds: 3 }), gun = s.kit.places[1]; assert.equal(S.fire(s), null); s.hand = 1; assert.equal(S.fire(s), 'shot'); assert.equal(S.fire(s), null); s.wait = 0; assert.equal(S.fire(s), 'shot'); s.wait = 0; assert.equal(S.fire(s), 'empty'); s.wait = 0;
  assert.equal(S.startReload(s), 3); assert.equal(S.fire(s), null); S.endReload(s, false); assert.deepEqual([gun.left, s.kit.rounds], [0, 3]); S.startReload(s); S.endReload(s, true); assert.deepEqual([gun.left, s.kit.rounds], [3, 0]); assert.equal(S.startReload(s), 0);
  assert.equal(S.wear(s), false); s.hand = 0; assert.equal(S.wear(s), false); assert.equal(S.wear(s), true); assert.deepEqual(s.kit.places, [null, gun]); assert.equal(s.hand, null);
  assert.ok(S.wound(0, 'head').down && S.wound(0, 'knife').down); let h = 0; for (let i = 1; i <= 3; i++) { const w = S.wound(h, 'body'); h = w.hurt; assert.equal(w.down, i === 3); }
});
test('stray: within the circle that is shown, wider with the pace, steady again within a second', () => {
  const s = play(3), { still, walk, run } = RULES.pistol.stray, go = (v) => { for (let i = 0; i < 60; i++) S.steady(s, 1 / 60, v); return s.stray; }; assert.ok(Math.abs(go(0) - still) < 1e-4); assert.ok(Math.abs(go(2.4) - walk) < 1e-3); assert.ok(Math.abs(go(5.5) - run) < 1e-3);
  let sum = 0, right = 0; for (s.shots = 0; s.shots < 3000; s.shots++) { const [x, y] = S.astray(s), r = Math.hypot(x, y); assert.ok(r <= s.stray + 1e-9); sum += r / s.stray / 3000; right += x > 0; } assert.ok(Math.abs(sum - 2 / 3) < 0.02, String(sum)); assert.ok(Math.abs(right / 3000 - 0.5) < 0.04); assert.ok(go(0) - still < 1e-3);
});
test('the save: two tools go along, wear and magazine survive, winning adds once, losing takes only what went along, leaving in the middle is losing', () => {
  let json; const open = () => new Economy(json ?? null, (j) => { json = j; }), ids = (e, w) => e.list(w).map((l) => `${l.id}${l.left ?? ''}x${l.count}`).sort().join(); let e = open(); e.credit(100); e.give('coffee', 2);
  // nothing with him: the desk hands out a torch, which is his when he comes back
  let kit = S.kitOf(e.list()); assert.deepEqual(kit, { places: [{ id: 'raidtorch', left: RULES.torch }, null], rounds: 0 }); e.beginRaid(S.lotsOf(kit)); assert.equal(ids(e), 'coffeex2'); assert.deepEqual(e.endRaid(S.lotsOf(kit), 75), []); assert.equal(e.wallet, 215); assert.equal(ids(e), 'coffeex2,raidtorchx1');
  // more than two: the first two go along, the others stay
  e.collect([{ id: 'knife', count: 1, left: 3 }, { id: 'knife', count: 2, left: 5 }, { id: 'pistol', count: 1, left: 4 }, { id: 'rounds', count: 30 }]); e = open(); assert.equal(e.needsBackup, false); kit = S.kitOf(e.list()); assert.deepEqual(kit, { places: [{ id: 'raidtorch', left: RULES.torch }, { id: 'knife', left: 3 }], rounds: 30 });
  e.beginRaid(S.lotsOf(kit)); assert.equal(ids(e), 'coffeex2,knife5x2,pistol4x1'); e = open(); assert.ok(e.interrupted); assert.equal(ids(e), 'coffeex2,knife5x2,pistol4x1'); assert.equal(e.wallet, 215); e.save(); assert.equal(open().interrupted, false);
  kit = S.kitOf(e.list()); assert.deepEqual(kit.places.map((t) => t.left), [5, 5]); e.beginRaid(S.lotsOf(kit)); e.endRaid(null, 500); assert.equal(e.wallet, 215); assert.equal(ids(e), 'coffeex2,pistol4x1'); e.endRaid(null); assert.equal(ids(e), 'coffeex2,pistol4x1');
  // what does not fit goes into the stash
  e.give('torch', 3); const rest = e.endRaid(S.lotsOf({ places: [S.thing('pliers'), S.thing('pistol', 6)], rounds: 5 }), 0); assert.deepEqual(rest.map((l) => l.id), ['pistol', 'rounds']); assert.equal(e.count('pistol', 'stash'), 1); assert.equal(e.count('pliers'), 1);
  // saves of the first version: tools with and without a number, and one that was left in the middle, where they were still in the backpack
  const old = { version: 1, wallet: 9, carried: [{ id: 'knife', count: 2 }, { id: 'pistol', count: 1, left: 2 }, { id: 'rounds', count: 4 }], stash: [{ id: 'knife', count: 1, left: 1 }], pack: false, villa: 0 }; json = JSON.stringify(old); e = open(); assert.equal(e.needsBackup, false); kit = S.kitOf(e.list()); assert.deepEqual(kit.places.map((t) => t.left), [5, 5]); e.beginRaid(S.lotsOf(kit)); assert.equal(ids(e), 'pistol2x1');
  json = JSON.stringify({ ...old, raid: true }); e = open(); assert.ok(e.interrupted); assert.equal(ids(e), ''); assert.equal(ids(e, 'stash'), 'knife1x1');
});
