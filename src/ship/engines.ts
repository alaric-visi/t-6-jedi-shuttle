import * as THREE from 'three';
import { rng } from '../math.ts';
import { ENG, ST, stationX } from '../spec.ts';
import { Kit, block, extrudeX, greebles, lathe, pipe, rod, roundRect, surfaceFrame } from '../geometry.ts';
import type { ShipMaterials } from './materials.ts';

const REAR = 22.3;

export function buildEngineBlock(kit: Kit, m: ShipMaterials): void {
  const rand = rng(88);
  const outline = (inset: number) => roundRect(ENG.hw - inset, ENG.hh - inset, ENG.corner);
  kit.add(m.hull, extrudeX(outline(0), ST.engine[0], REAR, 10));
  kit.add(m.dark, extrudeX(outline(0.06), REAR, REAR + 0.02, 10));
  kit.add(m.trim, extrudeX(outline(0.05), ST.engine[0] - 0.02, ST.engine[0], 10));
  // Heat-shield ribs wrapping the block
  for (let i = 0; i < 4; i++) {
    const s = 21.35 + i * 0.24;
    kit.add(m.dark, extrudeX(outline(-0.04), s, s + 0.1, 10), { noShadow: true });
  }
  for (const face of [1, -1]) {
    deck(kit, m, rand, face);
    flank(kit, m, rand, face);
  }
  // Rear bulkhead between the nozzles
  for (const z of [-1.87, 1.87, -5.1, 5.1]) {
    greebles(kit, [m.machinery, m.steel, m.copper, m.dark], rand, [2.9, Math.abs(z) > 3 ? 0.35 : 0.6], 26, 0.3,
      surfaceFrame([stationX(REAR + 0.02), 0, z], [-1, 0, 0], [0, 1, 0]));
  }
  for (const y of [-1.55, 1.55]) {
    kit.add(m.copper, pipe([[stationX(22.4), y, -4.9], [stationX(22.5), y * 1.02, -1.9], [stationX(22.42), y, 0], [stationX(22.5), y * 1.02, 1.9], [stationX(22.4), y, 4.9]], 0.05));
  }
}

function deck(kit: Kit, m: ShipMaterials, rand: () => number, face: number): void {
  const y = face * ENG.hh;
  const put = (mat: THREE.Material, size: [number, number, number], s: number, z: number, lift = 0) =>
    kit.add(mat, block(...size, 0.03), { at: [stationX(s), y + face * lift, z], noShadow: true });
  put(m.band, [2.1, 0.08, 1.2], 20.15, 0);
  for (const z of [-3.3, 3.3]) {
    put(m.trim, [2, 0.09, 2.5], 20.2, z);
    put(m.dark, [1.3, 0.1, 1.7], 20.2, z, 0.02);
    for (let i = 0; i < 8; i++) put(m.steel, [0.06, 0.12, 1.6], 19.68 + i * 0.15, z, 0.03);
  }
  for (const z of [-1.3, 1.3]) {
    greebles(kit, [m.machinery, m.dark, m.steel, m.copper], rand, [2, 1], 22, 0.17, surfaceFrame([stationX(20.15), y, z], [0, face, 0]));
  }
}

function flank(kit: Kit, m: ShipMaterials, rand: () => number, face: number): void {
  const z = face * ENG.hw;
  kit.add(m.dark, block(1.9, 1.5, 0.1), { at: [stationX(20.3), 0, z] });
  for (let i = 0; i < 9; i++) {
    kit.add(m.steel, block(1.7, 0.05, 0.3, 0.01), { at: [stationX(20.3), -0.6 + i * 0.15, z + face * 0.1] });
  }
  kit.add(m.copper, rod(0.06, 2), { at: [stationX(20.3), 0.92, z + face * 0.06], noShadow: true });
  greebles(kit, [m.machinery, m.dark], rand, [1.8, 0.5], 12, 0.14, surfaceFrame([stationX(20.3), -1.05, z], [0, 0, face]));
}

const PLUME_VS = `
varying vec2 vUv;
varying float vRim;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vRim = abs(dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz)));
  gl_Position = projectionMatrix * mvPosition;
}`;

// uv.y runs from 0 at the tail to 1 at the nozzle.
const PLUME_FS = `
uniform float uThrust;
uniform float uTime;
uniform float uCore;
uniform vec3 uTint;
varying vec2 vUv;
varying float vRim;
void main() {
  float along = 1.0 - vUv.y;
  float flow = sin(along * 21.0 - uTime * 60.0 + sin(vUv.x * 12.566) * 1.2) * 0.5 + 0.5;
  float diamonds = pow(0.5 + 0.5 * cos(along * 28.0), 4.0) * (1.0 - along);
  float body = pow(vRim, mix(1.6, 0.8, uCore)) * pow(1.0 - along, 2.2);
  float light = body * (0.82 + 0.18 * flow + diamonds * 0.5 * uCore) * uThrust;
  gl_FragColor = vec4(mix(uTint, vec3(0.3, 0.62, 1.0), uCore * (1.0 - along)) * light * mix(0.6, 0.9, uCore), 1.0);
}`;

const COLD = new THREE.Color('#15181d');
const HOT = new THREE.Color('#7fc3ff').multiplyScalar(2.1);

/** Nozzles, turbine faces and exhaust. Returns the function that sets their power. */
export function buildThrusters(kit: Kit, m: ShipMaterials, parent: THREE.Object3D) {
  const glow = new THREE.MeshBasicMaterial();
  const fans = new THREE.Group();
  const fanKit = new Kit();
  const plumeUniforms = { uThrust: { value: 0 }, uTime: { value: 0 }, uTint: { value: new THREE.Color('#3f8dff') } };
  const plumes = [0, 1].map((core) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: PLUME_VS, fragmentShader: PLUME_FS, uniforms: { ...plumeUniforms, uCore: { value: core } },
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const geo = new THREE.CylinderGeometry(core ? 0.52 : 0.95, core ? 0.04 : 0.3, 1, 28, 12, true)
      .translate(0, -0.5, 0).rotateZ(-Math.PI / 2);
    const mesh = new THREE.InstancedMesh(geo, mat, ENG.engZ.length);
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  });

  for (const z of ENG.engZ) {
    const r = ENG.engR;
    const at: [number, number, number] = [0, 0, z];
    kit.add(m.nozzle, lathe([[22, r * 0.92], [22.3, r], [22.62, r], [22.8, r * 0.96], [22.8, r * 0.86], [22.35, r * 0.74], [22.1, r * 0.72]], 56), { at });
    kit.add(m.copper, lathe([[22.5, r * 0.82], [22.55, r * 0.78], [22.6, r * 0.82]], 48), { at, noShadow: true });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const [cy, cz] = [Math.cos(a), Math.sin(a)];
      kit.add(i % 2 ? m.machinery : m.nozzle, block(0.62, 0.07, 0.26, 0.02), {
        at: [stationX(22.6), cy * (r + 0.02), z + cz * (r + 0.02)], rot: [a, 0, 0], noShadow: true,
      });
      kit.add(m.frame, block(0.4, 0.05, 0.1, 0.01), {
        at: [stationX(22.6), cy * r * 0.86, z + cz * r * 0.86], rot: [a, 0, 0], noShadow: true,
      });
    }
    kit.add(m.nozzle, lathe([[REAR, r * 0.3], [22.6, r * 0.22], [22.95, 0]], 24), { at });
    const disc = new THREE.Mesh(new THREE.RingGeometry(r * 0.2, r * 0.74, 48), glow);
    disc.rotation.y = -Math.PI / 2;
    disc.position.set(stationX(REAR + 0.05), 0, z);
    fans.add(disc);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      fanKit.add(m.frame, block(0.1, r * 0.48, 0.05, 0.01), {
        at: [stationX(REAR + 0.14), Math.cos(a) * r * 0.5, z + Math.sin(a) * r * 0.5], rot: [a, 0.4, 0], noShadow: true,
      });
    }
  }
  fanKit.build(fans);
  parent.add(fans);

  const light = new THREE.PointLight('#7fb8ff', 0, 60, 1.6);
  light.position.set(stationX(25.5), 0, 0);
  parent.add(light);

  const place = new THREE.Matrix4();
  return (throttle: number, time: number): void => {
    glow.color.copy(COLD).lerp(HOT, Math.min(1.4, throttle * 1.3));
    plumeUniforms.uThrust.value = Math.min(1.3, throttle * 1.5);
    plumeUniforms.uTime.value = time;
    light.intensity = throttle * 130;
    plumes.forEach((mesh, core) => {
      mesh.visible = throttle > 0.01;
      ENG.engZ.forEach((z, i) => {
        const length = (core ? 5.5 : 9.5) * throttle * (1 + 0.05 * Math.sin(time * 71 + i * 2));
        mesh.setMatrixAt(i, place.makeScale(length, 1, 1).setPosition(stationX(REAR + 0.2), 0, z));
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  };
}
