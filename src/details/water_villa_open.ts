import type { DetailPlacement } from '../assets/kit';

export const details:DetailPlacement[]=[];
const across=Math.PI/2;
function put(item:string,x:number,y:number,z:number,angle=0,scale=1) {
  details.push({item:'wv_'+item,x,y,z,angle,scale});
}

// Fixed window desk, bed and media wall.
put('books',.433,2.487,.701);
put('stationery',-.224,2.487,.769);
put('orchid',.012,2.487,.901);
put('flower',1.984,2.209,.24);
put('leaf',3.18,2.41,-2.89,.12);
put('jar',3.18,2.694,-4.515);
put('phone',5.264,2.365,-2.242,-across);
put('welcome',5.275,2.365,-1.956,-across);
put('remote',5.275,2.176,-2.287,-across);
put('champagne',5.223,2.176,-2.71,-across);
put('slippers',1.733,1.716,-3.107,.184);

// Coffee service on the counter and two sets of shelves behind the slats.
put('capsules',4.992,2.634,.484,across);
for(const z of [.742,.955]) {
  put('cup',4.998,2.634,z,-across);
  put('glass',5.178,2.634,z);
  put('bottle',5.369,2.634,z);
}
put('bottle',5.369,2.634,1.139,-across,1.24);
for(const y of [1.81,2.127]) {
  for(const z of [.21,.322,.434,.546]) put('bottle',5.021,y,z,-across,y>2?.92:1);
  for(const z of [.851,1.111]) put('snacks',5.067,y,z,across);
}
for(const z of [.82,.986,1.152]) put('cup',5.026,2.411,z);

// Linen, dressing ledge, vanity, low cabinet and rack.
put('slippers',-1.27,1.7,-3.93,across,.82);
put('dryer',-1.678,2.479,-4.38,.09);
put('amenities',-2.412,2.479,-4.418);
put('amenities',-2.455,2.487,-1.076,across);
put('remote',-5.307,2.161,-1.29,-.42);
for(const z of [-.432,-.598]) put('towel',-5.26,2.161,z);
put('vase',-5.301,2.161,-1.906,across);

// Terrace table.
put('glass',-.889,2.349,3.361);
put('glass',-.407,2.349,3.626);
put('float',6.392,2.1445,3.621,.13);

// Paired fixings straddle each plank centre. Keep clear of furniture feet
// and moving stiles. These minute details fade with the other close props.
for(const [l,r,n,rows] of [
  [.56,6.9,43,[2.287,2.936,3.568,4.137]],
  [-6.9,.56,51,[2.866,3.55,4.138]],
  [-2.43,-1.14,9,[4.308,5.016,5.704,6.336]],
] as const) {
  for(let j=0;j<n;j++) {
    const x=l+(j+.5)*(r-l)/n;
    for(const z of rows) {
      if(x>5.74 || (x>0 && x<1.45 && z<3.2) || (x>4.97 && z<3.2) ||
        (x<.56 && x>-2 && z<3.72) || (x<-3.4 && z<4.22)) continue;
      put('fasteners',x,1.7,z);
    }
    if(l===-2.43 || (l===.56 && x>1.52 && x<4.99 && j%3===0)) {
      const z=l<0?4.63+(j%3)*.68+Math.sin(j)*.088:3.826;
      put('wear',x,1.7,z,j%2?Math.PI:0,.64+(j*13%7)*.072);
    }
  }
}
