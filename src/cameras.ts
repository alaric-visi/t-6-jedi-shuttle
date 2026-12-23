import { Quaternion, Vector3 } from 'three';
import { D2R, lerp, mod, phase, type Vec3 } from './math.ts';
import { RING, stationX } from './spec.ts';
import { BARS, wing } from './timeline.ts';
import { poseAt, type Pose } from './flight.ts';

export interface Camera {
  eye: Vector3;
  target: Vector3;
  fov: number;
  roll: number;
}

interface Shot {
  /** First bar. Each shot runs until the next one starts; the last runs through the loop point. */
  from: number;
  /** Bars spent easing from the previous shot. 0 is a cut. */
  ease?: number;
  view: (b: number, ship: Pose, zoom: number) => Camera;
}

interface Orbit {
  /** Degrees round the ship: 0 looks at the nose, 90 at the right side, 180 at the engines. */
  az: number;
  el: number;
  d: number;
  at?: Vec3;
  fov?: number;
  roll?: number;
}

const inShip = (ship: Pose, p: Vec3): Vector3 => new Vector3(...p).applyQuaternion(ship.level).add(ship.pos);

/** A camera on a sphere around the ship. */
const orbit =
  (f: (u: number) => Orbit, from: number): Shot['view'] =>
  (b, ship, zoom) => {
    const { az, el, d, at = [0, 0, 0], fov = 30, roll = 0 } = f(b - from);
    const target = inShip(ship, at);
    const eye = new Vector3(
      Math.cos(el * D2R) * Math.cos(az * D2R),
      Math.sin(el * D2R),
      Math.cos(el * D2R) * Math.sin(az * D2R),
    )
      .multiplyScalar(d * zoom)
      .applyQuaternion(ship.level)
      .add(target);
    return { eye, target, fov, roll: roll * D2R };
  };

/** A camera that stays put while the ship goes past. */
const flyby =
  (eye: Vec3, fov: number): Shot['view'] =>
  (_b, ship) => ({ eye: new Vector3(...eye), target: ship.pos.clone(), fov, roll: 0 });

/** Follows where the ship was a moment ago, so turns swing it across the frame. */
const chase =
  (lag: number, back: number, up: number, fov: number): Shot['view'] =>
  (b, ship, zoom) => {
    const past = poseAt(b - lag);
    const eye = new Vector3(-back * zoom, up * zoom, 0).applyQuaternion(past.level).add(ship.pos);
    return { eye, target: inShip(ship, [14, 1, 0]), fov, roll: 0 };
  };

const drive: Vec3 = [stationX(RING.s0), 0.9, 0];

const shot = (from: number, view: (from: number) => Shot['view'], ease = 0): Shot => ({ from, ease, view: view(from) });

const SHOTS: readonly Shot[] = [
  // Pad
  shot(2, (f) => orbit((u) => ({ az: 128 - 5 * u, el: 46, d: 40 - 2 * u, at: [2, 0, 0] }), f), 1.25),
  shot(5.25, (f) => orbit((u) => ({ az: 205 - 9 * u, el: 5, d: 34 - 1.5 * u, at: [-8, -0.4, 0], fov: 34 }), f)),
  shot(8, () => flyby([27, 1.5, 17], 42)),
  shot(9.75, (f) => orbit((u) => ({ az: 62 + 8 * u, el: -12, d: 34, at: [3, -1, 0], fov: 34 }), f)),
  // Turns with the wing, looking into the gap beside the bearing where the ring gear shows
  shot(11.75, (f) => orbit((u) => ({ az: -58 - 7 * u, el: 4 + 66 * wing(f + u), d: 10.5, at: drive, fov: 32 }), f)),
  shot(14.4, (f) => orbit((u) => ({ az: 196 - 12 * u, el: 9 + 3 * u, d: 62 - 6 * u, fov: 44 }), f)),
  // City
  shot(16, () => chase(0.3, 44, 9, 62)),
  shot(18, () => flyby([1000, -72, -118], 44)),
  shot(19.75, (f) => orbit((u) => ({ az: -152 - 6 * u, el: 12, d: 32, at: [6, 0, 0], fov: 60, roll: 8 }), f)),
  shot(22, (f) => orbit((u) => ({ az: -24 - 14 * u, el: 7, d: 46, fov: 46, roll: -6 }), f)),
  shot(24, () => chase(0.35, 52, 14, 66)),
  shot(26, (f) => orbit((u) => ({ az: -76 - 30 * u, el: 12, d: 54, fov: 48 }), f)),
  shot(28, (f) => orbit((u) => ({ az: -160 + 7 * u, el: -7 + 3 * u, d: 50 + 5 * u, fov: 54 }), f)),
  // Orbit
  shot(32, (f) => orbit((u) => ({ az: -152 + 9 * u, el: 16 - 2 * u, d: 74 - 6 * u, fov: 44 }), f)),
  shot(34, (f) => orbit((u) => ({ az: -128 + 20 * u, el: 14 + 3 * u, d: 46 - 3 * u, fov: 34 }), f)),
  shot(37.5, () => chase(0.3, 58, 13, 52), 1.5),
  shot(39.25, (f) => orbit((u) => ({ az: 28 - 10 * u, el: 6, d: 48, fov: 50 }), f)),
  shot(40.4, () => chase(0.15, 46, 7, 58)),
  // Hyperspace
  shot(41.25, (f) => orbit((u) => ({ az: 180 - 8 * u, el: 9, d: 52 - 5 * u, fov: 62 }), f)),
  shot(43, (f) => orbit((u) => ({ az: 122 - 34 * u, el: 10 - 4 * u, d: 42, fov: 50 }), f), 0.75),
  // Return
  shot(46, (f) => orbit((u) => ({ az: 190 - 4 * u, el: 14, d: 54, fov: 50 }), f)),
  shot(48, (f) => orbit((u) => ({ az: -40 + 7 * u, el: 9, d: 50 - 3 * u, fov: 40 }), f)),
  shot(50, (f) => orbit((u) => ({ az: 142 + 8 * u, el: 15, d: 56 - 4 * u, fov: 56 }), f)),
  shot(52, (f) => orbit((u) => ({ az: -164 - 4 * u, el: 17, d: 60, fov: 56 }), f)),
  shot(54, (f) => orbit((u) => ({ az: -46 + 12 * u, el: 8, d: 52, fov: 46 }), f)),
  shot(56.25, (f) => orbit((u) => ({ az: -150 + 14 * u, el: 13, d: 58, fov: 40 }), f)),
  shot(58.75, () => flyby([34, 5, 26], 44)),
  shot(60.5, (f) => orbit((u) => ({ az: 38 + 4.5 * u, el: 9 + 1.6 * u, d: 66 - 1.2 * u, at: [0, -0.4, 0] }), f), 1),
];

/** Moves between two shots by swinging around the subject. A straight line would cut close past the ship. */
function blend(a: Camera, b: Camera, k: number): Camera {
  const target = a.target.clone().lerp(b.target, k);
  const [from, to] = [a.eye.clone().sub(a.target), b.eye.clone().sub(b.target)];
  const distance = lerp(from.length(), to.length(), k);
  const swing = new Quaternion().setFromUnitVectors(from.clone().normalize(), to.normalize());
  const eye = from.applyQuaternion(new Quaternion().slerp(swing, k)).setLength(distance).add(target);
  return {
    eye,
    target,
    fov: lerp(a.fov, b.fov, k),
    roll: lerp(a.roll, b.roll, k),
  };
}

/** `zoom` pulls orbiting cameras back on narrow screens. */
export function cameraAt(b: number, ship: Pose, zoom = 1): Camera {
  let i = SHOTS.length - 1;
  while (i >= 0 && SHOTS[i].from > b) i--;
  // Before the first shot, the closing shot is still running, which is what makes the loop seamless.
  const index = mod(i, SHOTS.length);
  const now = i < 0 ? b + BARS : b;
  const current = SHOTS[index].view(now, ship, zoom);
  const { from, ease = 0 } = SHOTS[index];
  if (!ease || now - from >= ease) return current;
  const previous = SHOTS[mod(index - 1, SHOTS.length)];
  const local = previous.from > now ? now + BARS : now;
  return blend(previous.view(local, ship, zoom), current, phase(0, ease, now - from));
}
