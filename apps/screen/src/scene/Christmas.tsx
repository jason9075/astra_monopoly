import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '@astra/shared';
import { N_TILES, frameAt } from '../layout';

// Christmas theme pieces, built from primitives (no GLBs to load): snowfall, a big decorated tree,
// snowmen, gift boxes, candy canes, the dressed-up astra stage and Santa's sleigh flying past.

/** Colours for the snowy world; Decor and Board3D read these in place of the spring ones. */
export const XMAS = {
  sky: '#b8e2ff', fog: '#e6f5ff', hemiSky: '#ffffff', hemiGround: '#ffe9f2', sun: '#fff3dc',
  hemiIntensity: 1.55, sunIntensity: 1.75,
  snow: '#fbfdff', snowShade: '#eef4fc', ice: '#e2f6ff', iceDeep: '#c9ecfb', sea: '#6cc6e0', shore: '#f4f8fc',
};
/** Bright party palette for lights, confetti snow and baubles. */
export const FESTIVE = ['#ff4d6d', '#ffb703', '#3ddc97', '#4cc9f0', '#b583ff', '#ff8fd0', '#ffe14d'];

const RED = '#ef3b4f', GREEN = '#2fa35d', GOLD = '#ffc93c';

// ---------------------------------------------------------------- snowfall (ambient)
const FLAKES = 520;
export function Snowfall() {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const geo = useMemo(() => new THREE.IcosahedronGeometry(0.06, 0), []);
  const flakes = useMemo(() => {
    const r = new Rng(1225);
    return Array.from({ length: FLAKES }, () => ({
      x: (r.next() * 2 - 1) * 36, y: r.next() * 18, z: -32 + r.next() * 58,
      v: 0.5 + r.next() * 0.7, sway: 0.3 + r.next() * 0.7, ph: r.next() * 10, s: 0.6 + r.next() * 0.9,
    }));
  }, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  // mostly white flakes, with a sprinkle of festive confetti colours
  useLayoutEffect(() => {
    const r = new Rng(77), c = new THREE.Color();
    for (let i = 0; i < FLAKES; i++) ref.current.setColorAt(i, c.set(r.next() < 0.3 ? FESTIVE[Math.floor(r.next() * FESTIVE.length)] : '#ffffff'));
    ref.current.instanceColor!.needsUpdate = true;
  }, []);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    flakes.forEach((f, i) => {
      f.y -= f.v * dt;
      if (f.y < 0) { f.y = 16 + Math.random() * 3; f.x = (Math.random() * 2 - 1) * 36; }
      o.position.set(f.x + Math.sin(t * f.sway + f.ph) * 0.5, f.y, f.z + Math.cos(t * f.sway * 0.8 + f.ph) * 0.3);
      o.scale.setScalar(f.s);
      o.updateMatrix();
      ref.current.setMatrixAt(i, o.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[geo, undefined, FLAKES]} frustumCulled={false}>
      <meshBasicMaterial color="#ffffff" transparent opacity={0.95} toneMapped={false} />
    </instancedMesh>
  );
}

// ---------------------------------------------------------------- rainbow string lights round the board
const ROAD_OUT = 2.5, POST_H = 0.75, SAG = 0.22, BULBS_PER_SPAN = 7;
/** Little posts beside every tile, outside the road, with a sagging garland of twinkling coloured bulbs. */
export function RoadLights() {
  const { posts, bulbs } = useMemo(() => {
    const at = (i: number): [number, number] => {
      const { pos: [x, z], normal: [nx, nz] } = frameAt(i);
      return [x + nx * ROAD_OUT, z + nz * ROAD_OUT];
    };
    const posts: [number, number][] = [], bulbs: [number, number, number][] = [];
    for (let i = 0; i < N_TILES; i++) {
      posts.push(at(i));
      for (let k = 1; k < BULBS_PER_SPAN; k++) {
        const f = k / BULBS_PER_SPAN, [x, z] = at(i + f);
        bulbs.push([x, POST_H - SAG * 4 * f * (1 - f), z]);
      }
    }
    return { posts, bulbs };
  }, []);
  const pRef = useRef<THREE.InstancedMesh>(null!), tRef = useRef<THREE.InstancedMesh>(null!), bRef = useRef<THREE.InstancedMesh>(null!);
  const o = useMemo(() => new THREE.Object3D(), []), c = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    posts.forEach(([x, z], i) => {
      o.position.set(x, POST_H / 2, z); o.updateMatrix(); pRef.current.setMatrixAt(i, o.matrix);
      o.position.set(x, POST_H + 0.06, z); o.updateMatrix(); tRef.current.setMatrixAt(i, o.matrix);
      tRef.current.setColorAt(i, c.set(FESTIVE[i % FESTIVE.length]));
    });
    bulbs.forEach((p, i) => { o.position.set(...p); o.updateMatrix(); bRef.current.setMatrixAt(i, o.matrix); bRef.current.setColorAt(i, c.set(FESTIVE[i % FESTIVE.length])); });
    for (const m of [pRef, tRef, bRef]) { m.current.instanceMatrix.needsUpdate = true; m.current.computeBoundingSphere(); }
    tRef.current.instanceColor!.needsUpdate = true; bRef.current.instanceColor!.needsUpdate = true;
  }, [posts, bulbs, o, c]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    // a colour chase round the loop: bright wave + gentle base glow
    for (let i = 0; i < bulbs.length; i++) {
      const k = 0.55 + 0.45 * Math.max(0, Math.sin(t * 2.2 - i * 0.35));
      bRef.current.setColorAt(i, c.set(FESTIVE[i % FESTIVE.length]).multiplyScalar(k));
    }
    bRef.current.instanceColor!.needsUpdate = true;
  });
  return (
    <group>
      <instancedMesh ref={pRef} args={[undefined, undefined, posts.length]} castShadow>
        <cylinderGeometry args={[0.035, 0.045, POST_H, 6]} /><meshToonMaterial color="#ffffff" />
      </instancedMesh>
      <instancedMesh ref={tRef} args={[undefined, undefined, posts.length]}>
        <sphereGeometry args={[0.08, 10, 8]} /><meshToonMaterial color="#ffffff" />
      </instancedMesh>
      <instancedMesh ref={bRef} args={[undefined, undefined, bulbs.length]}>
        <sphereGeometry args={[0.065, 8, 6]} /><meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/** Giant shiny baubles lying in the snow, in party colours. */
export function GiantBaubles({ items }: { items: [number, number, number, number][] }) {
  return <>{items.map(([x, y, z, r], i) => {
    const col = FESTIVE[i % FESTIVE.length], s = 0.32 + (i % 3) * 0.08;
    return (
      <group key={i} position={[x, y + s, z]} rotation={[0, r, 0.25]}>
        <mesh castShadow><sphereGeometry args={[s, 18, 14]} /><meshToonMaterial color={col} /></mesh>
        <mesh position={[0, s * 0.95, 0]}><cylinderGeometry args={[s * 0.22, s * 0.22, s * 0.2, 10]} /><meshToonMaterial color="#ffd34d" /></mesh>
        <mesh position={[0, s * 0.2, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[s * 0.98, s * 0.06, 6, 24]} /><meshToonMaterial color="#ffffff" /></mesh>
      </group>
    );
  })}</>;
}

// ---------------------------------------------------------------- the big tree
const starGeo = (() => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? 0.17 : 0.4;
    i ? s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad) : s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
  g.center();
  return g;
})();

/** Soft round glow for sprites (star halo). */
const glowTex = (() => {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!, grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.3, 'rgba(255,255,255,0.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
})();

/** Tiers, bottom to top: base y, radius, height. Six overlapping skirts of branches. */
const TIERS = Array.from({ length: 6 }, (_, k) => ({ b: 0.55 + k * 0.62, r: 1.85 - k * 0.27, h: 1.25 - k * 0.06 }));
const TREE_TOP = TIERS[5].b + TIERS[5].h;
const TIER_GREEN = ['#1b6638', '#217543', '#28844c', '#2f9254', '#38a05d', '#43ad66'];
const BAUBLE_COLORS = ['#ff4d6d', GOLD, '#4cc9f0', '#b583ff', '#ff8fd0', '#e8eef7', '#ff7a3d'];

/** Outer radius of the tree's silhouette at height y (the widest tier there). */
function treeRadius(y: number) {
  let r = 0;
  for (const t of TIERS) if (y >= t.b && y <= t.b + t.h) r = Math.max(r, t.r * (1 - (y - t.b) / t.h));
  return r;
}
const onTree = (y: number, a: number, out: number): [number, number, number] => {
  const r = treeRadius(y) + out;
  return [Math.sin(a) * r, y, Math.cos(a) * r];
};

/** One branch skirt: a plain cone, turned a little per tier so the facets don't line up. */
function tierGeo(r: number, h: number, twist: number) {
  const g = new THREE.ConeGeometry(r, h, 16, 1);
  g.rotateY(twist);
  return g;
}

/**
 * The big decorated Christmas tree: six plain cone tiers shading darker to lighter green with
 * a gold tinsel swag, a few baubles with caps and shine, a garland of softly
 * chasing lights, a gold star topper with a faint halo, and a tree skirt with presents.
 */
export function ChristmasTree({ position, scale = 1, gifts = true }: { position: [number, number, number]; scale?: number; gifts?: boolean }) {
  const d = useMemo(() => {
    const rng = new Rng(2512);
    const tiers = TIERS.map((t, k) => ({ ...t, geo: tierGeo(t.r, t.h, k * 0.35), color: TIER_GREEN[k] }));
    // baubles hang on the outer surface, in the upper part of each skirt where it's outermost
    const baubles: { p: [number, number, number]; s: number; c: string }[] = [];
    tiers.forEach((t, k) => {
      const n = Math.max(2, 5 - k);
      for (let i = 0; i < n; i++) {
        const y = t.b + t.h * (0.08 + rng.next() * 0.3), a = (i / n) * Math.PI * 2 + k * 0.9 + rng.next() * 0.3;
        const s = (0.1 + rng.next() * 0.06) * (1 - k * 0.06);
        baubles.push({ p: onTree(y, a, s * 0.6), s, c: BAUBLE_COLORS[(i + k * 3) % BAUBLE_COLORS.length] });
      }
    });
    // a garland of lights spiralling up three turns, and a gold tinsel swag on its own spiral
    const lights = Array.from({ length: 48 }, (_, i) => {
      const f = i / 48, y = 0.75 + f * (TREE_TOP - 1.1);
      return onTree(y, f * Math.PI * 2 * 3.2, 0.06);
    });
    const swag = Array.from({ length: 181 }, (_, i) => {
      const f = i / 180, a = f * Math.PI * 2 * 2.6 + 1.6;
      const y = 0.8 + f * (TREE_TOP - 1.5) - 0.13 * Math.abs(Math.sin(a * 2.5)); // droops between hooks
      return new THREE.Vector3(...onTree(y, a, 0.05));
    });
    const tinsel = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(swag), 360, 0.035, 6, false);
    return { tiers, baubles, lights, tinsel };
  }, []);

  const bRef = useRef<THREE.InstancedMesh>(null!), capRef = useRef<THREE.InstancedMesh>(null!);
  const shineRef = useRef<THREE.InstancedMesh>(null!);
  const lRef = useRef<THREE.InstancedMesh>(null!), haloRef = useRef<THREE.InstancedMesh>(null!);
  const star = useRef<THREE.Group>(null!), halo = useRef<THREE.Sprite>(null!);
  const o = useMemo(() => new THREE.Object3D(), []), c = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    const put = (m: THREE.InstancedMesh, i: number) => { o.updateMatrix(); m.setMatrixAt(i, o.matrix); };
    d.baubles.forEach(({ p, s, c: col }, i) => {
      o.rotation.set(0, 0, 0);
      o.position.set(...p); o.scale.setScalar(s); put(bRef.current, i); bRef.current.setColorAt(i, c.set(col));
      o.position.set(p[0], p[1] + s * 0.95, p[2]); o.scale.setScalar(s); put(capRef.current, i);
      // a glint up and to the camera's side of each ball
      const [nx, nz] = [p[0], p[2]], l = Math.hypot(nx, nz) || 1;
      o.position.set(p[0] + (nx / l) * s * 0.55 - s * 0.25, p[1] + s * 0.4, p[2] + (nz / l) * s * 0.55 + s * 0.2); o.scale.setScalar(s * 0.28); put(shineRef.current, i);
    });
    o.rotation.set(0, 0, 0);
    d.lights.forEach((p, i) => {
      o.position.set(...p); o.scale.setScalar(1); put(lRef.current, i); put(haloRef.current, i);
      lRef.current.setColorAt(i, c.set(FESTIVE[i % FESTIVE.length])); haloRef.current.setColorAt(i, c);
    });
    for (const m of [bRef, capRef, shineRef, lRef, haloRef]) { m.current.instanceMatrix.needsUpdate = true; m.current.computeBoundingSphere(); }
    for (const m of [bRef, lRef, haloRef]) m.current.instanceColor!.needsUpdate = true;
  }, [d, o, c]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    star.current.rotation.y = t * 0.8;
    halo.current.scale.setScalar(1.4 + Math.sin(t * 2.2) * 0.12);
    // twinkle: a slow chase up the garland plus a fast sparkle on every few bulbs
    d.lights.forEach((_, i) => {
      const chase = Math.max(0, Math.sin(t * 2.4 - i * 0.42));
      const sparkle = i % 5 === 0 ? 0.5 + 0.5 * Math.sin(t * 9 + i) : 1;
      const k = (0.35 + 0.65 * chase) * sparkle;
      c.set(FESTIVE[i % FESTIVE.length]);
      lRef.current.setColorAt(i, c.clone().multiplyScalar(0.5 + k * 0.7));
      haloRef.current.setColorAt(i, c.multiplyScalar(k));
    });
    lRef.current.instanceColor!.needsUpdate = true;
    haloRef.current.instanceColor!.needsUpdate = true;
  });
  return (
    <group position={position} scale={scale}>
      {/* tree skirt with a white fur trim, and the trunk */}
      <mesh position={[0, 0.03, 0]} receiveShadow><cylinderGeometry args={[2.05, 2.15, 0.06, 32]} /><meshToonMaterial color="#d92f45" /></mesh>
      <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[2.1, 0.07, 8, 40]} /><meshToonMaterial color="#ffffff" /></mesh>
      <mesh position={[0, 0.35, 0]} castShadow><cylinderGeometry args={[0.2, 0.28, 0.6, 10]} /><meshToonMaterial color="#6b3f22" /></mesh>
      {d.tiers.map((t, k) => (
        <mesh key={k} geometry={t.geo} position={[0, t.b + t.h / 2, 0]} castShadow receiveShadow><meshToonMaterial color={t.color} /></mesh>
      ))}
      <mesh geometry={d.tinsel}><meshToonMaterial color="#ffd34d" emissive="#a87a00" emissiveIntensity={0.35} /></mesh>
      <instancedMesh ref={bRef} args={[undefined, undefined, d.baubles.length]} castShadow>
        <sphereGeometry args={[1, 16, 12]} /><meshToonMaterial color="#ffffff" />
      </instancedMesh>
      <instancedMesh ref={capRef} args={[undefined, undefined, d.baubles.length]}>
        <cylinderGeometry args={[0.28, 0.28, 0.25, 8]} /><meshToonMaterial color="#e0b54a" />
      </instancedMesh>
      <instancedMesh ref={shineRef} args={[undefined, undefined, d.baubles.length]}>
        <sphereGeometry args={[1, 8, 6]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
      </instancedMesh>
      <instancedMesh ref={lRef} args={[undefined, undefined, d.lights.length]}>
        <sphereGeometry args={[0.045, 8, 6]} /><meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={haloRef} args={[undefined, undefined, d.lights.length]}>
        <sphereGeometry args={[0.09, 8, 6]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.22} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      {/* star topper: a gold star with a smaller white one inside, and a pulsing halo behind */}
      <group ref={star} position={[0, TREE_TOP + 0.32, 0]} scale={1.1}>
        <mesh geometry={starGeo}><meshToonMaterial color="#ffc93c" emissive="#7a5200" emissiveIntensity={0.3} /></mesh>
      </group>
      <sprite ref={halo} position={[0, TREE_TOP + 0.32, -0.05]} scale={1.4}>
        <spriteMaterial map={glowTex ?? undefined} color="#ffe680" transparent opacity={0.18} depthWrite={false} />
      </sprite>
      <Sparkles count={8} scale={[1.2, 1.2, 1.2]} position={[0, TREE_TOP + 0.3, 0]} size={4} speed={0.4} color="#fff3a0" />
      {gifts && <>
        <Gift position={[1.35, 0.06, 0.6]} size={[0.55, 0.45, 0.55]} color="#ef3b4f" ribbon={GOLD} rot={0.3} />
        <Gift position={[0.75, 0.06, 1.45]} size={[0.4, 0.55, 0.4]} color="#4cc9f0" ribbon="#ffffff" rot={-0.4} />
        <Gift position={[-1.3, 0.06, 0.85]} size={[0.5, 0.35, 0.6]} color={GOLD} ribbon="#ef3b4f" rot={0.9} />
        <Gift position={[-0.45, 0.06, 1.55]} size={[0.32, 0.32, 0.32]} color="#3ddc97" ribbon="#ef3b4f" rot={0.1} />
        <Gift position={[1.5, 0.06, -0.6]} size={[0.38, 0.6, 0.38]} color="#b583ff" ribbon={GOLD} rot={0.6} />
      </>}
    </group>
  );
}

// ---------------------------------------------------------------- poinsettias (the stage's planters)
/**
 * A curved leaf/bract: a strip from the stem (v=0) to a point (v=1), widest a third of the way out,
 * cupped across its width and drooping towards the tip. Laid out along +z, tilted up by `tilt`,
 * turned to angle `a` round y, and lifted to `y`.
 */
function leaf(len: number, w: number, tilt: number, a: number, y: number, droop = 0.35, cup = 0.25) {
  const N = 8, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    // pointed at both ends, widest ~37% of the way out; edges curl up (cup), tip droops
    const v = i / N, half = w * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.7)), 0.8);
    for (const u of [-1, 0, 1]) pos.push(u * half, -droop * len * v * v + cup * half * Math.abs(u), v * len);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) {
    const q = i * 3 + j;
    idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.rotateX(-tilt); g.rotateY(a); g.translate(0, y, 0);
  g.computeVertexNormals();
  return g;
}
const ring = (n: number, off: number, f: (a: number) => THREE.BufferGeometry) =>
  Array.from({ length: n }, (_, i) => f(i * Math.PI * 2 / n + off));

/** One poinsettia, merged per colour: dark leaves underneath, an outer ring of broad red bracts,
 *  a deeper-red inner ring cupped upward, and a cluster of little yellow-green buds in the middle. */
const POINSETTIA = (() => {
  const green = mergeGeometries(ring(7, 0.2, a => leaf(0.46, 0.15, 0.05, a, 0.06, 0.4)));
  const red = mergeGeometries([
    ...ring(7, 0, a => leaf(0.42, 0.17, 0.32, a, 0.12, 0.45)),
    ...ring(6, 0.5, a => leaf(0.34, 0.15, 0.55, a, 0.15, 0.4)),
  ]);
  const inner = mergeGeometries(ring(5, 0.9, a => leaf(0.22, 0.1, 0.85, a, 0.18, 0.3)));
  const centre = mergeGeometries([0, 1, 2, 3, 4, 5, 6].map(i => {
    const a = i * 2.4, r = i ? 0.035 : 0;
    return new THREE.SphereGeometry(0.026, 6, 5).translate(Math.sin(a) * r, 0.21, Math.cos(a) * r);
  }));
  return { green, red, inner, centre };
})();

/** Poinsettias filling the astra stage's two front planters (BrandCentre's space: stage ×2 at the origin),
 *  on a bed of dark foliage so no bare soil shows between them. */
export function Poinsettias() {
  const { items, bed } = useMemo(() => {
    const r = new Rng(1206), items: { p: [number, number, number]; rot: number; s: number }[] = [];
    const bed: [number, number, number, number][] = [];
    // planter boxes: x ±[1.2, 4.2], centred on z 0.8, top at y 0.44
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const x = side * (1.36 + i * 0.4 + (r.next() - 0.5) * 0.06), z = 0.8 + (i % 2 ? 0.08 : -0.08);
        items.push({ p: [x, 0.44 + r.next() * 0.04, z], rot: r.next() * Math.PI * 2, s: 0.95 + r.next() * 0.2 });
      }
      for (let i = 0; i < 9; i++) bed.push([side * (1.32 + i * 0.36), 0.44, 0.8 + (i % 2 ? 0.06 : -0.06), 0.24 + r.next() * 0.05]);
    }
    return { items, bed };
  }, []);
  const refs = [useRef<THREE.InstancedMesh>(null!), useRef<THREE.InstancedMesh>(null!), useRef<THREE.InstancedMesh>(null!), useRef<THREE.InstancedMesh>(null!)];
  const bedRef = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    items.forEach(({ p, rot, s }, i) => {
      o.position.set(...p); o.rotation.set(0, rot, 0); o.scale.setScalar(s); o.updateMatrix();
      for (const m of refs) m.current.setMatrixAt(i, o.matrix);
    });
    o.rotation.set(0, 0, 0);
    bed.forEach(([x, y, z, s], i) => { o.position.set(x, y, z); o.scale.set(s, s * 0.45, s * 0.85); o.updateMatrix(); bedRef.current.setMatrixAt(i, o.matrix); });
    for (const m of [...refs, bedRef]) { m.current.instanceMatrix.needsUpdate = true; m.current.computeBoundingSphere(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, bed]);
  return (
    <group>
      <instancedMesh ref={bedRef} args={[undefined, undefined, bed.length]} receiveShadow>
        <sphereGeometry args={[1, 12, 8]} /><meshToonMaterial color="#1f6b3a" />
      </instancedMesh>
      <instancedMesh ref={refs[0]} args={[POINSETTIA.green, undefined, items.length]}><meshToonMaterial color="#257a42" side={THREE.DoubleSide} /></instancedMesh>
      <instancedMesh ref={refs[1]} args={[POINSETTIA.red, undefined, items.length]} castShadow><meshToonMaterial color="#e8283c" side={THREE.DoubleSide} /></instancedMesh>
      <instancedMesh ref={refs[2]} args={[POINSETTIA.inner, undefined, items.length]}><meshToonMaterial color="#c4152c" side={THREE.DoubleSide} /></instancedMesh>
      <instancedMesh ref={refs[3]} args={[POINSETTIA.centre, undefined, items.length]}><meshToonMaterial color="#e6d442" /></instancedMesh>
    </group>
  );
}

// ---------------------------------------------------------------- small props
/** A wrapped present: box, crossed ribbon and a bow. Sits on y = 0 of its parent. */
export function Gift({ position, size, color, ribbon, rot = 0 }: { position: [number, number, number]; size: [number, number, number]; color: string; ribbon: string; rot?: number }) {
  const [w, h, d] = size, rw = Math.min(w, d) * 0.18;
  return (
    <group position={position} rotation={[0, rot, 0]}>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow><boxGeometry args={size} /><meshToonMaterial color={color} /></mesh>
      <mesh position={[0, h / 2, 0]}><boxGeometry args={[w + 0.01, h + 0.01, rw]} /><meshToonMaterial color={ribbon} /></mesh>
      <mesh position={[0, h / 2, 0]}><boxGeometry args={[rw, h + 0.01, d + 0.01]} /><meshToonMaterial color={ribbon} /></mesh>
      {[-1, 1].map(k => (
        <mesh key={k} position={[k * rw * 0.9, h + rw * 0.55, 0]} rotation={[0, 0, k * 0.5]}>
          <torusGeometry args={[rw * 0.7, rw * 0.25, 6, 12]} /><meshToonMaterial color={ribbon} />
        </mesh>
      ))}
    </group>
  );
}

/** A snowman with a scarf, a top hat, coal eyes and a carrot nose; faces +z. */
export function Snowman({ position, rot = 0, scale = 1, scarf = RED }: { position: [number, number, number]; rot?: number; scale?: number; scarf?: string }) {
  return (
    <group position={position} rotation={[0, rot, 0]} scale={scale}>
      <mesh position={[0, 0.42, 0]} castShadow receiveShadow><sphereGeometry args={[0.46, 18, 14]} /><meshToonMaterial color="#ffffff" /></mesh>
      <mesh position={[0, 1.0, 0]} castShadow><sphereGeometry args={[0.34, 18, 14]} /><meshToonMaterial color="#ffffff" /></mesh>
      <mesh position={[0, 1.45, 0]} castShadow><sphereGeometry args={[0.24, 16, 12]} /><meshToonMaterial color="#ffffff" /></mesh>
      {[-0.08, 0.08].map(x => <mesh key={x} position={[x, 1.5, 0.21]}><sphereGeometry args={[0.03, 8, 6]} /><meshToonMaterial color="#222222" /></mesh>)}
      {[0.9, 1.05].map(y => <mesh key={y} position={[0, y, 0.33]}><sphereGeometry args={[0.035, 8, 6]} /><meshToonMaterial color="#222222" /></mesh>)}
      <mesh position={[0, 1.44, 0.3]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.045, 0.22, 8]} /><meshToonMaterial color="#ff8a2a" /></mesh>
      <mesh position={[0, 1.24, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.24, 0.06, 8, 18]} /><meshToonMaterial color={scarf} /></mesh>
      <mesh position={[0.16, 1.1, 0.2]} rotation={[0.3, 0, -0.3]}><boxGeometry args={[0.1, 0.28, 0.04]} /><meshToonMaterial color={scarf} /></mesh>
      <mesh position={[0, 1.65, 0]}><cylinderGeometry args={[0.26, 0.26, 0.03, 16]} /><meshToonMaterial color="#222222" /></mesh>
      <mesh position={[0, 1.8, 0]}><cylinderGeometry args={[0.16, 0.17, 0.28, 16]} /><meshToonMaterial color="#222222" /></mesh>
      <mesh position={[0, 1.7, 0]}><cylinderGeometry args={[0.172, 0.172, 0.06, 16]} /><meshToonMaterial color={RED} /></mesh>
      {[-1, 1].map(k => (
        <mesh key={k} position={[k * 0.42, 1.08, 0]} rotation={[0, 0, k * -0.9]}><cylinderGeometry args={[0.02, 0.025, 0.45, 5]} /><meshToonMaterial color="#6b4428" /></mesh>
      ))}
    </group>
  );
}

const caneTex = (() => {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 32;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 32);
  g.fillStyle = RED;
  for (let x = -32; x < 160; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 14, 0); g.lineTo(x + 30, 32); g.lineTo(x + 16, 32); g.fill(); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 1);
  return t;
})();
/** A striped candy cane, hook at the top; faces +z with the hook bending toward -x. */
export function CandyCane({ position, rot = 0, scale = 1 }: { position: [number, number, number]; rot?: number; scale?: number }) {
  const geo = useMemo(() => {
    const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(0, 1.75, 0),
      new THREE.Vector3(-0.12, 1.98, 0), new THREE.Vector3(-0.34, 2.0, 0), new THREE.Vector3(-0.5, 1.85, 0), new THREE.Vector3(-0.52, 1.65, 0)];
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.08, 10, false);
  }, []);
  return (
    <mesh geometry={geo} position={position} rotation={[0, rot, 0]} scale={scale} castShadow>
      <meshToonMaterial color="#ffffff" map={caneTex ?? undefined} />
    </mesh>
  );
}

// ---------------------------------------------------------------- Santa's sleigh fly-by
const FUR = '#8a5a36', ANTLER = '#e8d6b0';
/** A reindeer mid-gallop: body bobs and pitches, front and back legs swing in pairs. Faces +z. */
function Reindeer({ lead, ph, gait }: { lead?: boolean; ph: number; gait: MutableRefObject<number> }) {
  const body = useRef<THREE.Group>(null!), front = useRef<THREE.Group>(null!), back = useRef<THREE.Group>(null!), head = useRef<THREE.Group>(null!);
  useFrame(() => {
    const t = gait.current + ph;
    body.current.position.y = Math.abs(Math.sin(t)) * 0.12;
    body.current.rotation.x = Math.sin(t) * 0.12;
    head.current.rotation.x = Math.sin(t + 0.6) * 0.15;
    // gallop: front pair together, back pair together, half a stride apart
    front.current.children.forEach(l => { l.rotation.x = Math.sin(t) * 0.8; });
    back.current.children.forEach(l => { l.rotation.x = -Math.sin(t) * 0.8; });
  });
  const leg = (x: number) => (
    <group key={x} position={[x, 0, 0]}>
      <mesh position={[0, -0.18, 0]}><cylinderGeometry args={[0.035, 0.03, 0.36, 6]} /><meshToonMaterial color={FUR} /></mesh>
      <mesh position={[0, -0.37, 0]}><sphereGeometry args={[0.04, 6, 5]} /><meshToonMaterial color="#3a2a20" /></mesh>
    </group>
  );
  return (
    <group ref={body}>
      <mesh position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><capsuleGeometry args={[0.17, 0.5, 4, 10]} /><meshToonMaterial color={FUR} /></mesh>
      <mesh position={[0, 0.5, -0.42]}><sphereGeometry args={[0.07, 8, 6]} /><meshToonMaterial color="#ffffff" /></mesh>
      {/* red harness collar with a gold bell */}
      <mesh position={[0, 0.6, 0.26]} rotation={[1.1, 0, 0]}><torusGeometry args={[0.13, 0.035, 6, 14]} /><meshToonMaterial color={RED} /></mesh>
      <mesh position={[0, 0.5, 0.33]}><sphereGeometry args={[0.045, 8, 6]} /><meshToonMaterial color={GOLD} /></mesh>
      <group ref={head} position={[0, 0.72, 0.34]}>
        <mesh position={[0, 0.06, 0.04]} rotation={[0.5, 0, 0]}><cylinderGeometry args={[0.07, 0.09, 0.3, 8]} /><meshToonMaterial color={FUR} /></mesh>
        <mesh position={[0, 0.2, 0.16]}><sphereGeometry args={[0.13, 12, 10]} /><meshToonMaterial color={FUR} /></mesh>
        <mesh position={[0, 0.16, 0.3]}><sphereGeometry args={[0.055, 10, 8]} />
          {lead ? <meshBasicMaterial color="#ff2a2a" toneMapped={false} /> : <meshToonMaterial color="#3a2a20" />}
        </mesh>
        {[-1, 1].map(k => (
          <group key={k} position={[k * 0.08, 0.31, 0.13]} rotation={[0, 0, k * -0.5]}>
            <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.015, 0.02, 0.24, 5]} /><meshToonMaterial color={ANTLER} /></mesh>
            <mesh position={[k * 0.05, 0.18, 0.02]} rotation={[0, 0, k * -0.9]}><cylinderGeometry args={[0.012, 0.015, 0.14, 5]} /><meshToonMaterial color={ANTLER} /></mesh>
          </group>
        ))}
      </group>
      <group ref={front} position={[0, 0.42, 0.25]}>{[-0.1, 0.1].map(leg)}</group>
      <group ref={back} position={[0, 0.42, -0.25]}>{[-0.1, 0.1].map(leg)}</group>
    </group>
  );
}

/** Santa in his seat: turns to the camera and waves his right arm for the middle of the pass. */
function Santa({ wave, look }: { wave: MutableRefObject<number>; look: MutableRefObject<number> }) {
  const upper = useRef<THREE.Group>(null!), arm = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    upper.current.rotation.y = look.current;
    const w = wave.current;
    arm.current.rotation.z = -0.4 - w * (1.9 + Math.sin(clock.elapsedTime * 9) * 0.45);
  });
  return (
    <group position={[0, 0.62, -0.15]}>
      <mesh position={[0, 0.2, 0]} castShadow><sphereGeometry args={[0.3, 14, 12]} /><meshToonMaterial color={RED} /></mesh>
      <mesh position={[0, 0.2, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.28, 0.05, 6, 16]} /><meshToonMaterial color="#222222" /></mesh>
      <mesh position={[0, 0.2, 0.27]}><boxGeometry args={[0.1, 0.08, 0.04]} /><meshToonMaterial color={GOLD} /></mesh>
      <group ref={upper} position={[0, 0.45, 0]}>
        <mesh position={[0, 0.12, 0.02]}><sphereGeometry args={[0.17, 14, 12]} /><meshToonMaterial color="#f6c9a8" /></mesh>
        <mesh position={[0, 0.03, 0.1]}><sphereGeometry args={[0.15, 12, 10]} /><meshToonMaterial color="#ffffff" /></mesh>
        <mesh position={[0, 0.12, 0.18]}><sphereGeometry args={[0.04, 8, 6]} /><meshToonMaterial color="#f29a8a" /></mesh>
        {[-0.06, 0.06].map(x => <mesh key={x} position={[x, 0.18, 0.15]}><sphereGeometry args={[0.022, 6, 5]} /><meshToonMaterial color="#222222" /></mesh>)}
        <mesh position={[0, 0.27, 0.01]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.15, 0.04, 6, 16]} /><meshToonMaterial color="#ffffff" /></mesh>
        <group position={[0, 0.3, 0]} rotation={[-0.5, 0, 0]}>
          <mesh position={[0, 0.14, 0]}><coneGeometry args={[0.15, 0.3, 12]} /><meshToonMaterial color={RED} /></mesh>
          <mesh position={[0, 0.3, 0]}><sphereGeometry args={[0.05, 8, 6]} /><meshToonMaterial color="#ffffff" /></mesh>
        </group>
      </group>
      {/* left hand on the reins, right arm waves (pivot at the shoulder) */}
      <mesh position={[-0.22, 0.25, 0.22]} rotation={[1.2, 0, 0.3]}><capsuleGeometry args={[0.06, 0.2, 3, 8]} /><meshToonMaterial color={RED} /></mesh>
      <group ref={arm} position={[0.24, 0.36, 0]}>
        <mesh position={[0.15, 0, 0]} rotation={[0, 0, Math.PI / 2]}><capsuleGeometry args={[0.06, 0.22, 3, 8]} /><meshToonMaterial color={RED} /></mesh>
        <mesh position={[0.32, 0, 0]}><sphereGeometry args={[0.075, 8, 6]} /><meshToonMaterial color="#ffffff" /></mesh>
      </group>
    </group>
  );
}

function Sleigh() {
  return (
    <group>
      <mesh position={[0, 0.42, 0]} castShadow><boxGeometry args={[0.8, 0.4, 1.1]} /><meshToonMaterial color={RED} /></mesh>
      <mesh position={[0, 0.7, -0.45]}><boxGeometry args={[0.8, 0.35, 0.2]} /><meshToonMaterial color={RED} /></mesh>
      <mesh position={[0, 0.63, 0]}><boxGeometry args={[0.84, 0.05, 1.14]} /><meshToonMaterial color={GOLD} /></mesh>
      <mesh position={[0, 0.88, -0.45]}><boxGeometry args={[0.84, 0.04, 0.24]} /><meshToonMaterial color={GOLD} /></mesh>
      {[-0.36, 0.36].map(x => (
        <mesh key={x} position={[x, 0.12, 0.1]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.65, 0.03, 6, 24, Math.PI * 0.55]} /><meshToonMaterial color={GOLD} />
        </mesh>
      ))}
      {/* sack of presents behind Santa, a couple peeking out */}
      <mesh position={[0, 0.85, -0.5]}><sphereGeometry args={[0.28, 12, 10]} /><meshToonMaterial color="#8a6a3a" /></mesh>
      <mesh position={[0.08, 1.12, -0.5]} rotation={[0.2, 0.5, 0.2]}><boxGeometry args={[0.16, 0.16, 0.16]} /><meshToonMaterial color="#4cc9f0" /></mesh>
      <mesh position={[-0.1, 1.1, -0.45]} rotation={[-0.2, 0.2, -0.3]}><boxGeometry args={[0.14, 0.14, 0.14]} /><meshToonMaterial color="#3ddc97" /></mesh>
    </group>
  );
}

/** Two thin lines from the sleigh front to each reindeer pair (static; the deer bob a little under them). */
function Reins({ to }: { to: [number, number, number][] }) {
  const geo = useMemo(() => {
    const pts: number[] = [];
    for (const [x, y, z] of to) pts.push(x * 0.6, 0.75, 0.55, x, y, z);
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  }, [to]);
  return <lineSegments geometry={geo}><lineBasicMaterial color="#5a2a1a" /></lineSegments>;
}

const DEER: [number, number][] = [[-0.3, 1.4], [0.3, 1.4], [-0.3, 2.5], [0.3, 2.5]];
const TRAIL = 90, GIFTS = 4;
/**
 * Santa's sleigh crosses the top of the current view now and then (like the toy plane): reindeer
 * galloping, a sparkle trail, Santa turning to wave at the camera and tossing presents overboard.
 * Add ?santa to the URL to send one every few seconds (testing).
 */
const RIDE = { checkMs: 25_000, chance: 0.75, ms: 13_000, depth: 26, ndcY: 0.3, scale: 1.1 };
/**
 * `skyY`: a high pass must clear the ordinary city (office towers top out near 6).
 * The road close-ups look down from ~5 units up, so their frame holds no sky at all: there the pass
 * runs low and near instead, `nearY` up along the `nearNdcY` ray, between the tile row and the first
 * buildings (at most `nearPast` beyond the point the camera aims at), scaled down as it comes closer.
 */
const SKY = { skyY: 8, nearY: 3.5, nearNdcY: 0.75, nearPast: 4, minDepth: 8, minScale: 0.6 };
interface Ride { from: THREE.Vector3; to: THREE.Vector3; scale: number; t0: number }

/** Unit view ray through a screen point (NDC). */
const rayAt = (camera: THREE.Camera, ndcX: number, ndcY: number) =>
  new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();

/** Path for a pass across the current view: high over the city when the frame shows sky, else low and near. */
function planRide(camera: THREE.Camera, dir: 1 | -1): Omit<Ride, 't0'> {
  const cam = camera.position;
  const pathAt = (ndcY: number, depth: number) =>
    [-1.6 * dir, 0, 1.6 * dir].map(x => cam.clone().addScaledVector(rayAt(camera, x, ndcY), depth));
  // lowest screen height whose whole path (ends and middle) clears the rooftops
  for (let ndcY = RIDE.ndcY; ndcY <= 0.9 + 1e-6; ndcY += 0.05) {
    const pts = pathAt(ndcY, RIDE.depth);
    if (pts.every(p => p.y >= SKY.skyY)) return { from: pts[0], to: pts[2], scale: RIDE.scale };
  }
  // close-up: no sky in frame, so fly in front of the city instead of into (or under) it
  const down = -rayAt(camera, 0, SKY.nearNdcY).y;
  const aimDown = -rayAt(camera, 0, 0).y;
  const maxDepth = aimDown > 0.01 ? Math.min(RIDE.depth, cam.y / aimDown + SKY.nearPast) : RIDE.depth;
  const depth = down > 0.01 ? THREE.MathUtils.clamp((cam.y - SKY.nearY) / down, SKY.minDepth, maxDepth) : maxDepth;
  const pts = pathAt(SKY.nearNdcY, depth);
  return { from: pts[0], to: pts[2], scale: RIDE.scale * Math.max(SKY.minScale, depth / RIDE.depth) };
}
export function SantaFlyBy() {
  const camera = useThree(st => st.camera);
  const [ride, setRide] = useState<Ride | null>(null);
  useEffect(() => {
    const test = new URLSearchParams(location.search).has('santa');
    const go = () => {
      if (!test && Math.random() > RIDE.chance) return;
      const dir = Math.random() < 0.5 ? 1 : -1;
      setRide(r => r ?? { ...planRide(camera, dir), t0: Date.now() });
    };
    const first = setTimeout(go, test ? 1000 : 8000); // a first pass soon after the theme comes on
    const id = setInterval(go, test ? 6000 : RIDE.checkMs);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [camera]);
  return ride ? <SantaRide key={ride.t0} ride={ride} done={() => setRide(null)} /> : null;
}

function SantaRide({ ride, done }: { ride: Ride; done: () => void }) {
  const camera = useThree(st => st.camera);
  const g = useRef<THREE.Group>(null!);
  const gait = useRef(0), wave = useRef(0), look = useRef(0);
  const trail = useRef<THREE.InstancedMesh>(null!);
  const parts = useMemo(() => Array.from({ length: TRAIL }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), age: 99, c: 0 })), []);
  const next = useRef(0);
  const gifts = useMemo(() => Array.from({ length: GIFTS }, (_, i) => ({ at: 0.3 + i * 0.13, live: false, p: new THREE.Vector3(), v: new THREE.Vector3(), spin: new THREE.Vector3(), age: 0 })), []);
  const giftRefs = useRef<(THREE.Group | null)[]>([]);
  const o = useMemo(() => new THREE.Object3D(), []), c = useMemo(() => new THREE.Color(), []);
  const ended = useRef(false);
  const vel = useMemo(() => ride.to.clone().sub(ride.from).divideScalar(RIDE.ms / 1000), [ride]);
  useFrame(({ clock }, dt) => {
    const u = (Date.now() - ride.t0) / RIDE.ms, t = clock.elapsedTime;
    if (u >= 1.25) { if (!ended.current) { ended.current = true; done(); } return; } // let the trail and gifts finish
    const gr = g.current;
    gr.visible = u < 1;
    if (u < 1) {
      // across the view on a gentle arc, bobbing with the gallop
      gr.position.lerpVectors(ride.from, ride.to, u);
      gr.position.y += Math.sin(u * Math.PI) * 1.2 + Math.sin(t * 2.2) * 0.2;
      gr.rotation.set(Math.sin(t * 2.2) * 0.05 - 0.08, Math.atan2(vel.x, vel.z), Math.sin(t * 1.3) * 0.08, 'YXZ');
      gait.current += dt * 9;
      // turn to the camera and wave through the middle of the pass
      const mid = smoothstep(0.25, 0.4, u) * (1 - smoothstep(0.72, 0.85, u));
      wave.current = mid;
      const toCam = camera.position.clone().sub(gr.position);
      const yaw = Math.atan2(toCam.x, toCam.z) - gr.rotation.y;
      look.current = Math.atan2(Math.sin(yaw), Math.cos(yaw)) * 0.8 * mid;
      // sparkle trail from the runners
      for (let k = 0; k < 2; k++) {
        const q = parts[next.current]; next.current = (next.current + 1) % TRAIL;
        q.p.set((Math.random() - 0.5) * 0.6, 0.2, -0.6).multiplyScalar(ride.scale).applyEuler(gr.rotation).add(gr.position);
        q.v.set((Math.random() - 0.5) * 0.4, -0.3 - Math.random() * 0.4, (Math.random() - 0.5) * 0.4);
        q.age = 0; q.c = Math.floor(Math.random() * FESTIVE.length);
      }
      // presents tossed overboard at set points
      for (const gf of gifts) if (!gf.live && u >= gf.at) {
        gf.live = true; gf.age = 0;
        gf.p.copy(gr.position);
        gf.v.copy(vel).multiplyScalar(0.6).add(new THREE.Vector3(0, 1.5, 0));
        gf.spin.set(Math.random() * 4, Math.random() * 4, Math.random() * 4);
      }
    }
    parts.forEach((q, i) => {
      q.age += dt;
      const life = 1.6, k = Math.max(0, 1 - q.age / life);
      q.p.addScaledVector(q.v, dt);
      o.position.copy(q.p); o.rotation.set(0, 0, q.age * 3); o.scale.setScalar(k * 0.3); o.updateMatrix();
      trail.current.setMatrixAt(i, o.matrix);
      trail.current.setColorAt(i, c.set(FESTIVE[q.c]));
    });
    trail.current.instanceMatrix.needsUpdate = true;
    trail.current.instanceColor!.needsUpdate = true;
    gifts.forEach((gf, i) => {
      const el = giftRefs.current[i]; if (!el) return;
      el.visible = gf.live && gf.age < 3;
      if (!gf.live) return;
      gf.age += dt;
      gf.v.y -= 6 * dt;
      gf.p.addScaledVector(gf.v, dt);
      el.position.copy(gf.p);
      el.rotation.set(gf.spin.x * gf.age, gf.spin.y * gf.age, gf.spin.z * gf.age);
    });
  });
  const reins = useMemo(() => DEER.map(([x, z]) => [x, 0.7, z] as [number, number, number]), []);
  return (
    <>
      <group ref={g} position={ride.from} scale={ride.scale}>
        <Sleigh />
        <Santa wave={wave} look={look} />
        <Reins to={reins} />
        {DEER.map(([x, z], i) => (
          <group key={i} position={[x, 0.15 + (i >= 2 ? 0.1 : 0), z]}><Reindeer lead={i === 3} ph={i * 0.7} gait={gait} /></group>
        ))}
      </group>
      <instancedMesh ref={trail} args={[starGeo, undefined, TRAIL]} frustumCulled={false} scale={1}>
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
      {gifts.map((_, i) => (
        <group key={i} ref={el => { giftRefs.current[i] = el; }} visible={false} scale={1.2}>
          <Gift position={[0, -0.2, 0]} size={[0.4, 0.4, 0.4]} color={FESTIVE[(i * 2) % FESTIVE.length]} ribbon="#ffffff" />
        </group>
      ))}
    </>
  );
}
const smoothstep = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

// ---------------------------------------------------------------- Astra stage, Christmas edition
const ARCH = { w: 4.3, h: 4.6, z: -0.7 };
/** Point on the garland arch over the logo, t ∈ [0, 1] from the left foot to the right. */
function archAt(t: number): [number, number, number] {
  const a = Math.PI * (1 - t);
  return [Math.cos(a) * ARCH.w, Math.sin(a) * ARCH.h, ARCH.z];
}
/**
 * Dresses the astra stage for Christmas (BrandCentre's local space, stage scaled ×2 at the origin):
 * a pine garland arch over the logo with chasing lights, red bows and a star, snow drifts on the
 * stage, little trees at its back corners and presents at the front.
 */
export function XmasStage() {
  const { tube, bulbs, tufts } = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 25 }, (_, i) => new THREE.Vector3(...archAt(i / 24))));
    const bulbs = Array.from({ length: 46 }, (_, i) => {
      const [x, y, z] = archAt(0.02 + (i / 45) * 0.96);
      return [x, y, z + 0.18] as [number, number, number];
    });
    const r = new Rng(1224);
    // fluffy pine tufts along the tube so it reads as garland, not pipe
    const tufts = Array.from({ length: 70 }, (_, i) => {
      const [x, y, z] = archAt(i / 69);
      return [x + (r.next() - 0.5) * 0.2, y + (r.next() - 0.5) * 0.2, z + (r.next() - 0.5) * 0.2, 0.17 + r.next() * 0.08] as const;
    });
    return { tube: new THREE.TubeGeometry(curve, 80, 0.17, 8, false), bulbs, tufts };
  }, []);
  const bRef = useRef<THREE.InstancedMesh>(null!), tRef = useRef<THREE.InstancedMesh>(null!);
  const star = useRef<THREE.Mesh>(null!);
  const o = useMemo(() => new THREE.Object3D(), []), c = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    bulbs.forEach((p, i) => { o.position.set(...p); o.scale.setScalar(1); o.rotation.set(0, 0, 0); o.updateMatrix(); bRef.current.setMatrixAt(i, o.matrix); bRef.current.setColorAt(i, c.set(FESTIVE[i % FESTIVE.length])); });
    tufts.forEach(([x, y, z, s], i) => { o.position.set(x, y, z); o.scale.setScalar(s); o.rotation.set(i, i * 2, 0); o.updateMatrix(); tRef.current.setMatrixAt(i, o.matrix); });
    bRef.current.instanceMatrix.needsUpdate = true; bRef.current.instanceColor!.needsUpdate = true; tRef.current.instanceMatrix.needsUpdate = true;
    bRef.current.computeBoundingSphere(); tRef.current.computeBoundingSphere();
  }, [bulbs, tufts, o, c]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    star.current.rotation.y = t * 0.9;
    // lights chase up both sides of the arch toward the star
    bulbs.forEach((_, i) => {
      const fromTop = Math.abs(i - (bulbs.length - 1) / 2);
      const k = 0.4 + 0.6 * Math.max(0, Math.sin(t * 3 + fromTop * 0.5));
      bRef.current.setColorAt(i, c.set(FESTIVE[i % FESTIVE.length]).multiplyScalar(k));
    });
    bRef.current.instanceColor!.needsUpdate = true;
  });
  const bow = (p: [number, number, number], s = 1) => (
    <group key={p.join()} position={p} scale={s}>
      {[-1, 1].map(k => (
        <mesh key={k} position={[k * 0.17, 0, 0]} rotation={[0, 0, k * 0.4]} scale={[1, 0.7, 0.5]}><torusGeometry args={[0.15, 0.06, 6, 14]} /><meshToonMaterial color={RED} /></mesh>
      ))}
      {[-1, 1].map(k => (
        <mesh key={'t' + k} position={[k * 0.09, -0.2, 0]} rotation={[0, 0, k * 0.35]}><boxGeometry args={[0.08, 0.3, 0.03]} /><meshToonMaterial color={RED} /></mesh>
      ))}
      <mesh><sphereGeometry args={[0.07, 8, 6]} /><meshToonMaterial color="#c21f33" /></mesh>
    </group>
  );
  const top = archAt(0.5);
  return (
    <group>
      <mesh geometry={tube} castShadow><meshToonMaterial color="#1f7a43" /></mesh>
      <instancedMesh ref={tRef} args={[undefined, undefined, tufts.length]}>
        <icosahedronGeometry args={[1, 0]} /><meshToonMaterial color="#2a9a55" />
      </instancedMesh>
      <instancedMesh ref={bRef} args={[undefined, undefined, bulbs.length]}>
        <sphereGeometry args={[0.08, 8, 6]} /><meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
      {[0.2, 0.35, 0.65, 0.8].map(t => { const [x, y, z] = archAt(t); return bow([x, y - 0.05, z + 0.25], 0.9); })}
      {bow([top[0], top[1] - 0.25, top[2] + 0.3], 1.5)}
      <mesh ref={star} geometry={starGeo} position={[top[0], top[1] + 0.5, top[2]]} scale={1.3}><meshBasicMaterial color="#ffe066" toneMapped={false} /></mesh>
      <Sparkles count={20} scale={[1.5, 1.5, 1]} position={[top[0], top[1] + 0.5, top[2]]} size={7} speed={0.5} color="#fff3a0" />
      {/* garland feet: a snowy base under each end */}
      {[-1, 1].map(k => (
        <mesh key={k} position={[k * ARCH.w, 0.1, ARCH.z]} scale={[1, 0.45, 1]}><sphereGeometry args={[0.45, 14, 10]} /><meshToonMaterial color={XMAS.snow} /></mesh>
      ))}
      {/* snow drifts by the stage's front corners */}
      {[[-4.2, 0.2, 1.3, 0.5], [4.1, 0.2, 1.4, 0.5]].map(([x, y, z, s], i) => (
        <mesh key={i} position={[x, y, z]} scale={[s * 1.6, s * 0.35, s]}><sphereGeometry args={[1, 16, 10]} /><meshToonMaterial color={XMAS.snow} /></mesh>
      ))}
      {/* small trees on the back corners, presents at the front */}
      <ChristmasTree position={[-4.0, 0.15, -1.0]} scale={0.38} gifts={false} />
      <ChristmasTree position={[4.0, 0.15, -1.0]} scale={0.38} gifts={false} />
      <Poinsettias />
      <Gift position={[-3.0, 0.2, 1.75]} size={[0.5, 0.42, 0.5]} color="#ff4d6d" ribbon={GOLD} rot={0.3} />
      <Gift position={[-2.45, 0.2, 1.95]} size={[0.32, 0.5, 0.32]} color="#4cc9f0" ribbon="#ffffff" rot={-0.4} />
      <Gift position={[2.8, 0.2, 1.8]} size={[0.48, 0.38, 0.48]} color="#b583ff" ribbon={GOLD} rot={-0.2} />
      <Gift position={[3.35, 0.2, 1.95]} size={[0.3, 0.3, 0.3]} color="#3ddc97" ribbon={RED} rot={0.5} />
    </group>
  );
}

/** Where the scattered snowmen and gift piles in the park go (filled in by Decor's scatter). */
export interface XmasScatter { snowmen: [number, number, number, number][]; gifts: [number, number, number, number][]; baubles: [number, number, number, number][] }
export function ParkXmas({ items }: { items: XmasScatter }) {
  const scarves = [RED, '#4cc9f0', '#b583ff', GOLD, '#ff8fd0', GREEN];
  const boxes: [string, string][] = [[RED, GOLD], ['#4cc9f0', '#ffffff'], ['#b583ff', GOLD], [GOLD, RED], ['#ff8fd0', '#ffffff'], [GREEN, '#ffe14d']];
  return (
    <>
      {items.snowmen.map(([x, y, z, r], i) => <Snowman key={'s' + i} position={[x, y, z]} rot={r} scale={0.75 + (i % 3) * 0.12} scarf={scarves[i % scarves.length]} />)}
      <GiantBaubles items={items.baubles} />
      {items.gifts.map(([x, y, z, r], i) => {
        const [c, rb] = boxes[i % boxes.length];
        return (
          <group key={'g' + i} position={[x, y, z]} rotation={[0, r, 0]}>
            <Gift position={[0, 0, 0]} size={[0.42, 0.36, 0.42]} color={c} ribbon={rb} />
            <Gift position={[0.42, 0, 0.18]} size={[0.28, 0.42, 0.28]} color={boxes[(i + 1) % boxes.length][0]} ribbon={boxes[(i + 1) % boxes.length][1]} rot={0.5} />
          </group>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- Santa hat for the pawns
const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _box = new THREE.Box3();
/**
 * Where the head is in `root`'s own space: the mesh reaching highest (head or hair), as its box.
 * Pawn models differ (own hair, hats, buns), so the hat is fitted to whatever is on top.
 * `skip` is left out of the search (the hat itself).
 */
function headBox(root: THREE.Object3D, skip: THREE.Object3D): THREE.Box3 | null {
  root.updateWorldMatrix(true, true);
  _inv.copy(root.matrixWorld).invert();
  const boxes: THREE.Box3[] = [];
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (p === skip) return;
    mesh.geometry.computeBoundingBox();
    boxes.push(_box.copy(mesh.geometry.boundingBox!).applyMatrix4(_m.multiplyMatrices(_inv, mesh.matrixWorld)).clone());
  });
  if (!boxes.length) return null;
  const top = Math.max(...boxes.map(b => b.max.y));
  // the biggest of the meshes that reach the top (the head, not a stray hair tuft)
  const near = boxes.filter(b => b.max.y > top - 0.08);
  return near.reduce((a, b) => (b.max.x - b.min.x > a.max.x - a.min.x ? b : a));
}

/**
 * A soft cone swept along `curve`: radius r0 at the start tapering to r1 at the end, smooth-shaded so
 * it reads as cloth. Open at the base (hidden under the brim), nearly closed at the tip (under the pompom).
 */
function taperedTube(curve: THREE.Curve<THREE.Vector3>, segs: number, radial: number, r0: number, r1: number) {
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [], idx: number[] = [];
  const p = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, p);
    const r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      v.copy(frames.normals[i]).multiplyScalar(Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r).add(p);
      pos.push(v.x, v.y, v.z);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Hat body for a head of radius 1: rises from the brim, then flops over to the back and side. */
const HAT_TIP = new THREE.Vector3(0.42, 0.72, -0.98);
const hatGeo = taperedTube(new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.55, -0.05), new THREE.Vector3(0.05, 0.98, -0.3),
  new THREE.Vector3(0.22, 1.02, -0.72), HAT_TIP,
]), 40, 20, 0.86, 0.07);

/**
 * A Santa hat that sits on the head of the model beside it (its parent group's other children):
 * fitted once the GLB has loaded, and refitted if the model is swapped. Built for a head of radius 1:
 * pulled down over the crown with the fur brim hugging the head, the tip flopping back over one side.
 */
export function SantaHat() {
  const g = useRef<THREE.Group>(null!);
  const seen = useRef(-1);
  useFrame(() => {
    const root = g.current.parent;
    if (!root) return;
    let n = 0;
    root.traverse(o => { if ((o as THREE.Mesh).isMesh) n++; });
    if (n === seen.current) return; // nothing new loaded since the last fit
    seen.current = n;
    const head = headBox(root, g.current);
    g.current.visible = !!head;
    if (!head) return;
    const r = Math.max(head.max.x - head.min.x, head.max.z - head.min.z) / 2;
    // the brim sits just below the crown, so the hat rides high on the head
    g.current.position.set((head.min.x + head.max.x) / 2, head.max.y - r * 0.2, (head.min.z + head.max.z) / 2);
    g.current.scale.setScalar(r);
  });
  return (
    <group ref={g} visible={false}>
      {/* tipped back a little so the brim clears the eyes */}
      <group rotation={[-0.22, 0, 0]}>
        <mesh geometry={hatGeo} castShadow><meshToonMaterial color={RED} side={THREE.DoubleSide} /></mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 1.25]}><torusGeometry args={[0.88, 0.17, 10, 32]} /><meshToonMaterial color="#ffffff" /></mesh>
        <mesh position={HAT_TIP}><sphereGeometry args={[0.2, 14, 10]} /><meshToonMaterial color="#ffffff" /></mesh>
      </group>
    </group>
  );
}
