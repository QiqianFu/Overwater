import {random} from './dsp'

export const categories = ['footsteps','water','wind','ambience','vehicle'] as const
export type Category = typeof categories[number]
// Linear scene gains. Solo previews bypass the buses and material trims.
export const defaultVolumes:Readonly<Record<Category,number>> = {
  footsteps:.23, water:.9, wind:.4, ambience:.8, vehicle:.8,
}
export const stepTrim = {
  drySand:.24, wetSand:.22, wood:.235, paved:.26, indoor:.26, shallow:.16, wade:.15,
}
export const waveGain = .78
export const unit = (v:number) => Math.max(0,Math.min(1,v))
export const fade = (v:number) => Math.sin(unit(v)*Math.PI/2)

const targets = new WeakMap<AudioParam,number>()
export function smooth(p:AudioParam, value:number, now:number, time=.045) {
  const old=targets.get(p)
  if(old===value || (value!==0 && old!==undefined && Math.abs(value-old)<.0005)) return
  targets.set(p,value)
  p.setTargetAtTime(value,now,time)
}

export class Mixer {
  readonly ctx = new AudioContext({latencyHint:'interactive'})
  readonly bus = {} as Record<Category,GainNode>
  readonly preview = this.ctx.createGain()
  readonly scene = this.ctx.createGain()
  private master = this.ctx.createGain()
  private outside = this.ctx.createBiquadFilter()
  private air = this.ctx.createBiquadFilter()
  private room = this.ctx.createGain()
  private exterior = this.ctx.createGain()

  constructor() {
    const ctx=this.ctx
    const limiter=ctx.createDynamicsCompressor()
    limiter.threshold.value=-6
    limiter.ratio.value=20
    limiter.knee.value=2
    limiter.attack.value=.002
    limiter.release.value=.17
    const ceiling=ctx.createWaveShaper()
    ceiling.curve=Float32Array.from({length:2049},(_,i)=>{
      const x=i/1024-1
      return Math.abs(x)<.74?x:Math.sign(x)*(.74+.15*Math.tanh((Math.abs(x)-.74)/.15))
    })
    this.master.gain.value=0
    this.master.connect(limiter).connect(ceiling).connect(ctx.destination)
    for(const f of [this.outside,this.air]) {
      f.type='lowpass'
      f.frequency.value=19500
      f.Q.value=-3
    }
    this.outside.connect(this.exterior).connect(this.air).connect(this.scene).connect(this.master)
    this.preview.connect(this.master)
    for(const key of categories) {
      const node=this.bus[key]=ctx.createGain()
      node.connect(key==='footsteps'||key==='water'?this.air:this.outside)
    }
    // Four short, decorrelated wall reflections with damped feedback.
    this.room.gain.value=0
    this.bus.footsteps.connect(this.room)
    const rng=random(137)
    for(const t of [.012,.019,.031,.043]) {
      const delay=ctx.createDelay(.1), low=ctx.createBiquadFilter()
      const feedback=ctx.createGain(), pan=ctx.createStereoPanner()
      delay.delayTime.value=t+rng()*.002
      feedback.gain.value=.46-t*4
      low.frequency.value=3760
      pan.pan.value=t===.012||t===.031?-.68:.68
      this.room.connect(delay).connect(low).connect(pan).connect(this.air)
      low.connect(feedback).connect(delay)
    }
  }
  environment(indoor:number,submerged:boolean) {
    const t=this.ctx.currentTime
    smooth(this.outside.frequency,19500*Math.pow(.068,indoor),t,.13)
    smooth(this.exterior.gain,1-.77*indoor,t,.13)
    smooth(this.air.frequency,submerged?710:19500*Math.pow(.51,indoor),t,.042)
    smooth(this.room.gain,indoor*.127,t,.1)
  }
  silence(mute:boolean) {
    smooth(this.master.gain,mute?0:1,this.ctx.currentTime,.032)
  }
}
