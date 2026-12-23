import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(0.62, 0.42, -0.66).normalize();
export const HAZE = new THREE.Color(0.52, 0.27, 0.22);

/** Uniforms every world shader shares. */
export const world = {
  uSun: { value: SUN_DIR },
  uNoise: { value: null as THREE.Texture | null },
  /** Loop time in seconds, and as a fraction of the loop. */
  uTime: { value: 0 },
  uLoop: { value: 0 },
  uBeat: { value: 0 },
};

/** Dusk sky and the haze that matches it, so far towers fade into exactly the colour behind them. */
export const ATMOSPHERE = /* glsl */ `
uniform vec3 uSun;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uLoop;
uniform float uBeat;

vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0);
  float toSun = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSun.xz));
  vec3 horizon = mix(vec3(0.34, 0.2, 0.34), vec3(1.05, 0.44, 0.19), toSun * toSun);
  vec3 middle = mix(vec3(0.1, 0.11, 0.26), vec3(0.4, 0.24, 0.36), toSun);
  vec3 c = mix(horizon, middle, smoothstep(0.0, 0.26, h));
  c = mix(c, vec3(0.022, 0.045, 0.13), smoothstep(0.14, 0.8, h));
  float s = max(dot(d, uSun), 0.0);
  return c * 0.8 + vec3(1.0, 0.5, 0.22) * (0.35 * pow(s, 8.0) + 0.6 * pow(s, 64.0));
}

vec3 haze(vec3 col, vec3 p) {
  vec3 ray = p - cameraPosition;
  float dist = length(ray);
  ray /= dist;
  float low = exp(-max(p.y + 700.0, 0.0) / 240.0);
  float fog = 1.0 - exp(-dist * (0.00034 + 0.0016 * low));
  vec3 air = mix(skyColor(vec3(ray.x, max(ray.y, 0.0) * 0.6, ray.z)) * 0.82, vec3(0.46, 0.2, 0.13), low * 0.7);
  return mix(col, air, fog);
}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
`;
