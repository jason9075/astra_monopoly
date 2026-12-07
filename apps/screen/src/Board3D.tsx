import { Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { ARRIVE_MS, DICE_MS, STEP_MS, nextRoller } from '@astra/shared';
import type { Config, GameState, Player, Team } from '@astra/shared';
import { useTheme, type TimedFx } from './net';
import { HOSP_POS, JAIL_POS, N_TILES, PATH, PATH_LENGTH, TILE, faceInward, frameAt, tileHeading, tilePos } from './layout';
import { InstancedProp, Prop, PropBoundary, pawnOf, preloadProps, type Placement, type PropName } from './scene/Prop';
import { useOptTexture } from './scene/textures';
import { Decor, LOGO_Z } from './scene/Decor';
import { Bursts, Butterflies, Petals } from './scene/Particles';
import { SantaHat, Snowfall, XMAS } from './scene/Christmas';
import { Dice3D, diceCentre } from './scene/Dice3D';
import { Gf } from './Gf';
import { THROW_MS, findRig, poseThrow, poseWalk, type Rig } from './scene/walk';
import { PERF, PerfHud, on } from './scene/perf';
import { camFocus } from './scene/focus';

type Cfg = { board: Config['board']; players: Config['players'] };
preloadProps();

const TILE_TEX: Record<string, string> = { start: 'tile_start', event: 'tile_event', game: 'tile_game' };
const TOP = 0.22; // tile top surface
/** rotation.y that points a model's front (+z) along the road, the way pawns walk. */
const roadFacing = (i: number) => { const [tx, tz] = frameAt(i).tangent; return Math.atan2(tx, tz); };

/** world point offset from a tile centre (`i` may be fractional while walking): `out` along the
 *  outward normal, `along` the road. */
function onTile(i: number, out: number, along = 0): [number, number, number] {
  const { pos: [x, z], normal: [nx, nz], tangent: [tx, tz] } = frameAt(i);
  return [x + nx * out + tx * along, groundAt(i, along), z + nz * out + tz * along];
}

const ROAD_Y = 0.03; // pavement ribbon surface, in the gaps between tiles
const SPACING = PATH_LENGTH / N_TILES; // road distance between tile centres
/** Height of whatever is underfoot at fractional tile index `f`: the tile top on a tile, the road in
 *  the gaps (eased over the rounded edge), so a walking pawn steps down and up instead of floating. */
function groundAt(f: number, along = 0): number {
  const d = Math.abs((f - Math.round(f)) * SPACING + along); // distance from the nearest tile centre
  const edge = TILE * 0.45, ramp = 0.12;
  const u = Math.min(1, Math.max(0, (d - edge + ramp) / ramp));
  return TOP + (ROAD_Y - TOP) * u * u * (3 - 2 * u);
}

// ---------------------------------------------------------------- road
/** The park path following the winding route, under the tiles: pale earth-tone paving (road_park.png,
 *  a seamless tile texture; flat cream if it's missing). UV u runs across the path, v along it in
 *  path widths, so the paving stays square all the way round. */
function RoadRibbon() {
  const tex = useOptTexture('road_park');
  const geo = useMemo(() => {
    const half = TILE * 0.78, n = PATH.length, pos: number[] = [], idx: number[] = [], uv: number[] = [];
    const seg = (i: number) => Math.hypot(PATH[(i + 1) % n][0] - PATH[i][0], PATH[(i + 1) % n][1] - PATH[i][1]);
    let total = 0;
    for (let i = 0; i < n; i++) total += seg(i);
    // a whole number of texture repeats round the loop, so the paving meets itself without a seam
    const vScale = Math.round(total / (2 * half)) / total;
    let run = 0;
    // n + 1 rows: the last repeats the first point with v = the full count instead of wrapping to 0
    for (let i = 0; i <= n; i++) {
      const p = PATH[i % n], a = PATH[(i - 1 + n) % n], b = PATH[(i + 1) % n];
      const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
      const nx = tz / l, nz = -tx / l;
      pos.push(p[0] + nx * half, 0.03, p[1] + nz * half, p[0] - nx * half, 0.03, p[1] - nz * half);
      uv.push(0, run * vScale, 1, run * vScale);
      if (i < n) { run += seg(i); idx.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }, []);
  return (
    <mesh geometry={geo} receiveShadow>
      <meshToonMaterial key={tex ? 'tex' : 'flat'} color={tex ? '#ffffff' : '#f1e6cc'} map={tex ?? undefined} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ---------------------------------------------------------------- tiles
// tile centre → label: on the grass just inside the road's inner edge (road half width 0.78 TILE), so it
// never sits on the tile with the pawns or in front of the houses
const LABEL_IN = -TILE * 0.95;
function TileBase({ tile, owner }: { tile: Config['board'][number]; owner?: { color: string } | null }) {
  const [x, z] = tilePos(tile.id);
  const tex = useOptTexture(TILE_TEX[tile.type] ?? '');
  const base = tile.type === 'event' ? '#b574ff' : tile.type === 'game' ? '#ff5fa2' : '#ffffff';
  const h = tileHeading(tile.id);
  const land = tile.type === 'land';
  const [lx, , lz] = onTile(tile.id, LABEL_IN);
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
      {on('html') && <group position={[lx, 0.08, lz]}><Html zIndexRange={[0, 0]} center distanceFactor={14} style={{ pointerEvents: 'none' }}>
        <div className={'tilelabel ' + tile.type}>{tile.type === 'land' ? tile.name : tile.type === 'start' ? '🏁 ' + tile.name : tile.type === 'event' ? '🔮 命運' : '🎮 遊戲'}{tile.price ? <small><Gf v={tile.price} /></small> : null}</div>
      </Html></group>}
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

const HOUSES = ['house_lv1', 'house_lv2', 'house_lv3'] as const;

function TileProps({ cfg, state }: { cfg: Cfg; state: GameState }) {
  // unowned land stays empty (frosted slab); owned land gets the same generic house for everyone, the floor
  // shows the team. One instanced set per level: a house is a dozen materials, so separate copies cost
  // hundreds of draw calls on a well-bought board
  const houses = useMemo(() => HOUSES.map((_, lv) => state.properties.filter(p => p.teamId && p.level === lv)
    .map((p): Placement => ({ p: onTile(p.tileId, 0.4), r: faceInward(p.tileId), s: 1.15 }))), [state.properties]);
  return (
    <>
      {HOUSES.map((name, lv) => <InstancedProp key={name} name={name} items={houses[lv]} />)}
      {cfg.board.filter(t => t.type === 'event' || t.type === 'game').map(t =>
        <Floater key={t.id} tileId={t.id} name={t.type === 'event' ? 'event_block' : 'game_star'} phase={t.id * 0.7} />)}
      {cfg.board.filter(t => t.type === 'start').map(t =>
        <Prop key="start" name="goface_gate" position={onTile(t.id, 0.35)} rotation={[0, faceInward(t.id), 0]} scale={0.85} />)}
    </>
  );
}

// ---------------------------------------------------------------- pieces
/**
 * `face` = rotation.y to settle into when standing still (default 0: toward the overview camera);
 * `faceCam` turns them to look into the live camera instead (while it frames them); `throwAt` (epoch ms)
 * plays the dice-throw gesture from that moment.
 */
function Villager({ player, color, pos, label = true, lie = false, face = 0, faceCam = false, throwAt, size = 1 }: {
  player: Player; color: string; pos: [number, number, number]; label?: boolean; lie?: boolean; face?: number;
  faceCam?: boolean; throwAt?: number;
  /** body scale on top of the default (crowded tiles shrink everyone a little) */
  size?: number;
}) {
  const xmas = useTheme() === 'xmas';
  const g = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const pose = useRef<THREE.Group>(null!);
  const bob = useRef(Math.random() * 6);
  const rig = useRef<Rig | null>(null);
  const walk = useRef({ phase: 0, amt: 0 });
  const ground = useRef(pos[1]);
  // position is driven by useFrame; passing the live `pos` as a prop would snap the group to the
  // target on every re-render, so the pawn would teleport and never register as walking
  const start = useRef(pos).current;
  useFrame(({ clock, camera }, dt) => {
    const k = 1 - Math.pow(0.001, dt);
    // a jump much longer than the walk lag (new rep mounted before its fx:move, release from jail)
    // teleports instead of running backwards across the board
    if (Math.hypot(pos[0] - g.current.position.x, pos[2] - g.current.position.z) > 3) g.current.position.set(pos[0], g.current.position.y, pos[2]);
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
    w.phase += dt * 11 * w.amt;
    rig.current ??= findRig(pose.current); // null until the GLB has loaded
    if (rig.current) poseWalk(rig.current, w.phase, w.amt);
    const tu = throwAt === undefined ? -1 : (Date.now() - throwAt) / THROW_MS;
    const throwing = tu >= 0 && tu < 1;
    const pitch = throwing && rig.current ? poseThrow(rig.current, tu) : 0;
    pose.current.rotation.z = Math.sin(w.phase) * 0.18 * w.amt; // waddle side to side with each step
    const squash = lying ? 0 : Math.sin(t * 3 + bob.current) * 0.035 * (1 - w.amt);
    const sz = 0.9 * size;
    body.current.scale.set(sz * (1 - squash * 0.5), sz * (1 + squash), sz * (1 - squash * 0.5));
    // feet stay on the ground: follow the surface underfoot (tile top / road), a small bob per step while
    // walking; standing still breathes by squashing the body instead of hopping off the floor
    ground.current += ((lie && moving ? 0.12 : pos[1]) - ground.current) * (1 - Math.pow(1e-4, dt));
    g.current.position.y = ground.current
      + (lying ? 0 : Math.abs(Math.sin(w.phase)) * 0.05 * w.amt)
      + (throwing ? Math.max(0, Math.sin(Math.PI * (tu - 0.35) / 0.5)) * 0.18 : 0); // hop on the release
    // turn (the short way round) toward the direction of travel, or the resting heading once stopped
    const want = moving ? Math.atan2(dx, dz)
      : faceCam || throwing ? Math.atan2(camera.position.x - g.current.position.x, camera.position.z - g.current.position.z)
        : face;
    const turn = Math.atan2(Math.sin(want - body.current.rotation.y), Math.cos(want - body.current.rotation.y));
    body.current.rotation.y += turn * (1 - Math.pow(moving ? 1e-6 : 1e-3, dt));
    const ka = 1 - Math.pow(0.02, dt);
    if (throwing) pose.current.rotation.x = pitch; // rock back, then follow through
    else pose.current.rotation.x += ((lying ? -Math.PI / 2 : 0.16 * w.amt) - pose.current.rotation.x) * ka; // lean into the stride
    pose.current.scale.setScalar(pose.current.scale.x + ((lying ? 0.7 : 1) - pose.current.scale.x) * ka);
    pose.current.position.z += ((lying ? 0.33 : 0) - pose.current.position.z) * ka;
  });
  return (
    <group ref={g} position={start}>
      <group ref={body} scale={0.9}>
        <group ref={pose}><Prop {...pawnOf(player.id, color, player.model)} />{xmas && <SantaHat />}</group>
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
  const start = useRef(pos).current; // see Villager: only the first position is a prop
  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.001, dt);
    g.current.position.x += (pos[0] - g.current.position.x) * k;
    g.current.position.z += (pos[2] - g.current.position.z) * k;
  });
  return (
    <group ref={g} position={start}>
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
    const el = Date.now() - m.t0 - DICE_MS;
    if (el < 0) return m.from;
    // fractional: the pawn walks the road continuously instead of hopping tile to tile
    return el >= m.steps * STEP_MS ? fallback : m.from + el / STEP_MS;
  };
}

// ---------------------------------------------------------------- jail / hospital arrest scene
/** After a jail / hospital card closes, a police car / ambulance drives in from the left, swallows the
 *  player, drives off to the right, and the camera then shows them in their cell or ward bed. */
const ARREST = { drive: 1500, stop: 900, leave: 1400, show: 2200 };
export const ARREST_GONE = ARREST.drive + ARREST.stop + ARREST.leave; // van off screen: player appears in the yard
const ARREST_MS = ARREST_GONE + ARREST.show;
const VAN_OFF = 12; // where the van enters / exits, off screen at the close-up zoom
export interface Arrest { key: string; player: string; team: string; kind: 'jail' | 'hospital'; start: number; pos: [number, number, number] }

/** Picks arrests out of the card fx once (the fx list forgets old effects) and keeps them until done. */
function useArrests(state: GameState, fx: TimedFx[], out: MutableRefObject<Arrest[]>) {
  const now = Date.now();
  const seen = out.current.map(a => a.key);
  for (const f of fx) {
    if (f.type !== 'fx:cardClose') continue; // the van comes once the host has closed the card
    for (const e of f.effects as { type: string; players?: string[] }[]) {
      if (e.type !== 'jail' && e.type !== 'hospital') continue;
      for (const id of e.players ?? []) {
        const key = `${f.t0}-${id}`, p = state.players[id];
        const ti = state.teams.findIndex(t => t.id === p?.teamId);
        if (seen.includes(key) || ti < 0) continue;
        out.current.push({ key, player: id, team: p.teamId!, kind: e.type as Arrest['kind'], start: f.t0, pos: slotPos(state.teams[ti].position, slotOf(state, ti, standingTeams(state))) });
      }
    }
  }
  out.current = out.current.filter(a => now < a.start + ARREST_MS);
  return out.current;
}

const ease = (u: number) => u * u * (3 - 2 * u);
/** How far toward the park side (negative `out`) pawns stand from a tile centre. */
const PAWN_OUT = -0.28;
/** Offsets [out, along] for 1–5 teams sharing a tile, featured slot first. Two rows use the tile's
 *  depth instead of one line along the road; five form the dice-five with the featured team centred. */
const FORMATIONS: [number, number][][] = [
  [[0, 0]],
  [[0, -0.35], [0, 0.35]],
  [[0.2, 0], [-0.3, -0.45], [-0.3, 0.45]],
  [[0.2, -0.4], [0.2, 0.4], [-0.35, -0.4], [-0.35, 0.4]],
  [[0, 0], [0.3, -0.55], [0.3, 0.55], [-0.4, -0.55], [-0.4, 0.55]],
];
/** Body scale by how many share a tile, so neighbours in the formation don't touch. */
const CROWD_SIZE = [1, 1, 1, 0.9, 0.8];
interface Slot { out: number; along: number; size: number }
const LONE: Slot = { out: PAWN_OUT, along: 0, size: 1 };

/** Indices of teams that stand settled on the board (have members, not walking, not excluded). */
function standingTeams(state: GameState, skip: (team: Team, ti: number) => boolean = () => false): number[] {
  return state.teams.flatMap((t, ti) =>
    !skip(t, ti) && Object.values(state.players).some(p => p.teamId === t.id) ? [ti] : []);
}
/** Where team `ti` stands among the `standing` teams on its tile: the team whose turn it is takes the
 *  featured slot, the rest follow in team order. Only teams actually sharing the tile count, so a
 *  team alone stands centred. */
function slotOf(state: GameState, ti: number, standing: number[]): Slot {
  const at = state.teams[ti].position;
  const group = standing.filter(x => state.teams[x].position === at);
  if (!group.includes(ti)) return LONE;
  const cur = state.currentTeam;
  const order = [...group].sort((a, b) => (a === cur ? -1 : b === cur ? 1 : a - b));
  const f = FORMATIONS[Math.min(order.length, FORMATIONS.length) - 1];
  const [o, al] = f[order.indexOf(ti)] ?? [0, 0];
  return { out: PAWN_OUT + o, along: al, size: CROWD_SIZE[Math.min(order.length, CROWD_SIZE.length) - 1] };
}
const slotPos = (tile: number, s: Slot) => onTile(tile, s.out, s.along);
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

/** Phases where the camera frames the current team's pawn (walking turns them to the road meanwhile). */
const FOCUS_PHASES: ReadonlySet<string> = new Set(['WAIT_ROLL', 'MOVING', 'BUY_DECISION', 'CARD', 'END_TURN']);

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
  // one model per team on the road: whoever rolled last, or the next active teammate.
  // Teams sharing a tile stand in formation; a walking team keeps to the middle of the road and joins
  // the formation on arrival (everyone else glides to their new slot).
  const walking = (t: Team) => tileFor(t.id, t.position) !== t.position;
  const standing = standingTeams(state, t => busy.some(a => a.team === t.id) || walking(t));
  state.teams.forEach((team, ti) => {
    if (!Object.values(state.players).some(p => p.teamId === team.id)) return;
    if (busy.some(a => a.team === team.id)) return;
    const idx = tileFor(team.id, team.position);
    const slot = walking(team) ? LONE : slotOf(state, ti, standing);
    const pos = onTile(idx, slot.out, slot.along);
    // whose turn it is: the next roller steps up and looks into the camera; once they roll, the dice
    // throw plays (the roll makes them the rep, so the same model carries on into the walk)
    const mine = ti === state.currentTeam;
    const up = mine && state.phase === 'WAIT_ROLL';
    const next = up ? nextRoller(state, team.id) : null;
    // the camera stays on them after the walk too (buy / card / end of turn): keep looking into it
    const inFocus = mine && FOCUS_PHASES.has(state.phase);
    const rep = next && next.status === 'active' ? next : repOf(state, team);
    const roll = [...fx].reverse().find(f => f.type === 'fx:dice' && f.team === team.id && now - f.t0 < THROW_MS + 300);
    if (rep) out.push(<Villager key={`rep-${team.id}-${rep.id}`} player={rep} color={team.color} pos={pos} face={roadFacing(idx)}
      faceCam={inFocus} throwAt={roll?.t0} size={slot.size} />);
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
const CLOSE = new THREE.Vector3(0, 9.5, 8.5); // camera offset from a focus point (jail / hospital)
// on the road the camera stands in the park and looks outward, so the city and landmarks behind
// the tile frame the shot
// A low camera (~25° down) aimed a little above the ground, so the city behind the tiles fills the top
// of the frame (OrbitControls minDistance must stay below the ~10 unit range or it clamps the shot).
// `ahead`: the shot leans down the road (players watch the tiles they are about to
// reach; the ones behind may fall off screen). `pullOut`: a slow breathe from the base distance out
// to +60% and back, revealing more backdrop at the far end; height rises only a little with it.
// `sway`: sideways drift along the road, a quarter turn out of step with the pull-out, so together
// the camera traces a slow ellipse around the target, always looking at it.
const ROAD_CAM = { back: 9.5, up: 5.2, aimY: 0.9, ahead: 2.6, pullOut: 0.6, sway: 3.2, period: 12000 };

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
    camFocus.on = false;
    if (lastUser.current > lastTrigger.current) return;
    const team = s.teams[s.currentTeam];
    const roll = [...list].reverse().find(f => f.type === 'fx:dice');
    const move = [...list].reverse().find(f => f.type === 'fx:move');
    let focus: [number, number, number] | null = null;
    let road: number | null = null; // tile index (may be fractional) the camera looks out from
    let subject: [number, number, number] | null = null; // the character in the shot, when it isn't the focus point
    // an arrest takes the camera: the van scene, then the cell / ward where the player ends up
    if (arrest) {
      const [cx, cz] = arrest.kind === 'jail' ? JAIL_POS : HOSP_POS;
      focus = now - arrest.start < ARREST_GONE ? arrest.pos : [cx, 0, cz + 1.2];
    } else if (roll && move && now - roll.t0 < 2300) { focus = diceCentre(onTile, move.from); road = move.from; subject = onTile(move.from, -0.3); } // watch the dice
    // follow the walk, and hold on the landing until the server resolves it: keying this off the
    // phase (not just a local timer) leaves no gap where the camera drifts toward the overview
    else if (move && (s.phase === 'MOVING' || now - move.t0 < DICE_MS + move.steps * STEP_MS + ARRIVE_MS)) {
      const t = s.teams.find(x => x.id === move.team) ?? team;
      const at: number = tileForRef.current(t.id, t.position);
      road = at;
      focus = onTile(at, -0.3);
    } else if (['WAIT_ROLL', 'BUY_DECISION', 'CARD', 'END_TURN'].includes(s.phase) && team) {
      // lock onto whoever's up as soon as it's their turn (before the roll), then stay on the landing
      road = team.position;
      focus = onTile(road, -0.3); // same point the walk ended on, so the hand-over doesn't nudge the shot
    }
    // tell the park props who must stay visible (they fade only when they hide this character)
    const who = subject ?? focus;
    if (who) { camFocus.on = true; camFocus.p.set(who[0], who[1] + 0.6, who[2]); }
    if (focus) {
      goalT.set(focus[0], 0, focus[2]);
      if (road === null) goalP.copy(goalT).add(CLOSE);
      else {
        const { normal: [nx, nz], tangent: [tx, tz] } = frameAt(road);
        goalT.x += tx * ROAD_CAM.ahead; goalT.z += tz * ROAD_CAM.ahead;
        const ph = (now / ROAD_CAM.period) * Math.PI * 2;
        const out = ROAD_CAM.pullOut * (1 - Math.cos(ph)) / 2; // 0 → pullOut → 0
        const side = ROAD_CAM.sway * Math.sin(ph); // along the road, ±sway
        const back = ROAD_CAM.back * (1 + out);
        goalT.y = ROAD_CAM.aimY;
        goalP.set(goalT.x - nx * back + tx * side, ROAD_CAM.up * (1 + out * 0.35), goalT.z - nz * back + tz * side);
      }
    }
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
  const xmas = useTheme() === 'xmas';
  const owners = useMemo(() => Object.fromEntries(state.properties.filter(p => p.teamId).map(p => [p.tileId, state.teams.find(t => t.id === p.teamId)!])), [state.properties, state.teams]);
  return (
    <Canvas flat shadows={on('shadow')} camera={{ position: camParam?.pos ?? [0, 33, 25], fov: 45, far: 260 }} dpr={[1, 1.75]}>
      {/* soft daytime sky, haze on the horizon, warm sun + sky/ground bounce light (cooler and snowy at Christmas) */}
      <color attach="background" args={[xmas ? XMAS.sky : '#cdeeff']} />
      <fog attach="fog" args={[xmas ? XMAS.fog : '#ddf3ff', 75, 160]} />
      <hemisphereLight args={[xmas ? XMAS.hemiSky : '#eef8ff', xmas ? XMAS.hemiGround : '#d4dcc4', xmas ? XMAS.hemiIntensity : 1.2]} />
      <directionalLight position={[14, 26, 12]} intensity={xmas ? XMAS.sunIntensity : 1.45} color={xmas ? XMAS.sun : '#fff6e4'} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}
        shadow-camera-left={-40} shadow-camera-right={40} shadow-camera-top={36} shadow-camera-bottom={-36} />
      <RoadRibbon />
      <Zones />
      {cfg.board.map(t => <TileBase key={t.id} tile={t} owner={owners[t.id]} />)}
      <PropBoundary>
        <Suspense fallback={null}>
          {on('decor') && <Decor xmas={xmas} />}
          <TileProps cfg={cfg} state={state} />
          {on('pieces') && <Pieces state={state} fx={fx} arrestsRef={arrestsRef} />}
        </Suspense>
      </PropBoundary>
      {on('petals') && (xmas ? <Snowfall /> : <><Petals /><Butterflies count={7} /></>)}
      {PERF && <PerfHud />}
      <Bursts fx={fx} state={state} logoZ={LOGO_Z} />
      <Dice3D fx={fx} centreFor={(_team, from) => diceCentre(onTile, from)} />
      <CameraDirector state={state} fx={fx} overview={OVERVIEW} arrestsRef={arrestsRef} />
      <OrbitControls enablePan screenSpacePanning={false} maxPolarAngle={1.3} minDistance={8} maxDistance={70} target={camParam?.target ?? [0, 0, -1]} makeDefault />
    </Canvas>
  );
}
