import { Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { Config, GameState, Player, Team } from '@astra/shared';
import type { TimedFx } from './net';
import { HOSP_POS, JAIL_POS, PATH, TILE, faceInward, tileHeading, tileNormal, tilePos } from './layout';
import { PEOPLE, Prop, PropBoundary, preloadProps, type PropName } from './scene/Prop';
import { useOptTexture } from './scene/textures';
import { Decor, LOGO_Z } from './scene/Decor';
import { Bursts, Butterflies, Petals } from './scene/Particles';
import { Dice3D, diceCentre } from './scene/Dice3D';
import { Gf } from './Gf';
import { findRig, poseWalk, type Rig } from './scene/walk';

type Cfg = { board: Config['board']; players: Config['players'] };
preloadProps();

const TILE_TEX: Record<string, string> = { start: 'tile_start', event: 'tile_event', game: 'tile_game' };
const HAIR = ['#4a3426', '#2b211c', '#7a4a2a', '#c98b4a', '#e8c37a', '#9a5b8f', '#3f5d8f', '#d06a5a'];
const hairOf = (id: string) => HAIR[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % HAIR.length];
/** Personal pawn keeps its modelled hair colour; only the shirt (Body) takes the team colour. */
const pawnOf = (id: string, color: string): { name: PropName; tint: Record<string, string> } =>
  PEOPLE.includes(id) ? { name: `villager_${id}`, tint: { Body: color } } : { name: 'villager', tint: { Body: color, Hair: hairOf(id) } };
const TOP = 0.22; // tile top surface

/** world point offset from a tile centre: `out` along the outward normal, `along` the road. */
function onTile(i: number, out: number, along = 0): [number, number, number] {
  const [x, z] = tilePos(i), [nx, nz] = tileNormal(i);
  const h = tileHeading(i), tx = Math.cos(h), tz = -Math.sin(h);
  return [x + nx * out + tx * along, TOP, z + nz * out + tz * along];
}

// ---------------------------------------------------------------- road
/** A cream pavement ribbon following the winding route, under the tiles. */
function RoadRibbon() {
  const geo = useMemo(() => {
    const half = TILE * 0.78, n = PATH.length, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = PATH[(i - 1 + n) % n], b = PATH[(i + 1) % n];
      const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
      const nx = tz / l, nz = -tx / l;
      pos.push(PATH[i][0] + nx * half, 0.03, PATH[i][1] + nz * half, PATH[i][0] - nx * half, 0.03, PATH[i][1] - nz * half);
      const j = (i + 1) % n;
      idx.push(2 * i, 2 * j, 2 * i + 1, 2 * i + 1, 2 * j, 2 * j + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }, []);
  return <mesh geometry={geo} receiveShadow><meshToonMaterial color="#f1e6cc" side={THREE.DoubleSide} /></mesh>;
}

// ---------------------------------------------------------------- tiles
function TileBase({ tile, owner }: { tile: Config['board'][number]; owner?: { color: string } | null }) {
  const [x, z] = tilePos(tile.id);
  const tex = useOptTexture(TILE_TEX[tile.type] ?? '');
  const base = tile.type === 'event' ? '#b574ff' : tile.type === 'game' ? '#ff5fa2' : '#ffffff';
  const h = tileHeading(tile.id);
  const land = tile.type === 'land';
  return (
    <group>
      <group position={[x, 0, z]} rotation={[0, h, 0]}>
        <RoundedBox args={[TILE * 0.9, 0.22, TILE * 0.9]} radius={0.09} smoothness={3} position={[0, 0.11, 0]} receiveShadow>
          {land
            // land has no sector: a frosted glass slab until someone buys it, then the buyer team's colour
            ? owner
              ? <meshToonMaterial key="owned" color={owner.color} />
              : <meshStandardMaterial key="free" color="#ffffff" transparent opacity={0.38} roughness={0.15} metalness={0} depthWrite={false} />
            : <meshToonMaterial key={tex ? 'tex' : 'flat'} color={tex ? '#ffffff' : base} map={tex ?? undefined} />}
        </RoundedBox>
      </group>
      <Html zIndexRange={[0, 0]} position={[x, 0.3, z]} center distanceFactor={14} style={{ pointerEvents: 'none' }}>
        <div className={'tilelabel ' + tile.type}>{tile.type === 'land' ? tile.name : tile.type === 'start' ? '🏁 ' + tile.name : tile.type === 'event' ? '❓ 事件' : '🎮 遊戲'}{tile.price ? <small><Gf v={tile.price} /></small> : null}</div>
      </Html>
    </group>
  );
}

/** Floating, spinning marker for event (?) and game (★) tiles. */
function Floater({ name, tileId, phase }: { name: PropName; tileId: number; phase: number }) {
  const g = useRef<THREE.Group>(null!);
  const p = onTile(tileId, 0.42);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    g.current.position.y = 0.25 + Math.sin(t * 2) * 0.08;
    g.current.rotation.y = t * (name === 'game_star' ? 1.4 : 0.6);
  });
  return <group position={[p[0], 0, p[2]]}><group ref={g} scale={name === 'game_star' ? 1.15 : 1.05}><Prop name={name} /></group></group>;
}

function TileProps({ cfg, state }: { cfg: Cfg; state: GameState }) {
  // unowned land stays empty (frosted slab); owned land gets the same generic house for everyone, the floor shows the team
  return (
    <>
      {state.properties.filter(p => p.teamId).map(p => {
        const name = (['house_lv1', 'house_lv2', 'house_lv3'] as const)[p.level];
        return <Prop key={p.tileId} name={name} position={onTile(p.tileId, 0.4)} rotation={[0, faceInward(p.tileId), 0]} scale={1.15} />;
      })}
      {cfg.board.filter(t => t.type === 'event' || t.type === 'game').map(t =>
        <Floater key={t.id} tileId={t.id} name={t.type === 'event' ? 'event_block' : 'game_star'} phase={t.id * 0.7} />)}
      {cfg.board.filter(t => t.type === 'start').map(t =>
        <Prop key="start" name="goface_gate" position={onTile(t.id, 0.35)} rotation={[0, faceInward(t.id), 0]} scale={0.85} />)}
    </>
  );
}

// ---------------------------------------------------------------- pieces
function Villager({ player, color, pos, label = true, lie = false }: { player: Player; color: string; pos: [number, number, number]; label?: boolean; lie?: boolean }) {
  const g = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const pose = useRef<THREE.Group>(null!);
  const bob = useRef(Math.random() * 6);
  const rig = useRef<Rig | null>(null);
  const walk = useRef({ phase: 0, amt: 0 });
  useFrame(({ clock }, dt) => {
    const k = 1 - Math.pow(0.001, dt);
    const dx = pos[0] - g.current.position.x, dz = pos[2] - g.current.position.z;
    g.current.position.x += dx * k;
    g.current.position.z += dz * k;
    const moving = Math.hypot(dx, dz) > 0.06;
    const t = clock.elapsedTime;
    // walk cycle while travelling (feet/arms from the GLB rig, a small bob per step), gentle idle bounce
    // otherwise; face the direction of travel. A patient lies down in bed once they've arrived.
    const lying = lie && !moving;
    const w = walk.current;
    w.amt += ((moving ? 1 : 0) - w.amt) * (1 - Math.pow(0.002, dt));
    w.phase += dt * 14 * w.amt;
    rig.current ??= findRig(pose.current); // null until the GLB has loaded
    if (rig.current) poseWalk(rig.current, w.phase, w.amt);
    g.current.position.y = (lie && moving ? 0.12 : pos[1])
      + (lying ? 0 : Math.abs(Math.sin(w.phase)) * 0.07 * w.amt + Math.abs(Math.sin(t * 3 + bob.current)) * 0.04 * (1 - w.amt));
    if (moving) body.current.rotation.y = Math.atan2(dx, dz);
    else body.current.rotation.y += (0 - body.current.rotation.y) * k * 0.3; // turn back toward the camera
    const ka = 1 - Math.pow(0.02, dt);
    pose.current.rotation.x += ((lying ? -Math.PI / 2 : 0) - pose.current.rotation.x) * ka;
    pose.current.scale.setScalar(pose.current.scale.x + ((lying ? 0.7 : 1) - pose.current.scale.x) * ka);
    pose.current.position.z += ((lying ? 0.33 : 0) - pose.current.position.z) * ka;
  });
  return (
    <group ref={g} position={pos}>
      <group ref={body} scale={0.9}>
        <group ref={pose}><Prop {...pawnOf(player.id, color)} /></group>
      </group>
      {label && (
        <Html zIndexRange={[0, 0]} position={[0, 1.55, 0]} center distanceFactor={12} style={{ pointerEvents: 'none' }}>
          <div className="plabel" style={{ borderColor: color }}>{player.name}{player.status === 'jail' ? '🚔' : player.status === 'hospital' ? '🏥' : ''}</div>
        </Html>
      )}
    </group>
  );
}

/** Stand-in when every member of a team is held: a little team flag still marks where they are. */
function TeamFlag({ team, pos }: { team: Team; pos: [number, number, number] }) {
  const g = useRef<THREE.Group>(null!);
  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.001, dt);
    g.current.position.x += (pos[0] - g.current.position.x) * k;
    g.current.position.z += (pos[2] - g.current.position.z) * k;
  });
  return (
    <group ref={g} position={pos}>
      <mesh position={[0, 0.55, 0]} castShadow><cylinderGeometry args={[0.03, 0.03, 1.1, 8]} /><meshToonMaterial color="#eeeeee" /></mesh>
      <mesh position={[0.22, 0.92, 0]} castShadow><boxGeometry args={[0.42, 0.28, 0.03]} /><meshToonMaterial color={team.color} /></mesh>
      <Html zIndexRange={[0, 0]} position={[0, 1.4, 0]} center distanceFactor={12} style={{ pointerEvents: 'none' }}>
        <div className="plabel" style={{ borderColor: team.color }}>{team.name}(全員缺席)</div>
      </Html>
    </group>
  );
}

export function useMoveAnim(fx: TimedFx[]) {
  const [, force] = useState(0);
  useEffect(() => { const i = setInterval(() => force(x => x + 1), 80); return () => clearInterval(i); }, []);
  return (teamId: string, fallback: number) => {
    const m = [...fx].reverse().find(f => f.type === 'fx:move' && f.team === teamId);
    if (!m) return fallback;
    const el = Date.now() - m.t0 - 2200;
    if (el < 0) return m.from;
    const stepsDone = Math.min(m.steps, Math.floor(el / 350));
    return stepsDone >= m.steps ? fallback : m.from + stepsDone;
  };
}

// ---------------------------------------------------------------- jail / hospital arrest scene
/** After a jail / hospital card closes, a police car / ambulance drives in from the left, swallows the
 *  player, drives off to the right, and the camera then shows them in their cell or ward bed. */
const ARREST = { drive: 1500, stop: 900, leave: 1400, show: 2200 };
const ARREST_GONE = ARREST.drive + ARREST.stop + ARREST.leave; // van off screen: player appears in the yard
const ARREST_MS = ARREST_GONE + ARREST.show;
const VAN_OFF = 12; // where the van enters / exits, off screen at the close-up zoom
export interface Arrest { key: string; player: string; team: string; kind: 'jail' | 'hospital'; start: number; pos: [number, number, number] }

/** Picks arrests out of the card fx once (the fx list forgets old effects) and keeps them until done. */
function useArrests(state: GameState, fx: TimedFx[], out: MutableRefObject<Arrest[]>) {
  const now = Date.now();
  const seen = out.current.map(a => a.key);
  for (const f of fx) {
    if (f.type !== 'fx:card') continue;
    for (const e of f.effects as { type: string; players?: string[] }[]) {
      if (e.type !== 'jail' && e.type !== 'hospital') continue;
      for (const id of e.players ?? []) {
        const key = `${f.t0}-${id}`, p = state.players[id];
        const ti = state.teams.findIndex(t => t.id === p?.teamId);
        if (seen.includes(key) || ti < 0) continue;
        // the card overlay covers the board until it closes; the van comes right after
        out.current.push({ key, player: id, team: p.teamId!, kind: e.type as Arrest['kind'], start: f.t0 + f.duration, pos: onTile(state.teams[ti].position, -0.28, (ti - 1) * 0.5) });
      }
    }
  }
  out.current = out.current.filter(a => now < a.start + ARREST_MS);
  return out.current;
}

const ease = (u: number) => u * u * (3 - 2 * u);
function ArrestVan({ a }: { a: Arrest }) {
  const g = useRef<THREE.Group>(null!);
  useFrame(() => {
    const t = Date.now() - a.start;
    g.current.visible = t >= 0 && t < ARREST_GONE;
    const dx = t < ARREST.drive ? -VAN_OFF * (1 - Math.sin((t / ARREST.drive) * Math.PI / 2)) // brake into the stop
      : t < ARREST.drive + ARREST.stop ? 0
        : VAN_OFF * ease(Math.min(1, (t - ARREST.drive - ARREST.stop) / ARREST.leave));
    g.current.position.set(a.pos[0] + dx, 0.12, a.pos[2]);
    // siren: the two light-bar halves take turns
    const on = Math.floor(Date.now() / 180) % 2 === 0;
    g.current.traverse(o => {
      const m = (o as THREE.Mesh).material as THREE.MeshToonMaterial | undefined;
      if (m?.name === 'SirenRed') m.emissiveIntensity = a.kind === 'hospital' || on ? 2 : 0.2;
      if (m?.name === 'SirenBlue') m.emissiveIntensity = on ? 0.2 : 2;
    });
  });
  // front (+Z in the GLB) faces +X: drives left → right across the screen
  return <group ref={g} visible={false}><Prop name={a.kind === 'jail' ? 'police_car' : 'ambulance'} rotation={[0, Math.PI / 2, 0]} scale={1.3} /></group>;
}

/** Fallback for older saves that predate team.repId: first active member. */
function repOf(state: GameState, team: Team): Player | null {
  const ms = Object.values(state.players).filter(p => p.teamId === team.id);
  const cur = team.repId ? state.players[team.repId] : undefined;
  if (cur && cur.status === 'active') return cur;
  return ms.find(p => p.status === 'active') ?? null;
}

function Pieces({ state, fx, arrestsRef }: { state: GameState; fx: TimedFx[]; arrestsRef: MutableRefObject<Arrest[]> }) {
  const tileFor = useMoveAnim(fx);
  const out: JSX.Element[] = [];
  const now = Date.now();
  const arrests = useArrests(state, fx, arrestsRef);
  // until the van has gone, the arrested player still stands on the road and their team's next rep waits
  const busy = arrests.filter(a => now - a.start < ARREST_GONE);
  for (const a of busy) {
    const team = state.teams.find(t => t.id === a.team)!;
    if (now - a.start < ARREST.drive) out.push(<Villager key={`ghost-${a.key}`} player={state.players[a.player]} color={team.color} pos={a.pos} />);
    if (now >= a.start) out.push(<ArrestVan key={`van-${a.key}`} a={a} />);
  }
  // one model per team on the road: whoever rolled last, or the next active teammate
  state.teams.forEach((team, ti) => {
    if (!Object.values(state.players).some(p => p.teamId === team.id)) return;
    if (busy.some(a => a.team === team.id)) return;
    const idx = tileFor(team.id, team.position);
    // teams sharing a tile stand side by side along the road, on the park side of the tile
    const pos = onTile(idx, -0.28, (ti - 1) * 0.5);
    const rep = repOf(state, team);
    if (rep) out.push(<Villager key={`rep-${team.id}-${rep.id}`} player={rep} color={team.color} pos={pos} />);
    else out.push(<TeamFlag key={`flag-${team.id}`} team={team} pos={pos} />);
  });
  // held players wait in the jail / hospital yards: each gets a cell or a ward bed out front
  const yard = (status: 'jail' | 'hospital', [cx, cz]: [number, number]) =>
    Object.values(state.players).filter(p => p.status === status && p.teamId && !busy.some(a => a.player === p.id)).forEach((p, i) => {
      const team = state.teams.find(t => t.id === p.teamId)!;
      const x = cx - 0.95 + (i % 3) * 0.95, z = cz + 0.75 + Math.floor(i / 3) * 1.0;
      if (status === 'jail') {
        out.push(<Prop key={`cell-${p.id}`} name="jail_cell" position={[x, 0.11, z]} scale={1.05} />);
        out.push(<Villager key={`held-${p.id}`} player={p} color={team.color} pos={[x + 0.08, 0.16, z - 0.05]} />);
      } else {
        out.push(<Prop key={`bed-${p.id}`} name="hospital_bed" position={[x, 0.11, z]} scale={1.1} />);
        out.push(<Villager key={`held-${p.id}`} player={p} color={team.color} pos={[x, 0.6, z]} lie />);
        out.push(<RoundedBox key={`blanket-${p.id}`} args={[0.5, 0.12, 0.42]} radius={0.05} position={[x, 0.58, z + 0.12]} castShadow><meshToonMaterial color="#9fe0cf" /></RoundedBox>);
      }
    });
  yard('jail', JAIL_POS);
  yard('hospital', HOSP_POS);
  return <>{out}</>;
}

// ---------------------------------------------------------------- world
function Zones() {
  const j = useOptTexture('jail_zone'), h = useOptTexture('hospital_zone');
  return (
    <>
      <RoundedBox args={[3.2, 0.1, 3.4]} radius={0.04} position={[JAIL_POS[0], 0.06, JAIL_POS[1] + 1.6]} receiveShadow>
        <meshToonMaterial key={j ? 'tex' : 'flat'} color={j ? '#fff' : '#9aa0ad'} map={j ?? undefined} />
      </RoundedBox>
      <RoundedBox args={[3.2, 0.1, 3.4]} radius={0.04} position={[HOSP_POS[0], 0.06, HOSP_POS[1] + 1.6]} receiveShadow>
        <meshToonMaterial key={h ? 'tex' : 'flat'} color={h ? '#fff' : '#d8eef2'} map={h ?? undefined} />
      </RoundedBox>
    </>
  );
}

// ---------------------------------------------------------------- camera director
const OVERVIEW_T = new THREE.Vector3(0, 0, -1);
const CLOSE = new THREE.Vector3(0, 9.5, 8.5); // camera offset from a focus point

/** Moves the camera to whatever is happening: dice → moving piece → landing tile → back to the overview.
 *  Anyone dragging the view takes over for a few seconds. */
function CameraDirector({ state, fx, overview, arrestsRef }: { state: GameState; fx: TimedFx[]; overview: { pos: THREE.Vector3; target: THREE.Vector3 }; arrestsRef: MutableRefObject<Arrest[]> }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.Camera; controls: { target: THREE.Vector3; update: () => void; addEventListener: (e: string, f: () => void) => void; removeEventListener: (e: string, f: () => void) => void } | null };
  const lastUser = useRef(0);
  const lastTrigger = useRef(0); // remembered: the fx list forgets old effects after a few seconds
  const live = useRef({ state, fx });
  live.current = { state, fx };
  const tileFor = useMoveAnim(fx);
  const tileForRef = useRef(tileFor); tileForRef.current = tileFor;
  useEffect(() => {
    if (!controls) return;
    const f = () => (lastUser.current = Date.now());
    controls.addEventListener('start', f);
    return () => controls.removeEventListener('start', f);
  }, [controls]);
  const goalT = useMemo(() => new THREE.Vector3(), []), goalP = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    if (!controls) return;
    const { state: s, fx: list } = live.current;
    // each roll (and each new turn) starts one round of tracking; if the host pans/zooms after that,
    // leave the camera where they put it until the next roll
    const now = Date.now();
    const arrest = arrestsRef.current.find(a => now >= a.start && now - a.start < ARREST_MS);
    lastTrigger.current = list.reduce((t, f) => (f.type === 'fx:dice' || f.type === 'fx:turn' ? Math.max(t, f.t0) : t), lastTrigger.current);
    if (arrest) lastTrigger.current = Math.max(lastTrigger.current, arrest.start);
    if (lastUser.current > lastTrigger.current) return;
    const team = s.teams[s.currentTeam];
    const roll = [...list].reverse().find(f => f.type === 'fx:dice');
    const move = [...list].reverse().find(f => f.type === 'fx:move');
    let focus: [number, number, number] | null = null;
    // an arrest takes the camera: the van scene, then the cell / ward where the player ends up
    if (arrest) {
      const [cx, cz] = arrest.kind === 'jail' ? JAIL_POS : HOSP_POS;
      focus = now - arrest.start < ARREST_GONE ? arrest.pos : [cx, 0, cz + 1.2];
    } else if (roll && move && now - roll.t0 < 2300) focus = diceCentre(onTile, move.from);                 // watch the dice
    else if (move && now - move.t0 < 2200 + move.steps * 350 + 600) {                                // follow the walk
      const t = s.teams.find(x => x.id === move.team) ?? team;
      focus = onTile(tileForRef.current(t.id, t.position), -0.3);
    } else if (['WAIT_ROLL', 'BUY_DECISION', 'CARD', 'END_TURN'].includes(s.phase) && team) {
      // lock onto whoever's up as soon as it's their turn (before the roll), then stay on the landing
      focus = onTile(team.position, 0);
    }
    if (focus) { goalT.set(focus[0], 0, focus[2]); goalP.copy(goalT).add(CLOSE); }
    else { goalT.copy(overview.target); goalP.copy(overview.pos); }
    const k = 1 - Math.exp(-dt * 2.2);
    controls.target.lerp(goalT, k);
    camera.position.lerp(goalP, k);
    controls.update();
  });
  return null;
}

const camParam = (() => {
  const v = new URLSearchParams(location.search).get('cam')?.split(',').map(Number);
  return v && v.length >= 3 && v.every(Number.isFinite) ? { pos: v.slice(0, 3) as [number, number, number], target: (v.length >= 6 ? v.slice(3, 6) : [0, 0, -1]) as [number, number, number] } : null;
})();

const OVERVIEW = { pos: new THREE.Vector3(...(camParam?.pos ?? [0, 33, 25])), target: camParam ? new THREE.Vector3(...camParam.target) : OVERVIEW_T };

export function Board3D({ state, fx, cfg }: { state: GameState; fx: TimedFx[]; cfg: Cfg }) {
  const arrestsRef = useRef<Arrest[]>([]);
  const owners = useMemo(() => Object.fromEntries(state.properties.filter(p => p.teamId).map(p => [p.tileId, state.teams.find(t => t.id === p.teamId)!])), [state.properties, state.teams]);
  return (
    <Canvas flat shadows camera={{ position: camParam?.pos ?? [0, 33, 25], fov: 45, far: 260 }} dpr={[1, 1.75]}>
      {/* soft daytime sky, haze on the horizon, warm sun + sky/ground bounce light */}
      <color attach="background" args={['#cdeeff']} />
      <fog attach="fog" args={['#ddf3ff', 75, 160]} />
      <hemisphereLight args={['#eef8ff', '#d4dcc4', 1.2]} />
      <directionalLight position={[14, 26, 12]} intensity={1.45} color="#fff6e4" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}
        shadow-camera-left={-40} shadow-camera-right={40} shadow-camera-top={36} shadow-camera-bottom={-36} />
      <RoadRibbon />
      <Zones />
      {cfg.board.map(t => <TileBase key={t.id} tile={t} owner={owners[t.id]} />)}
      <PropBoundary>
        <Suspense fallback={null}>
          <Decor />
          <TileProps cfg={cfg} state={state} />
          <Pieces state={state} fx={fx} arrestsRef={arrestsRef} />
        </Suspense>
      </PropBoundary>
      <Petals />
      <Butterflies count={7} />
      <Bursts fx={fx} state={state} logoZ={LOGO_Z} />
      <Dice3D fx={fx} centreFor={(_team, from) => diceCentre(onTile, from)} />
      <CameraDirector state={state} fx={fx} overview={OVERVIEW} arrestsRef={arrestsRef} />
      <OrbitControls enablePan screenSpacePanning={false} maxPolarAngle={1.25} minDistance={12} maxDistance={70} target={camParam?.target ?? [0, 0, -1]} makeDefault />
    </Canvas>
  );
}
