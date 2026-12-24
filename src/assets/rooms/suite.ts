import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AssetMeta, Detail, DoorSpec, RoomLight, Spot, V3 } from '../kit';
import { Villa, ivory, ebony, brass, chrome, glow, half } from './beach_kit';
import { curtains, drinks } from './beach_bedroom';
import { doors as villa } from './beach_doors';
import { plant, faucet, wc } from './beach_bath';
import { details as dressing } from '../../details/beach_villa_open';
import { t } from '../../world/language';

// One key, in the positive half of the block. The party wall runs along x = 0.
export const meta: AssetMeta = { footprint:[8.02,14.1], height:3.04, overwater:false };
const oak=0x9f704d, honey=0x835535, walnut=0x603926, plaster=0xe5d8c4, green=0x316668;
const entry: DoorSpec = {
  id:'entrance',name:t('房门', 'door'),at:[2.635,.35,-6.918],angle:Math.PI,open:{turn:half},
  build() {
    const k=new Villa();
    k.box([.964,2.17,.032],[.497,1.095,-.012],'wood',walnut);
    for(let i=0;i<7;i++) k.box([.136,2.09,.012],[.075+i*.141,1.094,-.034],'wood',k.stain(honey));
    k.box([.055,.216,.014],[.878,1.066,-.047],'metal',brass);
    k.rod([.878,1.04,-.05],[.878,1.04,-.098],.014,brass);
    k.round([.16,.025,.026],[.817,1.04,-.104],'metal',brass);
    k.rod([.495,1.526,-.041],[.495,1.526,-.052],.016,brass);
    return k.merge(-.01,0,.108);
  },
  grips:[-1,1].map(s=>({how:'lever',at:[.856,1.06,.108+s*.108],out:[0,0,s],axis:[1,0,0],radius:.014}))
};
const deck: DoorSpec = {
  id:'deck',name:t('露台玻璃门', 'glass deck door'),at:[.065,.35,-1.645],angle:0,open:{slide:[1.01,0,0]},
  build() {
    const k=new Villa();
    for (const x of [.021,1.065]) k.box([.042,2.299,.047],[x,1.246,0],'wood',honey);
    for (const y of [.125,2.366]) k.box([1.003,.056,.046],[.543,y,0],'wood',honey);
    k.rod([.047,.8,-.046],[.047,1.21,-.046],.016,brass);
    for(const y of [.835,1.174])k.rod([.047,y,-.046],[.047,y,-.009],.012,brass);
    return k.merge();
  },
  glass:()=>new Villa().box([1.002,2.186,.009],[.543,1.246,0],'glass',0xcce3de).merge(),
  grips:[-1,1].map(s=>({how:'bar',at:[.046,1.02,s<0?-.046:.143],out:[0,0,s],axis:[0,1,0],radius:.016}))
};
const shower: DoorSpec = {
  id:'bath',name:t('浴室门', 'bathroom door'),at:[1.56,.35,-5.213],angle:half,open:{slide:[.806,0,0]},
  build(){
    const k=new Villa();
    for (const x of [.02,.86]) k.box([.04,2.279,.032],[x,1.155,0],'wood',walnut);
    for (const y of [.058,2.255]) k.box([.8,.077,.03],[.44,y,0],'wood',walnut);
    for(const s of [-1,1]){
      k.rod([.095,.86,s*.069],[.095,1.26,s*.069],.012,brass);
      for(const y of [.9,1.22])k.rod([.095,y,0],[.095,y,s*.069],.011,brass);
    }
    return k.merge();
  },
  glass:()=>new Villa().box([.801,2.125,.01],[.44,1.157,0],'glass',0x8ea8b2).merge(),
  grips:[-1,1].map(s=>({how:'bar',at:[.095,1.05,s*.069],out:[0,0,s],axis:[0,1,0],radius:.012}))
};
export const doors: DoorSpec[]=[entry,deck,shower,...villa.filter(d=>d.group==='bar').map((d):DoorSpec=>({
  ...d,at:[2.24-d.at[0],d.at[1],.09-d.at[2]],angle:d.angle+Math.PI
}))];
export function glass() {
  return new Villa().box([1.121,2.31,.011],[1.757,1.596,-1.707],'glass',0xcce3de).merge();
}
function drapes(thin:boolean) {
  const g=curtains(thin).scale(.55,.965,1).translate(1.27,.013,-6.49);
  const p=g.attributes.position;
  // Gather the leading edge beside the jamb, clear of the opening.
  for(let i=0;i<p.count;i++) if(p.getX(i)<1) p.setX(i,.079+.42*(p.getX(i)-.079));
  return g;
}
export function sheer(){return drapes(true);}

function shell(k:Villa) {
  k.box([4,.23,5.2],[2,.205,-4.43],'stone',0x827361);
  for(let i=0;i<39;i++){
    const z=-6.94+(i+.5)*.131;
    let x=.06;
    while(x<3.94){
      let b=Math.min(3.94,x+.34+k.random()*1.27);
      if (b>3.6) b=3.94;
      k.box([b-x-.001,.03,.130],[(x+b)/2,.335,z],'wood',k.stain(0xa4663e,15));x=b;
    }
  }
  for(const x of [.044,3.943]) {
    k.box([.086,2.72,5.29],[x,1.676,-4.37],'plaster',plaster);
    k.box([.116,.085,5.15],[x,.393,-4.39],'wood',walnut);
  }
  for(const [a,b] of [[0,1.641],[2.66,3.986]]) {
    k.box([b-a,2.709,.097],[(a+b)/2,1.68,-6.984],'plaster',plaster);
    k.box([.054,2.233,.119],[a?a+.017:b-.019,1.45,-6.98],'wood',walnut);
  }
  k.box([1.025,.485,.106],[2.15,2.795,-6.975],'plaster',plaster);
  k.box([1.12,.069,.133],[2.15,2.567,-6.963],'wood',walnut);
  k.box([1.032,.035,.168],[2.15,.329,-6.998],'wood',oak);
  k.box([1.543,2.712,.086],[3.15,1.677,-1.846],'plaster',plaster);
  k.box([2.37,.213,.083],[1.2,2.906,-1.803],'plaster',plaster);
  for(const x of [1.185,2.362])k.box([.077,2.391,.055],[x,1.59,-1.735],'wood',honey);
  for(const y of [.401,2.767])k.box([2.278,.082,.102],[1.224,y,-1.739],'wood',honey);
  k.box([2.3,.024,.18],[1.24,.355,-1.823],'wood',honey);
  // Recessed ceiling with a washed edge and downlights above the desk.
  k.box([3.83,.049,5.22],[2,2.998,-4.343],'plaster',0xfff6e6);
  for(const x of [.41,3.79]){
    const w=x<1?.66:.25;
    k.box([w,.146,5.01],[x,2.845,-4.467],'plaster',0xf7ecda);
    k.box([.033,.02,4.91],[x+(x<1?.278:-.085),2.929,-4.467],'lamp',glow);
  }
  for(const z of [-6.77,-2.04])k.box([2.926,.138,.243],[2.203,2.845,z],'plaster',plaster);
  for(const z of [-4.75,-3.67,-2.64]) {
    k.cylinder(.072,.072,.012,[.492,2.764,z],'metal',brass,20);
    k.cylinder(.056,.056,.005,[.492,2.759,z],'lamp',glow,20);
  }
  for (const x of [.763,3.638]) {
    k.box([.053,.051,4.522],[x,2.818,-4.415],'wood',honey);
    k.box([.036,.013,4.522],[x,2.85,-4.415],'lamp',0xffdb96);
  }
  for(const z of [-6.627,-2.198])k.box([2.813,.042,.054],[2.204,2.82,z],'wood',honey);
  k.box([2.4,.08,.039],[1.269,2.868,-1.935],'wood',honey);
}

function wetRoom(k:Villa){
  const stone=0xdac7ae;
  k.box([1.405,2.515,.094],[.788,1.605,-5.234],'tile',stone);
  k.box([.084,2.53,.856],[1.432,1.61,-6.504],'tile',stone);
  k.box([.1,.27,.806],[1.422,2.765,-5.677],'tile',stone);
  k.box([1.44,.075,1.75],[.808,2.851,-6.06],'plaster',plaster);
  for(let i=0;i<3;i++)for(let j=0;j<4;j++)
    k.box([.43,.026,.407],[.325+i*.433,.363,-5.495-j*.41],'tile',k.stain(0xbba68d,5));
  for(let i=0;i<3;i++) {
    k.box([.428,2.42,.022],[.323+i*.43,1.585,-6.924],'tile',k.stain(stone));
    k.box([.029,2.42,.536],[.102,1.587,-5.56-i*.54],'tile',k.stain(stone));
  }
  k.cylinder(.015,.015,.235,[.782,2.58,-6.382],'metal',brass);
  k.cylinder(.14,.14,.027,[.782,2.558,-6.382],'metal',brass,24);
  k.cylinder(.124,.124,.005,[.782,2.553,-6.382],'metal',chrome,24);
  k.round([.154,.197,.022],[.734,1.453,-6.901],'metal',brass);
  k.rod([.734,1.453,-6.891],[.734,1.453,-6.833],.03);
  k.rod([.415,1.26,-6.852],[.415,2.17,-6.852],.012);
  k.rod([.415,1.691,-6.797],[.415,1.932,-6.684],.018);
  k.rod([.415,1.966,-6.71],[.415,1.966,-6.673],.056);
  k.pipe([[.415,1.7,-6.797],[.362,.725,-6.67],[.55,.8,-6.78],[.618,1.344,-6.89]],.008);
  k.cylinder(.094,.094,.012,[.713,2.797,-5.771],'metal',brass,16);
  k.cylinder(.074,.074,.006,[.713,2.791,-5.771],'lamp',glow,16);
  // Towels on a teak rail, well above the cistern.
  for (const z of [-5.43,-6.03]) k.rod([.116,1.97,z],[.224,1.97,z],.015,brass);
  k.rod([.225,1.97,-5.39],[.225,1.97,-6.07],.018,honey,'wood');
  for (const z of [-5.59,-5.864]){
    k.round([.061,.557,.248],[.225,1.72,z],'fabric',ivory,.027);
    k.box([.003,.027,.226],[.257,1.51,z],'fabric',0xb3996a);
    k.box([.003,.009,.226],[.257,1.54,z],'fabric',green);
  }
  k.box([.376,.008,.052],[.829,.38,-6.812],'metal',chrome);
  k.box([.312,.025,.154],[1.202,1.607,-6.818],'wood',honey);
  // Vanity in the dressing recess.
  k.round([.586,.149,1.361],[3.593,1.047,-6.184],'marble',0xd6b594);
  k.box([.514,.064,1.3],[3.624,.633,-6.18],'wood',honey);
  k.turn([3.54,1.1215,-6.21],[[0,0],[.133,0],[.157,.009],[.213,.133],[.207,.14],[.194,.138],[.145,.038],[0,.026]],'ceramic',ivory,24);
  k.cylinder(.023,.023,.006,[3.54,1.148,-6.21],'metal',chrome,16);
  k.round([.057,1.209,.869],[3.857,1.976,-6.21],'wood',honey,.028);
  k.round([.008,1.16,.831],[3.824,1.976,-6.21],'glass',0xafbdb9);
  for(const z of [-6.7,-5.72]) k.rod([3.769,1.561,z],[3.769,2.37,z],.032,glow,'lamp',16);
  k.round([.528,.012,.831],[2.948,.356,-6.184],'fabric',ivory);
}

function bedroom(k:Villa){
  const z=-3.67;
  // Sweeping bands inlaid above the headboard.
  k.box([.065,1.131,3.393],[3.852,.916,z],'wood',honey);
  k.box([.082,.027,3.4],[3.849,1.492,z],'metal',brass);
  for (const [j,color] of [0xdfc299,0xc99d6d,0x79a79d,0x448682,0x25565b].entries()){
    const edge=(t:number,n:number):V3=>[3.894,1.94+.21*Math.cos(t*5.3+.14*n)+
      Math.sin(Math.PI*t)*(.37-.116*n)+.19*t,z+3.376*(t-.5)];
    for(let i=0;i<40;i++){
      const a=i/40,b=(i+1)/40;
      k.face([edge(a,j),edge(a,j+1),edge(b,j+1),edge(b,j)],'paint',color);
    }
  }
  // Two skiffs below the setting sun.
  for(const [x,y,w] of [[-3.08,2.125,.181],[-2.75,2.202,.12]]){
    const sail=(u:number,v:number):V3=>[3.89,y+v*w,x+u*w];
    k.face([sail(0,0),sail(.95,0),sail(.62,1.36)],'paint',0x806344);
    k.face([sail(1.02,0),sail(1.46,.03),sail(.69,1.22)],'paint',0xc39766);
    k.face([sail(-.14,-.11),sail(.12,-.31),sail(1.36,-.31),sail(1.65,-.11)],'paint',0x4c5447);
  }
  k.rod([3.89,2.407,-3.161],[3.883,2.407,-3.161],.142,brass,'metal',40);
  k.round([1.936,.277,1.603],[2.786,.49,z],'wood',walnut,.027);
  k.round([2.079,.081,1.759],[2.775,.667,z],'wood',honey,.028);
  k.round([2.003,.239,1.67],[2.775,.815,z],'fabric',0xf5e7cf,.068);
  k.round([2.07,.155,1.75],[2.752,.982,z],'fabric',ivory,.072);
  k.round([.289,.045,1.742],[2.953,1.069,z],'fabric',0xfffdf6,.021);
  for(const s of [-1,1]) {
    const v=z+s*.419;
    // The side of the cover falls over the timber rail.
    for (let i=0;i<31;i++) {
      const side=(a:number,t:number):V3=>{
        const u=a/31;
        const wave=Math.sin(u*33+t*.54)+.48*Math.sin(u*71-t*.73);
        return [1.722+1.56*u-.005*t*t, [1.05,1.018,.827,.614][t]+.006*wave*t,
          z+s*([.838,.884,.896,.933][t]+.005*wave*t)];
      };
      for (let t=0;t<3;t++) {
        const quad=[side(i,t),side(i,t+1),side(i+1,t+1),side(i+1,t)];
        k.face(s>0?quad:quad.reverse(),'fabric',[0xf5efdf,0xf1ebdd,0xe5dece][t]);
      }
    }
    k.cushion([3.574,1.056,v],.466,.816,.22,0xeee3d1,-.26,.02*s);
    k.cushion([3.319,1.056,v],.364,.751,.187,0xfff9ee,-.21,-.033*s);
    k.cushion([3.125,1.056,z+s*.313],.283,.511,.159,s>0?green:0xd39958,-.17,.04*s);
    const side=z+s*1.139;
    k.box([.462,.376,.452],[3.56,.566,side],'wood',honey);
    k.round([.512,.043,.49],[3.55,.774,side],'wood',oak);
    k.box([.022,.148,.43],[3.319,.656,side],'wood',oak);
    k.box([.019,.015,.196],[3.299,.652,side],'metal',brass);
    k.box([.019,.294,.072],[3.803,1.536,side],'metal',walnut);
    k.rod([3.792,1.652,side],[3.535,1.652,side],.012,brass);
    k.rod([3.535,1.652,side],[3.535,1.54,side],.011,brass);
    k.cylinder(.132,.116,.35,[3.535,1.197,side],'lamp',0xffedc7,24);
    for(const y of [1.189,1.547]) k.cylinder(y<1.3?.134:.118,y<1.3?.134:.118,.008,[3.535,y,side],'metal',brass,24);
  }
  // A turned hem following the foot of the duvet.
  for(let j=0;j<40;j++){
    const point=(i:number,n:number):V3=>{
      const u=i/40,w=Math.cos(32*u)+.4*Math.sin(55*u+1);
      return [[1.753,1.707,1.694,1.663][n]+.009*n*w,[1.055,1.014,.847,.587][n]+.005*n*w,z+.867*(2*u-1)*(1+.012*n)];
    };
    for(let i=0;i<3;i++)k.face([point(j,i),point(j,i+1),point(j+1,i+1),point(j+1,i)],'fabric',0xf4ecdf);
  }
  // Tuck the loose corners in behind the two overhanging edges.
  for (const side of [-1,1]) {
    k.round([.146,.416,.151],[1.743,.814,z+side*.83],'fabric',0xe2d8c5,.059);
    k.round([.579,.242,.089],[3.485,.842,z+side*.839],'fabric',0xede5d5,.031);
  }
  // Narrow jacquard throw with brass-coloured borders.
  for(const [a,b,c] of [[1.97,2.32,green],[1.989,2.005,0xd5b278],[2.283,2.299,0xd5b278]]) {
    k.round([b-a,.012,1.739],[(a+b)/2,c===green?1.065:1.071,z],'fabric',c,.005);
    for(const s of [-1,1]) k.round([b-a,.394,.021],[(a+b)/2,.864,z+s*(c===green?.925:.938)],'fabric',c,.007,-s*.14);
  }
  for (const [i,color] of [0x987155,0xe2d2b7,0xbe9670,0xd3bea0].entries()){
    const inset=[0,.023,.065,.079][i];
    k.round([1.983-2*inset,.006,2.91-2*inset],[2.356,.353+i*.0025,z],'weave',color,.002);
  }
  // The window bench and its bolster.
  k.box([.713,.287,.548],[2.975,.502,-2.224],'wood',walnut);
  k.round([.88,.177,.593],[2.983,.724,-2.239],'fabric',0xdcc29e,.054);
  k.round([.873,.408,.101],[2.983,.989,-1.982],'fabric',0xe5d4ba,.033);
  k.cushion([3.324,.812,-2.261],.324,.329,.19,green,-.24,.11);
  k.turn([3.654,.35,-2.179],[[0,0],[.13,0],[.165,.285],[.134,.313],[0,.313]],'ceramic',0x476664,22);
  plant(k,3.654,.663,-2.179,.81,.231);
}

function writing(k:Villa){
  k.round([.48,.079,1.445],[.34,1.058,-4.338],'wood',oak,.014);
  for(const z of [-4.993,-3.711])k.box([.426,.669,.059],[.329,.6845,z],'wood',honey);
  k.box([.416,.099,.496],[.34,.965,-4.657],'wood',honey);
  k.box([.012,.013,.228],[.555,.956,-4.657],'metal',brass);
  k.box([.062,.32,.674],[.124,1.648,-4.286],'metal',ebony);
  k.round([.054,.62,1.078],[.18,1.655,-4.286],'paint',ebony);
  k.box([.007,.58,1.046],[.211,1.661,-4.286],'glass',0x181b23);
  k.box([.014,.1,.161],[.095,1.24,-4.923],'metal',walnut);
  for(const z of [-4.964,-4.88])k.box([.009,.072,.066],[.106,1.24,z],'paint',ivory);
  k.round([.097,.073,.597],[.243,1.134,-4.286],'paint',ebony);
  for(const x of [.514,.908])for(const z of [-4.47,-4.061])
    k.beam([x,.35,z],[x-.015,.792,z],.037,.043,'wood',honey);
  k.round([.481,.092,.511],[.708,.776,-4.267],'fabric',0xcab291,.045);
  for(const z of [-4.498,-4.035])k.beam([.879,.765,z],[.943,1.193,z],.039,.045,'wood',honey);
  k.round([.065,.173,.527],[.923,1.127,-4.267],'wood',oak,.027,0,-.14);
  // Linen drum and curved brass ribs.
  const x=1.942,z=-2.608;
  k.rod([x,2.977,z],[x,2.602,z],.009,walnut);
  k.cylinder(.203,.164,.206,[x,2.356,z],'lamp',glow,28);
  for (const [y,r] of [[2.335,.236],[2.578,.179]]) k.cylinder(r,r,.022,[x,y,z],'wood',oak,32);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    k.pipe([[x+.231*Math.cos(a),2.35,z+.231*Math.sin(a)],[x+.223*Math.cos(a+.19),2.47,z+.223*Math.sin(a+.19)],
      [x+.173*Math.cos(a+.33),2.578,z+.173*Math.sin(a+.33)]],.011,honey,'wood',5,5);
  }
}

export function build(_detail:Detail){
  const k=new Villa(), minibar=new Villa(),tap=new Villa(),toilet=new Villa();
  shell(k);wetRoom(k);bedroom(k);writing(k);
  drinks(minibar,true);faucet(tap,0,1.122,0,1);wc(toilet,true);
  return mergeGeometries([k.merge(),drapes(false),minibar.merge(2.24,0,.09,Math.PI),
    tap.merge(3.792,0,-6.21,-half),toilet.merge(2.247,.026,-2.007)]);
}

export const spots:Spot[]=[];
const spot=(id:string,kind:Spot['kind'],name:string,at:V3,look:V3)=>spots.push({id,kind,name,at,look});
spot('bed','bed',t('大床', 'double bed'),[2.37,1.06,-4.16],[1.29,1.234,1.953]);
spot('seat','sofa',t('窗边座', 'window seat'),[2.81,.811,-2.238],[.31,1.27,-3.93]);
spot('chair','chair',t('书桌椅', 'desk chair'),[.729,.822,-4.267],[.222,1.664,-4.286]);
spot('tv','tv',t('电视', 'TV'),[.215,1.66,-4.286],[.17,1.66,-4.286]);
spot('minibar','minibar',t('迷你吧', 'minibar'),[.59,.918,-3.015],[.25,.918,-3.015]);
spot('coffee','coffee',t('咖啡机', 'coffee machine'),[.479,1.476,-2.618],[.24,1.476,-2.618]);
spot('basin','basin',t('洗手台', 'washbasin'),[3.54,1.26,-6.21],[3.81,1.487,-6.21]);
spot('shower','shower',t('淋浴', 'shower'),[.782,.376,-6.382],[.734,1.453,-6.833]);
spot('toilet','toilet',t('马桶', 'toilet'),[.567,.779,-5.646],[1.52,1.4,-5.71]);

export const lights:RoomLight[]=[
  {kind:'lamp',at:[1.942,2.418,-2.608],color:0xffe2b6,range:3.6},
  {kind:'spot',at:[.52,2.64,-3.79],color:0xffefd5,range:3.19},
  {kind:'spot',at:[.52,2.64,-2.64],color:0xffefd5,range:2.4},
  {kind:'spot',at:[.74,2.53,-5.75],color:0xffefd5,range:2.6},
  {kind:'spot',at:[2.25,2.614,-6.35],color:0xffedcb,range:3.4},
  {kind:'cove',at:[3.52,2.76,-3.66],color:0xffe0ae,range:4.1},
  {kind:'cove',at:[.82,2.8,-4.1],color:0xffe6c9,range:3.85},
];
for (const [i,z] of [-4.809,-2.531].entries()){
  const at:V3=[3.535,1.37,z];
  spot('lamp'+i,'lamp',t('床头灯', 'bedside lamp'),at,[2,1.1,z]);
  lights.push({kind:'lamp',at,color:0xffd692,range:2.48},
    {kind:'lamp',at:[3.72,1.96,i?-6.7:-5.72],color:0xffe4c6,range:1.9});
}
spot('pendant','lamp',t('吊灯', 'pendant light'),[1.942,2.418,-2.608],[1.942,.8,-2.608]);

export const details=dressing.filter(d=>d.x>1.6 && d.z>2.58 && d.z<3.61 && d.y<1.4)
  .map(d=>({...d,x:2.24-d.x,z:.09-d.z,angle:d.angle+Math.PI}));
function put(item:string,x:number,y:number,z:number,angle=0,scale=1){details.push({item,x,y,z,angle,scale});}
put('bv_book',.375,1.0975,-4.794,1.29);
put('bv_remote',.434,1.0975,-4.355,.35);
put('wv_orchid',.3,1.0975,-3.845,half,.95);
put('bv_book',3.51,.7955,-4.805,-.3,.88);
put('bv_flower',2.55,1.06,-3.651,-.28,1.24);
put('bv_flower',2.65,1.06,-3.516,.59);
put('bv_towel',3.569,.665,-6.12,half);
put('wv_orchid',3.632,1.1215,-5.78,-half,.73);
for(const z of [-4.736,-4.887])put('bv_slipper',2.195,.3635,z,-half);
for(let i=0;i<3;i++){
  put('bv_amenity',1.09+.105*i,1.62,-6.793);
  put('bv_amenity',3.6,1.122,-6.71+.08*i);
}
