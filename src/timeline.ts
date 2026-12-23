import { D2R, clamp01, lerp, pulse, track } from './math.ts';

/** The shared clock. Picture, soundtrack and film capture all read these numbers. Times are in bars. */
export const LOOP = 90;
export const BARS = 64;
export const BAR = LOOP / BARS;
export const BEAT = BAR / 4;
export const BPM = 60 / BEAT;

export type Zone = 'city' | 'orbit' | 'hyper';

/** Each swap is hidden: inside cloud at 32 and 52, inside a white flash at the jump. */
export const CUE = {
  lift: 8,
  drop1: 16,
  cloudUp: 32,
  ring: 39.5,
  drop2: 40,
  jump: 41.25,
  exit: 46,
  cloudDown: 52,
  touchdown: 61.75,
} as const;

export function zoneAt(b: number): Zone {
  if (b >= CUE.jump && b < CUE.exit) return 'hyper';
  if (b >= CUE.cloudUp && b < CUE.cloudDown) return 'orbit';
  return 'city';
}

/** Machine channels: wing, gear and ramp are 1 when landed. */
export const wing = track([0, 1], [11.75, 1], [14.75, 0], [56.5, 0], [59.25, 1]);
export const gear = track([0, 1], [9.5, 1], [11.25, 0], [57.75, 0], [59.75, 1]);
export const ramp = track([0, 1], [3.25, 1], [5.5, 0], [62, 0], [63.75, 1]);
export const throttle = track(
  [0, 0], [5.5, 0], [8, 0.35], [14, 0.4], [16.25, 1], [30, 1], [33.5, 0.45], [39, 0.55], [41, 1.25],
  [45, 1.1], [47.5, 0.5], [51, 0.35], [53, 0.7], [57, 0.45], [61.5, 0.3], [62.5, 0],
);

/** Extra roll on top of banking, in radians. */
export const stunt = (b: number): number =>
  D2R * (track([25.5, 0], [27.25, 360])(b) + track([43, 0], [45.25, -360])(b));

export const cut = (b: number): number =>
  Math.max(pulse(1.75, 2.75, 5, 6, b), pulse(11.6, 12.1, 14.4, 14.9, b));
export const xray = (b: number): number => pulse(33.75, 34.5, 37, 37.75, b);
export const whiteout = (b: number): number =>
  Math.max(pulse(31, 31.95, 32.05, 32.9, b), pulse(51.2, 51.95, 52.05, 52.7, b));
export const flash = (b: number): number =>
  Math.max(decay(b, CUE.jump, 0.7), decay(b, CUE.exit, 0.7), 0.35 * decay(b, CUE.drop1, 0.4));
export const stretch = (b: number): number =>
  Math.max(pulse(40.4, CUE.jump, CUE.jump, 41.3, b), decay(b, CUE.exit, 1.2));
export const plasma = (b: number): number => pulse(48, 49.75, 51, 52, b);

/** Image glitches land on the same hits as the edits in the drums. */
export const GLITCHES: readonly (readonly [bar: number, strength: number])[] = [
  [15.75, 0.7], [16, 1], [19.75, 0.5], [20, 0.4], [23.75, 0.6], [24, 0.6], [27.75, 0.5], [31, 0.4], [34, 0.5],
  [37.75, 0.4], [39.75, 0.8], [40, 1], [41.25, 1], [43.75, 0.6], [46, 0.9], [47.75, 0.5], [51, 0.5], [55.75, 0.4],
];
export const glitch = (b: number): number =>
  GLITCHES.reduce((most, [at, k]) => Math.max(most, k * decay(b, at, 0.22)), 0);

export const shake = track(
  [7, 0], [8.5, 0.05], [12, 0.02], [15.5, 0.03], [16.5, 0.22], [30, 0.25], [33, 0], [40, 0], [41, 0.3], [45, 0.16],
  [47, 0.02], [49.5, 0.35], [52, 0.35], [54, 0.08], [60, 0.02], [61.6, 0.03], [62.5, 0],
);

/** 1 on the beat, falling away before the next. */
export const beatPulse = (b: number): number => Math.exp(-3.5 * ((b * 4) % 1));

/** Light level of beat-reactive signs: gentle on the pad, strong in the drops. */
export const energy = track(
  [0, 0.15], [8, 0.3], [15.5, 0.5], [16, 1], [31, 1], [33, 0.25], [39, 0.4], [40, 1], [55, 1], [58, 0.4], [63, 0.15],
);

function decay(b: number, at: number, length: number): number {
  return b < at ? 0 : clamp01(lerp(1, 0, (b - at) / length)) ** 2;
}
