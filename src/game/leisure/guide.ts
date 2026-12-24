import * as THREE from 'three/webgpu';
import { CAMERA_ONLY } from '../../world/chunks';
import type { Built } from '../fish/models';
import { SPECIES } from '../fish/species';
import type { Game } from '../game';
import { pinch } from '../hands/shapes';
import { PRIORITY } from '../hands/rig';
import { local } from './seats';
import type { Rest } from './rest';
import { english, t } from '../../world/language';

const V = THREE.Vector3, { PI, sin, cos } = Math, { smoothstep: ease } = THREE.MathUtils;
const width = .152, height = .218, fold = .17;
const count = 8;

/** Words put into lines of at most this width. */
function wrap(g: CanvasRenderingContext2D, text: string, width: number) {
  const rows: string[] = [];
  for (const word of text.split(' ')) {
    const longer = rows.length ? rows[rows.length-1] + ' ' + word : word;
    if (rows.length && g.measureText(longer).width <= width) rows[rows.length-1] = longer; else rows.push(word);
  }
  return rows;
}

// A pocket field guide. The pictures and notes come from the island's fish log.
async function print(game: Game) {
  const { island } = window as unknown as { island: { fish?: { models: { built: Built[] } } } };
  const atlas = document.createElement('canvas');
  atlas.width = 1536; atlas.height = 1100;
  const g = atlas.getContext('2d')!;
  await Promise.all(SPECIES.slice(0,count).map(async (fish,i) => {
    const img = new Image(), url = game.fishPortrait?.(fish.id);
    if (url) { img.src = url; await img.decode(); }
    g.save(); g.translate((i%4)*384,Math.floor(i/4)*550);
    g.fillStyle = '#faf4df'; g.fillRect(0,0,384,550);
    const shade = g.createLinearGradient(i%2 ? 0 : 384,0,i%2 ? 80 : 304,0);
    shade.addColorStop(0,'#62442768'); shade.addColorStop(1,'#90704300');
    g.fillStyle = shade; g.fillRect(0,0,384,550);
    g.fillStyle = '#266365'; g.font = 'bold 18px sans-serif';
    g.fillText(t('海上度假村  /  礁湖鱼类', 'OVERWATER  /  LAGOON FISH'),38,45); g.fillRect(38,59,307,2);
    g.fillText(String(i+1).padStart(2,'0'),317,45);
    if (url) {
      const aspect = island.fish?.models.built[i].model.aspect ?? 1.5;
      const h = Math.min(197,312/aspect), w = h*aspect;
      g.drawImage(img,192-w/2,176-h/2,w,h);
    }
    g.fillStyle = '#1a3d41'; g.font = 'bold 34px serif'; g.fillText(fish.name,38,323,310);
    g.font = 'italic 20px serif'; g.fillText(fish.latin,38,353,310);
    g.fillStyle = '#b56434'; g.fillRect(38,374,60,4);
    g.fillStyle = '#45372b'; g.font = '22px serif';
    const rows = english ? wrap(g, fish.note, 310) : fish.note.match(/.{1,14}/gu);
    if (english && rows!.length > 5) g.font = '18px serif';
    (english && rows!.length > 5 ? wrap(g, fish.note, 310) : rows)?.forEach((line,j) => g.fillText(line,38,english && rows!.length > 5 ? 409+j*23 : 417+j*32));
    g.restore();
  }));
  const texture = new THREE.CanvasTexture(atlas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Guide {
  private group = new THREE.Group();
  private pages: THREE.Mesh<THREE.PlaneGeometry>[] = [];
  private index = 0; private t = 0; private warm = 5;
  private open = false; private lift = 0;
  get active() { return this.open || this.lift > 0; }
  constructor(private game: Game, paper: THREE.Texture) {
    const m = new THREE.MeshStandardNodeMaterial({map:paper,roughness:.87});
    for (let i = 0; i < 4; i++) {
      const page = new THREE.Mesh(new THREE.PlaneGeometry(width,height,16,1),m);
      page.layers.set(CAMERA_ONLY); page.receiveShadow = true; page.frustumCulled = false;
      this.pages.push(page); this.group.add(page);
    }
    const cover = new THREE.MeshStandardNodeMaterial({color:0x125e66,roughness:.73});
    for (const s of [-1,1]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(width+.006,height+.009,.009),cover);
      board.layers.set(CAMERA_ONLY); board.frustumCulled = false; board.receiveShadow = true;
      board.rotation.y = -s*fold; board.position.set(s*.077,0,.007); this.group.add(board);
    }
    this.spread(); this.group.position.y = -80; game.ctx.scene.add(this.group);
  }
  private spread() {
    for (const [i,page] of this.pages.entries()) {
      const n = (this.index+[0,3,1,2][i])%count, uv = page.geometry.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setXY(j,(n%4+j%17/16)/4,1-(Math.floor(n/4)+Math.floor(j/17))/2);
      uv.needsUpdate = true;
      this.bend(i,0);
    }
  }
  private bend(i: number, k: number) {
    const geo = this.pages[i].geometry, p = geo.attributes.position;
    const angle = i===0 ? PI-fold : i===1 ? fold : fold + k*(PI-fold*2);
    for (let j = 0; j < p.count; j++) {
      const u = i===0 || i===3 ? 1-j%17/16 : j%17/16;
      const a = angle + .41*sin(k*PI)*(1-u), r = u*width;
      p.setXYZ(j,r*cos(a),(j<17 ? .5 : -.5)*height,r*sin(a)+(i>=2 ? .001 : 0));
    }
    p.needsUpdate = true; geo.computeVertexNormals();
  }
  key(code: string) {
    if (code === 'KeyR') { this.open = !this.open; return true; }
    if (this.open && code === 'Mouse0') { if (!this.t && this.lift === 1) this.t = .001; return true; }
    return false;
  }
  update(dt: number, rest?: Rest) {
    if (this.warm && --this.warm === 0) this.group.visible = false;
    if (!this.active) return;
    if (!rest?.ready) { this.group.visible = this.open = false; this.lift = this.t = 0; return; }
    this.lift = THREE.MathUtils.clamp(this.lift + (this.open ? 1 : -1)*dt*1.55,0,1);
    const group = this.group, raised = ease(this.lift,0,1);
    group.visible = this.lift > 0;
    if (!group.visible) return;
    const { hands } = this.game;
    const turn = ease(this.t,.24,1.09);
    if (this.t) {
      this.bend(2,turn); this.bend(3,turn);
      if ((this.t += dt) > 1.54) { this.index = (this.index+2)%count; this.t = 0; this.spread(); }
    }
    group.position.copy(local(rest.seat,.32*(1-raised),rest.eye.y-rest.seat.position.y-.4+.275*raised,-.31+.135*raised));
    group.rotation.set(-1.25+raised*.94,rest.heading,.14*(1-raised),'YXZ');
    for (const side of [-1,1] as const) hands.claim(side,{
      key:'reading',priority:PRIORITY.act,ease:.52,still:true,
      write: out => {
        const reach = side>0 ? ease(this.t,0,.24)*(1-ease(this.t,.95,1.54)) : 0;
        const a = fold+turn*(PI-fold*2);
        const at = new V(.145*side,-.078,.017).lerp(new V(.143*cos(a),-.049,.143*sin(a)),reach);
        at.applyQuaternion(group.quaternion).add(group.position);
        const dir = (x:number,y:number,z:number) => hands.dirToView(new V(x,y,z).applyQuaternion(group.quaternion),new V());
        pinch(out,hands.toView(at,at),dir(-side*.85,.54,-.36),dir(.05,0,1),9);
        out.real = 1; out.aim = 0;
      },
    });
  }
}

export async function guide(game: Game) {
  if (game.fishPortrait) return new Guide(game,await print(game));
}
