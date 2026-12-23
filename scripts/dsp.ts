/** Small synthesis kit. Every buffer is one full loop, and every write wraps, so tails cross the loop point. */
import { rng } from '../src/math.ts';

export const RATE = 48000;

export class Loop {
  readonly l: Float32Array;
  readonly r: Float32Array;

  constructor(length: number) {
    this.l = new Float32Array(length);
    this.r = new Float32Array(length);
  }

  get length(): number {
    return this.l.length;
  }

  /** Mixes a mono sound in at a time in seconds. Pan runs -1..1. Speed above 1 raises the pitch. */
  hit(sound: Float32Array, at: number, gain = 1, pan = 0, speed = 1): void {
    const start = Math.round(at * RATE);
    const n = this.length;
    const gl = gain * Math.min(1, 1 - pan);
    const gr = gain * Math.min(1, 1 + pan);
    const count = Math.floor((sound.length - 1) / speed);
    for (let i = 0; i < count; i++) {
      const p = i * speed;
      const k = p | 0;
      const v = sound[k] + (sound[k + 1] - sound[k]) * (p - k);
      const j = (((start + i) % n) + n) % n;
      this.l[j] += v * gl;
      this.r[j] += v * gr;
    }
  }

  add(other: Loop, gain = 1): void {
    for (let i = 0; i < this.length; i++) {
      this.l[i] += other.l[i] * gain;
      this.r[i] += other.r[i] * gain;
    }
  }

  /** Runs a stateful effect twice round the loop and keeps the second lap, so its state is seamless too. */
  process(make: () => (x: number, i: number) => number): this {
    for (const channel of [this.l, this.r]) {
      const effect = make();
      const warmFrom = Math.max(0, channel.length - RATE * 6);
      for (let i = warmFrom; i < channel.length; i++) effect(channel[i], i);
      for (let i = 0; i < channel.length; i++) channel[i] = effect(channel[i], i);
    }
    return this;
  }
}

export const db = (v: number): number => 10 ** (v / 20);
export const midi = (note: number): number => 440 * 2 ** ((note - 69) / 12);
export const seconds = (s: number): number => Math.round(s * RATE);

/** Builds a one-shot from a function of time. */
export const sound = (length: number, f: (t: number, i: number) => number): Float32Array =>
  Float32Array.from({ length: seconds(length) + 1 }, (_, i) => f(i / RATE, i));

export function noise(seed: number): () => number {
  const rand = rng(seed);
  return () => rand() * 2 - 1;
}

/** State-variable filter: low, band and high outputs from one cheap step. Safe to sweep. */
export class Filter {
  low = 0;
  band = 0;
  high = 0;

  step(x: number, freq: number, q = 0.7): this {
    // The tangent is the slow part, so reuse it until the sweep has moved by a quarter of a percent.
    if (Math.abs(freq - this.freq) > this.freq * 0.0025) {
      this.freq = freq;
      this.g = Math.tan((Math.PI * Math.min(freq, RATE * 0.45)) / RATE);
    }
    const { g } = this;
    const k = 1 / q;
    const h = 1 / (1 + g * (g + k));
    const v3 = x - this.s2;
    const v1 = h * this.s1 + g * h * v3;
    const v2 = this.s2 + g * v1;
    this.s1 = 2 * v1 - this.s1;
    this.s2 = 2 * v2 - this.s2;
    this.band = v1;
    this.low = v2;
    this.high = x - k * v1 - v2;
    return this;
  }
  private freq = 0;
  private g = 0;
  private s1 = 0;
  private s2 = 0;
}

/** Band-limited sawtooth. Phase is 0..1 and dt is the phase step. */
export function saw(phase: number, dt: number): number {
  let v = 2 * phase - 1;
  if (phase < dt) {
    const x = phase / dt;
    v -= x + x - x * x - 1;
  } else if (phase > 1 - dt) {
    const x = (phase - 1) / dt;
    v -= x * x + x + x + 1;
  }
  return v;
}

/** Eight-line feedback delay reverb, wet only. */
export function reverb(input: Loop, size: number, damp: number): Loop {
  const out = new Loop(input.length);
  const lines = [1493, 1789, 2137, 2473, 2791, 3203, 3559, 4001].map((n) => new Float32Array(Math.round(n * size)));
  const state = new Float32Array(8);
  const feedback = 0.32;
  const run = (i: number, write: boolean) => {
    const x = (input.l[i] + input.r[i]) * 0.35;
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const y = lines[k][i % lines[k].length];
      state[k] += (y - state[k]) * (1 - damp);
      sum += state[k];
    }
    for (let k = 0; k < 8; k++) lines[k][i % lines[k].length] = x + (state[k] * 1.28 - sum * feedback) * 0.76;
    if (write) {
      out.l[i] = state[0] + state[2] - state[4] + state[6];
      out.r[i] = state[1] - state[3] + state[5] + state[7];
    }
  };
  for (let i = Math.max(0, input.length - RATE * 6); i < input.length; i++) run(i, false);
  // The line index jumps at the wrap, so carry the running position instead of restarting it.
  const shifted = lines.map((line) => {
    const offset = input.length % line.length;
    return Float32Array.from(line, (_, j) => line[(j + offset) % line.length]);
  });
  shifted.forEach((line, k) => lines[k].set(line));
  for (let i = 0; i < input.length; i++) run(i, true);
  return out;
}

/** Ping-pong echo, wet only, in place of the dry signal. */
export function pingPong(input: Loop, delay: number, feedback: number): Loop {
  const out = new Loop(input.length);
  const n = input.length;
  const d = seconds(delay);
  for (let lap = 0; lap < 2; lap++) {
    for (let i = 0; i < n; i++) {
      const j = (i - d + n) % n;
      out.l[i] = input.l[j] * 0.7 + out.r[j] * feedback;
      out.r[i] = input.r[j] * 0.2 + out.l[j] * feedback;
    }
  }
  return out;
}

/** Look-ahead limiter. Both channels share one gain so the image stays still. */
export function limit(mix: Loop, ceiling: number): void {
  const n = mix.length;
  const look = seconds(0.004);
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) need[i] = Math.min(1, ceiling / Math.max(1e-9, Math.abs(mix.l[i]), Math.abs(mix.r[i])));
  // Lowest gain needed within the next few milliseconds, using a monotonic queue
  const ahead = new Float32Array(n);
  const queue: number[] = [];
  let head = 0;
  for (let i = 0; i < n + look; i++) {
    const v = need[i % n];
    while (queue.length > head && need[queue[queue.length - 1] % n] >= v) queue.pop();
    queue.push(i);
    if (i >= look) {
      while (queue[head] < i - look) head++;
      ahead[i - look] = need[queue[head] % n];
    }
  }
  const release = Math.exp(-1 / (0.06 * RATE));
  let gain = 1;
  const smooth = new Float32Array(look).fill(1);
  let total = look;
  for (let lap = 0; lap < 2; lap++) {
    for (let i = 0; i < n; i++) {
      gain = Math.min(ahead[i], 1 - (1 - gain) * release);
      const slot = i % look;
      total += gain - smooth[slot];
      smooth[slot] = gain;
      if (lap === 0 && i < n - look * 2) continue;
      if (lap === 1) {
        // The moving average lags by the look-ahead, which lines it up with the peak it was aimed at.
        const g = Math.min(total / look, need[i]);
        mix.l[i] *= g;
        mix.r[i] *= g;
      }
    }
  }
}

/** ffmpeg's own AAC encoder overshoots the limiter by several dB on this track. Apple's does not. */
export const AAC = process.platform === 'darwin' ? 'aac_at' : 'aac';
