import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, rng } from '../math.ts';
import { lamp } from '../materials.ts';
import { ATMOSPHERE, world } from './atmosphere.ts';
import { CITY, cityBlocks, skyways, type Block } from './layout.ts';

const VS = /* glsl */ `
varying vec3 vW;
varying vec3 vN;
varying vec3 vL;
varying float vSeed;
varying float vDrop;
void main() {
  vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = p.xyz;
  vL = position;
  vN = normalize(normal / size);
  vSeed = fract(sin(dot((modelMatrix * instanceMatrix[3]).xz, vec2(0.129898, 0.78233))) * 4375.85453);
  vDrop = (1.0 - position.y) * size.y;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const FS = /* glsl */ `${ATMOSPHERE}
varying vec3 vW;
varying vec3 vN;
varying vec3 vL;
varying float vSeed;
varying float vDrop;

float band(float x, float a, float b, float w) {
  return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x));
}

void main() {
  vec3 n = normalize(vN);
  vec3 toEye = normalize(cameraPosition - vW);
  float wall = 1.0 - step(0.6, abs(n.y));
  vec2 tangent = normalize(vec2(-n.z, n.x) + 1e-5);
  vec2 uv = wall > 0.5 ? vec2(dot(vW.xz, tangent), vW.y) : vW.xz;
  float s2 = fract(vSeed * 7.31);
  float s3 = fract(vSeed * 23.7);

  // Windows, fading to their average brightness once they are smaller than a pixel.
  vec2 cell = vec2(1.9 + 2.6 * s2, 3.1 + 1.3 * s3);
  vec2 g = uv / cell;
  vec2 id = floor(g);
  vec2 f = fract(g);
  vec2 w = clamp(fwidth(g), 0.001, 0.5);
  float blur = smoothstep(0.3, 0.9, max(w.x, w.y));
  float pane = band(f.x, 0.16, 0.84, w.x) * band(f.y, 0.28, 0.82, w.y);
  float zone = texture2D(uNoise, uv * 0.0035 + vSeed * 3.0).r;
  float density = clamp((zone - 0.46) * 2.6 + 0.1, 0.02, 0.7);
  float r = hash(id + vSeed * 311.0);
  float lit = step(1.0 - density, r);
  float power = 0.35 + 2.1 * pow(hash(id.yx + vSeed * 91.0), 3.0);
  vec3 lampColor = mix(vec3(1.0, 0.6, 0.28), vec3(0.62, 0.82, 1.0), step(0.72, fract(r * 17.0 + s2 * 0.6)));
  vec3 glow = mix(lampColor * lit * pane * power, vec3(0.95, 0.66, 0.4) * density * 0.36, blur) * wall;

  // Structure: floor plates, service bands, panel joints, streaked concrete.
  float storey = fract(uv.y / (cell.y * 9.0));
  float ledge = band(storey, 0.0, 0.07, 0.01 + w.y * 0.1);
  float mullion = 1.0 - band(fract(uv.x / (cell.x * 5.0)), 0.05, 0.95, 0.01 + w.x * 0.2);
  float stain = texture2D(uNoise, wall > 0.5 ? uv * vec2(0.03, 0.006) + vSeed : uv * 0.021 + vSeed).r;
  vec3 paint = mix(vec3(0.085, 0.1, 0.13), vec3(0.2, 0.17, 0.165), s3) * (0.55 + 0.9 * stain);
  paint = mix(paint, paint * 1.5, ledge * wall);
  paint *= 1.0 - 0.45 * mullion * wall * (1.0 - blur);
  glow *= (1.0 - ledge) * (1.0 - 0.9 * mullion * (1.0 - blur));

  // Light: low sun, sky from above, city glow from below.
  float depth = smoothstep(-650.0, -20.0, vW.y);
  vec3 light = vec3(1.75, 0.86, 0.42) * max(dot(n, uSun), 0.0) * depth;
  light += vec3(0.2, 0.25, 0.44) * (0.65 + 0.35 * n.y) * (0.3 + 0.7 * depth);
  light += vec3(0.7, 0.28, 0.13) * (1.0 - depth) * 0.6;
  vec3 col = paint * light;

  // Glass picks up the sky at grazing angles.
  float fresnel = 0.04 + 0.7 * pow(1.0 - max(dot(n, toEye), 0.0), 4.0);
  vec3 mirror = reflect(-toEye, n);
  col += skyColor(vec3(mirror.x, abs(mirror.y), mirror.z)) * fresnel * mix(pane, 0.5, blur) * wall * 0.8;
  col += glow * 1.1;

  // Roofs: deck plates, a walkway edge and marker lights.
  if (wall < 0.5) {
    vec2 plate = abs(fract(uv / 7.0) - 0.5);
    vec2 pw = fwidth(uv / 7.0);
    col *= 1.0 - 0.4 * max(smoothstep(0.47 - pw.x, 0.5, plate.x), smoothstep(0.47 - pw.y, 0.5, plate.y));
    float edge = max(abs(vL.x), abs(vL.z));
    col *= 0.7 + 0.6 * step(edge, 0.4);
    vec2 dots = abs(fract(uv / 14.0) - 0.5) * 14.0;
    col += vec3(1.0, 0.5, 0.2) * (1.0 - smoothstep(0.25, 0.6, length(dots))) * step(0.36, edge) * 1.6;
  }

  // Neon: corner strips, crown bands and a few large screens.
  float across = dot(vL.xz, tangent);
  float aw = fwidth(across) + 1e-4;
  vec3 neon = s3 < 0.34 ? vec3(0.1, 0.85, 1.0) : (s3 < 0.67 ? vec3(1.0, 0.16, 0.5) : vec3(1.0, 0.46, 0.1));
  float strip = step(0.62, s2) * band(abs(across), 0.3, 0.312, aw) * step(vDrop, 260.0);
  float crown = step(0.4, s2) * band(vDrop, 5.0, 6.6, fwidth(vDrop));
  col += neon * wall * (strip + crown) * (0.75 + 2.6 * uBeat);
  if (vSeed < 0.13) {
    vec2 ad = vec2(across / 0.62 + 0.5, (vDrop - 24.0) / 56.0);
    if (ad.x > 0.0 && ad.x < 1.0 && ad.y > 0.0 && ad.y < 1.0 && wall > 0.5) {
      float bars = step(0.5, texture2D(uNoise, vec2(floor(ad.x * 14.0) / 14.0, floor(ad.y * 9.0) / 9.0 + floor(uLoop * 256.0) * 0.137)).a);
      float scan = 0.7 + 0.3 * sin(vDrop * 9.0);
      col = mix(col, mix(neon, neon.zxy, ad.y) * (0.2 + 1.1 * bars) * scan * (0.7 + 0.9 * uBeat), 0.9);
    }
  }
  gl_FragColor = vec4(haze(col, vW), 1.0);
}`;

/** Shares the window shader with anything that should read as part of the city. */
export const cityMaterial = (): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: world });

type Part = [w: number, h: number, d: number, x: number, y: number, z: number];

const bare = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  g.deleteAttribute('uv');
  g.clearGroups();
  return g;
};
const boxes = (parts: Part[]): THREE.BufferGeometry[] =>
  parts.map(([w, h, d, x, y, z]) => bare(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z)));
const tube = (r0: number, r1: number, h: number, y: number, seg: number): THREE.BufferGeometry =>
  bare(new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y + h / 2, 0));

/** Tower shapes in a unit box: footprint -0.5..0.5, height 0..1. */
function towerShapes(): THREE.BufferGeometry[] {
  const fins = (n: number, r: number, h: number): Part[] =>
    Array.from({ length: n }, (_, i) => {
      const k = (i + 0.5) / n - 0.5;
      return [[0.03, h, 0.05, k * r * 2, 0, r], [0.03, h, 0.05, k * r * 2, 0, -r], [0.05, h, 0.03, r, 0, k * r * 2], [0.05, h, 0.03, -r, 0, k * r * 2]] as Part[];
    }).flat();
  const stepped = boxes([
    [1, 0.72, 1, 0, 0, 0], [0.78, 0.16, 0.78, 0, 0.72, 0], [0.54, 0.09, 0.54, 0, 0.88, 0], [0.3, 0.03, 0.3, 0, 0.97, 0],
    [0.16, 0.8, 1.06, 0, 0, 0], [1.06, 0.8, 0.16, 0, 0, 0], [1.06, 0.012, 1.06, 0, 0.6, 0], [1.06, 0.012, 1.06, 0, 0.715, 0],
  ]);
  const finned = boxes([[0.92, 0.97, 0.92, 0, 0, 0], [0.7, 0.03, 0.7, 0, 0.97, 0], [1.02, 0.015, 1.02, 0, 0.5, 0], [1.02, 0.015, 1.02, 0, 0.94, 0], ...fins(5, 0.47, 0.96)]);
  const round = [
    tube(0.46, 0.46, 0.94, 0, 24), tube(0.34, 0.42, 0.06, 0.94, 24), tube(0.52, 0.52, 0.012, 0.62, 24),
    tube(0.52, 0.52, 0.012, 0.8, 24), tube(0.52, 0.52, 0.012, 0.92, 24), ...boxes([[0.12, 0.99, 1.02, 0, 0, 0]]),
  ];
  const twin = boxes([
    [0.38, 1, 0.8, -0.3, 0, 0], [0.38, 0.93, 0.8, 0.3, 0, 0], [0.3, 0.02, 0.4, 0, 0.6, 0], [0.3, 0.02, 0.4, 0, 0.75, 0],
    [0.3, 0.025, 0.5, 0, 0.88, 0], [0.26, 0.55, 0.96, 0, 0, 0], [0.1, 0.96, 0.9, -0.3, 0, 0], [0.1, 0.9, 0.9, 0.3, 0, 0],
  ]);
  const spire = [
    tube(0.3, 0.5, 0.9, 0, 8), tube(0.04, 0.26, 0.1, 0.9, 8), tube(0.46, 0.47, 0.012, 0.5, 8), tube(0.4, 0.41, 0.012, 0.74, 8),
    ...boxes([[0.08, 0.84, 0.9, 0, 0, 0], [0.9, 0.84, 0.08, 0, 0, 0]]),
  ];
  return [stepped, finned, round, twin, spire].map((g) => mergeGeometries(g));
}

/** Rooftop machinery at true scale, so masts and tanks do not stretch with the tower. */
function roofShapes(): THREE.BufferGeometry[] {
  const rand = rng(12);
  const clutter = (n: number, spread: number): Part[] =>
    Array.from({ length: n }, () => [2 + rand() * 6, 1.5 + rand() * 5, 2 + rand() * 6, (rand() - 0.5) * spread, 0, (rand() - 0.5) * spread]);
  return [
    [...boxes([...clutter(8, 18), [0.6, 34, 0.6, 3, 0, 2], [0.4, 22, 0.4, -4, 0, -3], [3, 0.4, 0.4, 3, 24, 2], [2, 0.4, 0.4, 3, 28, 2]])],
    [...boxes(clutter(7, 20)), tube(5, 6, 5, 0, 16), tube(1, 4.6, 3, 5, 16)],
    [...boxes([...clutter(5, 16), [2.4, 8, 2.4, 0, 0, 0]]), tube(9, 7, 1.2, 8, 20)],
  ].map((g) => mergeGeometries(g));
}

const SECTOR = 750;

export function buildCity(): THREE.Group {
  const group = new THREE.Group();
  const mat = cityMaterial();
  const towers = towerShapes();
  const roofs = roofShapes();
  const blocks = cityBlocks();
  const rand = rng(8);
  const batches = new Map<string, { geo: THREE.BufferGeometry; centre: THREE.Vector3; at: THREE.Matrix4[] }>();
  const beacons: THREE.Matrix4[] = [];
  const put = (name: string, geo: THREE.BufferGeometry, x: number, z: number, m: THREE.Matrix4) => {
    const [i, j] = [Math.floor(x / SECTOR), Math.floor(z / SECTOR)];
    const key = `${name}:${i}:${j}`;
    if (!batches.has(key)) batches.set(key, { geo, centre: new THREE.Vector3((i + 0.5) * SECTOR, 0, (j + 0.5) * SECTOR), at: [] });
    batches.get(key)!.at.push(m);
  };

  for (const b of [...blocks, ...skyways()]) {
    const { x, z, base, top } = b;
    put(`t${b.shape}`, towers[b.shape], x, z, boxMatrix(b));
    const roomy = base === CITY.floor && b.w < 90 && b.shape !== 4 && top > -260;
    if (roomy && rand() < 0.75) {
      const kind = Math.floor(rand() * roofs.length);
      const m = new THREE.Matrix4().makeRotationY(rand() * TAU).setPosition(x, top - 1, z);
      // Roof pieces are small, so sink them until they fit under the tower's own clearance.
      put(`r${kind}`, roofs[kind], x, z, m.scale(new THREE.Vector3(0.5, 0.32, 0.5)));
      if (kind === 0) beacons.push(new THREE.Matrix4().setPosition(x, top + 10.6, z));
    }
  }

  for (const { geo, centre, at } of batches.values()) {
    const mesh = new THREE.InstancedMesh(geo, mat, at.length);
    // Placing each sector at its own centre lets three.js draw near sectors first, which hides far ones cheaply.
    const local = new THREE.Matrix4().makeTranslation(centre.clone().negate());
    at.forEach((m, i) => mesh.setMatrixAt(i, m.premultiply(local)));
    mesh.position.copy(centre);
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  const lights = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.8), lamp('#ff2a1a', 6), beacons.length);
  beacons.forEach((m, i) => lights.setMatrixAt(i, m));
  group.add(lights);
  return group;
}

const boxMatrix = ({ x, z, w, d, base, top }: Block): THREE.Matrix4 =>
  new THREE.Matrix4().makeScale(w, top - base, d).setPosition(x, base, z);
