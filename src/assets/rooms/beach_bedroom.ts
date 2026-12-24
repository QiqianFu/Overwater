import * as T from 'three/webgpu';
import { Villa, ivory, espresso, ebony, brass, chrome, glow, red } from './beach_kit';

export const beds = [.34,2.36], lamps = [-.565,3.265];
const walnut=0x392d31, mirror=0x93a6a5;

export function bedroom(k: Villa, near: boolean) {
  k.box([.089,1.269,3.45],[-2.081, .9845,1.35],'wood',espresso);
  for (const z of beds) {
    k.box([1.812,.238,1.094],[-1.017,.469,z],'wood',ebony);
    if(!near) {
      k.box([2.09,.355,1.245],[-.984,.7655,z],'fabric',ivory);
      continue;
    }
    k.round([2.11,.085,1.28],[-.98,.6305,z],'wood',espresso,.022);
    k.round([2,.198,1.181],[-1.022,.772,z],'fabric',0xeadfcb,.063);
    k.round([2.047,.119,1.208],[-1.0035,.9305,z],'fabric',ivory,.055);
    // A turned-down duvet edge and deep tucked side hems.
    k.round([.35,.035,1.205],[-1.073,1.0075,z],'fabric',0xfffcf4,.015);
    for (const s of [-1,1]) {
      k.round([1.231,.182,.043],[-.622,.83,z+s*.61],'fabric',0xf1eadc,.019);
      k.round([1.196,.012,.009],[-.62,.77,z+s*.632],'fabric',0xdfd4c4,.004);
    }
    k.cushion([-1.85,.99,z],.493,.887,.221,0xeee5d3,.3,.014);
    k.cushion([-1.579,.99,z-.025],.377,.771,.2,0xfffaf0,.24,-.022);
    k.cushion([-1.354,.99,z+.018],.322,.361,.166,red,.18,.68);
  }
  for(const z of lamps) {
    k.box([.412,.04,.38],[-1.879,.79,z],'wood',walnut);
    k.box([.297,.265,.285],[-1.911,1.12,z],'lamp',glow);
    if(!near) continue;
    for(const s of [-1,1]) for (const t of [-1,1])
      k.box([.032,.42,.032],[-1.879+s*.179,.56,z+t*.164],'wood',espresso);
    k.box([.35,.033,.33],[-1.879,.447,z],'wood',espresso);
    k.round([.235,.026,.228],[-1.911,.823,z],'metal',ebony);
    k.cylinder(.017,.017,.1445,[-1.911,.836,z],'metal',brass);
    for(const y of [.984,1.256]) k.box([.303,.007,.291],[-1.911,y,z],'fabric',0xccb387);
    k.box([.012,.073,.123],[-2.144,.942,z],'paint',0x545051);
    for(const dz of [-.027,.027]) k.box([.007,.049,.046],[-2.1345,.942,z+dz],'metal',chrome);
  }
  // Daybed across the window. Ends short of the hinged pane.
  k.box([1.9,.114,.77],[-.832,.588,4.117],'wood',espresso);
  k.box([.056,.502,.77],[-1.754,.896,4.117],'wood',espresso);
  k.box([1.844,.438,.052],[-.804,.864,4.476],'wood',espresso);
  if(near) {
    for(const x of [-1.737,.073]) for(const z of [3.783,4.444])
      k.box([.056,.181,.056],[x,.4405,z],'wood',ebony);
    k.round([1.831,.19,.711],[-.804,.74,4.088],'fabric',0xf0e7d4,.059);
    k.round([1.226,.252,.153],[-.673,1.007,4.357],'fabric',0xe6d6bf,.065);
    k.cushion([-1.554,.835,4.108],.463,.58,.179,0xd3b997,.215,-.045);
    k.cushion([-.089,.835,4.221],.298,.38,.145,0x357278,.26,-.15);
    k.cushion([-1.33,.835,4.069],.339,.444,.166,red,.18,.07);
    k.turn([-1.952,.35,4.029],[[0,0],[.139,0],[.14,.028],[.093,.041],[.094,.655],[.087,.947],[.059,1.12],[.028,1.203],[0,1.203]],'paint',ebony,20);
    k.cylinder(.18,.174,.299,[-1.952,1.56,4.029],'lamp',0xffe9bc,24);
    for (const y of [1.553,1.859]) k.cylinder(.18,.18,.007,[-1.952,y,4.029],'fabric',0xe6cfab,24);
    for(const z of [4.563,4.664]) k.box([4.3,.03,.028],[0,2.937,z],'metal',espresso);
    desk(k);
  } else k.box([1.83,.19,.711],[-.804,.74,4.088],'fabric',ivory);
  closet(k,near);
  media(k,near);
}

// Mesh the opaque curtain as a closed pleated strip. The voile is one
// two-sided sheet so the room shader integrates its opacity only once.
function curtain(side: number, voile: boolean, axis: number) {
  const left=side<0, folds=voile ? (left?8:3) : (left?6:3);
  const width=voile ? (left?.84:.214) : (left?.46:.24);
  const n=folds*8, rows=10;
  const g=voile ? new T.PlaneGeometry(1,1,n,rows) : new T.BoxGeometry(1,1,1,n,rows,1);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++) {
    const u=.5-side*p.getX(i), v=.5+p.getY(i);
    // Reserve a short row each for the gathered header and weighted hem.
    const t=v<.05 || v>.95 ? v : .019+.962*(v-.1)/.8, fall=1-t;
    const phase=2*Math.PI*u*folds;
    const wave=phase+.13*Math.sin(phase*.35+side)+fall*.18*Math.sin(5*t+u*4);
    const flare=fall*(.09+.066*Math.cos(6*t+u));
    const x=(voile?1.996:2.114)-width*u*(1+flare);
    const z=axis+(voile?.027:.046)*(Math.sin(wave)+.055*Math.sin(3*wave))
      *(.90+.095*Math.cos(phase*.32+t))+.003*Math.sin(t*7+3*u);
    const y=.372+2.55*t+fall*(.007*Math.cos(wave)+.006*Math.sin(7*u));
    p.setXYZ(i,side*x,y,z+(voile?0:.007*p.getZ(i)));
  }
  g.computeVertexNormals();
  // At a tight fold, average the two *unit* tangents. Area-weighted
  // normals otherwise favour the steep flank and can point into the cloth.
  const nrm=g.attributes.normal, start=p.count-(n+1)*(rows+1)*(voile?1:2);
  const delta=(a:number,b:number)=>new T.Vector3().fromBufferAttribute(p,b)
    .sub(new T.Vector3().fromBufferAttribute(p,a)).normalize();
  for(let i=start;i<p.count;i++) {
    const col=(i-start)%(n+1);
    if(col===0 || col===n) continue;
    const tangent=delta(i-1,i).add(delta(i,i+1));
    const row=Math.floor((i-start)/(n+1))%(rows+1);
    const vertical=delta(row===rows?i:i+n+1,row===0?i:i-n-1);
    const normal=tangent.cross(vertical).normalize();
    nrm.setXYZ(i,normal.x,normal.y,normal.z);
  }
  return g;
}

export function curtains(voile: boolean) {
  const k=new Villa(), axis=voile ? 4.664 : 4.563;
  for(const side of [-1,1]) k.add(curtain(side,voile,axis),'fabric',voile?0xfafcff:0xb2a5a0);
  // Continuous shading through the pleats, with doubled cloth at the hems.
  const g=k.merge(), {position:p,tint}=g.attributes;
  for(let i=0;i<p.count;i++) {
    const depth=p.getZ(i)-axis;
    const hem=p.getY(i)<.4 || p.getY(i)>2.9;
    const shade=(voile ? .93-depth*2.4 : .69-depth*6.1)*(hem?.79:1);
    tint.setXYZ(i,tint.getX(i)*shade,tint.getY(i)*shade,tint.getZ(i)*shade);
  }
  return g;
}

function desk(k: Villa) {
  k.round([.522,.084,1.008],[-1.858,1.06,-1.527],'wood',espresso);
  for (const z of [-1.979,-1.075]) for(const x of [-2.07,-1.647])
    k.box([.054,.668,.054],[x,.684,z],'wood',espresso);
  k.box([.046,.024,.858],[-1.615,1.015,-1.527],'wood',walnut);
  k.box([.012,.012,.132],[-1.591,1.045,-1.527],'metal',brass);
  // Mirror rests on the top and tips back to the wall.
  const tilt=.083;
  k.round([.052,1.431,.914],[-2.059,1.815,-1.527],'wood',ebony,.01,0,tilt);
  k.round([.007,1.341,.829],[-2.0298,1.8175,-1.527],'glass',mirror,.003,0,tilt);
  k.box([.139,.036,.933],[-2.039,2.545,-1.527],'metal',chrome);
  k.box([.065,.012,.815],[-2.009,2.521,-1.527],'lamp',glow);
  k.cylinder(.079,.079,.018,[-1.77,1.102,-1.855],'metal',chrome);
  k.cylinder(.009,.009,.159,[-1.77,1.12,-1.855],'metal',chrome);
  k.rod([-1.783,1.375,-1.855],[-1.757,1.375,-1.855],.1,chrome,'metal',24);
  k.rod([-1.757,1.375,-1.855],[-1.754,1.375,-1.855],.092,mirror,'metal',24);
  k.turn([-1.186,.35,-1.28],[[0,0],[.166,0],[.18,.019],[.187,.417],[.173,.431],[0,.431]],'wood',0xb57946,24);
  k.cylinder(.162,.162,.022,[-1.186,.781,-1.28],'wood',0xc78f56,24);
  // Slatted luggage rack under the blinds.
  for (const x of [-1.503,-.425]) for (const z of [-2.02,-1.728])
    k.box([.047,.36,.047],[x,.53,z],'wood',espresso);
  for (const x of [-1.503,-.425]) k.box([.05,.051,.398],[x,.7355,-1.874],'wood',espresso);
  for(let i=0;i<8;i++) k.box([1.167,.028,.041],[-.964,.775,-2.049+.05*i],'wood',k.stain(espresso));
}

function closet(k: Villa, near: boolean) {
  k.box([1.192,.055,.54],[1.496,.3775,-1.83],'wood',espresso);
  for(const x of [.922,2.07]) k.box([.045,2.088,.539],[x,1.449,-1.83],'wood',ebony);
  k.box([1.103,2.088,.024],[1.496,1.449,-2.088],'wood',espresso);
  k.box([1.192,.07,.54],[1.496,2.528,-1.83],'wood',ebony);
  if(!near) {
    k.box([1.11,.301,.264],[1.496,2.741,-1.968],'paint',ivory);
    return;
  }
  k.rod([.945,2.18,-1.84],[2.0475,2.18,-1.84],.015);
  k.box([1.103,.034,.46],[1.496,2.342,-1.846],'wood',walnut);
  k.box([.415,.267,.348],[1.765,.5385,-1.875],'metal',0x554f47);
  k.box([.358,.203,.014],[1.765,.539,-1.694],'metal',0x383330);
  k.box([.098,.091,.009],[1.848,.542,-1.6825],'paint',ebony);
  for(let i=0;i<12;i++) k.box([.016,.011,.004],[1.824+.024*(i%3),.513+.019*Math.floor(i/3),-1.676],'paint',chrome);
  k.round([1.139,.308,.27],[1.496,2.739,-1.965],'paint',0xe8e3d8,.044);
  k.box([1.012,.065,.012],[1.496,2.657,-1.824],'paint',0x655f56);
  for(let i=0;i<3;i++)k.box([1.005,.008,.023],[1.496,2.635+i*.022,-1.8065],'paint',0xc4bfb6);
  k.box([.054,.009,.003],[1.496,2.718,-1.8285],'metal',chrome);
  k.box([.014,.006,.003],[1.964,2.721,-1.8285],'paint',0x63a68b);
}

function media(k: Villa,near: boolean) {
  // Drawers and AV bridge. Top .788, upper shelf 1.029.
  k.box([.398,.145,1.686],[1.91,.4225,1.578],'wood',ebony);
  k.box([.456,.251,2.022],[1.9,.6205,1.504],'wood',espresso);
  k.round([.509,.042,2.067],[1.874,.767,1.501],'wood',walnut);
  k.box([.078,.219,.32],[2.111,1.531,1.525],'metal',ebony);
  k.round([.054,.492,.838],[2.045,1.531,1.525],'paint',0x201e23);
  k.box([.006,.438,.792],[2.015,1.537,1.525],'glass',0x191b22);
  if(near) {
    for(let i=0;i<4;i++) k.box([.037,.232,.497],[1.6535,.622,.752+i*.502],'wood',k.stain(walnut,4));
    for(const z of [1.186,1.754]) k.box([.35,.215,.025],[1.84,.8955,z],'wood',ebony);
    k.box([.355,.026,.6],[1.84,1.016,1.47],'wood',espresso);
    k.round([.267,.057,.449],[1.817,.8165,1.457],'metal',ebony);
    k.box([.006,.008,.217],[1.6805,.824,1.457],'metal',0x77716a);
    k.round([.282,.302,.145],[1.929,.939,1.865],'paint',ebony);
    for(const y of [.87,1.023]) {
      k.rod([1.788,y,1.865],[1.777,y,1.865],.048,chrome);
      k.rod([1.777,y,1.865],[1.771,y,1.865],.041,0x151319);
    }
    k.box([.005,.012,.035],[2.0155,1.3,1.525],'metal',chrome);
  }
  drinks(k,near);
}

export function drinks(k: Villa,near: boolean) {
  // Two opening drinks cupboards with a white refrigerator liner.
  k.box([.509,.08,1.09],[1.872,.39,3.105],'wood',ebony);
  for(const z of [2.58,3.105,3.63]) k.box([.48,.808,.036],[1.884,.834,z],'wood',espresso);
  k.box([.023,.808,1.014],[2.1355,.834,3.105],'wood',espresso);
  k.round([.568,.046,1.129],[1.861,1.261,3.105],'wood',walnut);
  if(!near)return;
  for(const z of [2.8425,3.3675]) {
    const c=z<3?0xe4e1d8:0x634139;
    k.box([.021,.808,.489],[2.1135,.834,z],'paint',c);
    for(const y of [.43,.8]) k.box([.45,.021,.489],[1.878,y+.0105,z],'paint',c);
  }
  // Espresso machine: drip tray, arched carapace and chrome group head.
  k.round([.302,.045,.17],[1.861,1.3065,2.708],'paint',ebony);
  k.round([.18,.276,.164],[1.927,1.467,2.708],'paint',0x302f31,.061);
  k.rod([1.736,1.523,2.708],[1.911,1.523,2.708],.077,0x474645,'metal',20);
  k.rod([1.725,1.523,2.708],[1.736,1.523,2.708],.049);
  k.cylinder(.013,.013,.034,[1.78,1.414,2.708],'metal',chrome);
  k.cylinder(.064,.064,.007,[1.788,1.329,2.708],'metal',chrome,16);
  k.turn([1.902,1.284,2.947],[[0,0],[.092,0],[.097,.045],[.074,.199],[.068,.207],[0,.21]],'metal',chrome);
  k.cylinder(.075,.069,.013,[1.902,1.494,2.947],'paint',ebony,16);
  k.pipe([[1.902,1.454,3.011],[1.902,1.466,3.073],[1.902,1.36,3.087],[1.902,1.321,3.031]],.012,ebony,'paint');
}
