import {render, sampleRate, seedFor, type Sound} from './dsp'

self.onmessage = ({ data: { name, index } }: MessageEvent<{name: Sound, index:number}>) => {
  const samples = render(name,seedFor(name,index),sampleRate)
  self.postMessage({name, index, samples}, {transfer: [samples.buffer]})
}
