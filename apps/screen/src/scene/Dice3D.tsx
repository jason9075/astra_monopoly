import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { TimedFx } from '../net';
import { SIZE, STEP, simulateThrow, type Flight } from './diceSim';
export const DICE_SHOW_MS = 4200; // dice stay on the field a little after the piece starts moving

// ---- pip textures (one per value), drawn once on canvases
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};
const faceMats: Record<number, THREE.Material> = {};
function faceMaterial(v: number) {
  if (faceMats[v]) return faceMats[v];
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fffaf0'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#e8dcc6'; g.lineWidth = 10; g.strokeRect(5, 5, 118, 118);
  g.fillStyle = v === 1 ? '#e5484d' : '#3b2f5e'; // red one-pip, like a real die
  for (const [x, y] of PIPS[v]) { g.beginPath(); g.arc(30 + x * 34, 30 + y * 34, v === 1 ? 17 : 11, 0, Math.PI * 2); g.fill(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return (faceMats[v] = new THREE.MeshToonMaterial({ map: tex }));
}
const boxGeo = new THREE.BoxGeometry(SIZE, SIZE, SIZE);

function Die({ frames, labels, start }: { frames: Flight['frames'][number]; labels: number[]; start: number }) {
  const ref = useRef<THREE.Mesh>(null!);
  const mats = useMemo(() => labels.map(faceMaterial), [labels]);
  useFrame(() => {
    const i = Math.min(frames.length - 1, Math.max(0, Math.floor(((Date.now() - start) / 1000) / STEP)));
    ref.current.position.copy(frames[i].p);
    ref.current.quaternion.copy(frames[i].q);
  });
  return <mesh ref={ref} geometry={boxGeo} material={mats} castShadow />;
}

/** Plays the latest fx:dice as a physical throw onto the board near `centre`. */
export function Dice3D({ fx, centreFor }: { fx: TimedFx[]; centreFor: (teamId: string, from: number) => [number, number, number] }) {
  const roll = [...fx].reverse().find(f => f.type === 'fx:dice');
  const move = roll && [...fx].reverse().find(f => f.type === 'fx:move' && f.team === roll.team && Math.abs(f.t0 - roll.t0) < 1000);
  const from = move ? move.from : 0;
  const flight = useMemo(() => {
    if (!roll) return null;
    const seed = [...String(roll.team)].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) ^ (from * 9973) ^ (roll.dice.join('').length * 131 + roll.dice[0] * 17 + (roll.dice[1] ?? 0));
    const centre = centreFor(roll.team, from);
    return { centre, ...simulateThrow(roll.dice, centre, seed) };
    // roll.t0 identifies the throw
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roll?.t0]);
  if (!roll || !flight || Date.now() - roll.t0 > DICE_SHOW_MS) return null;
  const settled = Date.now() - roll.t0 > Math.max(...flight.frames.map(f => f.length)) * STEP * 1000;
  const sum = (roll.dice as number[]).reduce((a, b) => a + b, 0);
  return (
    <group>
      {flight.frames.map((f, i) => <Die key={`${roll.t0}-${i}`} frames={f} labels={flight.labels[i]} start={roll.t0} />)}
      {settled && (
        <Html position={[flight.centre[0], flight.centre[1] + 1.4, flight.centre[2]]} center distanceFactor={10} zIndexRange={[5, 5]} style={{ pointerEvents: 'none' }}>
          <div className="dicesum">{sum} 點!</div>
        </Html>
      )}
    </group>
  );
}

/** Where the dice for this roll land: on the park side of the team's tile. */
export function diceCentre(onTile: (i: number, out: number, along?: number) => [number, number, number], from: number): [number, number, number] {
  const p = onTile(from, -2.6);
  return [p[0], 0.02, p[2]];
}
