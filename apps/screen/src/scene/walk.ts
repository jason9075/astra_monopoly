import * as THREE from 'three';

/** One animatable limb: a FootL/FootR/ArmL/ArmR node exported by build_props.py, with its rest pose. */
interface Limb { o: THREE.Object3D; rest: THREE.Vector3; restQ: THREE.Quaternion; side: 1 | -1; foot: boolean }
export type Rig = Limb[];

// Blender suffixes repeated names (FootL.001) and three.js strips the dot → match by prefix
const LIMB = /^(Foot|Arm)([LR])/;

/** Collect the villager's limb nodes under `root`; null until the GLB has loaded (Suspense). */
export function findRig(root: THREE.Object3D): Rig | null {
  const rig: Rig = [];
  root.traverse(o => {
    const l = limbOf(o.name);
    if (l) rig.push({ o, rest: o.position.clone(), restQ: o.quaternion.clone(), ...l });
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
  for (const l of rig) {
    l.o.position.copy(l.rest).add(walkOffset(l.side, l.foot, phase, amount, _off));
    l.o.quaternion.copy(l.restQ); // undo a finished throw's shoulder rotation
  }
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

// keyframes for the throwing (right) arm as a rotation about its shoulder: [u, raise, swing] (rad).
// raise lifts it sideways (0 = hanging), swing turns the raised arm back (-) / forward (+) about the
// vertical. Rotating rather than translating keeps the arm (and the hand on it) attached to the
// body; it stays out to the side because the big head (r 0.36 at y 0.86) fills the space overhead.
const ARM_KEYS: [number, number, number][] = [[0, 0, 0], [0.4, 1.9, -0.9], [0.6, 1.5, 1.0], [1, 0, 0]];
// shoulder pivot relative to the arm node's rest centre: the top inner edge of the arm blob
const SHOULDER_IN = 0.02, SHOULDER_UP = 0.07;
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
 * Pose the dice throw at progress `u` (0..1): the right arm swings up and back about its shoulder
 * and flings forward while the body rocks back then follows through. Call after poseWalk (it
 * overrides the arm).
 * @returns the body pitch (rotation.x) to apply for this frame
 */
export function poseThrow(rig: Rig, u: number): number {
  const [raise, swing] = sample(ARM_KEYS, u);
  for (const l of rig) {
    if (l.foot || l.side !== -1) continue;
    // raise first (about the forward axis), then swing (about the vertical); mirrored per side
    _q.multiplyQuaternions(_qy.setFromAxisAngle(_AY, -l.side * swing), _qz.setFromAxisAngle(_AZ, l.side * raise));
    _pivot.set(l.rest.x - l.side * SHOULDER_IN, l.rest.y + SHOULDER_UP, l.rest.z);
    l.o.position.subVectors(l.rest, _pivot).applyQuaternion(_q).add(_pivot);
    l.o.quaternion.multiplyQuaternions(_q, l.restQ);
  }
  return sample(PITCH_KEYS, u)[0];
}
const _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _qz = new THREE.Quaternion();
const _pivot = new THREE.Vector3(), _AY = new THREE.Vector3(0, 1, 0), _AZ = new THREE.Vector3(0, 0, 1);
