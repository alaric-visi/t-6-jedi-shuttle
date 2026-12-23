/**
 * Synthesises the soundtrack from scratch: glitchy drum and bass on the film's own clock.
 *
 *   node scripts/soundtrack.ts
 *
 * Writes public/soundtrack.m4a. Every sound is computed here. There are no samples.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TAU, phase, pulse, rng } from '../src/math.ts';
import * as line from '../src/timeline.ts';
import { AUDIO_PAD } from '../src/transport.ts';
import { AAC, Filter, Loop, RATE, db, limit, midi, noise, pingPong, reverb, saw, seconds, sound } from './dsp.ts';

const { BAR, BARS, CUE, LOOP } = line;
const STEP = BAR / 16;
const N = seconds(LOOP);
const TARGET_LUFS = -13;
/** Leaves room for the peaks AAC adds back when it decodes. */
const CEILING_DB = -4.4;
const at = (bar: number, step = 0): number => bar * BAR + step * STEP;
const barAt = (i: number): number => i / RATE / BAR;
const inside = (b: number, ...ranges: [number, number][]): boolean => ranges.some(([a, z]) => b >= a && b < z);

const bus = { drums: new Loop(N), bass: new Loop(N), music: new Loop(N), fx: new Loop(N), space: new Loop(N) };
/** Volume dips under each kick and snare, so the bass breathes around the drums. */
const duck = new Float32Array(N).fill(1);

// ---------------------------------------------------------------- one-shots

const kit = (() => {
  const white = noise(1);
  const drive = (x: number, k: number) => Math.tanh(x * k) / Math.tanh(k);
  const kick = sound(0.34, (t) => {
    const body = Math.sin(TAU * (49 * t + (165 - 49) * 0.022 * (1 - Math.exp(-t / 0.022)))) * Math.exp(-t / 0.12);
    return drive(body * 1.2 + white() * Math.exp(-t / 0.0025) * 0.5, 2.2);
  });
  const crack = new Filter();
  const snare = sound(0.3, (t) => {
    const tone = Math.sin(TAU * (188 * t + 1.1 * (1 - Math.exp(-t / 0.012)))) * Math.exp(-t / 0.07);
    const ring = Math.sin(TAU * 332 * t) * Math.exp(-t / 0.045) * 0.5;
    const air = crack.step(white(), 2300, 0.6).high * (Math.exp(-t / 0.075) + 0.6 * Math.exp(-t / 0.012));
    return drive(tone * 0.85 + ring + air * 0.75, 1.9) * Math.min(1, t / 0.0005);
  });
  const metal = (t: number) => [2.0, 3.01, 4.17, 5.43, 6.79, 8.21].reduce((s, k) => s + Math.sign(Math.sin(TAU * 1420 * k * t)), 0) / 6;
  const hatFilter = new Filter();
  const hat = sound(0.07, (t) => hatFilter.step(metal(t) * 0.5 + white() * 0.6, 8200, 0.9).high * Math.exp(-t / 0.014));
  const openFilter = new Filter();
  const open = sound(0.32, (t) => openFilter.step(metal(t) * 0.5 + white() * 0.6, 7200, 0.8).high * Math.exp(-t / 0.085));
  const rideFilter = new Filter();
  const ride = sound(0.5, (t) => rideFilter.step(metal(t * 1.31), 6000, 1.2).high * Math.exp(-t / 0.16) * 0.7);
  const rim = sound(0.06, (t) => (Math.sin(TAU * 1720 * t) + Math.sin(TAU * 2390 * t)) * 0.5 * Math.exp(-t / 0.008));
  const tick = sound(0.02, (t) => white() * Math.exp(-t / 0.0014) + Math.sin(TAU * 5200 * t) * Math.exp(-t / 0.003) * 0.4);
  return { kick, snare, hat, open, ride, rim, tick };
})();

/** Tiny digital blips, each a different broken machine. */
const blips = Array.from({ length: 14 }, (_, n) => {
  const rand = rng(100 + n);
  const [f, ratio, depth, hold] = [180 + rand() * 2600, 0.5 + rand() * 5, rand() * 9, 1 + Math.floor(rand() * 22)];
  const length = 0.02 + rand() * 0.07;
  let held = 0;
  return sound(length, (t, i) => {
    if (i % hold === 0) held = Math.round(Math.sin(TAU * f * t + depth * Math.sin(TAU * f * ratio * t)) * 6) / 6;
    return held * Math.min(1, t / 0.001) * (1 - t / length);
  });
});

// ---------------------------------------------------------------- drums

const VELOCITY = { K: 1, S: 1, g: 0.24, r: 0.35 } as const;
/** 16 steps to the bar. K kick, S snare, g ghost snare, r rim. */
const BREAKS = {
  roll: ['K...S.gK.gK.S..g', 'K...S..g.gK.S.gg', 'K...S.gK..K.S..g', 'K.K.S..g.gK.S.KS'],
  steppers: ['K...S.....K.S...', 'K...S..K..K.S..g'],
  half: ['K.......S.....g.', 'K.....K.S..g....'],
  chop: ['K.gKS.gSK.gKS.SS', 'KgK.S.SgK.KgS.KK', 'K..KS.g.SgK.S.Sg', 'K.K.S.gKS.KgSSSS'],
} as const;

function pattern(b: number): { name: keyof typeof BREAKS; level: number } | null {
  if (inside(b, [8, 12])) return { name: 'steppers', level: 0.6 };
  if (inside(b, [12, 14])) return { name: 'steppers', level: 0.75 };
  if (inside(b, [16, 24], [52, 56])) return { name: 'roll', level: 1 };
  if (inside(b, [24, 31], [40, 46])) return { name: 'chop', level: 1 };
  if (inside(b, [34, 38])) return { name: 'half', level: 0.72 };
  if (inside(b, [46, 48], [56, 58])) return { name: 'steppers', level: 0.85 };
  if (inside(b, [48, 51])) return { name: 'roll', level: 0.95 };
  if (inside(b, [58, 60])) return { name: 'half', level: 0.55 };
  return null;
}

function dip(time: number, depth: number, length: number): void {
  const start = seconds(time);
  const n = seconds(length);
  for (let i = 0; i < n; i++) {
    const j = (start + i) % N;
    duck[j] = Math.min(duck[j], 1 - depth * (1 - i / n) ** 1.5);
  }
}

function drums(): void {
  const rand = rng(170);
  const { drums: out, space } = bus;
  const kick = (t: number, v: number) => {
    out.hit(kit.kick, t, 0.95 * v);
    dip(t, 0.75 * v, 0.13);
  };
  const snare = (t: number, v: number, speed = 1) => {
    out.hit(kit.snare, t, 0.8 * v, 0, speed);
    space.hit(kit.snare, t, 0.16 * v, 0, speed);
    if (v > 0.5) dip(t, 0.5, 0.11);
  };

  for (let b = 0; b < BARS; b++) {
    const beat = pattern(b);
    if (beat) {
      const bank = BREAKS[beat.name];
      [...bank[b % bank.length]].forEach((c, step) => {
        if (c === '.') return;
        const v = VELOCITY[c as keyof typeof VELOCITY] * beat.level;
        const human = (rand() - 0.5) * 0.003;
        if (c === 'K') kick(at(b, step), v);
        else snare(at(b, step) + (v < 0.5 ? human + 0.004 : 0), v, v < 0.5 ? 1.12 : 1);
      });
      const busy = beat.name === 'roll' || beat.name === 'chop';
      for (let step = 0; step < 16; step++) {
        const accent = step % 4 === 2 ? 1 : 0.55;
        if (busy || step % 2 === 0) out.hit(kit.hat, at(b, step) + (step % 2 ? 0.007 : 0), 0.24 * accent * beat.level, rand() * 0.7 - 0.35, 0.92 + rand() * 0.2);
        if (busy && step % 4 === 2) out.hit(kit.ride, at(b, step), 0.15 * beat.level, 0.25);
        if (busy && rand() < 0.1) out.hit(kit.open, at(b, step), 0.18, -0.3);
      }
    }
    glitchTicks(b, rand);
  }

  // Snare rolls: eighths, sixteenths, then thirty-seconds, rising in pitch
  for (const [from, to] of [[13.5, 15.75], [38, 39.75]] as const) {
    let t = from;
    while (t < to - 1e-6) {
      const k = (t - from) / (to - from);
      snare(t * BAR, 0.18 + 0.5 * k * k, 0.9 + 0.55 * k);
      t += (k < 0.4 ? 2 : k < 0.75 ? 1 : 0.5) / 16;
    }
  }
}

/** Sparse on the pad, thick in the drops. The only percussion at the loop point. */
function glitchTicks(b: number, rand: () => number): void {
  const density = inside(b, [16, 31], [40, 56]) ? 0.24 : inside(b, [6, 16], [34, 40], [56, 60]) ? 0.22 : 0.13;
  for (let step = 0; step < 32; step++) {
    if (rand() > density) continue;
    const t = at(b, step / 2);
    const pan = rand() * 1.6 - 0.8;
    const repeats = rand() < 0.22 ? 3 + Math.floor(rand() * 5) : 1;
    const pick = rand();
    const voice = pick < 0.5 ? kit.tick : pick < 0.62 ? kit.rim : blips[Math.floor(rand() * blips.length)];
    const gain = (voice === kit.tick ? 0.5 : 0.24) * (0.5 + rand() * 0.5);
    const speed = 0.7 + rand() * 0.9;
    for (let r = 0; r < repeats; r++) {
      bus.drums.hit(voice, t + (r * STEP) / 4, gain * (1 - r / (repeats + 1)), pan, speed * (1 + r * 0.06));
    }
    bus.space.hit(voice, t, gain * 0.5, -pan, speed);
  }
}

/** Cuts up the finished drum bus: stutters, reverses, tape stops and bit crushing. */
function editDrums(): void {
  const rand = rng(9);
  const { l, r } = bus.drums;
  const copy = (time: number, length: number) => {
    const [from, n] = [seconds(time), seconds(length)];
    return [l, r].map((c) => Float32Array.from({ length: n }, (_, i) => c[(from + i) % N]));
  };
  const write = (time: number, length: number, f: (i: number, c: number) => number) => {
    const [from, n] = [seconds(time), seconds(length)];
    const fade = seconds(0.0015);
    const values = [l, r].map((_, c) => Float32Array.from({ length: n }, (_v, i) => f(i, c)));
    [l, r].forEach((channel, c) => {
      for (let i = 0; i < n; i++) {
        const j = (from + i) % N;
        const k = Math.min(1, i / fade, (n - 1 - i) / fade);
        channel[j] += (values[c][i] - channel[j]) * k;
      }
    });
  };
  const stutter = (time: number, length: number, slice: number, rise = 0) => {
    const src = copy(time, slice);
    const n = src[0].length;
    write(time, length, (i, c) => {
      const turn = Math.floor(i / n);
      const p = Math.min(n - 1, ((i % n) * (1 + turn * rise)) % n);
      return src[c][p | 0] * (1 - 0.04 * turn) * Math.min(1, (n - (i % n)) / 40);
    });
  };
  const reverse = (time: number, length: number) => {
    const src = copy(time, length);
    write(time, length, (i, c) => src[c][src[c].length - 1 - i]);
  };
  const tapeStop = (time: number, length: number) => {
    const src = copy(time, length);
    const n = src[0].length;
    write(time, length, (i, c) => src[c][Math.min(n - 1, (n * 0.55 * (1 - (1 - i / n) ** 2)) | 0)] * (1 - i / n) ** 0.4);
  };
  const crush = (time: number, length: number, hold: number) => {
    const src = copy(time, length);
    write(time, length, (i, c) => Math.round(src[c][i - (i % hold)] * 9) / 9);
  };

  // On every picture glitch
  line.GLITCHES.forEach(([bar, strength], i) => {
    if (bar < 15 || !pattern(Math.floor(bar))) return;
    const t = bar * BAR;
    if (i % 3 === 0) stutter(t, STEP * 3, STEP / 2, 0.06 * strength);
    else if (i % 3 === 1) crush(t, STEP * 4, 14);
    else stutter(t, STEP * 2, STEP / 3, 0.1);
  });
  // And improvised through the busy sections, never on the downbeat
  for (let b = 16; b < 56; b++) {
    if (!inside(b, [17, 31], [40, 56])) continue;
    if (rand() < 0.6) {
      const step = [6, 10, 13, 14][Math.floor(rand() * 4)];
      const kind = rand();
      if (kind < 0.45) stutter(at(b, step), STEP * 2, STEP / [2, 3, 4][Math.floor(rand() * 3)], rand() * 0.12);
      else if (kind < 0.7) reverse(at(b, step), STEP * 2);
      else crush(at(b, step), STEP * 2, 8 + Math.floor(rand() * 20));
    }
    if (b % 8 === 7) stutter(at(b, 12), STEP * 4, STEP / 2, 0.09);
  }
  tapeStop(at(30, 8), STEP * 8);
  tapeStop(at(55, 12), STEP * 4);
}

// ---------------------------------------------------------------- harmony

/** Two bars each, eight bars round. F minor. */
const ROOTS = [29, 29, 25, 27];
const CHORDS = [[53, 56, 60, 63, 67], [53, 56, 60, 65, 68], [49, 53, 56, 60, 63], [51, 55, 58, 62, 65]];
const chordIndex = (b: number): number => Math.floor(b / 2) % 4;

/** Bass riffs: 16 steps, a number is semitones above the root, a dot holds, x is silence. */
const RIFFS = [
  '0 . . . x . 0 . . 12 x . 0 . 3 .',
  '0 . . x 0 . x 0 . . 10 . x . 7 5',
  '0 . x 0 . . 12 . x . 0 . . x 3 .',
  '0 x 0 . . x 0 0 x 15 . 12 . 10 7 x',
].map((r) => r.split(' '));

function bass(): void {
  const { bass: out } = bus;
  const body = [new Filter(), new Filter()];
  const formant = [new Filter(), new Filter()];
  const phases = [0, 0.31, 0.62, 0.17, 0.77];
  const detune = [1, 1.0072, 0.9931, 1.0131, 0.9884];
  let sub = 0;
  let freq = midi(ROOTS[0]);
  let amp = 0;
  let mod = 0;
  const level = (b: number) =>
    inside(b, [16, 31], [40, 55.75]) ? 1 : inside(b, [55.75, 60]) ? 0.62 : inside(b, [10, 15.5], [34, 38]) ? 0.5 : 0;

  let on = 0;
  for (let i = 0; i < N; i++) {
    const b = barAt(i);
    if (i % 64 === 0) on = level(b);
    const step = Math.floor((b % 1) * 16);
    const riff = RIFFS[Math.floor(b) % 4];
    let held = step;
    while (held > 0 && riff[held] === '.') held--;
    const rest = riff[held] === 'x' || on === 0;
    const sparse = !inside(b, [16, 31], [40, 56]);
    const note = ROOTS[chordIndex(b)] + (sparse || rest ? 0 : Number(riff[held]));
    freq += (midi(note) - freq) * 0.004;
    const gate = sparse ? on : rest ? 0 : on;
    amp += (gate - amp) * (gate > amp ? 0.006 : 0.0025);

    sub = (sub + freq / RATE) % 1;
    let [left, right] = [0, 0];
    for (let k = 0; k < 5; k++) {
      const dt = (2 * freq * detune[k]) / RATE;
      phases[k] = (phases[k] + dt) % 1;
      const v = saw(phases[k], dt);
      left += v * (k % 2 ? 0.55 : 1);
      right += v * (k % 2 ? 1 : 0.55);
    }
    // The growl changes gear each bar: straight, triplet, fast
    const hard = inside(b, [40, 56]);
    const speed = [2, 3, 4, 6, 8, 3][(Math.floor(b * 2) * 5) % 6] * (hard ? 1.5 : 1);
    const wobble = 0.5 - 0.5 * Math.cos(TAU * ((b * 4) % 1) * speed * 0.5);
    mod += (wobble - mod) * 0.004;
    const open = sparse ? 160 + 260 * mod : (hard ? 260 : 200) + (hard ? 2900 : 1900) * mod ** 2;
    const voices = [left, right].map((x, c) => {
      const dirty = Math.tanh(x * (hard ? 1.5 : 1.05));
      const low = body[c].step(dirty, open, 1.7).low;
      const talk = formant[c].step(low, 480 + 1500 * mod, 5).band;
      return Math.tanh((low * 0.8 + talk * (hard ? 0.85 : 0.5)) * 1.5);
    });
    const centre = Math.tanh(Math.sin(TAU * sub) * 1.4) * 0.5;
    const g = amp * duck[i];
    out.l[i] += (centre + voices[0] * 0.46) * g;
    out.r[i] += (centre + voices[1] * 0.46) * g;
  }
}

/** Wide, slow chords: present at the loop point, under everything, and alone in orbit. */
function pads(): void {
  const { music, space } = bus;
  const level = (b: number) =>
    0.16 + 0.5 * (1 - phase(6, 12, b)) + 0.72 * pulse(31, 32.5, 38.5, 40, b) + 0.5 * phase(57, 61, b) + 0.12 * pulse(16, 17, 55, 56, b);
  const filters = [new Filter(), new Filter()];
  const voices = Array.from({ length: 10 }, (_, k) => ({ p: k * 0.137 % 1, f: midi(CHORDS[0][k % 5]), tune: 1 + (k < 5 ? -1 : 1) * (0.0025 + k * 0.0004) }));
  // One warm-up lap over the last two seconds puts the glides where the loop point needs them.
  let [gain, sweep] = [0, 500];
  let target = CHORDS[0].map(midi);
  for (let n = -RATE * 2; n < N; n++) {
    const i = (n + N) % N;
    if (n % 64 === 0) {
      const b = barAt(i);
      target = CHORDS[chordIndex(b)].map(midi);
      gain = level(b);
      sweep = 420 + 900 * pulse(32, 36, 38, 40, b) + 2600 * pulse(12, 15.6, 15.7, 15.9, b) + 160 * Math.sin((TAU * b) / 8);
    }
    const mix = [0, 0];
    voices.forEach((v, k) => {
      v.f += (target[k % 5] - v.f) * 0.00012;
      const dt = (v.f * v.tune) / RATE;
      v.p = (v.p + dt) % 1;
      mix[k < 5 ? 0 : 1] += saw(v.p, dt);
    });
    if (n < 0) {
      mix.forEach((x, c) => filters[c].step(x, 500));
      continue;
    }
    const g = gain * 0.075 * (0.45 + 0.55 * duck[i]);
    const [x, y] = mix.map((v, c) => filters[c].step(v, sweep, 0.8).low * g);
    music.l[i] += x;
    music.r[i] += y;
    space.l[i] += x * 0.8;
    space.r[i] += y * 0.8;
  }
}

/** Glass bells with echoes: orbit, hyperspace, and a last few as the ship lands. */
function bells(): void {
  const dry = new Loop(N);
  const rand = rng(44);
  const bell = (note: number) => {
    const f = midi(note);
    return sound(0.55, (t) => Math.sin(TAU * f * t + 2.2 * Math.exp(-t / 0.05) * Math.sin(TAU * f * 3.01 * t)) * Math.exp(-t / 0.13) * Math.min(1, t / 0.002));
  };
  const voices = new Map<number, Float32Array>();
  const figure = [0, 2, 4, 1, 3, 4, 2, 3];
  for (let b = 0; b < BARS; b++) {
    const level = inside(b, [32, 40]) ? 0.2 : inside(b, [41, 46]) ? 0.13 : inside(b, [2, 8], [20, 24], [60, 63]) ? 0.09 : 0;
    if (!level) continue;
    const every = inside(b, [32, 46]) ? 2 : 4;
    for (let step = 0; step < 16; step += every) {
      if (rand() < 0.22) continue;
      const note = CHORDS[chordIndex(b)][figure[(step / 2 + b) % 8]] + (rand() < 0.3 ? 24 : 12);
      if (!voices.has(note)) voices.set(note, bell(note));
      dry.hit(voices.get(note)!, at(b, step), level * (0.6 + 0.4 * rand()), rand() - 0.5);
    }
  }
  bus.music.add(dry);
  const echo = pingPong(dry, STEP * 3, 0.52);
  bus.music.add(echo, 0.6);
  bus.space.add(echo, 0.5);
}

// ---------------------------------------------------------------- picture

/** Sounds that belong to what is on screen, all driven by the film's own curves. */
function machinery(): void {
  const { fx, space } = bus;
  const white = [noise(70), noise(71)];
  const rumble = [new Filter(), new Filter()];
  const hiss = [new Filter(), new Filter()];
  const sweep = [new Filter(), new Filter()];
  let whine = 0;
  const speedOf = (f: (b: number) => number, b: number) => Math.min(1, Math.abs(f(b + 0.02) - f(b - 0.02)) * 12);
  let [servo, thrust, riser, wind] = [0, 0, 0, 0];
  let servoPitch = 200;
  for (let i = 0; i < N; i++) {
    if (i % 64 === 0) {
      const b = barAt(i);
      thrust = line.throttle(b);
      servo = Math.max(speedOf(line.wing, b), speedOf(line.gear, b), speedOf(line.ramp, b));
      servoPitch = 150 + 130 * line.wing(b) + 90 * line.gear(b) + 60 * line.ramp(b);
      riser = Math.max(phase(12, 15.7, b) * (b < 15.75 ? 1 : 0), phase(37.5, 39.75, b) * (b < 39.8 ? 1 : 0));
      wind = Math.max(line.plasma(b), line.whiteout(b) * 0.9, line.stretch(b) * 0.6, pulse(39, 39.5, 39.55, 39.9, b));
    }
    whine = (whine + servoPitch / RATE) % 1;
    const motor = (saw(whine, servoPitch / RATE) * 0.4 + Math.sin(TAU * whine * 3)) * servo * 0.026;
    for (const c of [0, 1] as const) {
      const w = white[c]();
      const engine = rumble[c].step(w, 70 + 260 * thrust, 0.9).low * thrust * 0.3;
      const rise = riser ? hiss[c].step(w, 500 + 8500 * riser * riser, 1.6).band * riser * riser * 0.24 : 0;
      const roar = wind ? sweep[c].step(w, 260 + 2300 * wind, 0.8).band * wind * 0.3 : 0;
      const v = engine + rise + roar + motor;
      (c ? fx.r : fx.l)[i] += v;
      (c ? space.r : space.l)[i] += (rise + roar + motor) * 0.25;
    }
  }

  const boom = sound(2.4, (t) => Math.tanh(2 * Math.sin(TAU * (34 * t + 5 * (1 - Math.exp(-t / 0.16))))) * Math.exp(-t / 0.7) * Math.min(1, t / 0.002));
  const crashNoise = noise(80);
  const crashFilter = new Filter();
  const crash = sound(2.6, (t) => crashFilter.step(crashNoise(), 1800 + 5000 * Math.exp(-t / 0.4), 0.6).high * Math.exp(-t / 0.55));
  const clunkNoise = noise(81);
  const clunk = sound(0.3, (t) => Math.sin(TAU * (74 * t + 0.6 * (1 - Math.exp(-t / 0.01)))) * Math.exp(-t / 0.07) + clunkNoise() * Math.exp(-t / 0.008) * 0.4);
  const zap = sound(1.1, (t) => Math.sin(TAU * (2600 * 0.09 * (1 - Math.exp(-t / 0.09)) + 38 * t)) * Math.exp(-t / 0.35));

  for (const [bar, gain] of [[CUE.drop1, 1], [24, 0.5], [CUE.cloudUp, 0.65], [CUE.drop2, 1], [CUE.jump, 0.9], [CUE.exit, 0.9], [CUE.cloudDown, 0.75]] as const) {
    fx.hit(boom, at(bar), 0.5 * gain);
    fx.hit(crash, at(bar), 0.2 * gain);
    space.hit(crash, at(bar), 0.16 * gain);
  }
  fx.hit(zap, at(CUE.jump), 0.35);
  fx.hit(zap, at(CUE.exit), 0.25, 0, 0.7);
  // Reversed swells into the big changes
  const swell = Float32Array.from(crash).reverse();
  for (const bar of [CUE.drop1, CUE.cloudUp, CUE.jump, CUE.exit, CUE.cloudDown]) {
    fx.hit(swell, at(bar) - swell.length / RATE / 1.4, 0.16, 0, 1.4);
  }
  for (const [bar, gain] of [[5.5, 0.4], [11.25, 0.45], [14.75, 0.3], [57.75, 0.3], [59.75, 0.4], [CUE.touchdown, 0.8], [CUE.touchdown + 0.09, 0.45], [63.75, 0.45]] as const) {
    fx.hit(clunk, at(bar), gain);
    space.hit(clunk, at(bar), gain * 0.35);
  }
}

// ---------------------------------------------------------------- mix

function mixdown(): Loop {
  const mix = new Loop(N);
  bus.drums.process(() => {
    // Warmth from saturation, then a lift above 3 kHz so the edits cut through
    const f = new Filter();
    return (x) => {
      const y = Math.tanh(x * 1.35) * 0.86;
      return y + f.step(y, 3200, 0.6).high * 0.75;
    };
  });
  // Nothing but the bass and kick needs the bottom octave.
  for (const b of [bus.music, bus.fx]) {
    b.process(() => {
      const f = new Filter();
      return (x) => f.step(x, b === bus.fx ? 32 : 130).high;
    });
  }
  const wet = reverb(bus.space, 1.35, 0.3).process(() => {
    const f = new Filter();
    return (x) => f.step(x, 220).high;
  });
  mix.add(bus.drums, 0.95);
  mix.add(bus.bass, 0.72);
  mix.add(bus.music, 1.15);
  mix.add(bus.fx, 0.9);
  mix.add(wet, 0.42);
  // A half-beat of near silence before each drop
  for (const channel of [mix.l, mix.r]) {
    for (let i = seconds(at(15.75)); i < seconds(at(16)); i++) channel[i] *= 1 - 0.86 * pulse(15.75, 15.78, 15.995, 16, barAt(i));
    for (let i = seconds(at(39.8)); i < seconds(at(40)); i++) channel[i] *= 1 - 0.86 * pulse(39.8, 39.83, 39.995, 40, barAt(i));
  }
  return mix;
}

function toWav(mix: Loop, pad: number): Buffer {
  const lead = seconds(pad);
  const frames = N + lead * 2;
  const wav = Buffer.alloc(44 + frames * 8);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + frames * 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(3, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 8, 28);
  wav.writeUInt16LE(8, 32);
  wav.writeUInt16LE(32, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(frames * 8, 40);
  const body = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    const j = (i - lead + N) % N;
    body[i * 2] = mix.l[j];
    body[i * 2 + 1] = mix.r[j];
  }
  Buffer.from(body.buffer).copy(wav, 44);
  return wav;
}

function loudness(file: string): { lufs: number; peak: number } {
  const log = execFileSync('sh', ['-c', 'ffmpeg -hide_banner -nostats -i "$1" -af ebur128=peak=true -f null - 2>&1', 'sh', file]).toString();
  const summary = log.slice(log.lastIndexOf('Summary:'));
  return { lufs: Number(/I:\s+(-?[\d.]+)/.exec(summary)![1]), peak: Number(/Peak:\s+(-?[\d.]+)/.exec(summary)![1]) };
}

const step = (name: string, run: () => void): void => {
  const start = performance.now();
  run();
  console.log(`${name}: ${((performance.now() - start) / 1000).toFixed(1)} s`);
};

step('drums', drums);
step('edits', editDrums);
step('bass', bass);
step('pads', pads);
step('bells', bells);
step('machinery', machinery);
let mix!: Loop;
step('mix', () => (mix = mixdown()));

const work = mkdtempSync(join(tmpdir(), 'shuttle-audio-'));
const wav = join(work, 'mix.wav');
writeFileSync(wav, toWav(mix, 0));
const gain = db(TARGET_LUFS - loudness(wav).lufs + 0.6);
for (const channel of [mix.l, mix.r]) for (let i = 0; i < N; i++) channel[i] *= gain;
step('limiter', () => limit(mix, db(CEILING_DB)));
writeFileSync(wav, toWav(mix, AUDIO_PAD));
mkdirSync('public', { recursive: true });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-c:a', AAC, '-b:a', '224k', '-movflags', '+faststart', 'public/soundtrack.m4a']);
const seam = Math.max(Math.abs(mix.l[0] - mix.l[N - 1]), Math.abs(mix.r[0] - mix.r[N - 1]));
console.log({ ...loudness('public/soundtrack.m4a'), seamStep: Number(seam.toFixed(4)) });
if (process.env.KEEP_WAV) writeFileSync(process.env.KEEP_WAV, toWav(mix, 0));
rmSync(work, { recursive: true });
