import type { CharacterConfig, GameState, Player, Sector } from './types';
import { SECTORS } from './types';
import type { Rng } from './rng';

/**
 * AI trading for family characters nobody has claimed. One decision per character per step
 * (with probability `activity`); each personality reads the market differently.
 * Returns a share quantity (+ buy / − sell) or null to sit still.
 */
export interface FamilyOrder { sector: Sector; qty: number }

const ratio = (s: GameState, sec: Sector, open: number) => s.stocks[sec].price / open;
/** today's move so far (prices update once a day), from the daily candle */
const lastMove = (s: GameState, sec: Sector) => {
  const cs = s.stocks[sec].candles;
  const today = cs?.[cs.length - 1];
  if (today) return today.c / today.o - 1;
  const h = s.stocks[sec].history;
  return h.length > 1 ? h[h.length - 1] / h[h.length - 2] - 1 : 0;
};
const buyQty = (p: Player, s: GameState, sec: Sector, frac: number) => Math.floor((Math.max(0, p.cash) * frac) / s.stocks[sec].price);
const held = (p: Player) => SECTORS.filter(x => p.shares[x] > 0);

export function familyDecision(s: GameState, p: Player, ch: CharacterConfig, opens: Record<Sector, number>, rng: Rng): FamilyOrder | null {
  if (rng.next() >= ch.activity) return null;
  const fav = ch.favorite.length ? ch.favorite : SECTORS;
  const pick = <T,>(xs: T[]) => xs[rng.int(xs.length)];
  const buy = (sector: Sector, frac: number): FamilyOrder | null => { const q = buyQty(p, s, sector, frac); return q > 0 ? { sector, qty: q } : null; };
  const sell = (sector: Sector, frac: number): FamilyOrder | null => { const q = Math.ceil(p.shares[sector] * frac); return q > 0 ? { sector, qty: -q } : null; };
  const mine = held(p);

  switch (ch.style) {
    case 'value': { // cheap vs. the opening price → buy; well above → take profit
      const rich = mine.find(x => ratio(s, x, opens[x]) > 1.25);
      if (rich) return sell(rich, 0.5);
      const cheapest = [...SECTORS].sort((a, b) => ratio(s, a, opens[a]) - ratio(s, b, opens[b]))[0];
      return ratio(s, cheapest, opens[cheapest]) < 0.95 ? buy(cheapest, 0.25) : null;
    }
    case 'meme': // big all-in swings on a favourite, and sometimes dumps a whole position
      if (mine.length && rng.next() < 0.4) return sell(pick(mine), 1);
      return buy(pick(fav), 0.4);
    case 'tech': // keeps stacking the favourite, trims rarely
      if (mine.length && rng.next() < 0.1) return sell(pick(mine), 0.2);
      return buy(pick(fav), 0.15);
    case 'momentum': { // chase whatever just went up, cut what just fell
      const loser = mine.find(x => lastMove(s, x) < -0.01);
      if (loser) return sell(loser, 1);
      const best = [...SECTORS].sort((a, b) => lastMove(s, b) - lastMove(s, a))[0];
      return lastMove(s, best) > 0 ? buy(best, 0.2) : null;
    }
    case 'contrarian': { // buy the biggest drop, sell into the biggest rise
      const up = mine.find(x => lastMove(s, x) > 0.02);
      if (up) return sell(up, 0.5);
      const worst = [...SECTORS].sort((a, b) => lastMove(s, a) - lastMove(s, b))[0];
      return lastMove(s, worst) < 0 ? buy(worst, 0.2) : null;
    }
    case 'steady': { // small diversified buys, only sells a big winner
      const rich = mine.find(x => ratio(s, x, opens[x]) > 1.3);
      if (rich) return sell(rich, 0.3);
      return buy(pick(fav), 0.08);
    }
    case 'follower': { // copies the whale's latest move
      const last = s.boss.records[s.boss.records.length - 1];
      // no fresh whale move: tag along with a favourite now and then
      if (!last || last.round < s.round - 1) return rng.next() < 0.3 ? buy(pick(fav), 0.1) : null;
      return last.side === 'buy' ? buy(last.sector, 0.3) : sell(last.sector, 1);
    }
    case 'inverse': { // the 反指標: always a day late — piles into today's top gainer, panic-dumps whatever dipped
      const dipped = mine.find(x => lastMove(s, x) < 0);
      if (dipped) return sell(dipped, 1);
      const hot = [...SECTORS].sort((a, b) => lastMove(s, b) - lastMove(s, a))[0];
      return lastMove(s, hot) > 0.01 ? buy(hot, 0.4) : null;
    }
    case 'tariff': // loud and big: flip a favourite in or out
      if (mine.length && rng.next() < 0.5) return sell(pick(mine), 1);
      return buy(pick(fav), 0.35);
  }
  return null;
}
