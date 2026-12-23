import { Euler, Quaternion, Vector3 } from 'three';
import { TAU, clamp, clamp01, path, smoother, type PathKey, type Vec3 } from './math.ts';
import { LANDED_H } from './spec.ts';
import { BAR, CUE, stunt, zoneAt } from './timeline.ts';

/** Keys are [bar, x, y, z]. The nose points along +x. The pad surface is y = 0 at the origin. */
const OUTBOUND: readonly PathKey[] = [
  [CUE.lift, 0, LANDED_H, 0],
  [9.25, 0, 8, 0],
  [11.5, 0, 33, 0],
  [14, 26, 46, 0],
  [15.5, 95, 58, 0],
  [17, 380, 16, -10],
  [19, 940, -72, -62],
  [21, 1570, -100, 92],
  [23, 2220, -58, -64],
  [25, 2880, -92, -124],
  [27, 3540, -36, 62],
  [29, 4170, 170, 36],
  [31, 4730, 700, 0],
  [32.5, 5080, 1230, 0],
];

const INBOUND: readonly PathKey[] = [
  [51.5, -2520, 1330, -30],
  [53, -2060, 640, -40],
  [55, -1290, 190, 62],
  [57, -540, 96, -18],
  [58.5, -150, 62, 0],
  [59.75, -18, 40, 0],
  [60.75, 0, 16, 0],
  [CUE.touchdown, 0, LANDED_H, 0],
];

/** The shipyard ring sits at the origin of the orbit zone, its axis along x. */
const ORBIT_OUT: readonly PathKey[] = [
  [31.5, -1700, -520, 70],
  [34, -960, -50, 30],
  [37.5, -400, 0, 0],
  [CUE.ring, 0, 0, 0],
  [41, 420, 22, 0],
  [41.5, 640, 34, 0],
];

const ORBIT_IN: readonly PathKey[] = [
  [45.75, -7600, 1720, 0],
  [47, -5900, 1130, 0],
  [49, -4700, 640, 40],
  [52.25, -3000, -60, 0],
];

const outbound = path(OUTBOUND);
const inbound = path(INBOUND);
const orbitOut = path(ORBIT_OUT);
const orbitIn = path(ORBIT_IN);

function hyperspace(b: number): Vec3 {
  const u = b - CUE.jump;
  return [u * 40, 1.6 * Math.sin(u * 1.9), 2.4 * Math.sin(u * 1.3)];
}

/** Ship position in the coordinates of the zone that is showing at bar `zoneBar`. */
export function positionAt(b: number, zoneBar = b): Vec3 {
  const late = zoneBar >= CUE.exit;
  switch (zoneAt(zoneBar)) {
    case 'hyper':
      return hyperspace(b);
    case 'orbit':
      return late ? orbitIn(b) : orbitOut(b);
    case 'city':
      return late ? inbound(b) : outbound(b);
  }
}

export interface Pose {
  pos: Vector3;
  quat: Quaternion;
  /** Heading and climb only, without bank. Cameras ride on this so the horizon stays readable. */
  level: Quaternion;
  speed: number;
}

const STEP = 0.25;

function headingAt(b: number, zoneBar: number): { yaw: number; pitch: number; speed: number } {
  const a = positionAt(b - STEP, zoneBar);
  const c = positionAt(b + STEP, zoneBar);
  const [vx, vy, vz] = [0, 1, 2].map((i) => (c[i] - a[i]) / (2 * STEP * BAR));
  const ground = Math.hypot(vx, vz);
  // Hovering says nothing about heading, so the nose stays level and forward until the ship moves off.
  const flying = smoother((ground - 4) / 60);
  return {
    yaw: Math.atan2(-vz, vx) * flying,
    pitch: clamp(Math.atan2(vy, ground || 1), -0.75, 0.85) * flying,
    speed: Math.hypot(vx, vy, vz),
  };
}

export function poseAt(b: number): Pose {
  const { yaw, pitch, speed } = headingAt(b, b);
  const turn = headingAt(b + 0.3, b).yaw - headingAt(b - 0.3, b).yaw;
  const bank = clamp(-turn * 2.4, -0.85, 0.85) + (stunt(b) % TAU);
  const pos = new Vector3(...positionAt(b));
  const float = clamp01((pos.y - LANDED_H) / 20);
  pos.y += 0.25 * float * Math.sin(b * TAU * 0.5);
  return {
    pos,
    quat: new Quaternion().setFromEuler(new Euler(bank, yaw, pitch, 'YZX')),
    level: new Quaternion().setFromEuler(new Euler(0, yaw, pitch * 0.6, 'YZX')),
    speed,
  };
}
