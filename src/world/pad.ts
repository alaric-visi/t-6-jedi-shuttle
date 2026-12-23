import * as THREE from 'three';
import { TAU, rng } from '../math.ts';
import { Kit, block, cyl, greebles, pipe, surfaceFrame } from '../geometry.ts';
import { detailed, lamp } from '../materials.ts';
import { padMap } from '../textures.ts';
import { cityMaterial } from './city.ts';
import { CITY } from './layout.ts';

const R = 34;

function padMaterials() {
  const make = (color: string, roughness: number, metalness: number, scale = 0.12) =>
    detailed(new THREE.MeshStandardMaterial({ color, roughness, metalness }), { scale });
  return {
    concrete: make('#6d7178', 0.8, 0.1),
    dark: make('#30343a', 0.6, 0.4),
    steel: make('#9a9da2', 0.42, 0.7, 0.3),
    yellow: make('#c98a1c', 0.55, 0.2, 0.3),
    white: make('#c9c5bb', 0.6, 0.1, 0.3),
    red: make('#8f2a22', 0.6, 0.1, 0.3),
    robe: make('#4a392a', 0.95, 0),
    skin: make('#a9795a', 0.8, 0),
    glass: new THREE.MeshStandardMaterial({ color: '#16222c', roughness: 0.08, metalness: 0.7, emissive: '#ffb066', emissiveIntensity: 0.55 }),
    warm: lamp('#ffb765', 3.4),
    cool: lamp('#8fd4ff', 2.6),
    red2: lamp('#ff3a22', 4),
  };
}
type PadMaterials = ReturnType<typeof padMaterials>;

/** The landing platform. Returns its group and a function that pulses the edge lights. */
export function buildPad(): { group: THREE.Group; update: (beat: number) => void } {
  const group = new THREE.Group();
  const m = padMaterials();
  const deck = new THREE.Mesh(
    new THREE.CircleGeometry(R, 96).rotateX(-Math.PI / 2),
    detailed(new THREE.MeshStandardMaterial({ map: padMap(), roughness: 0.62, metalness: 0.25 }), { scale: 0.085, bump: 0.5, tone: 0.8 }),
  );
  deck.receiveShadow = true;
  group.add(deck);

  const kit = new Kit();
  structure(kit, m);
  railing(kit, m);
  controlTower(kit, m);
  equipment(kit, m);
  crew(kit, m);
  kit.build(group);
  group.add(shaft());

  const edge = lamp('#ffffff', 1);
  const lights = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.3, 0.16, 12), edge, 48);
  const place = new THREE.Matrix4();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    lights.setMatrixAt(i, place.setPosition(Math.cos(a) * (R - 3.3), 0.08, Math.sin(a) * (R - 3.3)));
  }
  group.add(lights);
  return { group, update: (beat) => edge.color.setRGB(1.2 + 9 * beat, 2.2 + 14 * beat, 3.4 + 20 * beat) };
}

/** The tower the pad stands on, wearing the city's windows. */
function shaft(): THREE.Mesh {
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.5, 1, 32).translate(0, 0.5, 0), cityMaterial(), 1);
  mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(44, -CITY.floor - 13, 44).setPosition(0, CITY.floor, 0));
  mesh.frustumCulled = false;
  return mesh;
}

function structure(kit: Kit, m: PadMaterials): void {
  const rand = rng(14);
  kit.add(m.concrete, cyl(R, R + 0.6, 1.5, 96, true), { at: [0, -0.75, 0] });
  kit.add(m.dark, cyl(R + 0.6, R - 5, 3, 64), { at: [0, -3, 0] });
  kit.add(m.concrete, cyl(R - 5, 20, 8.5, 48), { at: [0, -8.7, 0] });
  for (const [r, y] of [[R + 0.66, -0.5], [R + 0.66, -1.2], [R - 4.6, -4.7]] as const) {
    kit.add(m.steel, new THREE.TorusGeometry(r, 0.14, 8, 128), { at: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
  }
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * TAU;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    kit.add(m.concrete, block(13, 1.1, 0.7, 0.1), { at: [c * 25.5, -6.4, s * 25.5], rot: [0, -a, 0.62] });
    kit.add(i % 2 ? m.dark : m.steel, block(1.2, 1.7, 3, 0.1), { at: [c * (R + 0.5), -2.2, s * (R + 0.5)], rot: [0, -a, 0] });
    kit.add(m.warm, block(0.1, 0.3, 1.6, 0.03), { at: [c * (R + 1.14), -2.2, s * (R + 1.14)], rot: [0, -a, 0], noShadow: true });
    greebles(kit, [m.dark, m.steel, m.concrete], rand, [1.2, 4], 12, 0.6, surfaceFrame([c * (R + 0.62), -0.8, s * (R + 0.62)], [c, 0, s], [0, 1, 0]));
  }
  // Deck hatches and drains
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * TAU;
    kit.add(i % 4 ? m.dark : m.steel, block(1.8, 0.06, 1, 0.02), { at: [Math.cos(a) * 27, 0.02, Math.sin(a) * 27], rot: [0, -a, 0], noShadow: true });
  }
}

const GAP = { from: -2.05, to: -1.45 }; // Bridge to the control tower

function railing(kit: Kit, m: PadMaterials): void {
  const r = R - 0.5;
  const posts = 90;
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * TAU - Math.PI;
    const b = ((i + 1) / posts) * TAU - Math.PI;
    if (a > GAP.from && a < GAP.to) continue;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    kit.add(m.steel, block(0.09, 1.1, 0.09, 0.02), { at: [x, 0.55, z], noShadow: true });
    if (b > GAP.from && b < GAP.to) continue;
    const mid = (a + b) / 2;
    const length = (TAU / posts) * r;
    for (const y of [0.55, 1.08]) {
      kit.add(m.steel, block(0.06, 0.06, length, 0.015), { at: [Math.cos(mid) * r, y, Math.sin(mid) * r], rot: [0, -mid, 0], noShadow: true });
    }
    kit.add(i % 2 ? m.yellow : m.dark, block(0.05, 0.22, length, 0.01), { at: [Math.cos(mid) * r, 0.12, Math.sin(mid) * r], rot: [0, -mid, 0], noShadow: true });
  }
}

function controlTower(kit: Kit, m: PadMaterials): void {
  const rand = rng(33);
  const [x, z] = [-7.5, -49];
  kit.add(m.concrete, block(8, 1, 16, 0.2), { at: [x, -0.5, -39] });
  for (const side of [-3.9, 3.9]) {
    kit.add(m.steel, block(0.08, 0.08, 13, 0.02), { at: [x + side, 1.1, -39.5] });
    for (let i = 0; i < 9; i++) kit.add(m.steel, block(0.08, 1.1, 0.08, 0.02), { at: [x + side, 0.55, -45.5 + i * 1.5] });
  }
  kit.add(m.concrete, block(17, 46, 11, 0.4), { at: [x, -19, z] });
  kit.add(m.white, block(18, 1, 12, 0.2), { at: [x, 4.4, z] });
  kit.add(m.dark, block(3, 3.4, 0.4, 0.1), { at: [x, 1.7, z + 5.5] });
  for (const dx of [-1.8, 1.8]) kit.add(m.warm, block(0.12, 3, 0.12, 0.03), { at: [x + dx, 1.7, z + 5.6], noShadow: true });
  // Glazed control room
  kit.add(m.glass, cyl(6.6, 5.4, 3.4, 10), { at: [x, 7.4, z] });
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * TAU;
    kit.add(m.dark, block(0.2, 3.7, 0.3, 0.05), { at: [x + Math.sin(a) * 5.85, 7.4, z + Math.cos(a) * 5.85], rot: [0.32 * Math.cos(a), 0, -0.32 * Math.sin(a)] });
  }
  kit.add(m.white, cyl(7.1, 6.9, 0.7, 20), { at: [x, 9.4, z] });
  kit.add(m.red, cyl(7.15, 7.15, 0.2, 20), { at: [x, 9.4, z], noShadow: true });
  kit.add(m.dark, cyl(1.8, 2.6, 1.6, 16), { at: [x, 10.5, z] });
  greebles(kit, [m.dark, m.steel, m.white], rand, [10, 8], 30, 1.4, surfaceFrame([x, 9.7, z], [0, 1, 0]));
  greebles(kit, [m.dark, m.steel, m.concrete], rand, [15, 3], 40, 0.6, surfaceFrame([x, 2.6, z + 5.5], [0, 0, 1]));
  kit.add(m.steel, cyl(0.1, 0.16, 11, 8), { at: [x + 2, 15, z] });
  kit.add(m.steel, cyl(0.06, 0.1, 7, 8), { at: [x - 2, 13, z + 1] });
  kit.add(m.white, new THREE.SphereGeometry(1.5, 20, 10, 0, TAU, 0, 1.1), { at: [x - 3.4, 11.4, z], rot: [0.9, 0, 0.5] });
  kit.add(m.red2, new THREE.SphereGeometry(0.22, 10, 8), { at: [x + 2, 20.6, z], noShadow: true });
}

function equipment(kit: Kit, m: PadMaterials): void {
  const rand = rng(52);
  // Floodlight masts, aimed at the ship
  for (const a of [1.95, 2.75, 3.9, 5.75]) {
    const [x, z] = [Math.cos(a) * 31.2, Math.sin(a) * 31.2];
    kit.add(m.dark, block(1.1, 0.5, 1.1, 0.08), { at: [x, 0.25, z], rot: [0, -a, 0] });
    kit.add(m.steel, cyl(0.09, 0.15, 8, 10), { at: [x, 4.2, z] });
    kit.add(m.dark, block(0.35, 1, 2.6, 0.06), { at: [x, 8.1, z], rot: [0, -a, 0.35] });
    for (const k of [-0.85, 0, 0.85]) {
      kit.add(m.warm, block(0.06, 0.62, 0.62, 0.03), {
        at: [x - Math.cos(a) * 0.2 - Math.sin(a) * k, 8.03, z - Math.sin(a) * 0.2 + Math.cos(a) * k], rot: [0, -a, 0.35], noShadow: true,
      });
    }
  }
  // Cargo stacks
  for (const a of [1.15, 2.15, 4.25, 5.1]) {
    for (let i = 0; i < 6; i++) {
      const s = 1 + rand() * 0.8;
      const [x, z] = [Math.cos(a + (i % 3) * 0.07) * (28.5 - (i % 2) * 1.6), Math.sin(a + (i % 3) * 0.07) * (28.5 - (i % 2) * 1.6)];
      const y = i > 3 ? 1.5 : 0;
      const mat = [m.yellow, m.white, m.dark, m.red][Math.floor(rand() * 4)];
      const turn = rand() * 0.5 - a;
      kit.add(mat, block(s * 1.2, 1.2, s, 0.1), { at: [x, y + 0.6, z], rot: [0, turn, 0] });
      kit.add(m.steel, block(s * 1.24, 0.1, s * 1.04, 0.02), { at: [x, y + 0.35, z], rot: [0, turn, 0], noShadow: true });
      kit.add(m.steel, block(s * 1.24, 0.1, s * 1.04, 0.02), { at: [x, y + 0.9, z], rot: [0, turn, 0], noShadow: true });
    }
  }
  // Fuel tender with a hose coiled beside it, clear of the ship
  const [tx, tz] = [-17, 23];
  kit.add(m.dark, block(5, 0.5, 2.2, 0.1), { at: [tx, 0.8, tz] });
  kit.add(m.white, new THREE.CapsuleGeometry(0.95, 2.4, 8, 20).rotateZ(Math.PI / 2), { at: [tx - 0.5, 1.95, tz] });
  kit.add(m.yellow, block(1.2, 1.5, 2, 0.15), { at: [tx + 2, 1.7, tz] });
  kit.add(m.glass, block(0.1, 0.6, 1.5, 0.03), { at: [tx + 2.6, 2, tz] });
  for (const x of [-1.8, 0, 1.8]) for (const z of [-1, 1]) kit.add(m.dark, cyl(0.48, 0.48, 0.35, 18).rotateX(Math.PI / 2), { at: [tx + x, 0.48, tz + z] });
  for (const z of [-0.6, 0.6]) kit.add(m.warm, block(0.05, 0.16, 0.3, 0.02), { at: [tx + 2.64, 1.3, tz + z], noShadow: true });
  kit.add(m.dark, pipe([[tx + 1, 1, tz - 1.1], [tx + 2, 0.12, tz - 2.4], [tx + 4.5, 0.12, tz - 3.2], [tx + 6, 0.12, tz - 1.6], [tx + 4.2, 0.12, tz - 0.8], [tx + 3.6, 0.12, tz - 2.4]], 0.11, 8));
}

function crew(kit: Kit, m: PadMaterials): void {
  // Everyone stands clear of the wing, which comes straight down on landing.
  const people: [number, number, number][] = [[8.8, 12.6, 1.9], [10.2, 13.1, -1.3], [-13.5, 19.5, 1.2], [-9, -33.5, -1.5], [15, -24, 2.4], [16.2, -24.6, -0.8]];
  for (const [x, z, turn] of people) person(kit, m, x, z, turn);
  // Astromech waiting with the passengers
  const [x, z] = [7.6, 11.6];
  kit.add(m.white, cyl(0.24, 0.24, 0.56, 24), { at: [x, 0.52, z] });
  kit.add(m.steel, new THREE.SphereGeometry(0.24, 24, 12, 0, TAU, 0, Math.PI / 2), { at: [x, 0.8, z] });
  kit.add(m.red, cyl(0.245, 0.245, 0.06, 24), { at: [x, 0.7, z], noShadow: true });
  kit.add(m.cool, new THREE.SphereGeometry(0.04, 10, 8), { at: [x + 0.2, 0.92, z + 0.06], noShadow: true });
  for (const side of [-0.31, 0.31]) {
    kit.add(m.white, block(0.15, 0.66, 0.1, 0.03), { at: [x, 0.46, z + side] });
    kit.add(m.white, block(0.38, 0.15, 0.16, 0.04), { at: [x, 0.08, z + side] });
  }
}

/** A robed figure, 1.75 units tall. */
function person(kit: Kit, m: PadMaterials, x: number, z: number, turn: number): void {
  const [c, s] = [Math.cos(turn), -Math.sin(turn)];
  const at = (forward: number, y: number, side: number): [number, number, number] => [x + forward * c - side * s, y, z + forward * s + side * c];
  kit.add(m.robe, cyl(0.17, 0.29, 1, 9), { at: at(0, 0.5, 0), rot: [0, turn, 0], scale: [0.8, 1, 1] });
  kit.add(m.robe, block(0.26, 0.5, 0.46, 0.09), { at: at(0, 1.2, 0), rot: [0, turn, 0] });
  for (const side of [-1, 1]) {
    kit.add(m.robe, pipe([at(0, 1.38, side * 0.22), at(0.05, 1.12, side * 0.28), at(0.23, 1.05, side * 0.06)], 0.075, 7));
  }
  kit.add(m.dark, block(0.29, 0.07, 0.48, 0.02), { at: at(0, 0.98, 0), rot: [0, turn, 0] });
  kit.add(m.skin, new THREE.SphereGeometry(0.1, 12, 10), { at: at(0.03, 1.58, 0), scale: [1, 1.2, 0.9] });
  kit.add(m.robe, new THREE.SphereGeometry(0.135, 12, 10, 0, TAU, 0, 1.9), { at: at(-0.025, 1.6, 0), rot: [0, turn, 0.55], scale: [1, 1.15, 1] });
}
