import * as THREE from 'three';
import { D2R } from '../math.ts';
import { PIN, RING, stationX } from '../spec.ts';
import { Kit, block, extrudeX, gearShape, pipe, rod } from '../geometry.ts';
import type { ShipMaterials } from './materials.ts';

/** Motor and pinion that turn the wing's ring gear. Returns the function that sets the pinion angle in degrees. */
export function buildDrive(fixed: Kit, parent: THREE.Object3D, m: ShipMaterials): (degrees: number) => void {
  const pinion = new THREE.Group();
  pinion.position.y = PIN.c;
  parent.add(pinion);
  new Kit()
    .add(m.pinion, extrudeX(gearShape({ teeth: PIN.z, pitchR: PIN.rp, module: RING.m, bore: 0.05 }), RING.s0, RING.s0 + RING.face, 3))
    .add(m.steel, rod(0.085, 0.06, 6), { at: [stationX(RING.s0 - 0.03), 0, 0], noShadow: true })
    .build(pinion);

  const y = PIN.c;
  fixed.add(m.piston, rod(0.06, 0.9, 16), { at: [stationX(3.9), y, 0] });
  fixed.add(m.pinion, rod(0.17, 0.55, 28), { at: [stationX(3.6), y - 0.05, 0] });
  for (let i = 0; i < 7; i++) {
    fixed.add(m.pinion, rod(0.215, 0.025, 28), { at: [stationX(3.38 + i * 0.07), y - 0.05, 0], noShadow: true });
  }
  fixed.add(m.dark, block(0.12, 0.3, 0.44, 0.03), { at: [stationX(3.95), y - 0.1, 0] });
  fixed.add(m.copper, pipe([[stationX(3.5), y + 0.12, 0.1], [stationX(3.3), y + 0.1, 0.4], [stationX(3.1), y - 0.1, 0.7]], 0.025), { noShadow: true });
  // Idlers that carry the ring at five more points
  for (let i = 1; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    fixed.add(m.steel, rod(0.12, 0.24, 18), { at: [stationX(4.45), Math.cos(a) * 1.46, Math.sin(a) * 1.46] });
    fixed.add(m.machinery, block(0.3, 0.12, 0.2, 0.02), { at: [stationX(4.1), Math.cos(a) * 1.38, Math.sin(a) * 1.38], rot: [a, 0, 0] });
  }
  return (degrees) => {
    pinion.rotation.x = degrees * D2R + Math.PI / PIN.z;
  };
}
