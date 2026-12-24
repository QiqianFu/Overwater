import { Bank } from './bank'
import { loops, names, random, variants, type Loop, type Sound } from './dsp'
import { footing, stepsPerSecond } from './gait'
import { Mixer, categories, defaultVolumes, stepTrim, waveGain, fade, smooth, unit, type Category } from './mixer'

export { categories, type Category }
export type Surface = 'drySand' | 'wetSand' | 'wood' | 'paved' | 'indoor' | 'shallow'
type Point = [number,number,number]
export interface AudioState {
  dt:number
  position:Point
  forward:Point
  mode:'walk'|'air'|'swim'|'fly'|'drive'|'ride'
  speed:number
  surface:Surface
  waterDepth: number; stride?: number
  underwater:boolean
  shoreDistance:number
  shoreDirection:[number,number]
  stiltsNear:number
  foliage:number
  foliageKind:number
  gust:number
  indoor:number
  night:number
  vehicle?:{position:Point, speed:number, throttle:number, steer:number, surface:Surface, occupied:boolean}
}
export type AudioEvent = 'mantaWing'|'deepCall'|'wreck'|'waveBreak'|'splashIn'|'splashOut'|'jumpLand'|'swimStroke'|'doorOpen'|'buggyStart'|'buggyHorn'|'buggyBrake'
/** Voices and wings of the birds in src/game/birds, with the scene gain close by. */
const birdGain = {koel:.17, heron:.15, tern:.085, waterhen:.1, turnstone:.07, bat:.06, wingsLarge:.15, wingsSmall:.08} as const
export type BirdVoice = keyof typeof birdGain
const isBird = (name:string):name is BirdVoice => name in birdGain
/** `position` is kept, not copied: a sound follows whoever changes it. `rate` raises or lowers the pitch of birds. */
export interface PlayOptions { position?:Point; strength?:number; rate?:number }

type Voice = {
  source:AudioBufferSourceNode
  gain:GainNode
  pan:StereoPannerNode
  blend:GainNode
  end:number
  rotation:number
  drift:number
  follow?:'shore'|'buggy'|'bird'
  point?:Point
  level:number
  offset:number
}
const up=Float32Array.from({length:65},(_,i)=>fade(i/64))
const down=up.slice().reverse()
const isLoop = (name:Sound):name is Loop => (loops as readonly string[]).includes(name)
const category = (name:Sound):Category => {
  if(['mantaWing','deepCall','wreck','swish','swimStroke','splashIn','splashOut','underwater','bubbles','wave','reef','piles'].includes(name)) return 'water'
  if(['palm','bush','breeze'].includes(name)) return 'wind'
  if(name==='bird'||name==='crickets'||isBird(name)) return 'ambience'
  if(name.startsWith('buggy')||name.startsWith('tyre')||['clatter','motor','rattle'].includes(name)) return 'vehicle'
  return 'footsteps'
}
type Ground = Surface|'wade'
type Tyre = 'tyreSand'|'tyreWood'|'tyrePaved'
const tyre = (s:Surface):Tyre => s==='wood'?'tyreWood':s==='paved'||s==='indoor'?'tyrePaved':'tyreSand'
const clampPan = (x:number) => Math.max(-1,Math.min(1,x))
// Near the beach it falls slowly; from some 40 m on much faster, so that no surf breaks around the water villas.
const shoreLevel = (indoor:number,distance:number) => (1-.74*unit(indoor))/((1+.087*Math.max(0,distance))*(1+(Math.max(0,distance)/42)**2.4))
const attenuation = (distance:number) => 1/(1+.21*Math.max(0,distance-1.5))
// Calls carry: half as loud at 16 m, then with the square, so that nothing is heard from the other end of the island.
const birdLevel = (distance:number) => 1/(1+(distance/16)**1.6)

// Follow the loss of exterior sound through walls, even on a covered deck.
function footLevel(s?:AudioState) {
  return s ? (1-.80*unit(s.indoor))*(.5+.5*unit(s.gust/.32)) : 1
}

export class IslandAudio {
  private mix?:Mixer
  private bank?:Bank
  private rng=random(739211)
  private voices=new Set<Voice>()
  private beds=new Map<Loop,Voice>()
  private audition?:Voice
  private requested?:Sound
  private pending=new Map<Sound,()=>void>()
  private volumes={...defaultVolumes}
  private state?:AudioState
  private quiet=false
  private disposed=false
  private foot=1
  private stepPhase=0
  private stepPeriod=1
  private stride?:number
  private swim=0
  private ground?:Ground
  private oldGround?:Ground
  private transition=1
  private wheel?:Tyre
  private oldWheel?:Tyre
  private wheelMix=1
  private plank=0
  private suspension=0
  private wave=0
  private pile=0
  private bubbles=0
  private bird=3
  private wildlife=false
  private shorePan=0
  private shoreGain=0
  private carPan=0
  private carGain=0
  private rightX=1
  private rightZ=0
  private mode?:AudioState['mode']
  private lastEvent=new Map<AudioEvent,number>()
  private visibility=()=>this.mix?.silence(this.quiet||document.hidden)

  /** Additional scene sounds share the visibility/mute ramp, limiter and output device. */
  get sceneInput() { return this.mix?.scene }
  get muted(){return this.quiet}
  set muted(value:boolean){this.quiet=value; this.visibility()}
  get readyCount(){return this.bank?.count??0}
  get totalCount(){return names.length*variants}
  get voiceCount(){return this.voices.size}

  async unlock() {
    if(this.disposed) return
    if(!this.mix) {
      this.mix=new Mixer()
      for(const key of categories) this.mix.bus[key].gain.value=this.volumes[key]
      this.bank=new Bank(this.mix.ctx,name=>{
        const play=this.pending.get(name)
        this.pending.delete(name)
        play?.()
        if(this.requested===name) this.preview(name)
      })
      document.addEventListener('visibilitychange',this.visibility)
      this.visibility()
    }
    await this.mix.ctx.resume()
  }
  setVolume(key:Category,value:number) {
    this.volumes[key]=unit(value)
    if(this.mix) smooth(this.mix.bus[key].gain,this.volumes[key],this.mix.ctx.currentTime)
  }
  private start(name:Sound,level:number,pan:number,rate:number,loop=false,delay=0,preview=false) {
    const mix=this.mix!
    if(this.voices.size>=32) return
    const buffer=this.bank!.get(name,this.rng())
    if(!buffer) return
    const ctx=mix.ctx, time=ctx.currentTime+delay
    const source=ctx.createBufferSource(), gain=ctx.createGain(), stereo=ctx.createStereoPanner()
    const blend=ctx.createGain()
    source.buffer=buffer
    source.loop=loop
    source.playbackRate.value=rate
    gain.gain.value=level
    stereo.pan.value=clampPan(pan)
    source.connect(gain).connect(stereo).connect(blend).connect(preview?mix.preview:mix.bus[category(name)])
    const v:Voice={source,gain,pan:stereo,blend,end:loop?Infinity:time+buffer.duration/rate,
      rotation:time+buffer.duration*(.89+.36*this.rng())/rate,drift:rate,level,offset:pan}
    if(loop) blend.gain.setValueCurveAtTime(up,time,.36)
    else if(isLoop(name)) {
      // A single preview of a loop needs its own entry and exit ramps.
      blend.gain.setValueCurveAtTime(up,time,.04)
      blend.gain.setValueCurveAtTime(down,v.end-.08,.08)
    }
    this.voices.add(v)
    source.onended=()=>{
      this.voices.delete(v)
      if(this.audition===v) this.audition=undefined
      source.disconnect();gain.disconnect();stereo.disconnect();blend.disconnect()
    }
    source.start(time,loop?this.rng()*buffer.duration:0)
    return v
  }
  private hit(name:Sound,level:number,pan=0,rate=1,delay=0,follow?:Voice['follow'],point?:Point) {
    if(!this.mix||level<.001||this.voices.size>=32) return
    const now=this.mix.ctx.currentTime
    const jitter=category(name)==='footsteps' && name!=='doorOpen' ? 1 : .94+.12*this.rng()
    const v=this.start(name,level*jitter,pan,rate*(.97+.06*this.rng()),false,delay)
    if(!v) {
      this.pending.set(name,()=>{
        if(this.mix && this.mix.ctx.currentTime-now<1.2) this.hit(name,level,pan,rate,0,follow,point)
      })
      return
    }
    v.follow=follow; v.point=point
    this.locate(v,now,true)
  }
  private locate(v:Voice,now:number,initial=false) {
    let g=1,p=0
    if(v.point && this.state) {
      const a=this.state.position, b=v.point, x=b[0]-a[0], z=b[2]-a[2]
      const distance=Math.hypot(x,z,b[1]-a[1])
      g=v.follow==='shore' ? shoreLevel(this.state.indoor,distance)
        : v.follow==='bird' ? birdLevel(distance)*(this.state.underwater?.12:1) : attenuation(distance)
      p=(this.rightX*x+this.rightZ*z)/Math.max(1,Math.hypot(x,z))
    } else if(v.follow==='shore') { g=this.shoreGain; p=this.shorePan }
    else if(v.follow==='buggy') { g=this.carGain; p=this.carPan }
    else return
    if(initial) {
      v.gain.gain.value=g*v.level
      v.pan.pan.value=clampPan(p+v.offset)
    } else {
      smooth(v.gain.gain,g*v.level,now)
      smooth(v.pan.pan,clampPan(p+v.offset),now)
    }
  }
  private bed(name:Loop,level:number,pan:number,rate=1) {
    const now=this.mix!.ctx.currentTime
    let v=this.beds.get(name)
    if(!v && level<.001) return
    if(v && level<.001 && v.end===Infinity) {
      v.end=now+.44
      smooth(v.gain.gain,0,now,.062)
    }
    if(v && level<.001) {
      if(v.end<=now) {
        v.source.stop()
        this.beds.delete(name)
      }
      return
    }
    // Each sustained layer cycles through independently seeded fields. The
    // motor stays phase-continuous while the driver is changing speed.
    if(!v || (name!=='motor' && now>v.rotation && this.voices.size<25)) {
      const drift=.981+.038*this.rng()
      const next=this.start(name,level,pan,rate*drift,true)
      if(next) {
        if(v) {
          v.blend.gain.setValueCurveAtTime(down,now,.36)
          v.source.stop(now+.37)
        }
        next.drift=drift
        this.beds.set(name,next)
        v=next
      }
    }
    if(!v) return
    v.end=Infinity
    smooth(v.gain.gain,level,now,.072)
    smooth(v.pan.pan,clampPan(pan),now)
    smooth(v.source.playbackRate,rate*v.drift,now,.079)
  }

  private stopPreview() {
    this.requested=undefined
    if(this.audition && this.mix) {
      const now=this.mix.ctx.currentTime
      this.audition.gain.gain.setTargetAtTime(0,now,.006)
      this.audition.source.stop(now+.04)
      this.audition=undefined
    }
  }
  setSceneEnabled(enabled:boolean) {
    if(enabled) this.stopPreview()
    if(this.mix) smooth(this.mix.scene.gain,enabled?1:0,this.mix.ctx.currentTime)
  }
  // Audition a single unspatialized variant without changing scene state.
  preview(name:Sound) {
    if(!this.mix) return
    this.stopPreview()
    this.audition=this.start(name,.85,0,1,false,0,true)
    if(!this.audition && this.voices.size<32) this.requested=name
  }
  play(event:AudioEvent|BirdVoice,options:PlayOptions={}) {
    if(isBird(event)) {
      // From now on the birds on the island are the ones heard, not the anonymous chirps.
      this.wildlife=true
      if(this.mix && options.position && this.voices.size<26)
        this.hit(event,birdGain[event]*unit(options.strength??1),0,options.rate??1,0,'bird',options.position)
      return
    }
    if(!this.mix) return
    const cooldown=event==='jumpLand'?.32:.09
    if(this.mix.ctx.currentTime-(this.lastEvent.get(event)??-1)<cooldown && ['swimStroke','jumpLand','splashIn','splashOut'].includes(event)) return
    this.lastEvent.set(event,this.mix.ctx.currentTime)
    const strength=Math.max(0,Math.min(2,options.strength??1))
    if(event==='waveBreak') {
      // Replace any automatic break still waiting for the first wave buffer.
      this.wave=12
      this.pending.delete('wave')
      this.hit('wave',waveGain*strength,0,1,0,'shore',options.position)
      return
    }
    if(event==='jumpLand') {
      this.stepPhase=0
      this.hit(event,.155*strength*footLevel(this.state),0,1,0,undefined,options.position)
      return
    }
    const vehicle=event.startsWith('buggy') && this.state?.vehicle
    this.hit(event,strength*(event==='buggyHorn'?.92:.67),event==='swimStroke'?this.foot*.26:0,
      1,0,vehicle?'buggy':undefined,options.position)
  }

  private movement(s:AudioState,dt:number) {
    const depth=s.waterDepth, running=s.speed>3.6
    const ground=footing(depth,s.surface) as Ground
    if(ground!==this.ground) {
      this.oldGround=this.ground
      this.ground=ground
      this.transition=this.oldGround?0:1
    }
    this.transition=unit(this.transition+dt/.23)
    const walk=s.mode==='walk', swim=s.mode==='swim'
    const moving=unit(s.speed/1.35)
    this.bed('swish',walk?fade((depth-.21)/.36)*moving*.034*footLevel(s):swim?moving*.23:0,.08,.84+.22*moving)
    if(this.mode==='air' && walk && depth<.035) this.play('jumpLand')
    if(this.mode!==undefined && this.mode!=='swim' && swim) this.play('splashIn')
    if(this.mode==='swim' && walk) this.play('splashOut')
    this.mode=s.mode
    if(swim) {
      this.swim+=dt*s.speed
      if(this.swim>=1.38) {
        this.swim%=1.38; this.foot*=-1
        this.play('swimStroke',{strength:.57+.35*moving})
      }
    } else this.swim=0
    if(!walk||s.speed<.045) {
      this.stepPhase=0
      this.stepPeriod=1
      return
    }
    if(s.stride===undefined) {
      this.stepPhase+=dt*stepsPerSecond(s.speed,ground)
      if(this.stepPhase<this.stepPeriod) return
      this.stepPhase-=this.stepPeriod
      this.foot*=-1
      this.stepPeriod=.968+.064*this.rng()+.008*this.foot
    } else {
      // The game counts the steps, so that the arms one sees swing with the feet one hears.
      const step=Math.floor(s.stride), first=this.stride===undefined
      if(step===this.stride) return
      this.stride=step
      if(first) return
      this.foot=step%2?1:-1
    }
    // Share one ±1.5 dB draw across the heel, toe and both sides of a crossfade.
    const variation=10**((this.rng()-.5)*3/20)
    const gain=(.63+.07*unit((s.speed-2.4)/3.1))*(.42+.58*moving)*footLevel(s)*variation
    const step=(surface:Ground,g:number)=>{
      const name:Sound=running?`${surface}Run`:surface
      this.hit(name,gain*g*stepTrim[surface],this.foot*.155,1+this.foot*.019,this.rng()*.008)
    }
    if(this.oldGround && this.transition<1) step(this.oldGround,fade(1-this.transition))
    step(ground,fade(this.transition))
  }

  private vehicle(s:AudioState,dt:number) {
    const v=s.vehicle, local=v?.occupied||s.mode==='drive'||s.mode==='ride'
    const speed=Math.abs(v?.speed??0), throttle=unit(Math.abs(v?.throttle??0))
    const steer=unit(Math.abs(v?.steer??0))
    this.carGain=0; this.carPan=0
    if(v) {
      const x=v.position[0]-s.position[0], z=v.position[2]-s.position[2]
      this.carGain=local?.91:attenuation(Math.hypot(x,z,v.position[1]-s.position[1]))
      this.carPan=local?0:(x*this.rightX+z*this.rightZ)/Math.max(1,Math.hypot(x,z))
      const kind=tyre(v.surface)
      if(kind!==this.wheel) {
        this.oldWheel=this.wheel;this.wheel=kind
        this.wheelMix=this.oldWheel?0:1
      }
    }
    this.wheelMix=unit(this.wheelMix+dt/.26)
    const roll=unit(speed/6), amount=this.carGain*Math.sqrt(roll)
    this.bed('motor',this.carGain*(.37*throttle+.27*roll),this.carPan,.43+1.69*unit(speed/10)+.12*throttle)
    let wood=0
    for(const name of ['tyreSand','tyreWood','tyrePaved'] as const) {
      const g=name===this.wheel?fade(this.wheelMix):name===this.oldWheel?fade(1-this.wheelMix):0
      if(name==='tyreWood') wood=g
      this.bed(name,g*amount*(.44+.13*steer),this.carPan,.62+roll*.71)
    }
    if(!v||speed<.08||!this.carGain) return
    const distance=speed*dt
    // Expansion seams every 30 cm. Schedule sub-frame crossings on the audio clock.
    if(wood>0) {
      this.plank+=distance
      for(let i=0;this.plank>=.3 && i<4;i++) {
        this.plank-=.3
        this.hit('clatter',wood*(.023+.046*roll),0,.94,Math.max(0,dt-this.plank/speed),'buggy')
      }
      this.plank%=.3
    }
    this.suspension-=distance*(1+.6*steer+wood)
    if(this.suspension<=0) {
      this.hit('rattle',.079+.12*roll,0,1,0,'buggy')
      this.suspension=1.7+this.rng()*5.8
    }
  }

  update(s:AudioState) {
    this.state=s
    if(!this.mix || document.hidden) return
    const dt=Math.max(0,Math.min(.15,s.dt))
    const length=Math.hypot(s.forward[0],s.forward[2])
    if(length>.001){this.rightX=-s.forward[2]/length;this.rightZ=s.forward[0]/length}
    const indoor=unit(s.indoor), air=1-.74*indoor
    this.mix.environment(indoor,s.underwater)
    this.shorePan=.82*clampPan(s.shoreDirection[0]*this.rightX+s.shoreDirection[1]*this.rightZ)
    this.shoreGain=shoreLevel(indoor,s.shoreDistance)
    this.movement(s,dt)
    this.vehicle(s,dt)
    const gust=unit(s.gust), foliage=unit(s.foliage), night=unit(s.night)
    this.bed('reef',air*(.078+.088*gust),this.shorePan*.54)
    this.bed('breeze',.08+.26*gust,-.13,.93+.13*gust)
    const leaves=foliage*(.058+.37*gust)
    this.bed('palm',leaves*fade(s.foliageKind),.36,.87+.24*gust)
    this.bed('bush',leaves*fade(1-s.foliageKind),-.4,.91+.17*gust)
    const shore=Number.isFinite(s.shoreDistance) // no land in the racing scene
    this.bed('crickets',shore?(.023+.086*foliage)*night:0,-.23)
    this.bed('underwater',s.underwater?.53:0,0)
    if(shore && (this.wave-=dt)<=0) {
      this.hit('wave',waveGain,.19*(this.rng()-.5),1,0,'shore')
      this.wave=4+5*this.rng()
    }
    if(s.stiltsNear>0 && (this.pile-=dt)<=0) {
      this.hit('piles',air*unit(s.stiltsNear)*.2,.96*this.rng()-.48)
      this.pile=1.2+3.8*this.rng()
    }
    if(s.underwater && (this.bubbles-=dt)<=0) {
      this.hit('bubbles',.42,.6*this.rng()-.3)
      this.bubbles=1.4+3.3*this.rng()
    }
    if(shore && !this.wildlife && night<1 && (this.bird-=dt)<=0) {
      this.hit('bird',(.046+.138*foliage)*(1-night),this.rng()*1.8-.9)
      this.bird=8+this.rng()*21
    }
    const now=this.mix.ctx.currentTime
    for(const v of this.voices) if(v.follow||v.point) this.locate(v,now)
  }
  dispose() {
    this.disposed=true
    document.removeEventListener('visibilitychange',this.visibility)
    this.bank?.dispose()
    this.pending.clear()
    this.stopPreview()
    for(const v of this.voices) v.source.stop()
    this.voices.clear()
    this.beds.clear()
    if(this.mix) void this.mix.ctx.close()
    this.mix=undefined
    this.bank=undefined
  }
}
