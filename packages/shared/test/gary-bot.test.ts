import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { GARY_MEMORY_START, GARY_STRATEGIES, garyAction, garyDecision, initState, isGaryStrategy, netWorth, reduce, Rng } from '../src';
import type { Action, Config, GameState, GaryMemory, GaryStrategyId } from '../src';

const rd = (f: string) => JSON.parse(readFileSync(new URL(`../../../config/${f}`, import.meta.url), 'utf8'));
const cfg: Config = { game: rd('game.json'), board: rd('board.json'), cards: rd('cards.json'), players: rd('players.json'), characters: rd('characters.json') };

function started(): GameState {
  let s = initState(cfg, 1);
  for (const a of [{ type: 'host:start' }, { type: 'host:drawTeams' }, { type: 'anim:done', step: 0, phase: 'TEAM_DRAW' }] as Action[]) s = reduce(s, a, cfg).state;
  return s;
}
const boss = (s: GameState) => Object.values(s.players).find(p => p.role === 'boss')!;

/** Run a strategy for `n` ready steps, applying each order through the reducer like the bot does. */
function play(id: GaryStrategyId, n: number) {
  let s = started(), mem: GaryMemory = GARY_MEMORY_START;
  const rng = new Rng(7), orders = [];
  for (let i = 0; i < n; i++) {
    s = { ...s, step: i + 1, boss: { ...s.boss, nextTradeStep: 0 } };
    const [o, next] = garyDecision(id, s, cfg.game, mem, true, rng);
    mem = next;
    if (!o) { orders.push(null); continue; }
    orders.push(o);
    const r = reduce(s, garyAction(o, boss(s).id), cfg);
    expect(r.error, JSON.stringify(o)).toBeUndefined();
    s = r.state;
  }
  return { s, orders };
}

describe('scripted Gary (test bot)', () => {
  it('lists every strategy once and validates ids', () => {
    expect(new Set(GARY_STRATEGIES.map(x => x.id)).size).toBe(GARY_STRATEGIES.length);
    expect(isGaryStrategy('pump')).toBe(true);
    expect(isGaryStrategy('nope')).toBe(false);
  });

  it('idle and random never order anything', () => {
    for (const id of ['idle', 'random'] as const) expect(play(id, 12).orders.every(o => o === null)).toBe(true);
  });

  it('pump goes long twice, sits two steps, then closes the whole position', () => {
    const { s, orders } = play('pump', 8);
    const kinds = orders.map(o => (o?.kind === 'open' ? o.side : o?.kind ?? null));
    expect(kinds.slice(0, 4)).toEqual(['long', 'long', null, null]);
    expect(kinds.slice(4)).toContain('close');
    const sec = (orders[0] as any).sector;
    expect(orders.filter(o => o && o.kind !== 'gift').every(o => (o as any).sector === sec)).toBe(true);
    expect(boss(s).shares[sec as keyof typeof s.stocks]).toBe(0);
  });

  it('short opens three shorts and closes back to flat', () => {
    const { s, orders } = play('short', 20);
    expect(orders.slice(0, 3).map(o => (o as any)?.side)).toEqual(['short', 'short', 'short']);
    expect(orders.slice(3).some(o => o?.kind === 'close')).toBe(true);
    const sec = (orders[0] as any).sector;
    expect(boss(s).shares[sec as keyof typeof s.stocks]).toBe(0);
  });

  it('santa gives 2,000 to the poorest employee every 6 steps', () => {
    let s = started();
    s = { ...s, step: 6 };
    const [o] = garyDecision('santa', s, cfg.game, GARY_MEMORY_START, false, new Rng(1));
    const staff = Object.values(s.players).filter(p => p.role === 'staff' && p.teamId);
    const min = Math.min(...staff.map(p => netWorth(s, p)));
    expect(o).toMatchObject({ kind: 'gift', amount: 2000 });
    expect(netWorth(s, s.players[(o as any).to])).toBe(min);
    expect(garyDecision('santa', { ...s, step: 7 }, cfg.game, GARY_MEMORY_START, false, new Rng(1))[0]).toBeNull();
  });

  it('trading styles wait out the cooldown', () => {
    const s = { ...started(), step: 1 };
    for (const id of ['pump', 'stealth', 'short', 'guard', 'chaos'] as const)
      expect(garyDecision(id, s, cfg.game, GARY_MEMORY_START, false, new Rng(1))[0], id).toBeNull();
  });
});
