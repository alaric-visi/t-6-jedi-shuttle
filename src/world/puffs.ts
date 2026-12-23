import * as THREE from 'three';
import { TAU, rng } from '../math.ts';
import { positionAt } from '../flight.ts';
import { BAR, CUE } from '../timeline.ts';
import { ATMOSPHERE, world } from './atmosphere.ts';

/** Soft camera-facing sprites. Each instance: where it starts, how it drifts, and when it lives. */
const VS = /* glsl */ `
uniform float uTime;
attribute vec4 aFrom;  // position, start size
attribute vec4 aDrift; // offset by end of life, end size
attribute vec4 aLife;  // birth, length (0 = always there), opacity, spin
varying vec2 vUv;
varying vec2 vTile;
varying float vAlpha;
varying vec3 vP;
void main() {
  float age = aLife.y > 0.0 ? (uTime - aLife.x) / aLife.y : 0.5;
  float alive = step(0.0, age) * step(age, 1.0);
  float ease = 1.0 - (1.0 - age) * (1.0 - age);
  vec3 p = aFrom.xyz + aDrift.xyz * ease;
  float size = mix(aFrom.w, aDrift.w, ease) * alive;
  float c = cos(aLife.w);
  float s = sin(aLife.w);
  vec2 q = mat2(c, s, -s, c) * position.xy;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.xy += q * size;
  vUv = position.xy + 0.5;
  vTile = vec2(aLife.w, aLife.w * 1.7);
  vP = p;
  vAlpha = aLife.z * (aLife.y > 0.0 ? smoothstep(0.0, 0.12, age) * (1.0 - age) * (1.0 - age) : 1.0);
  // Fade out before a sprite can cut through the lens.
  vAlpha *= smoothstep(size * 0.1, size * 0.55, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const FS = /* glsl */ `${ATMOSPHERE}
uniform vec3 uTint;
uniform vec3 uShade;
varying vec2 vUv;
varying vec2 vTile;
varying float vAlpha;
varying vec3 vP;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float n = texture2D(uNoise, vUv * 0.42 + vTile).r;
  float a = smoothstep(1.0, 0.1, r + (n - 0.5) * 1.5) * vAlpha;
  if (a < 0.004) discard;
  vec3 c = mix(uShade, uTint, smoothstep(0.35, 0.65, n + (vUv.y - 0.5) * 0.4));
  float s = pow(max(dot(normalize(vP - cameraPosition), uSun), 0.0), 5.0);
  gl_FragColor = vec4(c * (1.0 + 1.3 * s), a);
}`;

interface Puff {
  at: [number, number, number];
  size: number;
  drift?: [number, number, number];
  grow?: number;
  born?: number;
  life?: number;
  alpha: number;
}

function sprites(puffs: Puff[], tint: string, shade: string, seed: number): THREE.Mesh {
  const rand = rng(seed);
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  const attr = (name: string, f: (p: Puff) => number[]) =>
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(puffs.flatMap(f)), 4));
  attr('aFrom', (p) => [...p.at, p.size]);
  attr('aDrift', (p) => [...(p.drift ?? [0, 0, 0]), p.grow ?? p.size]);
  attr('aLife', (p) => [p.born ?? 0, p.life ?? 0, p.alpha, rand() * TAU]);
  geo.instanceCount = puffs.length;
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      uniforms: { ...world, uTint: { value: new THREE.Color(tint) }, uShade: { value: new THREE.Color(shade) } },
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return mesh;
}

/** Cloud banks where the ship climbs out of the city and drops back into it. */
export function buildClouds(): THREE.Mesh {
  const rand = rng(300);
  const puffs: Puff[] = [];
  for (const [from, to] of [[30, 32.4], [51.6, 53.6]] as const) {
    for (let i = 0; i < 95; i++) {
      const [x, y, z] = positionAt(from + (to - from) * rand());
      const away = 50 + rand() ** 1.5 * 520;
      const a = rand() * TAU;
      const at: Puff['at'] = [x + (rand() - 0.5) * 240, y + Math.sin(a) * away * 0.45, z + Math.cos(a) * away];
      if (at[1] < 420) continue;
      puffs.push({ at, size: 170 + rand() * 260, alpha: 0.5 + rand() * 0.35 });
    }
  }
  return sprites(puffs, '#e8a58c', '#6b5378', 4);
}

/** Dust thrown out across the pad by lift-off and landing, and steam from the deck vents. */
export function buildDust(): THREE.Mesh {
  const rand = rng(61);
  const puffs: Puff[] = [];
  const burst = (from: number, to: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const a = rand() * TAU;
      const r = 5 + rand() * 9;
      const reach = 14 + rand() * 24;
      puffs.push({
        at: [Math.cos(a) * r - 4, 0.6, Math.sin(a) * r], size: 3 + rand() * 3,
        drift: [Math.cos(a) * reach, 0.8 + rand() * 4, Math.sin(a) * reach], grow: 13 + rand() * 13,
        born: (from + (to - from) * rand()) * BAR, life: 1.8 + rand() * 1.8, alpha: 0.16 + rand() * 0.16,
      });
    }
  };
  burst(CUE.lift - 0.7, CUE.lift + 1.8, 75);
  burst(CUE.touchdown - 1.4, CUE.touchdown + 0.25, 60);
  for (const [x, z] of [[24, 12], [-22, 19], [12, -27], [-27, -8]] as const) {
    for (let t = 0.2; t < 86.5; t += 0.75) {
      if (t > 20 && t < 76) continue;
      puffs.push({
        at: [x, 0.1, z], size: 0.6, drift: [2 + rand() * 2, 5 + rand() * 3, rand() * 2 - 1], grow: 5 + rand() * 3,
        born: t, life: 3.2, alpha: 0.14,
      });
    }
  }
  return sprites(puffs, '#d9b8a2', '#59505c', 9);
}
