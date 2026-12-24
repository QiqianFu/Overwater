import { settings } from '../menu/store';
import type { SoundPlayer } from '../world/sound';

/** A three-cylinder pulse train, a detuned pump whine and filtered wind,
 * spray and impact noise. Share the island compressor, mute and output. */
function synth(input: AudioNode) {
  const ctx = input.context, out = ctx.createGain(), sources: AudioScheduledSourceNode[] = [];
  out.gain.value = 0; out.connect(input);
  const circuit = (source: AudioScheduledSourceNode, cutoff: number) => {
    const low = ctx.createBiquadFilter(), gain = ctx.createGain();
    low.frequency.value = cutoff; low.Q.value = -1; gain.gain.value = 0;
    source.connect(low).connect(gain).connect(out);
    sources.push(source); source.start();
    return gain.gain;
  };
  const engine = ctx.createOscillator(), pump = ctx.createOscillator();
  engine.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(10), new Float32Array([0, .62, .26, .54, .15, .28, .083, .12, .054, .09])));
  pump.type = 'triangle';
  const motor = circuit(engine, 730), jet = circuit(pump, 510);
  const random = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), samples = random.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const noise = (hz: number, rate: number) => {
    const n = ctx.createBufferSource(); n.buffer = random; n.loop = true; n.playbackRate.value = rate;
    return circuit(n, hz);
  };
  const air = noise(480, .72), rush = noise(2750, 1), thud = noise(265, .86);
  let last = 0;
  return {
    step(power: number, speed: number, slam: number, dry: boolean) {
      const v = Math.min(1, speed / 23), load = Math.abs(power), t = ctx.currentTime, water = settings.get('sea');
      const set = (p: AudioParam, x: number, r = .062) => p.setTargetAtTime(x, t, r);
      // If the animation loop is paused, decay to silence automatically.
      out.gain.cancelScheduledValues(t); set(out.gain, settings.get('volume'), .027);
      out.gain.setTargetAtTime(0, t + .13, .05);
      const rpm = 34 + 76 * v + 29 * load + (dry ? 26 * load : 0) + .93 * Math.sin(t * 11);
      set(engine.frequency, rpm, dry ? .039 : .076); set(pump.frequency, rpm * 2.014);
      set(motor, .018 + .052 * load + .014 * v); set(jet, .011 * v + .008 * load);
      set(air, .33 * water * v * v); set(rush, water * (.115 * v + .07 * slam) * (dry ? .14 : 1));
      if (slam > last + .04) { set(thud, water * .84 * slam, .009); thud.setTargetAtTime(0, t + .026, .068); }
      last = slam;
    },
    stop() {
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, .018);
      sources[0].onended = () => out.disconnect();
      for (const s of sources) s.stop(t + .13);
    },
  };
}

export function jetSound() {
  const { island } = window as unknown as { island: { sound?: SoundPlayer } };
  let mix: ReturnType<typeof synth> | undefined;
  return {
    update(power: number, speed: number, slam: number, dry: boolean) {
      const input = island.sound?.audio?.sceneInput;
      if (input) (mix ??= synth(input)).step(power, speed, slam, dry);
    },
    stop() { mix?.stop(); mix = undefined; },
  };
}
