import type { Candle, GameConfig, GameState, Sector } from './types';
import { SECTORS } from './types';
import { Rng } from './rng';

/** One random step: P*(1+mu+sigma*eps), eps clipped, floor at minRatio*open. */
export function fluctuate(state: GameState, cfg: GameConfig, rng: Rng) {
  for (const sec of SECTORS) {
    const c = cfg.stock.sectors[sec];
    const eps = Math.max(-cfg.stock.epsClip, Math.min(cfg.stock.epsClip, rng.gauss()));
    const p = state.stocks[sec].price * (1 + cfg.stock.mu + c.sigma * eps);
    // mean reversion toward the open: price = open * (p/open)^(1-r)
    const r = cfg.stock.reversion ?? 0;
    setPrice(state, cfg, sec, r > 0 ? c.open * Math.pow(p / c.open, 1 - r) : p);
    state.stocks[sec].history.push(state.stocks[sec].price);
  }
}
export function setPrice(state: GameState, cfg: GameConfig, sec: Sector, price: number) {
  const min = cfg.stock.sectors[sec].open * cfg.stock.minRatio;
  state.stocks[sec].price = Math.round(Math.max(min, price) * 100) / 100;
  updateCandle(state, sec);
}

/** Fold the current price into today's (round's) candle — catches card/boss spikes as wicks. */
export function updateCandle(state: GameState, sec: Sector) {
  const st = state.stocks[sec];
  const list = (st.candles ??= []);
  const p = st.price, d = state.round;
  const last = list[list.length - 1];
  if (!last || last.d !== d) list.push({ d, o: last ? last.c : p, h: Math.max(p, last ? last.c : p), l: Math.min(p, last ? last.c : p), c: p });
  else { last.h = Math.max(last.h, p); last.l = Math.min(last.l, p); last.c = p; }
}

/** Plausible pre-game daily candles ending at the opening price (the market "existed" before day 1).
 *  Walks the same model backwards: three steps a day, with small wicks. */
export function backstory(cfg: GameConfig, sec: Sector, rng: Rng, days = 20): Candle[] {
  const c = cfg.stock.sectors[sec];
  const min = c.open * cfg.stock.minRatio;
  const round2 = (x: number) => Math.round(x * 100) / 100;
  const out: Candle[] = [];
  let close = c.open;
  for (let d = -1; d >= -days; d--) {
    let p = close, hi = p, lo = p;
    for (let k = 0; k < 3; k++) {
      const eps = Math.max(-cfg.stock.epsClip, Math.min(cfg.stock.epsClip, rng.gauss()));
      p = Math.max(min, p / (1 + cfg.stock.mu + c.sigma * eps));
      hi = Math.max(hi, p); lo = Math.min(lo, p);
    }
    const wick = () => Math.abs(rng.gauss()) * c.sigma * 0.35;
    out.push({ d, o: round2(p), h: round2(hi * (1 + wick())), l: round2(Math.max(min, lo * (1 - wick()))), c: round2(close) });
    close = p;
  }
  return out.reverse();
}
/** Event-card shock, pct like -8 or +20 → s = pct/100. */
export function applyShock(state: GameState, cfg: GameConfig, sec: Sector, pct: number) {
  setPrice(state, cfg, sec, state.stocks[sec].price * (1 + pct / 100));
}
/** Boss impact: clip(V/L, ±max); buy positive, sell negative. */
export function bossImpact(v: number, side: 'buy' | 'sell', cfg: GameConfig): number {
  const x = (side === 'buy' ? v : -v) / cfg.boss.depth;
  return Math.max(-cfg.boss.maxImpact, Math.min(cfg.boss.maxImpact, x));
}
export function pGood(k: number, cfg: GameConfig): number {
  return Math.min(cfg.weak.p0 + k * cfg.weak.delta, cfg.weak.pMax);
}
