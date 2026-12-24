import * as T from 'three/webgpu';
import type { V3 } from '../kit';
import { Villa, black, brass, cedar, ebony, glow, half, ink, pi, shell, silk, steel } from './water_kit';

export function tray(k:Villa,l:number,r:number,a:number,b:number) {
  const bottom=4.335, top=5.179, inset=.704;
  const points=(t:number,y:number):V3[]=>[[l+t,y,a+t],[r-t,y,a+t],[r-t,y,b-t],[l+t,y,b-t]];
  const low=points(0,bottom), high=points(inset,top);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4, n=Math.round((i%2?b-a:r-l)/.83);
    const at=(row:V3[],m:number):V3=>row[i].map((v,d)=>v+(row[j][d]-v)*m/n) as V3;
    k.beam(low[i],low[j],.125,.133,'wood',ink);
    if(!k.near) {
      k.face([low[i],low[j],high[j],high[i]],'weave',0xd8b68a);
      continue;
    }
    const lamp=points(.077,bottom+.026);
    k.beam(lamp[i],lamp[j],.032,.018,'lamp',glow);
    k.beam(high[i],high[j],.03,.034,'wood',ink);
    for(let m=0;m<n;m++) {
      k.face([at(low,m),at(low,m+1),at(high,m+1),at(high,m)],'weave',k.tone(0xdec198));
      k.beam(at(low,m),at(high,m),.027,.031,'wood',ink);
      if(i<2&&m) k.beam(at(high,m),at(high.slice(2).concat(high.slice(0,2)),n-m),.025,.026,'wood',ink);
    }
    if(i===1||i===3) {
      const x=i===1?r-.352:l+.352, z=(a+b)/2, side=i===1?1:-1;
      const vent=(u:number,v:number,w:number,d:number,c:number)=>{
        k.add(new T.BoxGeometry(w,.021,d).rotateZ(-side*.875).translate(x+u*.641-side*v*.768,4.757-side*u*.768-v*.641,z),'metal',c);
      };
      vent(0,.012,.301,1.07,ebony);
      vent(0,.034,.259,1.026,black);
      for(let t=-3;t<=3;t++) vent(t*.033,.055,.011,1.006,0x332d31);
      vent(0,.077,.266,.026,ink);
    }
  }
  k.face(high,'weave',0xe1c9a2);
  if(!k.near) return;
  for(const x of [l+1.085,r-1.085]) for(const z of [a+1.074,b-1.074]) {
    k.box([.128,.02,.128],[x,top-.01,z],'metal',steel);
    k.cylinder(.046,.046,.012,[x,top-.032,z],'lamp',glow,10);
  }
}

// Continuous pleated sheets. The room renderer draws both sides of the gauze.
function sheet(k:Villa,n:number,rows:number,point:(u:number,row:number)=>V3,color:number) {
  const g=new T.PlaneGeometry(1,1,n,rows), pos=g.attributes.position;
  for(let j=0;j<=rows;j++) for(let i=0;i<=n;i++) pos.setXYZ(j*(n+1)+i,...point(i/n,j));
  g.computeVertexNormals();
  k.folded(g,'fabric',color);
}

const bays=[[1.1,5.3,2.08],[-5.31,-1.15,1.22]];
function gauze(k:Villa) {
  for(const [l,r,z] of bays) for(const s of [-1,1]) {
    const x=s<0?l:r;
    sheet(k,28,5,(u,j)=>{
      const phase=pi*10*u+.28*j+.43*Math.sin(16*u);
      const spread=[.59,.57,.53,.43,.49,.52][j];
      return [x-s*(.106+u*spread),[1.724,1.766,2.09,2.91,3.56,4.241][j]+(j<2?.011*Math.cos(phase):0),
        z-.224+.049*Math.sin(phase)+.014*Math.cos(23*u)];
    },0xfffefd);
  }
  // A gently sagging roof and two fans of folded net per post.
  sheet(k,12,8,(u,j)=>[2.114+2.132*u,3.904-.047*Math.sin(pi*u)*Math.sin(pi*j/8),-4.458+2.22*j/8],silk);
  for(const s of [-1,1]) for(const t of [-1,1]) {
    const x=3.18+s*1.066,z=-3.348+t*1.11;
    for(const axis of [0,1]) {
      sheet(k,16,6,(u,j)=>{
        const f=j/6, d=1.27*u*f+.017*u;
        const lift=.19*u*Math.sin(pi*f);
        const fold=(.006+.026*f)*Math.sin(8*pi*u+.54*f)+.01*f*Math.sin(pi*u);
        const out=.061+fold+.021*f*(axis?t:s)-.047*f**8;
        return [x+s*(axis?out:.064-d),2.969+.935*f-lift,z+t*(axis?.061-d:out)];
      },silk);
    }
    // The bell below the tie opens a second time at the sewn ruffle.
    sheet(k,32,7,(u,j)=>{
      const a=2*pi*u, f=[1,.98,.81,.68,.76,.67,.38,.225][j];
      const rad=.122*f*(1+.215*Math.sin(8*a+.29*j)+.062*Math.sin(3*a));
      return [x+s*(.048+rad*Math.sin(a)),[1.727,1.762,1.881,1.905,1.947,2.18,2.78,2.984][j]+
        (j<5?.014*Math.sin(5*a+j*.2):0),z+t*(.063+rad*Math.cos(a))];
    },0xfffefe);
  }
}

export function sheer() {
  const k=new Villa();
  gauze(k);
  return k.merge();
}

export function curtains(k:Villa,l:number,r:number,z:number) {
  k.box([r-l+.2,.042,.204],[(l+r)/2,4.264,z-.309],'metal',ink);
  for(const s of [-1,1]) {
    const x=s<0?l:r;
    if(!k.near) k.box([.39,2.52,.147],[x,2.96,z-.312],'fabric',shell);
    else {
      // Closed fluted section with a slightly uneven hem.
      const point=(u:number,j:number):V3=>{
        const a=u*pi*2, w=1+.22*Math.cos(10*a+.18*j);
        return [x-s*(.108+.182*Math.sin(a)*w),[1.723,1.77,2.81,4.243][j]+(j<2?.012*Math.sin(6*a):0),
          z-.385+.064*Math.cos(a)*w];
      };
      for(let i=0;i<40;i++) for(let j=0;j<3;j++) {
        const a=i/40,b=(i+1)/40;
        const face=[point(a,j),point(b,j),point(b,j+1),point(a,j+1)];
        k.face(s>0?face.reverse():face,'fabric',k.tone(z>2?0x675f5b:0x8e8e8c,4));
      }
    }
  }
}

export function tv(k:Villa,x:number,z:number,w:number,s:number) {
  k.box([.049,w*.34,.34],[x-.049*s,3.014,z],'metal',ink);
  k.soft([.049,w*.58,w],[x,3.014,z],'paint',black);
  k.box([.006,w*.58-.03,w-.03],[x+s*.0275,3.014,z],'glass',0x1d1d27);
  k.box([.008,.009,.052],[x+s*.0285,3.022-w*.29,z],'metal',steel);
}
export function switches(k:Villa,x:number,z:number,s:number) {
  k.box([.017,.123,.124],[x,2.801,z],'metal',0x999389);
  for(const u of [-1,1]) k.box([.01,.083,.041],[x+.0135*s,2.801,z+.026*u],'metal',ebony);
}

function study(k:Villa) {
  // The full width desk blocks the old glazed service leaf (frames 00 and 20).
  k.soft([1.338,.052,.518],[0,2.461,.766],'wood',ink,.008);
  for(const s of [-1,1]) {
    const x=s*.575;
    k.box([.092,.029,.491],[x,1.7145,.766],'metal',black);
    for(const a of [-1,1]) k.beam([x+a*.016,1.729,.766+a*.208],[x+a*.016,2.435,.766-a*.208],.031,.038,'metal',ink);
  }
  k.box([1.153,.032,.032],[0,2.014,.728],'metal',ink);
  k.turned(.105,1.7,.34,[[0,0],[.119,0],[.131,.025],[.169,.25],[.176,.432],[.17,.455],[0,.455]],'metal',0x394146,24);
  k.soft([1.012,.012,.61],[-.094,1.706,-3.764],'fabric',silk,.005);
  // Four tapered sides leave a real open well between the chrome rails.
  const x=.637,z=-3.824;
  k.box([.24,.029,.241],[x,1.7145,z],'metal',ink);
  for(const s of [-1,1]) {
    k.add(new T.BoxGeometry(.018,.597,.277).rotateZ(-s*.047).translate(x+s*.128,2.024,z),'metal',black);
    k.add(new T.BoxGeometry(.242,.506,.016).rotateX(s*.047).translate(x,1.981,z+s*.124),'metal',black);
    for(let j=0;j<3;j++) k.box([.273,.009,.009],[x,2.246+.03*j,z+s*.141],'metal',steel);
  }
  k.cylinder(.014,.082,.66,[x,1.729,z],'fabric',ink,12);
  k.cylinder(.013,.013,.114,[x,2.389,z],'metal',steel);
  k.cylinder(.025,.029,.172,[x,2.503,z],'paint',black);
  for(const z of [-3.937,.58]) {
    k.cylinder(.084,.084,.023,[0,4.247,z],'metal',steel);
    k.cylinder(.063,.063,.012,[0,4.235,z],'lamp',glow);
  }
}

function fourPoster(k:Villa) {
  k.soft([2.074,.167,2.205],[3.18,1.9335,-3.35],'wood',ink,.023);
  k.soft([2.02,.31,2.117],[3.18,2.172,-3.34],'fabric',silk,.096,0,0,0,2);
  // Duvet turns over the foot and gathers just above the platform.
  const drop=(u:number,j:number):V3=>{
    const wave=Math.sin(u*pi*14+.32*j)+.4*Math.sin(u*pi*30);
    return [2.18+2*u,[2.001,2.027,2.204,2.336,2.389][j]+(j<2?.009*wave:0),
      [-2.248,-2.251,-2.264,-2.274,-2.298][j]+.009*wave*(1-j/4)];
  };
  for(let i=0;i<40;i++) for(let j=0;j<4;j++) {
    const a=i/40,b=(i+1)/40;
    k.face([drop(a,j),drop(b,j),drop(b,j+1),drop(a,j+1)],'fabric',k.tone(j?silk:0xe9e6e3,2));
  }
  k.soft([2.026,.083,1.53],[3.18,2.3685,-3.057],'fabric',0xfffdf9,.041,0,0,0,2);
  k.soft([2.002,.04,.238],[3.18,2.43,-3.68],'fabric',0xf1efed,.019);
  k.soft([2.085,.959,.106],[3.18,2.1795,-4.509],'wood',ink,.028);
  k.box([1.993,.035,.196],[3.18,2.6765,-4.512],'wood',ink);
  const piping=0x545763;
  k.pipe([[2.172,2.355,-2.66],[2.187,2.403,-2.66],[2.24,2.413,-2.66],
    [3.18,2.413,-2.655],[4.12,2.413,-2.66],[4.173,2.403,-2.66],[4.188,2.355,-2.66]],.003,piping,20,5,'fabric');
  for(const s of [-1,1]) {
    const x=3.18+s*1.066;
    for(const t of [-1,1]) {
      const z=-3.348+t*1.11;
      k.box([.054,2.204,.054],[x,2.802,z],'wood',ink);
      const u=x+.043*s,v=z+.062*t;
      k.beam([x,2.962,z],[u,2.962,v],.025,.027,'fabric',silk);
      k.cylinder(.039,.04,.029,[u,2.951,v],'fabric',silk,12);
      for(const a of [-1,1]) k.pipe([[u,2.97,v+t*.033],[u+.048*a,2.989,v+t*.047],
        [u+.051*a,2.958,v+t*.052],[u,2.961,v+t*.033],[u+.032*a,2.904,v+t*.045]],.007,silk,9,4,'fabric');
    }
    k.box([.048,.055,2.17],[x,3.874,-3.348],'wood',ink);
    k.box([2.078,.055,.048],[3.18,3.874,-3.348+s*1.11],'wood',ink);
    for(const t of [0,1]) {
      pillow(k,s,t,piping);
    }
    const nx=3.18+s*1.761;
    k.box([ .937,.063,.295],[nx,2.2585,-4.47],'wood',ink);
    k.box([.937,.339,.02],[nx,2.4585,-4.61],'plaster',0xd3ccbc);
    k.box([.937,.039,.095],[nx,2.645,-4.57],'wood',ink);
    k.box([.937,.056,.29],[nx,1.736,-4.47],'wood',ink);
    for(const a of [-1,1]) k.box([.03,.344,.194],[nx+a*.452,2.458,-4.51],'wood',ink);
    const jar=3.18+s*1.993;
    k.turned(jar,2.29,-4.474,[[0,0],[.071,0],[.093,.031],[.092,.152],[.059,.186],[.064,.203],[0,.203]],'ceramic',0x606952,12);
    k.cylinder(.022,.014,.024,[jar,2.493,-4.474],'metal',brass);
    k.soft([.54,.016,.925],[3.18+s*1.458,1.708,-3.256],'fabric',0xe1d9ce,.007);
  }
  // Recessed plinth under the mattress platform.
  k.box([1.84,.15,1.996],[3.18,1.775,-3.346],'wood',black);
}

// Lofted cotton, pinched into a piped flange. Rings run from back to front.
function pillow(k:Villa,s:number,t:number,c:number) {
  const w=t?.419:.462,h=t?.181:.22, n=24;
  const rings=[[.28,-.109],[.8,-.087],[.96,-.042],[1,0],[1.078,.004],[1.078,.013],[1,.014],[.985,.02],[.97,.02],[.916,.066],[.735,.099],[.29,.113]];
  const pt=(i:number,j:number):V3=>{
    const a=i*2*pi/n, curve=(v:number)=>Math.sign(v)*Math.pow(Math.abs(v),.37);
    const [r,d]=rings[j],u=curve(Math.cos(a))*r,v=curve(Math.sin(a))*r;
    return [3.18+s*(t?.466:.503)+u*w,Math.max(2.327,2.553-t*.04+h*v+.026*u*u+.18*d+.009*Math.sin(a*4+s)),
      -4.278+t*.239+d-.18*h*v+.024*u*u];
  };
  for(let i=0;i<n;i++) {
    for(let j=0;j<rings.length-1;j++)
      k.face([pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1)],'fabric',j===7?c:j===4?0xdddfe4:silk);
    for(const j of [0,rings.length-1]) {
      const f:V3[]=[[3.18+s*(t?.466:.503),2.553-t*.04,-4.278+t*.239+rings[j][1]],pt(i,j),pt(i+1,j)];
      k.face(j?f:f.reverse(),'fabric',silk);
    }
  }
}

function lighting(k:Villa) {
  for(const [x,z] of [[1.424,-4.081],[4.899,-4.081],[1.58,1.37]]) {
    k.cylinder(.177,.17,.024,[x,1.7,z],'metal',brass,16);
    k.cylinder(.164,.051,.032,[x,1.724,z],'metal',ink,16);
    k.cylinder(.021,.021,1.091,[x,1.756,z],'metal',ink,10);
    k.cylinder(.013,.013,.342,[x,2.847,z],'metal',brass);
    k.turned(x,3.062,z,[[.208,0],[.202,.291],[.195,.291],[.201,0],[.208,0]],'lamp',glow,20);
    k.cylinder(.041,.04,.115,[x,3.189,z],'lamp',0xffedc1,10);
    for(const s of [-1,1]) k.beam([x,3.15,z],[x+.202*s,3.15,z],.005,.006,'metal',brass);
  }
  const x=3.18,z=-1.776;
  k.cylinder(.122,.095,.074,[x,5.105,z],'metal',black,16);
  k.cylinder(.018,.018,.555,[x,4.55,z],'metal',brass,10);
  k.turned(x,4.413,z,[[0,0],[.106,0],[.149,.044],[.156,.127],[.101,.166],[0,.166]],'metal',ink);
  k.cylinder(.111,.133,.039,[x,4.395,z],'metal',brass,16);
  for(let i=0;i<5;i++) {
    const a=i*pi*.4;
    k.soft([.642,.021,.132],[x+.45*Math.cos(a),4.494,z-.45*Math.sin(a)],'wood',0x28242a,.009,a,.092);
  }
  k.cylinder(.071,.084,.045,[2.665,5.134,-2.876],'paint',shell,12);
}

function bar(k:Villa) {
  k.soft([.621,.052,1.326],[5.163,2.608,.68],'wood',ebony);
  for(const z of [.048,.68,1.312]) k.box([.572,.881,.039],[5.161,2.1405,z],'wood',ink);
  k.block(5.447,5.47,1.7,2.581,.068,1.292,'wood',ink);
  k.block(4.879,5.447,1.7,1.785,.068,1.292,'wood',ebony);
  for(const z of [.38,.98]) {
    const m=z<.5?'ceramic':'wood', c=z<.5?0xd9dfe1:cedar;
    k.box([.009,.772,.551],[5.441,2.183,z],m,c);
    for(const y of [1.81,2.127,2.411]) {
      k.box([.52,.024,.554],[5.166,y-.012,z],m,c);
      k.box([.018,.047,.554],[4.897,y+.0115,z],m,c);
    }
  }
  // White insulated liner and seal of the refrigerator, drawer pulls
  // in the crockery bay. Both start behind the plane of the moving stiles.
  for(const z of [.094,.646]) k.box([.519,.749,.017],[5.176,2.168,z],'ceramic',0xe9ebeb);
  for(const y of [1.81,2.127,2.411]) {
    k.box([.015,.021,.134],[4.88,y+.013,.98],'metal',steel);
    k.box([.01,.013,.538],[4.883,y+.014,.38],'ceramic',silk);
  }
  const y=2.634;
  k.soft([.312,.039,.19],[5.138,y+.0195,.215],'paint',black);
  k.soft([.209,.294,.174],[5.197,y+.186,.215],'metal',0xf0eeeb,.023,0,0,0,2);
  k.soft([.115,.098,.151],[5.059,y+.268,.215],'paint',ink,.031);
  k.cylinder(.021,.021,.044,[5.043,y+.175,.215],'metal',steel);
  k.cylinder(.012,.012,.007,[5.193,y+.333,.218],'lamp',0x6eb694);
  k.turned(5.266,y,.493,[[0,0],[.091,0],[.1,.026],[.086,.207],[.066,.228],[0,.228]],'metal',0x66686a,14);
  k.pipe([[5.28,2.809,.568],[5.28,2.797,.647],[5.28,2.7,.628],[5.28,2.681,.576]],.013,black,10);
  k.cylinder(.064,.046,.019,[5.266,2.862,.493],'paint',black);
  k.turned(5.165,1.7,-.213,[[0,0],[.14,0],[.148,.017],[.148,.326],[.142,.334],[0,.334]],'metal',0x7e8085,18);
  k.cylinder(.151,.146,.024,[5.165,2.034,-.213],'metal',steel,18);
  k.box([.06,.022,.088],[4.997,1.738,-.213],'metal',black);
}

export function interior(k:Villa) {
  tray(k,1,5.49,-4.62,1.92);
  curtains(k,1.1,5.3,2.08);
  if(!k.near) {
    k.box([2.108,.542,2.19],[3.18,1.971,-3.348],'fabric',silk);
    for (const x of [2.114,4.246]) for(const z of [-4.458,-2.238]) k.box([.114,2.22,.123],[x,2.81,z],'fabric',silk);
    k.box([1.109,.51,1.89],[1.75,1.955,.308],'fabric',silk);
    k.box([.62,.934,1.32],[5.163,2.167,.68],'wood',ebony);
    return;
  }
  study(k);
  fourPoster(k);
  lighting(k);
  tv(k,5.416,-2.298,1.35,-1);
  k.soft([.079,.065,1.033],[5.426,2.555,-2.298],'paint',black,.01);
  bar(k);
  k.soft([.405,.26,3.63],[5.279,2.046,-2.321],'wood',ink);
  for(let i=0;i<5;i++) k.box([.017,.209,.708],[5.068,2.047,-3.77+i*.726],'wood',ebony);
  for(const z of [-2.426,-1.713]) k.box([.369,.166,.023],[5.28,2.259,z],'wood',black);
  k.box([.381,.023,.745],[5.28,2.3535,-2.0695],'wood',ink);
  k.soft([.288,.048,.308],[5.257,2.2,-1.941],'metal',0x999b9f,.009);
  k.box([.003,.012,.185],[5.112,2.203,-1.941],'paint',black);
  k.soft([.314,.426,.279],[5.267,2.389,-1.425],'paint',black);
  k.soft([1.135,.206,1.815],[1.763,1.889,.161],'wood',ink);
  for(const z of [-.59,.92]) k.box([.913,.086,.079],[1.763,1.743,z],'wood',ink);
  k.soft([1.107,.217,1.77],[1.763,2.1005,.161],'fabric',silk,.083,0,0,0,2);
  k.soft([.077,.535,1.814],[1.164,2.0535,.161],'wood',ink);
  for(const z of [-.769,1.091]) k.soft([1.136,.466,.043],[1.763,2.019,z],'wood',ink);
  for(const s of [-1,1]) k.soft([.462,.463,.172],[1.412,2.467,.21+s*.307],'fabric',s>0?0xba869c:0xac768d,.085,half,-.331,s*.37,2);
  switches(k,1.009,-2.34,1);
  switches(k,1.009,1.256,1);
}
