// Mono, floating point, seconds and Hz. No browser dependencies.
export const seconds = {
  drySand: .42, wetSand: .46, wood: .34, paved: .26, indoor: .24, shallow: .64, wade: .9,
  drySandRun: .32, wetSandRun: .36, woodRun: .27, pavedRun: .21, indoorRun: .19, shallowRun: .53, wadeRun: .74,
  swish: 3.8, swimStroke: 1.26, splashIn: 2.3, splashOut: 2.7, underwater: 6.2, bubbles: 1.65,
  wave: 5.7, reef: 8, piles: 2.2, breeze: 7, palm: 5.4, bush: 4.8, bird: 1.8, crickets: 6,
  motor: 2.5, tyreSand: 2.6, tyreWood: 2, tyrePaved: 2.6, clatter: .19, rattle: .35,
  buggyStart: .38, buggyBrake: .82, buggyHorn: .59, jumpLand: .32, doorOpen: 1.62,
  koel: .86, heron: .62, tern: .52, waterhen: .4, turnstone: .72, bat: .5, wingsLarge: 1.7, wingsSmall: .95,
  mantaWing: 2.5, deepCall: 7.6, wreck: 3.7,
} as const
export type Sound = keyof typeof seconds
export const names = Object.keys(seconds) as Sound[]
export const loops = ['swish','underwater','reef','breeze','palm','bush','crickets','motor','tyreSand','tyreWood','tyrePaved'] as const
export type Loop = typeof loops[number]
export const variants = 8
export const sampleRate = 32000
export const seedFor = (name: Sound, index: number) => 78123 + names.indexOf(name)*11381 + index*977
export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const tau = 2*Math.PI
const {sin,cos,exp,min,sqrt} = Math

export function render(name: Sound, seed: number, rate: number): Float32Array {
  if (!Number.isFinite(rate) || rate < 16000) throw new RangeError('sample rate must be >= 16000 Hz')
  const rng = random(seed), range = (a: number,b: number) => a+(b-a)*rng()
  const n = Math.round(seconds[name]*rate)
  const overlap = (loops as readonly string[]).includes(name) ? Math.round(.24*rate) : 0
  const y = new Float32Array(n+overlap), duration = y.length/rate
  const pitch = range(.953,1.048), stretch = range(.94,1.04)
  // Constant skirt gain biquad with noise bandwidth compensation. Independent
  // noise per band keeps the layers decorrelated even as the envelopes cross.
  function band(start: number, length: number, hz: number, q: number, level: number,
                attack = .16, tail = 0, flutter = 0) {
    const w = tau*min(hz*pitch/rate,.43), a = sin(w)/(2*q)
    const k = 1/(1+a), b = 2*cos(w)*k, c = (a-1)*k, g = sqrt(3*a*k)*level
    const first = Math.round(start*rate), count = Math.round(length*rate)
    const end = min(y.length-first,count)
    let prev = 0, prev2 = 0, x1 = 0, x2 = 0
    // Advance exponential tails by multiplication, including fractional attacks.
    const decay=exp(-tail/count)
    let envelope=exp(-tail*(Math.ceil(attack*count)/count-attack))
    let m = 1, dm = 0, change = 0
    for(let i=0;i<end;i++) {
      if (flutter && i===change) {
        const span = Math.ceil(range(.6,1.4)*rate/flutter)
        dm = (range(.32,1.25)-m)/span
        change += span
      }
      const x = 2*rng()-1, v = (x-x2)*g + b*prev + c*prev2
      prev2=prev; prev=v; x2=x1; x1=x
      m += dm
      const t = i/count
      const env = t<attack ? sin(1.570796*t/attack) : tail ?
        envelope*min(1,(1-t)*8) : sin(1.570796*(1-t)/(1-attack))
      if(t>=attack) envelope*=decay
      if(first+i>=0) y[first+i] += v*env*m
    }
  }
  // Air, vegetation and the water surface attenuate short wavelengths.
  function rollOff(cutoff:number) {
    const k=1-exp(-tau*cutoff/rate)
    let a=0,b=0
    for(let i=0;i<y.length;i++){
      a+=k*(y[i]-a)
      b+=k*(a-b)
      y[i]=b
    }
  }
  // Impulse response of a damped mode. Decay is the amplitude e-fold time.
  function mode(start: number, hz: number, decay: number, level: number, rise = .00065) {
    if (hz*pitch > rate*.45) return
    const first = Math.round(start*rate), end = min(y.length-first,Math.ceil(decay*rate*8))
    const r = exp(-1/(decay*rate)), w = tau*hz*pitch/rate, b = 2*r*cos(w), c = r*r
    let a = 0, v = sin(w)*level
    for(let i=0;i<end;i++) {
      if(first+i>=0) y[first+i] += v*min(1,i/(rise*rate))
      const u = b*v-c*a
      a=v; v=u
    }
  }
  // Envelope and local phase are integrated per sample for stick-slip,
  // vocal tract sweeps and motor harmonics (frequency in cycles/second).
  function tone(start: number, length: number, level: number, freq: (t:number)=>number,
                envelope: (t:number)=>number, harmonics: number[] = []) {
    let phase = 0
    const first = Math.round(start*rate), count = Math.round(length*rate)
    for(let i=0;i<count && first+i<y.length;i++) {
      const t=i/count, hz = pitch*freq(t)
      phase += tau*hz/rate
      let v = sin(phase)
      for(let j=0;j<harmonics.length && hz*(j+2)<rate*.46;j++) v+=harmonics[j]*sin((j+2)*phase)
      if(first+i>=0) y[first+i]+=v*level*envelope(t)
    }
  }
  // Random packets of fractured grains or fibres with a few hard inclusions.
  function grains(start:number, length:number, count:number, hz:number, level:number, size=.004) {
    for(let i=0;i<count;i++) {
      const t=rng(), at=start+length*t, f=hz*range(.47,1.65)
      const amp=level*(.12+rng()**3)*sin(Math.PI*t)**.6
      band(at,size*range(.5,2),f,range(.65,2.4),amp,.12,4)
      if(rng()<.16) mode(at,f*.7,range(.0006,.002),amp*1.3)
    }
  }
  // Entrained gas radii in mm, Minnaert f ~ 3.26/r (metres).
  // Bubbles pinch off in clusters. Small ones ring faster and die sooner.
  function water(start:number,length:number,count:number,radius:number,level:number,fall=1) {
    for(let i=0;i<count;i++) {
      const t=rng()**fall, at=start+t*length
      const r = radius*exp(range(-1.45,.91)), f=3260/r
      const amp=level*range(.22,1.25)*sqrt(r/radius)*(1-.72*t)
      if(f*pitch>rate*.44) continue
      const life=range(.0016,.004)*sqrt(r)
      // Rotate a decaying phasor, advancing its rotation by a constant
      // increment for the 12% upward chirp. No per-sample trig per bubble.
      const first=Math.round(at*rate), count=Math.round(life*6*rate)
      const w=tau*pitch*f/rate, decay=exp(-6/count)
      const dc=cos(.12*w/count), ds=sin(.12*w/count)
      let x=amp, z=0, c=cos(w)*decay, s=sin(w)*decay
      for(let j=0;j<count && first+j<y.length;j++) {
        const next=x*c-z*s, step=c*dc-s*ds
        z=z*c+x*s; x=next
        s=s*dc+c*ds; c=step
        if(first+j>=0) y[first+j]+=z*min(1,j*40/count)
      }
      if(i%3===0) band(at,.012,f,.78,amp*.4,.05,6)
    }
  }
  const running = name.endsWith('Run'), surface = name.replace('Run','')
  const scale = stretch*(running?.71:1), toe = range(.096,.146)*scale
  const toeStrength=range(.46,.84)
  // Contact attacks are in seconds, independent of the length of the tail.
  function impact(at:number, length:number, hz:number, q:number, level:number, tail=5) {
    band(at,length,hz,q,level,range(.001,.0036)/length,tail)
  }
  // Bare soles excite broad bands of noise. No impulse or ringing partials.
  function pad(at:number, level:number, length:number) {
    const deck=surface==='wood'||surface==='clatter', room=surface==='indoor'
    const rise=range(.016,.019)
    const body=(hz:number,q:number,amount:number,span=length)=>{
      band(at,span,hz,q,amount*level,rise/span,4.8)
    }
    body(185,1.2,.73)
    body(283,1.25,.67)
    if(deck) body(126,1.15,.58) // air under the planks
    if(surface==='jumpLand') body(110,1.1,.86)
    body(room?355:surface==='paved'?525:453,1.05,room?.16:.39,length*.84)
  }
  function doorLatch(at:number, strength:number, wood:boolean) {
    const size=range(.96,1.04)*(wood?1:1.16)
    const damping=range(.87,1.12)
    if(wood) {
      // At most 8 * 24 ms of body after each contact.
      mode(at,143*size,.024,.70*strength)
      mode(at+.0014,231*size,.018,.48*strength)
    } else {
      mode(at,246,.012,.47*strength)
    }
    // Keep the sharp latch partials confined to the sliding door.
    const partials=[365,486,624,773,981,1194,1490,1807,2210,2460]
    partials.forEach((hz,i)=>{
      const life=(wood?.015:.010)*(wood?1:damping)/(1+i*.45)
      mode(at+range(0,.0024),hz*size*range(.97,1.03),life,
        strength*range(.81,.89)/(1+i*.27),.00048)
    })
    impact(at,.081*(wood?1:damping),wood?560:825,1.45,strength*(wood?.65:.83))
    impact(at,.034*damping,wood?1980:1610,1.25,strength*(wood?.46:.53))
  }
  switch(surface) {
    case 'drySand': case 'wetSand': {
      const wet=surface==='wetSand'
      const roll=toe*(wet?.73:.91), release=roll+range(.077,.108)*scale
      for(const [at,g] of [[.005,1],[roll,range(.58,.94)]]) {
        const span=scale*range(.132,.179)*(wet?.72:1)
        impact(at,.103*scale,wet?245:192,1,g*(wet?.13:.052))
        impact(at,span,wet?760:1660,1.65,g*(wet?.39:.27),3.6)
        grains(at,span,wet?295:196,wet?985:2480,g*(wet?.19:.28),wet?.005:.004)
        grains(at+.019*scale,span,79,wet?1380:3650,g*(wet?.11:.17),.006)
      }
      // Shear continues across the heel-to-toe transfer.
      band(.015,release,wet?685:1540,1.45,wet?.17:.16,.38,0,38)
      if(wet) {
        band(release-.045*scale,.061*scale,580,1.6,.21,.71,8)
        impact(release,.023,1980,1.52,.23)
        water(release,.033,16,1.68,.205)
      } else grains(roll+.033*scale,.14*scale,115,2970,.16,.007)
      rollOff(wet?6000:10600)
      break
    }
    case 'wood': case 'paved': case 'indoor': case 'jumpLand': {
      const wood=surface==='wood', room=surface==='indoor', land=surface==='jumpLand'
      const creak=wood && rng()<.125
      const length=land?.075:wood?(running?.072:.082):running?.056:room?.063:.066
      const roll=land?.052:toe*(room?.78:wood?1:.88)
      pad(.005,1,length)
      pad(roll,toeStrength*.8,length*.87)
      // A soft brush bridges the two pressure maxima.
      band(.025,roll+.038,room?415:655,1.25,.052,.48,0,32)
      if(creak) {
        const f=range(320,470)
        for(let j=0;j<7;j++)
          band(roll+.031+j*.012,.029,f+j*19,3,.063*sin(Math.PI*(j+1)/8),.31,3,59)
      }
      rollOff(room?650:1150)
      break
    }
    case 'shallow': case 'wade': {
      const deep=surface==='wade', d=duration*stretch
      const lift=d*range(.24,.43), size=deep?1.52:.83
      band(.005,d*.38,deep?286:495,.95,.69,.018/(d*.38),5)
      band(.006,d*.41,deep?895:1380,1.05,.65,.021/(d*.41),5)
      band(.009,d*.48,deep?685:1340,1.27,.54,range(.10,.19),3,32)
      water(.031,d*.46,180,size*1.26,.29,1.24)
      // Water closing behind the leg and dripping off the lifted foot.
      band(lift-.091,d*.49,deep?660:1350,1.25,deep?.46:.26,.27,3.7,26)
      water(lift,d*.48,110,size*.81,.35)
      for(let i=0;i<10;i++) {
        const t=rng()
        water(lift+d*.51*t,.031,5,size*range(.68,1.25),(.42-.21*t))
      }
      rollOff(deep?2050:2750)
      break
    }
    case 'mantaWing':
      band(0,2.46,548,.72,.67,.48,0,3)
      band(.28,1.87,1350,.83,.41,.36,2,5)
      water(.57,1.46,54,1.9,.12)
      break
    case 'deepCall': {
      const song=(t:number)=>307+171*sin(Math.PI*t)**1.7+6*sin(28*t+1.1*sin(7*t))
      const swell=(t:number)=>sin(Math.PI*t)**1.5
      tone(.04,3.32,.72,song,swell)
      band(.06,3.42,880,1.6,.033,.54,0,3)
      // Scatter the dry voice through a sparse, decaying impulse response.
      const dry=y.slice(0,Math.ceil(3.4*rate))
      for(let j=0;j<54;j++) {
        const delay=.09+3.97*((j+rng())/54)**1.5, at=Math.round(delay*rate)
        const gain=range(.04,.12)*exp(-delay*.89)
        for(let i=0;i<dry.length;i++) y[at+i]+=dry[i]*gain
      }
      break
    }
    case 'wreck':
      for(const t of [.26,1.54,1.77,2.88]) {
        band(t,.38,range(310,670),2.2,.51,.07,4,19)
        mode(t,range(410,790),.084,.24,.014)
      }
      band(0,3.67,530,.81,.14,.41)
      break
    case 'swimStroke': {
      const pull=range(.12,.25), exit=range(.57,.78)
      impact(.005,.16,580,.9,.51)
      water(.006,.24,90,1.03,.46)
      band(.009,exit,938,1.06,.64,pull/exit,2.6,14)
      band(.03,exit*.78,2360,1.24,.48,.21,2.4,36)
      water(pull,.56,260,1.6,.43)
      band(exit-.16,.45,1470,1.1,.37,.37,3,21)
      water(exit,1.21-exit,112,.97,.41)
      break
    }
    case 'splashIn': {
      const spray=range(.047,.084)
      impact(.005,.144,112,.91,1.94,4)
      impact(.008,.13,345,.96,1.28,3.8)
      water(.016,.104,57,5,.64)
      // The cavity collapses as the thrown sheet breaks up into fine spray.
      band(spray,1.04,1360,1.05,.78,.081,3.7,24)
      band(spray+.014,1.44,3880,1.14,.68,range(.07,.15),3.9,39)
      water(spray,1.62,730,1.34,.56,1.36)
      band(.35,1.8,2590,1.24,.29,range(.19,.37),3.6,17)
      water(range(.58,.77),1.46,421,.83,.39)
      break
    }
    case 'piles': {
      const second=range(.36,.74)
      for(const [at,g] of [[.005,1],[second,range(.41,.79)]]) {
        impact(at,.24,464,1.23,g*.94)
        impact(at,.18,1840,1.1,g*.83)
        band(at+.025,.39,946,1.18,g*.54,.12,3.2,26)
        water(at,.39,128,1.75,g*.51,1.47)
        water(at+range(.081,.15),.22,46,4.2,g*.83)
      }
      // Narrow streams separating into drops as they leave the timber.
      band(second+.12,1.19,1610,1.57,.17,.2,3.4,24)
      for(let i=0;i<29;i++) {
        const t=rng()
        water(second+.17+(1.92-second)*t,.057,6,range(.98,1.93),.74-.39*t)
      }
      break
    }
    case 'splashOut':
      band(.003,.92,350,.88,.72,.17,4,24)
      band(.026,.71,1930,.7,.4,.23,5,31)
      water(.074,.9,410,2.4,.36)
      for(let i=0;i<59;i++) {
        const t=rng()**2
        water(.41+2.12*t,.038,4,range(.95,2.9),.91*(1-t*.51))
      }
      break
    case 'bubbles':
      for(let i=0;i<12;i++) water(.04+range(0,1.24),.26,23,range(2.3,7),.48)
      band(.03,1.54,208,.76,.16,.36,0,14)
      break
    case 'wave': {
      const crest=range(.78,1.39), drain=crest+range(1.48,1.96)
      // Swell, breaking lip and advancing wash have different bandwidths.
      band(0,crest+1.04,161,1.16,.38,.49,0,3)
      band(crest-.48,2.12,549,.93,.52,.29,0,6)
      band(crest,2.46,1590,1.12,.69,.071,2.8,11)
      band(crest+.021,1.95,4460,1.18,.47,.12,2.6,24)
      for(let i=0;i<12;i++) {
        const t=range(0,1.49)
        band(crest+t,range(.23,.63),range(1450,5340),1.06,.26*(1-.44*t),.17,0,29)
      }
      water(crest,1.94,940,1.37,.28)
      // Drain through coarse sand. The lower wash recedes first, leaving
      // separated bubbles and intermittent fine hiss in the last second.
      const tail=5.64-drain
      band(drain-.58,tail*.78,862,1.17,.36,.36,0,7)
      band(drain-.29,tail+.29,3510,1.33,.39,.28,2.9,13)
      grains(drain,tail*.83,735,3870,.137,.008)
      water(drain,tail,610,.69,.26)
      for(let i=0;i<19;i++) {
        const t=rng()
        water(drain+t*(tail-.13),.12,13,.72-.29*t,.32-.18*t)
      }
      break
    }
    case 'swish':
      band(-1,duration+2,486,1.15,.59,.5,0,8)
      band(-1,duration+2,1360,1.23,.77,.5,0,13)
      band(-1,duration+2,3110,1.27,.31,.5,0,25)
      for(let i=0;i<11;i++) {
        const at=range(-.79,duration)
        band(at,range(.39,1.26),range(780,2120),1.12,.51,.39,0,8)
        water(at,.74,74,1.92,.36)
      }
      break
    case 'reef': case 'breeze': case 'underwater': {
      const reef=surface==='reef', sea=surface==='underwater'
      const freqs=reef?[106,395,1100]:sea?[63,173,426]:[117,328,827]
      freqs.forEach((f,i)=>band(-duration,duration*3,f,.78,[1,.62,sea?.13:.31][i],.5,0,1.1))
      for(let i=0;i<9;i++) {
        const t=range(-1,duration)
        band(t,range(.73,2.54),range(.65,1.8)*freqs[1],1,.49,.41,0,4)
      }
      rollOff(sea?510:reef?2100:1030)
      break
    }
    case 'palm': case 'bush': {
      const palm=surface==='palm'
      band(-duration,duration*3,palm?1070:685,.78,.42,.5,0,3)
      for(let i=0;i<58;i++) {
        const at=range(-.6,duration), length=range(.17,.78)
        grains(at,length,palm?71:122,palm?3270:1730,range(.053,.21)*(.7+.36*sin(at*5)),palm?.006:.013)
        if(palm) {
          // A leaflet catches against its neighbours, releases, catches again.
          const step=range(.007,.019), f=range(620,1750)
          for(let j=0;j<11;j++) {
            const t=at+step*j+range(0,.003)
            mode(t,f*range(.85,1.15),.0034,.54*sin(Math.PI*j/11))
            band(t,.019,3690,1.4,.26,.08,5)
          }
        }
      }
      break
    }
    case 'bird': {
      const f=range(1510,2730), num=3+Math.floor(rng()*3)
      let at=.03
      for(let i=0;i<num;i++) {
        const length=range(.072,.208), bend=range(-.32,.27), base=f*range(.82,1.18)
        const trill=range(17,51), arc=range(-.08,.27), snap=range(-.12,.14)
        const shape=(t:number)=>base*(1+bend*t+arc*sin(4*t)+.022*sin(trill*t)
          +snap*Math.tanh(18*(t-.68)))
        tone(at,length,range(.6,1),shape,
          t=>sin(Math.PI*t)**.7*(.87+.13*sin(trill*t)),[range(.12,.37),.083])
        tone(at+.022,length,.115,shape,t=>sin(Math.PI*t),[.14])
        band(at,length,base,2.8,.085,.35)
        at+=length+range(.045,.119)
      }
      break
    }
    case 'koel': {
      // "ko-el": a short low note that slides up into a held one, nearly a pure whistle, 0.98 to 1.6 kHz
      const low=range(960,1010), top=range(1380,1470), first=range(.1,.14)
      const sing=(at:number,g:number)=>{
        tone(at,first,.5*g,t=>low*(1+.03*t),t=>sin(Math.PI*t)**.8,[.07])
        tone(at+first*.86,.46*stretch,g,t=>low*1.03+(top-low)*(1-(1-min(1,t*2.1))**2.4)-46*t*t,
          t=>min(1,t*7)*(1-t)**.55*(.94+.06*sin(31*t)),[.085,.03])
      }
      sing(.01,1)
      // the crowns around throw some of it back
      for(const [t,g] of [[.047,.16],[.083,.12],[.131,.08],[.19,.05]]) sing(.01+t,g)
      rollOff(4200)
      break
    }
    case 'heron': {
      // "fraaank": hoarse, harmonics about 300 Hz apart, strongest between 0.7 and 2 kHz
      const f=range(285,325), length=range(.36,.46), rough=range(58,76)
      const partials=[.5,.95,1.15,1,.95,.85,.6,.42,.3,.2,.13]
      tone(.02,length,.34,t=>f*(1+.1*sin(Math.PI*min(1,t*1.5))-.16*t)*(1+.014*sin(rough*length*tau*t)+.008*sin(211*t)),
        t=>min(1,t*9)*(1-t)**.7*(.72+.28*sin(rough*length*tau*t)),partials)
      band(.02,length,1050,1.1,.5,.14,2.4,rough)
      band(.02,length*.8,1900,1.3,.24,.12,3,rough)
      rollOff(2900)
      break
    }
    case 'tern': {
      // "chit-chit-chrrut": short sharp notes around 3.6 to 4.6 kHz, kept soft
      let at=.01
      const f=range(3500,4150), notes=1+Math.floor(rng()*3)
      for(let i=0;i<notes;i++) {
        const length=range(.034,.055)
        tone(at,length,range(.6,.85),t=>f*(1.12-.24*t),t=>sin(Math.PI*t)**1.3,[.05])
        at+=length+range(.045,.08)
      }
      const length=range(.12,.17), trill=range(38,48)*length*tau
      tone(at,length,.8,t=>f*(1.03-.16*t+.03*sin(trill*t)),t=>sin(Math.PI*t)**.7*(.6+.4*sin(trill*t)),[.05])
      band(at,length,f,3,.12,.3)
      rollOff(5200)
      break
    }
    case 'waterhen': {
      // "kru-ak": a rolled low part and a higher open one, 0.9 to 1.9 kHz
      const f=range(860,960), first=range(.12,.15), roll=range(34,42)*first*tau
      tone(.01,first,.75,t=>f*(1+.12*t+.02*sin(roll*t)),t=>sin(Math.PI*t)**.6*(.68+.32*sin(roll*t)),[.5,.22,.1])
      tone(.01+first*1.12,range(.15,.19),.95,t=>f*(1.28+.32*sin(Math.PI*min(1,t*1.2))),t=>min(1,t*9)*(1-t)**.7,[.42,.2,.08])
      band(.01,.3,1500,1.2,.13,.2,0,30)
      rollOff(3400)
      break
    }
    case 'turnstone': {
      // "kit-it-it-it": a quick low-pitched rattle, 2.4 to 3.3 kHz, about 14 notes a second
      const f=range(2650,3050), notes=4+Math.floor(rng()*4), gap=range(.066,.078)
      for(let i=0;i<notes;i++) {
        const k=i/notes
        tone(.01+i*gap*(1+.05*k),range(.028,.036),(.62+.38*sin(Math.PI*(k+.15)))*(1-.25*k),
          t=>f*(1.06-.13*k-.12*t),t=>sin(Math.PI*t)**1.2,[.14,.04])
      }
      rollOff(4600)
      break
    }
    case 'bat': {
      // a hoarse, quarrelling chatter from the roost
      let at=.01
      const f=range(1500,2100)
      for(let i=0;i<3+Math.floor(rng()*2);i++) {
        const length=range(.05,.09), buzz=range(70,95)*length*tau
        tone(at,length,range(.5,.9),t=>f*(1.1-.22*t+.05*sin(buzz*t)),t=>sin(Math.PI*t)**.7*(.6+.4*sin(buzz*t)),[.45,.24,.1])
        band(at,length,f*1.5,1.2,.32,.2)
        at+=length+range(.02,.05)
      }
      rollOff(3300)
      break
    }
    case 'wingsLarge': case 'wingsSmall': {
      // every downstroke pushes air: soft rushes of noise that fade as the bird gains distance
      const big=surface==='wingsLarge', beat=big?range(.37,.42):range(.104,.118), strokes=Math.floor((duration-.06)/beat)
      for(let i=0;i<strokes;i++) {
        const at=.01+i*beat*range(.97,1.03), g=(1-.7*i/strokes)*range(.8,1.1)
        band(at,beat*.78,big?215:430,.9,g,.42)
        band(at+beat*.08,beat*.6,big?520:980,1,g*(big?.42:.5),.4,0,big?30:0)
      }
      rollOff(big?1100:2000)
      break
    }
    case 'crickets':
      for(let insect=0;insect<7;insect++) {
        const f=range(3470,5230), step=range(.022,.036), period=range(.27,.63)
        for(let at=range(-.4,0);at<duration;at+=period*range(.89,1.11)) {
          if(rng()<.18) continue
          const gain=range(.37,1)/(insect+1)**.75
          const pulses=Math.floor(range(3,7))
          band(at,pulses*step,f,6,gain*.089,.36,0,43)
          for(let i=0;i<pulses;i++) tone(at+i*step,step*.71,gain*range(.7,1),t=>f*(1-.046*t),t=>sin(Math.PI*t)**2,[.094])
        }
      }
      break
    case 'motor':
      for(const [f,g] of [[121,.46],[243,.61],[486,.41],[973,.19],[1944,.09]]) {
        tone(0,duration,g,t=>f*(1+.0021*sin(39*t)+.001*sin(134*t)),t=>.87+.13*sin(248*t))
      }
      band(-1,duration+2,370,.74,.18,.5,0,4)
      break
    case 'tyreSand':
      band(-1,duration+2,206,1.15,.24,.5,0,8)
      band(-1,duration+2,1330,1.37,.54,.5,0,16)
      for(let i=0;i<36;i++)
        grains(range(-.21,duration),range(.072,.23),107,range(1550,3390),range(.58,.99),.006)
      rollOff(9800)
      break
    case 'tyreWood': case 'tyrePaved':
      band(-1,duration+2,132,.9,.9,.5,0,8)
      band(-1,duration+2,surface==='tyreWood'?366:725,.81,.48,.5,0,12)
      if(surface==='tyrePaved') band(-1,duration+2,1100,1.18,.28,.5,0,6)
      break
    case 'clatter':
      // The wheel loop carries the rumble underneath the cushioned seam.
      pad(.005,1,.065)
      pad(range(.029,.043),.53,.058)
      rollOff(820)
      break
    case 'rattle': case 'buggyStart':
      for(const at of surface==='rattle'?[.006,.049,.077,.161,.203]:[.008,.088,.103]) {
        band(at,.04,1900,1,.54,.05,7)
        for(const f of [346,935,2670,3180]) mode(at,f*range(.965,1.04),range(.006,.025),range(.19,.56))
      }
      if(surface==='buggyStart') mode(.092,181,.042,1)
      break
    case 'buggyHorn':
      for(const f of [389,485]) tone(.01,.49*stretch,.63,t=>f*(1-.13*exp(-63*t)-.032*t**8),
        t=>min(1,t*28,(1-t)*8)*(.89+.11*sin(103*t)),[.87,.57,.45,.28,.21,.12,.077])
      band(0,.09,831,1.4,.27,.06,5)
      break
    case 'buggyBrake': {
      const f=range(1610,2130)
      tone(.043,.68,.65,t=>f*(1-.13*t+.018*sin(33*t)+.002*sin(700*t)),
        t=>sin(Math.PI*t)*(.58+.39*sin(53*t+4*sin(t*6))),[.32,.139])
      band(.006,.78,873,1,.25,.13,0,41)
      break
    }
    case 'doorOpen':
      doorLatch(.008,.76,false)
      band(.087,1.29,288,1.48,.62,.24,0,19)
      band(.094,1.31,1800,.73,.21,.33,0,12)
      for(let i=0;i<33;i++) {
        const at=.13+1.22*Math.acos(1-2*i/33)/Math.PI
        mode(at,483,.017,.48)
        band(at,.04,1327,1.36,.16,.11,4)
      }
      doorLatch(1.359,1.4,true)
      for(const f of [643,1304,2547]) mode(1.366,f,.047,.32)
      break
  }
  // Overlap the extra tail onto the head. At the splice, consecutive
  // samples are still neighbours in the original noise field.
  for(let i=0;i<overlap;i++) {
    const a=i/overlap*Math.PI*.5
    y[i]=y[i]*sin(a)+y[n+i]*cos(a)
  }
  const fade=Math.floor(rate*.004)
  let energy=0
  for(let i=0;i<n;i++){
    if(!overlap) y[i]*=min(1,i/fade,(n-1-i)/(fade*3))**2
    energy+=y[i]*y[i]
  }
  const gain=range(.057,.063)/sqrt(energy/n)
  let sum=0, weight=0
  for(let i=0;i<n;i++){
    const x=y[i]*gain, mag=Math.abs(x)
    y[i]=mag<.55?x:Math.sign(x)*(.55+.32*Math.tanh((mag-.55)/.32))
    sum+=y[i]; weight+=overlap?1:min(1,i/fade,(n-1-i)/fade)
  }
  for(let i=0;i<n;i++) y[i]-=sum/weight*(overlap?1:min(1,i/fade,(n-1-i)/fade))
  return y.subarray(0,n)
}
