// The board is a winding closed road through a Taipei park. 50 tiles sit at equal arc-length
// spacing along a centripetal Catmull-Rom loop through these control points (x, z), clockwise
// on screen (the top edge runs toward +x). Tuned offline: min bend radius ≈ 2.8, tile spacing
// ≈ 1.88, nearest approach between distant parts of the road ≈ 5.7 — tiles never crowd.
const CP: [number, number][] = [
  [-15.95, -3.85], [-13.89, -9.65], [-8.32, -10.85], [-2.83, -9.55], [2.48, -11.87], [8.8, -12.1],
  [14.63, -8.58], [16.28, -2.2], [13.88, 2.76], [12.56, 7.18], [9.25, 9.96], [3.92, 10.28],
  [-1.65, 11.99], [-8.25, 11.66], [-12.13, 7.88], [-12.89, 2.4],
];
export const TILE = 1.62;
export const N_TILES = 50;

function catmull(per = 60): [number, number][] {
  const out: [number, number][] = [];
  const n = CP.length;
  const tj = (ti: number, a: number[], b: number[]) => ti + Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
  for (let i = 0; i < n; i++) {
    const p0 = CP[(i - 1 + n) % n], p1 = CP[i], p2 = CP[(i + 1) % n], p3 = CP[(i + 2) % n];
    const t0 = 0, t1 = tj(t0, p0, p1), t2 = tj(t1, p1, p2), t3 = tj(t2, p2, p3);
    for (let k = 0; k < per; k++) {
      const t = t1 + ((t2 - t1) * k) / per;
      const lerp = (a: number[], b: number[], ta: number, tb: number) =>
        [0, 1].map(d => ((tb - t) / (tb - ta)) * a[d] + ((t - ta) / (tb - ta)) * b[d]);
      const A1 = lerp(p0, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3);
      const B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3);
      const C = lerp(B1, B2, t1, t2);
      out.push([C[0], C[1]]);
    }
  }
  return out;
}

/** Dense polyline of the road centre (closed; last point connects to the first). */
export const PATH: [number, number][] = catmull();
const cum: number[] = [0];
for (let i = 1; i <= PATH.length; i++) {
  const a = PATH[i - 1], b = PATH[i % PATH.length];
  cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
}
export const PATH_LENGTH = cum[cum.length - 1];

/** Point + unit tangent at arc length s. */
export function sampleAt(s: number): { p: [number, number]; t: [number, number] } {
  s = ((s % PATH_LENGTH) + PATH_LENGTH) % PATH_LENGTH;
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const a = PATH[lo], b = PATH[(lo + 1) % PATH.length];
  const f = (s - cum[lo]) / (cum[lo + 1] - cum[lo] || 1);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], t: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] };
}

export function insideLoop(x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = PATH.length - 1; i < PATH.length; j = i++) {
    const [xi, zi] = PATH[i], [xj, zj] = PATH[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function distToPath(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < PATH.length; i += 2) best = Math.min(best, Math.hypot(PATH[i][0] - x, PATH[i][1] - z));
  return best;
}

interface TileFrame { pos: [number, number]; tangent: [number, number]; normal: [number, number]; heading: number }
const FRAMES: TileFrame[] = Array.from({ length: N_TILES }, (_, i) => {
  const { p, t } = sampleAt((PATH_LENGTH * i) / N_TILES);
  let n: [number, number] = [t[1], -t[0]];
  if (insideLoop(p[0] + n[0] * 0.5, p[1] + n[1] * 0.5)) n = [-n[0], -n[1]]; // make it point outward
  // heading = rotation.y that turns a tile's local +x onto the road direction
  return { pos: p, tangent: t, normal: n, heading: Math.atan2(-t[1], t[0]) };
});
const wrap = (i: number) => ((i % N_TILES) + N_TILES) % N_TILES;
export const tilePos = (i: number): [number, number] => FRAMES[wrap(i)].pos;
/** Unit vector pointing away from the park (outside of the loop). */
export const tileNormal = (i: number): [number, number] => FRAMES[wrap(i)].normal;
export const tileHeading = (i: number): number => FRAMES[wrap(i)].heading;
/** rotation.y that makes a model's front (+z) face into the park. */
export const faceInward = (i: number): number => { const [ox, oz] = tileNormal(i); return Math.atan2(-ox, -oz); };

/** Road frame at a fractional tile index, so a pawn can walk the curve between two tiles. */
export function frameAt(f: number): { pos: [number, number]; tangent: [number, number]; normal: [number, number] } {
  if (Number.isInteger(f)) return FRAMES[wrap(f)];
  const { p, t } = sampleAt((PATH_LENGTH * f) / N_TILES);
  const [rx, rz] = tileNormal(Math.round(f));
  const s = t[1] * rx - t[0] * rz < 0 ? -1 : 1; // keep the normal on the same side as the tiles
  return { pos: p, tangent: t, normal: [s * t[1], -s * t[0]] };
}

// Jail and hospital live in the park, either side of the logo, clear of the side HUD panels.
export const JAIL_POS: [number, number] = [-8.6, -1.6];
export const HOSP_POS: [number, number] = [8.6, -1.6];
export const SECTOR_COLOR: Record<string, string> = { TECH: '#4c8dff', FIN: '#e0b030', SHIP: '#5e7f99', ENERGY: '#34b56f', TOUR: '#ff8a4c' };
export const SECTOR_NAME: Record<string, string> = { TECH: '💻 科技', FIN: '🏦 金融', SHIP: '🚢 航運', ENERGY: '⚡ 能源', TOUR: '🍜 觀光餐飲' };
