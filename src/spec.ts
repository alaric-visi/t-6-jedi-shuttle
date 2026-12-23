import { D2R, clamp01 } from './math.ts';

export const SHIP = {
  length: 22.8,
  span: 33,
  engW: 11.1,
  rootT: 1.6,
  tipT: 0.65,
  hullR: 1.85,
} as const;

export const ST = {
  cockpit: [0, 4] as const,
  collar: [4.2, 5.7] as const,
  shell: [4.2, 18.7] as const,
  engine: [19, 22.8] as const,
  keel: [3.4, 19.6] as const,
};

const ringM = 0.025;
const ringZ = 132;
const ringRp = (ringM * ringZ) / 2;

export const RING = {
  m: ringM,
  z: ringZ,
  s0: 4.3,
  face: 0.3,
  rOut: 1.75,
  rp: ringRp,
} as const;

const pinZ = 12;
const pinRp = (ringM * pinZ) / 2;

export const PIN = {
  z: pinZ,
  rp: pinRp,
  c: ringRp - pinRp,
  ratio: ringZ / pinZ,
} as const;

export const SHELL = { rOut: SHIP.hullR, rIn: 1.7 } as const;

export const CABIN = {
  r: 1.6,
  neckR: 1.25,
  neck: [3.95, 4.85] as const,
  floor: -0.95,
} as const;

const wingTe = 20.8;
const wingRIn = 2.35;
const wingNotchR = 6.3;
const wingNotchS = 18.6;
const wingFlatR = 13.4;

export type StationRadius = readonly [number, number];

export const WING = {
  te: wingTe,
  rIn: wingRIn,
  notchR: wingNotchR,
  notchS: wingNotchS,
  flatR: wingFlatR,
  /** Leading edge, root to tip. */
  outline: [
    [1.2, 2.35],
    [1.25, 2.8],
    [2.49, 5.18],
    [3.74, 7.25],
    [4.98, 9.32],
    [6.23, 10.79],
    [7.48, 12.31],
    [8.72, 13.29],
    [9.97, 13.95],
    [11.21, 14.4],
    [12.46, 14.85],
    [13.7, 15.45],
    [14.95, 15.85],
    [16.2, 16.15],
    [18.69, 16.37],
    [19.93, 16.46],
    [20.4, 16.5],
  ] as readonly StationRadius[],
};

/** First and last station of the wing at radius r. The trailing edge steps forward to clear the engine block. */
export function wingSpanAt(r: number): readonly [number, number] {
  const pts = WING.outline;
  const te = r < WING.notchR ? WING.notchS : WING.te;
  if (r <= pts[0][1]) return [pts[0][0], te];
  const i = pts.findIndex(([, ri]) => ri >= r);
  if (i < 0) return [pts[pts.length - 1][0], te];
  const [s0, r0] = pts[i - 1];
  const [s1, r1] = pts[i];
  return [s0 + ((s1 - s0) * (r - r0)) / (r1 - r0), te];
}

/** Half thickness of the wing: a blade at the leading edge, full depth behind it, thinning toward the tip. */
export function wingZ(s: number, r: number): number {
  const outboard = Math.max(0, (r - WING.flatR) / (SHIP.span / 2 - WING.flatR));
  const half = (SHIP.rootT + (SHIP.tipT - SHIP.rootT) * outboard) / 2;
  const edge = clamp01((s - wingSpanAt(r)[0]) / 1.5);
  return half * (0.16 + 0.84 * Math.sqrt(edge * (2 - edge)));
}

export const POD = {
  rc: 3.6,
  a: 1.4,
  b: 1.2,
  s: [5.8, 18.4] as const,
} as const;

const NOSE: readonly StationRadius[] = [
  [0, 0.35],
  [0.35, 0.85],
  [0.9, 1.22],
  [1.6, 1.45],
  [2.4, 1.58],
  [3, 1.6],
  [4, 1.6],
];

export function noseR(s: number): number {
  if (s <= 0) return NOSE[0][1];
  for (let i = 0; i < NOSE.length - 1; i++) {
    if (s <= NOSE[i + 1][0]) {
      return (
        NOSE[i][1] +
        ((NOSE[i + 1][1] - NOSE[i][1]) * (s - NOSE[i][0])) / (NOSE[i + 1][0] - NOSE[i][0])
      );
    }
  }
  return NOSE[NOSE.length - 1][1];
}

export const BELLY = {
  s: [1.4, 3.8] as const,
  hw: 0.55,
  bottom: -SHIP.hullR,
  corner: 0.25,
} as const;

export const ENG = {
  hw: SHIP.engW / 2,
  hh: SHIP.hullR,
  corner: 0.6,
  engZ: [-3.74, 0, 3.74] as const,
  engR: 1.42,
} as const;

export const GEAR = {
  stroke: 1.5,
  legs: [
    { s: 2, z: 0 },
    { s: 19.5, z: -4.2 },
    { s: 19.5, z: 4.2 },
  ] as const,
  padR: 0.42,
} as const;

export const LANDED_H = SHIP.hullR + GEAR.stroke;

const rampLen = 4;
export const RAMP = {
  len: rampLen,
  w: 2.2,
  hingeS: 15.2,
  angle: Math.asin((LANDED_H - SHIP.hullR) / rampLen) / D2R,
} as const;

export const stationX = (s: number): number => SHIP.length / 2 - s;

/** Machine channels, each 0..1. Wing, gear and ramp are 1 when landed. Throttle can pass 1 for the jump. */
export interface MachineInput {
  wing: number;
  gear: number;
  ramp: number;
  throttle: number;
}

/** Real units for the moving parts: degrees, and ship units for the gear stroke. */
export interface ShuttleConfig extends MachineInput {
  roll: number;
  pinion: number;
  stroke: number;
  rampAngle: number;
}

export function shuttleConfig(input: MachineInput): ShuttleConfig {
  const roll = 90 * input.wing;
  return {
    ...input,
    roll,
    pinion: roll * PIN.ratio,
    stroke: GEAR.stroke * input.gear,
    rampAngle: RAMP.angle * input.ramp,
  };
}
