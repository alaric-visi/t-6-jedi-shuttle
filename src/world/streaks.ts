import * as THREE from 'three';
import { TAU, rng } from '../math.ts';
import { world } from './atmosphere.ts';

const VS = /* glsl */ `
uniform float uTime;
uniform float uStretch;
attribute vec4 aLine; // x, radius, angle, brightness
varying float vAlong;
varying float vLight;
void main() {
  const float span = 700.0;
  float x = mod(aLine.x - uTime * 420.0, span) - span * 0.5;
  vec3 at = vec3(x, cos(aLine.z) * aLine.y, sin(aLine.z) * aLine.y) + cameraPosition;
  vec3 side = normalize(cross(vec3(1.0, 0.0, 0.0), cameraPosition - at));
  float width = 0.1 + 0.0011 * distance(at, cameraPosition);
  vec3 p = at + vec3(position.x * (1.0 + uStretch * 130.0), 0.0, 0.0) + side * position.y * width;
  vAlong = position.x;
  vLight = aLine.w * uStretch * (1.0 - smoothstep(250.0, 345.0, abs(x)));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FS = /* glsl */ `
varying float vAlong;
varying float vLight;
void main() {
  gl_FragColor = vec4(vec3(0.6, 0.82, 1.25) * vLight * (1.0 - abs(vAlong) * 2.0), 1.0);
}`;

/** Light lines rushing past the camera. Stretch 0 hides them. */
export function buildStreaks(count = 700): { mesh: THREE.Mesh; setStretch: (k: number) => void } {
  const rand = rng(55);
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  const lines = Array.from({ length: count }, () => [rand() * 700, 12 + rand() ** 1.6 * 190, rand() * TAU, 0.2 + rand() ** 3 * 1.8]).flat();
  geo.setAttribute('aLine', new THREE.InstancedBufferAttribute(new Float32Array(lines), 4));
  geo.instanceCount = count;
  const uStretch = { value: 0 };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, uniforms: { uTime: world.uTime, uStretch },
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 18;
  return {
    mesh,
    setStretch(k) {
      uStretch.value = k;
      mesh.visible = k > 0.01;
    },
  };
}
