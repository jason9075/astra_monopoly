import * as CANNON from 'cannon-es';
import * as THREE from 'three';

// The server decides the numbers; the screen only has to *show* a convincing throw that lands on
// them. So: run the physics up-front (deterministic, a few ms), see which face ends on top, then
// relabel the die so that face carries the server's number, and replay the recorded flight.

export const SIZE = 0.62;
export const STEP = 1 / 60;
const MAX_STEPS = 240;          // 4 s of simulated time at most

// BoxGeometry material order: +x, -x, +y, -y, +z, -z
export const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(n => new THREE.Vector3(...n));
const OPP = [1, 0, 3, 2, 5, 4];
const STANDARD = [1, 6, 2, 5, 3, 4]; // opposite faces sum to 7

function rand(seed: number) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

export interface Flight { frames: { p: THREE.Vector3; q: THREE.Quaternion }[][]; labels: number[][] }

/** Simulate `values.length` dice thrown at `centre` inside a small invisible tray. */
/** A throw is only used if every die ends flat on the floor (not cocked on a wall or the other die);
 *  otherwise try another seed — the result must be readable from across the room. */
export function simulateThrow(values: number[], centre: [number, number, number], seed: number): Flight {
  let last: Flight | null = null;
  for (let k = 0; k < 12; k++) {
    const f = attempt(values, centre, seed + k * 7919);
    last = f;
    const clean = f.frames.every(fr => {
      const end = fr[fr.length - 1];
      const up = Math.max(...NORMALS.map(n => n.clone().applyQuaternion(end.q).y));
      return up > 0.985 && end.p.y < centre[1] + SIZE / 2 + 0.05;
    });
    if (clean) return f;
  }
  return last!;
}

function attempt(values: number[], centre: [number, number, number], seed: number): Flight {
  const r = rand(seed);
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -32, 0), allowSleep: true });
  const mat = new CANNON.Material('dice');
  world.addContactMaterial(new CANNON.ContactMaterial(mat, mat, { friction: 0.35, restitution: 0.35 }));
  const [cx, cy, cz] = centre;
  const floor = new CANNON.Body({ mass: 0, material: mat, shape: new CANNON.Plane() });
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  floor.position.set(cx, cy, cz);
  world.addBody(floor);
  // invisible tray walls keep the dice near the action
  const half = 2.4;
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const w = new CANNON.Body({ mass: 0, material: mat, shape: new CANNON.Plane() });
    w.position.set(cx - nx * half, cy, cz - nz * half);
    w.quaternion.setFromVectors(new CANNON.Vec3(0, 0, 1), new CANNON.Vec3(nx, 0, nz));
    world.addBody(w);
  }
  const bodies = values.map((_, i) => {
    const b = new CANNON.Body({ mass: 1, material: mat, shape: new CANNON.Box(new CANNON.Vec3(SIZE / 2, SIZE / 2, SIZE / 2)) });
    b.sleepSpeedLimit = 0.15; b.sleepTimeLimit = 0.3;
    b.linearDamping = 0.12; b.angularDamping = 0.18;
    // tossed from the camera side, high, with plenty of spin
    b.position.set(cx + (i - (values.length - 1) / 2) * 0.9 + (r() - 0.5) * 0.4, cy + 3.2 + r() * 0.8, cz + 2.0 + r() * 0.4);
    b.velocity.set((r() - 0.5) * 3, 2 + r() * 2, -5 - r() * 2.5);
    b.angularVelocity.set((r() - 0.5) * 30, (r() - 0.5) * 30, (r() - 0.5) * 30);
    b.quaternion.setFromEuler(r() * 6.28, r() * 6.28, r() * 6.28);
    world.addBody(b);
    return b;
  });
  const frames: Flight['frames'] = bodies.map(() => []);
  for (let s = 0; s < MAX_STEPS; s++) {
    world.step(STEP);
    bodies.forEach((b, i) => frames[i].push({ p: new THREE.Vector3(b.position.x, b.position.y, b.position.z), q: new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w) }));
    if (s > 30 && bodies.every(b => b.sleepState === CANNON.Body.SLEEPING)) break;
  }
  // relabel so the face that ended up on top shows the server's value
  const labels = values.map((v, i) => {
    const q = frames[i][frames[i].length - 1].q;
    let top = 0, best = -Infinity;
    NORMALS.forEach((n, k) => { const y = n.clone().applyQuaternion(q).y; if (y > best) { best = y; top = k; } });
    const a = STANDARD.slice();
    const j = a.indexOf(v);
    if (j !== top) {
      if (j === OPP[top]) [a[top], a[j]] = [a[j], a[top]];
      else { [a[top], a[j]] = [a[j], a[top]]; [a[OPP[top]], a[OPP[j]]] = [a[OPP[j]], a[OPP[top]]]; }
    }
    return a;
  });
  return { frames, labels };
}


/** Which face index (BoxGeometry order) points up for a final orientation. */
export function topFace(q: THREE.Quaternion): number {
  let top = 0, best = -Infinity;
  NORMALS.forEach((n, k) => { const y = n.clone().applyQuaternion(q).y; if (y > best) { best = y; top = k; } });
  return top;
}
