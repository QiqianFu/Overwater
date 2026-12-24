import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

registerHooks({ resolve(id, context, next) {
  return next(id.startsWith('.') && !/\.(ts|json)$/.test(id) ? id + '.ts' : id, context);
} });
const { Messages } = await import('../src/game/ui/messages.ts');
const { Economy } = await import('../src/game/economy/logic.ts');

test('新对话立刻顶掉旧的，重复的一句重新计时', () => {
  const m = new Messages();
  m.say('你好'); m.tick(3); m.say('慢慢喝');
  assert.deepEqual(m.dialogue, [{ text: '慢慢喝', left: 4 }]);
  m.tick(3); m.say('慢慢喝'); m.tick(3);
  assert.equal(m.dialogue.length, 1);
  m.tick(1);
  assert.equal(m.dialogue.length, 0);
});

test('五种鱼依次出现，候补不计时，查看只消掉一张', () => {
  const m = new Messages();
  for (const id of ['甲','乙','丙','丁','戊']) m.notify({ kind: 'species', id });
  m.tick(6);
  assert.equal(m.latest('J').notice.id, '丙');
  assert.deepEqual(m.cards.map(c => c.left), [2,2,2,8,8]);
  m.remove(m.latest('J'));
  m.tick(2);
  assert.deepEqual(m.cards.map(c => [c.notice.id, c.left]), [['丁',6],['戊',8]]);
  m.tick(8);
  assert.equal(m.latest('J'), undefined);
});

test('相同渔获合并，刷新倒计时，定位最近入包的一条', () => {
  const m = new Messages(), e = new Economy();
  e.onReward = n => m.notify(n);
  e.give('fish.trevally', 1, 390);
  m.tick(5);
  e.collect([{id:'coffee', count:1}, {id:'fish.trevally', count:2, mm:410}], 7);
  assert.equal(e.list().length, 3);
  assert.equal(m.cards.length, 3);
  assert.deepEqual(m.latest('B').notice, {kind:'item',id:'fish.trevally',count:3,mm:410});
  assert.equal(m.latest('B').left, 6);
  e.give('可乐');
  assert.equal(m.latest('B').notice.id, '可乐');
  m.tick(6);
  assert.deepEqual(m.cards.map(c => c.left), [6]);
});

test('交易提交后发放，失败、存取、消耗和读档不发', () => {
  const events = [];
  let raw;
  const e = new Economy(null, json => raw = json);
  e.onReward = n => {
    assert.equal(new Economy(raw).wallet, e.wallet);
    events.push(n);
  };
  assert.ok(e.collect([{id:'coffee',count:1},{id:'torch',count:5}], 20));
  assert.ok(e.buy('rod.lagoon'));
  assert.ok(e.sell({id:'fish.trevally',count:1}));
  assert.deepEqual(events, []);
  e.credit(300);
  e.buy('pack');
  e.buy('pack');
  e.give('fish.trevally');
  e.sell(e.list()[0]);
  e.give('coffee');
  e.move(e.list()[0], 'carried');
  e.move(e.list('stash')[0], 'stash');
  e.give('coffee', -1);
  e.save();
  assert.deepEqual(events.map(n => n.id ?? n.amount), [300,'pack','fish.trevally',36,'coffee']);
});

test('睡醒和自然到期都只提醒一次', () => {
  const e = new Economy();
  let expired = 0;
  e.onExpiry = () => expired++;
  e.buy('villa.day'); e.sleep(); e.sleep();
  assert.equal(expired, 1);
  e.credit(40); e.buy('villa.day'); e.advance(2700); e.sleep();
  assert.equal(expired, 2);
});

test('面板期间可排队，短片期间丢弃新消息', () => {
  const m = new Messages();
  m.say('早安'); m.setHint('lamp', '开灯', {seconds: 3});
  m.notify({kind:'money',amount:10});
  m.tick(1);
  m.frozen = true;
  m.notify({kind:'item',id:'coffee',count:1}); m.tick(30);
  m.frozen = false;
  m.film = true;
  m.notify({kind:'species',id:'fry'}); m.say('晚安'); m.setHint('lamp',null); m.tick(30);
  assert.deepEqual(m.cards.map(c => c.left), [5,6]);
  assert.deepEqual(m.dialogue, [{text:'早安',left:3}]);
  assert.equal(m.first.left, 2);
});

test('只显示优先级最高的两条，撤回后恢复，没变化就不刷新', () => {
  const m = new Messages();
  m.setHint('hands', '收起', {seconds: 2});
  m.setHint('rest', '睡觉', {priority:55});
  m.setHint('use', '开灯', {priority:60});
  m.changed = false;
  for (let i = 0; i < 600; i++) {
    m.setHint('use','开灯',{priority:60});
    m.tick(1/60);
  }
  assert.equal(m.changed, false);
  assert.equal(m.first.text, '开灯');
  assert.equal(m.second.text, '睡觉');
  m.setHint('rest',null);
  assert.equal(m.second.left, 2);
  m.tick(2);
  assert.equal(m.second, undefined);
});

test('准星、仪表与提醒互不挤占，撬锁优先于 E', () => {
  const m = new Messages();
  m.setHint('use','E 开门',{area:'focus',priority:60});
  m.setHint('pick','正在撬锁',{area:'focus',progress:.42,priority:100});
  m.setHint('water','潜水',{area:'meter'});
  m.setHint('alert','逆行',{area:'warning',seconds:2});
  m.setHint('reward','已到站');
  assert.equal(m.areas.get('focus').progress,.42);
  assert.equal(m.areas.get('meter').text,'潜水');
  assert.equal(m.first.text,'已到站');
  m.tick(2); m.setHint('pick',null);
  assert.ok(!m.areas.has('warning'));
  assert.equal(m.areas.get('focus').text,'E 开门');
});

test('持续上报的操作会淡出，按住 Q 或遇到状况可重看，离开即撤回', () => {
  const m = new Messages();
  for (let i=0;i<30;i++) {
    m.setHint('drive','W 加速',{area:'help',seconds:3});
    m.tick(.1);
    if (i===28) assert.ok(m.fading);
  }
  assert.equal(m.areas.has('help'),false);
  m.help(true); m.tick(15);
  assert.equal(m.areas.get('help').text,'W 加速');
  m.help(false); assert.equal(m.areas.has('help'),false);
  m.remind('drive');
  assert.equal(m.areas.get('help').left,4);
  m.setHint('drive',null);
  m.help(true); assert.equal(m.areas.has('help'),false);
});
