import type { GameConfig, GameState, Sector } from './types';
import { SECTORS } from './types';
import { Rng } from './rng';

/** One random step: P*(1+mu+sigma*eps), eps clipped, floor at minRatio*open. */
export function fluctuate(state: GameState, cfg: GameConfig, rng: Rng) {
  for (const sec of SECTORS) {
    const c = cfg.stock.sectors[sec];
    const eps = Math.max(-cfg.stock.epsClip, Math.min(cfg.stock.epsClip, rng.gauss()));
    const p = state.stocks[sec].price;
    setPrice(state, cfg, sec, p * (1 + cfg.stock.mu + c.sigma * eps));
    state.stocks[sec].history.push(state.stocks[sec].price);
  }
}
export function setPrice(state: GameState, cfg: GameConfig, sec: Sector, price: number) {
  const min = cfg.stock.sectors[sec].open * cfg.stock.minRatio;
  state.stocks[sec].price = Math.round(Math.max(min, price) * 100) / 100;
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
