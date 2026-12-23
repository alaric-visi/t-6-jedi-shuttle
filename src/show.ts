import { mod } from './math.ts';
import { cameraAt, type Camera } from './cameras.ts';
import { poseAt, type Pose } from './flight.ts';
import { shuttleConfig, type ShuttleConfig } from './spec.ts';
import * as line from './timeline.ts';

export interface Show {
  /** Loop time in seconds and in bars. */
  t: number;
  b: number;
  zone: line.Zone;
  ship: Pose;
  machine: ShuttleConfig;
  cam: Camera;
  fx: {
    cut: number;
    xray: number;
    whiteout: number;
    flash: number;
    stretch: number;
    plasma: number;
    glitch: number;
    /** Beat-reactive light level, 0..1. */
    beat: number;
  };
}

/** The whole film: everything visible at time `t`, computed from nothing but `t`. */
export function showAt(time: number, zoom = 1): Show {
  const t = mod(time, line.LOOP);
  const b = t / line.BAR;
  const ship = poseAt(b);
  const cam = cameraAt(b, ship, zoom);
  const amp = line.shake(b);
  cam.eye.x += amp * wobble(t, 0);
  cam.eye.y += amp * wobble(t, 1);
  cam.eye.z += amp * wobble(t, 2);
  return {
    t,
    b,
    zone: line.zoneAt(b),
    ship,
    machine: shuttleConfig({
      wing: line.wing(b),
      gear: line.gear(b),
      ramp: line.ramp(b),
      throttle: line.throttle(b),
    }),
    cam,
    fx: {
      cut: line.cut(b),
      xray: line.xray(b),
      whiteout: line.whiteout(b),
      flash: line.flash(b),
      stretch: line.stretch(b),
      plasma: line.plasma(b),
      glitch: line.glitch(b),
      beat: line.energy(b) * line.beatPulse(b),
    },
  };
}

const wobble = (t: number, axis: number): number =>
  Math.sin(t * 31 + axis * 2.1) * 0.5 + Math.sin(t * 47 + axis * 4.7) * 0.3 + Math.sin(t * 11.3 + axis) * 0.6;
