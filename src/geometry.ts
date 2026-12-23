import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, type Vec3 } from './math.ts';
import { SHIP, WING, stationX, wingSpanAt, wingZ, type StationRadius } from './spec.ts';

export interface Placement {
  at?: Vec3;
  rot?: Vec3;
  scale?: Vec3;
  /** Small trim that would only add shadow-pass cost. */
  noShadow?: boolean;
}

/** Collects parts and bakes them into one mesh per material, so extra detail costs triangles, not draw calls. */
export class Kit {
  private readonly buckets = new Map<string, { mat: THREE.Material; cast: boolean; parts: THREE.BufferGeometry[] }>();

  add(mat: THREE.Material, geo: THREE.BufferGeometry, place: Placement = {}): this {
    const { at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], noShadow = false } = place;
    const part = plain(geo).applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
        new THREE.Vector3(...scale),
      ),
    );
    const key = `${mat.uuid}:${noShadow}`;
    let bucket = this.buckets.get(key);
    if (!bucket) this.buckets.set(key, (bucket = { mat, cast: !noShadow, parts: [] }));
    bucket.parts.push(part);
    return this;
  }

  build(parent: THREE.Object3D): THREE.Mesh[] {
    return [...this.buckets.values()].map(({ mat, cast, parts }) => {
      const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    });
  }

  /** One geometry per material, for instancing. */
  geometries(): { mat: THREE.Material; geo: THREE.BufferGeometry }[] {
    return [...this.buckets.values()].map(({ mat, parts }) => ({ mat, geo: mergeGeometries(parts) }));
  }
}

/** Position and normal only, always indexed, so any two parts can merge. */
function plain(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.clone();
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  g.clearGroups();
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  return g;
}

/** Builds a mesh from flat faces, each turned to point away from `inside`. */
class Faces {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly index: number[] = [];

  face(corners: THREE.Vector3[], outward: THREE.Vector3): void {
    const n = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0])).normalize();
    const pts = n.dot(outward) < 0 ? [...corners].reverse() : corners;
    if (pts !== corners) n.negate();
    const base = this.pos.length / 3;
    for (const p of pts) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
    }
    for (let i = 2; i < pts.length; i++) this.index.push(base, base + i - 1, base + i);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setIndex(this.index);
    return g;
  }
}

/** A box with bevelled edges: 44 triangles, and every edge catches a highlight. */
export function block(w: number, h: number, d: number, bevel = 0.03): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2];
  const c = Math.min(bevel, half[0] * 0.8, half[1] * 0.8, half[2] * 0.8);
  const corner = (sign: number[], full: number) =>
    new THREE.Vector3(...(half.map((e, i) => sign[i] * (i === full ? e : e - c)) as [number, number, number]));
  const faces = new Faces();
  const signs = [-1, 1];
  for (let a = 0; a < 3; a++) {
    const [u, v] = [(a + 1) % 3, (a + 2) % 3];
    const at = (sa: number, su: number, sv: number, full: number) => {
      const s = [0, 0, 0];
      s[a] = sa;
      s[u] = su;
      s[v] = sv;
      return corner(s, full);
    };
    for (const s of signs) {
      const out = new THREE.Vector3().setComponent(a, s);
      faces.face([at(s, -1, -1, a), at(s, 1, -1, a), at(s, 1, 1, a), at(s, -1, 1, a)], out);
      for (const t of signs) {
        // Bevel between faces u and v, running along a.
        const edge = new THREE.Vector3().setComponent(u, s).setComponent(v, t);
        faces.face([at(-1, s, t, u), at(1, s, t, u), at(1, s, t, v), at(-1, s, t, v)], edge);
      }
    }
  }
  for (const x of signs) {
    for (const y of signs) {
      for (const z of signs) {
        const s = [x, y, z];
        faces.face([corner(s, 0), corner(s, 1), corner(s, 2)], new THREE.Vector3(x, y, z));
      }
    }
  }
  return faces.geometry();
}

export const cyl = (r0: number, r1: number, h: number, seg = 16, open = false): THREE.CylinderGeometry =>
  new THREE.CylinderGeometry(r0, r1, h, seg, 1, open);

/** A cylinder lying along the ship's length. */
export const rod = (r: number, length: number, seg = 10): THREE.BufferGeometry =>
  cyl(r, r, length, seg).rotateZ(Math.PI / 2);

/** A pipe through a list of points. */
export const pipe = (points: readonly Vec3[], r: number, seg = 6): THREE.BufferGeometry =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2),
    points.length * 5,
    r,
    seg,
  );

/** Turns a [station, radius] outline around the ship's axis. Outlines that run nose to tail face outward, tail to nose inward. */
export function lathe(pts: ReadonlyArray<StationRadius>, seg = 64): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    pts.map(([s, r]) => new THREE.Vector2(Math.max(1e-4, r), stationX(s))).reverse(),
    seg,
  );
  return g.rotateZ(-Math.PI / 2);
}

/** Keeps only the triangles whose centre passes the test. */
export function keepFaces(
  geo: THREE.BufferGeometry,
  test: (x: number, y: number, z: number) => boolean,
): THREE.BufferGeometry {
  const { position } = geo.attributes;
  const src = geo.index!.array;
  const kept: number[] = [];
  for (let i = 0; i < src.length; i += 3) {
    const tri = [src[i], src[i + 1], src[i + 2]];
    const mean = (get: 'getX' | 'getY' | 'getZ') => tri.reduce((sum, v) => sum + position[get](v), 0) / 3;
    if (test(mean('getX'), mean('getY'), mean('getZ'))) kept.push(...tri);
  }
  return geo.setIndex(kept);
}

/** A grid of points closed off with side walls. `outward` gives the direction the plate faces at each point. */
function plate(
  nu: number,
  nv: number,
  top: (u: number, v: number) => THREE.Vector3,
  outward: (u: number, v: number) => THREE.Vector3,
  depth: number,
): THREE.BufferGeometry {
  const faces = new Faces();
  const { pos, nor, index } = faces;
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) {
      const n = outward(i / nu, j / nv);
      pos.push(...top(i / nu, j / nv));
      nor.push(n.x, n.y, n.z);
    }
  }
  const p = (i: number) => new THREE.Vector3().fromArray(pos, i * 3);
  const flip = p(nv + 1).sub(p(0)).cross(p(1).sub(p(0))).dot(outward(0, 0)) < 0;
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j;
      const [b, c, d] = [a + nv + 1, a + nv + 2, a + 1];
      index.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
    }
  }
  const centre = top(0.5, 0.5);
  const wall = (u0: number, v0: number, u1: number, v1: number) => {
    const [a, b] = [top(u0, v0), top(u1, v1)];
    const sink = (q: THREE.Vector3, u: number, v: number) => q.clone().addScaledVector(outward(u, v), -depth);
    faces.face([a, b, sink(b, u1, v1), sink(a, u0, v0)], a.clone().add(b).multiplyScalar(0.5).sub(centre));
  };
  for (let i = 0; i < nu; i++) {
    wall(i / nu, 0, (i + 1) / nu, 0);
    wall(i / nu, 1, (i + 1) / nu, 1);
  }
  for (let j = 0; j < nv; j++) {
    wall(0, j / nv, 0, (j + 1) / nv);
    wall(1, j / nv, 1, (j + 1) / nv);
  }
  return faces.geometry();
}

export interface ShellPatch {
  s: readonly [number, number];
  /** Radians from the top of the hull, positive toward +z. */
  a: readonly [number, number];
  lift: number;
  depth?: number;
}

/** An armour plate curved to fit a round hull. */
export function shellPlate(radius: (s: number) => number, { s, a, lift, depth = 0.06 }: ShellPatch): THREE.BufferGeometry {
  const at = (u: number, v: number) => [s[0] + (s[1] - s[0]) * u, a[0] + (a[1] - a[0]) * v] as const;
  const nu = Math.max(1, Math.ceil((s[1] - s[0]) / 0.6));
  const nv = Math.max(1, Math.ceil((a[1] - a[0]) / 0.14));
  return plate(
    nu,
    nv,
    (u, v) => {
      const [st, an] = at(u, v);
      const r = radius(st) + lift;
      return new THREE.Vector3(stationX(st), r * Math.cos(an), r * Math.sin(an));
    },
    (u, v) => {
      const [st, an] = at(u, v);
      const slope = (radius(st + 0.02) - radius(st - 0.02)) / 0.04;
      return new THREE.Vector3(slope, Math.cos(an), Math.sin(an)).normalize();
    },
    depth,
  );
}

export type Chord = (r: number) => readonly [number, number];

/** A plate on both faces of one wing half, following its thickness. `chord` gives the station range at each radius. */
export function wingPlate(side: 1 | -1, r: readonly [number, number], chord: Chord, lift: number): THREE.BufferGeometry {
  const rows = Math.max(2, Math.ceil((r[1] - r[0]) / 0.7));
  const halves = [1, -1].map((face) => {
    const point = (u: number, v: number, extra = lift) => {
      const rad = r[0] + (r[1] - r[0]) * u;
      const [s0, s1] = chord(rad);
      const s = s0 + (s1 - s0) * v;
      return new THREE.Vector3(stationX(s), side * rad, face * (wingZ(s, rad) + extra));
    };
    const e = 0.01;
    const outward = (u: number, v: number) => {
      const du = point(Math.min(1, u + e), v).sub(point(Math.max(0, u - e), v));
      const dv = point(u, Math.min(1, v + e)).sub(point(u, Math.max(0, v - e)));
      const n = du.cross(dv);
      return (n.lengthSq() < 1e-12 ? n.set(0, 0, 1) : n.normalize()).multiplyScalar(Math.sign(n.z * face) || 1);
    };
    return plain(plate(rows, 6, point, outward, lift + 0.03));
  });
  return mergeGeometries(halves);
}

/** The station range of a convex marking at a given radius. */
export function polygonChord(poly: readonly StationRadius[]): Chord {
  return (r) => {
    const hits: number[] = [];
    poly.forEach(([s0, r0], i) => {
      const [s1, r1] = poly[(i + 1) % poly.length];
      if (r0 === r1) {
        if (Math.abs(r - r0) < 1e-6) hits.push(s0, s1);
      } else if ((r - r0) * (r - r1) <= 1e-9) {
        hits.push(s0 + ((s1 - s0) * (r - r0)) / (r1 - r0));
      }
    });
    return hits.length ? [Math.min(...hits), Math.max(...hits)] : [poly[0][0], poly[0][0]];
  };
}

/** One wing half as a loft of rounded chords, so the leading edge is a blade and not a slab. */
export function wingGeo(side: 1 | -1): THREE.BufferGeometry {
  const radii = [...new Set([...WING.outline.map(([, r]) => r), WING.rIn, WING.flatR, 4, 6, 8, SHIP.span / 2])]
    .filter((r) => r >= WING.rIn)
    .sort((a, b) => a - b);
  // Doubling the row at the notch keeps its corner square.
  const rows = radii.flatMap((r) => (r === WING.notchR ? [r - 1e-3, r] : [r]));
  const cuts = [0, 0.004, 0.02, 0.05, 0.1, 0.3, 0.6, 0.9, 1];
  const pos: number[] = [];
  const index: number[] = [];
  const width = cuts.length * 2;
  for (const r of rows) {
    const [s0, s1] = wingSpanAt(r);
    for (const face of [1, -1]) {
      for (const c of face === 1 ? cuts : [...cuts].reverse()) {
        const s = s0 + (s1 - s0) * c;
        pos.push(stationX(s), side * r, face * wingZ(s, r));
      }
    }
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < width; j++) {
      const [a, b] = [i * width + j, i * width + ((j + 1) % width)];
      const [c, d] = [a + width, b + width];
      index.push(...(side === 1 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
    }
  }
  const last = (rows.length - 1) * width;
  for (let j = 1; j < width - 1; j++) {
    index.push(...(side === 1 ? [last, last + j + 1, last + j] : [last, last + j, last + j + 1]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

export function roundRect(hw: number, hh: number, c: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-hw + c, -hh);
  s.absarc(hw - c, -hh + c, c, -Math.PI / 2, 0, false);
  s.absarc(hw - c, hh - c, c, 0, Math.PI / 2, false);
  s.absarc(-hw + c, hh - c, c, Math.PI / 2, Math.PI, false);
  s.absarc(-hw + c, -hh + c, c, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
}

export interface Gear {
  teeth: number;
  pitchR: number;
  module: number;
  /** Internal gears are cut into a ring of this outer radius. */
  ringR?: number;
  bore?: number;
}

export function gearShape({ teeth, pitchR, module, ringR, bore }: Gear): THREE.Shape {
  const dir = ringR ? -1 : 1;
  const tip = pitchR + dir * module;
  const root = pitchR - dir * 1.25 * module;
  const pitch = TAU / teeth;
  const profile = [
    [root, -0.5],
    [root, -0.3],
    [tip, -0.14],
    [tip, 0.14],
    [root, 0.3],
  ] as const;
  const points = Array.from({ length: teeth }, (_, i) =>
    profile.map(([r, k]) => {
      const a = Math.PI / 2 + (i + k) * pitch;
      return new THREE.Vector2(r * Math.cos(a), r * Math.sin(a));
    }),
  ).flat();
  if (ringR) {
    const ring = new THREE.Shape().absarc(0, 0, ringR, 0, TAU, false) as THREE.Shape;
    ring.holes.push(new THREE.Path(points));
    return ring;
  }
  const shape = new THREE.Shape(points);
  if (bore) shape.holes.push(new THREE.Path().absarc(0, 0, bore, 0, TAU, true) as THREE.Path);
  return shape;
}

/** Extrudes a cross-section along the ship from station s0 to s1. */
export function extrudeX(shape: THREE.Shape, s0: number, s1: number, curveSegments = 4): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth: s1 - s0, bevelEnabled: false, curveSegments })
    .rotateY(-Math.PI / 2)
    .translate(stationX(s0), 0, 0);
}

/** Scatters small machinery blocks over a rectangle. Local x and z span the patch, y is up out of the surface. */
export function greebles(
  kit: Kit,
  mats: readonly THREE.Material[],
  rand: () => number,
  size: readonly [number, number],
  count: number,
  height: number,
  frame: THREE.Matrix4,
): void {
  for (let i = 0; i < count; i++) {
    const w = 0.08 + rand() ** 2 * 0.22 * size[0];
    const d = 0.08 + rand() ** 2 * 0.3 * size[1];
    const h = height * (0.3 + 0.7 * rand());
    const x = (rand() - 0.5) * Math.max(0, size[0] - w);
    const z = (rand() - 0.5) * Math.max(0, size[1] - d);
    const geo = rand() < 0.8 ? block(w, h, d, 0.02) : cyl(Math.min(w, d) / 2, Math.min(w, d) / 2, h, 10);
    kit.add(mats[Math.floor(rand() * mats.length)], geo.translate(x, h / 2, z).applyMatrix4(frame), { noShadow: true });
  }
}

/** A frame for `greebles`: origin, and the direction that is up out of the surface. */
export function surfaceFrame(at: Vec3, up: Vec3, along: Vec3 = [1, 0, 0]): THREE.Matrix4 {
  const y = new THREE.Vector3(...up).normalize();
  const x = new THREE.Vector3(...along);
  return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)).setPosition(...at);
}
