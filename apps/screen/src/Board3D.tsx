import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { Config, GameState, Player } from '@astra/shared';
import type { TimedFx } from './net';
import { HOSP_POS, JAIL_POS, SECTOR_COLOR, TILE, tilePos } from './layout';
import { InstancedProp, Prop, PropBoundary, preloadProps, type Placement, type PropName } from './scene/Prop';
import { useOptTexture } from './scene/textures';
import { Decor } from './scene/Decor';
import { Bursts, Butterflies, Petals } from './scene/Particles';

type Cfg = { board: Config['board']; players: Config['players'] };
preloadProps();

const LOGO_Z = -3.4;
const TILE_TEX: Record<string, string> = { start: 'tile_start', event: 'tile_event', game: 'tile_game', TECH: 'tile_tech', FIN: 'tile_fin', SHIP: 'tile_ship', BIO: 'tile_bio', TOUR: 'tile_tour' };
const SECTOR_PROP: Record<string, PropName> = { TECH: 'prop_tech', FIN: 'prop_fin', SHIP: 'prop_ship', BIO: 'prop_bio', TOUR: 'prop_tour' };
const HAIR = ['#4a3426', '#2b211c', '#7a4a2a', '#c98b4a', '#e8c37a', '#9a5b8f', '#3f5d8f', '#d06a5a'];
const hairOf = (id: string) => HAIR[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % HAIR.length];

/** Unit vector from a tile toward the outside of the ring (props sit outward, pieces inward). */
function outward(i: number): [number, number] {
  const [x, z] = tilePos(i);
  const ox = Math.abs(Math.abs(x) - 11.05) < 0.01 ? Math.sign(x) : 0;
  const oz = Math.abs(Math.abs(z) - 10.2) < 0.01 ? Math.sign(z) : 0;
  const l = Math.hypot(ox, oz) || 1;
  return [ox / l, oz / l];
}
const faceInward = (i: number) => { const [ox, oz] = outward(i); return Math.atan2(-ox, -oz); };

// ---------------------------------------------------------------- tiles
function TileBase({ tile, owner }: { tile: Config['board'][number]; owner?: { color: string } | null }) {
  const [x, z] = tilePos(tile.id);
  const key = tile.type === 'land' ? tile.sector! : tile.type;
  const tex = useOptTexture(TILE_TEX[key]);
  const base = tile.type === 'land' ? SECTOR_COLOR[tile.sector!] : tile.type === 'event' ? '#b574ff' : tile.type === 'game' ? '#ff5fa2' : '#ffffff';
  const [ox, oz] = outward(tile.id);
  return (
    <group position={[x, 0, z]}>
      <RoundedBox args={[TILE * 0.92, 0.22, TILE * 0.92]} radius={0.09} smoothness={3} position={[0, 0.11, 0]} receiveShadow>
        <meshToonMaterial key={tex ? 'tex' : 'flat'} color={tex ? '#ffffff' : base} map={tex ?? undefined} />
      </RoundedBox>
      {owner && (
        // team-coloured ribbon along the inner edge of an owned tile
        <mesh position={[-ox * TILE * 0.4, 0.25, -oz * TILE * 0.4]} rotation={[0, ox ? Math.PI / 2 : 0, 0]}>
          <boxGeometry args={[TILE * 0.86, 0.06, 0.12]} /><meshToonMaterial color={owner.color} />
        </mesh>
      )}
      <Html zIndexRange={[0, 0]} position={[0, 0.3, 0]} center distanceFactor={14} style={{ pointerEvents: 'none' }}>
        <div className={'tilelabel ' + tile.type}>{tile.type === 'land' ? tile.name : tile.type === 'start' ? '🏁 ' + tile.name : tile.type === 'event' ? '❓ 事件' : '🎮 遊戲'}{tile.price ? <small>${tile.price}</small> : null}</div>
      </Html>
    </group>
  );
}

/** Floating, spinning marker for event (?) and game (★) tiles. */
function Floater({ name, tileId, phase }: { name: PropName; tileId: number; phase: number }) {
  const g = useRef<THREE.Group>(null!);
  const [x, z] = tilePos(tileId);
  const [ox, oz] = outward(tileId);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    g.current.position.y = 0.25 + Math.sin(t * 2) * 0.08;
    g.current.rotation.y = t * (name === 'game_star' ? 1.4 : 0.6);
  });
  return <group position={[x + ox * 0.42, 0, z + oz * 0.42]}><group ref={g} scale={name === 'game_star' ? 1.15 : 1.05}><Prop name={name} /></group></group>;
}

function TileProps({ cfg, state }: { cfg: Cfg; state: GameState }) {
  // unowned land: a little sector landmark (instanced per sector); owned: a house with the team's roof
  const sectorItems = useMemo(() => {
    const by: Record<string, Placement[]> = {};
    for (const t of cfg.board) {
      if (t.type !== 'land') continue;
      if (state.properties.find(p => p.tileId === t.id)?.teamId) continue;
      const [x, z] = tilePos(t.id); const [ox, oz] = outward(t.id);
      (by[t.sector!] ??= []).push({ p: [x + ox * 0.42, 0.22, z + oz * 0.42], r: faceInward(t.id), s: 1.15 });
    }
    return by;
  }, [cfg.board, state.properties]);
  return (
    <>
      {Object.entries(sectorItems).map(([sec, items]) => <InstancedProp key={sec} name={SECTOR_PROP[sec]} items={items} />)}
      {state.properties.filter(p => p.teamId).map(p => {
        const team = state.teams.find(t => t.id === p.teamId)!;
        const [x, z] = tilePos(p.tileId); const [ox, oz] = outward(p.tileId);
        const name = (['house_lv1', 'house_lv2', 'house_lv3'] as const)[p.level];
        return <Prop key={p.tileId} name={name} tint={{ Roof: team.color }} position={[x + ox * 0.38, 0.22, z + oz * 0.38]} rotation={[0, faceInward(p.tileId), 0]} scale={1.2} />;
      })}
      {cfg.board.filter(t => t.type === 'event' || t.type === 'game').map(t =>
        <Floater key={t.id} tileId={t.id} name={t.type === 'event' ? 'event_block' : 'game_star'} phase={t.id * 0.7} />)}
      {cfg.board.filter(t => t.type === 'start').map(t => {
        const [x, z] = tilePos(t.id); const [ox, oz] = outward(t.id);
        return <Prop key="start" name="goface_gate" position={[x + ox * 0.35, 0.22, z + oz * 0.35]} rotation={[0, faceInward(t.id) + Math.PI / 4, 0]} scale={0.85} />;
      })}
    </>
  );
}

// ---------------------------------------------------------------- pieces
function Piece({ player, offset, color, pos }: { player: Player; offset: [number, number]; color: string; pos: [number, number, number] }) {
  const g = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const bob = useRef(Math.random() * 6);
  useFrame(({ clock }, dt) => {
    const k = 1 - Math.pow(0.001, dt);
    const dx = pos[0] - g.current.position.x, dz = pos[2] - g.current.position.z;
    g.current.position.x += dx * k;
    g.current.position.z += dz * k;
    const moving = Math.hypot(dx, dz) > 0.06;
    const t = clock.elapsedTime;
    // hop while travelling, gentle idle bounce otherwise; face the direction of travel
    g.current.position.y = pos[1] + (moving ? Math.abs(Math.sin(t * 12 + bob.current)) * 0.35 : Math.abs(Math.sin(t * 3 + bob.current)) * 0.04);
    if (moving) body.current.rotation.y = Math.atan2(dx, dz);
    else body.current.rotation.y += (0 - body.current.rotation.y) * k * 0.3; // turn back toward the camera
  });
  const held = player.status !== 'active';
  return (
    <group ref={g} position={pos}>
      <group position={[offset[0], 0, offset[1]]}>
        <group ref={body} scale={0.78}>
          <Prop name="villager" tint={{ Body: color, Hair: hairOf(player.id) }} />
        </group>
        <Html zIndexRange={[0, 0]} position={[0, 1.4, 0]} center distanceFactor={12} style={{ pointerEvents: 'none' }}>
          <div className="plabel" style={{ borderColor: color, opacity: held ? 0.75 : 1 }}>{player.name}{player.status === 'jail' ? '🚔' : player.status === 'hospital' ? '🏥' : ''}</div>
        </Html>
      </group>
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

function Pieces({ state, fx }: { state: GameState; fx: TimedFx[] }) {
  const tileFor = useMoveAnim(fx);
  const out: JSX.Element[] = [];
  for (const team of state.teams) {
    const ms = Object.values(state.players).filter(p => p.teamId === team.id);
    const idx = tileFor(team.id, team.position);
    const [tx, tz] = tilePos(idx);
    const [ox, oz] = outward(idx);
    const nActive = ms.filter(q => q.status === 'active').length;
    let ai = 0, ji = 0, hi = 0;
    ms.forEach(p => {
      let pos: [number, number, number], off: [number, number];
      if (p.status === 'jail') { pos = [JAIL_POS[0] - 0.8 + (ji % 3) * 0.8, 0.12, JAIL_POS[1] + 1.2 + Math.floor(ji / 3) * 1.0]; off = [0, 0]; ji++; }
      else if (p.status === 'hospital') { pos = [HOSP_POS[0] - 0.8 + (hi % 3) * 0.8, 0.12, HOSP_POS[1] + 1.2 + Math.floor(hi / 3) * 1.0]; off = [0, 0]; hi++; }
      else {
        // cluster on the inner half of the tile, leaving the outer half for the landmark
        const a = (ai / Math.max(1, nActive)) * Math.PI * 2; ai++;
        pos = [tx - ox * 0.25, 0.22, tz - oz * 0.25]; off = [Math.cos(a) * 0.38, Math.sin(a) * 0.38];
      }
      out.push(<Piece key={p.id} player={p} color={team.color} pos={pos} offset={off} />);
    });
  }
  return <>{out}</>;
}

// ---------------------------------------------------------------- world
function Ground() {
  const grass = useOptTexture('ground_grass');
  useMemo(() => { if (grass) grass.repeat.set(18, 18); }, [grass]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <circleGeometry args={[70, 64]} />
      <meshToonMaterial key={grass ? 'tex' : 'flat'} color={grass ? '#ffffff' : '#7cc26b'} map={grass ?? undefined} />
    </mesh>
  );
}

function Zones() {
  const j = useOptTexture('jail_zone'), h = useOptTexture('hospital_zone');
  return (
    <>
      <RoundedBox args={[3, 0.1, 3.4]} radius={0.04} position={[JAIL_POS[0], 0.05, JAIL_POS[1] + 1.7]} receiveShadow>
        <meshToonMaterial key={j ? 'tex' : 'flat'} color={j ? '#fff' : '#9aa0ad'} map={j ?? undefined} />
      </RoundedBox>
      <Html zIndexRange={[0, 0]} position={[JAIL_POS[0], 3.2, JAIL_POS[1] - 1.7]} center distanceFactor={14}><div className="zonelabel">🚔 監獄</div></Html>
      <RoundedBox args={[3, 0.1, 3.4]} radius={0.04} position={[HOSP_POS[0], 0.05, HOSP_POS[1] + 1.7]} receiveShadow>
        <meshToonMaterial key={h ? 'tex' : 'flat'} color={h ? '#fff' : '#d8eef2'} map={h ?? undefined} />
      </RoundedBox>
      <Html zIndexRange={[0, 0]} position={[HOSP_POS[0], 3.2, HOSP_POS[1] - 1.7]} center distanceFactor={14}><div className="zonelabel">🏥 醫院</div></Html>
    </>
  );
}

const camParam = (() => {
  const v = new URLSearchParams(location.search).get('cam')?.split(',').map(Number);
  return v && v.length >= 3 && v.every(Number.isFinite) ? { pos: v.slice(0, 3) as [number, number, number], target: (v.length >= 6 ? v.slice(3, 6) : [0, 0, 0]) as [number, number, number] } : null;
})();

export function Board3D({ state, fx, cfg }: { state: GameState; fx: TimedFx[]; cfg: Cfg }) {
  const owners = useMemo(() => Object.fromEntries(state.properties.filter(p => p.teamId).map(p => [p.tileId, state.teams.find(t => t.id === p.teamId)!])), [state.properties, state.teams]);
  return (
    <Canvas flat shadows camera={{ position: camParam?.pos ?? [0, 31, 19], fov: 45 }} dpr={[1, 1.75]}>
      {/* soft daytime sky, haze on the horizon, warm sun + sky/grass bounce light */}
      <color attach="background" args={['#bfe6ff']} />
      <fog attach="fog" args={['#cfeeff', 48, 95]} />
      <hemisphereLight args={['#dff3ff', '#8fcf72', 0.9]} />
      <directionalLight position={[12, 22, 10]} intensity={1.25} color="#fff4dc" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}
        shadow-camera-left={-32} shadow-camera-right={32} shadow-camera-top={26} shadow-camera-bottom={-26} />
      <Ground />
      <Zones />
      {cfg.board.map(t => <TileBase key={t.id} tile={t} owner={owners[t.id]} />)}
      <PropBoundary>
        <Suspense fallback={null}>
          <Decor />
          <TileProps cfg={cfg} state={state} />
          <Pieces state={state} fx={fx} />
        </Suspense>
      </PropBoundary>
      <Petals />
      <Butterflies count={7} />
      <Bursts fx={fx} state={state} logoZ={LOGO_Z} />
      <OrbitControls enablePan={false} maxPolarAngle={1.25} minDistance={12} maxDistance={52} target={camParam?.target ?? [0, 0, 0]} makeDefault />
    </Canvas>
  );
}
