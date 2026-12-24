import * as THREE from 'three/webgpu';
import { MAT, type Spot } from '../../assets/kit';
import type { DoorGroup, Room } from '../../world/rooms';
import type { Game, GameSystem, Interaction } from '../game';
import { admitted, locked, secureVilla } from '../economy/access';
import { Resting, poseOf } from './poses';
import { NAMES } from '../../world/names';
import { t } from '../../world/language';

const NEAR = 22, GUESTS = /_villa|_suite|_residence/;
/** What the minibar holds: the id of the item, and what is offered. */
const DRINKS = [['冰水', t('一瓶冰水', 'a bottle of iced water')], ['可乐', t('一罐可乐', 'a can of cola')], ['腰果', t('一小包腰果', 'a packet of cashews')], ['巧克力', t('一块巧克力', 'a bar of chocolate')]] as const;

/** Guest villas: doors, furniture to lie and sit on, lamps, screens, fan, minibar, coffee. */
export function create(game: Game): GameSystem {
  const look = new THREE.Vector3(), ahead = new THREE.Vector3();
  const { world, walker, input, camera } = game.ctx, { rooms } = world, sets = new Map<Room, Interaction[]>(), active = new Set<Room>();
  let rest: Resting | null = null, clock = 0, hinted = false, brewing = 0;
  rooms.raidMode(false);
  let handle: { room: Room; g: DoorGroup; at: THREE.Vector3 } | null = null;
  const sound = (p: THREE.Vector3, strength = 0.6) => world.sound.play('doorOpen', { position: p.toArray(), strength });

  const middle = (room: Room, g: DoorGroup, out: THREE.Vector3) => {
    let best = Infinity; const p = new THREE.Vector3();
    for (const l of g.leaves) { l.geometry.boundingBox!.getCenter(p).applyMatrix4(l.group.matrix).applyMatrix4(room.placed.matrix); const d = p.distanceToSquared(camera.position); if (d < best) { best = d; out.copy(p); } }
    if (!g.cabinet) out.y = Math.min(out.y, camera.position.y - 0.2);
    return out;
  };
  const useDoor = (room: Room, g: DoorGroup, at: THREE.Vector3) => {
    if (room.placed.item.id === 'wv_316' && !room.open && !g.goal) return;
    if (locked(game, room, g)) { game.say(t(`309 号水屋的房卡在${NAMES.shop.zh}有售，就是潜水中心旁边的纪念品店。`, `Key cards for Water Villa 309 are sold at ${NAMES.shop.en}, the souvenir shop beside the dive centre.`)); game.guide('villa'); return; }
    if (room.blocked && g.id === 'entrance') { game.say(t('这扇门外是隔墙，请从露台玻璃门出去。', 'There’s only a dividing wall outside this door. Please use the glass door to the deck.')); return; }
    if (room.beach && (!room.resident || room.waking) && !room.contains(room.local(camera.position))) {
      room.beach.requested = room; handle = { room, g, at: at.clone() }; return;
    }
    const open = g.goal < 0.5;
    room.setDoor(g, open, acts()?.door(room, g, open) ?? 0);
    sound(at, g.cabinet ? 0.3 : g.glazed ? 0.55 : 0.7);
  };

  /** Hands may be missing in a test without them. */
  const acts = () => game.hands.acts, inHand = (id: string, from: THREE.Vector3) => game.hands.items?.take(id, from);

  const stand = () => { rest?.rise(); };
  const lie = (room: Room, s: Spot) => {
    const shower = s.kind === 'shower' ? room.showers.find((w) => w.spot === s.id) : null; if (shower) { const m = shower.mesh, on = () => { if (rest?.spot === s) m.visible = true; }; const tap = new THREE.Vector3(...s.look).applyMatrix4(room.placed.matrix); if (acts()) acts().touch(tap, on); else on(); }
    rest = new Resting(room, s, walker, input.intent, () => { if (game.vehicle === rest) game.vehicle = null; rest = null; if (shower) shower.mesh.visible = false; });
    game.vehicle = rest;
  };

  /** Everything that can be used in one building. */
  const build = (room: Room) => {
    const list: Interaction[] = [], at = (s: Spot, up = 0) => new THREE.Vector3(...s.at).applyMatrix4(room.placed.matrix).add(new THREE.Vector3(0, up, 0));
    // while the house is locked up, nothing in it can be used from outside, not even through a wall
    const add = (i: Interaction, exterior = false) => {
      const { prompt } = i;
      if (room.module.shut && room.within(i.position)) i.prompt = () => room.sealed ? null : prompt();
      // The TV and cabinet of the next key are within reach through the party wall.
      if (room.suite && !exterior)
        i.prompt = () => room.contains(room.local(camera.position,look)) ? prompt() : null;
      list.push(i);
    };
    for (const g of room.doors) {
      const p = new THREE.Vector3(), blocked = room.blocked && g.id === 'entrance';
      const number = room.beach && (g.id === 'deck' || g.id === 'entrance') ? room.placed.item.id.slice(3) : '';
      add({
        id: `${room.placed.item.id}.door.${g.id}`, get position() { return middle(room, g, p); },
        radius: g.cabinet ? 1.6 : 1.9, sight: true,
        prompt: () => {
          if (blocked) return room.contains(room.local(camera.position, look)) ? t('查看房门', 'Try the door') : null;
          if (room.placed.item.id === 'wv_316' && !room.open && !g.goal) return null;
          if (locked(game, room, g)) return t('查看水屋门锁', 'Check the villa door');
          const shut = g.goal > 0.5, name = g.name.replace(t(/^\d+ 入口$/, /^\d+ entrance$/), t('房门', 'door'));
          return t(`${shut ? '关上' : '打开'}${number && number + ' 号'}${name}`, `${shut ? 'Close' : 'Open'} the ${name}${number && ' of ' + number}`);
        },
        act: () => useDoor(room, g, p),
      }, room.outdoors.includes(g));
    }
    for (const s of room.module.spots) {
      const id = `${room.placed.item.id}.${s.id}`, pose = poseOf(s), p = at(s, pose ? 0.25 : 0);
      if (pose) { add({ id, position: p, radius: s.kind === 'bed' || s.kind === 'pool' ? 2.9 : 1.8, sight: s.kind !== 'pool', prompt: () => pose.act, act: () => lie(room, s) }); continue; }
      // what is reached from across the room wants a straight look
      const aimed = () => look.subVectors(p, camera.position).angleTo(camera.getWorldDirection(ahead)) < 0.38;
      const switchable = (radius: number, prompt: () => string | null, act: () => void) => add({ id, position: p, radius, sight: true, get fromVehicle() { return !!rest; }, prompt, act });
      if (s.kind === 'lamp') { const lamps = room.lamps.filter((l) => l.at.distanceTo(new THREE.Vector3(...s.at)) < 0.6); if (lamps.length) switchable(1.9, () => t(`${room.isOn(lamps[0]) ? '关' : '开'}${s.name}`, `Switch ${room.isOn(lamps[0]) ? 'off' : 'on'} the ${s.name}`), () => { const on = !room.isOn(lamps[0]); acts().touch(p, () => room.setLamps(lamps, on)); }); }
      if (s.kind === 'tv') { const tv = room.screens.find((v) => v.spot === s.id); if (tv) switchable(3.4, () => (aimed() ? t(`${tv.on ? '关' : '开'}电视`, `Switch ${tv.on ? 'off' : 'on'} the TV`) : null), () => { tv.on = !tv.on; tv.mesh.visible = tv.on; acts().click(p); }); }
      if (s.kind === 'fan') { const fan = room.fans.find((v) => v.spot === s.id); if (fan) switchable(3.6, () => (aimed() ? t(`${fan.on ? '关' : '开'}${s.name}`, `Switch ${fan.on ? 'off' : 'on'} the ${s.name}`) : null), () => { fan.on = !fan.on; acts().click(p); }); }
      if (s.kind === 'basin') switchable(1.7, () => t('洗把脸', 'Wash your face'), () => { acts().wash(); game.say(t('冷水拍在脸上，清清爽爽。', 'Cold water on your face. Much better.')); });
      if (s.kind === 'coffee') {
        let ready = 0; switchable(1.5, () => (ready > performance.now() ? null : ready ? t('端起咖啡', 'Take the coffee') : t('煮咖啡', 'Make coffee')), () => {
          if (ready) { const error = game.give('coffee'); if (error) return; ready = 0; inHand('coffee', p); game.say(t('咖啡真香。', 'That coffee smells good.')); return; }
          acts().touch(p); brewing = ready = performance.now() + 5000;
        });
      }
      if (s.kind === 'minibar' || s.kind === 'wardrobe') {
        const q = new THREE.Vector3(...s.at), g = room.doors.filter((d) => d.cabinet).sort((a, b) => a.cabinet!.distanceToPoint(q) - b.cabinet!.distanceToPoint(q))[0]; let n = 0;
        if (!g || g.cabinet!.distanceToPoint(q) > 0.6) continue;
        const inside = g.cabinet!.getCenter(new THREE.Vector3()).applyMatrix4(room.placed.matrix);
        // the doors are offered by themselves; what is inside once they stand open
        add({ id, position: inside, radius: 1.9, prompt: () => (g.at < 0.9 || room.beach && !room.contains(room.local(camera.position,look)) ? null : s.kind === 'minibar' ? t(`拿${DRINKS[n % DRINKS.length][1]}`, `Take ${DRINKS[n % DRINKS.length][1]}`) : t('披上浴袍', 'Put on the bathrobe')), act: () => { if (s.kind === 'minibar') { const id = DRINKS[n % DRINKS.length][0], error = game.give(id); if (error) return; n++; inHand(id, inside); } else { acts().offer(inside, undefined, false); game.say(t('浴袍又软又干爽。', 'The bathrobe is soft and dry.')); } } });
      }
    }
    return list;
  };
  for (const r of rooms.list) sets.set(r, build(r));

  // the doors of everybody else: found in the model, as the glazed front and, for villas over the sea, the entrance
  const doors: THREE.Vector3[] = [], fronts = new Map<string, THREE.Vector3[]>();
  for (const p of world.placed) if (!p.prop && !p.asset.room && !rooms.villa(p.item.id) && !(rooms.suites && p.asset.name === 'beach_suite' && !p.item.scale) && GUESTS.test(p.asset.name)) {
    let local = fronts.get(p.asset.name);
    if (!local) {
      const g = p.asset.levels[1], pos = g.getAttribute('position'), nor = g.getAttribute('normal'), mat = g.getAttribute('mat'), found: THREE.Vector3[] = []; local = found;
      for (let i = 0; i < pos.count; i += 3) if (Math.floor(mat.getX(i) + 0.5) === MAT.glass && nor.getZ(i) > 0.9) { const c = new THREE.Vector3((pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, 0, (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3); c.y = (p.asset.meta.overwater ? 1.7 : 0.35) + 1.3; if (found.every((f) => f.distanceTo(c) > 1.2)) found.push(c); }
      if (p.asset.name === 'water_villa') found.push(new THREE.Vector3(0, 3, -4.9));
      fronts.set(p.asset.name, found);
    }
    for (const c of local) doors.push(c.clone().applyMatrix4(p.matrix));
  }
  const foreign = new THREE.Vector3(0, -99, 0); let knocked = 0;
  game.interactions.add({ id: 'other-room', position: foreign, radius: 1.7, prompt: () => (performance.now() < knocked ? null : t('敲门', 'Knock')), act: () => { knocked = performance.now() + 6000; game.say(t('这是别人的房间。', 'This is somebody else’s room.')); } });

  const lightsHere = () => { const r = rooms.current, c = rooms.inside; if (!r || c < 0) return null; const box = r.chambers[c].box; return { r, lamps: r.lamps.filter((l) => r.module.lights[l.index].kind !== 'lamp' && box.distanceToPoint(l.at) < 0.3) }; };

  return {
    update(dt) {
      const raid = !!(game.raid && 'state' in game.raid && game.raid.state);
      if (rooms.beach && raid !== rooms.beach.raid) { rooms.raidMode(raid); world.light.shadows.renew(); }
      if (handle) {
        const { room, g, at } = handle;
        if (raid || game.mode || game.vehicle || camera.position.distanceTo(at) > 2.1) handle = null;
        else if (room.resident && !room.waking) { handle = null; useDoor(room,g,at); }
        if (!handle) room.beach!.requested = undefined;
        game.setHint('villa.handle', handle ? t('正在转动门把手', 'Turning the handle') : null, { area: 'focus', priority: 65 });
      }
      if ((clock += dt) > 0.3) {
        clock = 0;
        for (const r of rooms.list) {
          if (r.placed.item.id !== 'wv_316') r.open = admitted(game, r);
          const near = !raid && r.lod.position.distanceToSquared(camera.position) < (r.beach ? 11*11 : NEAR*NEAR);
          if (near) secureVilla(game, r);
          if (near === active.has(r)) continue;
          if (near) active.add(r); else active.delete(r);
          for (const i of sets.get(r)!) if (near) game.interactions.add(i); else game.interactions.delete(i);
        }
        let best = 16; foreign.set(0, -99, 0); for (const d of doors) { const s = d.distanceToSquared(camera.position); if (s < best) { best = s; foreign.copy(d); } }
        if (rooms.inside >= 0 && !hinted) { hinted = true; game.setHint('lamp', t('L  开关灯', 'L  Lights'), { seconds: 4 }); }
      }
      if (rest && game.vehicle !== rest) { rest = null; for (const r of rooms.list) for (const s of r.showers) s.mesh.visible = false; } // something else took over
      const rise = game.focused ? 'W' : 'E';
      game.setHint('rest', rest?.settled ? rise + (rest.spot.kind === 'bed' ? t(' 起床', ' Get up') : t(' 起身', ' Stand up')) : null, { area: game.focused ? 'help' : 'focus', priority: 55 });
      game.setHint('sleep', rest?.settled && rest.spot.kind === 'bed' ? t('R 睡一觉', 'R Sleep') : null, { priority: 55 });
      if (brewing && !game.messages.film) {
        const left = brewing - performance.now();
        game.setHint('coffee', left > 0 ? t('正在煮咖啡', 'Brewing coffee') : null, { area: 'meter', progress: 1 - left / 5000 });
        if (left <= 0) brewing = 0;
      }
    },
    key(code, down) {
      if (!down) return false;
      if (code === 'KeyL') { const h = lightsHere(); if (h?.lamps.length) { h.r.setLamps(h.lamps, !h.lamps.some((l) => h.r.isOn(l))); return true; } }
      if (!rest || game.vehicle !== rest) return false;
      if (code === 'KeyR' && rest.spot.kind === 'bed' && rest.settled) {
        void game.fade(1.4, () => { game.economy?.sleep(); game.say(game.sleep?.() ?? t('睡了一觉，听着海浪醒来。', 'You slept, and woke to the sound of the waves.'), 4); }); return true;
      }
      if ((code === 'KeyE' && !game.focused) || /^(Key[WASD]|Arrow\w+|Space)$/.test(code)) { stand(); return true; }
      return false;
    },
  };
}
