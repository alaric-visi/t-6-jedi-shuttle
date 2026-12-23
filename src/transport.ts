import { LOOP } from './timeline.ts';
import { mod } from './math.ts';

/**
 * The soundtrack file is the loop with this much of its own end before it and start after it.
 * Codecs shift audio by a few milliseconds. Looping inside the padding hides that completely.
 */
export const AUDIO_PAD = 0.5;

interface Audio {
  ctx: AudioContext;
  gain: GainNode;
  buffer: AudioBuffer;
  /** Present only while music is sounding. */
  source?: AudioBufferSourceNode;
}

/** Loop time. The picture follows the sound card while music plays, and the system clock otherwise. */
export class Transport {
  private base = 0;
  private startedAt = performance.now() / 1000;
  private running = true;
  private soundOn = false;
  private audio?: Audio;
  private readonly url: string;

  constructor(url: string) {
    this.url = url;
  }

  get playing(): boolean {
    return this.running;
  }

  now(): number {
    return mod(this.running ? this.base + this.clock() - this.startedAt : this.base, LOOP);
  }

  seek(t: number): void {
    this.restart(mod(t, LOOP));
  }

  toggle(): void {
    const t = this.now();
    this.running = !this.running;
    this.restart(t);
  }

  /** Must be called from a click or key press, as browsers require. Returns whether sound is now on. */
  async toggleSound(): Promise<boolean> {
    if (!this.soundOn) {
      this.audio ??= await this.load();
      await this.audio.ctx.resume();
    }
    const t = this.now();
    this.soundOn = !this.soundOn;
    this.restart(t);
    return this.soundOn;
  }

  private clock(): number {
    return this.audio?.source ? this.audio.ctx.currentTime : performance.now() / 1000;
  }

  /** Carries on from `t`, with music if it is wanted and the film is running. */
  private restart(t: number): void {
    this.audio?.source?.stop();
    if (this.audio) this.audio.source = this.soundOn && this.running ? startLoop(this.audio, t) : undefined;
    this.base = t;
    this.startedAt = this.clock();
  }

  private async load(): Promise<Audio> {
    const file = await fetch(this.url);
    if (!file.ok) throw new Error(`Soundtrack request failed: ${file.status}`);
    const ctx = new AudioContext();
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    return { ctx, gain, buffer: await ctx.decodeAudioData(await file.arrayBuffer()) };
  }
}

function startLoop({ ctx, gain, buffer }: Audio, t: number): AudioBufferSourceNode {
  const source = new AudioBufferSourceNode(ctx, { buffer, loop: true, loopStart: AUDIO_PAD, loopEnd: AUDIO_PAD + LOOP });
  source.connect(gain);
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.08);
  source.start(0, AUDIO_PAD + t);
  return source;
}
