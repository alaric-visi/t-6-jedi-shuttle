import * as THREE from 'three';
import { D2R } from '../math.ts';
import { RAMP, SHIP, stationX } from '../spec.ts';
import { Kit, block, cyl } from '../geometry.ts';
import type { ShipMaterials } from './materials.ts';

/** Hinged in the turning section. Returns the function that sets the opening angle in degrees. */
export function buildRamp(parent: THREE.Object3D, m: ShipMaterials): (degrees: number) => void {
  const mount = new THREE.Group();
  mount.rotation.x = -Math.PI / 2;
  parent.add(mount);
  const hinge = new THREE.Group();
  hinge.position.set(stationX(RAMP.hingeS), -SHIP.hullR, 0);
  mount.add(hinge);

  const kit = new Kit();
  const { len, w } = RAMP;
  kit.add(m.ramp, block(len, 0.12, w, 0.04), { at: [len / 2, 0.06, 0] });
  kit.add(m.wing, block(len - 0.1, 0.04, w - 0.1, 0.02), { at: [len / 2, -0.015, 0] });
  for (let i = 0; i < 22; i++) {
    kit.add(m.dark, block(0.05, 0.03, w * 0.72, 0.01), { at: [0.2 + i * ((len - 0.4) / 21), 0.13, 0], noShadow: true });
  }
  for (const z of [-1, 1]) {
    kit.add(m.amber, block(len - 0.2, 0.025, 0.08, 0.01), { at: [len / 2, 0.13, z * w * 0.42], noShadow: true });
    kit.add(m.steel, block(len, 0.16, 0.07, 0.02), { at: [len / 2, 0.1, z * (w / 2)] });
    for (let i = 0; i < 6; i++) {
      kit.add(m.lampWarm, block(0.22, 0.03, 0.03, 0.008), { at: [0.5 + i * 0.6, 0.15, z * w * 0.47], noShadow: true });
    }
  }
  kit.add(m.steel, cyl(0.09, 0.09, w, 16).rotateX(Math.PI / 2));
  kit.build(hinge);
  return (degrees) => {
    hinge.rotation.z = -degrees * D2R;
  };
}
