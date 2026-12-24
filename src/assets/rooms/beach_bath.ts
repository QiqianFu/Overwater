import * as T from 'three/webgpu';
import { Villa, ivory, espresso, ebony, chrome, glow } from './beach_kit';
import type { V3 } from '../kit';

const porcelain=0xfcfdff, render=0xe6e7e6;

// Layered lanceolate leaves. A central rib, curled tips and a darker underside.
export function plant(k: Villa,x:number,y:number,z:number,h:number,r:number) {
  k.cylinder(.014,.009,h*.67,[x,y,z],'wood',0x6d5433);
  for(let i=0;i<15;i++) {
    const a=i*2.4, f=i/15, base=h*(.22+.44*f), reach=r*(1-.64*f);
    const color=k.stain([0x446422,0x8f9a36,0x637926,0x79852d,0x76422a][i%5],12);
    const point=(t:number,s:number,dy:number):V3=>{
      const w=s*.14*r*Math.sin(Math.PI*t), d=t*reach;
      return [x+d*Math.sin(a)+w*Math.cos(a),
        y+base+h*((.48-.23*f)*t-(.59-.69*f)*t*t)-Math.abs(w)*.38+dy,
        z+d*Math.cos(a)-w*Math.sin(a)];
    };
    for(const s of [-1,1]) {
      const edge=[point(0,0,0),point(.33,s,0),point(.68,s,0),point(1,0,0)];
      const rib=[point(0,0,0),point(.33,0,.004),point(.68,0,.004),point(1,0,0)];
      const back=[point(0,0,0),point(.33,0,-.006),point(.68,0,-.006),point(1,0,0)];
      for(const [j,l] of [[0,1],[1,2],[2,3]]) for(const line of [rib,back]) {
        const points=[edge[j],edge[l]];
        if(l<3) points.push(line[l]);
        if(j>0) points.push(line[j]);
        k.face((s>0)===(line===rib)?points:points.reverse(),'foliage',line===rib?color:color-0x101010);
      }
    }
  }
}

export function faucet(k:Villa,x:number,y:number,z:number,dir:number) {
  k.cylinder(.036,.034,.014,[x,y,z],'metal',chrome,16);
  k.pipe([[x,y+.014,z],[x,y+.21,z],[x,y+.281,z+.045*dir],[x,y+.281,z+.134*dir],
    [x,y+.214,z+.185*dir]],.014,chrome,'metal',18);
  k.cylinder(.017,.017,.027,[x,y+.191,z+.185*dir],'metal',chrome,12);
  k.rod([x+.012,y+.081,z],[x+.04,y+.081,z],.017);
  k.cylinder(.005,.005,.086,[x+.04,y+.081,z],'metal',chrome);
}

// Small eased edge on the exposed face. The back sits on the wall or
// floor slab. Local +y points into the room before rotating onto a wall.
function tile(k: Villa, at: V3, width: number, length: number, h: number, color: number,
  wall=0, back=false) {
  const ring=(y:number,inset:number):V3[]=>{
    const w=width/2-inset, d=length/2-inset;
    return [[-w,d],[w,d],[w,-d],[-w,-d]].map(([x,z])=>{
      const [a,b,c]=back ? [x,z,-y] : wall ? [-wall*y,wall*x,z] : [x,y,z];
      return [at[0]+a,at[1]+b,at[2]+c];
    });
  };
  const base=ring(-h/2,0), rim=ring(h/2-.002,0), top=ring(h/2,.003);
  k.face(top,'tile',color);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    k.face([base[i],base[j],rim[j],rim[i]],'tile',color-0x171717);
    k.face([rim[i],rim[j],top[j],top[i]],'tile',color-0x080808);
  }
}

export function bath(k: Villa,near:boolean) {
  const n=near?6:1, m=near?4:1;
  const limestone=()=>k.stain([0xb6b5b2,0xb8b1a8,0xa6a5a1,0xb4aea7,0xaaa9a9][Math.floor(k.random()*5)],7);
  const flagstone=()=>k.stain([0x766e6a,0x8d8985,0x837e7a,0x7c7b79,0x8c847b][Math.floor(k.random()*5)],7);
  for(let i=0;i<n;i++) for(let j=0;j<m;j++)
    tile(k,[-2.15+(i+.5)*4.30/n,.335,-4.69+(j+.5)*2.41/m],4.30/n-.002,2.41/m-.002,.03,flagstone());
  for(const s of [-1,1]) for(let i=0;i<m;i++) for(let j=0;j<(near?5:1);j++)
    tile(k,[s*2.14,.35+(j+.5)*(near?.524:2.62),-4.69+(i+.5)*2.41/m],
      (near?.524:2.62)-.003,2.41/m-.003,.02,limestone(),s);
  // Floating marble box with two vessel sinks.
  k.round([1.63,.412,.564],[-1.315,.853,-2.562],'marble',0x976b4b,.009);
  for(const x of [-1.749,-.886]) {
    if(!near) k.cylinder(.148,.21,.154,[x,1.059,-2.599],'ceramic',porcelain);
    else {
      k.turn([x,1.059,-2.599],[[0,0],[.135,0],[.151,.012],[.21,.15],[.207,.156],[.196,.154],
        [.174,.088],[.133,.039],[.09,.023],[0,.022]],'ceramic',porcelain,24);
      k.cylinder(.024,.024,.006,[x,1.081,-2.599],'metal',chrome,16);
      faucet(k,x,1.059,-2.363,-1);
    }
  }
  k.box([.048,.898,.699],[-2.106,1.959,-2.696],'wood',espresso);
  k.box([.008,.871,.67],[-2.078,1.959,-2.696],'metal',0x99aaa9);
  if(near) {
    for(let i=0;i<2;i++) for(let j=0;j<5;j++)
      tile(k,[1.139+i*.661,.612+.524*j,-2.29],.657,.52,.02,limestone(),0,true);
    // Phone with looped cord beside the vanity.
    k.round([.038,.201,.101],[-2.111,1.438,-3.134],'paint',ivory);
    k.pipe([[-2.092,1.36,-3.134],[-2.052,1.376,-3.134],[-2.052,1.505,-3.134],[-2.092,1.519,-3.134]],.021,ivory,'paint');
    k.pipe([[-2.059,1.361,-3.134],[-2.066,1.214,-3.154],[-2.091,1.204,-3.186],[-2.111,1.342,-3.178]],.004,ivory,'paint',19);
    k.box([.015,.091,.076],[-2.1225,1.419,-2.491],'metal',chrome);
    for(const x of [-1.73,-.89,1.265]) {
      k.cylinder(.082,.082,.011,[x,2.959,-2.839],'metal',chrome,16);
      k.cylinder(.058,.058,.004,[x,2.955,-2.839],'lamp',glow,16);
    }
    for(const [x,z,w,d] of [[-1.337,-3.123,.777,.424],[.392,-3.882,.571,.951]])
      k.round([w,.01,d],[x,.355,z],'fabric',ivory,.004);
    shower(k);
    wc(k);
  }
  court(k,near);
}

function shower(k: Villa) {
  k.box([.079,.017,.079],[1.612,2.9615,-3.334],'metal',chrome);
  k.cylinder(.012,.012,.151,[1.612,2.802,-3.334],'metal',chrome);
  k.round([.249,.023,.249],[1.612,2.7905,-3.334],'metal',chrome,.009);
  k.box([.226,.004,.226],[1.612,2.777,-3.334],'metal',0x626961);
  for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++)
    k.cylinder(.004,.004,.004,[1.612+i*.032,2.771,-3.334+j*.032],'paint',0xd5d4c2,5);
  // Keep the mixer and flexible spray accessible with the door folded
  // back. Mount the set beside the rain head on the adjacent tiled wall.
  k.round([.024,.184,.133],[2.118,1.433,-3.30],'metal',chrome);
  k.rod([2.106,1.433,-3.30],[2.059,1.433,-3.30],.018);
  k.beam([2.059,1.433,-3.30],[2.059,1.383,-3.256],.014,.014,'metal',chrome);
  k.rod([2.13,1.463,-2.981],[2.036,1.463,-2.981],.019);
  k.rod([2.036,1.39,-2.981],[2.02,1.636,-2.981],.014);
  k.rod([2.035,1.659,-2.981],[1.999,1.659,-2.981],.048);
  k.rod([1.999,1.659,-2.981],[1.995,1.659,-2.981],.041,0x686765);
  k.pipe([[2.036,1.394,-2.981],[1.99,.725,-2.989],[2.027,.65,-2.946],
    [2.076,.735,-2.916],[2.104,1.318,-2.914],[2.13,1.329,-2.914]],.008,chrome,'metal',22);
  k.box([.147,.006,.147],[1.962,.353,-2.487],'metal',chrome);
  for(let j=-3;j<=3;j++) k.box([.009,.001,.114],[1.962+.016*j,.3565,-2.487],'paint',ebony);
  k.box([.284,.014,.143],[1.975,1.727,-2.3715],'metal',chrome);
  for(const x of [1.839,2.111]) k.rod([x,1.734,-2.435],[x,1.792,-2.435],.005);
  k.rod([1.839,1.792,-2.435],[2.111,1.792,-2.435],.005);
  // Wall rack with lower towel bar.
  for (const z of [-4.49,-3.84]) {
    k.rod([2.13,1.975,z],[1.848,1.975,z],.012);
    k.rod([2.13,1.806,z],[1.971,1.806,z],.012);
    k.rod([2.114,1.786,z],[2.114,1.995,z],.013);
  }
  for(let i=0;i<5;i++) k.rod([1.86+i*.058,1.978,-4.49],[1.86+i*.058,1.978,-3.84],.009);
  k.rod([1.973,1.806,-4.49],[1.973,1.806,-3.84],.012);
  for(const z of [-4.294,-4.036]) {
    k.round([.043,.446,.224],[1.973,1.602,z],'fabric',ivory,.02);
    k.box([.002,.024,.21],[1.9505,1.427,z],'fabric',0xe8ddca);
  }
}

export function wc(k: Villa, compact = false) {
  const z=-3.639;
  k.round([.195,.699,.392],[-2.0215,.6995,z],'ceramic',porcelain,.051);
  k.round([.213,.051,.408],[-2.0215,1.0745,z],'ceramic',porcelain,.019);
  k.cylinder(.031,.031,.006,[-2.018,1.1,z],'metal',chrome,16);
  k.turn([-1.683,.35,z],[[0,0],[.151,0],[.163,.018],[.184,.23],[.186,.337],[.174,.363],[0,.363]],'ceramic',porcelain,24,1.38);
  k.turn([-1.68,.713,z],[[0,0],[.18,0],[.182,.023],[.178,.035],[0,.04]],'ceramic',ivory,24,1.343);
  if (compact) return;
  k.rod([-2.13,1.239,z+.299],[-2.039,1.239,z+.299],.017);
  k.pipe([[-2.044,1.239,z+.299],[-2.035,.52,z+.305],[-2.073,.485,z+.299],[-2.13,.685,z+.298]],.008);
  k.box([.213,.031,.245],[-2.0235,.825,-4.018],'wood',ebony);
  k.cylinder(.105,.105,.248,[-1.942,.35,-4.014],'metal',0x454348,16);
  k.cylinder(.11,.107,.031,[-1.942,.598,-4.014],'metal',0x626064,16);
  k.round([.364,.525,.373],[-1.917,.6125,-4.401],'weave',0x1e2a3c,.026);
  k.round([.387,.042,.394],[-1.918,.896,-4.401],'weave',0x243145,.019);
  for(let j=-6;j<=6;j++) k.box([.006,.458,.01],[-1.732,.62,-4.401+j*.025],'weave',0x334053);
}

// Split-face limestone. Keep paired courses at the heights of the niche
// sills, but vary the split, joint position and exposed depth of each stone.
function stackedStone(k: Villa) {
  const niches=[[-.912,-.38,9,12],[.193,.697,6,9],[1.02,1.266,12,19]];
  const pitch=2.412/27, colors=[0xa79687,0xb8a892,0xb29f87,0x909294,0xcdbfad,0xae957a,0xbfb5ac];
  for(let i=0;i<27;i++) {
    const niche=niches.find(([, ,a,b])=>i>=a && i<b);
    const spans=niche?[[-2.15,niche[0]],[niche[1],2.15]]:[[-2.15,2.15]];
    const y=.35+i*pitch, split=y+pitch*(.38+.24*k.random());
    for(const [l,r] of spans) {
      let x=l;
      while(x<r) {
        let end=x+.38+.36*k.random();
        if(end>r-.19) end=r;
        const courses=k.random()<.13 ? [[y,y+pitch]] : [[y,split],[split,y+pitch]];
        for(const [low,high] of courses) {
          let a=x;
          while(a<end) {
            let b=a+.17+.21*k.random();
            if(b>end-.125) b=end;
            const d=.11+.021*k.random();
            const c=k.stain(colors[Math.floor(k.random()*colors.length)],10);
            // Bedded into the masonry backing, with four exposed returns.
            const g=new T.BoxGeometry(b-a-.0025,high-low-.0025,d);
            g.setIndex(Array.from(g.index!.array.slice(0,30)));
            const p=g.attributes.position;
            for(let j=0;j<p.count;j++) if(p.getZ(j)>0)
              p.setZ(j,p.getZ(j)+.036*p.getX(j)*(i%2?1:-1)+.06*p.getY(j));
            g.computeVertexNormals();
            k.add(g.translate((a+b)/2,(low+high)/2,-7.845+d/2),'stone',c);
            a=b;
          }
        }
        x=end;
      }
    }
  }
  for(const [a,b,l,h] of niches) {
    const y=.35+l*pitch;
    k.box([b-a,(h-l)*pitch,.009],[(a+b)/2,y+(h-l)*pitch/2,-7.8405],'marble',0x313638);
    k.box([b-a,.016,.13],[(a+b)/2,y+.008,-7.771],'marble',0x505251);
  }
}

// Exposed chips of coral in the fine stone bed. Batch by colour and
// jitter within cells, leaving the tub, plants and stepping stones clear.
function pebbles(k: Villa) {
  const colors=[0xb3b3ae,0xc9cacb,0xf7f7f3,0x909399,0xbfbcb6];
  const batches=colors.map(()=>[] as number[]);
  for(const side of [-1,1]) for(let i=0;i<17;i++) for(let j=0;j<31;j++) {
    const x=side*(.39+.102*i+.066*k.random()), z=-4.71-.096*j-.062*k.random();
    if(z< -6.30 && Math.abs(x)<1.26) continue;
    if(Math.abs(x)>1.61 && (z< -5.56 || side<0)) continue;
    const a=2*Math.PI*k.random(), r=.007+.009*k.random(), h=.002+.004*k.random();
    const dst=batches[Math.floor(k.random()*colors.length)];
    const rim=(n:number)=>[x+r*Math.cos(a+2*Math.PI*n/3),.35,z-.8*r*Math.sin(a+2*Math.PI*n/3)];
    for(let n=0;n<3;n++) dst.push(...rim(n),...rim(n+1),x,.35+h,z);
  }
  batches.forEach((pos,i)=>{
    const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(pos,3));
    k.add(g,'stone',colors[i]);
  });
}

function court(k:Villa,near:boolean) {
  k.box([4.30,.03,3.03],[0,.335,-6.205],'stone',0xdce0e4);
  for(const s of [-1,1]) {
    k.box([.15,2.442,3.155],[2.225*s,1.541,-6.2675],'plaster',render);
    k.box([.183,.052,3.07],[2.225*s,2.788,-6.225],'plaster',ivory);
  }
  k.box([4.6,2.442,.155],[0,1.541,-7.9225],'stone',0x877b71);
  k.box([4.633,.052,.24],[0,2.788,-7.88],'plaster',ivory);
  if(near) {
    stackedStone(k);
    k.box([4.296,.065,.0035],[0,2.953,-4.69175],'paint',ivory);
    for(let i=0;i<10;i++)
      k.box([4.30,.034,.048],[0,2.851+.014*i,-5.2125+i*.055],'paint',0xf4f4f3);
    for(let i=-3;i<=3;i++) k.beam([i*.676,2.818,-5.24],[i*.676,2.958,-4.69],.047,.032,'paint',ivory);
    k.box([4.3,.111,.07],[0,2.886,-5.274],'paint',ivory);
    for(const s of [-1,1]) {
      k.box([.075,.084,.083],[2.1125*s,2.169,-5.004],'metal',ivory);
      k.round([.123,.194,.149],[2.014*s,2.169,-5.004],'paint',ivory,.013);
      for(const y of [2.068,2.27]) k.box([.076,.008,.102],[2.014*s,y,-5.004],'lamp',glow);
      k.box([.268,.091,.05],[1.748*s,.739,-7.7315],'metal',chrome);
      k.box([.215,.053,.007],[1.748*s,.739,-7.703],'lamp',glow);
      plant(k,s*1.714,.35,-7.18,1.56,.416);
      plant(k,s*1.664,.35,-6.472,.844,.417);
      plant(k,s*1.832,.35,-5.853,1.05,.306);
    }
    // Low garden tap under the towel rail and high chrome wall fitting.
    k.rod([-2.15,.625,-5.19],[-2.133,.625,-5.19],.037,chrome,'metal',8);
    k.rod([-2.133,.625,-5.19],[-2.027,.625,-5.19],.014,chrome,'metal',6);
    k.rod([-2.04,.625,-5.19],[-2.04,.584,-5.19],.015,chrome,'metal',6);
    k.rod([-2.094,.635,-5.19],[-2.094,.667,-5.19],.009,chrome,'metal',6);
    k.box([.013,.01,.071],[-2.094,.672,-5.19],'metal',chrome);
    k.rod([2.15,2.39,-6.61],[2.134,2.39,-6.61],.046,chrome,'metal',8);
    k.rod([2.134,2.39,-6.61],[2.119,2.39,-6.61],.022,0x706f69,'metal',6);
    // Freestanding timber towel ladder on the garden side.
    for(const z of [-5.57,-4.762]) k.beam([-1.842,.355,z],[-2.119,1.365,z],.038,.038,'wood',espresso);
    for(const y of [1.014,1.354]) k.box([.04,.039,.774],[-1.842-(y-.355)*.274,y,-5.166],'wood',espresso);
    pebbles(k);
  }
  for(let i=0;i<4;i++)
    tile(k,[0,.3725,-4.914-.393*i],.722,.334,.045,k.stain(0x92999c,9));
  // Hydrotherapy bath. Four deep returns surround a recessed water surface.
  k.box([2.415,.245,1.348],[0,.4725,-7.013],'plaster',0xd3d2ce);
  for (const s of [-1,1]) {
    k.box([2.415,.217,.178],[0,.7035,-7.013+s*.585],'plaster',0xd3d2ce);
    k.box([.205,.217,.992],[s*1.105,.7035,-7.013],'plaster',0xd3d2ce);
    k.round([2.45,.068,.193],[0,.846,-7.013+s*.5935],'ceramic',porcelain,.012);
    k.round([.225,.068,.994],[s*1.1125,.846,-7.013],'ceramic',porcelain,.012);
    if(near) {
      k.round([.199,.064,.365],[s*1.107,.912,-7.013],'fabric',0x859399,.027);
      for(const x of [-.673,-.379,.379,.673]) {
        k.rod([x,.764,-7.013+s*.496],[x,.764,-7.013+s*.478],.041);
        k.rod([x,.764,-7.013+s*.478],[x,.764,-7.013+s*.475],.023,0x526668);
      }
      k.cylinder(.023,.022,.062,[s*.118,.88,-7.609],'metal',chrome,12);
    }
  }
  k.box([2.005,.119,.992],[0,.6545,-7.013],'poolWater',0x8acacc);
  if(near) faucet(k,0,.88,-7.609,1);
}
