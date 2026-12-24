import {names, variants, sampleRate, type Sound} from './dsp'

// Only files actually present at build time are candidates. Empty by default.
const replacements = import.meta.glob<string>('/public/audio/*.ogg', {query:'?url',import:'default'})
const first: Sound[] = ['drySand','wood','breeze','reef','wave','wetSand','shallow','paved','palm']
const order = [...first,...names.filter(k=>!first.includes(k))]
type Job = {name: Sound, index: number}

export class Bank {
  private worker = new Worker(new URL('./render.worker.ts',import.meta.url),{type:'module'})
  private queue: Job[] = []
  private cache = new Map<Sound,AudioBuffer[]>()
  private decoded = new Map<Sound,AudioBuffer>()
  private last = new Map<Sound,number>()
  private closed = false
  private loading?: Sound
  private urgent = new Set<Sound>()
  count = 0

  constructor(ctx: AudioContext, ready: (name:Sound)=>void) {
    for(let index=0; index<variants; index++)
      for(const name of order) this.queue.push({name,index})
    const next = () => {
      if(!this.queue.length || this.closed) return
      const job=this.queue.shift()!
      this.loading=job.name
      this.urgent.delete(job.name)
      this.worker.postMessage(job)
    }
    this.worker.onmessage = ({data:{name,index,samples}}:MessageEvent<Job & {samples:Float32Array<ArrayBuffer>}>)=>{
      const buffer = ctx.createBuffer(1,samples.length,sampleRate)
      buffer.copyToChannel(samples,0)
      let list = this.cache.get(name)
      if(!list) this.cache.set(name,list=[])
      list[index]=buffer
      this.count++
      if(!index) {
        ready(name)
        const file=replacements['/public/audio/'+name+'.ogg']
        if(file) void file().then(url=>fetch(url)).then(r=>r.arrayBuffer()).then(bytes=>ctx.decodeAudioData(bytes))
          .then(decoded=>{if(!this.closed) this.decoded.set(name,decoded)})
          .catch(e=>console.warn('Audio override failed',name,e))
      }
      // Backpressure: allow at most one buffer transfer per display frame.
      if(this.queue.length) requestAnimationFrame(next)
      else this.worker.terminate()
    }
    next()
  }
  get(name: Sound, random:number) {
    const override=this.decoded.get(name)
    if(override) return override
    const list = this.cache.get(name)
    // Promote new variants of the sounds currently in use, especially steps.
    if(!list || list.length<3) {
      if(this.loading!==name && !this.urgent.has(name)) {
        const i=this.queue.findIndex(job=>job.name===name)
        if(i>=0) {
          this.queue.unshift(...this.queue.splice(i,1))
          this.urgent.add(name)
        }
      }
      if(!list) return
    }
    // Keep the last buffer out of the draw when another one is available.
    const last=this.last.get(name)??-1
    let i=Math.floor(random*(list.length-(last>=0 && list.length>1?1:0)))
    if(last>=0 && i>=last && list.length>1) i++
    this.last.set(name,i)
    return list[i]
  }
  dispose() {
    this.closed=true
    this.worker.terminate()
    this.cache.clear()
    this.decoded.clear()
  }
}
