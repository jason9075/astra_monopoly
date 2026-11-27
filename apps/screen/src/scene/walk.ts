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
    const l = limbOf(o.name);
    if (l) rig.push({ o, rest: o.position.clone(), ...l });
  });
  return rig.length ? rig : null;
}

// cartoon-sized on purpose: the limbs are small spheres and the follow camera is far, so a
// realistic stride reads as standing still
const STRIDE = 0.2, LIFT = 0.16, SWING = 0.18, ARM_LIFT = 0.06;

/**
 * Pose a walk cycle. `phase` advances with distance/time (radians); `amount` 0..1 blends from the
 * rest pose (idle) to a full stride, so starting and stopping ease instead of snapping.
 * Feet step forward (+Z, the model's front) and lift on the way; arms swing against their own-side foot.
 */
export function poseWalk(rig: Rig, phase: number, amount: number) {
  for (const l of rig) l.o.position.copy(l.rest).add(walkOffset(l.side, l.foot, phase, amount, _off));
}
const _off = new THREE.Vector3();

/** Which limb a node name is (FootL, ArmR.001 → ArmR001 …), or null for the rest of the body. */
export function limbOf(name: string): { side: 1 | -1; foot: boolean } | null {
  const m = LIMB.exec(name);
  return m ? { side: m[2] === 'L' ? 1 : -1, foot: m[1] === 'Foot' } : null;
}

/** A limb's offset from its rest position in the walk pose (model space); shared by the rigged
 *  pawns and the instanced crowd, which has no nodes to move. */
export function walkOffset(side: 1 | -1, foot: boolean, phase: number, amount: number, out: THREE.Vector3): THREE.Vector3 {
  const s = Math.sin(phase) * side;
  return foot
    ? out.set(0, Math.max(0, Math.cos(phase) * side) * LIFT * amount, s * STRIDE * amount)
    : out.set(0, Math.abs(s) * ARM_LIFT * amount, -s * SWING * amount);
}

/** Length of the dice throw in ms (wind-up → fling → recover). */
export const THROW_MS = 750;

// keyframes for the throwing (right) arm: [u, lift, forward] and the body's pitch
const ARM_KEYS: [number, number, number][] = [[0, 0, 0], [0.4, 0.3, -0.14], [0.6, 0.36, 0.3], [1, 0, 0]];
const PITCH_KEYS: [number, number][] = [[0, 0], [0.4, -0.2], [0.6, 0.28], [1, 0]];
const smooth = (u: number) => u * u * (3 - 2 * u);
function sample<T extends number[]>(keys: T[], u: number): number[] {
  let i = 1;
  while (i < keys.length - 1 && u > keys[i][0]) i++;
  const a = keys[i - 1], b = keys[i];
  const f = smooth(Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0]))));
  return a.slice(1).map((v, k) => v + (b[k + 1] - v) * f);
}

/**
 * Pose the dice throw at progress `u` (0..1): the right arm winds up behind the head and flings
 * forward while the body rocks back then follows through. Call after poseWalk (it overrides the arm).
 * @returns the body pitch (rotation.x) to apply for this frame
 */
export function poseThrow(rig: Rig, u: number): number {
  const [lift, fwd] = sample(ARM_KEYS, u);
  for (const l of rig) {
    if (l.foot || l.side !== -1) continue;
    l.o.position.set(l.rest.x, l.rest.y + lift, l.rest.z + fwd);
  }
  return sample(PITCH_KEYS, u)[0];
}
