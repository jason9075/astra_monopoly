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
  // whole-number prices (1 point = 1 GF): no decimals anywhere a player looks
  state.stocks[sec].price = Math.round(Math.max(min, price));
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

/** Mock pre-game daily candles ending at the opening price — pure decoration so the K-line has a
 *  past on day 1. Never feeds back into the game. A forward walk with a gentle trend, a couple of
 *  swings and some noise (vol floored so calm sectors still look alive), with opening gaps and
 *  wicks, then scaled so the last close lands exactly on the opening price. */
export function backstory(cfg: GameConfig, sec: Sector, rng: Rng, days = 24): Candle[] {
  const c = cfg.stock.sectors[sec];
  const vol = Math.max(c.sigma * 1.6, 0.014);          // daily body size
  const trend = (rng.next() - 0.35) * vol * 0.5;         // most sectors drift up into the event
  const swingA = vol * (1.2 + rng.next()), swingP = 7 + rng.next() * 6, phase = rng.next() * Math.PI * 2;
  const raw: { o: number; h: number; l: number; c: number }[] = [];
  let close = 1;
  for (let i = 0; i < days; i++) {
    const o = close * (1 + rng.gauss() * vol * 0.25);   // small overnight gap
    const swing = swingA * (Math.sin((i + 1) / swingP * 2 * Math.PI + phase) - Math.sin(i / swingP * 2 * Math.PI + phase));
    const cl = o * (1 + trend + swing + rng.gauss() * vol);
    const wick = () => Math.abs(rng.gauss()) * vol * 0.6;
    raw.push({ o, c: cl, h: Math.max(o, cl) * (1 + wick()), l: Math.min(o, cl) * (1 - wick()) });
    close = cl;
  }
  // keep the whole backstory within about ±35% of the opening price: squash the log path if it wandered off
  const lo = Math.min(...raw.map(x => x.l)), hi = Math.max(...raw.map(x => x.h));
  const squash = Math.min(1, Math.log(1.7) / Math.log(hi / lo));
  const map = (v: number) => Math.round(c.open * Math.pow(v / close, squash));
  return raw.map((x, i) => ({ d: i - days, o: map(x.o), h: map(x.h), l: map(x.l), c: map(x.c) }));
}
/** Percent change for display: one decimal, dropped when it is .0 (0% / 2% / 2.7%). */
export const fmtPct = (pct: number): string => `${Number(Math.abs(pct).toFixed(1))}%`;

/** Event-card shock, pct like -8 or +20 → s = pct/100. */
export function applyShock(state: GameState, cfg: GameConfig, sec: Sector, pct: number) {
  setPrice(state, cfg, sec, state.stocks[sec].price * (1 + pct / 100));
}
/** Boss impact: clip(V/L, ±max); buy positive, sell negative. */
export function bossImpact(v: number, side: 'buy' | 'sell', cfg: GameConfig): number {
  const x = (side === 'buy' ? v : -v) / cfg.boss.depth;
  return Math.max(-cfg.boss.maxImpact, Math.min(cfg.boss.maxImpact, x));
}
/**
 * Price impact of a crowd order (employees, AI celebrities): Gary's curve scaled by stock.crowdImpact,
 * so a pump draws chasers whose own buying lifts the price further (and their selling sinks it).
 */
export function crowdImpact(v: number, side: 'buy' | 'sell', cfg: GameConfig): number {
  return bossImpact(v, side, cfg) * (cfg.stock.crowdImpact ?? 0);
}
/** Average fill for `qty` shares (+ buy / − sell): the order eats half its own impact, so a quick
 *  buy-then-sell round trip loses a little instead of farming the move it caused. */
export function crowdFill(price: number, qty: number, cfg: GameConfig): number {
  return price * (1 + crowdImpact(price * Math.abs(qty), qty > 0 ? 'buy' : 'sell', cfg) / 2);
}
/** Most shares `cash` can buy at `price` including the order's own impact (engine charges round(fill * qty)). */
export function maxBuy(cash: number, price: number, cfg: GameConfig): number {
  if (cash <= 0 || price <= 0) return 0;
  const cost = (q: number) => Math.round(crowdFill(price, q, cfg) * q);
  let q = Math.floor(cash / price);
  while (q > 0 && cost(q) > cash) q--;
  while (cost(q + 1) <= cash) q++;
  return q;
}
export function pGood(k: number, cfg: GameConfig): number {
  return Math.min(cfg.weak.p0 + k * cfg.weak.delta, cfg.weak.pMax);
}
