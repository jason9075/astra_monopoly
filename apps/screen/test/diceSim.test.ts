import { describe, it, expect } from 'vitest';
import { simulateThrow, topFace } from '../src/scene/diceSim';

describe('physical dice land on the server value', () => {
  it('top face always carries the requested number, and dice come to rest in the tray', () => {
    let rests = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const values = [1 + (seed % 6), 1 + ((seed * 7) % 6)];
      const centre: [number, number, number] = [(seed % 11) - 5, 0.02, (seed % 7) - 3];
      const { frames, labels } = simulateThrow(values, centre, seed * 2654435761);
      values.forEach((v, i) => {
        const last = frames[i][frames[i].length - 1];
        expect(labels[i][topFace(last.q)]).toBe(v);
        // opposite faces of the relabelled die still sum to 7, like a real die
        for (const [a, b] of [[0, 1], [2, 3], [4, 5]]) expect(labels[i][a] + labels[i][b]).toBe(7);
        expect(new Set(labels[i]).size).toBe(6);
        // stays near where it was thrown and sits on the floor
        expect(Math.abs(last.p.x - centre[0])).toBeLessThan(2.6);
        expect(Math.abs(last.p.z - centre[2])).toBeLessThan(2.6);
        if (last.p.y < centre[1] + 0.4) rests++;
      });
    }
    expect(rests).toBe(1000);
  });
  it('is deterministic for a seed (every screen shows the same throw)', () => {
    const a = simulateThrow([3, 5], [0, 0, 0], 42), b = simulateThrow([3, 5], [0, 0, 0], 42);
    expect(a.frames[0].at(-1)!.q.toArray()).toEqual(b.frames[0].at(-1)!.q.toArray());
    expect(a.labels).toEqual(b.labels);
  });
});
