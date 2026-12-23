import * as THREE from 'three';
import { rng } from '../math.ts';
import { positionAt } from '../flight.ts';
import { ATMOSPHERE, world } from './atmosphere.ts';
import { CITY } from './layout.ts';

const VS = /* glsl */ `
uniform float uLoop;
attribute vec3 aStart;
attribute vec3 aSpan;
attribute vec3 aRide; // phase, whole laps per loop, size
varying vec3 vP;
varying float vNose;
varying float vFacing;
void main() {
  vec3 dir = normalize(aSpan);
  float k = fract(aRide.x + aRide.y * uLoop);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), dir));
  vec3 local = position * aRide.z;
  vec3 p = aStart + aSpan * k + dir * local.x * 5.5 + vec3(0.0, local.y * 0.9, 0.0) + side * local.z * 1.6;
  vP = p;
  vNose = position.x;
  vFacing = dot(dir, normalize(cameraPosition - p));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FS = /* glsl */ `${ATMOSPHERE}
varying vec3 vP;
varying float vNose;
varying float vFacing;
void main() {
  float head = smoothstep(0.38, 0.5, vNose);
  float tail = smoothstep(0.38, 0.5, -vNose);
  vec3 c = vec3(0.035, 0.04, 0.05);
  c += head * vec3(1.0, 0.86, 0.66) * (1.0 + 6.0 * max(vFacing, 0.0));
  c += tail * vec3(1.0, 0.09, 0.04) * (1.0 + 4.0 * max(-vFacing, 0.0));
  gl_FragColor = vec4(haze(c, vP), 1.0);
}`;

/** Thousands of speeders in one draw call. Each completes whole laps per loop, so traffic is seamless too. */
export function buildTraffic(perLane = 26): THREE.Mesh {
  const rand = rng(404);
  const [x0, x1] = CITY.x;
  const { pitch, z: zMax } = CITY.near;
  const lanes: { start: THREE.Vector3; span: THREE.Vector3 }[] = [];
  const add = (a: [number, number, number], b: [number, number, number]) => {
    const [from, to] = rand() < 0.5 ? [a, b] : [b, a];
    const start = new THREE.Vector3(...from);
    lanes.push({ start, span: new THREE.Vector3(...to).sub(start) });
  };
  // Cross streets, well above or below the ship where they meet its path
  const track = Array.from({ length: 640 }, (_, i) => positionAt(i < 480 ? 12 + i / 24 : 52 + (i - 480) / 16));
  for (let x = x0 + pitch / 2; x < x1; x += pitch) {
    const near = track.filter(([px]) => Math.abs(px - x) < 60).map(([, y]) => y);
    const low = Math.min(...near, 0);
    const high = Math.max(...near, 0);
    if (Math.abs(x) > 130) add([x, high + 60 + rand() * 40, -zMax], [x, high + 60 + rand() * 40, zMax]);
    for (let i = 0; i < 2; i++) {
      const y = low - 75 - rand() * 160;
      add([x + rand() * 8 - 4, y, -zMax], [x + rand() * 8 - 4, y, zMax]);
    }
  }
  // Long avenues
  for (let z = -zMax + pitch / 2; z < zMax; z += pitch) {
    if (Math.abs(z) < 170) continue;
    for (let i = 0; i < 4; i++) {
      const y = -260 + i * 85 + rand() * 40;
      add([x0, y, z + rand() * 10 - 5], [x1, y, z + rand() * 10 - 5]);
    }
  }

  const start: number[] = [];
  const span: number[] = [];
  const ride: number[] = [];
  for (const lane of lanes) {
    const long = lane.span.length();
    const laps = Math.max(1, Math.round((long > 3000 ? 0.9 : 3.4) + rand()));
    const count = Math.round(perLane * Math.min(4, long / 1500));
    for (let i = 0; i < count; i++) {
      start.push(...lane.start);
      span.push(...lane.span);
      ride.push(rand(), laps, 0.8 + rand() * 0.7);
    }
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute('position', box.attributes.position);
  geo.setAttribute('aStart', new THREE.InstancedBufferAttribute(new Float32Array(start), 3));
  geo.setAttribute('aSpan', new THREE.InstancedBufferAttribute(new Float32Array(span), 3));
  geo.setAttribute('aRide', new THREE.InstancedBufferAttribute(new Float32Array(ride), 3));
  geo.instanceCount = ride.length / 3;
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: world }));
  mesh.frustumCulled = false;
  return mesh;
}
