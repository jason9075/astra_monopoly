import { Suspense, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type * as THREE from 'three';
import type { GameState } from '@astra/shared';
import { Prop, PropBoundary, pawnOf } from './Prop';
import { findRig, poseWalk, type Rig } from './walk';

const ZOOM = 95; // px per world unit: a pawn stands ~110 px tall in the 480 px field
const NEUTRAL = '#8a8fa3'; // shirt for participants without a team (family)

/**
 * The catch minigame's baskets as the players' own 3D pawns: each walks (rig + turn toward the
 * direction of travel) to the x its phone reports, then turns back to face the audience.
 * Laid over the `.field` box; coins are still DOM so their timing stays exactly the engine's.
 */
export function CatchRunners({ state }: { state: GameState }) {
  const m = state.minigame!;
  const d = m.data as { baskets: Record<string, number>; scores: Record<string, number> };
  const colorOf = (id: string) => state.teams.find(t => t.id === state.players[id]?.teamId)?.color ?? NEUTRAL;
  return (
    <Canvas orthographic flat camera={{ position: [0, 0, 10], zoom: ZOOM }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <hemisphereLight args={['#ffffff', '#d8cfa8', 1.6]} />
      <directionalLight position={[3, 5, 8]} intensity={1.3} />
      <PropBoundary>
        <Suspense fallback={null}>
          {m.participants.map((id, i) => (
            <Runner key={id} id={id} model={state.players[id]?.model} row={i} x={d.baskets[id] ?? 0.5} color={colorOf(id)}
              label={`${state.players[id]?.name ?? id} ${Math.max(0, d.scores[id] ?? 0)}`} />
          ))}
        </Suspense>
      </PropBoundary>
    </Canvas>
  );
}

function Runner({ id, model, row, x, color, label }: { id: string; model?: string; row: number; x: number; color: string; label: string }) {
  const { viewport } = useThree();
  const g = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const rig = useRef<Rig | null>(null);
  const walk = useRef({ phase: 0, amt: 0 });
  const floor = -viewport.height / 2 + 0.08;
  useFrame((_, dt) => {
    const target = (x - 0.5) * viewport.width;
    const dx = target - g.current.position.x;
    g.current.position.x += dx * (1 - Math.pow(1e-4, dt));
    const moving = Math.abs(dx) > 0.04;
    const w = walk.current;
    w.amt += ((moving ? 1 : 0) - w.amt) * (1 - Math.pow(0.002, dt));
    w.phase += dt * 13 * w.amt;
    rig.current ??= findRig(body.current);
    if (rig.current) poseWalk(rig.current, w.phase, w.amt);
    g.current.position.y = floor + Math.abs(Math.sin(w.phase)) * 0.12 * w.amt;
    // side-on while running (front +z turned toward ±x), facing the audience once stopped
    const want = moving ? Math.sign(dx) * Math.PI / 2 : 0;
    body.current.rotation.y += (want - body.current.rotation.y) * (1 - Math.pow(1e-4, dt));
    body.current.rotation.z = Math.sin(w.phase) * 0.15 * w.amt;
  });
  return (
    // later participants a touch nearer the camera so overlapping pawns sort predictably
    <group ref={g} position={[(x - 0.5) * viewport.width, floor, row * 0.5]}>
      <group ref={body}><Prop {...pawnOf(id, color, model)} shadow={false} /></group>
      <Html position={[0, 1.55 + row * 0.3, 0]} center zIndexRange={[1, 1]} style={{ pointerEvents: 'none' }}>
        <div className="bk static" style={{ borderColor: color }}>{label}</div>
      </Html>
    </group>
  );
}
