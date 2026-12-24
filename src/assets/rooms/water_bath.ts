import * as T from 'three/webgpu';
import type { V3 } from '../kit';
import { Villa, black, brass, ebony, glow, cedar, ink, pi, shell, silk, steel } from './water_kit';
import { curtains, switches, tray, tv } from './water_interior';

const stone=0xb9ad9f, silver=0xbdced0;
function wetRooms(k:Villa) {
  k.trim={marble:.0015};
  k.block(-2.91,-2.82,1.7,4.27,-4.62,-3.069,'marble',stone);
  k.block(-5.49,-2.82,4.1,4.294,-3.184,-3.056,'marble',stone);
  k.block(-5.49,-2.91,4.25,4.302,-4.64,-3.184,'wood',ebony);
  for(const [a,b] of [[-5.49,-5.36],[-4.39,-4.34],[-4.222,-4.158],[-4.038,-3.995],[-3.025,-2.91]])
    k.block(a,b,1.7,4.1,-3.166,-3.074,'marble',stone);
  k.trim={};
  if(!k.near) return;
  // Pair of interleaved bronze loops in front of each bank of shutters.
  for(const x of [-4.858,-3.555]) {
    for(const y of [1.748,2.717]) k.box([1.224,.043,.034],[x,y,-4.498],'metal',0x77624e);
    for(const s of [-1,1]) for(let j=0;j<3;j++) {
      const z=-4.498+s*.017;
      const pts:V3[]=[];
      for(let i=0;i<=18;i++) {
        const a=pi*i/9;
        const v=.464*Math.cos(a), u=(.278-.032*j)*Math.sin(a);
        pts.push([x+s*(.173+.056*j+u*(1-.28*Math.cos(a))-.335*v),2.233+v,z]);
      }
      k.pipe(pts,.012,0x90775e,21,4);
    }
  }
  for(const x of [-4.875,-3.51]) {
    k.box([.96,.01,.018],[x,3.919,-3.12],'metal',steel);
  }
  // Rain shower, controls, hand shower and flexible hose.
  k.cylinder(.022,.022,.251,[-4.832,3.999,-3.835],'metal',steel);
  k.cylinder(.156,.14,.028,[-4.832,3.971,-3.835],'metal',steel,20);
  k.cylinder(.14,.14,.007,[-4.832,3.964,-3.835],'metal',ebony,20);
  for(let i=0;i<12;i++) k.cylinder(.006,.006,.006,[-4.832+.11*Math.cos(i*pi/6),3.958,-3.835+.11*Math.sin(i*pi/6)],'metal',steel,5);
  k.soft([.038,.224,.154],[-5.471,2.827,-3.715],'metal',steel);
  for(const y of [2.77,2.89]) k.box([.072,.041,.041],[-5.416,y,-3.715],'metal',steel);
  k.pipe([[-5.38,2.762,-3.715],[-5.28,2.13,-3.826],[-5.31,2.01,-4.036],[-5.359,2.91,-4.111]],.012,steel,21);
  k.box([.133,.044,.057],[-5.4235,2.976,-4.111],'metal',steel);
  k.beam([-5.36,2.91,-4.11],[-5.326,3.13,-4.11],.036,.034,'metal',steel);
  k.soft([.06,.119,.119],[-5.313,3.167,-4.11],'metal',steel,.029);
  // Close-coupled WC.
  k.soft([.434,.785,.13],[-3.519,2.0925,-4.4],'ceramic',silk,.064,0,0,0,2);
  k.soft([.448,.041,.142],[-3.519,2.5055,-4.397],'ceramic',silk);
  k.cylinder(.038,.037,.008,[-3.519,2.526,-4.397],'metal',steel);
  const bowl=(p:number[][],c:number)=>k.turned(-3.519,1.7,-4.084,p,'ceramic',c,24,1.2);
  bowl([[0,0],[.127,0],[.116,.196],[.183,.273],[.202,.355],[.202,.398],[.164,.398],[.146,.331],[.082,.228],[0,.207]],silk);
  bowl([[.154,.398],[.201,.398],[.209,.42],[.197,.442],[.145,.442],[.137,.418],[.154,.398]],0xe4e1dc);
  k.box([.056,.166,.18],[-2.938,2.276,-3.55],'metal',black);
  k.pipe([[-2.945,2.3,-3.633],[-3.026,2.3,-3.613],[-3.026,2.3,-3.475]],.013,ink,5);
  k.beam([-3.026,2.3,-3.597],[-3.026,2.3,-3.495],.108,.108,'fabric',silk);
}

function bathTub(k:Villa) {
  const x=-4.103,z=-1.075;
  k.turned(x,1.7,z,[[0,0],[.361,0],[.394,.033],[.445,.416],[.461,.582],[.456,.611],[.439,.622],[.388,.622],[.375,.607],[.369,.55],[.324,.245],[.295,.164],[.257,.128],[.214,.12],[0,.12]],'ceramic',0xf9f7f2,44,2.034);
  k.cylinder(.036,.037,.006,[x,1.82,z],'metal',steel,14);
  for(const s of [-1,1]) for (const t of [-1,1]) {
    const u=x+s*.306, v=z+t*.332;
    for(const [d,r,c] of [[0,.03,steel],[.011,.015,ink]])
      k.add(new T.CylinderGeometry(r,r,.014,12).rotateZ(1.42).rotateY(-s*t*.265)
        .translate(u-s*(.011+d),2.063,v-t*.006),'metal',c);
  }
  // Two pairs of round whirlpool nozzles on each end wall.
  for(const s of [-1,1]) for(const dx of [-.086,.086]) for(const y of [2.027,2.16]) {
    const r=.324+(y-1.945)*.045/.305;
    const v=z+s*2.034*Math.sqrt(r*r-dx*dx);
    for(const [d,rad,c] of [[.002,.023,steel],[.009,.01,black]])
      k.add(new T.CylinderGeometry(rad,rad,.009,10).rotateX(s*1.286).rotateY(s*dx*4.9).translate(x+dx,y,v-s*d),'metal',c);
  }
  k.pipe([[x-.414,2.322,z],[x-.414,2.507,z],[x-.354,2.582,z],[x-.255,2.566,z],[x-.221,2.51,z]],.018,steel,16,8);
  for(const d of [-.21,-.118,0,.13,.218]) {
    const u=x-.414*Math.sqrt(1-d*d/.71);
    k.cylinder(.028,.025,.023,[u,2.322,z+d],'metal',steel,10);
    if(d) k.cylinder(.016,.019,.045,[u,2.345,z+d],'metal',steel);
  }
  k.turned(-4.188,1.7,.188,[[0,0],[.193,0],[.166,.25],[.179,.32],[.142,.371],[0,.371]],'wood',0xbe9e80,16);
  k.cylinder(.128,.13,.006,[-4.188,2.071,.188],'wood',0x916744,16);
  k.soft([.524,.015,1.22],[-3.257,1.7075,-1.069],'fabric',silk,.007);
}

function vanity(k:Villa) {
  k.block(-2.708,-2.287,1.7,2.065,-1.66,-.492,'wood',ink);
  k.soft([.617,.299,2.224],[-2.497,2.2145,-1.076],'stone',0xafa69b,.013);
  k.box([.585,.021,2.195],[-2.497,2.3745,-1.076],'wood',ink);
  k.soft([.649,.102,2.251],[-2.497,2.436,-1.076],'wood',0xbb9064);
  for(const z of [-1.638,-.514]) {
    k.turned(-2.452,2.487,z,[[0,0],[.086,0],[.136,.021],[.193,.074],[.229,.131],[.236,.157],[.218,.155],[.172,.091],[.102,.046],[0,.04]],'ceramic',0xe0c299,28);
    k.cylinder(.024,.024,.004,[-2.452,2.527,z],'metal',steel);
    const v=z+(z<-1?.181:-.181);
    k.cylinder(.034,.028,.041,[-2.712,2.487,v],'metal',steel,12);
    k.pipe([[-2.712,2.528,v],[-2.712,2.773,v],[-2.665,2.812,v],[-2.57,2.795,v],[-2.541,2.749,v]],.017,steel,14,8);
    k.box([.018,.055,.017],[-2.712,2.841,v],'metal',steel);
    k.box([.018,.015,.085],[-2.712,2.875,v+.03],'metal',steel);
  }
  k.soft([.556,.014,1.165],[-1.751,1.707,-1.076],'fabric',silk,.006);
}

/** Foot of the stool before the dressing table, under its mirror. */
export const stool:V3=[-1.93,1.7,-3.88];
function dressing(k:Villa) {
  k.soft([1.745,.147,.39],[-1.928,2.4055,-4.414],'wood',ebony);
  for(const x of [-2.492,-1.942,-1.392]) k.box([.532,.094,.015],[x,2.408,-4.2115],'wood',ink);
  k.box([1.76,.61,.019],[-1.93,3.046,-4.6105],'glass',silver);
  k.cylinder(.163,.163,.424,[...stool],'wood',cedar);
  k.cylinder(.176,.176,.057,[stool[0],2.124,stool[2]],'fabric',0xc2ae8f,16);
  k.turned(-1.241,2.479,-4.438,[[0,0],[.092,0],[.101,.148],[.056,.189],[0,.189]],'ceramic',0xccc2a6,12);
  switches(k,-1.009,-2.249,-1);
  // Travertine panel where the door parks, and the little dressing light.
  for(let j=0;j<5;j++) k.box([.014,.498,1.869],[-1.007,2.025+.501*j,.076],'tile',k.tone(0x958a7a,4));
  k.cylinder(.091,.091,.013,[-1.945,4.247,-4.02],'metal',steel,12);
  k.cylinder(.065,.065,.009,[-1.945,4.238,-4.02],'lamp',glow,12);
  // Low luggage rack clear of the sliding panel.
  for(const z of [.433,.706]) for(const x of [-1.46,-1.169]) k.box([.04,.358,.043],[x,1.879,z],'metal',ink);
  for(const x of [-1.46,-1.169]) k.box([.042,.022,.358],[x,2.069,.571],'wood',ink);
  for(let j=0;j<6;j++) k.box([.358,.032,.053],[-1.315,2.096,.413+j*.062],'wood',ink);
}

function outerWall(k:Villa) {
  tv(k,-5.416,-1.193,.958,1);
  k.box([.224,.227,1.771],[-5.366,1.8135,-1.149],'wood',black);
  k.soft([.291,.234,1.971],[-5.339,2.044,-1.149],'wood',ink,.009);
  k.soft([.244,.41,.25],[-5.137,1.905,.592],'wood',ink,.012);
  k.soft([.252,.032,.258],[-5.137,2.126,.592],'wood',black,.009);
  k.box([.082,.014,.029],[-5.137,2.149,.592],'metal',ebony);
  for(let i=0;i<3;i++) k.box([.016,.185,.643],[-5.1855,2.05,-1.807+i*.657],'wood',ebony);
  k.soft([.064,2.084,.757],[-5.373,2.74,.302],'wood',ink,.015,0,0,.069);
  k.soft([.012,1.957,.634],[-5.335,2.743,.302],'glass',silver,.005,0,0,.069);
  for(const z of [-2.64,.326]) {
    k.box([.042,.154,.105],[-5.469,3.733,z],'metal',brass);
    k.box([.121,.03,.03],[-5.3875,3.737,z],'metal',brass);
    k.cylinder(.017,.017,.418,[-5.334,3.587,z],'metal',ink);
    k.cylinder(.106,.101,.299,[-5.334,3.807,z],'lamp',glow,16);
  }
  // Towel valet, placed outside the shower sweep.
  for(const z of [-2.967,-2.348]) k.box([.04,1.198,.035],[-5.366,2.299,z],'wood',ink);
  for(const y of [1.79,2.44,2.875]) k.box([.034,.033,.588],[-5.366,y,-2.6575],'wood',ink);
  for(const z of [-2.801,-2.519]) {
    for(const [y,w,h] of [[2.875,.17,.391],[2.44,.265,.53]]) {
      k.soft([.091,.043,w],[-5.366,y+.038,z],'fabric',silk);
      for(const s of [-1,1]) k.soft([.029,h,w],[-5.366+s*.031,y+.017-h/2,z],'fabric',silk,.013);
      k.box([.002,.017,w-.01],[-5.3195,y+.064-h,z],'fabric',0xe4e4e6);
    }
    k.soft([.02,.326,.249],[-5.3105,2.308,z],'fabric',silk,.009);
  }
}

export function bath(k:Villa) {
  tray(k,-5.49,-1,-3.126,1.06);
  k.block(-2.822,-1.003,4.26,4.315,-4.617,-3.126,'plaster',shell);
  curtains(k,-5.31,-1.15,1.22);
  wetRooms(k);
  if(!k.near) {
    k.cylinder(.39,.47,.61,[-4.1,1.7,-1.075],'ceramic',silk,10);
    k.box([.63,.76,2.23],[-2.497,2.08,-1.076],'wood',0xbb9064);
    return;
  }
  bathTub(k);
  vanity(k);
  dressing(k);
  outerWall(k);
}
