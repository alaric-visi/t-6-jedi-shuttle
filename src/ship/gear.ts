import * as THREE from 'three';
import { GEAR, SHIP, stationX } from '../spec.ts';
import { Kit, block, cyl, pipe, rod } from '../geometry.ts';
import type { ShipMaterials } from './materials.ts';

/** Three legs. Returns the function that sets the stroke in ship units. */
export function buildGear(parent: THREE.Object3D, m: ShipMaterials): (stroke: number) => void {
  const legs = GEAR.legs.map(({ s, z }) => {
    const base = new THREE.Group();
    base.position.set(stationX(s), -SHIP.hullR, z);
    parent.add(base);
    well(base, m);
    return { piston: piston(base, m), doors: [-1, 1].map((side) => door(base, m, side)) };
  });
  return (stroke) => {
    const open = Math.min(1, stroke / 0.25);
    for (const { piston, doors } of legs) {
      piston.position.y = -stroke;
      doors.forEach((hinge, i) => (hinge.rotation.x = (i ? -1 : 1) * (Math.PI / 2) * open));
    }
  };
}

function well(base: THREE.Object3D, m: ShipMaterials): void {
  const kit = new Kit();
  kit.add(m.dark, block(1.12, 0.03, 1.12), { at: [0, -0.004, 0] });
  for (const [x, z] of [[0, 0.56], [0, -0.56], [0.56, 0], [-0.56, 0]] as const) {
    kit.add(m.amber, block(z ? 1.2 : 0.06, 0.05, z ? 0.06 : 1.2, 0.01), { at: [x, 0.005, z], noShadow: true });
  }
  kit.add(m.steel, cyl(0.22, 0.24, 1.25, 24), { at: [0, 0.6, 0] });
  kit.add(m.machinery, cyl(0.28, 0.28, 0.12, 24), { at: [0, -0.05, 0] });
  for (const x of [-0.4, 0.4]) kit.add(m.lampWarm, block(0.1, 0.008, 0.1, 0.002), { at: [x, -0.019, 0.4], noShadow: true });
  kit.build(base);
}

function piston(base: THREE.Object3D, m: ShipMaterials): THREE.Group {
  const group = new THREE.Group();
  base.add(group);
  const kit = new Kit();
  kit.add(m.piston, cyl(0.15, 0.15, 2, 24), { at: [0, 1.05, 0] });
  kit.add(m.machinery, cyl(0.21, 0.19, 0.24, 20), { at: [0, 0.3, 0] });
  // Foot: hub, four toes and rubber pads
  kit.add(m.dark, cyl(GEAR.padR * 0.8, GEAR.padR, 0.12, 28), { at: [0, 0.1, 0] });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    kit.add(m.machinery, block(0.62, 0.1, 0.2, 0.03), { at: [c * 0.36, 0.11, s * 0.36], rot: [0, -a, 0] });
    kit.add(m.frame, block(0.3, 0.06, 0.28, 0.02), { at: [c * 0.58, 0.03, s * 0.58], rot: [0, -a, 0] });
    kit.add(m.steel, cyl(0.03, 0.03, 0.5, 8), { at: [c * 0.24, 0.3, s * 0.24], rot: [s * 0.6, 0, -c * -0.6], noShadow: true });
  }
  // Scissor link and brake hoses
  kit.add(m.steel, block(0.08, 0.6, 0.14, 0.02), { at: [0.24, 0.62, 0], rot: [0, 0, 0.32] });
  kit.add(m.steel, block(0.08, 0.6, 0.14, 0.02), { at: [0.24, 1.1, 0], rot: [0, 0, -0.32] });
  kit.add(m.brass, rod(0.05, 0.12), { at: [0.33, 0.86, 0] });
  for (const z of [-0.12, 0.12]) {
    kit.add(m.frame, pipe([[-0.16, 1.5, z], [-0.3, 1.05, z * 1.5], [-0.26, 0.6, z], [-0.17, 0.3, z]], 0.025), { noShadow: true });
  }
  kit.build(group);
  return group;
}

function door(base: THREE.Object3D, m: ShipMaterials, side: number): THREE.Group {
  const hinge = new THREE.Group();
  hinge.position.set(0, -0.01, side * 0.55);
  base.add(hinge);
  new Kit()
    .add(m.hull, block(1.06, 0.05, 0.53, 0.015), { at: [0, -0.025, -side * 0.265] })
    .add(m.machinery, block(0.8, 0.05, 0.08, 0.01), { at: [0, 0.02, -side * 0.15], noShadow: true })
    .add(m.machinery, block(0.08, 0.05, 0.4, 0.01), { at: [0.3, 0.02, -side * 0.28], noShadow: true })
    .build(hinge);
  return hinge;
}
