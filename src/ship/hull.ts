import { D2R, rng } from '../math.ts';
import { RING, SHELL, SHIP, ST, stationX, type StationRadius } from '../spec.ts';
import * as THREE from 'three';
import { Kit, block, extrudeX, gearShape, lathe, shellPlate } from '../geometry.ts';
import type { ShipMaterials } from './materials.ts';

/** The centre section that turns with the wing. */
export function buildShell(kit: Kit, m: ShipMaterials): void {
  const [s0, s1] = ST.shell;
  const { rIn, rOut } = SHELL;
  const profile: StationRadius[] = [
    [s0, rIn], [s0, rOut - 0.08], [s0 + 0.08, rOut], [s1 - 0.08, rOut], [s1, rOut - 0.08], [s1, rIn], [s0, rIn],
  ];
  kit.add(m.hull, lathe(profile, 96));
  plating(kit, m);
  collar(kit, m);
  kit.add(m.brass, extrudeX(
    gearShape({ teeth: RING.z, pitchR: RING.rp, module: RING.m, ringR: RING.rOut }),
    RING.s0, RING.s0 + RING.face, 2,
  ));
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    kit.add(m.steel, new THREE.CylinderGeometry(0.02, 0.02, 0.04, 6), {
      at: [stationX(RING.s0 - 0.01), Math.cos(a) * 1.72, Math.sin(a) * 1.72],
      rot: [0, 0, Math.PI / 2],
      noShadow: true,
    });
  }
}

const RAMP_BAY = { from: 11, to: 15.6, angle: 40 };

/** Armour plates with gaps, broken by service strips. The wing roots sit at 0 and 180 degrees. */
function plating(kit: Kit, m: ShipMaterials): void {
  const rand = rng(17);
  const rows = [5.85, 7.1, 8.4, 9.7, 11, 12.3, 13.4, 14.6, 15.9, 17.25];
  const plate = (mat: THREE.Material, s: [number, number], a: [number, number], lift: number) =>
    kit.add(mat, shellPlate(() => SHIP.hullR, { s, a: [a[0] * D2R, a[1] * D2R], lift }));

  for (let i = 0; i < rows.length - 1; i++) {
    for (const face of [90, 270]) {
      for (const [from, to] of [[-62, -38], [-36, -13], [-11, 11], [13, 36], [38, 62]]) {
        const overRamp = face === 90 && rows[i + 1] > RAMP_BAY.from && rows[i] < RAMP_BAY.to && Math.abs(from + to) / 2 < RAMP_BAY.angle;
        if (overRamp) continue;
        const span: [number, number] = [face + from, face + to];
        if (rand() < 0.16) {
          machinery(kit, m, rand, rows[i], rows[i + 1], span);
          continue;
        }
        const lift = 0.025 + rand() * 0.03;
        plate(rand() < 0.08 ? m.trim : m.hull, [rows[i] + 0.03, rows[i + 1] - 0.03], span, lift);
      }
    }
  }
  for (const face of [90, 270]) {
    plate(m.band, [17.35, 18.25], [face - 64, face + 64], 0.05);
    for (const a of [-12, 12]) plate(m.dark, [17.4, 18.2], [face + a - 0.8, face + a + 0.8], 0.07);
  }
}

/** An open bay between plates: pipes and boxes set below the armour. */
function machinery(kit: Kit, m: ShipMaterials, rand: () => number, s0: number, s1: number, a: [number, number]): void {
  const at = (s: number, deg: number, r: number): [number, number, number] => [
    stationX(s), Math.cos(deg * D2R) * r, Math.sin(deg * D2R) * r,
  ];
  for (let i = 0; i < 9; i++) {
    const angle = a[0] + 3 + rand() * (a[1] - a[0] - 6);
    const s = s0 + 0.2 + rand() * (s1 - s0 - 0.4);
    kit.add(rand() < 0.3 ? m.copper : m.machinery, block(0.12 + rand() * 0.4, 0.08, 0.08 + rand() * 0.16, 0.015), {
      at: at(s, angle, SHIP.hullR + 0.02), rot: [angle * D2R, 0, 0], noShadow: true,
    });
  }
  for (const k of [0.25, 0.75]) {
    kit.add(m.steel, new THREE.CylinderGeometry(0.025, 0.025, s1 - s0 - 0.1, 6), {
      at: at((s0 + s1) / 2, a[0] + (a[1] - a[0]) * k, SHIP.hullR + 0.04), rot: [0, 0, Math.PI / 2], noShadow: true,
    });
  }
}

/** The bearing collar the wing turns on. */
function collar(kit: Kit, m: ShipMaterials): void {
  const r = SHELL.rOut;
  for (let i = 0; i < 6; i++) {
    kit.add(m.collar, new THREE.TorusGeometry(r + 0.02, 0.045, 8, 96), {
      at: [stationX(ST.collar[0] + 0.25 + i * 0.24), 0, 0], rot: [0, Math.PI / 2, 0], noShadow: true,
    });
  }
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    kit.add(i % 4 ? m.dark : m.steel, block(1.34, 0.1, i % 4 ? 0.07 : 0.16, 0.02), {
      at: [stationX(5.05), Math.cos(a) * (r + 0.03), Math.sin(a) * (r + 0.03)], rot: [a, 0, 0], noShadow: true,
    });
  }
}
