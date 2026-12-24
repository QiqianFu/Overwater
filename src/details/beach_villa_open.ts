import type { DetailPlacement } from '../assets/kit';
import { beds } from '../assets/rooms/beach_bedroom';
import { loungers } from '../assets/rooms/beach_deck';

export const details: DetailPlacement[] = [];
function put(item:string,x:number,y:number,z:number,angle=0,scale=1) {
  details.push({item:'bv_'+item,x,y,z,angle,scale});
}

// Upper duvet, window seat and luggage rack.
for (const z of beds) {
  put('swan',-.482,.99,z,Math.PI/2);
  for(const s of [-1,1]) {
    put('flower',-.19,.99,z+s*.321,s*.41);
    put('flower',-1.05,1.025,z+s*.445,s*.64,.84);
    // Tucked under the projecting side of the platform, toes facing in.
    const side=z===beds[0] ? -1 : 1;
    put('slipper',-1.446+s*.069,.35,z+side*.702,side<0 ? .045 : Math.PI-.045);
  }
}
put('hat',-.283,.835,4.092,.24);
put('book',-.634,.835,4.06,.157);
put('book',-1.786,1.102,-1.343,.23);
function water(item:string,x:number,y:number,z:number,angle=0,scale=1) {
  details.push({item:'wv_'+item,x,y,z,angle,scale});
}
water('orchid',-1.882,1.102,-1.146,-Math.PI/2,.86);
water('capsules',1.697,1.284,2.971,Math.PI/2);
water('amenities',1.953,1.998,3.34);
water('jar',1.975,1.998,2.846);
water('books',1.984,1.998,3.067,Math.PI/2,.79);
water('towel',-1.62,.524,-2.555,0,.78);
water('towel',-1.002,.524,-2.555,0,.78);
water('orchid',-1.962,1.059,-2.397,Math.PI/2,.65);

// Hangers rest over the rail at 2.18. Spare pair on the wardrobe floor.
for(const x of [1.098,1.321]) {
  put('robe',x,.864,-1.873);
  put('slipper',x,.405,-1.83,Math.PI);
}
put('towel',1.75,2.359,-1.82);
put('towel',1.75,2.42,-1.82);

// Receiver, media console and minibar top.
put('remote',1.815,1.029,1.457,-.53);
put('book',1.807,.788,.729,-.16);
put('fruit',1.92,.788,1);
water('orchid',1.846,.788,2.309,Math.PI/2,1.3);
for(const z of [3.229,3.424]) {
  put('water',2.043,1.284,z);
  put('glass',1.902,1.284,z);
  put('cup',1.729,1.284,z);
}
put('wine',2.027,1.284,3.548);
put('glass',1.837,1.284,3.578);
for(const y of [.451,.821]) {
  for(let i=0;i<4;i++) {
    put('drink',1.731,y,2.664+i*.113);
    put('water',1.931,y,2.664+i*.113);
  }
  for(let j=0;j<3;j++) put('snack',1.733,y,3.198+j*.166,-Math.PI/2);
  for(const z of [3.221,3.47]) put('wine',1.941,y,z);
}

// Marble, shower caddy, chrome rack, WC ledge and tub rim.
for(let i=0;i<3;i++){
  put('amenity',1.887+.088*i,1.734,-2.372);
  put('amenity',-1.389+.075*i,1.059,-2.721,0,.8);
  put('amenity',.29+.147*i,.35+6*2.412/27+.016,-7.768);
}
put('vase',-1.32,1.059,-2.39);
put('flower',-1.319,1.059,-2.565);
put('paper',-2.014,.8405,-4.018);
put('flower',-2.014,.9505,-4.018,0,.64);
for(const z of [-4.33,-4]) {
  put('towel',1.973,1.987,z,Math.PI/2);
  put('towel',1.973,2.048,z,Math.PI/2);
  put('flower',1.911,2.109,z,0,.74);
}
for(let i=0;i<7;i++) put('flower',.783*Math.cos(i*.898),.714,-7.013+.305*Math.sin(i*.898),i,.59);

// 130 only. The terrace already includes rolled towels.
for (const x of loungers) put('flower',x,.772,6.996,0,.81);
put('water',-.431,.7485,6.309);
put('cream',-.335,.7485,6.394);
put('glass',-.475,.7485,6.534);
for(const z of [5.68,6.61]) put('snorkel',1.985,.35,z,-.08);
