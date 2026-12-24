import { Dish, gold } from './kitchen';

export function warmer(dal: boolean) {
  const d = new Dish(dal ? 52 : 128);
  const brass = 0xc18547, steel = 0xc2bdb3;
  for (const s of [-1,1]) {
    for (const t of [-1,1]) d.box([26,113,28],[s*212,56.5,t*128],'metal',brass);
    d.box([449,18,19],[0,28,s*128],'metal',brass);
    d.box([20,16,242],[s*212,28,0],'metal',brass);
    d.cylinder(48,48,41,[s*100,0,0],'metal',steel,7);
    d.cylinder(39,19,29,[s*100,41,0],'lamp',0xff9f46,7);
  }
  d.box([442,74,289],[0,107,0],'metal',steel);
  for (const s of [-1,1]) {
    d.box([480,21,18],[0,147,s*151],'metal',gold);
    d.box([20,21,282],[s*230,147,0],'metal',gold);
    d.box([18,13,97],[s*247,145,0],'wood',0x693229);
  }
  d.box([440,5,284],[0,145,0],'glass',dal ? 0xd47b17 : 0xbb381e);
  for (let j=0;j<11;j++) {
    const x = (j%4-1.5)*99 + 29*d.random(), z = (Math.floor(j/4)-1)*84 + d.random()*17;
    d.oval([x,145,z],[36,16,25],d.tone(dal ? 0xf2b737 : 0xe5752c),6,2,j*1.47);
    if (j%2 === 0) d.leaf(x,161,z,61,24,2.4*j);
  }
  for (const s of [-1,1])
    d.ribbon([[-161,148,42*s],[-103,148,18*s],[-64,148,62*s],[3,148,68*s],[109,148,31*s],[173,148,62*s]],8,0xffdf99);
  return d.finish();
}
