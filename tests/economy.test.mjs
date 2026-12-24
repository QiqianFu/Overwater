// node --test tests/economy.test.mjs (Node 26 strips types, Vite normally resolves extensionless imports).
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
registerHooks({ resolve(id, context, next) {
  return next(id.startsWith('.') && !/\.(ts|js|json)$/.test(id) ? id + '.ts' : id, context);
} });
const { Game } = await import('../src/game/game.ts');
const { Economy, openEconomy } = await import('../src/game/economy/logic.ts');
const { DAY, items, price, itemFor, defineItem } = await import('../src/game/economy/items.ts');
const fish = 'fish.bluestripe_snapper';
test('full pack, partial stacks, failed withdrawal, no partial purchase or sale', () => {
  let writes = 0;
  const e = new Economy(null, () => writes++);
  assert.ok(e.buy('rod.lagoon')); assert.equal(e.wallet, 40);
  assert.equal(e.give('torch', 4), null);
  e.give(fish, 5, 170); e.give('bait', 11);
  assert.equal(e.used, 10); assert.equal(e.buy('bait'), null); assert.equal(e.give(fish, 1, 280), null);
  e.credit(500);
  const before = writes;
  assert.ok(e.buy('bait')); assert.ok(e.buy('rod.lagoon')); assert.ok(e.give('coffee'));
  assert.ok(e.sell({id:fish, count:6, mm:170})); assert.ok(e.sell({id:fish, count:-1, mm:170}));
  assert.equal(e.wallet, 537); assert.equal(writes, before);
  e.move({id:'torch',count:1},'carried'); e.give('coffee');
  assert.ok(e.move({id:'torch',count:1},'stash')); assert.equal(e.count('torch','stash'),1);
  assert.equal(e.buy('pack'), null); assert.equal(e.limit,18); assert.ok(e.buy('pack'));
  assert.equal(e.move({id:'torch',count:1},'stash'), null);
});
test('size follows the catch through storage and reload, repeated clicks and protected animals', () => {
  let json;
  const e = new Economy(null, s => json = s);
  const lot = { id:fish, mm:290, count:1 };
  e.give(fish, 1, 165); e.give(fish, 1, 290);
  assert.equal(e.move(lot,'carried'), null);
  const r = new Economy(json); r.move(lot,'stash');
  assert.ok(price(lot) > price(r.list()[0]));
  assert.equal(r.sell(lot), null); assert.ok(r.sell(lot)); assert.equal(r.wallet,40 + price(lot));
  assert.equal(r.count(fish),1);
  for (const id of ['fish.clownfish','fish.green_turtle','fish.blacktip_shark','fish.eagle_ray','fish.stingray']) {
    r.give(id); assert.ok(r.sell({id,count:1})); assert.equal(price({id}),0);
  }
  assert.ok(r.buy('torch')); assert.ok(items.get('lockpick').later);
  r.credit(1000); assert.equal(r.buy('rod.ocean'),null); assert.ok(r.buy('rod.ocean'));
  assert.equal(r.wallet,1040 + price(lot) - 560); assert.equal(r.rod.level,2);
});
test('day ends on sleep or elapsed play across reloads, permanent upgrade survives both', () => {
  let json;
  const e = new Economy(null, s => json = s);
  assert.equal(e.buy('villa.day'),null); e.credit(2000); assert.ok(e.buy('villa.day'));
  e.advance(DAY - 2);
  const r = new Economy(json); assert.equal(r.advance(1),false); assert.equal(r.advance(1),true);
  assert.equal(r.villa,0); r.buy('villa.day'); assert.equal(r.sleep(),true); assert.equal(r.villa,0);
  r.buy('villa.day'); r.buy('villa.forever'); assert.ok(r.buy('villa.day')); assert.ok(r.buy('villa.forever'));
  r.sleep(); r.advance(DAY * 2); assert.equal(r.villa,'forever');
});
test('loss leaves the wallet, upgrades, rights and stash intact', () => {
  const e = new Economy(); e.credit(1000); e.buy('pack'); e.buy('villa.day'); e.buy('rod.lagoon');
  e.give('medkit'); e.move({ id:'medkit', count:1 }, 'carried'); e.give(fish,3);
  assert.equal(e.loseCarried().length,2); assert.equal(e.used,0); assert.equal(e.rod.level,0);
  assert.equal(e.count('medkit','stash'),1); assert.equal(e.wallet,460); assert.equal(e.villa,DAY); assert.equal(e.limit,18);
});
test('damaged data and legacy pairs including overflow', () => {
  for (const raw of ['{', 'null', '23','{"version":9}', '{"version":1,"carried":[null,{},5],"wallet":-4,"villa":"yes"}']) {
    const e = new Economy(raw); assert.equal(e.wallet,40); assert.equal(e.used,0); assert.equal(e.villa,0);
  }
  const e = new Economy(JSON.stringify([['coffee',2],[fish,4],null,['bad',-5],['冰水',80],['旧物',1]]));
  assert.equal(e.count('coffee'),2); assert.equal(e.count('冰水','stash'),80); assert.equal(e.count('旧物'),1);
  assert.equal(e.sell({id:fish,count:4}),null); assert.equal(e.wallet,84);
});
test('chest rewards with coins and several items commit together', () => {
  const e = new Economy(), prizes = [{id:'medkit',count:1},{id:'lockpick',count:2}];
  e.give('torch',4);
  assert.ok(e.collect(prizes,25)); assert.equal(e.wallet,40); assert.equal(e.count('medkit'),0);
  e.give('torch',-1);
  assert.equal(e.collect(prizes,25),null); assert.equal(e.wallet,65); assert.equal(e.count('medkit'),1);
  assert.equal(e.count('lockpick'),2); assert.ok(e.collect(prizes,-9)); assert.equal(e.wallet,65);
});
test('game.give accepts plain items, reports failure even when ignored, and respects new definitions', () => {
  let json;
  const economy = new Economy(null, s => json = s), messages = [];
  const give = Game.prototype.give.bind({ economy, setHint: (_, m) => messages.push(m) });
  const id = 'bar.coconut';
  give(id, 2);
  assert.equal(itemFor(id).name, id);
  assert.equal(economy.used, 2);
  assert.equal(new Economy(json).count(id), 2);
  assert.ok(economy.buy(id)); assert.ok(economy.sell({ id, count: 1 }));
  const definition = { id, name: '椰子', text: '冰镇', category: '饮料', stack: 3, slots: 2 };
  defineItem(definition);
  assert.equal(itemFor(id).name, '椰子');
  assert.throws(() => defineItem({ ...definition, id: 'bait' }));
  assert.throws(() => defineItem({ ...definition, id: 'bad', stack: 0 }));
  assert.throws(() => defineItem({ ...definition, id: 'bad', slots: -1 }));
  give(id, 13);
  assert.equal(new Economy(json).used, 10);
  assert.deepEqual(messages, []);
  give('another');
  assert.equal(economy.count('another'), 0);
  assert.match(messages[0], /背包已满/);
  assert.equal(give('another', -1), messages[1]);
  assert.ok(give('')); assert.ok(give('pack'));
  assert.equal(give(id, -3), null);
  assert.equal(economy.used, 8);
});

function memory(raw) {
  const data = new Map([['items', raw]]), writes = [];
  return { data, writes, getItem: k => data.get(k) ?? null,
    setItem(k, v) { writes.push([k, v]); data.set(k, v); } };
}
test('preserve unreadable or newer raw text before the first write, only once', () => {
  for (const raw of ['', '{', 'null', '  {"version": 99}  ', '{"version":1,"carried":"broken"}']) {
    const store = memory(raw);
    const e = openEconomy(store, () => {}, assert.fail);
    assert.deepEqual(store.writes[0], ['items.backup', raw]);
    assert.equal(store.writes[1][0], 'items');
    e.give('new'); e.save();
    store.data.set('items', '{bad again');
    openEconomy(store, () => {}, assert.fail);
    assert.equal(store.data.get('items.backup'), raw);
    assert.equal(store.writes.filter(([key]) => key === 'items.backup').length, 1);
  }
  for (const raw of [null, '[["legacy",1]]']) {
    const store = memory(raw);
    openEconomy(store, () => {}, assert.fail);
    const loaded = openEconomy(store, () => {}, assert.fail);
    assert.equal(loaded.count('legacy'), raw ? 1 : 0);
    assert.ok(!store.data.has('items.backup'));
  }
});
test('read and backup failures leave the original untouched even after more saves', () => {
  for (const method of ['getItem', 'setItem']) {
    const store = memory('{');
    let warnings = 0;
    store[method] = () => { throw Error('blocked'); };
    const e = openEconomy(store, () => {}, () => warnings++);
    store.setItem = (k, v) => store.data.set(k, v);
    e.give('new'); e.save();
    assert.equal(e.count('new'), 1);
    assert.equal(store.data.get('items'), '{');
    assert.equal(warnings, 1);
  }
});

test('unregistered things have a common default model, including ids beginning with rod.', async () => {
  const { model } = await import('../src/game/economy/models.ts');
  const a = model('bar.unknown'), b = model('rod.unregistered');
  assert.ok(a.attributes.position.count > 0);
  assert.deepEqual(a.attributes.position.array, b.attributes.position.array);
  assert.ok(a.attributes.position.array.every(Number.isFinite));
});
