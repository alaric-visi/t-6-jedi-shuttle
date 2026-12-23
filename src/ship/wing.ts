import * as THREE from 'three';
import { rng } from '../math.ts';
import { POD, SHIP, WING, stationX, wingSpanAt, wingZ, type StationRadius } from '../spec.ts';
import {
  Kit, block, cyl, greebles, lathe, polygonChord, rod, surfaceFrame, wingGeo, wingPlate, type Chord,
} from '../geometry.ts';
import type { ShipMaterials } from './materials.ts';

const SIDES = [1, -1] as const;
type Side = (typeof SIDES)[number];

const STRIPES: readonly (readonly StationRadius[])[] = [
  [[16.6, 6.4], [19.2, 6.4], [11.9, 13.3], [9.6, 13.3]],
  [[10.2, 5.2], [11.6, 5.2], [7.2, 10.6], [6.3, 10.6]],
  [[19, 8.6], [19.25, 8.6], [19.25, 11.4], [15.3, 15.4], [14.2, 15.4]],
];

/** Raised hull-coloured armour between the stripes. */
const ARMOUR: readonly (readonly StationRadius[])[] = [
  [[12.1, 5.4], [16, 5.4], [9.1, 12.1], [7.9, 11.4]],
  [[6.6, 5.4], [9.7, 5.4], [6.2, 9.7], [5.8, 8.6]],
  [[18.7, 7.4], [19.1, 7.4], [19.1, 8.2], [14, 13.9], [12.2, 13.9]],
];

export function buildWing(kit: Kit, m: ShipMaterials): void {
  for (const side of SIDES) {
    kit.add(m.wing, wingGeo(side));
    kit.add(m.wing, block(14.1, 0.9, 1.5, 0.12), { at: [stationX(11.5), side * 2.1, 0] });
    markings(kit, m, side);
    flaps(kit, m, side);
    trailingEdge(kit, m, side);
    surfaceDetail(kit, m, side);
    wingtip(kit, m, side);
    pod(kit, m, side);
  }
}

const radiusRange = (poly: readonly StationRadius[]): [number, number] => {
  const r = poly.map((p) => p[1]);
  return [Math.min(...r), Math.max(...r)];
};

function markings(kit: Kit, m: ShipMaterials, side: Side): void {
  for (const poly of STRIPES) kit.add(m.red, wingPlate(side, radiusRange(poly), polygonChord(poly), 0.035), { noShadow: true });
  for (const poly of ARMOUR) kit.add(m.wing, wingPlate(side, radiusRange(poly), polygonChord(poly), 0.06), { noShadow: true });
  // Leading edge armour, in segments
  const breaks = [2.9, 4.6, 6.3, 8, 9.7, 11.3, 12.8, 14.1, 15.3, 16.3];
  for (let i = 0; i < breaks.length - 1; i++) {
    const chord: Chord = (r) => [wingSpanAt(r)[0] + 0.12, wingSpanAt(r)[0] + 1.15 + (i % 2) * 0.25];
    kit.add(m.grey, wingPlate(side, [breaks[i] + 0.03, breaks[i + 1] - 0.03], chord, 0.05), { noShadow: true });
  }
}

function flaps(kit: Kit, m: ShipMaterials, side: Side): void {
  const breaks = [6.5, 8.9, 11.3, 13.7, 16.1];
  for (let i = 0; i < breaks.length - 1; i++) {
    const range: [number, number] = [breaks[i] + 0.05, breaks[i + 1] - 0.05];
    kit.add(m.dark, wingPlate(side, range, () => [19.36, 19.46], 0.012), { noShadow: true });
    kit.add(m.wing, wingPlate(side, range, () => [19.5, 20.76], 0.05), { noShadow: true });
    for (const r of [range[0] + 0.4, range[1] - 0.4]) {
      for (const face of SIDES) {
        kit.add(m.machinery, block(0.9, 0.14, 0.12, 0.03), {
          at: [stationX(19.45), side * r, face * (wingZ(19.4, r) + 0.07)], noShadow: true,
        });
      }
    }
  }
}

/** The blunt rear edge faces the chase camera, so it carries machinery, exhaust slots and lights. */
function trailingEdge(kit: Kit, m: ShipMaterials, side: Side): void {
  const rand = rng(side + 31);
  const x = stationX(WING.te);
  const frame = surfaceFrame([x, side * 9.9, 0], [-1, 0, 0], [0, 1, 0]);
  greebles(kit, [m.machinery, m.dark, m.steel, m.copper], rand, [6.6, 1.1], 60, 0.16, frame);
  for (const z of [-0.42, 0.42]) {
    kit.add(m.steel, cyl(0.05, 0.05, 6.4, 8), { at: [x - 0.06, side * 9.9, z], noShadow: true });
  }
  for (let i = 0; i < 6; i++) {
    kit.add(m.screenAmber, block(0.03, 0.3, 0.05, 0.01), { at: [x - 0.17, side * (7.2 + i * 1.05), 0], noShadow: true });
  }
}

function surfaceDetail(kit: Kit, m: ShipMaterials, side: Side): void {
  const rand = rng(side + 71);
  for (const face of SIDES) {
    const on = (s: number, r: number, lift = 0): [number, number, number] => [stationX(s), side * r, face * (wingZ(s, r) + lift)];
    // Service trench along the pod
    const trench = surfaceFrame(on(13.4, 5.95), [0, 0, face]);
    greebles(kit, [m.machinery, m.dark, m.steel], rand, [9, 0.4], 34, 0.12, trench);
    kit.add(m.copper, rod(0.035, 9), { at: on(13.4, 6.22, 0.04), noShadow: true });
    // Heat exchanger grilles
    for (const [s, r] of [[17.4, 9.6], [12.6, 14.1]] as const) {
      kit.add(m.dark, block(1.3, 0.8, 0.05), { at: on(s, r, 0.02), noShadow: true });
      for (let i = 0; i < 7; i++) {
        kit.add(m.steel, block(0.05, 0.72, 0.05, 0.01), { at: on(s - 0.51 + i * 0.17, r, 0.06), noShadow: true });
      }
    }
    // Hatches, bolts and small covers
    for (let i = 0; i < 26; i++) {
      const r = 6.6 + rand() * 6.6;
      const [s0, s1] = wingSpanAt(r);
      const s = s0 + 1.9 + rand() * Math.max(0, s1 - s0 - 3.6);
      const [w, h] = [0.15 + rand() * 0.45, 0.12 + rand() * 0.3];
      kit.add(rand() < 0.25 ? m.machinery : m.wing, block(w, h, 0.05, 0.015), { at: on(s, r, 0.07), noShadow: true });
    }
  }
}

function wingtip(kit: Kit, m: ShipMaterials, side: Side): void {
  const y = side * (SHIP.span / 2);
  kit.add(m.grey, block(3.6, 0.34, 0.72, 0.12), { at: [stationX(18.9), y, 0] });
  kit.add(m.machinery, rod(0.12, 2.6, 14), { at: [stationX(16.4), y, 0] });
  kit.add(m.steel, rod(0.05, 2.4), { at: [stationX(14.4), y, 0] });
  kit.add(m.frame, rod(0.085, 0.3, 12), { at: [stationX(13.2), y, 0] });
  kit.add(side > 0 ? m.lampGreen : m.lampRed, new THREE.SphereGeometry(0.13, 14, 10), {
    at: [stationX(20.8), y, 0], noShadow: true,
  });
  kit.add(m.steel, rod(0.02, 1.8, 6), { at: [stationX(21.5), y - side * 0.12, 0.2], noShadow: true });
}

function pod(kit: Kit, m: ShipMaterials, side: Side): void {
  const [s0, s1] = POD.s;
  const y = side * POD.rc;
  const scale: [number, number, number] = [1, POD.a, POD.b];
  const profile: StationRadius[] = [
    [s0, 0.62], [s0 + 0.12, 0.74], [s0 + 0.6, 0.88], [s0 + 1.3, 0.98], [s0 + 1.9, 1],
    [s1 - 1.4, 1], [s1 - 0.5, 0.88], [s1, 0.5], [s1, 0],
  ];
  const ring = (mat: THREE.Material, pts: StationRadius[], seg = 48) =>
    kit.add(mat, lathe(pts, seg), { at: [0, y, 0], scale });
  ring(m.wing, profile);
  // Intake: lip, dark throat, fan
  ring(m.steel, [[s0 + 0.9, 0.52], [s0, 0.6], [s0 - 0.04, 0.68], [s0 + 0.1, 0.74]]);
  ring(m.frame, [[s0 + 0.86, 0], [s0 + 0.85, 0.54]]);
  ring(m.steel, [[s0 + 0.2, 0], [s0 + 0.35, 0.1], [s0 + 0.85, 0.16]], 20);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    kit.add(m.machinery, block(0.03, 0.44, 0.13, 0.008), {
      at: [stationX(s0 + 0.62), y + Math.cos(a) * 0.36 * POD.a, Math.sin(a) * 0.36 * POD.b], rot: [a, 0.5, 0], noShadow: true,
    });
  }
  for (const s of [7.9, 9.7, 12.4, 15.2]) ring(m.dark, [[s, 0.99], [s, 1.012], [s + 0.06, 1.012], [s + 0.06, 0.99]]);
  ring(m.red, [[9.85, 0.99], [9.87, 1.02], [10.7, 1.02], [10.72, 0.99]]);
  ring(m.grey, [[15.3, 0.99], [15.32, 1.015], [16.4, 1.015], [16.42, 0.99]]);
  for (const face of SIDES) {
    const z = face * POD.b;
    const at = (s: number, dz = 0): [number, number, number] => [stationX(s), y + side * 0.15, z * 0.985 + face * dz];
    // Round access port
    kit.add(m.dark, new THREE.TorusGeometry(0.4, 0.05, 8, 32), { at: at(8.8), noShadow: true });
    kit.add(m.grey, cyl(0.36, 0.36, 0.06, 28).rotateX(Math.PI / 2), { at: at(8.8), noShadow: true });
    kit.add(m.lampWarm, block(0.05, 0.24, 0.03, 0.01), { at: at(8.8, 0.04), noShadow: true });
    greebles(kit, [m.machinery, m.dark, m.steel], rng(side * 3 + face + 9), [1.7, 0.6], 16, 0.12,
      surfaceFrame([stationX(13.7), y, z * 0.97], [0, 0, face]));
  }
  turret(kit, m, side);
}

function turret(kit: Kit, m: ShipMaterials, side: Side): void {
  const at = (ds: number, dz = 0, dy = 0): [number, number, number] => [
    stationX(POD.s[1] - 1.9 + ds), side * (POD.rc + POD.a * 0.98 + dy), dz,
  ];
  kit.add(m.machinery, cyl(0.5, 0.56, 0.16, 24), { at: at(0) });
  kit.add(m.grey, new THREE.SphereGeometry(0.42, 24, 14), { at: at(0, 0, 0.1), scale: [1.1, 0.7, 1] });
  for (const z of [-0.16, 0.16]) {
    kit.add(m.steel, rod(0.045, 1.5), { at: at(-0.95, z, 0.2), noShadow: true });
    kit.add(m.frame, rod(0.07, 0.22), { at: at(-1.65, z, 0.2), noShadow: true });
  }
}
