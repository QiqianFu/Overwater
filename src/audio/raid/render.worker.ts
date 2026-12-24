import { clips, renderRaid, type Clip } from './render';

// Finish a first set before doing alternate takes. One transferable per message.
const names = Object.keys(clips) as Clip[];
for (let index = 0; names.some(name => clips[name][1] > index); index++) {
  for (const name of names) {
    if (index >= clips[name][1]) continue;
    const samples = renderRaid(name, index);
    self.postMessage({ name, samples }, { transfer: [samples.buffer] });
  }
}
self.postMessage(null);
