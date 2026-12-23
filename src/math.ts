export const D2R = Math.PI / 180;
export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const clamp01 = (v: number): number => clamp(v, 0, 1);
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const mod = (v: number, n: number): number => ((v % n) + n) % n;

export const smoother = (v: number): number => {
  const t = clamp01(v);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** Eased 0..1 progress of x through [a, b]. */
export const phase = (a: number, b: number, x: number): number => smoother((x - a) / (b - a));

/** Eased 0..1..0 pulse: rises over [a, b], falls over [c, d]. */
export const pulse = (a: number, b: number, c: number, d: number, x: number): number =>
  phase(a, b, x) * (1 - phase(c, d, x));

/** Seeded random generator (mulberry32), so every load builds the same world. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Key = readonly [at: number, value: number];

/** A value that eases from key to key and holds outside them. */
export function track(...keys: Key[]): (x: number) => number {
  return (x) => {
    if (x <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [b, vb] = keys[i];
      if (x < b) return lerp(keys[i - 1][1], vb, phase(keys[i - 1][0], b, x));
    }
    return keys[keys.length - 1][1];
  };
}

export type Vec3 = readonly [number, number, number];
export type PathKey = readonly [at: number, x: number, y: number, z: number];

/** Monotone cubic path: smooth velocity, never overshoots a key, so a parked ship stays parked. */
export function path(keys: readonly PathKey[]): (at: number) => Vec3 {
  const n = keys.length;
  const slope = (i: number, c: number) => (keys[i + 1][c] - keys[i][c]) / (keys[i + 1][0] - keys[i][0]);
  const tangents = keys.map((_, i) =>
    [1, 2, 3].map((c) => {
      if (i === 0) return slope(0, c);
      if (i === n - 1) return slope(n - 2, c);
      const a = slope(i - 1, c);
      const b = slope(i, c);
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    }),
  );
  return (at) => {
    const x = clamp(at, keys[0][0], keys[n - 1][0]);
    let i = 0;
    while (i < n - 2 && keys[i + 1][0] <= x) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const u = (x - keys[i][0]) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    const axis = (c: 1 | 2 | 3) =>
      (2 * u3 - 3 * u2 + 1) * keys[i][c] +
      (u3 - 2 * u2 + u) * h * tangents[i][c - 1] +
      (3 * u2 - 2 * u3) * keys[i + 1][c] +
      (u3 - u2) * h * tangents[i + 1][c - 1];
    return [axis(1), axis(2), axis(3)];
  };
}
