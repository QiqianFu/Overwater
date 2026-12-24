import * as T from 'three/webgpu';
import { CAMERA_ONLY } from '../../../world/chunks';
import type { Game } from '../../game';
import { PRIORITY } from '../../hands/rig';
import { Pose, type Side } from '../../hands/pose';
import { RULES, type Chest, type Weapon, type WeaponView } from '../types';
import { cuffs, finish, knife, muzzle, pick, pistol, plierHalf, rake } from './models';
import { createChest } from './chest';
import { effects } from './effects';
import * as pose from './poses';

const V = T.Vector3, Q = T.Quaternion, { sin, cos, PI, min, max } = Math;
const { smoothstep: ease, clamp } = T.MathUtils;
const windowed = (t:number, a:number,b:number,c:number,d:number) => ease(t,a,b)*(1-ease(t,c,d));
const duration = { fire: RULES.pistol.every, dry: .21, reload: RULES.pistol.reload, stab: RULES.knife.seconds, cuffs: RULES.cuff.seconds };
type Move = keyof typeof duration;
const up = new V(0,1,0), xAxis = new V(1,0,0);
const seated = .6*duration.reload, strike = .44*duration.stab;

// Keep the preloaded set for the lifetime of the game, like the held meshes.
let preload: Chest | undefined;

export function createWeapons(game: Game): WeaponView {
  const { hands, ctx: { scene } } = game;
  const { material, glow } = finish(hands.light);
  const gun = pistol(material), blade = new T.Mesh(knife(),material), chain = cuffs(material);
  const tools = [new T.Mesh(pick(1),material),new T.Mesh(pick(-1),material)];
  const cutters = [new T.Mesh(plierHalf(1),material),new T.Mesh(plierHalf(-1),material)];
  const fx = effects(material), all = [gun.body,blade,chain.pair,...tools,...fx.parts,...cutters];
  const root = new T.Group(); root.name = 'raid weapons';
  root.add(...all);
  root.traverse(o => { o.layers.set(CAMERA_ONLY); o.receiveShadow = true; });
  // Render the real geometries once, out of sight, even if the raid is inactive during loading.
  const sample = preload ??= createChest();
  const warm = new T.Group();
  for(const obj of [root,sample.object]) obj.traverse(o => {
    if (!(o instanceof T.Mesh)) return;
    const mesh = new T.Mesh(o.geometry,o.material);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.layers.set(CAMERA_ONLY);
    mesh.position.y = -500; mesh.scale.setScalar(.001); warm.add(mesh);
  });
  warm.children[0].onAfterRender = () => { warm.removeFromParent(); };
  scene.add(warm);
  for (const id of ['pliers','raidtorch']) game.messages?.picture?.(id);

  const cuffAt = new V(), at = new V(), rot = new Q(), euler = new T.Euler(0,0,0,'YXZ');
  const left = new Pose(-1), right = new Pose(1), transition = new Pose(-1);
  const grip = new Pose(1), support = new Pose(-1);
  const rack = new Pose(-1), handle = new Pose(1), picks = [new Pose(1),new Pose(-1)];
  pose.shooting(grip,0,0); pose.support(support);
  pose.rack(rack); pose.blade(handle);
  for (const p of picks) pose.picking(p);
  const grips = [new Pose(1),new Pose(-1)], hinge = new V(), twist = new Q(), axis = new V(0,0,1);
  for (const p of grips) pose.cutting(p);
  let cutting = false, snapped = false;
  const bases = [new V(),new V()], turns = [new Q(),new Q()], target = new V(), tip = new V();
  let held: Weapon|null = null, shown: Weapon|null = null, raised = 0, clock = 0;
  let move: Move|null = null, elapsed = 0, callback: (()=>void)|undefined;
  let picking: number|null = null, lock: T.Vector3|undefined, smoke = 9, active = false;
  let key = '';

  function begin(name: Move, fn?: ()=>void) {
    move = name; elapsed = 0; callback = fn;
    if (name==='fire') { smoke = 0; fx.start(); }
  }
  function advance(dt: number) {
    clock += dt; elapsed += dt; smoke += dt;
    if (move) {
      const due = move==='stab' ? strike : move==='reload' ? seated : duration[move];
      if (elapsed+1e-7>=duration[move] && move!=='cuffs') move = null;
      if (callback && elapsed+1e-7>=due) { const done = callback; callback = undefined; done(); }
    }
    if (!shown) shown = held;
    if (shown && shown!==held && !move) {
      raised = max(0,raised-dt/.32);
      if (!raised) shown = held;
    } else if (shown) raised = min(1,raised+dt/.4);
  }

  function gunPose(t: number, lower: number) {
    const load = move==='reload' ? t*1.7/duration.reload : 0, cant = windowed(load,0,.32,1.38,1.7);
    const fire = move==='fire', pull = fire || move==='dry' ? windowed(t,0,.025,.09,.2) : 0;
    const kick = fire ? windowed(t,0,.055,.055,.256) : -.018*pull;
    const back = fire ? windowed(t,0,.04,.045,.108) : windowed(load,1.24,1.36,1.36,1.43);
    const { walk, run, phase } = hands.gait, gait = walk*(1-cant);
    const sway = sin(PI*phase)*gait, drop = (118+34*run)*gait;
    at.set(1.4*sin(clock*1.75)+gait*(110+47*run)+sway*(8+16*run)+83*cant+125*lower,
      -98+1.2*sin(clock*2.4)-drop+9*run*gait*cos(2*PI*phase)+25*cant+6*kick-342*lower,
      -555+gait*(40+57*run)+101*cant+27*kick+174*lower);
    rot.setFromEuler(euler.set(-.012+.15*kick-(.13+run*.08)*gait-.48*lower+.23*cant,
      .27*gait+.77*cant+.03*kick,.45*cant-.16*gait-.04*kick));
    gun.slide.position.z = 30*back;
    gun.trigger.rotation.x = -.18*pull;
    gun.hammer.rotation.x = -.74*windowed(t,0,.02,.031,fire?.07:.15)*Number(fire || move==='dry');
    if (cant || pull) pose.shooting(right,pull,cant);
    else right.copy(grip);
    left.copy(support);
    const mag = gun.magazine.position;
    mag.set(0,0,0);
    if (load>0) {
      // Follow the old magazine out of the picture. The fresh one enters on the same axis.
      const out = windowed(load,.245,.585,.64,1.02), clear = windowed(load,.39,.61,.66,.84);
      mag.set(-88*clear,-295*out,0).applyAxisAngle(xAxis,rake);
      pose.magazine(transition,mag);
      const cup = 1-windowed(load,.255,.41,.86,1.02);
      transition.v[1] -= 48*cup;
      transition.v[2] += 7*cup;
      const release = windowed(load,0,.24,1.035,1.245);
      pose.blend(left,transition,release);
      const racking = windowed(load,1.04,1.245,1.4,1.69);
      transition.copy(rack);
      transition.v[2] += 30*back;
      pose.blend(left,transition,racking);
      // Clear the knuckles on the way over the slide and on the way down.
      const pass = windowed(load,1.035,1.145,1.145,1.245)+windowed(load,1.4,1.53,1.53,1.69);
      left.v[0] -= 100*pass;
      left.v[1] += 54*pass;
      left.v[0] -= 23*windowed(load,0,.115,.115,.24);
    }
  }

  function knifePose(t: number, lower: number) {
    const { walk, run, phase } = hands.gait;
    const stab = move==='stab' ? windowed(t,.04,strike,strike,duration.stab) : 0;
    const wind = move==='stab' ? windowed(t,0,.07,.07,.16) : 0;
    const swing = sin(PI*phase)*walk;
    at.set(142+17*swing+32*wind+65*lower,-187+3*sin(clock*2)-walk*(32+42*run)+swing*13-307*lower,
      -420+28*wind+24*run*swing+92*lower);
    rot.setFromEuler(euler.set(-.56-.22*walk-.38*lower+.25*wind,.55+.12*run,.22+.16*walk));
    if (stab>0) {
      const p = hands.toView(target,tip);
      p.z = min(-360,p.z);
      const z = min(536,max(375,-p.z-208));
      p.multiplyScalar(-z/p.z); p.x = clamp(p.x,-220,220); p.y = clamp(p.y,-250,140);
      // Come in from the lower right. The point lands on the target ray but
      // the hilt never hides the blade, even when aiming straight ahead.
      const base = p.clone().add(new V(119,-79,18));
      at.lerp(base,stab);
      const ray = p.normalize(), along = base.dot(ray);
      const distance = along+Math.sqrt(max(0,214**2-base.lengthSq()+along**2));
      const thrust = new Q().setFromUnitVectors(up,ray.multiplyScalar(distance).sub(base).normalize());
      thrust.multiply(new Q().setFromAxisAngle(up,-.81));
      rot.slerp(thrust,stab);
    }
    right.copy(handle);
  }

  // Project the lock onto the plane of the tool tips. A few degrees of slip
  // beyond the reach of the wrists give the player time to turn back.
  const aim = new V();
  function strayed(point: T.Vector3) {
    const ray = hands.toView(point,tip);
    aim.copy(ray).multiplyScalar(575/max(1,-ray.z));
    aim.set(clamp(aim.x,-228,228),clamp(aim.y,-212,124),-575);
    if (ray.z>=0) return 1;
    const slip = ray.angleTo(aim);
    return slip<1e-6 ? 0 : min(1,slip/.095);
  }

  function cutPose(u: number) {
    const t = u*RULES.pliers.seconds, reach = ease(t,0,.37);
    const bite = ease(u,.22,.46), force = ease(u,.45,.84), snap = ease(u,.835,.877);
    const strain = sin(51*t)*windowed(u,.57,.76,.83,.87);
    const angle = .265-.123*bite-.042*force-.1*snap+.032*ease(u,.93,1);
    const kick = windowed(u,.84,.891,.891,1);
    // Twist about the line from the handles to the lock. Both jaws share one pin.
    rot.setFromEuler(euler.set(-.72-.15*reach+.12*kick,.05-.14*force,.09-.22*force+.16*kick));
    rot.multiply(twist.setFromAxisAngle(up,-.18+.73*force+.014*strain-.3*snap));
    hinge.set(0,-55,0).applyQuaternion(rot).add(aim);
    hinge.y -= 145*(1-reach)+22*kick;
    hinge.z += 90*(1-reach)+43*kick+62*ease(u,.92,1);
    for (const [i,p] of [right,left].entries()) {
      turns[i].setFromAxisAngle(axis,p.side*angle).premultiply(rot);
      bases[i].copy(hinge);
      p.copy(grips[i]).move(turns[i],hinge);
    }
  }

  function lockPose(u: number) {
    if (lock) strayed(lock); else aim.set(0,-93,-575);
    if (cutting) return cutPose(u);
    const t = u*RULES.pick.seconds, reach = ease(t,0,.38);
    for (const [i,p] of [right,left].entries()) {
      const s = p.side, feel = s>0 ? .09*sin(13*t)+.04*sin(25*t) : .03*sin(t*4);
      turns[i].setFromEuler(euler.set(-1.2+.08*s+feel,s*.64,.23*sin(6*t)+s*.1));
      bases[i].copy(aim).addScaledVector(new V(0,1,0).applyQuaternion(turns[i]),-104+feel*20);
      bases[i].y += 3*s-88*(1-reach);
      bases[i].x += s*(-4+64*(1-reach));
      p.copy(picks[i]).move(turns[i],bases[i]);
    }
  }
  function cuffPose(t: number) {
    const u = ease(t,0,.5);
    at.set(0,-201+66*u+2*sin(clock*2),-351-74*u);
    rot.setFromEuler(euler.set(.19,0,0));
    const cuffAngle = 1.43*(1-ease(t,.49,.765));
    for(const [i,p] of [right,left].entries()) {
      pose.bound(p,u); p.v[0] += p.side*72*(1-u);
      p.move(rot,at); chain.bows[i].rotation.z = -p.side*cuffAngle;
    }
  }

  function claim(p: Pose) {
    const side: Side = p.side;
    hands.claim(side,{key, priority: PRIORITY.act+1, ease: key==='raid cuffs' ? .42 : .31, still:true, viewOnly:true,
      write(out) { out.copy(p); out.aim = 1; out.real = 0; }});
  }
  function clear() {
    active = false; root.removeFromParent(); glow.value = hands.mesh.flash.value = 0;
  }
  function update(dt: number) {
    if (!held && !shown && !move && picking===null) { if (active) clear(); return; }
    advance(dt);
    if (!shown && !move && picking===null) { clear(); return; }
    if (!active) { active = true; scene.add(root); }
    const cuff = move==='cuffs';
    key = cuff ? 'raid cuffs' : picking!==null ? (cutting?'raid pliers':'raid pick') : 'raid '+shown;
    const both = cuff || picking!==null || shown==='pistol';
    if (cuff) cuffPose(elapsed);
    else if (picking!==null) lockPose(picking);
    else {
      const lower = 1-ease(raised,.08,1);
      if (shown==='pistol') gunPose(elapsed,lower); else knifePose(elapsed,lower);
      // The tip, including the complete reach of a thrust, stays inside the player's 28 cm clearance.
      if (shown==='pistol') tip.copy(muzzle); else tip.set(0,214,4);
      tip.applyQuaternion(rot).add(at);
      at.z += max(0,-tip.z-740);
      right.move(rot,at); if (both) left.move(rot,at);
    }
    claim(right); if (both) claim(left);
  }
  function late() {
    if (!active) return;
    for(const o of all) o.visible = false;
    glow.value = hands.mesh.flash.value = 0;
    if (hands.arm(1).key!==key) return;
    if (move==='cuffs') {
      chain.pair.visible = elapsed>=.32;
      const lift = ease(elapsed,.32,.5);
      cuffAt.copy(at).y -= 190*(1-lift);
      hands.carry(chain.pair,1,cuffAt,rot);
    } else if (picking!==null) {
      // During the lift both halves follow one wrist so the pivot stays together.
      if (cutting && picking*RULES.pliers.seconds<.24) return;
      (cutting?cutters:tools).forEach((tool,i) => {
        tool.visible = true; hands.carry(tool,cutting || i===0?1:-1,bases[i],turns[i]);
      });
    } else if (shown) {
      const obj = shown==='pistol' ? gun.body : blade;
      obj.visible = true; hands.carry(obj,1,at,rot);
      if (shown==='pistol') {
        const heat = 1-ease(smoke,.016,.065);
        glow.value = 4*heat; hands.mesh.flash.value = .96*heat;
        if (smoke<.35) fx.show(smoke,gun.body,hands.view);
      }
    }
  }
  return {
    get held() { return held; },
    get ready() { return !!held && held===shown && raised===1 && !move && picking===null && hands.arrived(1,'raid '+held); },
    take(w) { if (move!=='cuffs') held = w; },
    fire(empty) { if (this.ready && held==='pistol') begin(empty?'dry':'fire'); },
    reload(_rounds,done) { if (this.ready && held==='pistol') begin('reload',done); },
    stab(at,hit) { if (this.ready && held==='knife') { target.copy(at); begin('stab',hit); } },
    cuffed(done) { held = shown = null; raised = 0; picking = null; begin('cuffs',done); },
    strayed,
    picking(progress,at,tool='pick') {
      if (picking===null || progress===null || !cutting) snapped = false;
      cutting = tool==='pliers'; picking = progress;
      if (at || progress===null) lock = at;
      if (cutting && progress!==null && progress>=.84 && !snapped) {
        snapped = true;
        game.raid?.sound.play('snip',lock);
      }
    },
    reset() { move = held = shown = picking = null; lock = callback = undefined; raised = 0; smoke = 9; clear(); },
    update, late,
  };
}
