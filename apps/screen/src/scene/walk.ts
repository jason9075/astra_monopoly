import * as THREE from 'three';

/** One animatable limb: a FootL/FootR/ArmL/ArmR node exported by build_props.py, with its rest position. */
interface Limb { o: THREE.Object3D; rest: THREE.Vector3; side: 1 | -1; foot: boolean }
export type Rig = Limb[];

// Blender suffixes repeated names (FootL.001) and three.js strips the dot → match by prefix
const LIMB = /^(Foot|Arm)([LR])/;

/** Collect the villager's limb nodes under `root`; null until the GLB has loaded (Suspense). */
export function findRig(root: THREE.Object3D): Rig | null {
  const rig: Rig = [];
  root.traverse(o => {
    const m = LIMB.exec(o.name);
    if (m) rig.push({ o, rest: o.position.clone(), side: m[2] === 'L' ? 1 : -1, foot: m[1] === 'Foot' });
  });
  return rig.length ? rig : null;
}

const STRIDE = 0.09, LIFT = 0.06, SWING = 0.06;

/**
 * Pose a walk cycle. `phase` advances with distance/time (radians); `amount` 0..1 blends from the
 * rest pose (idle) to a full stride, so starting and stopping ease instead of snapping.
 * Feet step forward (+Z, the model's front) and lift on the way; arms swing against their own-side foot.
 */
export function poseWalk(rig: Rig, phase: number, amount: number) {
  for (const l of rig) {
    const s = Math.sin(phase) * l.side;
    if (l.foot) {
      l.o.position.set(l.rest.x, l.rest.y + Math.max(0, Math.cos(phase) * l.side) * LIFT * amount, l.rest.z + s * STRIDE * amount);
    } else {
      l.o.position.set(l.rest.x, l.rest.y, l.rest.z - s * SWING * amount);
    }
  }
}
