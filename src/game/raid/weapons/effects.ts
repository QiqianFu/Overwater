import * as T from 'three/webgpu';
import { uv, uniform, vec3 } from 'three/tsl';
import { casing, muzzle } from './models';

// Two feathered camera-facing wisps and the hot centre. No scene lights or textures.
function puff(hot: boolean) {
  const m = new T.MeshBasicNodeMaterial({ transparent:true,depthWrite:false,side:T.DoubleSide });
  const alpha = uniform(0), xy = uv().sub(.5);
  const theta = xy.x.atan(xy.y);
  const rays = theta.mul(6).sin().mul(.17).add(theta.mul(11).sin().mul(.095));
  const d = xy.length().mul(2).mul(rays.add(1));
  m.colorNode = hot ? vec3(7,2.3,.36).mul(d.oneMinus().max(0)) : vec3(.48,.46,.41);
  m.opacityNode = d.oneMinus().max(0).pow(hot ? 1.45 : 2).mul(alpha);
  if (hot) m.blending = T.AdditiveBlending;
  const mesh = new T.Mesh(new T.PlaneGeometry(),m);
  return { mesh, alpha };
}

export function effects(material: T.Material) {
  const shell = new T.Mesh(casing(),material), flash = puff(true), cloud = [puff(false),puff(false)];
  const parts = [shell,flash.mesh,...cloud.map(q=>q.mesh)];
  const from = new T.Vector3(), vent = new T.Vector3(), v = new T.Vector3(), spin = new T.Quaternion();
  let emitted = false, thrown = false, k = 0;
  function show(t: number, body: T.Mesh, eye: T.Quaternion) {
    if (t<.34 && !emitted) {
      emitted = true; from.copy(muzzle).applyMatrix4(body.matrixWorld); k = body.scale.x;
      v.set(1.8,1.38,.56).applyQuaternion(body.quaternion).multiplyScalar(1000*k);
    }
    flash.mesh.visible = t<.055;
    if (flash.mesh.visible) {
      flash.mesh.position.copy(muzzle).applyMatrix4(body.matrixWorld);
      flash.mesh.quaternion.copy(eye);
      flash.mesh.scale.setScalar(117*k);
      flash.alpha.value = 2.8*(1-t/.055);
    }
    for(const [i,c] of cloud.entries()) {
      const u = (t-.032-.028*i)/.25;
      c.mesh.visible = u>0 && u<1;
      if (!c.mesh.visible) continue;
      c.mesh.position.copy(from);
      c.mesh.position.y += k*(16+i*21+92*u);
      c.mesh.position.x += k*(12*i+35*u*Math.sin(4*u+i));
      c.mesh.quaternion.copy(eye);
      c.mesh.scale.set(1,.7,1).multiplyScalar(k*(49+u*116));
      c.alpha.value = .22*Math.sin(Math.PI*Math.sqrt(u));
    }
    const flight = t-.035;
    shell.visible = flight>=0 && flight<.245;
    if (!shell.visible) return;
    if (!thrown) {
      thrown = true; vent.set(13,79,-34).applyMatrix4(body.matrixWorld); spin.copy(body.quaternion);
    }
    shell.position.copy(vent).addScaledVector(v,flight);
    shell.position.y -= 4905*k*flight*flight;
    shell.rotation.set(flight*52,flight*21,flight*31);
    shell.quaternion.premultiply(spin); shell.scale.setScalar(k);
  }
  return {parts,show, start() { emitted = thrown = false; }};
}
