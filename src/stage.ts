import * as THREE from 'three';
import { clamp } from './math.ts';
import { createPost } from './post.ts';
import type { Tier } from './quality.ts';
import { buildShip } from './ship/index.ts';
import type { Show } from './show.ts';
import type { Zone } from './timeline.ts';
import { HAZE, SUN_DIR } from './world/atmosphere.ts';
import { buildWorld } from './world/index.ts';

const LIGHT: Record<Zone, { sun: string; power: number; ambient: number }> = {
  city: { sun: '#ffc890', power: 3.6, ambient: 0.75 },
  orbit: { sun: '#fff4e6', power: 4.2, ambient: 0.5 },
  hyper: { sun: '#9cc8ff', power: 2.2, ambient: 1.3 },
};

/** Half the width of the shadowed area. Covers the ship and the pad around it. */
const SHADOW_REACH = 25;

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  resize: (width: number, height: number, tier: Tier) => void;
  draw: (show: Show) => void;
  /** Average milliseconds per frame, waiting for the GPU to finish. */
  measure: (show: Show, frames: number) => number;
  /** Compiles every shader the given moments need. */
  warm: (moments: readonly Show[]) => Promise<void>;
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(HAZE, 150, 3200);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.3, 16000);
  const post = createPost(renderer);
  const world = buildWorld(scene, renderer);
  const ship = buildShip();
  scene.add(ship.root);

  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 1, far: 160,
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);
  const aimSun = shadowFollower(sun);

  let aspectFov = 1;

  function draw(show: Show): void {
    const { zone, cam, ship: pose } = show;
    const light = LIGHT[zone];
    sun.color.set(light.sun);
    sun.intensity = light.power;
    scene.environmentIntensity = light.ambient;
    fog.far = zone === 'city' ? 3200 : 1e6;
    fog.near = zone === 'city' ? 150 : 9e5;

    ship.update(show);
    world.update(show);
    aimSun(pose.pos);

    camera.position.copy(cam.eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(cam.target);
    camera.rotateZ(cam.roll);
    camera.fov = (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * aspectFov) * 180) / Math.PI;
    camera.near = clamp(cam.eye.distanceTo(pose.pos) * 0.025, 0.15, 2);
    camera.updateProjectionMatrix();

    renderer.info.reset();
    post.render(scene, camera, show);
  }

  return {
    renderer,
    scene,
    draw,
    resize(width, height, tier) {
      const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(tier.pixels / (width * height)));
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      post.resize(size.x, size.y, tier.samples);
      camera.aspect = width / height;
      // Narrower than 16:9: widen the lens. The cameras also pull back.
      aspectFov = clamp((16 / 9 / camera.aspect) ** 0.75, 1, 1.6);
      if (sun.shadow.mapSize.x !== tier.shadow) {
        sun.shadow.mapSize.set(tier.shadow, tier.shadow);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    },
    measure(show, frames) {
      const gl = renderer.getContext();
      const pixel = new Uint8Array(4);
      const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      // The first frame after a resize also pays for new buffers, so it is not timed.
      draw(show);
      finish();
      const start = performance.now();
      for (let i = 0; i < frames; i++) draw(show);
      finish();
      return (performance.now() - start) / frames;
    },
    async warm(moments) {
      for (const show of moments) {
        ship.update(show);
        world.update(show);
        await renderer.compileAsync(scene, camera);
        draw(show);
      }
    },
  };
}

/** Keeps the shadow map centred on the ship, moving in whole texels so edges do not shimmer. */
function shadowFollower(sun: THREE.DirectionalLight): (centre: THREE.Vector3) => void {
  const across = new THREE.Vector3(0, 1, 0).cross(SUN_DIR).normalize();
  const over = SUN_DIR.clone().cross(across);
  return (centre) => {
    const texel = (2 * SHADOW_REACH) / sun.shadow.mapSize.x;
    const snap = (axis: THREE.Vector3) => Math.round(centre.dot(axis) / texel) * texel;
    sun.target.position
      .copy(across)
      .multiplyScalar(snap(across))
      .addScaledVector(over, snap(over))
      .addScaledVector(SUN_DIR, centre.dot(SUN_DIR));
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 80);
  };
}
