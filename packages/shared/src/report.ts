import { netWorth } from './engine';
import { SECTORS } from './types';
import type { GameState, Sector } from './types';

/** Stock P&L of one sector: `realized` from sells (average-cost basis), `unrealized` on what is still held. */
export interface SectorPnl { realized: number; unrealized: number }

/** One rent line per tile: what the player collected there and what they paid there. */
export interface RentLine { tile: number; collected: number; paid: number }

/**
 * Where one player's money came from, read back from the game log. Every field is a net GF amount;
 * `start` + every income field + `other` = `net`. Land bought or upgraded is not income: its price
 * stays in net worth as land (`landHeld`), so real estate earns only through rent.
 */
export interface IncomeReport {
  id: string;
  start: number;
  salary: number;
  stock: SectorPnl & { bySector: Record<Sector, SectorPnl> };
  rentIn: number;
  rentOut: number;
  rentByTile: RentLine[];
  card: number;
  minigame: number;
  gift: number;
  bonus: number;
  /** whatever the log can't account for (rounding, or a log from an older version) */
  other: number;
  /** purchase + upgrades of the land still owned (part of net, not of income) */
  landHeld: number;
  /** net − start */
  total: number;
  net: number;
}

/**
 * Builds one player's income breakdown from `s.log` at the current prices. Stock P&L replays the
 * player's trades with the same average-cost rule the engine keeps in `Player.cost`.
 */
export function incomeReport(s: GameState, id: string): IncomeReport {
  const p = s.players[id];
  const held = Object.fromEntries(SECTORS.map(x => [x, { qty: 0, cost: 0, realized: 0 }])) as
    Record<Sector, { qty: number; cost: number; realized: number }>;
  const rent = new Map<number, RentLine>();
  const rentAt = (tile: number) => rent.get(tile) ?? rent.set(tile, { tile, collected: 0, paid: 0 }).get(tile)!;
  let salary = 0, card = 0, minigame = 0, gift = 0;

  for (const e of s.log) {
    switch (e.kind) {
      case 'salary': if (e.to?.includes(id)) salary += e.amount; break;
      case 'rent':
        if (e.payers?.includes(id)) rentAt(e.tile).paid += e.share;
        if (e.gains?.[id]) rentAt(e.tile).collected += e.gains[id];
        break;
      case 'card': card += e.cash?.[id] ?? 0; break;
      case 'minigameResult': minigame += e.payouts?.[id] ?? 0; break;
      case 'gift': gift += e.got?.[id] ?? 0; break;
      case 'trade': {
        if (e.player !== id) break;
        const h = held[e.sector as Sector];
        // the engine charges Math.round(fill × |qty|) either way
        const value = Math.round(e.price * Math.abs(e.qty));
        if (e.qty > 0) { h.qty += e.qty; h.cost += value; break; }
        const basis = h.qty ? (h.cost * -e.qty) / h.qty : 0;
        h.realized += value - basis; h.cost -= basis; h.qty += e.qty;
        break;
      }
    }
  }

  const bySector = Object.fromEntries(SECTORS.map(x => [x, {
    realized: Math.round(held[x].realized),
    unrealized: Math.round(held[x].qty * s.stocks[x].price - held[x].cost),
  }])) as Record<Sector, SectorPnl>;
  const sum = (k: keyof SectorPnl) => SECTORS.reduce((a, x) => a + bySector[x][k], 0);
  // busiest tiles first, so a short list shows both the big earners and the big drains
  const rentByTile = [...rent.values()].sort((a, b) => b.collected + b.paid - (a.collected + a.paid));
  const rentIn = rentByTile.reduce((a, r) => a + r.collected, 0);
  const rentOut = rentByTile.reduce((a, r) => a + r.paid, 0);
  const bonus = s.result?.individual.find(i => i.id === id)?.bonus ?? 0;
  const net = Math.round(netWorth(s, p));
  const start = s.wealth?.[0]?.values[id] ?? net;
  const stock = { realized: sum('realized'), unrealized: sum('unrealized'), bySector };
  const total = net - start;
  const other = total - (salary + stock.realized + stock.unrealized + rentIn - rentOut + card + minigame + gift + bonus);
  const landHeld = s.properties.reduce((a, x) => a + (x.ownerId === id ? x.invested : 0), 0);
  return { id, start, salary, stock, rentIn, rentOut, rentByTile, card, minigame, gift, bonus, other, landHeld, total, net };
}
