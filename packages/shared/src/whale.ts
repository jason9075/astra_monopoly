import type { GameState, Sector, WhaleConfig, WhaleState } from './types';
import { SECTORS } from './types';

/**
 * The hidden whale: one celebrity secretly picked at the start runs a pump-and-dump with a separate
 * chip pool (never on the celebrity's own Player, so the wealth table can't give them away).
 *
 *   accumulate — quiet daily buys in the sector the crowd holds least, below the rumor threshold
 *   pump       — one big buy that moves the price and sets off the 傳聞主力 flash
 *   hold       — waits for profit, for the crowd to pile in, or for time to run out, then dumps it all
 */
export type WhaleOrderKind = 'accumulate' | 'pump' | 'dump';
export interface WhaleOrder { kind: WhaleOrderKind; sector: Sector; side: 'buy' | 'sell'; amount: number }
/** Crowd (staff + family) holdings per sector, as from crowdHoldings(). */
export type Crowd = Record<Sector, { shares: number; people: number }>;

/** Extra people holding the target since the pump that count as "the crowd took the bait". */
const BAIT_PEOPLE = 3;

/** The sector the crowd holds least by value, preferring ones not already well above the open. */
export function whaleTarget(s: GameState, crowd: Crowd, opens: Record<Sector, number>): Sector {
  const ratio = (x: Sector) => s.stocks[x].price / opens[x];
  const value = (x: Sector) => crowd[x].shares * s.stocks[x].price;
  const pool = SECTORS.filter(x => ratio(x) <= 1.1);
  return [...(pool.length ? pool : SECTORS)].sort((a, b) => value(a) - value(b) || ratio(a) - ratio(b))[0];
}

/** What the whale does now (null = sit still). At most one order per day. */
export function whaleDecision(
  s: GameState, w: WhaleState, wc: WhaleConfig, crowd: Crowd, opens: Record<Sector, number>,
): WhaleOrder | null {
  if (w.lastTradeRound >= s.round) return null;
  if (w.phase === 'accumulate') {
    const sector = w.target ?? whaleTarget(s, crowd, opens);
    return w.buys < wc.accumulateDays
      ? { kind: 'accumulate', sector, side: 'buy', amount: wc.accumulateAmount }
      : { kind: 'pump', sector, side: 'buy', amount: wc.pumpAmount };
  }
  const sector = w.target;
  if (!sector || w.shares[sector] <= 0) return null;
  const price = s.stocks[sector].price;
  const avg = w.cost / w.shares[sector];
  const profit = price >= avg * (1 + wc.takeProfit);
  const bait = crowd[sector].people >= w.peopleAtPump + BAIT_PEOPLE;
  const stale = s.round - w.pumpRound >= wc.holdDays;
  return profit || bait || stale
    ? { kind: 'dump', sector, side: 'sell', amount: Math.round(w.shares[sector] * price) }
    : null;
}

/** Net worth of the whale's own pool: chips + holdings at market. */
export const whaleNet = (s: GameState, w: WhaleState): number =>
  w.chips + SECTORS.reduce((a, x) => a + w.shares[x] * s.stocks[x].price, 0);
