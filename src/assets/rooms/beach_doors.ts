import { type DoorSpec, type V3 } from '../kit';
import { Villa, ebony, espresso, chrome, brass, half } from './beach_kit';
import { t } from '../../world/language';

const pi = Math.PI;
// All leaves run along local +x. Hinge origins include the finished floor height.
function leaf(id: string, name: string, at: V3, angle: number, turn: number,
  w: number, h: number, group?: string): DoorSpec {
  const cabinet = !!group, deck = id === 'deck', entry = id === 'entrance';
  const stile = cabinet ? .055 : .074, rail = cabinet ? .074 : .105;
  const d = cabinet ? .04 : .052, base = cabinet ? .006 : .012;
  const low = base + rail, clear = h - base - 2*rail;
  const color = group === 'bar' ? espresso : ebony;
  const door: DoorSpec = {
    id, name, at, angle, open: { turn }, group,
    build() {
      const k = new Villa();
      for (const x of [stile/2, w-stile/2])
        k.box([stile,h-base,d], [x,(h+base)/2,0], 'wood',color);
      for (const y of [low-rail/2,h-rail/2])
        k.box([w-2*stile,rail,d-.002],[w/2,y,0],'wood',color);
      if (!deck) {
        const count = Math.round(clear / (cabinet ? .055 : .062)), pitch = clear/count;
        for (let i=0;i<count;i++) {
          const y = low + pitch*(i+.5);
          k.beam([w/2,y-pitch*.45,.011],[w/2,y+pitch*.45,-.011],w-2*stile,.009,'wood',k.stain(color,4));
        }
        if (entry) {
          k.box([w-2*stile,clear,.005],[w/2,low+clear/2,-.019],'wood',0x161418);
          // Teak boards on the lane side.
          const board = (w-2*stile)/7;
          for (let i=0;i<7;i++)
            k.box([board-.004,clear-.004,.009],[stile+board*(i+.5),low+clear/2,.02],'wood',k.stain(0x986040));
          // Evacuation card on the room face and brass peephole.
          k.box([.17,.265,.006],[w/2,1.37,-.025],'paint',0xe2d7be);
          k.box([.142,.044,.002],[w/2,1.46,-.029],'paint',0x739698);
          for(let j=0;j<5;j++) k.box([.12,.005,.002],[w/2,1.4-.023*j,-.029],'paint',0x6e6863);
          k.rod([w/2,1.59,-.031],[w/2,1.59,.03],.015,brass);
        }
      }
      for (const y of [.14,h*.5,h-.15])
        k.cylinder(.009,.009,.096,[0,y-.048,turn>0 ? -d/2 : d/2],'metal',brass);
      if (cabinet) {
        const s = -Math.sign(turn), y = group === 'bar' ? h-.09 : 1.03;
        k.rod([w-.03,y,s*d/2],[w-.03,y,s*.055],.01);
        k.oval([.036,.036,.031],[w-.03,y,s*.057],'metal',chrome,8);
      } else for(const s of [-1,1]) {
        const x = w-.04;
        k.box([.052,.212,.007],[x,1.035,s*.0295],'metal',chrome);
        k.rod([x,1.01,s*.033],[x,1.01,s*.078],.015);
        k.round([.144,.023,.027],[x-.061,1.01,s*.087],'metal',chrome,.009);
        k.rod([x,.966,s*.033],[x,.966,s*.038],.013,brass);
        if (entry && s>0) k.box([.042,.047,.006],[x,1.106,.036],'paint',0x252629);
      }
      // Pivot on the opening face so the hinge stile clears the reveal.
      return k.merge(0,0,Math.sign(turn)*d/2);
    }
  };
  const shift = Math.sign(turn)*d/2, front = -Math.sign(turn);
  door.grips = cabinet ? [{ how: 'knob', at: [w-.03, group === 'bar' ? h-.09 : 1.03, front*.06+shift], out: [0,0,front], axis: [1,0,0], radius: .017 }]
    : [-1,1].map(s => ({ how: 'lever', at: [w-.066, 1.01, s*.087+shift], out: [0,0,s], axis: [1,0,0], radius: .0125 }));
  if (deck) door.glass = () => new Villa().box([w-2*stile,clear,.012],[w/2,low+clear/2,0],'glass',0xb7dbda).merge(0,0,-d/2);
  return door;
}

export const doors: DoorSpec[] = [
  leaf('entrance',t('房门', 'door'),[1.892,.35,.369],half,half,1.048,2.32),
  leaf('deck',t('露台玻璃门', 'glass deck door'),[1.715,.35,4.754],pi,-half,1.021,2.4),
  // A projecting hinge clears the tiled return. Leave 4.5 degrees for the lever.
  leaf('bath',t('浴室门', 'bathroom door'),[.749,.35,-2.31],pi,-175.5*pi/180,1.061,2.33),
  leaf('closet-left',t('衣柜', 'wardrobe'),[.952,.405,-1.546],0,-half,.54,2.075,'closet'),
  leaf('closet-right',t('衣柜', 'wardrobe'),[2.04,.405,-1.546],pi,half,.54,2.075,'closet'),
  leaf('bar-left',t('迷你吧', 'minibar'),[1.598,.43,2.61],-half,-half,.49,.797,'bar'),
  leaf('bar-right',t('迷你吧', 'minibar'),[1.598,.43,3.60],half,half,.49,.797,'bar')
];
