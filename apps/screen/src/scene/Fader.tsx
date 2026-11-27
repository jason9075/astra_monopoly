import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { camFocus } from './focus';

const FADED = 0.22; // opacity while in the way
const MARGIN = 0.4; // the character's own half width, so a prop that hides only part of them still fades

/**
 * Wraps a big park prop (logo, jail, hospital…) and fades it out while it hides the character the
 * camera is framing (camFocus): the camera→character sight line passes within `radius` of the prop
 * and, at that point, below the prop's top. Props merely near the shot (or that the line clears
 * from above) stay solid. `at` is the prop's ground centre (x, z), `radius` roughly its half width.
 */
export function Fader({ at, radius, children }: { at: [number, number]; radius: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null!);
  const mats = useRef<THREE.Material[] | null>(null);
  const alpha = useRef(1);
  const top = useRef(0);
  useFrame(({ camera }, dt) => {
    // the GLBs load lazily: grab (and privatise) their materials once they're in
    if (!mats.current) {
      const list: THREE.Material[] = [];
      g.current.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = (m.material as THREE.Material).clone(); // toon materials are cached/shared
        mat.userData.base = { opacity: mat.opacity, transparent: mat.transparent, depthWrite: mat.depthWrite };
        m.material = mat;
        list.push(mat);
      });
      if (!list.length) return;
      mats.current = list;
      top.current = new THREE.Box3().setFromObject(g.current).max.y;
    }
    let block = false;
    if (camFocus.on) {
      // closest point of the camera→character segment to the prop's centre, on the ground plane
      const c = camera.position, t = camFocus.p;
      const bx = t.x - c.x, bz = t.z - c.z;
      const u = ((at[0] - c.x) * bx + (at[1] - c.z) * bz) / (bx * bx + bz * bz || 1);
      const d = Math.hypot(c.x + bx * u - at[0], c.z + bz * u - at[1]);
      const lineY = c.y + (t.y - c.y) * u; // sight line height there
      block = u > 0 && u < 1 && d < radius + MARGIN && lineY < top.current;
    }
    alpha.current += ((block ? FADED : 1) - alpha.current) * (1 - Math.pow(1e-3, dt));
    const a = alpha.current, see = a < 0.99;
    for (const m of mats.current) {
      const base = m.userData.base as { opacity: number; transparent: boolean; depthWrite: boolean };
      const tr = see || base.transparent;
      if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } // blending change → recompile
      m.opacity = base.opacity * a;
      m.depthWrite = see ? false : base.depthWrite;
    }
  });
  return <group ref={g}>{children}</group>;
}
