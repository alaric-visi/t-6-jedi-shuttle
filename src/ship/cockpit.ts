import * as THREE from 'three';
import { D2R } from '../math.ts';
import { BELLY, CABIN, ST, noseR, stationX, type StationRadius } from '../spec.ts';
import { Kit, block, cyl, keepFaces, lathe, pipe, rod, shellPlate } from '../geometry.ts';
import type { ShipMaterials } from './materials.ts';

const WINDOW = { s: [0.6, 2.7], a: 63 * D2R } as const;

const inWindow = (x: number, y: number, z: number): boolean =>
  x < stationX(WINDOW.s[0]) && x > stationX(WINDOW.s[1]) && Math.atan2(Math.abs(z), y) < WINDOW.a;

export function buildCockpit(kit: Kit, m: ShipMaterials): void {
  nose(kit, m);
  windshield(kit, m);
  interior(kit, m);
  sensors(kit, m);
}

function nose(kit: Kit, m: ShipMaterials): void {
  // Rows land exactly on the window edges, so the opening is clean.
  const stations = [...new Set([...Array.from({ length: 41 }, (_, i) => i / 10), ...WINDOW.s])].sort((a, b) => a - b);
  const profile: StationRadius[] = [
    [0, 0],
    ...stations.map((s): StationRadius => [s, noseR(s)]),
    [ST.cockpit[1], CABIN.neckR],
  ];
  kit.add(m.hull, keepFaces(lathe(profile, 80), (x, y, z) => !inWindow(x, y, z)));
  const plate = (s: readonly [number, number], a: readonly [number, number], mat = m.hull, lift = 0.03) =>
    kit.add(mat, shellPlate(noseR, { s, a: [a[0] * D2R, a[1] * D2R], lift }));

  for (const side of [1, -1]) {
    const span = (a0: number, a1: number): [number, number] => (side > 0 ? [a0, a1] : [-a1, -a0]);
    plate([0.95, 1.9], span(70, 104));
    plate([1.95, 2.95], span(70, 88));
    plate([1.95, 2.95], span(91, 118));
    plate([3, 3.5], span(4, 58));
    plate([3, 3.5], span(61, 118));
    plate([0.62, 0.9], span(66, 170), m.band);
    plate([1.95, 2.6], span(122, 158), m.trim);
    // Side intake
    for (let i = 0; i < 5; i++) plate([1.05 + i * 0.16, 1.13 + i * 0.16], span(108, 128), m.dark, 0.05);
  }
  kit.add(m.trim, lathe([[3.55, 1.6], [3.57, 1.64], [3.93, 1.64], [3.95, 1.6]], 80), { noShadow: true });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    kit.add(m.dark, block(0.22, 0.05, 0.1, 0.015), {
      at: [stationX(3.75), Math.cos(a) * 1.66, Math.sin(a) * 1.66],
      rot: [a, 0, 0],
      noShadow: true,
    });
  }
  const depth = -BELLY.bottom / 2;
  kit.add(m.hull, block(BELLY.s[1] - BELLY.s[0], depth * 2, BELLY.hw * 2, 0.2), {
    at: [stationX((BELLY.s[0] + BELLY.s[1]) / 2), -depth, 0],
  });
}

function windshield(kit: Kit, m: ShipMaterials): void {
  const rows = Array.from({ length: 13 }, (_, i) => {
    const s = WINDOW.s[0] + ((WINDOW.s[1] - WINDOW.s[0]) * i) / 12;
    return [s, noseR(s) + 0.015] as StationRadius;
  });
  kit.add(m.glass, keepFaces(lathe(rows, 80), inWindow), { noShadow: true });
  const bar = (s: readonly [number, number], a: readonly [number, number]) =>
    kit.add(m.frame, shellPlate(noseR, { s, a, lift: 0.06, depth: 0.14 }));
  const { s, a } = WINDOW;
  for (const at of [s[0], 1.25, s[1]]) bar([at - 0.045, at + 0.045], [-a, a]);
  for (const angle of [-a, -a * 0.36, a * 0.36, a]) bar([s[0], s[1]], [angle - 0.035, angle + 0.035]);
}

function interior(kit: Kit, m: ShipMaterials): void {
  const floor = CABIN.floor;
  const box = (s: number, y: number, z: number, size: [number, number, number], mat: THREE.Material, tilt = 0) =>
    kit.add(mat, block(...size, 0.02), { at: [stationX(s), y, z], rot: [0, 0, tilt] });

  // Wrap-around console with lit screens
  box(1.15, -0.1, 0, [0.7, 0.75, 1.5], m.dark, 0.25);
  box(1.42, 0.34, 0, [0.5, 0.06, 1.7], m.frame, 0.35);
  for (const [z, mat] of [[-0.62, m.screen], [-0.33, m.screenAmber], [0, m.screen], [0.33, m.screen], [0.62, m.screenAmber]] as const) {
    box(1.44, 0.39, z, [0.3, 0.012, 0.24], mat, 0.35);
  }
  box(2.05, -0.35, 0, [0.9, 0.7, 0.24], m.dark);
  for (let i = 0; i < 10; i++) {
    box(1.75 + (i % 5) * 0.13, 0.02, i < 5 ? -0.05 : 0.05, [0.06, 0.03, 0.05], i % 3 ? m.lampCool : m.lampRed);
  }
  for (const z of [-0.5, 0.5]) {
    box(2.25, floor + 0.35, z, [0.5, 0.7, 0.5], m.frame);
    box(2.25, floor + 0.74, z, [0.52, 0.14, 0.52], m.fabric);
    box(2.52, floor + 1.2, z, [0.14, 0.95, 0.5], m.fabric, 0.12);
    box(2.58, floor + 1.75, z, [0.12, 0.22, 0.28], m.fabric, 0.12);
    // Pilot
    kit.add(m.robe, cyl(0.15, 0.24, 0.62, 14), { at: [stationX(2.32), floor + 1.1, z] });
    kit.add(m.porcelain, new THREE.SphereGeometry(0.14, 20, 14), { at: [stationX(2.3), floor + 1.56, z] });
    kit.add(m.frame, new THREE.SphereGeometry(0.13, 16, 10), { at: [stationX(2.25), floor + 1.55, z], scale: [1, 0.6, 0.9] });
    for (const arm of [-0.2, 0.2]) {
      const reach = Math.sign(arm) * 0.12;
      kit.add(m.robe, pipe([[stationX(2.32), floor + 1.3, z + arm], [stationX(2.1), floor + 1.05, z + arm + reach * 0.5], [stationX(1.75), floor + 1.2, z + reach]], 0.06));
    }
  }
  // Overhead lights along the bulkhead
  for (const z of [-0.7, 0.7]) box(3.2, 0.9, z, [0.5, 0.03, 0.08], m.lampWarm);
}

function sensors(kit: Kit, m: ShipMaterials): void {
  kit.add(m.frame, new THREE.SphereGeometry(0.24, 24, 16), { at: [stationX(0.02), -0.05, 0] });
  kit.add(m.lampCool, new THREE.SphereGeometry(0.1, 16, 12), { at: [stationX(-0.19), -0.05, 0] });
  for (const z of [-0.62, 0.62]) {
    // Landing light in the chin
    kit.add(m.dark, rod(0.15, 0.3, 18), { at: [stationX(0.95), -0.92, z] });
    kit.add(m.lampWarm, rod(0.11, 0.02, 18), { at: [stationX(0.79), -0.92, z] });
    // Cannon
    kit.add(m.machinery, block(0.9, 0.2, 0.18, 0.04), { at: [stationX(1.75), -1.18, z * 1.35] });
    kit.add(m.steel, rod(0.045, 1.5), { at: [stationX(0.9), -1.18, z * 1.35] });
    kit.add(m.frame, rod(0.07, 0.24), { at: [stationX(0.22), -1.18, z * 1.35] });
  }
  kit.add(m.steel, rod(0.02, 1.5, 6), { at: [stationX(-0.4), -0.42, 0.3], noShadow: true });
  kit.add(m.steel, rod(0.014, 1, 6), { at: [stationX(-0.2), -0.42, -0.3], noShadow: true });
}
