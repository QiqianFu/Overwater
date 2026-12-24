import * as THREE from 'three/webgpu';
import type { Game } from '../../game';
import { createGuards } from './index';
import * as zone from '../zone';

// Only for guards.html, the page for trying the guards out: the normal game never loads this file.
// It waits for the game, makes the guards and lets them run; `?guards=<seed>` starts a raid at once, `&hits=1` draws where they can be hit.
const w = window as unknown as { island?: { game?: Game }; ready?: boolean; lab?: unknown };
const wait = setInterval(() => {
  const game = w.island?.game; if (!game || !w.ready) return; clearInterval(wait);
  const q = new URLSearchParams(location.search), guards = createGuards(game), log: string[] = [], marks = new THREE.Group(); game.ctx.world.scene.add(marks);
  guards.on = { seen: (g) => log.push(`seen ${g.id}`), lost: () => log.push('lost'), caught: (g) => log.push(`caught ${g.id}`) };
  const lab = { guards, log, THREE, zone, manual: false, hits: q.get('hits') === '1' };
  game.systems.push({ update(dt) {
    if (!lab.manual) guards.update(dt); marks.clear(); if (!lab.hits || !guards.squad) return;
    const m = new THREE.MeshBasicMaterial({ color: 0x40ff80, wireframe: true });
    for (const g of guards.squad.men) { if (g.position.distanceTo(game.ctx.camera.position) > 25) continue; const o = guards.volumes(g);
      const head = new THREE.Mesh(new THREE.SphereGeometry(o.r, 10, 8), m); head.position.copy(o.head); const body = new THREE.Mesh(new THREE.CapsuleGeometry(o.wide, o.a.distanceTo(o.b), 4, 10), m); body.position.copy(o.a).lerp(o.b, 0.5); body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), o.b.clone().sub(o.a).normalize()); marks.add(head, body); }
  } });
  if (q.has('guards')) guards.start(Number(q.get('guards')) || 1);
  w.lab = lab;
}, 100);
