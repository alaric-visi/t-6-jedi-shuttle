import * as THREE from 'three';
import { world } from '../world/atmosphere.ts';

const VS = /* glsl */ `
varying vec3 vP;
varying float vRim;
void main() {
  vP = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;

// position.x runs from 1 at the nose to -1 at the open tail of the sheath.
const FS = /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
uniform float uHeat;
varying vec3 vP;
varying float vRim;
void main() {
  float around = atan(vP.z, vP.y) / 6.28318;
  float flow = texture2D(uNoise, vec2(around * 4.0, vP.x * 0.22 + uTime * 1.1)).a;
  float fine = texture2D(uNoise, vec2(around * 9.0, vP.x * 0.12 + uTime * 1.9)).b;
  // Brightest just behind the nose. Fades at the silhouette and the pole, so no shell edge shows.
  float body = smoothstep(-0.9, 0.35, vP.x) * (1.0 - smoothstep(0.72, 0.97, vP.x)) * (1.0 - smoothstep(0.45, 1.0, vRim));
  float light = body * pow(flow, 5.0) * (0.4 + 1.6 * fine);
  vec3 c = mix(vec3(1.5, 0.26, 0.06), vec3(2.0, 1.0, 0.42), flow * flow * fine);
  gl_FragColor = vec4(c * light * uHeat, 1.0);
}`;

/** The glowing sheath of air pushed ahead of the ship on re-entry. */
export function buildShock(parent: THREE.Object3D): (heat: number) => void {
  const uHeat = { value: 0 };
  const sheath = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 40),
    new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, uniforms: { uNoise: world.uNoise, uTime: world.uTime, uHeat },
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.FrontSide,
    }),
  );
  sheath.scale.set(28, 19, 9);
  sheath.position.x = -14;
  sheath.renderOrder = 19;
  parent.add(sheath);
  return (heat) => {
    uHeat.value = heat;
    sheath.visible = heat > 0.01;
  };
}
