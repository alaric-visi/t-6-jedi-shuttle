import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Show } from './show.ts';

const VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const DOWN = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
vec3 tap(vec2 o) {
  vec3 c = min(texture2D(tInput, vUv + o * uTexel).rgb, vec3(24.0));
  if (uThreshold <= 0.0) return c;
  float l = max(c.r, max(c.g, c.b));
  // Weighting by brightness stops single hot pixels from flickering.
  return c * smoothstep(uThreshold, uThreshold * 2.0, l) / (1.0 + l * 0.12);
}
void main() {
  vec3 c = tap(vec2(0.0)) * 0.25;
  c += (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
  c += (tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, -2.0)) + tap(vec2(0.0, 2.0))) * 0.0625;
  gl_FragColor = vec4(c, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tInput, vUv).rgb * 0.25;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i == 0 ? 1.0 : (i == 1 ? -1.0 : 0.0), i == 2 ? 1.0 : (i == 3 ? -1.0 : 0.0));
    vec2 d = vec2(i < 2 ? 1.0 : -1.0, (i == 0 || i == 3) ? 1.0 : -1.0);
    c += texture2D(tInput, vUv + o * uTexel).rgb * 0.125 + texture2D(tInput, vUv + d * uTexel).rgb * 0.0625;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const FINISH = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform vec2 uSize;
uniform float uTime;
uniform float uGlitch;
uniform float uWhite;
uniform float uFlash;
uniform float uHeat;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec2 uv = vUv;
  vec2 fromCentre = uv - 0.5;
  float step24 = floor(uTime * 24.0);
  if (uGlitch > 0.01) {
    // Torn bands and displaced blocks, held for one film frame at a time
    float row = floor(uv.y * mix(10.0, 46.0, hash(vec2(step24, 3.0))));
    float tear = step(1.0 - 0.5 * uGlitch, hash(vec2(row, step24)));
    uv.x += tear * (hash(vec2(step24, row)) - 0.5) * 0.22 * uGlitch;
    vec2 cell = floor(uv * vec2(16.0, 9.0));
    float hit = step(1.0 - 0.14 * uGlitch, hash(cell + step24));
    uv += hit * (vec2(hash(cell + 7.0), hash(cell + 13.0)) - 0.5) * 0.12 * uGlitch;
    uv = clamp(uv, 0.001, 0.999);
  }
  vec2 split = fromCentre * dot(fromCentre, fromCentre) * 0.006 + vec2(0.014 * uGlitch, 0.0);
  vec3 c = vec3(texture2D(tScene, uv + split).r, texture2D(tScene, uv).g, texture2D(tScene, uv - split).b);
  c = max(c, 0.0) + texture2D(tBloom, uv).rgb * 0.2;

  c += vec3(1.0, 0.3, 0.08) * uHeat * 0.35 * pow(length(fromCentre) * 1.35, 3.0);
  c = mix(c, vec3(0.86, 0.62, 0.56), uWhite);
  c += vec3(0.85, 0.93, 1.1) * uFlash * 5.0;

  c = aces(c * 0.92);
  c = pow(c, vec3(0.4545));
  // Cool shadows, warm highlights, a little contrast
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
  c += mix(vec3(-0.006, 0.002, 0.016), vec3(0.012, 0.003, -0.012), l);
  c = mix(vec3(l), c, 1.08);
  c *= 1.0 - 0.42 * pow(length(fromCentre * vec2(1.0, 0.9)) * 1.3, 2.6);
  if (uGlitch > 0.01) c *= 1.0 - 0.22 * uGlitch * step(0.5, fract(vUv.y * uSize.y / 4.0));
  c += (hash(vUv * uSize + fract(uTime) * 91.0) - 0.5) * 0.022;
  gl_FragColor = vec4(c, 1.0);
}`;

const LEVELS = 5;

export interface Post {
  /** Sizes are in real pixels. */
  resize: (w: number, h: number, samples: number) => void;
  render: (scene: THREE.Scene, camera: THREE.Camera, show: Show) => void;
}

/** One multisampled HDR buffer, a five-step bloom, and a single finishing pass. */
export function createPost(renderer: THREE.WebGLRenderer): Post {
  // Packed 11-bit floats: half the memory and bandwidth of half-float RGBA, and measurably faster.
  const format = renderer.extensions.has('EXT_color_buffer_float')
    ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F' as const }
    : { type: THREE.HalfFloatType };
  const target = (depthBuffer: boolean, samples = 0) =>
    new THREE.WebGLRenderTarget(1, 1, { ...format, depthBuffer, samples });
  let main = target(true);
  const mips = Array.from({ length: LEVELS }, () => target(false));
  const quad = new FullScreenQuad();
  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) =>
    new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, blending, depthTest: false, depthWrite: false });
  const down = pass(DOWN, { tInput: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 } });
  const up = pass(UP, { tInput: { value: null }, uTexel: { value: new THREE.Vector2() } }, THREE.AdditiveBlending);
  const finish = pass(FINISH, {
    tScene: { value: null }, tBloom: { value: mips[0].texture }, uSize: { value: new THREE.Vector2() },
    uTime: { value: 0 }, uGlitch: { value: 0 }, uWhite: { value: 0 }, uFlash: { value: 0 }, uHeat: { value: 0 },
  });

  const draw = (mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => {
    quad.material = mat;
    renderer.setRenderTarget(to);
    quad.render(renderer);
  };
  const feed = (mat: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget) => {
    mat.uniforms.tInput.value = from.texture;
    mat.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
  };

  return {
    resize(w, h, samples) {
      if (main.samples !== samples) {
        main.dispose();
        main = target(true, samples);
      }
      main.setSize(w, h);
      mips.forEach((mip, i) => mip.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
      finish.uniforms.uSize.value.set(w, h);
    },
    render(scene, camera, { t, fx }) {
      renderer.autoClear = true;
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      renderer.autoClear = false;
      mips.forEach((mip, i) => {
        feed(down, i ? mips[i - 1] : main);
        down.uniforms.uThreshold.value = i ? 0 : 1.05;
        draw(down, mip);
      });
      for (let i = LEVELS - 1; i > 0; i--) {
        feed(up, mips[i]);
        draw(up, mips[i - 1]);
      }
      const u = finish.uniforms;
      u.tScene.value = main.texture;
      u.uTime.value = t;
      u.uGlitch.value = fx.glitch;
      u.uWhite.value = fx.whiteout;
      u.uFlash.value = fx.flash;
      u.uHeat.value = fx.plasma;
      draw(finish, null);
    },
  };
}
