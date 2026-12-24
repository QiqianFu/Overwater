import type { Vector3 } from 'three/webgpu';
import type { Game } from '../game';
import type { SoundPlayer } from '../../world/sound';
import type { Clip } from '../../audio/raid/render';
import { stepsPerSecond } from '../../audio/gait';
import { smooth, unit } from '../../audio/mixer';
import { sampleRate } from '../../audio/dsp';
import { DEFAULTS, settings } from '../../menu/store';
import { RULES, type RaidCue, type RaidSound } from './types';

type Voice = {
  cue: RaidCue | 'tension'; at?: Vector3; volume: number;
  source: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode;
  wall: boolean; checkAt: number; paused: boolean; releasing: boolean;
};
type Take = { buffers: AudioBuffer[]; last: number };

function prepare() {
  const bank = new Map<Clip, Take>();
  const worker = new Worker(new URL('../../audio/raid/render.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<{ name: Clip; samples: Float32Array<ArrayBuffer> } | null>) => {
    if (!data) { worker.terminate(); return; }
    const { name, samples } = data;
    const buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate });
    buffer.copyToChannel(samples, 0);
    let take = bank.get(name);
    if (!take) bank.set(name, take = { buffers: [], last: -1 });
    take.buffers.push(buffer);
  };
  return bank;
}

// SoundPlayer and Session are published by world/main after construction. The audio
// context itself may arrive even later, on the first pointer or keyboard gesture.
export function createRaidSound(game: Game): RaidSound {
  const { island } = window as unknown as { island: { sound: SoundPlayer | null; session?: { halted: boolean } } };
  if (!island.sound) return { play() {}, tension() {} };
  const bank = prepare(), { sound, physics } = game.ctx.world;
  const voices = new Set<Voice>(), target = game.ctx.camera.position.clone();
  const pending = new Map<Voice['cue'], { at?: Vector3; volume: number; until: number }>();
  const lastStep = new WeakMap<Vector3, number>();
  let frame = 0, lastShot = -1, lastFoot = -1;

  function locate(v: Voice, first = false) {
    const { source, at, cue } = v, now = source.context.currentTime;
    const paused = !!island.session?.halted;
    const set = (param: AudioParam, value: number, time = .033) => {
      if (first) param.value = value;
      else smooth(param, value, now, time);
    };
    const pulse = cue === 'tension';
    if (pulse || paused !== v.paused) {
      const rate = pulse ? .91 + .66 * v.volume : 1;
      if (paused !== v.paused) {
        source.playbackRate.cancelScheduledValues(now);
        source.playbackRate.setValueAtTime(paused ? 0 : rate, now);
        v.paused = paused;
      } else if (!paused) set(source.playbackRate, rate, .32);
    }
    let gain = settings.get('volume') / DEFAULTS.volume * v.volume;
    if (cue === 'steps') gain *= settings.get('steps');
    const { position, forward, underwater } = sound.state;
    let pan = 0, cutoff = underwater ? 710 : 15000;
    if (at) {
      const x = at.x - position[0], z = at.z - position[2];
      const d = Math.hypot(x, at.y - position[1], z);
      const span = Math.hypot(forward[0], forward[2]) * Math.max(1, Math.hypot(x, z));
      if (span > .001) pan = .9 * (forward[0] * z - forward[2] * x) / span;
      const carry = cue === 'answer' || cue === 'shout' ? 10 : cue === 'steps' ? 4 : 6;
      gain /= 1 + (d / carry) ** 1.7;
      if (now >= v.checkAt) {
        v.checkAt = now + .16;
        target.copy(at);
        // Guards supply foot positions. Lift the ray above the floor.
        if (cue === 'shout' || cue === 'answer' || cue === 'lost') target.y += 1.4;
        else target.y += .16;
        v.wall = d > 1.6 && d < 55 && !physics.clear(game.ctx.camera.position, target, false);
      }
      if (v.wall) { gain *= .36; cutoff = Math.min(cutoff, 960); }
      else cutoff /= 1 + d * .044;
    }
    set(v.pan.pan, pan);
    set(v.filter.frequency, cutoff);
    if (paused) gain = 0;
    if (pulse && first) {
      v.gain.gain.value = 0;
      smooth(v.gain.gain, gain, now, .18);
    } else set(v.gain.gain, gain, paused ? .006 : pulse ? .18 : .033);
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update); }
  function update() {
    frame = 0;
    for (const v of voices) if (!v.releasing) locate(v);
    for (const [cue, req] of pending) {
      if (performance.now() >= req.until || start(cue, req.at, req.volume)) pending.delete(cue);
    }
    if (voices.size || pending.size) schedule();
  }
  function release(cue: Voice['cue']) {
    pending.delete(cue);
    for (const v of voices) if (v.cue === cue && !v.releasing) {
      const t = v.source.context.currentTime, fade = cue === 'tension' ? .105 : .008;
      v.releasing = true;
      v.gain.gain.setTargetAtTime(0, t, fade);
      v.source.stop(t + fade * 7);
    }
  }
  function clip(cue: Voice['cue'], at?: Vector3): Clip {
    if (cue === 'shot' && sound.state.indoor >= .5) return 'shotRoom';
    if (cue === 'steps' || cue === 'fall') {
      const surface = at ? sound.surfaceAt(at.x, at.y, at.z) : sound.state.surface;
      if (surface === 'wood' || surface === 'indoor') return cue === 'steps' ? 'stepsWood' : 'fallWood';
    }
    return cue;
  }
  // False only while the shared context or the first take is still warming up.
  function start(cue: Voice['cue'], at: Vector3 | undefined, volume: number) {
    const input = island.sound?.audio?.sceneInput;
    if (!input) return false;
    const ctx = input.context, now = ctx.currentTime;
    if (island.session?.halted || voices.size >= 12) return true;
    if (cue === 'steps') {
      const gap = .9 / stepsPerSecond(RULES.guard.chase, 'land');
      if (voices.size >= 8 || now - lastFoot < (at ? .115 : gap) || (at && now - (lastStep.get(at) ?? -1) < gap)) return true;
    }
    if (cue === 'shot' && now - lastShot < .09) return true;
    // Several guards may see the player in the very same frame. Don't stack
    // identical calls, or let the chorus crowd out the player's next action.
    if (cue === 'shout' || cue === 'answer' || cue === 'lost') {
      let calls = 0;
      for (const v of voices) {
        if (v.cue === 'shout' || v.cue === 'answer' || v.cue === 'lost') calls++;
      }
      if (calls >= 3) return true;
      volume /= Math.sqrt(1 + calls);
    }
    const take = bank.get(clip(cue, at));
    if (!take) return false;
    if (cue === 'steps') { lastFoot = now; if (at) lastStep.set(at, now); }
    if (cue === 'shot') lastShot = now;
    const { buffers, last } = take, n = buffers.length;
    const index = last < 0 ? Math.floor(Math.random() * n) : (last + 1 + Math.floor(Math.random() * (n - 1))) % n;
    take.last = index;
    const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner(), filter = ctx.createBiquadFilter();
    source.buffer = buffers[index];
    source.loop = cue === 'tension';
    filter.Q.value = -3;
    source.connect(filter).connect(gain).connect(pan).connect(input);
    const v: Voice = { source, gain, pan, filter, cue, at, volume, wall: false, checkAt: 0, paused: false, releasing: false };
    voices.add(v);
    source.onended = () => {
      voices.delete(v);
      source.disconnect(); filter.disconnect(); gain.disconnect(); pan.disconnect();
    };
    locate(v, true);
    source.start();
    schedule();
    return true;
  }
  function request(cue: Voice['cue'], at: Vector3 | undefined, volume: number) {
    if (!start(cue, at, volume)) {
      pending.set(cue, { at, volume, until: performance.now() + 750 });
      schedule();
    }
  }
  return {
    play(cue, at, volume = 1) {
      if (volume <= 0) { release(cue); return; }
      if (cue === 'jam' || cue === 'unlock' || cue === 'cuffs' || cue === 'door') release('pick');
      if (cue === 'escaped' || cue === 'failed') { release('pick'); release('tension'); release('breath'); }
      if (cue === 'pick' || cue === 'breath') {
        for (const v of voices) if (v.cue === cue && !v.releasing) return;
      }
      request(cue, at, unit(volume));
    },
    tension(amount) {
      if (amount <= 0) { release('tension'); return; }
      for (const v of voices) if (v.cue === 'tension' && !v.releasing) { v.volume = unit(amount); return; }
      request('tension', undefined, unit(amount));
    },
  };
}
