import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { Rng } from '@astra/shared';
import { HOSP_POS, JAIL_POS, PATH, distToPath, insideLoop, tilePos } from '../layout';
import { Fader } from './Fader';
import { on } from './perf';
import { CELEBS, InstancedProp, LiveInstances, Prop, type LivePose, type Placement, type PropName } from './Prop';
import { useOptTexture } from './textures';
import { findRig, poseWalk, type Rig } from './walk';
import { CandyCane, ChristmasTree, ParkXmas, RoadLights, SantaFlyBy, XMAS, XmasStage, type XmasScatter } from './Christmas';

export const LOGO_Z = -3.4;
const POND: [number, number] = [0, 3.4];

// ---------------------------------------------------------------- the island
// Taipei sits on a toy-diorama island: a rounded super-ellipse slab with a terracotta rim,
// floating in a teal sea. Everything city-related stays inside it.
const ISLAND = { cx: 0, cz: -4, a: 36, b: 30, n: 4, depth: 1.6 };
const SEA_Y = -1.1;
/** <1 inside; `margin` (world units, approx.) pulls the boundary inward. */
function islandValue(x: number, z: number, margin = 0) {
  const a = ISLAND.a - margin, b = ISLAND.b - margin;
  return Math.pow(Math.abs((x - ISLAND.cx) / a), ISLAND.n) + Math.pow(Math.abs((z - ISLAND.cz) / b), ISLAND.n);
}
const onIsland = (x: number, z: number, margin = 0) => islandValue(x, z, margin) < 1;
function islandOutline(grow = 0, n = 160): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    const x = ISLAND.cx + (ISLAND.a + grow) * Math.sign(c) * Math.pow(Math.abs(c), 2 / ISLAND.n);
    const z = ISLAND.cz + (ISLAND.b + grow) * Math.sign(s) * Math.pow(Math.abs(s), 2 / ISLAND.n);
    pts.push(new THREE.Vector2(x, -z)); // shape space: y = -z (rotated onto the ground below)
  }
  return pts;
}

function Island({ xmas }: { xmas: boolean }) {
  const geo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(islandOutline()), {
      depth: ISLAND.depth, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.5, bevelSegments: 4, curveSegments: 1,
    });
    return g;
  }, []);
  // groups: 0 = caps (paving), 1 = sides (terracotta rim)
  return (
    <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, -(ISLAND.depth + 0.35), 0]} receiveShadow castShadow>
      <meshToonMaterial attach="material-0" color={xmas ? XMAS.snowShade : '#f6f0e4'} />
      <meshToonMaterial attach="material-1" color="#d98a62" />
    </mesh>
  );
}

function Sea({ xmas }: { xmas: boolean }) {
  const water = useOptTexture('water');
  useMemo(() => { if (water) { water.repeat.set(30, 30); } }, [water]);
  useFrame((_, dt) => { if (water) { water.offset.x += dt * 0.01; water.offset.y += dt * 0.006; } });
  const foam = useMemo(() => {
    const shape = new THREE.Shape(islandOutline(2.2));
    shape.holes.push(new THREE.Path(islandOutline(0.2).reverse()));
    return new THREE.ShapeGeometry(shape, 1);
  }, []);
  const foamRef = useRef<THREE.MeshBasicMaterial>(null!);
  useFrame(({ clock }) => { foamRef.current.opacity = 0.45 + Math.sin(clock.elapsedTime * 1.3) * 0.15; });
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, SEA_Y, 0]} receiveShadow>
        <circleGeometry args={[160, 64]} />
        <meshToonMaterial key={water ? 'tex' : 'flat'} color={xmas ? XMAS.sea : water ? '#8fd0d6' : '#5aa9b4'} map={water ?? undefined} />
      </mesh>
      <mesh geometry={foam} rotation={[-Math.PI / 2, 0, 0]} position={[0, SEA_Y + 0.03, 0]}>
        <meshBasicMaterial ref={foamRef} color="#ffffff" transparent opacity={0.5} />
      </mesh>
    </group>
  );
}

/** A green far shore across the water, with hills and spinning wind turbines. */
function FarShore({ xmas }: { xmas: boolean }) {
  const hills = useMemo<Placement[]>(() => {
    const rng = new Rng(31);
    return Array.from({ length: 10 }, (_, i) => ({ p: [-95 + i * 21 + rng.next() * 8, SEA_Y + 0.6, -82 - rng.next() * 10], r: rng.next() * 6, s: 9 + rng.next() * 7 }));
  }, []);
  const turbines = useMemo(() => [[-48, -66], [-38, -69], [40, -66], [52, -64], [62, -68]] as [number, number][], []);
  const rotors = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => rotors.current.forEach((r, i) => { if (r) r.rotation.z += dt * (0.8 + i * 0.07); }));
  return (
    <group>
      <mesh position={[0, SEA_Y + 0.3, -80]} receiveShadow>
        <boxGeometry args={[260, 1.2, 34]} /><meshToonMaterial color={xmas ? XMAS.shore : '#9cc88c'} />
      </mesh>
      <InstancedProp name="mountain" items={hills} shadow={false} />
      {turbines.map(([x, z], i) => (
        <group key={i} position={[x, SEA_Y + 0.9, z]} scale={2.2}>
          <Prop name="wind_turbine" shadow={false} />
          {/* The GLB blades lie in XY with the hub at the origin and the shaft along +Z. */}
          <group position={[0, 3.25, 0.2]} ref={el => { rotors.current[i] = el; }}>
            <Prop name="turbine_rotor" shadow={false} />
          </group>
        </group>
      ))}
    </group>
  );
}

function Islets() {
  return (
    <group>
      <Prop name="islet_terraced" position={[-47, SEA_Y + 0.1, 4]} scale={3.2} />
      <Prop name="islet_sand" position={[46, SEA_Y + 0.25, 12]} scale={3} rotation={[0, 0.4, 0]} />
      <Prop name="islet_sand" position={[-38, SEA_Y + 0.25, 30]} scale={2.4} rotation={[0, -0.6, 0]} />
      <Prop name="islet_terraced" position={[44, SEA_Y + 0.1, -26]} scale={2.4} />
    </group>
  );
}

function Sailboats() {
  const boats = useMemo(() => [
    { cx: -44, cz: 18, r: 7, v: 0.05, ph: 0 }, { cx: 42, cz: -6, r: 8, v: -0.04, ph: 2 },
    { cx: 12, cz: 36, r: 10, v: 0.035, ph: 4 }, { cx: -20, cz: -48, r: 9, v: -0.03, ph: 1 },
  ], []);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    boats.forEach((b, i) => {
      const g = refs.current[i]; if (!g) return;
      const a = b.ph + t * b.v;
      g.position.set(b.cx + Math.cos(a) * b.r, SEA_Y + Math.sin(t * 1.4 + i) * 0.06, b.cz + Math.sin(a) * b.r * 0.6);
      g.rotation.set(Math.sin(t * 1.1 + i) * 0.05, -a + (b.v > 0 ? 0 : Math.PI), Math.sin(t * 0.9 + i) * 0.06);
    });
  });
  return <>{boats.map((_, i) => <group key={i} ref={el => (refs.current[i] = el)} scale={2.2}><Prop name="sailboat" shadow={false} /></group>)}</>;
}

// ---------------------------------------------------------------- city grid
// Blocks on a 6-unit grid; streets run between them. MRT rides above the street at z = MRT_Z.
const CELL = 6, BLOCK = 4.7;
const MRT_Z = -21;
const NEAR: PropName[] = ['shophouse_a', 'shophouse_b', 'conv_store', 'tea_shop', 'shophouse_a', 'shophouse_b'];
const MID: PropName[] = ['apt_beige', 'apt_pink', 'apt_mint', 'apt_beige', 'apt_pink', 'office_tower'];
const FAR: PropName[] = ['office_tower', 'apt_mint', 'office_tower', 'apt_pink', 'apt_beige'];
// Landmarks stand in the first row of blocks beside a related tile, so the camera catches them
// when it zooms in on a team landing there. Never on the camera (south) side, where a tall
// building would hide the board; the crane stays out back by the harbour.
const LANDMARKS: { name: PropName; tile?: number; near?: [number, number]; s: number }[] = [
  { name: 'taipei101', tile: 4, s: 1.8 }, // 信義計畫區
  { name: 'bank', tile: 14, s: 1.35 }, // 證交所
  { name: 'red_house', tile: 43, s: 1.4 }, // 華山文創園區 (red-brick heritage)
  { name: 'temple', tile: 27, s: 1.5 }, // 饒河夜市 (慈祐宮)
  { name: 'crane', near: [-20, -27], s: 1.3 },
  { name: 'tao_zhu_yin_yuan', tile: 4, s: 1.5 }, // 陶朱隱園，信義計畫區
  { name: 'liberty_square', near: [30, 0], s: 1.12 }, // 東岸臨海街廓
  { name: 'grand_hotel', near: [-30, 0], s: 1.1 }, // 西岸臨海街廓
  { name: 'north_gate', tile: 39, s: 1.15 }, // 北門（承恩門），鄰近大稻埕碼頭
  { name: 'miramar', near: [24, -6], s: 1 }, // 東側街區，由棋盤面向摩天輪時向左一格
  { name: 'taipei_dome', near: [-24, -6], s: 1.05 }, // 台北大巨蛋，西側街區
];
const FRONT_ROW = 9.5; // block centre within this of the road = first row facing the board
const SOUTH_ROW_Z = 15; // blocks at/after this z sit between the camera and the board

/** rotation.y that turns a model's front (+z) toward (dx, dz), snapped to 90° so blocks line up. */
const faceToward = (dx: number, dz: number) => Math.round(Math.atan2(dx, dz) / (Math.PI / 2)) * (Math.PI / 2);
function nearestPathPoint(x: number, z: number): [number, number] {
  let best = PATH[0], d = Infinity;
  for (let i = 0; i < PATH.length; i += 3) { const p = PATH[i]; const e = Math.hypot(p[0] - x, p[1] - z); if (e < d) { d = e; best = p; } }
  return best;
}

function buildCity() {
  const rng = new Rng(4242);
  const cells: [number, number][] = [];
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 5; j++) {
    const x = i * CELL, z = j * CELL;
    // every corner of the block must be on the island, off the road and outside the park
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => [x + sx * BLOCK / 2, z + sz * BLOCK / 2]);
    if (!corners.every(([cx, cz]) => onIsland(cx, cz, 1.2))) continue;
    if (insideLoop(x, z) || distToPath(x, z) < 4.6) continue;
    if (Math.abs(z - MRT_Z) < BLOCK / 2 + 0.6) continue;
    cells.push([x, z]);
  }
  const blocks: Placement[] = cells.map(([x, z]) => ({ p: [x, 0, z] }));
  const byKind: Record<string, Placement[]> = {};
  const trees: Placement[] = [];
  const used = new Set<string>();
  const front = cells.filter(([x, z]) => distToPath(x, z) < FRONT_ROW && z < SOUTH_ROW_Z);
  for (const lm of LANDMARKS) {
    const [tx, tz] = lm.tile !== undefined ? tilePos(lm.tile) : lm.near!;
    const pool = lm.tile !== undefined ? front : cells;
    let best = pool[0], d = Infinity;
    for (const c of pool) { const e = Math.hypot(c[0] - tx, c[1] - tz); if (e < d && !used.has(String(c))) { d = e; best = c; } }
    used.add(String(best));
    const [px, pz] = nearestPathPoint(best[0], best[1]);
    (byKind[lm.name] ??= []).push({ p: [best[0], 0.12, best[1]], r: lm.name === 'taipei101' ? 0 : faceToward(px - best[0], pz - best[1]), s: lm.s });
  }
  const [plazaX, , plazaZ] = byKind.liberty_square[0].p;
  for (const [x, z] of cells) {
    if (x === plazaX && z === plazaZ) continue; // the plaza landscaping fills this block
    for (const [sx, sz] of [[-1, -1], [1, 1]] as const) {
      if (rng.next() < 0.6) trees.push({ p: [x + sx * (BLOCK / 2 - 0.35), 0.12, z + sz * (BLOCK / 2 - 0.35)], r: rng.next() * 6, s: 0.55 + rng.next() * 0.2 });
    }
    if (used.has(String([x, z]))) continue;
    const dist = distToPath(x, z);
    const [px, pz] = nearestPathPoint(x, z);
    const r = faceToward(px - x, pz - z);
    const pool = z < -20 ? FAR : dist < FRONT_ROW ? NEAR : MID;
    const pick = () => pool[Math.floor(rng.next() * pool.length)];
    if (pool === NEAR) {
      // two narrow shops side by side along the street facing the park
      const along: [number, number] = [Math.cos(r), -Math.sin(r)];
      for (const k of [-1, 1]) (byKind[pick()] ??= []).push({ p: [x + along[0] * k * 1.15, 0.12, z + along[1] * k * 1.15], r, s: 1.0 });
    } else {
      (byKind[pick()] ??= []).push({ p: [x, 0.12, z], r, s: pool === FAR ? 1.15 : 1.05 });
    }
  }
  return { cells, blocks, byKind, trees };
}

/** Raised pavement slabs for every city block (one instanced draw). */
function Blocks({ items }: { items: Placement[] }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    items.forEach((it, i) => { o.position.set(it.p[0], 0.06, it.p[2]); o.updateMatrix(); ref.current.setMatrixAt(i, o.matrix); });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} receiveShadow>
      <boxGeometry args={[BLOCK, 0.12, BLOCK]} />
      <meshToonMaterial color="#fffaf1" />
    </instancedMesh>
  );
}

/** The park: grass inside the road loop (expanded a little past the tiles). */
function Park({ xmas }: { xmas: boolean }) {
  const tex = useOptTexture('ground_grass');
  const grass = xmas ? null : tex; // snow: flat white instead of the lawn texture
  const geo = useMemo(() => {
    const n = PATH.length, pts: THREE.Vector2[] = [];
    for (let i = 0; i < n; i += 2) {
      const a = PATH[(i - 1 + n) % n], b = PATH[(i + 1) % n];
      const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
      let nx = tz / l, nz = -tx / l;
      if (insideLoop(PATH[i][0] + nx * 0.5, PATH[i][1] + nz * 0.5)) { nx = -nx; nz = -nz; }
      pts.push(new THREE.Vector2(PATH[i][0] + nx * 1.9, -(PATH[i][1] + nz * 1.9)));
    }
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts), 1);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 5, uv.getY(i) / 5);
    return g;
  }, []);
  return (
    <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} receiveShadow>
      <meshToonMaterial key={grass ? 'tex' : 'flat'} color={grass ? '#ffffff' : xmas ? XMAS.snow : '#7cc26b'} map={grass ?? undefined} />
    </mesh>
  );
}

const GAZEBO: [number, number] = [-5.6, 7.2];

// ---------------------------------------------------------------- gentle hills in the park
/** Open-lawn test shared by the hills and the scatter: off the road, pond, logo, jail/hospital yards and gazebo. */
const openLawn = (x: number, z: number, pad = 0) =>
  insideLoop(x, z) && distToPath(x, z) > 1.8 + pad &&
  Math.hypot((x - POND[0]) / (5.3 + pad), (z - POND[1]) / (3.1 + pad)) > 1 &&
  !(Math.abs(x) < 5.4 + pad && z > LOGO_Z - 2 - pad && z < LOGO_Z + 3.3 + pad) &&
  ![JAIL_POS, HOSP_POS].some(([cx, cz]) => Math.abs(x - cx) < 2.4 + pad && z > cz - 3.2 - pad && z < cz + 3.6 + pad) &&
  Math.hypot(x - GAZEBO[0], z - GAZEBO[1]) > 2 + pad;

/** How far (roughly, in world units) a point is from anything that must stay flat; ≤ 0 = on it. */
function clearance(x: number, z: number) {
  if (!insideLoop(x, z)) return -1;
  const rect = (cx: number, cz0: number, cz1: number, hw: number) => {
    const dx = Math.abs(x - cx) - hw, dz = Math.max(cz0 - z, z - cz1);
    return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
  };
  return Math.min(
    distToPath(x, z) - 2.0,
    (Math.hypot((x - POND[0]) / 5.3, (z - POND[1]) / 3.1) - 1) * 3.1,
    rect(0, LOGO_Z - 2, LOGO_Z + 3.3, 5.4),
    ...[JAIL_POS, HOSP_POS].map(([cx, cz]) => rect(cx, cz - 3.2, cz + 3.6, 2.4)),
    Math.hypot(x - GAZEBO[0], z - GAZEBO[1]) - 2.2,
  );
}
const smooth = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Gentle rolling lawn: layered waves, faded to flat near the road, pond, logo, yards and gazebo. */
export function parkHeight(x: number, z: number) {
  const m = smooth(0, 2.2, clearance(x, z));
  if (m <= 0) return 0;
  const n = Math.sin(x * 0.42 + 1.3) * Math.cos(z * 0.5 - 0.7) * 0.6
    + Math.sin(x * 0.9 - z * 0.7 + 2.1) * 0.25 + Math.cos(x * 0.23 + z * 0.31) * 0.35;
  return m * Math.max(0, 0.45 + 0.55 * n);
}
/** The lawn's relief, as one grid over the park; wherever it's flat it tucks just under the flat park mesh. */
function Terrain({ xmas }: { xmas: boolean }) {
  const tex = useOptTexture('ground_grass');
  const grass = xmas ? null : tex;
  const geo = useMemo(() => {
    const W = 36, D = 30;
    const g = new THREE.PlaneGeometry(W, D, 144, 120);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = parkHeight(x, z);
      pos.setY(i, y > 0.001 ? y + 0.015 : -0.06);
      uv.setXY(i, x / 5, -z / 5); // same world-space tiling as the flat park
    }
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <mesh geometry={geo} receiveShadow>
      {/* polygonOffset: where the relief is a hair above the flat lawn it must win, not flicker */}
      <meshToonMaterial key={grass ? 'tex' : 'flat'} color={grass ? '#ffffff' : xmas ? XMAS.snow : '#7cc26b'} map={grass ?? undefined} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-4} />
    </mesh>
  );
}

function parkScatter(xmas: boolean) {
  const rng = new Rng(2026);
  const extra: XmasScatter = { snowmen: [], gifts: [], baubles: [] };
  const placed: { x: number; z: number; r: number }[] = [{ x: GAZEBO[0], z: GAZEBO[1], r: 1.6 }];
  const out: Record<string, Placement[]> = {};
  const ok = (x: number, z: number) => openLawn(x, z, -0.2);
  /** Free lawn spots, `radius` apart from everything placed so far. */
  const spots = (count: number, radius: number, take: (x: number, z: number) => void) => {
    let tries = 0, n = 0;
    while (n < count && tries++ < count * 80) {
      const x = (rng.next() * 2 - 1) * 15, z = (rng.next() * 2 - 1) * 12;
      if (!ok(x, z) || placed.some(p => Math.hypot(p.x - x, p.z - z) < p.r + radius)) continue;
      placed.push({ x, z, r: radius });
      take(x, z); n++;
    }
  };
  const put = (name: PropName, count: number, radius: number, scale: [number, number]) => {
    out[name] = out[name] ?? [];
    spots(count, radius, (x, z) => out[name].push({ p: [x, parkHeight(x, z), z], r: rng.next() * Math.PI * 2, s: scale[0] + rng.next() * (scale[1] - scale[0]) }));
  };
  if (xmas) {
    // snowmen face the camera side (+z) give or take; gift piles anywhere
    spots(6, 0.7, (x, z) => extra.snowmen.push([x, parkHeight(x, z), z, (rng.next() - 0.5) * 1.2]));
    spots(7, 0.7, (x, z) => extra.gifts.push([x, parkHeight(x, z), z, rng.next() * Math.PI * 2]));
    spots(10, 0.5, (x, z) => extra.baubles.push([x, parkHeight(x, z), z, rng.next() * Math.PI * 2]));
    put('tree_pine', 16, 0.8, [1.0, 1.45]);
    put('tree_round', 6, 0.9, [1.0, 1.3]);
    put('bush', 14, 0.5, [0.8, 1.1]);
    put('rock', 3, 0.4, [0.8, 1.2]);
    put('rock_flat', 3, 0.4, [0.8, 1.1]);
    out.bench = [-1, 1].map(k => ({ p: [POND[0] + k * 5.6, 0, POND[1] + 0.6] as [number, number, number], r: k > 0 ? -Math.PI / 2 : Math.PI / 2, s: 1.3 }));
    return { props: out, extra };
  }
  put('tree_cherry', 9, 0.9, [1.1, 1.4]);
  put('tree_round', 10, 0.9, [1.0, 1.35]);
  put('tree_pine', 4, 0.8, [1.0, 1.3]);
  put('bush', 18, 0.5, [0.8, 1.1]);
  put('rock', 3, 0.4, [0.8, 1.2]);
  put('rock_flat', 3, 0.4, [0.8, 1.1]);
  put('rock_moss', 2, 0.4, [0.8, 1.2]); // a couple only: moss belongs in the shady, damp corners
  put('mushroom', 5, 0.25, [1.0, 1.3]);
  for (const f of ['flower_pink', 'flower_yellow', 'flower_white', 'flower_blue'] as const) put(f, 20, 0.2, [1.0, 1.4]);
  // benches around the pond, facing the water
  out.bench = [-1, 1].map(k => ({ p: [POND[0] + k * 5.6, 0, POND[1] + 0.6] as [number, number, number], r: k > 0 ? -Math.PI / 2 : Math.PI / 2, s: 1.3 }));
  return { props: out, extra };
}

/** Ducks paddling slow loops round the fountain. */
function Ducks() {
  const refs = useRef<THREE.Group[]>([]);
  const ducks = [{ a: 0, rx: 3.1, rz: 1.55, w: 0.12 }, { a: 0.35, rx: 3.1, rz: 1.55, w: 0.12 }, { a: 3.4, rx: 2.4, rz: 1.15, w: -0.16 }];
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    ducks.forEach((d, i) => {
      const g = refs.current[i]; if (!g) return;
      const a = d.a + t * d.w;
      g.position.set(POND[0] + Math.cos(a) * d.rx, 0.05 + Math.sin(t * 2 + i) * 0.015, POND[1] + Math.sin(a) * d.rz);
      // face along the path (tangent), model front is +Z
      g.rotation.y = Math.atan2(-Math.sin(a) * d.rx * Math.sign(d.w), Math.cos(a) * d.rz * Math.sign(d.w));
    });
  });
  return <>{ducks.map((d, i) => <group key={i} ref={el => { if (el) refs.current[i] = el; }} scale={i === 1 ? 0.6 : 0.85}><Prop name="duck" /></group>)}</>;
}

function Pond({ xmas }: { xmas: boolean }) {
  const tex = useOptTexture('water');
  const water = xmas ? null : tex; // frozen over: flat ice, no ripple texture
  useFrame((_, dt) => { if (water) { water.offset.x += dt * 0.02; water.offset.y += dt * 0.012; } });
  const { rocks, pads } = useMemo(() => {
    const rng = new Rng(9);
    // a loose ring of shore stones: mostly plain, some flat stacks, moss only on the far (shady) bank
    const rocks: Record<'rock' | 'rock_flat' | 'rock_moss', Placement[]> = { rock: [], rock_flat: [], rock_moss: [] };
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rng.next() * 0.2;
      const kind = Math.sin(a) < -0.5 && rng.next() < 0.6 ? 'rock_moss' : rng.next() < 0.35 ? 'rock_flat' : 'rock';
      rocks[kind].push({ p: [POND[0] + Math.cos(a) * 4.55, 0, POND[1] + Math.sin(a) * 2.6], r: rng.next() * 6, s: 0.8 + rng.next() * 0.6 });
    }
    // lily pads in loose clusters on the water, clear of the fountain and the pier
    const pads: Placement[] = [];
    for (const [ca, cr] of [[2.6, 0.72], [4.1, 0.78], [5.6, 0.7], [0.9, 0.74]] as const) {
      for (let k = 0; k < 5; k++) {
        const a = ca + (rng.next() - 0.5) * 0.9, r = cr + (rng.next() - 0.5) * 0.3;
        pads.push({ p: [POND[0] + Math.cos(a) * 4.2 * r, 0.06, POND[1] + Math.sin(a) * 2.3 * r], r: rng.next() * 6.28, s: 0.45 + rng.next() * 0.35 });
      }
    }
    return { rocks, pads };
  }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[POND[0], 0.03, POND[1]]} scale={[4.6, 2.65, 1]} receiveShadow>
        <circleGeometry args={[1, 48]} /><meshToonMaterial color="#f3e2b3" />
      </mesh>
      {/* shallow rim, then the open water, then a deeper middle */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[POND[0], 0.045, POND[1]]} scale={[4.35, 2.42, 1]}>
        <circleGeometry args={[1, 48]} /><meshToonMaterial color={xmas ? XMAS.ice : '#a8e3e6'} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[POND[0], 0.05, POND[1]]} scale={[4.15, 2.25, 1]}>
        <circleGeometry args={[1, 48]} />
        <meshToonMaterial key={water ? 'tex' : 'flat'} color={water ? '#ffffff' : xmas ? XMAS.iceDeep : '#5fc8e8'} map={water ?? undefined} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[POND[0], 0.055, POND[1]]} scale={[2.9, 1.5, 1]}>
        <circleGeometry args={[1, 48]} /><meshBasicMaterial color={xmas ? '#ffffff' : '#1f7fa8'} transparent opacity={xmas ? 0.35 : 0.18} depthWrite={false} />
      </mesh>
      {Object.entries(rocks).map(([k, list]) => <InstancedProp key={k} name={k as PropName} items={list} />)}
      {!xmas && <InstancedProp name="lily_pad" items={pads} />}
      <Prop name="fountain" position={[POND[0], 0.02, POND[1]]} scale={1.3} />
      <Sparkles count={24} scale={[0.6, 1.0, 0.6]} position={[POND[0], 1.15, POND[1]]} size={4} speed={0.8} color="#e8fbff" />
      <Prop name="pier" position={[POND[0] + 2.4, 0, POND[1] - 2.1]} scale={1.1} />
      {!xmas && <Ducks />}
      <Sparkles count={30} scale={[7, 0.4, 3.6]} position={[POND[0], 0.25, POND[1]]} size={3} speed={0.3} color="#ffffff" opacity={0.9} />
    </group>
  );
}

const STAGE_FLOWERS = ['Stem', 'Center', 'PetalPink', 'PetalYellow', 'PetalWhite', 'PetalBlue'];
/** The astra wordmark hovering over its stage, with brand-coloured sparkles. */
function BrandCentre({ xmas }: { xmas: boolean }) {
  const g = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    g.current.position.y = 0.12 + Math.sin(clock.elapsedTime * 0.8) * 0.06;
  });
  return (
    <group position={[0, 0, LOGO_Z]}>
      {/* at Christmas the spring flowers in the front planters make way for poinsettias (XmasStage) */}
      <Prop name="astra_stage" scale={2.0} hide={xmas ? STAGE_FLOWERS : undefined} />
      <group ref={g}>
        <Prop name="astra_logo" scale={2.0} />
      </group>
      <Sparkles count={45} scale={[8, 3, 2]} position={[0, 2.6, 0]} size={7} speed={0.35} color={xmas ? '#ff4d6d' : '#8b74ff'} />
      <Sparkles count={25} scale={[8, 3, 2]} position={[0, 2.6, 0]} size={5} speed={0.25} color={xmas ? '#3ddc97' : '#ffd34d'} />
      {xmas && <>
        <XmasStage />
        <Sparkles count={25} scale={[8, 3, 2]} position={[0, 2.6, 0]} size={6} speed={0.3} color="#4cc9f0" />
        <Sparkles count={25} scale={[8, 3, 2]} position={[0, 2.6, 0]} size={6} speed={0.3} color="#ffe14d" />
        <CandyCane position={[-4.6, 0, 1.4]} rot={Math.PI} scale={0.9} />
        <CandyCane position={[4.6, 0, 1.4]} scale={0.9} />
      </>}
      <Prop name="lamp" position={[-5.4, 0, 1.2]} scale={1.3} />
      <Prop name="lamp" position={[5.4, 0, 1.2]} scale={1.3} />
    </group>
  );
}

// ---------------------------------------------------------------- moving city life
/** 0→1→0 ping-pong so vehicles turn round at the island's edge instead of popping. */
const pingpong = (t: number) => { const f = t % 2; return f < 1 ? f : 2 - f; };

function Mrt() {
  const half = 33;
  const pillars = useMemo<Placement[]>(() => Array.from({ length: 12 }, (_, i) => ({ p: [-half + i * 6, 0, MRT_Z], r: 0, s: 1 })), []);
  const spans = useMemo<Placement[]>(() => Array.from({ length: 11 }, (_, i) => ({ p: [-half + 3 + i * 6, 0, MRT_Z], r: 0, s: 1 })), []);
  const train = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const raw = clock.elapsedTime / 16;
    const u = pingpong(raw), fwd = raw % 2 < 1;
    train.current.position.x = -half + 3 + u * (2 * half - 6);
    train.current.rotation.y = fwd ? Math.PI / 2 : -Math.PI / 2;
  });
  return (
    <group>
      <InstancedProp name="mrt_pillar" items={pillars} />
      <InstancedProp name="mrt_span" items={spans} />
      <Prop name="mrt_station" position={[0, 0, MRT_Z]} />
      <group ref={train} position={[0, 2.5, MRT_Z]}><Prop name="mrt_train" scale={1.1} /></group>
    </group>
  );
}

/** Scooters (with riders), cars, taxis and a bus shuttling along streets inside the island. */
function Traffic() {
  const vehicles = useMemo(() => {
    const rng = new Rng(55);
    const lanes: { axis: 'x' | 'z'; at: number; from: number; to: number }[] = [
      { axis: 'x', at: 15, from: -30, to: 30 }, { axis: 'x', at: 21, from: -26, to: 26 },
      { axis: 'z', at: -27, from: MRT_Z + CELL / 2, to: 18 }, { axis: 'z', at: 27, from: MRT_Z + CELL / 2, to: 18 },
    ];
    const list = Array.from({ length: 10 }, (_, i) => ({
      lane: lanes[i % lanes.length], off: rng.next() * 2, period: 10 + rng.next() * 8,
      kind: (i % 2 ? 'scooter_red' : 'scooter_blue') as PropName, s: 0.52,
    }));
    list.push({ lane: lanes[0], off: 0.3, period: 26, kind: 'bus', s: 0.64 });
    // cars: Taipei yellow taxis and a couple of private cars, a little slower than the scooters
    (['car_taxi', 'car_white', 'car_taxi', 'car_blue', 'car_white', 'car_taxi'] as PropName[]).forEach((kind, i) =>
      list.push({ lane: lanes[(i + 1) % lanes.length], off: rng.next() * 2, period: 14 + rng.next() * 8, kind, s: 0.75 }));
    return list;
  }, []);
  // one instanced set per vehicle model: ~1 draw call per material instead of one per vehicle part
  const byKind = useMemo(() => {
    const m = new Map<PropName, number[]>();
    vehicles.forEach((v, i) => m.set(v.kind, [...(m.get(v.kind) ?? []), i]));
    return [...m.entries()];
  }, [vehicles]);
  const poseOf = (i: number, out: LivePose, t: number) => {
    const v = vehicles[i];
    const raw = t / v.period + v.off, u = pingpong(raw), fwd = raw % 2 < 1;
    const along = v.lane.from + u * (v.lane.to - v.lane.from);
    // Each direction uses half the gap between the raised pavement slabs.
    const side = (fwd ? 1 : -1) * (CELL - BLOCK) / 4;
    out.x = v.lane.axis === 'x' ? along : v.lane.at - side;
    out.z = v.lane.axis === 'x' ? v.lane.at + side : along;
    out.y = 0.02 + Math.abs(Math.sin(t * 9 + i)) * 0.02;
    // models face +Z; rotation.y = θ turns that to (sin θ, cos θ), so +x travel is +π/2 and +z travel is 0
    out.rotY = v.lane.axis === 'x' ? (fwd ? Math.PI / 2 : -Math.PI / 2) : (fwd ? 0 : Math.PI);
    out.scale = v.s;
  };
  return <>{byKind.map(([kind, idx]) => (
    <LiveInstances key={kind} name={kind} count={idx.length} pose={(k, out, t) => poseOf(idx[k], out, t)} />
  ))}</>;
}

/** Little townsfolk strolling round their blocks. */
const PEDESTRIAN_SCALE = 0.40;
const NPC_BODY = ['#f4a6a6', '#a6c8f4', '#b6e3a8', '#f6d38a', '#cdb4f2', '#f2b48c'];
/** Faces that show up now and then: Gary and the celebrity characters (strolling, or flying past). */
const CAMEOS = ['gary', ...CELEBS];
const CAMEO_SLOTS = 5, RECAST_MS = 90_000;
const shuffled = <T,>(xs: readonly T[]): T[] => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** A few random strollers swap in as cameo characters; the cast is re-drawn every RECAST_MS. */
function useCameoCast(n: number): Record<number, string> {
  const draw = () => {
    const slots = shuffled(Array.from({ length: n }, (_, i) => i)).slice(0, CAMEO_SLOTS);
    const who = shuffled(CAMEOS);
    return Object.fromEntries(slots.map((s, k) => [s, who[k % who.length]]));
  };
  const [cast, setCast] = useState(draw);
  useEffect(() => {
    const id = setInterval(() => setCast(draw()), RECAST_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);
  return cast;
}

function Pedestrians({ cells }: { cells: [number, number][] }) {
  const people = useMemo(() => {
    const rng = new Rng(808);
    const pick = cells.filter((_, i) => i % 2 === 0).slice(0, 18);
    return pick.map((c, i) => ({ c, ph: rng.next() * 4, v: 0.05 + rng.next() * 0.04, dir: rng.next() < 0.5 ? 1 : -1, body: NPC_BODY[i % NPC_BODY.length], hair: ['#4a3426', '#2b211c', '#c98b4a', '#7a4a2a'][i % 4] }));
  }, [cells]);
  const tints = useMemo(() => people.map(p => ({ Body: p.body, Hair: p.hair })), [people]);
  const cast = useCameoCast(people.length);
  const castRef = useRef(cast);
  castRef.current = cast;
  // walk the square round the block: side 0 →x, 1 →z, 2 ←x, 3 ←z
  const poseOf = (i: number, out: LivePose, t: number) => {
    const p = people[i], h = BLOCK / 2 + 0.35;
    const u = (((p.ph + t * p.v * p.dir) % 4) + 4) % 4, side = Math.floor(u), f = u - side;
    const a = PED_CORNERS[side], b = PED_CORNERS[(side + 1) % 4];
    out.x = p.c[0] + (a[0] + (b[0] - a[0]) * f) * h;
    out.z = p.c[1] + (a[1] + (b[1] - a[1]) * f) * h;
    out.y = 0.12 + Math.abs(Math.sin(t * 8 + i)) * 0.04;
    out.rotY = Math.atan2((b[0] - a[0]) * p.dir, (b[1] - a[1]) * p.dir);
    out.scale = PEDESTRIAN_SCALE;
    out.walk = t * 8 + i;
    out.hidden = !!castRef.current[i]; // a cameo model walks this route instead
  };
  // the cameos are one-off models (nothing to instance): plain groups with their own rig
  const slots = Object.keys(cast).map(Number);
  const refs = useRef<Record<number, THREE.Group | null>>({});
  const rigs = useRef<Record<number, Rig | null>>({});
  useEffect(() => { rigs.current = {}; }, [cast]); // a recast mounts different models
  const lp = useRef<LivePose>({ x: 0, y: 0, z: 0, rotY: 0, scale: 1 }).current;
  useFrame(({ clock }) => {
    for (const i of slots) {
      const g = refs.current[i]; if (!g) continue;
      poseOf(i, lp, clock.elapsedTime);
      g.position.set(lp.x, lp.y, lp.z);
      g.rotation.y = lp.rotY;
      rigs.current[i] ??= findRig(g); // null until the GLB has loaded
      const rig = rigs.current[i];
      if (rig) poseWalk(rig, lp.walk!, 1);
    }
  });
  return <>
    <LiveInstances name="villager" count={people.length} pose={poseOf} tints={tints} />
    {slots.map(i => (
      <group key={i} ref={el => (refs.current[i] = el)} scale={PEDESTRIAN_SCALE}>
        <Prop key={cast[i]} name={`villager_${cast[i]}`} tint={{ Body: people[i].body }} />
      </group>
    ))}
  </>;
}
const PED_CORNERS: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/**
 * Easter egg: now and then a toy plane crosses the top of the current view with a cameo character in
 * the cockpit, who pops their head up and turns to look at the camera on the way past.
 * The path is fixed in world space when it spawns, across whatever the camera is looking at.
 * Add ?plane to the URL to send one every few seconds (testing).
 */
const FLY = { checkMs: 30_000, chance: 0.3, ms: 14_000, depth: 18, ndcY: 0.5, scale: 0.85 };
interface Flight { pilot: string; from: THREE.Vector3; to: THREE.Vector3; t0: number }
function FlyBy() {
  const camera = useThree(st => st.camera);
  const [flight, setFlight] = useState<Flight | null>(null);
  const g = useRef<THREE.Group>(null!);
  const pilot = useRef<THREE.Group>(null!);
  const prop = useRef<THREE.Object3D | null>(null);
  useEffect(() => {
    const test = new URLSearchParams(location.search).has('plane');
    const id = setInterval(() => {
      if (!test && Math.random() > FLY.chance) return;
      // two points on the upper part of the screen, FLY.depth ahead along their view rays
      const at = (ndcX: number) => {
        const p = new THREE.Vector3(ndcX, FLY.ndcY, 0.5).unproject(camera);
        return camera.position.clone().add(p.sub(camera.position).normalize().multiplyScalar(FLY.depth));
      };
      const dir = Math.random() < 0.5 ? 1 : -1;
      setFlight(f => f ?? { pilot: CAMEOS[Math.floor(Math.random() * CAMEOS.length)], from: at(-1.5 * dir), to: at(1.5 * dir), t0: Date.now() });
    }, test ? 4000 : FLY.checkMs);
    return () => clearInterval(id);
  }, [camera]);
  useFrame(({ clock }, dt) => {
    if (!flight || !g.current) return;
    const u = (Date.now() - flight.t0) / FLY.ms;
    if (u >= 1) { prop.current = null; setFlight(null); return; }
    const t = clock.elapsedTime;
    g.current.position.lerpVectors(flight.from, flight.to, u);
    g.current.position.y += Math.sin(t * 1.6) * 0.25;
    const d = flight.to.clone().sub(flight.from);
    g.current.rotation.set(0, Math.atan2(d.x, d.z), Math.sin(t * 1.3) * 0.12, 'YXZ'); // models face +Z; gentle wing rock
    prop.current ??= g.current.getObjectByName('Propeller') ?? null;
    if (prop.current) prop.current.rotation.z += dt * 40;
    // head pops up out of the cockpit, then the pilot turns to the camera for the middle of the pass
    const pop = smooth(0.08, 0.2, u) * (1 - smooth(0.85, 0.95, u));
    pilot.current.position.y = -0.62 + 0.62 * pop;
    const look = smooth(0.25, 0.4, u) * (1 - smooth(0.7, 0.85, u));
    const toCam = camera.position.clone().sub(g.current.position);
    const camYaw = Math.atan2(toCam.x, toCam.z) - g.current.rotation.y;
    pilot.current.rotation.y = Math.atan2(Math.sin(camYaw), Math.cos(camYaw)) * look + Math.sin(t * 5) * 0.15 * (1 - look);
  });
  if (!flight) return null;
  return (
    <group ref={g} position={flight.from} scale={FLY.scale}>
      <Prop name="toy_plane" shadow={false} />
      <group ref={pilot}><Prop name={`villager_${flight.pilot}`} shadow={false} /></group>
    </group>
  );
}

function Clouds() {
  const items = useMemo(() => {
    const rng = new Rng(77);
    const shapes = ['cloud_wisp', 'cloud', 'cloud_bank', 'cloud_tower', 'cloud', 'cloud_wisp', 'cloud_tower', 'cloud_bank', 'cloud_wisp'] as const;
    return shapes.map((name, i) => ({
      name, x: -74 + i * 17 + rng.next() * 10, y: 12 + rng.next() * 8,
      z: -79 + rng.next() * 19, s: 2.8 + rng.next() * 2.4,
      yaw: (rng.next() - 0.5) * 1.3, v: 0.3 + rng.next() * 0.4,
    }));
  }, []);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    items.forEach((c, i) => {
      c.x += c.v * dt;
      if (c.x > 80) c.x = -80;
      const g = refs.current[i];
      if (g) g.position.x = c.x;
    });
  });
  return <>{items.map((c, i) => (
    <group key={i} ref={el => (refs.current[i] = el)} position={[c.x, c.y, c.z]} rotation={[0, c.yaw, 0]} scale={c.s}><Prop name={c.name} shadow={false} /></group>
  ))}</>;
}

const CABIN_COUNT = 16;
const CABIN_COLORS = ['#8abb91', '#ebb064', '#dc8278', '#8fb6d3'];
const cabinTints = Array.from({ length: CABIN_COUNT }, (_, i) => ({ Body: CABIN_COLORS[i % CABIN_COLORS.length] }));
const wheelAngle = (t: number) => t * Math.PI / 45;

function Miramar({ site }: { site: Placement }) {
  const rotor = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => { rotor.current.rotation.z = wheelAngle(clock.elapsedTime); });
  function cabinPose(i: number, out: LivePose, t: number) {
    const a = wheelAngle(t) + i * 2 * Math.PI / CABIN_COUNT;
    out.x = 1.65 * Math.cos(a);
    out.y = 1.65 * Math.sin(a);
    out.z = 0;
    out.rotY = 0;
    out.scale = 1;
  }
  return (
    <group position={site.p} rotation={[0, site.r ?? 0, 0]} scale={site.s}>
      <Prop name="miramar" />
      <group position={[0, 3.12, 0]}>
        <group ref={rotor}><Prop name="miramar_wheel" /></group>
        <LiveInstances name="miramar_cabin" count={CABIN_COUNT} pose={cabinPose} tints={cabinTints} />
      </group>
    </group>
  );
}

export function Decor({ xmas = false }: { xmas?: boolean }) {
  const city = useMemo(buildCity, []);
  const park = useMemo(() => parkScatter(xmas), [xmas]);
  return (
    <>
      <Sea xmas={xmas} />
      <Island xmas={xmas} />
      <FarShore xmas={xmas} />
      <Islets />
      <Prop name="taipei_port" position={[-12, SEA_Y, 26.9]} />
      <Sailboats />
      <Park xmas={xmas} />
      <Terrain xmas={xmas} />
      <Blocks items={city.blocks} />
      {Object.entries(city.byKind).map(([name, list]) => name === 'miramar'
        ? <Miramar key={name} site={list[0]} />
        : <InstancedProp key={name} name={name as PropName} items={list} />)}
      <InstancedProp name={xmas ? 'tree_pine' : 'tree_round'} items={city.trees} />
      {Object.entries(park.props).map(([name, list]) => <InstancedProp key={'park-' + name} name={name as PropName} items={list} />)}
      {xmas && <ParkXmas items={park.extra} />}
      <Pond xmas={xmas} />
      <Fader key={'logo' + xmas} at={[0, LOGO_Z]} radius={4.6}><BrandCentre xmas={xmas} /></Fader>
      <Mrt />
      {on('traffic') && <Traffic />}
      {on('ped') && <Pedestrians cells={city.cells} />}
      <Clouds />
      <FlyBy />
      {xmas && <><SantaFlyBy /><RoadLights /></>}
      <Fader at={[JAIL_POS[0], JAIL_POS[1] - 1.6]} radius={2.4}><Prop name="jail" position={[JAIL_POS[0], 0, JAIL_POS[1] - 1.6]} scale={1.7} /></Fader>
      <Fader at={[HOSP_POS[0], HOSP_POS[1] - 1.6]} radius={2.4}><Prop name="hospital" position={[HOSP_POS[0], 0, HOSP_POS[1] - 1.6]} scale={1.7} /></Fader>
      <Fader key={'gazebo' + xmas} at={GAZEBO} radius={1.8}>
        {xmas
          ? <ChristmasTree position={[GAZEBO[0], 0, GAZEBO[1]]} scale={1.1} />
          : <Prop name="gazebo" position={[GAZEBO[0], 0, GAZEBO[1]]} scale={1.4} />}
      </Fader>
    </>
  );
}
