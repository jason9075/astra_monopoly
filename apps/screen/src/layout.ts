// 50 tiles on a 14x13 rectangle ring (2*(14+13)-4 = 50), clockwise from the top-left corner.
export const W = 14, H = 13, TILE = 1.7;
export function tilePos(i: number): [number, number] {
  const n = 2 * (W + H) - 4;
  i = ((i % n) + n) % n;
  let cx: number, cz: number;
  if (i < W) { cx = i; cz = 0; }
  else if (i < W + H - 1) { cx = W - 1; cz = i - (W - 1); }
  else if (i < 2 * W + H - 2) { cx = W - 1 - (i - (W + H - 2)); cz = H - 1; }
  else { cx = 0; cz = H - 1 - (i - (2 * W + H - 3)); }
  return [(cx - (W - 1) / 2) * TILE, (cz - (H - 1) / 2) * TILE];
}
export const JAIL_POS: [number, number] = [-(W / 2 + 2.6) * TILE + 0.5, -(H / 2 - 2) * TILE];
export const HOSP_POS: [number, number] = [(W / 2 + 2.6) * TILE - 0.5, -(H / 2 - 2) * TILE];
export const SECTOR_COLOR: Record<string, string> = { TECH: '#4c8dff', FIN: '#e0b030', SHIP: '#5e7f99', BIO: '#4cc38a', TOUR: '#ff8a4c' };
export const SECTOR_NAME: Record<string, string> = { TECH: '科技', FIN: '金融', SHIP: '航運', BIO: '生技', TOUR: '觀光餐飲' };
