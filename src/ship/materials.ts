import * as THREE from 'three';
import { detailed, lamp, surface, type Detail } from '../materials.ts';

const PAINT = {
  hull: '#e6e0d5',
  red: '#9c211d',
  grey: '#8d9096',
  dark: '#3a3e45',
  steel: '#b4b0a7',
} as const;

const ACCENT = new THREE.Color('#2b6fd8');

export type ShipMaterials = ReturnType<typeof shipMaterials>;

export function shipMaterials() {
  const cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e4);
  const make = (
    color: string,
    opts: THREE.MeshStandardMaterialParameters = {},
    detail: Detail = {},
  ): THREE.MeshStandardMaterial =>
    detailed(new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1, ...opts }), detail);

  /** Outer skin: fades in the x-ray pass and heats up on re-entry. */
  const skin = (color: string, opts: THREE.MeshStandardMaterialParameters = {}, detail: Detail = {}) =>
    make(color, opts, { skin: true, ...detail });
  /** Sliced open by the cutaway. */
  const sliced = { clippingPlanes: [cutPlane], side: THREE.DoubleSide };
  const metal = { roughness: 0.42, metalness: 0.75 };
  const accented = { emissive: ACCENT, emissiveIntensity: 0 };

  const mats = {
    hull: skin(PAINT.hull, sliced, { edge: true }),
    band: skin(PAINT.red, sliced, { edge: true }),
    trim: skin(PAINT.grey, sliced, { edge: true }),
    keel: skin('#cfc9bd', sliced, { edge: true }),
    wing: skin(PAINT.hull, { roughness: 0.52 }),
    red: skin(PAINT.red, { roughness: 0.45 }),
    grey: skin(PAINT.grey, { metalness: 0.3 }),
    dark: make(PAINT.dark, { ...sliced, metalness: 0.4, roughness: 0.55 }),
    frame: make('#24272c', { ...sliced, metalness: 0.5, roughness: 0.45 }, { bump: 0.2 }),
    machinery: make('#5b6068', { ...sliced, ...metal }, { scale: 0.4 }),
    steel: make(PAINT.steel, { ...sliced, ...metal }, { scale: 0.35, bump: 0.35 }),
    collar: make(PAINT.grey, { ...sliced, metalness: 0.5 }),
    nozzle: make('#565a61', { ...sliced, ...metal }, { scale: 0.3 }),
    copper: make('#a8653a', { ...sliced, ...metal, roughness: 0.38 }, { scale: 0.4, bump: 0.3 }),
    brass: make('#c79a4a', { ...metal, ...accented }, { scale: 0.6, bump: 0.2 }),
    pinion: make('#9fa6ad', { ...metal, ...accented }, { scale: 0.6, bump: 0.2 }),
    piston: make('#d2d6da', { roughness: 0.2, metalness: 0.9, ...accented }, { bump: 0.05, tone: 0.4 }),
    ramp: make('#8f959c', { roughness: 0.6, ...accented }, { scale: 0.3 }),
    floor: make('#8b8982', { ...sliced, roughness: 0.75 }, { scale: 0.42 }),
    amber: make('#d9922c', { ...sliced, roughness: 0.6 }, { scale: 0.4, bump: 0.2 }),
    fabric: make('#a24f22', { ...sliced, roughness: 0.9, metalness: 0 }, { scale: 0.5, bump: 0.25, tone: 0.5 }),
    robe: make('#6b5138', { ...sliced, roughness: 0.95, metalness: 0 }, { bump: 0, tone: 0.3 }),
    porcelain: make('#eceae4', { ...sliced, roughness: 0.3 }, { bump: 0, tone: 0.2 }),
    glass: new THREE.MeshStandardMaterial({
      color: '#0b1a26',
      roughness: 0.04,
      metalness: 0.6,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      ...sliced,
    }),
    lampWarm: lamp('#ffc27a', 3),
    lampCool: lamp('#8fd0ff', 3.2),
    lampRed: lamp('#ff3322', 4),
    lampGreen: lamp('#35ff7a', 3.2),
    screen: lamp('#46f0c0', 1.7),
    screenAmber: lamp('#ff9a2e', 1.9),
  };
  for (const m of [mats.lampWarm, mats.lampCool, mats.screen, mats.screenAmber]) m.clippingPlanes = [cutPlane];

  /** The same metals for wing-mounted parts, which the cutaway leaves whole and the x-ray fades. */
  const outboard = {
    dark: skin(PAINT.dark, { metalness: 0.4 }),
    frame: skin('#24272c', { metalness: 0.5 }, { bump: 0.2 }),
    machinery: skin('#5b6068', metal, { scale: 0.4 }),
    steel: skin(PAINT.steel, metal, { scale: 0.35, bump: 0.35 }),
    copper: skin('#a8653a', metal, { scale: 0.4, bump: 0.3 }),
  };

  const xraySkin = [
    mats.hull, mats.band, mats.trim, mats.keel, mats.wing, mats.red, mats.grey, ...Object.values(outboard),
  ];

  return {
    ...mats,
    outboard,
    setXray(k: number): void {
      surface.uXray.value = k;
      const fading = k > 0;
      for (const m of xraySkin) {
        if (m.transparent === fading) continue;
        m.transparent = fading;
        m.depthWrite = !fading;
        m.needsUpdate = true;
      }
    },
    /** Slices everything above `height`, measured along the ship's own up axis. */
    setCut(amount: number, pos: THREE.Vector3, up: THREE.Vector3): void {
      const height = amount > 0.001 ? 0.8 + (1 - amount) * 5 : 1e4;
      cutPlane.normal.copy(up).negate();
      cutPlane.constant = pos.dot(up) + height;
      surface.uCut.value.set(-up.x, -up.y, -up.z, cutPlane.constant);
    },
  };
}
