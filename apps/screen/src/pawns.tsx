import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { PEOPLE, Prop, PropBoundary, preloadProps, type PropName } from './scene/Prop';
import { SantaHat } from './scene/Christmas';
import { useTheme } from './net';
import { THROW_MS, findRig, limbOf, poseThrow, poseWalk, type Rig } from './scene/walk';
import './pawns.css';

/**
 * Character model debug page (/pawns.html): every villager GLB side by side, posed with the same
 * rig code the board uses (walk.ts), so a model change can be checked without playing a game.
 * Needs the server running (GLBs come through the /models proxy); no host PIN, no socket.
 */

type Pose = 'idle' | 'walk' | 'throw' | 'lie';

interface Opts {
  pose: Pose;
  color: string;
  spin: boolean;
  wire: boolean;
  rig: boolean;
  labels: boolean;
  shadows: boolean;
  grid: boolean;
  /** distance between neighbouring characters in the grid (world units) */
  gap: number;
  /** throw progress 0..1 to freeze every pawn on, or null to loop the throw */
  scrub: number | null;
}

/** One row in the inspector: a node of the selected model. */
interface NodeInfo { name: string; limb: string; tris: number; materials: string[] }

const MODELS: { id: string; name: PropName }[] = [
  { id: 'villager', name: 'villager' },
  ...PEOPLE.map(id => ({ id, name: `villager_${id}` as PropName })),
];
preloadProps(MODELS.map(m => m.name));
const TEAM_COLORS = ['#4f7cff', '#ff5a5a', '#2fbf71', '#ffb020', '#a35cff', '#6b6f7a'];
const POSES: Pose[] = ['idle', 'walk', 'throw', 'lie'];
const COLS = 7;
const ROWS = Math.ceil(MODELS.length / COLS);

/** Grid slot → world position, centred on the origin. */
function slot(i: number, gap: number): [number, number, number] {
  return [((i % COLS) - (COLS - 1) / 2) * gap, 0, (Math.floor(i / COLS) - (ROWS - 1) / 2) * gap];
}

/** id → display name from /api/config (staff in `players`, famous pawns in `characters`). */
function useNames(): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch('/api/config');
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const cfg = await r.json() as { players?: { id: string; name: string }[]; characters?: { id: string; name: string }[] };
        setNames(Object.fromEntries([...(cfg.characters ?? []), ...(cfg.players ?? [])].map(p => [p.id, p.name])));
      } catch (err) {
        console.warn('pawns: no display names from /api/config, showing ids', err); // labels fall back to ids
      }
    })();
  }, []);
  return names;
}

/** Per-node breakdown of a loaded model; limbs are classified exactly like the runtime rig does. */
function inspect(root: THREE.Object3D): NodeInfo[] {
  const out: NodeInfo[] = [];
  // the GLB's own scene sits under our wrapper group → Prop's group → <primitive>
  const scene = root.children[0]?.children[0] ?? root;
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // a GLB node with several materials loads as a Group (the node) holding one Mesh per material
    const node = mesh.parent && mesh.parent !== scene ? mesh.parent : mesh;
    const l = limbOf(node.name);
    const idx = mesh.geometry.index;
    const tris = (idx ? idx.count : mesh.geometry.attributes.position.count) / 3;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(m => m.name);
    const prev = out.find(n => n.name === node.name);
    if (prev) { prev.tris += tris; prev.materials.push(...mats); return; }
    const kind = l?.foot ? 'foot' : 'arm';
    out.push({ name: node.name, limb: l ? `${kind} ${l.side > 0 ? 'L' : 'R'}` : '', tris, materials: mats });
  });
  return out;
}

/** Wireframe on every material under `root` (toon materials are per page, so this stays local). */
function setWire(root: THREE.Object3D, on: boolean) {
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(m => {
      (m as THREE.MeshToonMaterial).wireframe = on;
    });
  });
}

/** Small spheres on each rig node, coloured by limb, following the animated nodes. */
function RigMarkers({ rig }: { rig: Rig }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(() => rig.forEach((l, i) => refs.current[i]?.position.copy(l.o.position)));
  return <>{rig.map((l, i) => (
    <mesh key={i} ref={el => (refs.current[i] = el)} renderOrder={10}>
      <sphereGeometry args={[0.035, 10, 6]} />
      <meshBasicMaterial color={l.foot ? '#ff3b6b' : l.side > 0 ? '#22d3ee' : '#facc15'} depthTest={false} />
    </mesh>
  ))}</>;
}

/** One posed character. `onInspect` fires once the GLB has loaded (and again when the tint remounts it). */
function Character({ id, name, label, pos, opts, selected, onPick, onInspect }: {
  id: string; name: PropName; label: string; pos: [number, number, number]; opts: Opts; selected: boolean;
  onPick: (id: string) => void; onInspect: (id: string, nodes: NodeInfo[]) => void;
}) {
  const turn = useRef<THREE.Group>(null!);
  const pose = useRef<THREE.Group>(null!);
  const model = useRef<THREE.Group>(null!);
  const xmas = useTheme() === 'xmas';
  const [rig, setRig] = useState<Rig | null>(null);
  const phase = useRef(Math.random() * 6);
  // the tint remounts Prop (new materials), so the rig and wireframe are found again afterwards
  useEffect(() => setRig(null), [opts.color]);
  useFrame(({ clock }, dt) => {
    if (!rig) {
      const r = findRig(model.current);
      if (r) { setRig(r); onInspect(id, inspect(model.current)); setWire(model.current, opts.wire); }
      return;
    }
    if (opts.spin) turn.current.rotation.y += dt * 0.6;
    const walking = opts.pose === 'walk';
    phase.current += walking ? dt * 11 : 0;
    poseWalk(rig, phase.current, walking ? 1 : 0);
    pose.current.rotation.set(0, 0, walking ? Math.sin(phase.current) * 0.18 : 0);
    pose.current.position.set(0, walking ? Math.abs(Math.sin(phase.current)) * 0.05 : 0, 0);
    if (opts.pose === 'walk') pose.current.rotation.x = 0.16;
    if (opts.pose === 'lie') { pose.current.rotation.x = -Math.PI / 2; pose.current.position.set(0, 0.12, 0.33); }
    if (opts.pose === 'throw') {
      // loop the throw with a short pause between, the same keyframes the board plays
      const cycle = THROW_MS + 600;
      const u = opts.scrub ?? ((clock.elapsedTime * 1000 + phase.current * 100) % cycle) / THROW_MS;
      pose.current.rotation.x = u < 1 ? poseThrow(rig, u) : 0;
    }
    // idle breathing, as on the board
    if (opts.pose === 'idle') pose.current.scale.set(1, 1 + Math.sin(clock.elapsedTime * 3 + phase.current) * 0.035, 1);
    else pose.current.scale.setScalar(1);
  });
  useEffect(() => { if (model.current) setWire(model.current, opts.wire); }, [opts.wire]);
  const pick = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onPick(id); };
  return (
    <group position={pos} onClick={pick}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <ringGeometry args={[0.42, 0.48, 40]} />
        <meshBasicMaterial color={selected ? '#ff8a00' : '#c9ccd6'} />
      </mesh>
      <group ref={turn}>
        <group ref={pose}>
          <group ref={model}>
            <PropBoundary>
              <Prop key={opts.color} name={name} tint={{ Body: opts.color }} shadow={opts.shadows} />
            </PropBoundary>
          </group>
          {xmas && <SantaHat />}
          {opts.rig && rig && <RigMarkers rig={rig} />}
        </group>
      </group>
      {opts.labels && (
        // fixed screen size (no distanceFactor) so names stay readable when zoomed out over the grid
        <Html position={[0, 1.45, 0]} center zIndexRange={[0, 0]} style={{ pointerEvents: 'none' }}>
          <div className={`mlabel${selected ? ' on' : ''}${rig ? '' : ' wait'}`}>
            {label}{label.toLowerCase() !== id && <small>{id}</small>}
          </div>
        </Html>
      )}
    </group>
  );
}

/** `?cam=x,y,z[,tx,ty,tz]`: start the camera there (looking at the target), for screenshots. */
const CAM = (() => {
  const v = new URLSearchParams(location.search).get('cam')?.split(',').map(Number);
  return v && v.length >= 3 && v.every(Number.isFinite)
    ? { pos: v.slice(0, 3) as [number, number, number], target: (v.length >= 6 ? v.slice(3, 6) : [0, 0, 0]) as [number, number, number] }
    : null;
})();

/** Moves the orbit target to the selected character (or back to the whole grid). */
function Focus({ target }: { target: [number, number, number] | null }) {
  const goal = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ controls }) => {
    const c = controls as unknown as { target: THREE.Vector3; update: () => void } | null;
    if (!c) return;
    goal.set(...(target ?? CAM?.target ?? [0, 0, 0]));
    goal.y = target ? 0.55 : CAM ? CAM.target[1] : 0;
    c.target.lerp(goal, 0.12);
    c.update();
  });
  return null;
}

function ModelsPage() {
  const [opts, setOpts] = useState<Opts>({ pose: 'idle', color: TEAM_COLORS[0], spin: false, wire: false, rig: false, labels: true,
    shadows: true, grid: true, gap: 2, scrub: null });
  const names = useNames();
  const [sel, setSel] = useState<string | null>(null);
  const [info, setInfo] = useState<Record<string, NodeInfo[]>>({});
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setOpts(o => ({ ...o, [k]: v }));
  const onInspect = useMemo(() => (id: string, nodes: NodeInfo[]) => setInfo(m => ({ ...m, [id]: nodes })), []);
  const selIdx = MODELS.findIndex(m => m.id === sel);
  const nodes = sel ? info[sel] : undefined;
  const shadowR = (COLS / 2 + 1) * opts.gap;
  return (
    <div className="mpage">
      <Canvas shadows camera={{ position: CAM?.pos ?? [0, 9, 12], fov: 40 }} onPointerMissed={() => setSel(null)}>
        <color attach="background" args={['#eef3f8']} />
        <hemisphereLight args={['#eef8ff', '#d4dcc4', 1.2]} />
        {/* shadow frustum follows the grid size; remount when it changes so the camera reprojects */}
        <directionalLight key={opts.gap} position={[6, 12, 8]} intensity={1.4} castShadow={opts.shadows}
          shadow-mapSize={[2048, 2048]} shadow-camera-left={-shadowR} shadow-camera-right={shadowR}
          shadow-camera-top={shadowR} shadow-camera-bottom={-shadowR} shadow-camera-far={60} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[40, 40]} />
          <meshToonMaterial color="#f6f0e4" />
        </mesh>
        {opts.grid && <gridHelper args={[40, 40, '#d5d0c4', '#e4dfd4']} position={[0, 0.001, 0]} />}
        <Suspense fallback={null}>
          {MODELS.map((m, i) => (
            <Character key={m.id} id={m.id} name={m.name} label={names[m.id] ?? m.id} pos={slot(i, opts.gap)} opts={opts}
              selected={sel === m.id} onPick={setSel} onInspect={onInspect} />
          ))}
        </Suspense>
        <Focus target={selIdx >= 0 ? slot(selIdx, opts.gap) : null} />
        <OrbitControls makeDefault minDistance={1.2} maxDistance={30} />
      </Canvas>

      <aside className="mpanel">
        <h1>人物模型 Debug</h1>
        <label>姿勢</label>
        <div className="mrow">
          {POSES.map(p => (
            <button key={p} className={opts.pose === p ? 'on' : ''} onClick={() => set('pose', p)}>{p}</button>
          ))}
        </div>
        <label>隊伍色（Body tint）</label>
        <div className="mrow">
          {TEAM_COLORS.map(c => (
            <button key={c} className={`swatch${opts.color === c ? ' on' : ''}`} style={{ background: c }} onClick={() => set('color', c)} />
          ))}
          <input type="color" value={opts.color} onChange={e => set('color', e.target.value)} />
        </div>
        {opts.pose === 'throw' && (
          <div className="mscrub">
            <label>
              <input type="checkbox" checked={opts.scrub !== null} onChange={e => set('scrub', e.target.checked ? 0.4 : null)} />
              停在 throw 進度
            </label>
            <input type="range" min={0} max={1} step={0.01} disabled={opts.scrub === null}
              value={opts.scrub ?? 0} onChange={e => set('scrub', Number(e.target.value))} />
            <span>{opts.scrub === null ? 'loop' : opts.scrub.toFixed(2)}</span>
          </div>
        )}
        <div className="mscrub">
          <label>間距</label>
          <input type="range" min={1.2} max={4} step={0.1} value={opts.gap} onChange={e => set('gap', Number(e.target.value))} />
          <span>{opts.gap.toFixed(1)}</span>
        </div>
        <div className="mchecks">
          {([['labels', '名字標籤'], ['shadows', '陰影'], ['grid', '格線'], ['spin', '自轉'], ['wire', 'Wireframe'],
            ['rig', 'Rig 節點']] as const).map(([k, t]) => (
            <label key={k}><input type="checkbox" checked={opts[k]} onChange={e => set(k, e.target.checked)} />{t}</label>
          ))}
        </div>
        <p className="mhint">點角色看細節，點空白處回到全部。Rig 顏色：<b style={{ color: '#22d3ee' }}>L</b> <b style={{ color: '#d4a106' }}>R</b> <b style={{ color: '#ff3b6b' }}>foot</b></p>

        {sel && (
          <section className="minfo">
            <h2>{sel}</h2>
            {!nodes ? <p>載入中…</p> : <>
              <p>{nodes.length} nodes · {nodes.reduce((a, n) => a + n.tris, 0).toLocaleString()} tris ·
                limbs: {nodes.filter(n => n.limb).length}</p>
              <table>
                <thead><tr><th>node</th><th>limb</th><th>tris</th><th>materials</th></tr></thead>
                <tbody>{nodes.map((n, i) => (
                  <tr key={i} className={n.limb ? 'limb' : ''}>
                    <td>{n.name}</td><td>{n.limb}</td><td>{n.tris}</td><td>{[...new Set(n.materials)].join(', ')}</td>
                  </tr>
                ))}</tbody>
              </table>
            </>}
          </section>
        )}
      </aside>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<ModelsPage />);
