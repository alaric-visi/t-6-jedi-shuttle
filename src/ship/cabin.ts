import * as THREE from 'three';
import { rng } from '../math.ts';
import { CABIN, RAMP, ST, stationX, type StationRadius } from '../spec.ts';
import { Kit, block, cyl, lathe, pipe } from '../geometry.ts';
import type { ShipMaterials } from './materials.ts';

const F = CABIN.floor;
const SIDES = [-1, 1] as const;

/** Seen from above in the cutaway, and through the skin in the x-ray pass. */
export function buildCabin(kit: Kit, m: ShipMaterials): void {
  const box: Box = (s, z, h, mat, y = F) =>
    kit.add(mat, block(s[1] - s[0], h, Math.abs(z[1] - z[0]), 0.025), {
      at: [stationX((s[0] + s[1]) / 2), y + h / 2, (z[0] + z[1]) / 2],
    });

  pressureHull(kit, m);
  floors(box, m);
  walls(kit, m, box);
  quarters(box, m);
  holotable(kit, m, box);
  hold(kit, m, box);
  galley(box, m);
  engineering(kit, m, box);
}

type Box = (s: readonly [number, number], z: readonly [number, number], h: number, mat: THREE.Material, y?: number) => Kit;

function pressureHull(kit: Kit, m: ShipMaterials): void {
  const n1 = CABIN.neck[1];
  const [k0, k1] = ST.keel;
  const profile: StationRadius[] = [
    [k0, 0.001], [k0, CABIN.neckR], [n1, CABIN.neckR], [n1 + 0.1, CABIN.r], [k1, CABIN.r], [k1, 0.001],
  ];
  kit.add(m.keel, lathe(profile, 72));
}

function floors(box: Box, m: ShipMaterials): void {
  const half = Math.sqrt(CABIN.r ** 2 - F ** 2) - 0.02;
  box([1.2, 3.4], [-0.85, 0.85], 0.04, m.floor, F - 0.04);
  box([3.4, CABIN.neck[0]], [-half, half], 0.04, m.floor, F - 0.04);
  box([CABIN.neck[0], CABIN.neck[1]], [-0.75, 0.75], 0.04, m.floor, F - 0.04);
  box([CABIN.neck[1], ST.keel[1]], [-half, half], 0.04, m.floor, F - 0.04);
  for (const z of [-0.52, 0.52]) box([3.95, 18.5], [z - 0.02, z + 0.02], 0.02, m.lampCool, F);
}

function walls(kit: Kit, m: ShipMaterials, box: Box): void {
  // Frames every bay, with cable runs and light strips between them
  for (let s = 5.2; s < 19.4; s += 0.95) {
    kit.add(m.trim, new THREE.TorusGeometry(CABIN.r - 0.05, 0.045, 6, 56), { at: [stationX(s), 0, 0], rot: [0, Math.PI / 2, 0], noShadow: true });
  }
  for (const side of SIDES) {
    for (const [y, r, mat] of [[0.05, 0.035, m.copper], [-0.08, 0.025, m.steel], [0.17, 0.02, m.frame]] as const) {
      kit.add(mat, pipe([[stationX(5.1), y, side * 1.5], [stationX(12), y, side * 1.5], [stationX(19.3), y, side * 1.5]], r), { noShadow: true });
    }
    box([5.2, 19.2], [side * 1.46, side * 1.5], 0.03, m.lampWarm, 0.21);
  }
  for (const s of [7, 11, 15.4, 18.6]) {
    for (const side of SIDES) box([s, s + 0.07], [side * 0.55, side * 1.5], 1.7, m.trim);
    box([s - 0.02, s + 0.09], [-0.6, -0.55], 1.75, m.amber);
    box([s - 0.02, s + 0.09], [0.55, 0.6], 1.75, m.amber);
  }
}

function quarters(box: Box, m: ShipMaterials): void {
  for (const side of SIDES) {
    const z: [number, number] = [side * 0.78, side * 1.3];
    for (const y of [0.25, 0.85]) {
      box([5.2, 6.85], z, 0.1, m.frame, F + y);
      box([5.25, 6.8], z, 0.12, m.fabric, F + y + 0.1);
      box([5.28, 5.6], [side * 0.84, side * 1.24], 0.1, m.porcelain, F + y + 0.2);
      box([6.6, 6.7], [side * 1.2, side * 1.26], 0.12, m.lampWarm, F + y + 0.3);
    }
    box([5.2, 6.85], [side * 0.76, side * 0.79], 0.2, m.trim, F);
  }
}

function holotable(kit: Kit, m: ShipMaterials, box: Box): void {
  const s = 8.8;
  const x = stationX(s);
  kit.add(m.dark, cyl(0.46, 0.62, 0.7, 40), { at: [x, F + 0.35, 0] });
  kit.add(m.steel, cyl(0.6, 0.6, 0.08, 40), { at: [x, F + 0.74, 0] });
  kit.add(m.screen, cyl(0.46, 0.46, 0.02, 40), { at: [x, F + 0.79, 0], noShadow: true });
  kit.add(m.screenAmber, new THREE.TorusGeometry(0.53, 0.012, 6, 48), { at: [x, F + 0.79, 0], rot: [Math.PI / 2, 0, 0], noShadow: true });
  kit.add(m.amber, new THREE.RingGeometry(0.8, 0.86, 48), { at: [x, F + 0.006, 0], rot: [-Math.PI / 2, 0, 0], noShadow: true });
  // The projection: a small planet with orbit rings
  for (let i = 0; i < 4; i++) {
    kit.add(m.screen, new THREE.TorusGeometry(0.2, 0.004, 4, 40), { at: [x, F + 1.12, 0], rot: [0, (i * Math.PI) / 4, 0], noShadow: true });
  }
  kit.add(m.screenAmber, new THREE.TorusGeometry(0.33, 0.005, 4, 48), { at: [x, F + 1.12, 0], rot: [1.3, 0.3, 0], noShadow: true });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    const at: [number, number, number] = [x + Math.cos(a) * 1.2, F, Math.sin(a) * 0.98];
    kit.add(m.frame, cyl(0.08, 0.14, 0.36, 14), { at: [at[0], F + 0.18, at[2]] });
    kit.add(m.fabric, cyl(0.2, 0.18, 0.1, 20), { at: [at[0], F + 0.41, at[2]] });
  }
  // Wall consoles either side
  for (const side of SIDES) {
    box([7.4, 10.4], [side * 1.18, side * 1.42], 0.7, m.dark, F + 0.1);
    for (let i = 0; i < 8; i++) {
      box([7.5 + i * 0.36, 7.78 + i * 0.36], [side * 1.12, side * 1.3], 0.02, i % 3 ? m.screen : m.screenAmber, F + 0.81);
    }
  }
}

function hold(kit: Kit, m: ShipMaterials, box: Box): void {
  const rand = rng(5);
  const [s0, s1] = [RAMP.hingeS - RAMP.len, RAMP.hingeS];
  box([s0, s1], [-0.5, 0.5], 0.01, m.dark, F + 0.001);
  for (const side of SIDES) {
    box([s0, s1], [side * 0.62, side * 0.7], 0.014, m.amber, F + 0.001);
    for (let s = s0 + 0.2; s < s1 - 0.6; ) {
      const w = 0.35 + rand() * 0.35;
      const h = 0.3 + rand() * 0.4;
      const mat = [m.trim, m.amber, m.machinery, m.wing][Math.floor(rand() * 4)];
      box([s, s + w], [side * 0.82, side * 1.26], h, mat);
      box([s + 0.06, s + w - 0.06], [side * 0.8, side * 0.83], 0.05, m.dark, F + h * 0.6);
      if (rand() < 0.5) box([s + 0.05, s + w - 0.08], [side * 0.86, side * 1.16], 0.24, m.trim, F + h);
      s += w + 0.07;
    }
  }
  // Astromech in its charging bay
  const x = stationX(12.4);
  kit.add(m.porcelain, cyl(0.19, 0.19, 0.42, 24), { at: [x, F + 0.36, 0] });
  kit.add(m.piston, new THREE.SphereGeometry(0.19, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), { at: [x, F + 0.57, 0] });
  kit.add(m.lampRed, new THREE.SphereGeometry(0.03, 10, 8), { at: [x + 0.16, F + 0.66, 0.02], noShadow: true });
  for (const side of SIDES) {
    kit.add(m.wing, block(0.12, 0.5, 0.08, 0.02), { at: [x, F + 0.33, side * 0.24] });
    kit.add(m.wing, block(0.28, 0.12, 0.12, 0.03), { at: [x, F + 0.06, side * 0.25] });
  }
}

function galley(box: Box, m: ShipMaterials): void {
  box([15.6, 18.4], [-1.28, -0.62], 0.85, m.steel);
  box([15.6, 18.4], [-1.28, -0.6], 0.05, m.porcelain, F + 0.85);
  for (let i = 0; i < 4; i++) {
    box([15.75 + i * 0.66, 16.2 + i * 0.66], [-0.6, -0.58], 0.5, m.dark, F + 0.2);
    box([15.85 + i * 0.66, 16.1 + i * 0.66], [-1.1, -0.8], 0.02, i % 2 ? m.screenAmber : m.dark, F + 0.9);
  }
  box([15.7, 18.3], [0.62, 1.28], 0.42, m.trim);
  box([15.72, 18.28], [0.6, 1.26], 0.12, m.fabric, F + 0.42);
  box([15.72, 18.28], [1.18, 1.32], 0.5, m.fabric, F + 0.5);
  box([16.5, 17.5], [-0.28, 0.28], 0.05, m.porcelain, F + 0.5);
  box([16.9, 17.1], [-0.08, 0.08], 0.5, m.steel);
}

function engineering(kit: Kit, m: ShipMaterials, box: Box): void {
  // Reactor column feeding the three engines
  const x = stationX(20.7);
  kit.add(m.machinery, cyl(0.5, 0.62, 0.3, 32), { at: [x, F + 0.15, 0] });
  kit.add(m.lampCool, cyl(0.26, 0.26, 1.1, 24), { at: [x, F + 0.8, 0], noShadow: true });
  for (let i = 0; i < 6; i++) kit.add(m.copper, new THREE.TorusGeometry(0.36, 0.045, 8, 32), { at: [x, F + 0.4 + i * 0.17, 0], rot: [Math.PI / 2, 0, 0] });
  for (const side of SIDES) {
    box([19.8, 21.6], [side * 1, side * 1.3], 1.5, m.dark);
    for (let i = 0; i < 9; i++) box([19.9 + i * 0.18, 20 + i * 0.18], [side * 0.97, side], 0.05, i % 4 ? m.lampCool : m.lampRed, F + 0.6 + (i % 3) * 0.25);
    kit.add(m.copper, pipe([[x, F + 1, side * 0.4], [stationX(21), F + 1.1, side * 1.8], [stationX(21.8), F + 0.9, side * 3.6]], 0.1, 10));
    kit.add(m.machinery, new THREE.CapsuleGeometry(0.55, 1.4, 6, 18).rotateZ(Math.PI / 2), { at: [stationX(20.7), 0, side * 3] });
  }
}
