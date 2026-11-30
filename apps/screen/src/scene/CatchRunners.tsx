import { Suspense, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type * as THREE from 'three';
import { BASKET_SPEED, catchPoints, recentCatches, type CatchDrop, type GameState } from '@astra/shared';
import { Prop, PropBoundary, pawnOf } from './Prop';
import { findRig, poseWalk, type Rig } from './walk';

const ZOOM = 95;
const NEUTRAL = '#8a8fa3';

export function CatchRunners({ state }: { state: GameState }) {
  return (
    <Canvas orthographic flat camera={{ position: [0, 0, 20], zoom: ZOOM }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <hemisphereLight args={['#ffffff', '#d8cfa8', 1.6]} />
      <directionalLight position={[3, 5, 8]} intensity={1.3} />
      <Lineup state={state} />
    </Canvas>
  );
}

function Lineup({ state }: { state: GameState }) {
  const { size, viewport } = useThree();
  const m = state.minigame!;
  // Same horizontal inset as the falling drops, so edge catches keep the whole pawn in view.
  const inset = Math.min(size.width * 0.07, 48);
  const track = size.width - 2 * inset;
  const runners = m.participants.map((id, row) => ({
    id, row, px: inset + (m.data.baskets[id] ?? 0.5) * track,
  })).sort((a, b) => a.px - b.px);
  const spacing = Math.min(110, size.width / Math.max(runners.length, 1));
  // Keep adjacent nameplates readable when players converge. Average the space needed on each side.
  const right: number[] = [];
  for (let i = runners.length - 1; i >= 0; i--) {
    right[i] = Math.min(runners[i].px, i + 1 < runners.length ? right[i + 1] - spacing : size.width - spacing / 2);
  }
  let left = -spacing / 2;
  return <>{runners.map(({ id, row, px }, i) => {
    left = Math.max(px, left + spacing);
    const labelPx = Math.max((i + 0.5) * spacing, Math.min(size.width - (runners.length - i - 0.5) * spacing, (left + right[i]) / 2));
    const player = state.players[id];
    return <Runner key={id} id={id} model={player?.model} row={row} x={(px - size.width / 2) / ZOOM}
      trackWidth={track / ZOOM} floor={-viewport.height / 2 + 0.60} labelOffset={(labelPx - px) / ZOOM}
      color={state.teams.find(t => t.id === player?.teamId)?.color ?? NEUTRAL} labelWidth={spacing - 4}
      name={player?.name ?? id} score={Math.max(0, m.data.scores[id] ?? 0)} catches={recentCatches(m, id)} />;
  })}</>;
}

interface RunnerProps {
  id: string; model?: string; row: number; x: number; trackWidth: number; floor: number;
  color: string; labelOffset: number; labelWidth: number; name: string; score: number; catches: CatchDrop[];
}
function Runner({ id, model, row, x, trackWidth, floor, color, labelOffset, labelWidth, name, score, catches }: RunnerProps) {
  const root = useRef<THREE.Group>(null!);
  const initialX = useRef(x);
  const body = useRef<THREE.Group>(null!);
  const rig = useRef<Rig | null>(null);
  const run = useRef({ phase: 0, amount: 0 });
  useFrame((_, dt) => {
    const dx = x - root.current.position.x;
    const step = Math.sign(dx) * Math.min(Math.abs(dx), BASKET_SPEED * trackWidth * dt);
    root.current.position.x += step;
    const moving = Math.abs(step) > 0.0001;
    const r = run.current;
    r.amount += ((moving ? 1 : 0) - r.amount) * (1 - Math.exp(-16 * dt));
    r.phase += dt * 14 * r.amount; // stride cadence matched to BASKET_SPEED
    rig.current ??= findRig(body.current);
    if (rig.current) poseWalk(rig.current, r.phase, 1.45 * r.amount);
    body.current.position.y = Math.abs(Math.cos(r.phase)) * 0.14 * r.amount;
    const facing = moving ? Math.sign(step) * Math.PI / 2 : 0;
    body.current.rotation.y += (facing - body.current.rotation.y) * (1 - Math.exp(-16 * dt));
    body.current.rotation.x = 0.18 * Math.cos(body.current.rotation.y) * r.amount;
    body.current.rotation.z = -0.18 * Math.sin(body.current.rotation.y) * r.amount;
  });
  return (
    <group ref={root} position={[initialX.current, floor, row * 0.02]}>
      <mesh scale={[0.37, 0.055, 1]} position={[0, 0, -0.01]}>
        <circleGeometry args={[1, 28]} /><meshBasicMaterial color="#513e2d" transparent opacity={0.24} depthWrite={false} />
      </mesh>
      <group ref={body}><PropBoundary><Suspense fallback={null}><Prop {...pawnOf(id, color, model)} shadow={false} /></Suspense></PropBoundary></group>
      <Html position={[labelOffset, -0.26, 0]} center zIndexRange={[3, 3]} style={{ pointerEvents: 'none' }}>
        <div className="catch-name" style={{ borderColor: color, width: labelWidth }}>
          <span>{name}</span><b>{score}</b>
          <div className="catch-hits">{catches.map(drop => (
            <strong key={drop.id} className={drop.bomb ? 'hit-bomb' : drop.bill ? 'hit-bill' : 'hit-coin'}>
              {drop.bomb ? '💣' : drop.bill ? '鈔票' : '金幣'} {drop.bomb ? '−2' : '+' + catchPoints(drop)}
            </strong>
          ))}</div>
        </div>
      </Html>
    </group>
  );
}
