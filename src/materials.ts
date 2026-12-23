import * as THREE from 'three';
import { hullDetailMap } from './textures.ts';

/** Live values shared by every detailed surface. */
export const surface = {
  uDetail: { value: null as THREE.Texture | null },
  uXray: { value: 0 },
  uPlasma: { value: 0 },
  /** World-space cutaway plane. Points above it are clipped, and the edge glows. */
  uCut: { value: new THREE.Vector4(0, -1, 0, 1e4) },
};

export interface Detail {
  /** Texture repeats per ship unit. */
  scale?: number;
  bump?: number;
  tone?: number;
  /** Responds to x-ray and re-entry heating. */
  skin?: boolean;
  /** Draws a bright rim where the cutaway slices it. */
  edge?: boolean;
}

const VERTEX_HEAD = 'varying vec3 vObjP;\nvarying vec3 vObjN;\nvarying vec3 vWorldP;\nvoid main() {';
const VERTEX_BODY = `#include <begin_vertex>
  vObjP = position;
  vObjN = normal;
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  vWorldP = (modelMatrix * wp).xyz;`;

const FRAGMENT_HEAD = `
varying vec3 vObjP;
varying vec3 vObjN;
varying vec3 vWorldP;
uniform sampler2D uDetail;
uniform vec4 uCut;
uniform vec4 uAmount; // scale, bump, tone, edge
uniform float uXray;
uniform float uPlasma;
uniform mat3 normalMatrix;
vec4 dX, dY, dZ, dMix;
vec3 dW;
void main() {`;

// Three projections of one texture, weighted by the surface direction. No UVs needed on any part.
// Most surfaces face one axis, so projections with no say in the result are skipped.
const SAMPLE = `#include <color_fragment>
  dW = pow(abs(normalize(vObjN)), vec3(6.0));
  dW /= dW.x + dW.y + dW.z;
  vec3 dP = vObjP * uAmount.x;
  vec3 dPx = dFdx(dP);
  vec3 dPy = dFdy(dP);
  dX = dY = dZ = vec4(0.5, 0.5, 0.76, 0.5);
  if (dW.x > 0.06) dX = textureGrad(uDetail, dP.zy, dPx.zy, dPy.zy);
  if (dW.y > 0.06) dY = textureGrad(uDetail, dP.xz, dPx.xz, dPy.xz);
  if (dW.z > 0.06) dZ = textureGrad(uDetail, dP.xy, dPx.xy, dPy.xy);
  dMix = dX * dW.x + dY * dW.y + dZ * dW.z;
  float dGrime = texture2D(uDetail, (dP.xy + dP.zz) * 0.19).a;
  diffuseColor.rgb *= mix(1.0, dMix.b * 1.32 * (0.84 + 0.3 * dGrime), uAmount.z);`;

const ROUGHNESS = `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + (dMix.a - 0.5) * 0.45 * uAmount.z, 0.08, 1.0);`;

const NORMAL = `#include <normal_fragment_maps>
  #ifndef USE_INSTANCING
  {
    vec3 n = normalize(vObjN);
    vec2 nx = dX.rg * 2.0 - 1.0;
    vec2 ny = dY.rg * 2.0 - 1.0;
    vec2 nz = dZ.rg * 2.0 - 1.0;
    n += uAmount.y * (vec3(0.0, nx.y, nx.x) * dW.x + vec3(ny.x, 0.0, ny.y) * dW.y + vec3(nz, 0.0) * dW.z);
    normal = normalize(normalMatrix * n);
    #ifdef DOUBLE_SIDED
      normal *= faceDirection;
    #endif
  }
  #endif
  #ifdef SKIN
    float rim = pow(clamp(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.4);
    float seam = 1.0 - smoothstep(0.35, 0.6, dMix.b);
    vec4 ghost = vec4(vec3(0.2, 0.62, 1.0) * (0.35 + rim * 1.5 + seam), 0.05 + 0.5 * rim + 0.2 * seam);
    // The x-ray stacks many see-through layers, so skip lighting them once it has fully faded in.
    if (uXray > 0.995) {
      gl_FragColor = ghost;
      return;
    }
  #endif`;

const FINISH = `
  if (uAmount.w > 0.0) {
    float slice = dot(vWorldP, uCut.xyz) + uCut.w;
    outgoingLight += vec3(0.25, 0.75, 1.6) * (1.0 - smoothstep(0.0, 0.05, slice));
  }
  #ifdef SKIN
    outgoingLight = mix(outgoingLight, ghost.rgb, uXray);
    diffuseColor.a = mix(diffuseColor.a, ghost.a, uXray);
    float front = clamp(normalize(vObjN).x * 0.75 + 0.35, 0.0, 1.0);
    outgoingLight += uPlasma * vec3(2.6, 0.62, 0.12) * front * front * (0.45 + 0.55 * dMix.a);
  #endif
  #include <opaque_fragment>`;

/** Adds plating, wear, x-ray, heating and cut edges to a standard material. */
export function detailed<T extends THREE.MeshStandardMaterial>(mat: T, detail: Detail = {}): T {
  const { scale = 0.15, bump = 0.55, tone = 1, skin = false, edge = false } = detail;
  surface.uDetail.value ??= hullDetailMap();
  const uAmount = { value: new THREE.Vector4(scale, bump, tone, edge ? 1 : 0) };
  if (skin) mat.defines = { ...mat.defines, SKIN: '' };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surface, { uAmount });
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', VERTEX_HEAD)
      .replace('#include <begin_vertex>', VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', FRAGMENT_HEAD)
      .replace('#include <color_fragment>', SAMPLE)
      .replace('#include <roughnessmap_fragment>', ROUGHNESS)
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <opaque_fragment>', FINISH);
  };
  mat.customProgramCacheKey = () => 'detailed';
  return mat;
}

/** An unlit light source. Values above 1 bloom. */
export const lamp = (color: string, power: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), toneMapped: false });
