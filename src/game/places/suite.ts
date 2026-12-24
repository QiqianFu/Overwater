import * as T from 'three/webgpu';
import { uniform, uv, vec3 } from 'three/tsl';
import { day } from '../../world/daylight';
import { Villa, brass, cedar, ink, silk, steel, teak } from '../../assets/rooms/water_kit';
import type { Props } from './props';
import { flood } from './lamp';

function tea(k:Villa,x:number,z:number) {
  const jade=0x86b0a0;
  k.cylinder(.094,.102,.01,[x,2.34,z],'ceramic',jade,20);
  k.turned(x,2.35,z,[[0,0],[.034,0],[.036,.014],[.053,.075],[.049,.076],[.04,.04],[0,.04]],'ceramic',silk,20);
  k.cylinder(.049,.049,.004,[x,2.412,z],'ceramic',0x9d501c,16);
  k.pipe([[x+.047,2.41,z],[x+.077,2.411,z],[x+.07,2.378,z],[x+.041,2.372,z]],.006,silk,9,5,'ceramic');
}

export function suite(p:Props) {
  const root=p.plot('wv_404'), near=p.group(root), porch=p.group(near,0,1.7,-5.88,Math.PI);
  const sign=p.plaque(porch,'suite',0,1.68,.24,.65,.29);
  const k=new Villa(),copper=0xc07748;
  const box=p.group(porch,.97,1.03,.247);
  k.soft([.466,.424,.2],[0,0,.1],'metal',copper,.022);
  k.soft([.496,.049,.23],[0,.214,.11],'metal',0xdb9158,.014);
  k.box([.389,.059,.011],[0,.088,.203],'metal',ink);
  k.box([.404,.021,.029],[0,.122,.214],'metal',brass);
  k.box([.352,.168,.016],[0,-.063,.202],'metal',0x99532c);
  k.box([.302,.039,.019],[0,-.092,.219],'metal',0xf5bd7f);
  k.box([.03,.046,.01],[0,-.038,.22],'metal',ink);
  for (const s of [-1,1]) {
    k.box([.017,.374,.011],[s*.209,-.01,.203],'metal',brass);
    k.box([.451,.013,.018],[0,s*.18,.204],'metal',brass);
  }
  p.mesh(box,k);
  const letter=p.group(box,0,.099,.236),paper=new Villa();
  paper.box([.31,.184,.009],[0,0,0],'fabric',silk);p.mesh(letter,paper);
  p.paper.add(letter,'letter',.309,.181,0,0,.006,'seal');letter.rotation.x=-.18;
  letter.visible=false;
  const letters=p.group(porch,.683,.005,.684), bundle=new Villa();
  for(const s of [-1,1]){
    const x=s*.12;
    bundle.box([.213,.153,.142],[x,.077,0],'fabric',0xddc99c);
    for(let i=0;i<6;i++)bundle.box([.215,.009,.144],[x,.026*i+.017,0],'fabric',0xf8eed2,i*.006);
    bundle.box([.021,.169,.151],[x,.085,0],'fabric',0x93654d);
    bundle.box([.22,.171,.014],[x,.086,0],'fabric',0xa27053);
  }
  p.mesh(letters,bundle);letters.visible=false;
  const tray=p.group(porch,-.438,.003,.636),meal=new Villa();
  meal.soft([.674,.039,.427],[0,.021,0],'wood',teak,.018);
  meal.box([.603,.008,.373],[0,.042,0],'fabric',0xeddbbd);
  for(const s of [-1,1])meal.pipe([[s*.322,.031,-.073],[s*.339,.083,-.071],[s*.339,.083,.071],[s*.322,.031,.073]],.009,brass);
  meal.cylinder(.175,.187,.019,[0,.048,0],'ceramic',silk,24);
  meal.turned(0,.067,0,[[.158,0],[.16,.012],[.155,.024],[.146,.074],[.128,.105],[.099,.127],[.06,.142],[0,.15]],'metal',steel,24);
  meal.turned(0,.216,0,[[.027,0],[.011,.011],[.026,.028],[.027,.035],[0,.039]],'metal',brass);
  for(const s of [-1,1]) meal.box([.021,.01,.241],[s*.241,.058,0],'metal',steel);
  for(const s of [-1,1])meal.box([.03,.006,.096],[s*.241,.066,.066],'metal',brass);
  meal.cylinder(.162,.162,.012,[0,.078,0],'metal',brass,24);
  p.mesh(tray,meal);tray.visible=false;
  const table=new Villa(),chair=new Villa();
  for(const s of [-1,1]){
    for(const t of [-1,1]){
      chair.beam([s*.29,1.7,t*.27],[s*.252,2.155,t*.231],.05,.054,'wood',teak);
      table.beam([s*.29,1.7,t*.18],[s*.202,2.304,t*.168],.044,.045,'wood',cedar);
    }
    chair.beam([s*.281,2.05,-.233],[s*.281,2.72,-.312],.049,.051,'wood',teak);
    chair.box([.048,.308,.045],[s*.281,2.208,.18],'wood',teak);
    chair.soft([.072,.056,.568],[s*.281,2.367,-.015],'wood',teak);
  }
  chair.soft([.56,.085,.542],[0,2.083,0],'wood',teak);
  chair.soft([.52,.085,.522],[0,2.163,0],'fabric',0xe6dac4,.036);
  chair.soft([.519,.49,.061],[0,2.444,-.262],'weave',0xad8560,.024,0,-.12);
  chair.soft([.595,.059,.077],[0,2.702,-.302],'wood',teak);
  table.soft([.68,.058,.508],[0,2.311,0],'wood',0x916048,.018);
  tea(table,.176,.05);tea(table,-.15,.096);
  table.turned(-.02,2.34,-.107,[[.046,0],[.083,.019],[.094,.085],[.068,.132],[.055,.144],[.055,.157],[.019,.163],[.027,.181],[0,.19]],'ceramic',0x477467,20);
  table.pipe([[-.08,2.46,-.107],[-.147,2.463,-.107],[-.154,2.4,-.107],[-.093,2.38,-.107]],.012,0x477467,10,6,'ceramic');
  table.pipe([[.04,2.4,-.107],[.107,2.428,-.107],[.148,2.482,-.107]],.022,0x477467,8,8,'ceramic');
  const seat=p.group(near,-.91,0,5.216,-.38),stand=p.group(near,.011,0,5.29,-.15);
  for (const [g,k] of [[seat,chair],[stand,table]] as const) {
    const m=p.mesh(g,k);m.updateWorldMatrix(true,false);p.ctx.world.physics.add(m.geometry,m.matrixWorld);
  }
  const owner=p.group(seat,0,2.205,0);
  // Spill from the bright verandah doors and a lamp over the seating area.
  const light=flood(p,root), porchLight=p.ctx.world.torch();
  porchLight.position.set(.32,4.15,6.15).applyMatrix4(root.matrixWorld);
  porchLight.direction.set(-.74,-1,-.76).transformDirection(root.matrixWorld);
  porchLight.angle=1.28; porchLight.edge=.96;porchLight.range=5.4;porchLight.color.setRGB(1,.75,.49);
  porchLight.shadow=porchLight.beam=false;
  const shade=new Villa();
  shade.turned(.32,3.99,6.15,[[.09,0],[.124,.052],[.09,.172],[.043,.185],[0,.19]],'lamp',0xffd699,16);
  shade.cylinder(.119,.085,.058,[.32,4.135,6.15],'metal',ink,16);
  // A bent brass stem rises from a heavy foot, clear of the path from the stair.
  shade.pipe([[.49,1.725,6.16],[.49,3.94,6.16],[.47,4.228,6.15],[.338,4.249,6.15],[.32,4.18,6.15]],.019,brass,22);
  shade.cylinder(.19,.117,.068,[.49,1.705,6.16],'metal',ink,16);
  p.mesh(near,shade);
  // Narrow sidelights show the same curtains from the walkway.
  const windows=new Villa(),curtain=new T.MeshBasicNodeMaterial(),lit=uniform(1);
  const fold=uv().x.mul(32).sin().mul(.091).add(uv().x.mul(47).sin().mul(.044)).add(.72);
  const lightLevel=fold.mul(lit).mul(uv().y.sub(.56).abs().mul(.47).oneMinus());
  curtain.colorNode=day.windows.mul(lightLevel).add(vec3(.08,.091,.077).mul(day.level));
  for (const s of [-1,1]) {
    const x=s*2.07;
    windows.box([.817,1.827,.098],[x,1.497,.044],'wood',cedar);
    for(const v of [-1,1])windows.box([.856,.067,.139],[x,1.497+v*.876,.071],'wood',teak);
    const pane=new T.Mesh(new T.PlaneGeometry(.671,1.665),curtain);
    pane.position.set(x,1.497,.096);porch.add(pane);
  }
  p.mesh(porch,windows);
  const windowShade=new T.MeshBasicNodeMaterial({color:0x302116,transparent:true,opacity:.88});
  const blinds = new T.Mesh(new T.PlaneGeometry(4.24,2.36),windowShade);
  blinds.position.set(0,3.012,2.48);near.add(blinds);
  const dim=(value:boolean)=>{blinds.visible=value;lit.value=value?.05:1};
  dim(false);
  return {root,near,sign,box,tray,letter,letters,owner,light,porchLight,dim};
}
