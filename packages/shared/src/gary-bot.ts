import type { Action, BossSide, GameConfig, GameState, Sector } from './types';
import { SECTORS } from './types';
import type { Rng } from './rng';
import { crowdHoldings, netWorth } from './engine';

/**
 * Scripted Gary for the test page's bot, so a tester can sit in an employee's seat and feel how a
 * given boss style plays out. `random` is the bot's original free-form whale (handled in autoplay).
 */
export type GaryStrategyId = 'random' | 'idle' | 'santa' | 'pump' | 'stealth' | 'short' | 'guard' | 'chaos' | 'showman';

export const GARY_STRATEGIES: { id: GaryStrategyId; label: string; hint: string }[] = [
  { id: 'random', label: '隨機', hint: '原本的 bot:挑一類股連續拉抬或放空幾次,偶爾施捨' },
  { id: 'idle', label: '佛系', hint: '完全不出手' },
  { id: 'santa', label: '散財童子', hint: '不炒股,每 6 回合施捨 2,000 給最窮的員工' },
  { id: 'pump', label: '割韭菜', hint: '9k 連做多 2 次(跳傳聞)拉抬員工最少持有的類股,等 2 次冷卻後分批平倉' },
  { id: 'stealth', label: '潛水', hint: '同割韭菜但每筆 7.5k,不跳傳聞,連買 3 次' },
  { id: 'short', label: '放空砸盤', hint: '對員工持股最多的類股 9k 做空 3 次,再分批平倉' },
  { id: 'guard', label: '護盤', hint: '每次冷卻結束就 9k 做多員工持股最多的類股,從不平倉' },
  { id: 'chaos', label: '亂槍打鳥', hint: '每次冷卻結束隨機 9k 做多 / 做空,或把手上部位平倉' },
  { id: 'showman', label: '表演型', hint: '割韭菜(只等 1 次冷卻)+ 每 9 回合施捨 1,500 給最窮的員工' },
];

export const isGaryStrategy = (v: unknown): v is GaryStrategyId => GARY_STRATEGIES.some(x => x.id === v);

export type GaryOrder =
  | { kind: 'open'; sector: Sector; side: BossSide; amount: number }
  | { kind: 'close'; sector: Sector; fraction: number }
  | { kind: 'gift'; to: string; amount: number };

/** The reducer action for a bot order. */
export function garyAction(o: GaryOrder, playerId: string): Action {
  switch (o.kind) {
    case 'open': return { type: 'boss:open', playerId, sector: o.sector, side: o.side, amount: Math.round(o.amount) };
    case 'close': return { type: 'boss:close', playerId, sector: o.sector, fraction: o.fraction };
    case 'gift': return { type: 'boss:gift', playerId, to: o.to, amount: o.amount };
  }
}

/** Share of a position that `size` GF closes at today's price (the engine caps it at maxTrade too). */
const chunk = (s: GameState, sec: Sector, held: number, size: number) =>
  Math.min(1, size / (Math.abs(held) * s.stocks[sec].price));

/** A multi-step plan (build a position, sit, unwind it); `n` counts steps in the current phase. */
export interface GaryMemory { phase: 'build' | 'hold' | 'unwind'; n: number; sector: Sector | null }
export const GARY_MEMORY_START: GaryMemory = { phase: 'build', n: 0, sector: null };

const MAX = 9000;
const staff = (s: GameState) => Object.values(s.players).filter(p => p.role === 'staff' && p.teamId);
const poorest = (s: GameState) => staff(s).sort((a, b) => netWorth(s, a) - netWorth(s, b))[0];
const bossOf = (s: GameState) => Object.values(s.players).find(p => p.role === 'boss');
/** Sectors by how much (GF) employees and their family hold, most first. */
const byCrowd = (s: GameState) => {
  const c = crowdHoldings(s);
  return [...SECTORS].sort((a, b) => c[b].shares * s.stocks[b].price - c[a].shares * s.stocks[a].price);
};

/** Go long `buys` times with `size` in the sector the crowd holds least, sit `hold` steps, then close in `size` chunks. */
function pumpDump(s: GameState, mem: GaryMemory, size: number, buys: number, hold: number): [GaryOrder | null, GaryMemory] {
  if (mem.phase === 'build') {
    const sector = mem.sector ?? byCrowd(s)[SECTORS.length - 1];
    const n = mem.n + 1;
    return [{ kind: 'open', sector, side: 'long', amount: size }, n >= buys ? { phase: 'hold', n: 0, sector } : { ...mem, n, sector }];
  }
  if (mem.phase === 'hold') return [null, mem.n + 1 >= hold ? { ...mem, phase: 'unwind', n: 0 } : { ...mem, n: mem.n + 1 }];
  const sec = mem.sector!;
  const held = bossOf(s)?.shares[sec] ?? 0;
  if (held <= 0) return [null, GARY_MEMORY_START];
  return [{ kind: 'close', sector: sec, fraction: chunk(s, sec, held, size) }, mem];
}

/** Short the crowd's biggest holding 3 times, then close it in MAX chunks. */
function shortAttack(s: GameState, mem: GaryMemory): [GaryOrder | null, GaryMemory] {
  if (mem.phase === 'build') {
    const sector = mem.sector ?? byCrowd(s)[0];
    const n = mem.n + 1;
    return [{ kind: 'open', sector, side: 'short', amount: MAX }, n >= 3 ? { phase: 'unwind', n: 0, sector } : { ...mem, n, sector }];
  }
  const sec = mem.sector!;
  const held = bossOf(s)?.shares[sec] ?? 0;
  if (held >= 0) return [null, GARY_MEMORY_START];
  return [{ kind: 'close', sector: sec, fraction: chunk(s, sec, held, MAX) }, mem];
}

/**
 * What a scripted Gary does at the start of a team turn. Call once per step (plans count steps);
 * `ready` = his trade cooldown is over. Returns the order (or null) and the plan to keep.
 */
export function garyDecision(
  id: GaryStrategyId, s: GameState, g: GameConfig, mem: GaryMemory, ready: boolean, rng: Rng,
): [GaryOrder | null, GaryMemory] {
  const gift = (every: number, amount: number): GaryOrder | null => {
    const p = s.step > 0 && s.step % every === 0 ? poorest(s) : undefined;
    return p ? { kind: 'gift', to: p.id, amount } : null;
  };
  switch (id) {
    case 'random': case 'idle': return [null, mem];
    case 'santa': return [gift(6, 2000), mem];
    case 'pump': return ready ? pumpDump(s, mem, MAX, 2, 2) : [null, mem];
    case 'stealth': return ready ? pumpDump(s, mem, 7500, 3, 2) : [null, mem];
    case 'short': return ready ? shortAttack(s, mem) : [null, mem];
    case 'guard': {
      if (!ready) return [null, mem];
      // the crowd's favourite, unless Gary is short there (a guard never covers)
      const sector = byCrowd(s).find(x => (bossOf(s)?.shares[x] ?? 0) >= 0);
      return [sector ? { kind: 'open', sector, side: 'long', amount: MAX } : null, mem];
    }
    case 'chaos': {
      if (!ready) return [null, mem];
      const sector = SECTORS[rng.int(SECTORS.length)];
      const held = bossOf(s)?.shares[sector] ?? 0;
      if (held && rng.next() < 0.5) return [{ kind: 'close', sector, fraction: 1 }, mem];
      const side: BossSide = held > 0 ? 'long' : held < 0 ? 'short' : rng.next() < 0.5 ? 'long' : 'short';
      return [{ kind: 'open', sector, side, amount: MAX }, mem];
    }
    case 'showman': {
      const [o, next] = ready ? pumpDump(s, mem, MAX, 2, 1) : [null, mem];
      return [o ?? gift(9, 1500), next];
    }
  }
}
