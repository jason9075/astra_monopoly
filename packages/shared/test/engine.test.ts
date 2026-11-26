import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { initState, reduce, netWorth, pGood, bossImpact, Rng, SECTORS, ensureRep } from '../src';
import type { Action, Config, GameState } from '../src';

const rd = (f: string) => JSON.parse(readFileSync(new URL(`../../../config/${f}`, import.meta.url), 'utf8'));
const cfg: Config = { game: rd('game.json'), board: rd('board.json'), cards: rd('cards.json'), players: rd('players.json') };

function step(s: GameState, a: Action) {
  const r = reduce(s, a, cfg);
  return r;
}
function start(seed = 1) {
  let s = initState(cfg, seed);
  s = step(s, { type: 'host:start' }).state;
  s = step(s, { type: 'host:drawTeams' }).state;
  s = step(s, { type: 'anim:done', step: 0, phase: 'TEAM_DRAW' }).state;
  return s;
}

describe('config', () => {
  it('board matches spec', () => {
    expect(cfg.board).toHaveLength(50);
    const n = (t: string) => cfg.board.filter(x => x.type === t).length;
    expect([n('start'), n('land'), n('event'), n('game')]).toEqual([1, 25, 16, 8]);
    expect(cfg.cards.length).toBeGreaterThanOrEqual(40);
    expect(cfg.players).toHaveLength(16);
  });
});

describe('setup', () => {
  it('draws 3 teams of 5, boss unassigned', () => {
    const s = start();
    expect(s.phase).toBe('WAIT_ROLL');
    for (const t of s.teams) expect(Object.values(s.players).filter(p => p.teamId === t.id)).toHaveLength(5);
    expect(s.players.gary.teamId).toBeNull();
    expect(s.players.gary.cash).toBe(100000);
  });
});

describe('formulas', () => {
  it('weak balance', () => {
    expect(pGood(0, cfg.game)).toBeCloseTo(0.45);
    expect(pGood(1, cfg.game)).toBeCloseTo(0.6);
    expect(pGood(9, cfg.game)).toBeCloseTo(0.8);
  });
  it('boss impact', () => {
    expect(bossImpact(10000, 'buy', cfg.game)).toBeCloseTo(0.2);
    expect(bossImpact(100000, 'buy', cfg.game)).toBeCloseTo(0.3);
    expect(bossImpact(10000, 'sell', cfg.game)).toBeCloseTo(-0.2);
  });
});

describe('rent example from spec', () => {
  it('1200 rent, 1 held, 4 present: 300 each; owner 600, others 150', () => {
    let s = start(7);
    const t0 = s.teams[0], t1 = s.teams[1];
    const payers = Object.values(s.players).filter(p => p.teamId === t0.id);
    const recv = Object.values(s.players).filter(p => p.teamId === t1.id);
    payers[0].status = 'jail';
    const tile = cfg.board.find(t => t.type === 'land')!;
    const pr = s.properties.find(p => p.tileId === tile.id)!;
    pr.teamId = t1.id; pr.ownerId = recv[0].id; pr.level = 0;
    (tile as any).price = 4800; // 25% = 1200
    const next = tile.id;
    s.phase = 'MOVING'; s.rollerId = payers[1].id; s.pending = { kind: 'land', tileId: next };
    const before = Object.fromEntries(Object.values(s.players).map(p => [p.id, p.cash]));
    const r = step(s, { type: 'anim:done', step: s.step, phase: 'MOVING' });
    expect(r.error).toBeUndefined();
    for (const p of payers.slice(1)) expect(r.state.players[p.id].cash).toBe(before[p.id] - 300);
    expect(r.state.players[payers[0].id].cash).toBe(before[payers[0].id]);
    expect(r.state.players[recv[0].id].cash).toBe(before[recv[0].id] + 600);
    for (const p of recv.slice(1)) expect(r.state.players[p.id].cash).toBe(before[p.id] + 150);
  });
});

describe('trading rules', () => {
  it('jail blocks trade, debt blocks buy, sell ok', () => {
    let s = start();
    const p = Object.values(s.players).find(x => x.role === 'staff')!;
    expect(step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: 5 }).error).toBeUndefined();
    s.players[p.id].status = 'jail';
    expect(step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: 1 }).error).toBe('assets frozen');
    s.players[p.id].status = 'active'; s.players[p.id].cash = -10; s.players[p.id].shares.TECH = 3;
    expect(step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: 1 }).error).toBe('insufficient cash');
    expect(step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: -3 }).error).toBeUndefined();
    expect(step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: -4 }).error).toBe('not enough shares');
  });
  it('boss cooldown once per round, can gift without cooldown', () => {
    let s = start();
    let r = step(s, { type: 'boss:trade', playerId: 'gary', sector: 'TECH', amount: 5000, side: 'buy' });
    expect(r.error).toBeUndefined();
    expect(r.state.stocks.TECH.price).toBeGreaterThan(100);
    expect(r.fx.some(f => f.type === 'fx:rumor')).toBe(true);
    expect(step(r.state, { type: 'boss:trade', playerId: 'gary', sector: 'TECH', amount: 5000, side: 'buy' }).error).toBe('cooldown');
    expect(step(r.state, { type: 'boss:gift', playerId: 'gary', to: 'red', amount: 1000 }).error).toBeUndefined();
  });
});

describe('roll', () => {
  it('first press wins, others rejected', () => {
    const s = start();
    const team = s.teams[0];
    const mem = Object.values(s.players).filter(p => p.teamId === team.id);
    const r = step(s, { type: 'turn:roll', playerId: mem[0].id, step: s.step });
    expect(r.state.phase).toBe('MOVING');
    expect(step(r.state, { type: 'turn:roll', playerId: mem[1].id, step: s.step }).error).toBeDefined();
    const other = Object.values(s.players).find(p => p.teamId === s.teams[1].id)!;
    expect(step(s, { type: 'turn:roll', playerId: other.id, step: s.step }).error).toBe('not allowed to roll');
    expect(step(s, { type: 'turn:roll', playerId: mem[0].id, step: 99 }).error).toBe('stale');
  });
});

/** Drive a full game with random bot inputs. */
function playGame(seed: number, turns: number) {
  let s = start(seed);
  const brng = new Rng(seed * 31 + 1);
  let guard = 0;
  while (s.step < turns && guard++ < 20000) {
    let a: Action | null = null;
    if (s.phase === 'WAIT_ROLL') {
      const m = Object.values(s.players).filter(p => p.teamId === s.teams[s.currentTeam].id && p.status === 'active');
      a = { type: 'turn:roll', playerId: m[brng.int(m.length)].id, step: s.step };
    } else if (['MOVING', 'CARD', 'END_TURN'].includes(s.phase)) a = { type: 'anim:done', step: s.step, phase: s.phase };
    else if (s.phase === 'BUY_DECISION') {
      const p = s.pending as any;
      const who = p.kind === 'upgrade' ? p.deciderId : s.rollerId!;
      a = brng.next() < 0.7 ? { type: p.kind === 'upgrade' ? 'land:upgrade' : 'land:buy', playerId: who, step: s.step } as Action : { type: 'land:pass', playerId: who, step: s.step };
      const r0 = reduce(s, a, cfg);
      if (r0.error) a = { type: 'land:timeout', step: s.step };
    } else if (s.phase === 'MINIGAME') {
      const m = s.minigame!;
      for (const pid of m.participants) {
        const r = reduce(s, { type: 'mg:input', playerId: pid, data: { x: brng.next(), cell: brng.int(9), choice: ['rock', 'paper', 'scissors'][brng.int(3)] } }, cfg);
        s = r.state;
      }
      a = { type: 'mg:tick', dt: 0.5 };
    }
    // random stock trades
    if (brng.next() < 0.3) {
      const p = Object.values(s.players).filter(x => x.role === 'staff')[brng.int(15)];
      const r = reduce(s, { type: 'stock:trade', playerId: p.id, sector: SECTORS[brng.int(5)], qty: brng.int(7) - 3 || 1 }, cfg);
      if (!r.error) s = r.state;
    }
    if (brng.next() < 0.1) {
      const r = reduce(s, { type: 'boss:trade', playerId: 'gary', sector: SECTORS[brng.int(5)], amount: 1000 + brng.int(20000), side: brng.next() < 0.5 ? 'buy' : 'sell' }, cfg);
      if (!r.error) s = r.state;
    }
    if (!a) throw new Error('stuck in ' + s.phase);
    const r = reduce(s, a, cfg);
    if (r.error && !['stale'].includes(r.error)) { /* bots may make invalid moves */ }
    s = r.state;
  }
  return s;
}

describe('full game simulation', () => {
  it('plays 150 steps without getting stuck and settles', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      let s = playGame(seed, 150);
      expect(s.step).toBeGreaterThanOrEqual(150);
      for (const sec of SECTORS) {
        expect(s.stocks[sec].price).toBeGreaterThanOrEqual(cfg.game.stock.sectors[sec].open * 0.1 - 0.01);
      }
      s = reduce(s, { type: 'host:settle' }, cfg).state;
      // may need to finish step
      let g = 0;
      while (s.phase !== 'SETTLEMENT' && g++ < 50) {
        if (['MOVING', 'CARD', 'END_TURN'].includes(s.phase)) s = reduce(s, { type: 'anim:done', step: s.step, phase: s.phase }, cfg).state;
        else if (s.phase === 'BUY_DECISION') s = reduce(s, { type: 'land:timeout', step: s.step }, cfg).state;
        else if (s.phase === 'MINIGAME') s = reduce(s, { type: 'mg:tick', dt: 100 }, cfg).state;
      }
      expect(s.phase).toBe('SETTLEMENT');
      expect(s.result!.individual).toHaveLength(15);
      expect(s.result!.teams).toHaveLength(3);
      const nets = s.result!.individual.map(i => i.net);
      expect([...nets].sort((a, b) => b - a)).toEqual(nets);
    }
  });
  it('is deterministic for a seed and state is JSON-safe (save/restore)', () => {
    const a = playGame(42, 60), b = playGame(42, 60);
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
    const restored = JSON.parse(JSON.stringify(a)) as GameState;
    const r1 = reduce(a, { type: 'host:pause' }, cfg).state, r2 = reduce(restored, { type: 'host:pause' }, cfg).state;
    expect(JSON.stringify(r1)).toEqual(JSON.stringify(r2));
  });
  it('jailed player returns after their team next turn', () => {
    let s = start(9);
    const p = Object.values(s.players).find(x => x.teamId === s.teams[0].id)!;
    s.players[p.id].status = 'jail'; s.players[p.id].heldUntilStep = 3;
    // run 4 turns with timeouts
    for (let i = 0; i < 4; i++) {
      const m = Object.values(s.players).filter(x => x.teamId === s.teams[s.currentTeam].id && x.status === 'active');
      s = reduce(s, { type: 'turn:roll', playerId: m[0].id, step: s.step }, cfg).state;
      let g = 0;
      while (s.phase !== 'WAIT_ROLL' && g++ < 20) {
        if (['MOVING', 'CARD', 'END_TURN'].includes(s.phase)) s = reduce(s, { type: 'anim:done', step: s.step, phase: s.phase }, cfg).state;
        else if (s.phase === 'BUY_DECISION') s = reduce(s, { type: 'land:timeout', step: s.step }, cfg).state;
        else if (s.phase === 'MINIGAME') s = reduce(s, { type: 'mg:tick', dt: 100 }, cfg).state;
      }
      if (i === 0) expect(s.players[p.id].status).toBe('jail');
    }
    expect(s.players[p.id].status).toBe('active');
  });
});

describe('board representative (one model per team)', () => {
  it('starts as a random member, becomes whoever rolls', () => {
    let s = start(3);
    for (const t of s.teams) expect(Object.values(s.players).find(p => p.id === t.repId)?.teamId).toBe(t.id);
    const team = s.teams[s.currentTeam];
    const roller = Object.values(s.players).find(p => p.teamId === team.id && p.id !== team.repId)!;
    s = reduce(s, { type: 'turn:roll', playerId: roller.id, step: s.step }, cfg).state;
    expect(s.teams.find(t => t.id === team.id)!.repId).toBe(roller.id);
  });
  it('hands over to the next active teammate when the rep is held; null when all are held', () => {
    const s = start(4);
    const team = s.teams[0];
    const ms = Object.values(s.players).filter(p => p.teamId === team.id);
    team.repId = ms[1].id;
    ms[1].status = 'jail'; ensureRep(s, team.id);
    expect(team.repId).toBe(ms[2].id);           // next in member order
    ms[2].status = 'hospital'; ms[3].status = 'jail'; ms[4].status = 'jail'; ensureRep(s, team.id);
    expect(team.repId).toBe(ms[0].id);           // wraps around
    ms[0].status = 'jail'; ensureRep(s, team.id);
    expect(team.repId).toBeNull();
    ms[3].status = 'active'; ensureRep(s, team.id);
    expect(team.repId).toBe(ms[3].id);           // first one back steps in
  });
  it('a card that jails the rep moves the role on, and release restores one', () => {
    let s = playGame(21, 120);
    for (const t of s.teams) {
      const rep = t.repId ? s.players[t.repId] : null;
      const anyActive = Object.values(s.players).some(p => p.teamId === t.id && p.status === 'active');
      if (anyActive) expect(rep?.status).toBe('active'); else expect(t.repId).toBeNull();
    }
  });
});
