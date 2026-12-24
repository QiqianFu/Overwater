import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { Kit } from '../../assets/kit';
import { CAMERA_ONLY } from '../../world/chunks';
import { day } from '../../world/daylight';
import { bakeSurface } from '../../world/materials';
import { NAMES, venue } from '../../world/names';
import type { World } from '../../world/world';
import type { Roads, Spot } from './network';
import { english, t } from '../../world/language';

export interface Stop { /** In the player's language, for sentences. */ name: string; /** As it stands on the signpost, below the Chinese. */ en: string; spot: Spot; at: THREE.Vector3; /** The way the board faces. */ turn: number; /** Direction in which a buggy should stand, worked out at the first call. */ heading?: 1 | -1 }
const { buffet, westPool, overwater, eastPool } = NAMES;
const STOPS: [string, string, number, number][] = [
  [t('抵达码头', 'Arrival Jetty'), 'Arrival Jetty', 191.2, 54.8], [t('大堂', 'Lobby'), 'Lobby', 178.2, 24.3], [venue(buffet), buffet.en, 127, 71.4],
  [`${venue(westPool)} · ${venue(overwater)}`, `${westPool.en} · ${overwater.en}`, -57, 88.3], [t('足球场 · 网球场', 'Football · Tennis'), 'Football · Tennis', 344, -40.3], [venue(eastPool), eastPool.en, 403.6, -98.8],
  [t('水屋栈桥 · 北', 'Water Villas North'), 'Water Villas North', -352, 94.2], [t('水屋栈桥 · 南', 'Water Villas South'), 'Water Villas South', -355, 154.4], [t('日落套房', 'Sunset Suites'), 'Sunset Suites', -480, 128.6],
];
/** One row of the picture with all names, in pixels; the board has the same proportions. */
const ROW = 184;

/** Finds the stops on the road network and puts up a signpost at each. */
export function buildStops(world: World, roads: Roads, material: THREE.Material): { stops: Stop[]; group: THREE.Group } {
  const group = new THREE.Group(), p = new THREE.Vector3(), rows = STOPS.length, paper = document.createElement('canvas'); paper.width = 512; paper.height = rows * ROW;
  const g = paper.getContext('2d')!; g.fillStyle = '#1f5f60'; g.fillRect(0, 0, paper.width, paper.height); g.fillStyle = '#fbf6e8'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const line = (text: string, size: number, font: string, y: number) => { do g.font = `600 ${size--}px ${font}`; while (g.measureText(text).width > 476 && size > 20); g.fillText(text, 256, y); };
  STOPS.forEach(([name, en], i) => { if (english) line(en, 58, 'Optima, Candara, "Noto Sans", system-ui, sans-serif', i * ROW + 92); else { line(name, 72, 'system-ui, "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif', i * ROW + 68); line(en, 44, 'Optima, Candara, "Noto Sans", system-ui, sans-serif', i * ROW + 138); } });
  const map = new THREE.CanvasTexture(paper); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const letters = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 }); letters.colorNode = texture(map).rgb; letters.emissiveNode = texture(map).rgb.mul(day.lamps).mul(0.1); // lit from within a little when the lamps are on
  // post, frame and a small buggy cut from board on top
  const post = (() => {
    const k = new Kit(), wood = 0x6b4a33, cream = 0xf2ead6;
    k.cylinder(0.045, 0.04, 2.16, [0, -0.1, 0], 'wood', wood, 10).box([0.96, 0.36, 0.02], [0, 1.72, 0.052], 'wood', wood).box([0.96, 0.36, 0.02], [0, 1.72, -0.052], 'wood', wood).box([0.34, 0.075, 0.026], [0, 2.17, 0], 'paint', cream).box([0.29, 0.022, 0.026], [-0.01, 2.36, 0], 'paint', cream);
    for (const x of [-0.13, 0.09]) k.box([0.014, 0.17, 0.02], [x, 2.28, 0], 'paint', cream);
    for (const x of [-0.1, 0.1]) k.add(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 14).rotateX(Math.PI / 2).translate(x, 2.125, 0), 'metal', 0x232323);
    const m = k.merge(); bakeSurface(m); return m;
  })();
  const stops = STOPS.map(([name, en, x, z], i): Stop => {
    const spot = roads.nearest(x, z), e = roads.edges[spot.edge], away = e.wood ? e.width / 2 - 0.12 : e.width / 2 + 0.35, at = new THREE.Vector3(); let turn = 0;
    search: for (const along of [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6]) for (const side of [1, -1]) {
      const q = roads.point({ edge: spot.edge, s: spot.s + along }), px = q.x - q.dz * away * side, pz = q.z + q.dx * away * side, y = world.physics.floor(px, pz, world.physics.floor(q.x, q.z, 2.6) + 0.4);
      at.set(px, y, pz); turn = Math.atan2(q.dx, q.dz);
      if (y > 0.3 && !world.physics.trunkWithin(px, pz, 0.5) && world.physics.push(p.copy(at), 0.3, 2, 0.3, true) < 0.01) break search;
    }
    const sign = new THREE.LOD(), one = new THREE.Group(), o = new THREE.Mesh(post, material); one.add(o);
    for (const s of [0, Math.PI]) { const f = new THREE.PlaneGeometry(0.9, 0.9 * ROW / 512).translate(0, 0, 0.064).rotateY(s).translate(0, 1.72, 0), uv = f.getAttribute('uv'); for (let k = 0; k < 4; k++) uv.setY(k, (rows - 1 - i + uv.getY(k)) / rows); one.add(new THREE.Mesh(f, letters)); }
    for (const m of one.children as THREE.Mesh[]) { m.layers.set(CAMERA_ONLY); m.receiveShadow = true; m.castShadow = m === o; }
    sign.layers.enable(CAMERA_ONLY); sign.addLevel(one, 0); sign.addLevel(new THREE.Object3D(), 70 * world.tier.lod); sign.position.copy(at); sign.rotation.y = turn; group.add(sign);
    world.physics.addTrunk({ x: at.x, z: at.z, r: 0.05, top: at.y + 2.4 });
    return { name, en, spot, at: at.clone().setY(at.y + 1.6), turn };
  });
  group.updateMatrixWorld(true); return { stops, group };
}
