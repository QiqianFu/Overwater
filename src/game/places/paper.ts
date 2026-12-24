import * as T from 'three/webgpu';
import { CAMERA_ONLY } from '../../world/chunks';
import { lines, ui } from '../story/text';
import { english } from '../../world/language';

// What stands on the visible faces comes from the texts of the story (story/zh.json). The story can replace a face in place.
const page=(id:string)=>lines(`${id}.0`).filter(l=>l.trim()!==ui('seal')).join('\n').trim();
const [fins,teeth,ring]=lines('o_lost.lines');
export const copy = {
  safety: ui('face.board'), tide: page('p_log'), empty: lines('o_door316_locked.lines').join('\n'), desk: page('p_order316'),
  guest: ui('face.guest'), front: '316', back: '316', farewell: '', suite: ui('face.404'), letter: page('p_note9'),
  office: ui('face.office'), roster: ui('face.roster'), file: ui('face.file'), orders: ui('face.orders'), fins, teeth, ring, note: ui('face.note'),
};
export type Face = keyof typeof copy;
type Stock = 'paper'|'board'|'linen'|'plate'|'seal';

export class Papers {
  private pages = new Map<Face,{face:T.Mesh; paint(text:string,stock?:Stock):void}>();
  get(id:Face) { return this.pages.get(id)!.face; }
  write(id:Face, text=copy[id], stock?:Stock) { this.pages.get(id)?.paint(text,stock); }

  add(parent:T.Object3D, id:Face, w:number,h:number, x:number,y:number,z:number,
      stock:Stock='paper', yaw=0, flat=false) {
    const page = document.createElement('canvas'), ctx = page.getContext('2d')!;
    page.width = w < .12 ? 192 : w < .38 ? 512 : 768;
    page.height = Math.round(page.width*h/w);
    const map = new T.CanvasTexture(page); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
    const material = new T.MeshStandardNodeMaterial({ map, emissiveMap:map, emissive:0x858585, roughness:.84 });
    const face = new T.Mesh(new T.PlaneGeometry(w,h),material);
    face.position.set(x,y,z); face.rotation.set(flat?-Math.PI/2:0,yaw,0,'YXZ');
    face.layers.set(CAMERA_ONLY); face.receiveShadow=true; parent.add(face);
    // English on a sheet: wrapped by words, all in one size, so that no sentence shouts; room is left for the seal
    const words = (s:string,stock:Stock) => {
      const W=page.width,H=page.height, all=s.split('\n'), room=H*(stock==='seal'?.66:.82);
      const family='"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';
      for(let size=Math.min(W*.09,H*.2);;size*=.94) {
        ctx.font='600 '+size+'px '+family;
        const rows:string[]=[];
        all.forEach(line=>{
          let row='';
          for(const word of line.split(' ')) {
            const longer=row?row+' '+word:word;
            if(row && ctx.measureText(longer).width>W*.82) { rows.push(row); row=word; } else row=longer;
          }
          rows.push(row);
        });
        if(rows.length*size*1.32>room && size>7) continue;
        ctx.fillStyle='#352d25'; ctx.textBaseline='middle';
        const centred=all.length<4;
        ctx.textAlign=centred?'center':'left';
        let v=(stock==='seal'?H*.09:(H-rows.length*size*1.32)/2);
        for(const row of rows) { ctx.fillText(row,centred?W*.5:W*.09,v+size*.66,W*.84); v+=size*1.32; }
        return;
      }
    };
    const original=stock;
    const paint = (s:string,stock=original) => {
      const W=page.width,H=page.height, board=stock==='board', cover=stock==='linen', dark=board||cover;
      const fill = ctx.createLinearGradient(0,0,W*.34,H);
      const [a,b] = board ? ['#23463f','#18322e'] : cover ? ['#753831','#421f20'] :
        stock==='plate' ? ['#ffe3ac','#b7814b'] : ['#fff8db','#edd5a6'];
      fill.addColorStop(0,a); fill.addColorStop(1,b); ctx.fillStyle=fill; ctx.fillRect(0,0,W,H);
      ctx.strokeStyle=dark?'#ead298':'#845a32'; ctx.lineWidth=Math.max(1,W/400);
      const pad=Math.min(W,H)*.055;
      if(stock!=='seal') ctx.strokeRect(pad,pad,W-2*pad,H-2*pad);
      if(english && (stock==='paper' || stock==='seal')) words(s,stock);
      else {
      const lines=s.split('\n').flatMap(line=>{
        if(dark || stock==='plate') return [line];
        const row=[...line],out:string[]=[];
        while(row.length>19){
          let n=19;
          if(/[。！？，、]/.test(row[n]))n--;
          out.push(row.splice(0,n).join(''));
        }
        return [...out,row.join('')];
      });
      const n=lines.length;
      const weights=lines.map((_,i)=>board?[1,1.85,.9,.69][i]??1:cover||stock==='plate'?i?.62:1.48:i===0&&n>1&&stock==='paper'?1.22:1);
      const step=H*.8/weights.reduce((a,b)=>a+b,0);
      let v=H*.1;
      ctx.textBaseline='middle';
      lines.forEach((line,i)=>{
        const size=step*weights[i];
        ctx.fillStyle=dark ? board && i!==1?'#eff3df':'#ffdf97':'#352d25';
        const left=stock==='seal'||n>3&&i>0&&!dark;
        ctx.textAlign=left?'left':'center';
        const family=board?'sans-serif':english?'"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif':'"Noto Serif CJK SC", serif';
        ctx.font='600 100px '+family;
        ctx.font='600 '+Math.min(size*.78,W*84/Math.max(1,ctx.measureText(line).width))+'px '+family;
        ctx.fillText(line,left?W*.08:W*.5,v+size*.51,W*.86);
        v+=size;
      });
      }
      if(stock==='seal') {
        ctx.save(); ctx.translate(W*.84,H*.81); ctx.rotate(-.15); ctx.scale(pad,pad);
        ctx.strokeStyle=ctx.fillStyle='#a14129';ctx.lineWidth=.11; ctx.strokeRect(-1.32,-1,2.64,2.21);
        ctx.beginPath();ctx.moveTo(-1,-.58);ctx.quadraticCurveTo(0,-.09,1,-.58);
        ctx.quadraticCurveTo(0,1.07,-1,-.58);ctx.fill();
        ctx.beginPath();ctx.moveTo(0,.12);ctx.quadraticCurveTo(0,.63,.54,.91);ctx.stroke();ctx.restore();
      }
      map.needsUpdate=true;
    };
    this.pages.set(id,{face,paint});paint(copy[id]);
    return face;
  }
}
