import { lerp, rng } from '../math.ts';
import { positionAt } from '../flight.ts';
import { showAt } from '../show.ts';
import { BAR, BARS, zoneAt } from '../timeline.ts';

/** An axis-aligned block of city. */
export interface Block {
  x: number;
  z: number;
  w: number;
  d: number;
  base: number;
  top: number;
  shape: number;
}

export const CITY = {
  floor: -700,
  x: [-3300, 5700] as const,
  /** Fine blocks near the flight path, coarse ones beyond. */
  near: { z: 760, pitch: 84 },
  far: { z: 3300, pitch: 165 },
  padClear: 86,
} as const;

interface Keepout {
  x: number;
  y: number;
  z: number;
  /** Clear distance to the side and below. */
  side: number;
  below: number;
}

/** Everywhere the ship and camera go, plus the line of sight between them. */
function keepouts(): Keepout[] {
  const out: Keepout[] = [];
  for (let b = 0; b < BARS; b += 0.06) {
    if (zoneAt(b) !== 'city') continue;
    const { ship, cam } = showAt(b * BAR);
    out.push({ ...point(ship.pos), side: 30, below: 32 });
    for (const k of [0, 0.35, 0.7]) out.push({ ...point(cam.eye.clone().lerp(ship.pos, k)), side: 14, below: 12 });
  }
  return out;
}

const point = ({ x, y, z }: { x: number; y: number; z: number }) => ({ x, y, z });

const gap = (b: Pick<Block, 'x' | 'z' | 'w' | 'd'>, x: number, z: number): number =>
  Math.hypot(Math.max(0, Math.abs(x - b.x) - b.w / 2), Math.max(0, Math.abs(z - b.z) - b.d / 2));

/** The flight path carves the city: any tower in the way is cut down until it is clear. */
export function cityBlocks(): Block[] {
  const rand = rng(2024);
  const blocks: Block[] = [];
  const keep = keepouts();
  const skyline = (x: number, z: number) => 0.5 + 0.5 * Math.sin(x * 0.0031 + 1.3) * Math.cos(z * 0.0042 + x * 0.0011);

  const place = (x: number, z: number, pitch: number) => {
    const size = pitch * (0.56 + 0.2 * rand());
    const block: Block = {
      x, z, w: size, d: pitch * (0.56 + 0.2 * rand()), base: CITY.floor, top: 0, shape: Math.floor(rand() * 5),
    };
    const tall = rand() ** 2;
    block.top = lerp(-230, 60, rand()) + skyline(x, z) * 130 + tall * 260;
    if (Math.hypot(x, z) < CITY.padClear + size / 2) block.top = Math.min(block.top, -95 - rand() * 60);
    let canyon = -Infinity;
    for (const k of keep) {
      if (Math.abs(k.x - x) > 280) continue;
      const g = gap(block, k.x, k.z);
      if (g < k.side) block.top = Math.min(block.top, k.y - k.below);
      else if (g < 110 && k.side === 30 && Math.hypot(k.x, k.z) > 260) canyon = Math.max(canyon, k.y);
    }
    // Towers beside the path rise above it, so the ship flies between them.
    if (canyon > -Infinity && canyon < 200) {
      const wall = canyon + 30 + rand() * 230;
      const blocked = keep.some((k) => Math.abs(k.x - x) < 280 && gap(block, k.x, k.z) < k.side);
      if (!blocked) block.top = Math.max(block.top, wall);
    }
    if (block.top > CITY.floor + 60) blocks.push(block);
  };

  const { near, far } = CITY;
  for (let x = CITY.x[0]; x < CITY.x[1]; x += near.pitch) {
    for (let z = -near.z; z <= near.z; z += near.pitch) place(x, z, near.pitch);
  }
  for (let x = CITY.x[0]; x < CITY.x[1]; x += far.pitch) {
    for (let z = near.z + far.pitch * 0.8; z < far.z; z += far.pitch) {
      place(x, z, far.pitch);
      place(x, -z, far.pitch);
    }
  }
  return blocks;
}

/** Skyways over and under the canyon, at the bars where the ship passes them. */
export function skyways(): Block[] {
  const rand = rng(77);
  return [17.4, 18.75, 19.5, 20.6, 21.7, 22.6, 23.5, 24.7, 25.5, 26.8, 27.6].map((b, i) => {
    const [x, y, z] = positionAt(b);
    const height = 9 + rand() * 9;
    const base = i % 3 === 2 ? y - 62 - height : y + 40 + rand() * 14;
    return { x, z, w: 12 + rand() * 12, d: 230, base, top: base + height, shape: 1 };
  });
}

export const contains = (b: Block, p: { x: number; y: number; z: number }, margin = 0): boolean =>
  p.y > b.base - margin && p.y < b.top + margin && gap(b, p.x, p.z) < margin + 1e-6;
