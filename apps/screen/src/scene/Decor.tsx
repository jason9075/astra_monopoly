import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { Rng } from '@astra/shared';
import { HOSP_POS, JAIL_POS } from '../layout';
import { InstancedProp, Prop, type Placement, type PropName } from './Prop';
import { useOptTexture } from './textures';

// Board ring: tile centres span |x|<=11.05, |z|<=10.2 (TILE 1.7). Keep decor off the road.
const INNER = { x: 9.6, z: 8.7 };
const OUTER = { x: 12.6, z: 11.8 };
const EXCLUDE: [number, number, number, number][] = [
  // jail / hospital yards [x0, x1, z0, z1]
  [JAIL_POS[0] - 2.6, JAIL_POS[0] + 2.4, JAIL_POS[1] - 4, JAIL_POS[1] + 5.5],
  [HOSP_POS[0] - 2.4, HOSP_POS[0] + 2.6, HOSP_POS[1] - 4, HOSP_POS[1] + 5.5],
];
const LOGO_Z = -3.4;
const POND: [number, number] = [0, 3.2];

function outerOk(x: number, z: number) {
  if (Math.abs(x) < OUTER.x && Math.abs(z) < OUTER.z) return false;
  return !EXCLUDE.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
}

function scatter() {
  const rng = new Rng(2026);
  const placed: { x: number; z: number; r: number }[] = [];
  const out: Record<string, Placement[]> = {};
  const put = (name: PropName, count: number, radius: number, ok: (x: number, z: number) => boolean, area: [number, number], scale: [number, number]) => {
    let tries = 0;
    out[name] = out[name] ?? [];
    while (out[name].length < count && tries++ < count * 60) {
      const x = (rng.next() * 2 - 1) * area[0], z = (rng.next() * 2 - 1) * area[1];
      if (!ok(x, z)) continue;
      if (placed.some(p => Math.hypot(p.x - x, p.z - z) < p.r + radius)) continue;
      placed.push({ x, z, r: radius });
      out[name].push({ p: [x, 0, z], r: rng.next() * Math.PI * 2, s: scale[0] + rng.next() * (scale[1] - scale[0]) });
    }
  };
  const inner = (x: number, z: number) =>
    Math.abs(x) < INNER.x && Math.abs(z) < INNER.z &&
    Math.hypot((x - POND[0]) / 5.2, (z - POND[1]) / 3.0) > 1 &&           // keep the pond clear
    !(Math.abs(x) < 5.2 && z > LOGO_Z - 1.8 && z < LOGO_Z + 1.4);         // and the logo mound
  // big things first so small things fill the gaps
  put('tree_round', 16, 1.0, outerOk, [30, 22], [1.4, 1.9]);
  put('tree_pine', 14, 0.9, outerOk, [30, 22], [1.4, 2.0]);
  put('tree_fruit', 9, 1.0, outerOk, [30, 22], [1.3, 1.7]);
  put('bush', 18, 0.6, outerOk, [28, 20], [1.0, 1.4]);
  put('rock', 12, 0.45, outerOk, [28, 20], [0.9, 1.6]);
  put('mushroom', 10, 0.25, outerOk, [26, 19], [1.1, 1.5]);
  for (const f of ['flower_pink', 'flower_yellow', 'flower_white', 'flower_blue'] as const) put(f, 16, 0.22, outerOk, [26, 19], [1.2, 1.7]);
  // a cosy inner garden around the logo and pond
  put('tree_round', 22, 0.9, (x, z) => inner(x, z) && (Math.abs(x) > 6.5 || Math.abs(z) > 6.8), [INNER.x, INNER.z], [1.0, 1.3]);
  put('bush', 26, 0.5, inner, [INNER.x, INNER.z], [0.8, 1.1]);
  for (const f of ['flower_pink', 'flower_yellow', 'flower_white', 'flower_blue'] as const) put(f, 30, 0.2, inner, [INNER.x, INNER.z], [1.0, 1.4]);
  return out;
}

function Pond() {
  const water = useOptTexture('water');
  const mat = useRef<THREE.MeshToonMaterial>(null!);
  useFrame((_, dt) => { if (water) { water.offset.x += dt * 0.02; water.offset.y += dt * 0.012; } });
  const rocks = useMemo<Placement[]>(() => {
    const rng = new Rng(9);
    return Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2 + rng.next() * 0.2;
      return { p: [POND[0] + Math.cos(a) * 4.55, 0, POND[1] + Math.sin(a) * 2.6], r: rng.next() * 6, s: 0.8 + rng.next() * 0.6 };
    });
  }, []);
  return (
    <group>
      {/* sandy rim + water, slightly raised so it never z-fights the grass */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[POND[0], 0.02, POND[1]]} scale={[4.6, 2.65, 1]} receiveShadow>
        <circleGeometry args={[1, 48]} /><meshToonMaterial color="#f3e2b3" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[POND[0], 0.04, POND[1]]} scale={[4.2, 2.3, 1]}>
        <circleGeometry args={[1, 48]} />
        <meshToonMaterial ref={mat} key={water ? 'tex' : 'flat'} color={water ? '#ffffff' : '#5fc8e8'} map={water ?? undefined} />
      </mesh>
      <InstancedProp name="rock" items={rocks} />
      <Sparkles count={30} scale={[7, 0.4, 3.6]} position={[POND[0], 0.25, POND[1]]} size={3} speed={0.3} color="#ffffff" opacity={0.9} />
    </group>
  );
}

function Clouds() {
  const items = useMemo(() => {
    const rng = new Rng(77);
    // keep clouds on the far horizon so they never hide the board from the overhead camera
    return Array.from({ length: 8 }, () => ({ x: (rng.next() * 2 - 1) * 40, y: 6 + rng.next() * 4, z: -34 + rng.next() * 10, s: 2.2 + rng.next() * 1.8, v: 0.25 + rng.next() * 0.35 }));
  }, []);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    items.forEach((c, i) => {
      c.x += c.v * dt;
      if (c.x > 40) c.x = -40;
      const g = refs.current[i];
      if (g) g.position.x = c.x;
    });
  });
  return <>{items.map((c, i) => (
    <group key={i} ref={el => (refs.current[i] = el)} position={[c.x, c.y, c.z]} scale={c.s}><Prop name="cloud" shadow={false} /></group>
  ))}</>;
}

/** The astra wordmark on a little hill in the middle of the board, with brand-coloured star sparkles. */
function BrandCentre() {
  const g = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => { g.current.position.y = Math.sin(clock.elapsedTime * 0.8) * 0.05; });
  return (
    <group position={[0, 0, LOGO_Z]}>
      <group ref={g}><Prop name="astra_logo" scale={2.0} /></group>
      <Sparkles count={45} scale={[8, 3, 2]} position={[0, 2.6, 0]} size={7} speed={0.35} color="#8b74ff" />
      <Sparkles count={25} scale={[8, 3, 2]} position={[0, 2.6, 0]} size={5} speed={0.25} color="#ffd34d" />
      <Prop name="lamp" position={[-5.4, 0, 1.2]} scale={1.3} />
      <Prop name="lamp" position={[5.4, 0, 1.2]} scale={1.3} />
    </group>
  );
}

function Fences() {
  // short picket rows marking the jail and hospital yards
  const items = useMemo<Placement[]>(() => {
    const out: Placement[] = [];
    for (const [cx, cz] of [JAIL_POS, HOSP_POS]) {
      for (let i = 0; i < 4; i++) out.push({ p: [cx - 1.2 + i * 0.8, 0, cz + 5.1], r: 0, s: 1.0 });
    }
    return out;
  }, []);
  return <InstancedProp name="fence" items={items} />;
}

export function Decor() {
  const items = useMemo(scatter, []);
  return (
    <>
      {Object.entries(items).map(([name, list]) => <InstancedProp key={name} name={name as PropName} items={list} />)}
      <Pond />
      <BrandCentre />
      <Clouds />
      <Fences />
      <Prop name="jail" position={[JAIL_POS[0], 0, JAIL_POS[1] - 1.7]} scale={1.7} />
      <Prop name="hospital" position={[HOSP_POS[0], 0, HOSP_POS[1] - 1.7]} scale={1.7} />
    </>
  );
}
