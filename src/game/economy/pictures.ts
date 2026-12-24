import * as T from 'three/webgpu';
import { reelMaterial } from './tackle';
import { items } from './items';
import { paper } from '../story/paper';
import { model } from './models';

const cache = new Map<string, string>();
/** One still per product. Swap the output canvas only for this synchronous render. */
export function picture(renderer: T.WebGPURenderer, id: string, fish?: (id: string) => string | undefined) {
  const found = cache.get(id);
  if (found) return found;
  const sheet = paper(id);
  if (sheet) { const url = sheet.toDataURL(); cache.set(id, url); return url; }
  const portrait = id.startsWith('fish.') && fish?.(id.slice(5));
  if (portrait) { cache.set(id, portrait); return portrait; }
  const canvas = document.createElement('canvas');
  canvas.width = 480; canvas.height = 320;
  const target = new T.CanvasTarget(canvas), restore = renderer.getCanvasTarget();
  const color = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha(), tone = renderer.toneMapping;
  const scene = new T.Scene(), key = new T.DirectionalLight(0xfff3dc, 2.25), rim = new T.DirectionalLight(0xd4faff, 2);
  key.position.set(-4, 7, 4); rim.position.set(3, 4, -5);
  const effects = items.get(id)?.effects;
  const rod = effects?.rod, flat = effects?.pass || id === 'money';
  const g = model(id), material = rod ? reelMaterial() : new T.MeshStandardNodeMaterial({ vertexColors:true, roughness:.55 });
  g.setAttribute('color', g.getAttribute('tint'));
  const mesh = new T.Mesh(g, material);
  scene.add(mesh, key, rim, new T.HemisphereLight(0xe7f6ff, 0xffdec9, 1.55));
  if (rod) {
    // Look along the blank to fit the whole rod and still show the crank.
    g.translate(0,-.26,0).rotateX(-1.16).rotateZ(-1.06);
  } else {
    g.center().rotateY(flat ? -.2 : -.47).rotateX(flat ? .16 : id === 'bait' ? .62 : .32);
    if (flat) g.rotateZ(.1);
    if (id === 'torch' || id === 'raidtorch' || id === 'lockpick') g.rotateZ(-.86);
    if (id === 'pliers') g.rotateZ(-1.05).center();
  }
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(new T.Vector3());
  const h = Math.max(size.y, size.x / 1.5) * .56;
  const camera = rod ? new T.PerspectiveCamera(38,1.5,.01,10) : new T.OrthographicCamera(-h*1.5,h*1.5,h,-h,.01,10);
  camera.position.z = rod ? .45 : 4;
  try {
    renderer.setCanvasTarget(target); renderer.setClearColor(0,0); renderer.toneMapping = T.NoToneMapping;
    renderer.render(scene,camera);
    const url = canvas.toDataURL();
    cache.set(id,url);
    return url;
  } finally {
    renderer.setCanvasTarget(restore); renderer.setClearColor(color,alpha); renderer.toneMapping = tone;
    target.dispose(); g.dispose(); material.dispose();
  }
}
