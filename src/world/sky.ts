import * as THREE from 'three';
import { ATMOSPHERE, world } from './atmosphere.ts';

const VS = /* glsl */ `
varying vec3 vRay;
void main() {
  gl_Position = vec4(position.xy, 1.0, 1.0);
  vec3 ray = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
  vRay = transpose(mat3(viewMatrix)) * ray;
}`;

const DUSK = /* glsl */ `${ATMOSPHERE}
varying vec3 vRay;
void main() {
  vec3 d = normalize(vRay);
  vec3 c = skyColor(d);
  // Two high cloud layers. The drift is a circle, so the sky returns to where it began.
  if (d.y > 0.01) {
    vec2 drift = 0.02 * vec2(cos(uLoop * 6.28318), sin(uLoop * 6.28318));
    vec2 p = d.xz / (d.y + 0.16);
    float a = texture2D(uNoise, p * vec2(0.05, 0.16) + drift).r;
    float b = texture2D(uNoise, p * vec2(0.13, 0.31) - drift).a;
    float cloud = smoothstep(0.5, 0.78, a * 0.72 + b * 0.32) * smoothstep(0.01, 0.12, d.y);
    float s = max(dot(d, uSun), 0.0);
    c = mix(c, mix(vec3(0.3, 0.17, 0.27), vec3(1.7, 0.72, 0.36), pow(s, 3.0)), cloud * 0.62);
  }
  float s = max(dot(d, uSun), 0.0);
  c += vec3(14.0, 7.5, 3.6) * smoothstep(0.99955, 0.9998, s);
  // A pale moon with a lit limb
  vec3 m = normalize(vec3(-0.55, 0.5, -0.67));
  float disc = acos(clamp(dot(d, m), -1.0, 1.0)) / 0.085;
  if (disc < 1.0) {
    vec3 side = normalize(d - m * dot(d, m));
    vec3 n = normalize(side * disc - m * sqrt(1.0 - disc * disc));
    float lit = max(dot(n, normalize(uSun + vec3(0.0, 0.5, 0.0))), 0.0);
    float rock = texture2D(uNoise, n.xy * 0.35).r;
    c += vec3(0.6, 0.62, 0.72) * lit * (0.5 + rock) * smoothstep(1.0, 0.95, disc);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const SPACE = /* glsl */ `${ATMOSPHERE}
varying vec3 vRay;
void main() {
  vec3 d = normalize(vRay);
  float a = texture2D(uNoise, d.xy * 0.32 + d.z * 0.17).g;
  float b = texture2D(uNoise, d.zy * 0.55 + d.x * 0.21).a;
  float band = exp(-pow((d.y * 0.8 + d.z * 0.45 + (a - 0.5) * 0.5) * 2.4, 2.0));
  vec3 c = vec3(0.004, 0.006, 0.014);
  c += band * (vec3(0.07, 0.035, 0.11) * a * a + vec3(0.02, 0.07, 0.11) * b * b * b) * 0.42;
  c += vec3(0.1, 0.03, 0.05) * pow(max(b - 0.62, 0.0) * 2.2, 2.0) * band;
  float s = max(dot(d, uSun), 0.0);
  c += vec3(22.0, 19.0, 15.0) * smoothstep(0.99965, 0.99985, s) + vec3(1.0, 0.75, 0.5) * (0.5 * pow(s, 600.0) + 0.06 * pow(s, 12.0));
  gl_FragColor = vec4(c, 1.0);
}`;

const TUNNEL = /* glsl */ `${ATMOSPHERE}
varying vec3 vRay;
void main() {
  vec3 d = normalize(vRay);
  float r = length(d.yz);
  float angle = atan(d.z, d.y);
  // Depth down the tube: rushes toward the viewer ahead and away behind.
  float depth = d.x / max(r, 0.02);
  float spin = angle / 6.28318 + 0.015 * depth;
  float rush = uTime * 1.7;
  float a = texture2D(uNoise, vec2(spin * 3.0, depth * 0.055 + rush * 0.35)).a;
  float b = texture2D(uNoise, vec2(spin * 8.0, depth * 0.02 + rush * 0.22)).b;
  float c1 = texture2D(uNoise, vec2(spin * 2.0 + 0.3, depth * 0.03 + rush * 0.12)).r;
  float streak = pow(b, 5.0) * 5.0;
  float cloud = smoothstep(0.42, 0.95, a * 0.75 + c1 * 0.35);
  vec3 c = mix(vec3(0.006, 0.02, 0.09), vec3(0.035, 0.17, 0.68), cloud);
  c += vec3(0.3, 0.55, 1.0) * streak * cloud * 0.7;
  c += vec3(0.32, 0.12, 0.7) * smoothstep(0.55, 0.8, c1) * 0.4;
  float core = exp(-r * 11.0);
  c = mix(c, vec3(0.75, 0.9, 1.25) * (0.8 + 0.8 * uBeat), core * step(0.0, d.x));
  c = mix(c, vec3(0.02, 0.06, 0.2), core * step(d.x, 0.0) * 0.8);
  gl_FragColor = vec4(c, 1.0);
}`;

const SHADERS = { city: DUSK, orbit: SPACE, hyper: TUNNEL } as const;

/** A full-screen background, drawn from the view direction alone. */
export function buildSky(kind: keyof typeof SHADERS): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: SHADERS[kind], uniforms: world,
      depthWrite: false, depthFunc: THREE.LessEqualDepth, side: THREE.DoubleSide,
    }),
  );
  mesh.frustumCulled = false;
  // Drawn after solid objects, so hidden sky pixels are never shaded.
  mesh.renderOrder = 10;
  return mesh;
}
