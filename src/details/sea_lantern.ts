import type { DetailPlacement } from '../assets/kit';
import { hallZ, hallTables, deckTables, tableTop, clothTop, counter } from '../assets/details/dinner_shared/layout';
import { rng } from '../spike/geometry';

export const details: DetailPlacement[] = [];
const random = rng(620);
const jitter = (range: number) => (random()*2 - 1) * range;

function surface(x: number, z: number, a: number, top: number) {
  return (name: string, dx: number, dz: number, turn = 0, scale = 1) => {
    details.push({
      item: 'dinner_' + name, angle: a + turn, scale,
      x: x + Math.cos(a)*dx + Math.sin(a)*dz,
      z: hallZ + z + Math.cos(a)*dz - Math.sin(a)*dx, y: top,
    });
  };
}

// Each row lists the two guest plates and the shared dishes, in serving order.
const menus = [
  ['fish','pad_thai','green_curry','rice','naan'],
  ['leaf','leaf','butter_curry','green_curry','naan','rice'],
  ['satay','fish','green_curry','naan','rice'],
  ['leaf','leaf'],
  ['pad_thai','satay','rice','green_curry'],
  ['leaf','satay','butter_curry','naan','rice'],
  ['fish','leaf','rice','green_curry','naan','butter_curry'],
  ['mango','mango'],
];
for (const [i, [x,z,a]] of [...hallTables,...deckTables].entries()) {
  const cloth = surface(x,z,a,clothTop), wood = surface(x,z,a,tableTop);
  const [front, back, ...shared] = menus[(i*5 + 1) % menus.length];
  for (const s of [-1,1]) {
    const yaw = s === 1 ? 0 : Math.PI;
    cloth(s === 1 ? front : back, jitter(0.007), s*(0.477+jitter(0.009)), yaw+jitter(0.065), 0.98+jitter(0.038));
    cloth('linen', s*0.233, s*(0.475+jitter(0.012)), yaw+jitter(0.032));
    wood('wine', s*(0.35+jitter(0.013)), s*(0.294+jitter(0.025)), jitter(1), 1+jitter(0.05));
  }
  const flip = i%2 ? 1 : -1;
  const side = (name: string, u: number, v: number) =>
    cloth(name,flip*u+jitter(0.005),flip*v+jitter(0.009),jitter(0.13),0.96+jitter(0.04));
  if (shared.length === 4) {
    shared.forEach((name,j) => side(name, j%2 ? 0.135 : -0.135, j<2 ? -0.147 : 0.147));
  } else if (shared.length === 3) {
    side(shared[0],-0.134,-0.15);
    side(shared[1],0.134,-0.116);
    side(shared[2],0.005,0.151);
  } else if (shared.length === 2) {
    side(shared[0],-0.122,0.085);
    side(shared[1],0.117,-0.076);
  }
  const light = i%3 === 1 ? 'candle' : 'lantern';
  if (!shared.length) {
    cloth(light,0.123,0.071,jitter(0.8));
    cloth('orchid',-0.082,-0.06,jitter(2));
  } else {
    wood(light,flip*0.364,jitter(0.066),jitter(0.8),0.95+jitter(0.035));
    wood('orchid',-flip*0.362,jitter(0.059),jitter(2),0.96+jitter(0.08));
  }
}

const serve = surface(counter.x,counter.z,Math.PI/2,counter.top);
serve('orchid',-2.026,-0.225,0.6,1.41);
serve('plates',-1.894,0.147,0,1.07);
serve('plates',-1.576,0.181,0.63,0.91);
serve('spices',-1.592,-0.21,-0.1);
serve('lantern',-1.211,-0.215,0.4,1.17);
serve('spices',-0.693,-0.324,0.08);
serve('dal_pan',-0.831,0.028,-0.045);
serve('masala_pan',-0.216,0.018,0.021);
serve('card',-0.843,0.35,-0.08);
serve('card',-0.186,0.334,0.08);
serve('naan',0.247,0.106,-0.13,1.27);
serve('rice',0.557,0.086,0.2,1.31);
serve('card',0.42,0.338,0.035);
serve('plates',0.298,-0.269,0.4,0.86);
serve('spices',0.799,-0.271,-0.042);
serve('satay',0.963,0.115,0.17,1.09);
serve('fish',1.447,0.095,-0.23,1.19);
serve('card',1.23,0.36,0.03);
serve('orchid',1.331,-0.258,-0.6,1.4);
serve('mango',1.937,0.122,0.16);
serve('candle',1.88,-0.264,0.42,1.31);
