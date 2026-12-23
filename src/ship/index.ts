import * as THREE from 'three';
import { D2R } from '../math.ts';
import { Kit } from '../geometry.ts';
import { surface } from '../materials.ts';
import type { Show } from '../show.ts';
import { buildCabin } from './cabin.ts';
import { buildCockpit } from './cockpit.ts';
import { buildDrive } from './drive.ts';
import { buildEngineBlock, buildThrusters } from './engines.ts';
import { buildGear } from './gear.ts';
import { buildShell } from './hull.ts';
import { shipMaterials } from './materials.ts';
import { buildRamp } from './ramp.ts';
import { buildShock } from './shock.ts';
import { buildWing } from './wing.ts';

export interface Ship {
  root: THREE.Group;
  update: (show: Show) => void;
}

/** `fixed` holds the cockpit, cabin, engines and gear. `turning` holds the shell, wing and ramp. */
export function buildShip(): Ship {
  const m = shipMaterials();
  const root = new THREE.Group();
  const fixed = new THREE.Group();
  const turning = new THREE.Group();
  root.add(fixed, turning);

  const fixedKit = new Kit();
  buildCockpit(fixedKit, m);
  buildCabin(fixedKit, m);
  buildEngineBlock(fixedKit, m);
  const setPinion = buildDrive(fixedKit, fixed, m);
  const setThrust = buildThrusters(fixedKit, m, fixed);
  fixedKit.build(fixed);

  const turningKit = new Kit();
  buildShell(turningKit, m);
  buildWing(turningKit, { ...m, ...m.outboard });
  turningKit.build(turning);

  const setGear = buildGear(fixed, m);
  const setRamp = buildRamp(turning, m);
  const setShock = buildShock(root);
  const up = new THREE.Vector3();

  return {
    root,
    update({ t, ship, machine, fx }) {
      root.position.copy(ship.pos);
      root.quaternion.copy(ship.quat);
      turning.rotation.x = machine.roll * D2R;
      setPinion(machine.pinion);
      setGear(machine.stroke);
      setRamp(machine.rampAngle);
      setThrust(machine.throttle, t);

      // The part that is moving right now lights up.
      const moving = (k: number) => Math.sin(Math.PI * k);
      m.brass.emissiveIntensity = 0.35 * moving(machine.wing);
      m.pinion.emissiveIntensity = 0.8 * moving(machine.wing);
      m.piston.emissiveIntensity = 0.7 * moving(machine.gear);
      m.ramp.emissiveIntensity = 0.45 * moving(machine.ramp);

      m.setXray(fx.xray);
      m.setCut(fx.cut, ship.pos, up.set(0, 1, 0).applyQuaternion(ship.quat));
      surface.uPlasma.value = fx.plasma;
      setShock(fx.plasma);
    },
  };
}
