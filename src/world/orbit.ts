import * as THREE from 'three';
import { TAU, rng } from '../math.ts';
import { showAt } from '../show.ts';
import { BAR, zoneAt } from '../timeline.ts';
import { Kit, block, cyl, greebles, surfaceFrame } from '../geometry.ts';
import { detailed, lamp } from '../materials.ts';
import { ATMOSPHERE, world } from './atmosphere.ts';

const PLANET = { r: 6000, y: -6900 } as const;
/** The planet's own sun sits lower, so the edge of night crosses the visible cap. */
const DAWN = 'normalize(vec3(0.66, 0.13, -0.74))';

const PLANET_VS = /* glsl */ `
varying vec3 vN;
varying vec3 vP;
void main() {
  vN = position;
  vec4 p = modelMatrix * vec4(position, 1.0);
  vP = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const PLANET_FS = /* glsl */ `${ATMOSPHERE}
varying vec3 vN;
varying vec3 vP;
// A city that covers the planet: rings and spokes of light around hubs, seen from above.
float grid(vec2 p, float width) {
  vec2 g = abs(fract(p) - 0.5);
  vec2 w = fwidth(p) * 1.2 + width;
  return max(1.0 - smoothstep(0.0, w.x, g.x), 1.0 - smoothstep(0.0, w.y, g.y));
}
void main() {
  vec3 n = normalize(vN);
  vec3 eye = normalize(cameraPosition - vP);
  vec2 uv = n.xz;
  float day = dot(n, ${DAWN});
  float land = texture2D(uNoise, uv * 1.3).r * 0.6 + texture2D(uNoise, uv * 4.1).a * 0.4;
  float fine = texture2D(uNoise, uv * 21.0).b;
  vec3 ground = mix(vec3(0.1, 0.085, 0.09), vec3(0.34, 0.27, 0.22), smoothstep(0.35, 0.7, land)) * (0.6 + 0.8 * fine);
  ground *= 1.0 - 0.35 * grid(uv * 34.0, 0.02);

  float sun = smoothstep(-0.03, 0.3, day);
  vec3 col = ground * vec3(1.9, 1.65, 1.4) * sun;
  float hub = pow(texture2D(uNoise, uv * 5.3 + 0.2).r, 3.0) * 3.2;
  vec2 q = uv * 13.0;
  float ringLights = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 c = floor(q) + 0.5;
    vec2 d = q - c;
    float r = length(d);
    float w = fwidth(r) * 1.4;
    float rings = 1.0 - smoothstep(0.0, 0.035 + w, abs(fract(r * 9.0) - 0.5) * 0.35);
    float spokes = 1.0 - smoothstep(0.0, 0.05, abs(fract(atan(d.y, d.x) * 1.90986) - 0.5) * r * 1.6);
    ringLights += (rings + spokes) * smoothstep(0.52, 0.1, r);
    q = q * 1.9 + 3.7;
  }
  float lights = (ringLights * 0.55 + grid(uv * 90.0, 0.03) * 0.3 + fine * 0.35) * hub;
  col += vec3(1.0, 0.56, 0.22) * lights * (1.0 - smoothstep(-0.12, 0.12, day)) * 1.5;

  float cloud = texture2D(uNoise, uv * 2.3 + texture2D(uNoise, uv * 5.0).rg * 0.09).r * 0.65 + texture2D(uNoise, uv * 9.0).a * 0.35;
  cloud = smoothstep(0.52, 0.76, cloud);
  vec3 cloudLight = mix(vec3(0.012, 0.016, 0.03), mix(vec3(1.0, 0.42, 0.2), vec3(1.05, 1.0, 0.96), smoothstep(0.05, 0.35, day)), sun);
  col = mix(col, cloudLight, cloud * 0.82);

  float rim = pow(1.0 - max(dot(n, eye), 0.0), 3.2);
  vec3 air = mix(vec3(0.95, 0.36, 0.14), vec3(0.28, 0.55, 1.2), smoothstep(0.02, 0.4, day));
  col = mix(col, air * smoothstep(-0.16, 0.2, day), clamp(rim * 1.1, 0.0, 0.92));
  gl_FragColor = vec4(col, 1.0);
}`;

const AIR_FS = /* glsl */ `
varying vec3 vN;
varying vec3 vP;
void main() {
  vec3 n = normalize(vN);
  float edge = max(-dot(n, normalize(cameraPosition - vP)), 0.0);
  float day = dot(n, ${DAWN});
  vec3 air = mix(vec3(1.0, 0.38, 0.14), vec3(0.3, 0.6, 1.3), smoothstep(0.0, 0.4, day));
  gl_FragColor = vec4(air * pow(edge * 3.0, 3.0) * smoothstep(-0.2, 0.2, day), 1.0);
}`;

function planet(): THREE.Group {
  const group = new THREE.Group();
  // Only the cap that faces the flight path is ever in view.
  const cap = new THREE.SphereGeometry(1, 192, 96, 0, TAU, 0, Math.PI * 0.62);
  const ball = new THREE.Mesh(cap, new THREE.ShaderMaterial({ vertexShader: PLANET_VS, fragmentShader: PLANET_FS, uniforms: world }));
  const air = new THREE.Mesh(cap, new THREE.ShaderMaterial({
    vertexShader: PLANET_VS, fragmentShader: AIR_FS, side: THREE.BackSide,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  air.scale.setScalar(1.035);
  air.renderOrder = 15;
  group.add(ball, air);
  group.scale.setScalar(PLANET.r);
  group.position.y = PLANET.y;
  return group;
}

const STAR_VS = /* glsl */ `
attribute float aSize;
varying vec3 vColor;
void main() {
  vColor = color;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = gl_Position.w * 0.9999999;
  gl_PointSize = aSize;
}`;
const STAR_FS = /* glsl */ `
varying vec3 vColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColor * (1.0 - smoothstep(0.2, 1.0, r)), 1.0);
}`;

function stars(count = 4200): THREE.Points {
  const rand = rng(1977);
  const pos: number[] = [];
  const col: number[] = [];
  const size: number[] = [];
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    v.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize().multiplyScalar(100);
    const bright = rand() ** 6;
    c.setHSL(rand() < 0.3 ? 0.08 : 0.6, 0.5 * rand(), 0.8).multiplyScalar(0.25 + bright * 3.2);
    pos.push(v.x, v.y, v.z);
    col.push(c.r, c.g, c.b);
    size.push(1.6 + bright * 3.4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    vertexShader: STAR_VS, fragmentShader: STAR_FS, vertexColors: true,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  points.frustumCulled = false;
  points.renderOrder = 11;
  return points;
}

/** A ring-shaped shipyard: one detailed segment, repeated 40 times. The ship flies through the middle. */
function shipyard(): THREE.Group {
  const group = new THREE.Group();
  const make = (color: string, roughness: number, metalness: number) =>
    detailed(new THREE.MeshStandardMaterial({ color, roughness, metalness }), { scale: 0.045 });
  const m = { hull: make('#8f949c', 0.6, 0.4), dark: make('#383c43', 0.55, 0.5), red: make('#8c2a24', 0.6, 0.2) };
  const [warm, cool, red] = [lamp('#ffbf7a', 2.6), lamp('#7fc8ff', 3.4), lamp('#ff3a22', 5)];
  const [count, r] = [40, 78];
  const width = (TAU * r) / count;
  const rand = rng(909);
  const kit = new Kit();
  // Local axes: x along the ring's axis, y outward, z around the ring.
  kit.add(m.hull, block(22, 9, width * 0.97, 0.7), { at: [0, 0, 0] });
  kit.add(m.dark, block(17, 12, width * 0.8, 0.6));
  kit.add(m.dark, block(24.5, 4, width * 1.02, 0.4));
  kit.add(m.red, block(22.3, 9.3, 0.7, 0.05), { at: [0, 0, width * 0.36] });
  for (const x of [-7.5, 7.5]) kit.add(cool, block(0.5, 0.3, width * 0.82, 0.05), { at: [x, -4.6, 0] });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) {
      if (rand() < 0.35) continue;
      kit.add(rand() < 0.75 ? warm : cool, block(0.1, 0.5, 0.8, 0.02), { at: [side * 11.05, 2.6 + j * 0.7, -5 + i * 1.2] });
    }
    greebles(kit, [m.dark, m.hull], rand, [11, 7], 34, 1.8, surfaceFrame([side * 11, -0.6, 0], [side, 0, 0], [0, 0, 1]));
  }
  greebles(kit, [m.dark, m.hull, m.red], rand, [15, 10], 46, 2.4, surfaceFrame([0, 6, 0], [0, 1, 0]));
  greebles(kit, [m.dark, m.hull], rand, [12, 10], 30, 1.4, surfaceFrame([0, -6, 0], [0, -1, 0]));
  const at = new THREE.Matrix4();
  for (const { mat, geo } of kit.geometries()) {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, at.makeRotationX((i / count) * TAU).multiply(new THREE.Matrix4().makeTranslation(0, r, 0)));
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // Docking arms and storage tanks outside the ring
  const arms = new Kit();
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    const out = (d: number, x = 0): [number, number, number] => [x, Math.cos(a) * d, Math.sin(a) * d];
    arms.add(m.dark, block(5, 46, 5, 0.6), { at: out(r + 26), rot: [a, 0, 0] });
    for (const x of [-15, 15]) {
      arms.add(m.hull, new THREE.CapsuleGeometry(6, 16, 8, 20).rotateZ(Math.PI / 2), { at: out(r + 40, x), rot: [a, 0, 0] });
      arms.add(m.red, cyl(6.15, 6.15, 1.6, 24).rotateZ(Math.PI / 2), { at: out(r + 40, x) });
    }
    for (let j = 0; j < 7; j++) arms.add(m.hull, block(6.4, 0.9, 6.4, 0.1), { at: out(r + 9 + j * 6), rot: [a, 0, 0] });
    arms.add(red, new THREE.SphereGeometry(0.9, 10, 8), { at: out(r + 50.5) });
    arms.add(warm, block(0.3, 30, 0.5, 0.05), { at: out(r + 24, 2.6), rot: [a, 0, 0] });
  }
  arms.build(group);
  return group;
}

/** Drifting rock, kept clear of the ship and camera. */
function asteroids(): THREE.Group {
  const group = new THREE.Group();
  const rand = rng(66);
  const mat = detailed(new THREE.MeshStandardMaterial({ color: '#75695f', roughness: 0.95, metalness: 0, flatShading: true }), { scale: 0.05, bump: 0, tone: 0.3 });
  const clear: THREE.Vector3[] = [];
  for (let b = 32; b < 41.3; b += 0.05) {
    if (zoneAt(b) !== 'orbit') continue;
    const { ship, cam } = showAt(b * BAR);
    clear.push(ship.pos, cam.eye, cam.eye.clone().lerp(ship.pos, 0.5));
  }
  for (let shape = 0; shape < 3; shape++) {
    const geo = new THREE.IcosahedronGeometry(1, 3);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const bump = Math.sin(v.x * 3.1 + shape) * Math.cos(v.y * 2.7 - shape) * 0.22 + Math.sin(v.z * 6.3 + v.x * 4 + shape * 2) * 0.09 + Math.sin(v.y * 13 + v.z * 11) * 0.03;
      v.multiplyScalar(1 + bump);
      pos.setXYZ(i, v.x, v.y * (0.7 + shape * 0.12), v.z);
    }
    geo.computeVertexNormals();
    const at: THREE.Matrix4[] = [];
    while (at.length < 90) {
      const p = new THREE.Vector3(-1700 + rand() * 2700, (rand() - 0.5) * 620, (rand() - 0.5) * 1100);
      const size = 1.5 + rand() ** 5 * 32;
      const inYard = Math.abs(p.x) < 60 + size && Math.hypot(p.y, p.z) < 160 + size;
      if (inYard || clear.some((c) => c.distanceTo(p) < size * 1.5 + 26)) continue;
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * TAU, rand() * TAU, 0));
      at.push(new THREE.Matrix4().compose(p, turn, new THREE.Vector3().setScalar(size)));
    }
    const mesh = new THREE.InstancedMesh(geo, mat, at.length);
    at.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

export interface OrbitZone {
  group: THREE.Group;
  update: (b: number) => void;
}

export function buildOrbit(): OrbitZone {
  const group = new THREE.Group();
  const yard = shipyard();
  const rocks = asteroids();
  group.add(planet(), stars(), yard, rocks);
  return {
    group,
    update(b) {
      const outbound = b < 42;
      yard.visible = rocks.visible = outbound;
      yard.rotation.x = b * 0.035;
    },
  };
}
