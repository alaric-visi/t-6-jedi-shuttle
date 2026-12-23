import * as THREE from 'three';
import type { Show } from '../show.ts';
import { LOOP, type Zone } from '../timeline.ts';
import { noiseMap } from '../textures.ts';
import { world } from './atmosphere.ts';
import { buildCity } from './city.ts';
import { buildOrbit } from './orbit.ts';
import { buildPad } from './pad.ts';
import { buildClouds, buildDust } from './puffs.ts';
import { buildSky } from './sky.ts';
import { buildStreaks } from './streaks.ts';
import { buildTraffic } from './traffic.ts';

export interface World {
  update: (show: Show) => void;
}

const ZONES: readonly Zone[] = ['city', 'orbit', 'hyper'];

/** Three zones, one visible at a time. */
export function buildWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer): World {
  world.uNoise.value = noiseMap();
  const zones = Object.fromEntries(ZONES.map((z) => [z, new THREE.Group()])) as Record<Zone, THREE.Group>;
  const reflections = Object.fromEntries(ZONES.map((z) => [z, reflectionMap(renderer, z)])) as Record<Zone, THREE.Texture>;
  for (const z of ZONES) zones[z].add(buildSky(z));

  const pad = buildPad();
  const [clouds, dust] = [buildClouds(), buildDust()];
  zones.city.add(buildCity(), buildTraffic(), pad.group, clouds, dust);
  const orbit = buildOrbit();
  zones.orbit.add(orbit.group);
  const streaks = buildStreaks();
  scene.add(...Object.values(zones), streaks.mesh);

  return {
    update({ t, b, zone, fx, ship }) {
      world.uTime.value = t;
      world.uLoop.value = t / LOOP;
      world.uBeat.value = fx.beat;
      for (const z of ZONES) zones[z].visible = z === zone;
      scene.environment = reflections[zone];
      pad.group.visible = Math.abs(ship.pos.x) < 1600;
      dust.visible = pad.group.visible;
      clouds.visible = ship.pos.y > 250;
      pad.update(fx.beat);
      orbit.update(b);
      streaks.setStretch(zone === 'hyper' ? 1 : fx.stretch);
    },
  };
}

/** The zone's own sky plus studio soft boxes, so the paint always has something to reflect. */
function reflectionMap(renderer: THREE.WebGLRenderer, zone: Zone): THREE.Texture {
  const env = new THREE.Scene();
  env.add(buildSky(zone));
  const panel = (w: number, h: number, at: [number, number, number], color: THREE.ColorRepresentation, power: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
  };
  const key = { city: '#ffd9b8', orbit: '#dfe9ff', hyper: '#8fc0ff' }[zone];
  panel(12, 8, [0, 14, 2], key, zone === 'city' ? 1.7 : 1.2);
  panel(3, 12, [-13, 5, 7], key, 1.6);
  panel(14, 1.6, [2, 3, 14], key, 1.3);
  // Cool rim from behind and to the side
  panel(5, 10, [-11, 4, 10], '#8f9dff', zone === 'hyper' ? 3 : 2);
  if (zone === 'city') panel(60, 60, [0, -12, 0], '#4a3230', 1);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(env, 0.015, 0.1, 100);
  pmrem.dispose();
  return texture;
}
