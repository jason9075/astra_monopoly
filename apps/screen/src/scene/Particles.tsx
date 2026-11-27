import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { GameState } from '@astra/shared';
import type { TimedFx } from '../net';
import { tilePos } from '../layout';
import { PropBoundary, usePropParts } from './Prop';

const BRAND = '#4425cd';
const BRAND_LIGHT = '#8b74ff';
const GOFACE = '#0f62cb';
const PASTEL = ['#ff9ec4', '#ffd166', '#8fd3ff', '#b8f2a1', '#c9a7ff', '#ffffff'];

function rand(seed: number) { // tiny deterministic hash rng per particle
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- falling petals (ambient)
const PETALS = 160;
export function Petals() {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const geo = useMemo(() => { const g = new THREE.CircleGeometry(0.07, 8); g.scale(1, 0.6, 1); return g; }, []);
  const ps = useMemo(() => {
    const r = rand(11);
    return Array.from({ length: PETALS }, () => ({
      x: (r() * 2 - 1) * 28, y: r() * 14, z: -20 + r() * 38,
      v: 0.35 + r() * 0.5, sway: 0.4 + r() * 0.8, ph: r() * 10, spin: 0.5 + r() * 2,
    }));
  }, []);
  useLayoutEffect(() => {
    const r = rand(12), c = new THREE.Color();
    for (let i = 0; i < PETALS; i++) ref.current.setColorAt(i, c.set(['#ffb3cf', '#ffd6e5', '#ffffff', '#ffe58a'][Math.floor(r() * 4)]));
    ref.current.instanceColor!.needsUpdate = true;
  }, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    ps.forEach((p, i) => {
      p.y -= p.v * dt;
      if (p.y < 0.05) { p.y = 12 + Math.random() * 3; p.x = (Math.random() * 2 - 1) * 28; }
      o.position.set(p.x + Math.sin(t * p.sway + p.ph) * 0.6, p.y, p.z + Math.cos(t * p.sway * 0.7 + p.ph) * 0.3);
      o.rotation.set(t * p.spin + p.ph, t * p.spin * 0.6, p.ph);
      o.updateMatrix();
      ref.current.setMatrixAt(i, o.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[geo, undefined, PETALS]} frustumCulled={false}>
      <meshBasicMaterial side={THREE.DoubleSide} transparent opacity={0.9} />
    </instancedMesh>
  );
}

// ---------------------------------------------------------------- butterflies (ambient)
function Butterfly({ seed }: { seed: number }) {
  const g = useRef<THREE.Group>(null!), l = useRef<THREE.Mesh>(null!), rgt = useRef<THREE.Mesh>(null!);
  const r = useMemo(() => rand(seed), [seed]);
  const cfg = useMemo(() => ({ cx: (r() * 2 - 1) * 14, cz: (r() * 2 - 1) * 10, ax: 3 + r() * 6, az: 2 + r() * 5, sp: 0.15 + r() * 0.2, ph: r() * 10, h: 1.2 + r() * 1.5, col: PASTEL[Math.floor(r() * 5)] }), [r]);
  const wing = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.bezierCurveTo(0.12, 0.18, 0.3, 0.12, 0.22, -0.02); s.bezierCurveTo(0.26, -0.14, 0.08, -0.2, 0, 0);
    return new THREE.ShapeGeometry(s, 6);
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * cfg.sp + cfg.ph;
    const x = cfg.cx + Math.sin(t) * cfg.ax, z = cfg.cz + Math.sin(t * 2) * cfg.az;
    const nx = cfg.cx + Math.sin(t + 0.01) * cfg.ax, nz = cfg.cz + Math.sin((t + 0.01) * 2) * cfg.az;
    g.current.position.set(x, cfg.h + Math.sin(t * 5) * 0.25, z);
    g.current.rotation.y = Math.atan2(nx - x, nz - z);
    const flap = Math.sin(clock.elapsedTime * 14 + cfg.ph) * 0.9;
    l.current.rotation.z = flap; rgt.current.rotation.z = -flap;
  });
  return (
    <group ref={g} scale={0.8}>
      <group rotation={[-Math.PI / 2, 0, Math.PI / 2]}>
        <mesh ref={l} geometry={wing}><meshBasicMaterial color={cfg.col} side={THREE.DoubleSide} /></mesh>
        <mesh ref={rgt} geometry={wing} scale={[-1, 1, 1]}><meshBasicMaterial color={cfg.col} side={THREE.DoubleSide} /></mesh>
      </group>
    </group>
  );
}
export function Butterflies({ count = 6 }: { count?: number }) {
  return <>{Array.from({ length: count }, (_, i) => <Butterfly key={i} seed={100 + i * 17} />)}</>;
}

// ---------------------------------------------------------------- event bursts
// coins / bills are the Blender GF 幣 and green GF 鈔票 models (config/models/props/gf_*.glb)
type Kind = 'confetti' | 'coins' | 'bills' | 'stars' | 'poof' | 'brandStars';
type FlatKind = Exclude<Kind, 'coins' | 'bills'>;
interface BurstSpec { id: string; kind: Kind; pos: [number, number, number]; start: number; n: number; power: number }

const starGeo = (() => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? 0.05 : 0.12;
    const [x, y] = [Math.cos(a) * rad, Math.sin(a) * rad];
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
  g.center();
  return g;
})();
const GEO: Record<FlatKind, THREE.BufferGeometry> = {
  confetti: new THREE.PlaneGeometry(0.09, 0.15),
  stars: starGeo,
  brandStars: starGeo,
  poof: new THREE.IcosahedronGeometry(0.2, 1),
};
const LIFE: Record<Kind, number> = { confetti: 2.2, coins: 1.8, bills: 3.2, stars: 1.6, brandStars: 2.4, poof: 0.9 };
const MODEL_SCALE = { coins: 0.34, bills: 0.55 };

/** Particle motion shared by every kind; writes one matrix per particle. */
function useBurstMotion(spec: BurstSpec, apply: (i: number, m: THREE.Matrix4) => void, visible: (v: boolean) => void, done: () => void) {
  const parts = useMemo(() => {
    const r = rand(spec.start & 0xffffffff);
    return Array.from({ length: spec.n }, () => {
      const a = r() * Math.PI * 2, out = (0.6 + r()) * spec.power;
      return { vx: Math.cos(a) * out, vz: Math.sin(a) * out, vy: (spec.kind === 'poof' ? 0.6 : 3 + r() * 3) * (spec.kind === 'poof' ? 1 : spec.power), spin: (r() - 0.5) * 16, ph: r() * 6, s: 0.7 + r() * 0.6 };
    });
  }, [spec]);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const t = (Date.now() - spec.start) / 1000;
    const life = LIFE[spec.kind];
    const on = t >= 0 && t <= life;
    visible(on);
    if (!on) return;
    const k = 1 - t / life;
    const base = spec.kind in MODEL_SCALE ? MODEL_SCALE[spec.kind as 'coins' | 'bills'] : 1;
    parts.forEach((p, i) => {
      if (spec.kind === 'bills') {
        // pop up, then flutter down like paper money, swaying and slowly turning
        const up = Math.min(t, 0.45);
        const y = spec.pos[1] + p.vy * up - 0.5 * 9 * up * up - Math.max(0, t - 0.45) * (0.9 + p.s * 0.5);
        const drift = up + Math.max(0, t - 0.45) * 0.3;
        o.position.set(spec.pos[0] + p.vx * drift + Math.sin(t * 2.4 + p.ph) * 0.35, Math.max(0.03, y), spec.pos[2] + p.vz * drift);
        o.rotation.set(Math.sin(t * 3.1 + p.ph) * 0.7, p.ph + t * 0.9, Math.cos(t * 2.3 + p.ph) * 0.5);
      } else {
        const g = spec.kind === 'confetti' ? -3 : spec.kind === 'poof' ? 0 : -9;
        // confetti flutters down slowly after the pop
        const drag = spec.kind === 'confetti' ? Math.min(t, 0.5) + Math.max(0, t - 0.5) * 0.25 : t;
        o.position.set(spec.pos[0] + p.vx * drag, Math.max(0.05, spec.pos[1] + p.vy * drag + 0.5 * g * t * t), spec.pos[2] + p.vz * drag);
        // coins tumble end over end around their own axis
        if (spec.kind === 'coins') o.rotation.set(p.ph * 0.3, p.ph, t * p.spin);
        else o.rotation.set(p.ph + t * p.spin, p.ph * 0.5 + t * p.spin * 0.7, 0);
      }
      const sc = spec.kind === 'poof' ? (0.6 + t * 2.2) * k * p.s : base * p.s * Math.min(1, k * (spec.kind === 'bills' ? 4 : 2.5));
      o.scale.setScalar(Math.max(0.001, sc));
      o.updateMatrix();
      apply(i, o.matrix);
    });
    done();
  });
}

function FlatBurst({ spec }: { spec: BurstSpec & { kind: FlatKind } }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    const c = new THREE.Color(), r = rand(spec.n * 31 + (spec.start & 0xffff));
    for (let i = 0; i < spec.n; i++) {
      const col = spec.kind === 'poof' ? '#ffffff'
        : spec.kind === 'brandStars' ? [BRAND, BRAND_LIGHT, GOFACE, '#ffd34d'][i % 4]
        : spec.kind === 'stars' ? ['#ffd34d', BRAND_LIGHT, '#ffffff'][i % 3] : PASTEL[Math.floor(r() * PASTEL.length)];
      ref.current.setColorAt(i, c.set(col));
    }
    ref.current.instanceColor!.needsUpdate = true;
  }, [spec]);
  useBurstMotion(spec, (i, m) => ref.current?.setMatrixAt(i, m), v => { if (ref.current) ref.current.visible = v; }, () => { if (ref.current) ref.current.instanceMatrix.needsUpdate = true; });
  return (
    <instancedMesh ref={ref} args={[GEO[spec.kind], undefined, spec.n]} frustumCulled={false}>
      {spec.kind === 'poof' ? <meshBasicMaterial transparent opacity={0.85} /> : <meshBasicMaterial side={THREE.DoubleSide} />}
    </instancedMesh>
  );
}

/** Coins / bills: one InstancedMesh per sub-mesh of the model, all sharing the same particle matrices. */
function ModelBurst({ spec }: { spec: BurstSpec }) {
  const parts = usePropParts(spec.kind === 'bills' ? 'gf_bill' : 'gf_coin');
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  useBurstMotion(spec,
    (i, m) => refs.current.forEach(r => r?.setMatrixAt(i, m)),
    v => refs.current.forEach(r => { if (r) r.visible = v; }),
    () => refs.current.forEach(r => { if (r) r.instanceMatrix.needsUpdate = true; }));
  return <>{parts.map((pt, k) => <instancedMesh key={k} ref={el => (refs.current[k] = el)} args={[pt.geo, pt.mat, spec.n]} frustumCulled={false} />)}</>;
}

function Burst({ spec }: { spec: BurstSpec }) {
  if (spec.kind === 'coins' || spec.kind === 'bills') return <PropBoundary><Suspense fallback={null}><ModelBurst spec={spec} /></Suspense></PropBoundary>;
  return <FlatBurst spec={spec as BurstSpec & { kind: FlatKind }} />;
}

const MOVE_DICE_MS = 2200, STEP_MS = 350;
/** Turns server fx into particle bursts at the right place and time. */
export function Bursts({ fx, state, logoZ }: { fx: TimedFx[]; state: GameState; logoZ: number }) {
  const specs: BurstSpec[] = [];
  const at = (tile: number, y = 0.6): [number, number, number] => { const [x, z] = tilePos(tile); return [x, y, z]; };
  const teamOf = (pid: string) => state.teams.find(t => t.id === state.players[pid]?.teamId);
  for (const f of fx) {
    const id = `${f.type}-${f.t0}`;
    switch (f.type) {
      case 'fx:buy': specs.push({ id, kind: 'confetti', pos: at(f.tile), start: f.t0, n: 60, power: 1 }); break;
      case 'fx:upgrade': specs.push({ id, kind: 'stars', pos: at(f.tile, 1), start: f.t0, n: 30, power: 1 }); break;
      case 'fx:rent': specs.push({ id, kind: 'coins', pos: at(f.tile), start: f.t0, n: 28, power: 0.9 }); break;
      case 'fx:card': { const t = teamOf(f.roller); if (t) specs.push({ id, kind: 'stars', pos: at(t.position, 1.2), start: f.t0, n: 36, power: 1.1 }); break; }
      case 'fx:move': specs.push({ id, kind: 'poof', pos: at(f.to, 0.25), start: f.t0 + MOVE_DICE_MS + f.steps * STEP_MS, n: 10, power: 1.2 }); break;
      case 'fx:gift':  // Gary's red envelope: a shower of GF bills over the logo
        specs.push({ id, kind: 'brandStars', pos: [0, 3.5, logoZ], start: f.t0, n: 40, power: 1.6 });
        specs.push({ id: `${id}-b`, kind: 'bills', pos: [0, 4.5, logoZ], start: f.t0 + 150, n: 26, power: 1.3 });
        break;
      case 'fx:rumor': specs.push({ id, kind: 'brandStars', pos: [0, 4, logoZ], start: f.t0, n: 40, power: 2 }); break;
      case 'fx:miniResult':
        specs.push({ id, kind: 'confetti', pos: [0, 4, logoZ], start: f.t0, n: 90, power: 2.2 });
        specs.push({ id: `${id}-c`, kind: 'coins', pos: [0, 4, logoZ], start: f.t0 + 200, n: 30, power: 1.6 });
        break;
      case 'fx:settlement':
        for (let k = 0; k < 4; k++) specs.push({ id: `${id}-${k}`, kind: k % 2 ? 'brandStars' : 'confetti', pos: [(k - 1.5) * 5, 4, logoZ + 2], start: f.t0 + k * 400, n: 90, power: 2.5 });
        for (let k = 0; k < 3; k++) specs.push({ id: `${id}-b${k}`, kind: 'bills', pos: [(k - 1) * 6, 6, logoZ + 2], start: f.t0 + 600 + k * 500, n: 30, power: 1.8 });
        break;
    }
  }
  const now = Date.now();
  return <>{specs.filter(s => now < s.start + LIFE[s.kind] * 1000 + 200).map(s => <Burst key={s.id} spec={s} />)}</>;
}
