import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { initState, reduce, netWorth, pGood, bossImpact, Rng, SECTORS, ensureRep, nextRoller, snapshotFor, teamMembers, initMini, miniInput, miniTick, BASKET_SPEED, CATCH_STOPS, snapCatch, miniPayouts, recentCatches, gradeOf, fluctuate, rosterError, maxBuy, dealOrder, incomeReport } from '../src';
import type { Action, Config, GameState } from '../src';

const rd = (f: string) => JSON.parse(readFileSync(new URL(`../../../config/${f}`, import.meta.url), 'utf8'));
const cfg: Config = { game: rd('game.json'), board: rd('board.json'), cards: rd('cards.json'), players: rd('players.json'), characters: rd('characters.json') };

/** next automatic action: flip a face-down event card, otherwise finish the animation
 *  (in WAIT_ROLL that is the market-open table, which the server times out) */
const adv = (s: GameState): Action => s.phase === 'CARD' && s.pending.kind === 'cardReveal' ? { type: 'card:reveal' }
  : s.phase === 'CARD' && s.pending.kind === 'card' ? { type: 'host:cardClose' }
  : { type: 'anim:done', step: s.step, phase: s.phase };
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
    expect([n('start'), n('land'), n('event'), n('game')]).toEqual([1, 35, 9, 5]);
    expect(cfg.cards.length).toBeGreaterThanOrEqual(20);
    expect(cfg.players).toHaveLength(16);
  });
});

describe('命運 cards and market news', () => {
  const macro = rd('macro.json') as NonNullable<Config['macro']>;
  it('命運 cards only touch the player who drew them', () => {
    for (const c of cfg.cards) for (const e of c.effects) {
      expect(e.type, c.id).not.toBe('stock');
      if ('target' in e && e.type !== 'move') expect(e.target, c.id).toBe('roller');
    }
  });
  it('market news stars a known character and only moves stocks', () => {
    const ids = new Set(cfg.characters!.map(c => c.id));
    expect(macro.length).toBeGreaterThanOrEqual(20);
    for (const m of macro) {
      expect(ids.has(m.character), m.id).toBe(true);
      expect(m.effects.length, m.id).toBeGreaterThan(0);
      for (const e of m.effects) expect(SECTORS).toContain(e.sector);
    }
  });
  it('news breaks at a turn end with macroChance and moves its sectors', () => {
    const news: Config = { ...cfg, macro, game: { ...cfg.game, macroChance: 1, macroStartRound: 0 } };
    let s = initState(news, 5);
    for (const a of [{ type: 'host:start' }, { type: 'host:drawTeams' }, { type: 'anim:done', step: 0, phase: 'TEAM_DRAW' }] as Action[]) s = reduce(s, a, news).state;
    const fx: any[] = [];
    s = reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, news).state;
    let g = 0;
    while ((s.phase !== 'WAIT_ROLL' || s.dayOpen) && g++ < 30) {
      const r = s.phase === 'BUY_DECISION' ? reduce(s, { type: 'host:pass' }, news)
        : s.phase === 'MINIGAME' ? { state: tickMini(s, 100), fx: [] } : reduce(s, adv(s), news);
      s = r.state; fx.push(...r.fx);
    }
    const f = fx.find(x => x.type === 'fx:macro');
    expect(f).toBeTruthy();
    const ev = macro.find(m => m.id === f.id)!;
    expect(f.name).toBe(cfg.characters!.find(c => c.id === ev.character)!.name);
    for (const m of f.moves) expect(Math.sign(m.after - m.before)).toBe(Math.sign(m.pct));
    expect(s.log.some(e => e.kind === 'macro')).toBe(true);
    // the flash holds the next roll until the host closes it
    expect(s.news?.id).toBe(f.id);
    expect(reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, news).error).toBe('news open');
    s = reduce(s, { type: 'host:newsClose' }, news).state;
    expect(s.news).toBeNull();
    expect(reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, news).error).toBeUndefined();
  });

  it('news waits for macroStartRound and keeps macroGapDays between items', () => {
    const news: Config = { ...cfg, macro, game: { ...cfg.game, macroChance: 1 } }; // defaults 3 / 3
    let s = initState(news, 9);
    for (const a of [{ type: 'host:start' }, { type: 'host:drawTeams' }, { type: 'anim:done', step: 0, phase: 'TEAM_DRAW' }] as Action[]) s = reduce(s, a, news).state;
    const days: number[] = [];
    let g = 0;
    while (s.round < 10 && g++ < 5000) {
      if (s.news) { days.push(s.lastMacroRound!); s = reduce(s, { type: 'host:newsClose' }, news).state; continue; }
      const r = s.phase === 'WAIT_ROLL' && !s.dayOpen ? reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, news)
        : s.phase === 'BUY_DECISION' ? reduce(s, { type: 'host:pass' }, news)
        : s.phase === 'MINIGAME' ? { state: tickMini(s, 100), fx: [] } : reduce(s, adv(s), news);
      s = r.state;
    }
    expect(days[0]).toBe(3);
    for (let i = 1; i < days.length; i++) expect(days[i] - days[i - 1]).toBeGreaterThanOrEqual(3);
    expect(days.length).toBeGreaterThanOrEqual(2);
  });
});

describe('setup', () => {
  it('draws 3 teams of 5, boss unassigned', () => {
    const s = start();
    expect(s.phase).toBe('WAIT_ROLL');
    for (const t of s.teams) expect(Object.values(s.players).filter(p => p.teamId === t.id)).toHaveLength(5);
    expect(s.players.p01.teamId).toBeNull();
    expect(s.players.p01.cash).toBe(100000);
  });

  it('game.teamCount sets how many teams the draw deals into (clamped to 2–5)', () => {
    const withTeams = (n: number) => ({ ...cfg, game: { ...cfg.game, teamCount: n } });
    for (const n of [2, 5]) {
      let s = initState(withTeams(n), 1);
      expect(s.teams).toHaveLength(n);
      s = reduce(s, { type: 'host:start' }, withTeams(n)).state;
      s = reduce(s, { type: 'host:drawTeams' }, withTeams(n)).state;
      for (const t of s.teams) expect(Object.values(s.players).some(p => p.teamId === t.id)).toBe(true);
    }
    expect(initState(withTeams(9), 1).teams).toHaveLength(5);
    expect(initState(withTeams(1), 1).teams).toHaveLength(2);
  });
});

describe('team draw rules', () => {
  it('never deals a game.drawApart pair onto the same team', () => {
    const apart = cfg.game.drawApart ?? {};
    expect(Object.keys(apart).length).toBeGreaterThan(0);
    for (let seed = 1; seed <= 200; seed++) {
      let s = initState(cfg, seed);
      s = reduce(s, { type: 'host:start' }, cfg).state;
      s = reduce(s, { type: 'host:drawTeams' }, cfg).state;
      for (const [a, bs] of Object.entries(apart)) for (const b of bs) expect(s.players[a].teamId, `seed ${seed}: ${a}/${b}`).not.toBe(s.players[b].teamId);
    }
  });

  it('dealOrder keeps drawApart pairs apart for the screen line-up too (5 teams, Math.random)', () => {
    const apart = cfg.game.drawApart ?? {};
    const ids = cfg.players.filter(p => p.role === 'staff').map(p => p.id);
    const shuffle = (a: string[]) => {
      const b = [...a];
      for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
      return b;
    };
    for (let k = 0; k < 200; k++) {
      const order = dealOrder(ids, 5, apart, shuffle);
      expect([...order].sort()).toEqual([...ids].sort());
      const team = (id: string) => order.indexOf(id) % 5;
      for (const [a, bs] of Object.entries(apart)) for (const b of bs) expect(team(a)).not.toBe(team(b));
    }
  });
});

describe('formulas', () => {
  it('weak balance', () => {
    expect(pGood(0, cfg.game)).toBeCloseTo(0.45);
    expect(pGood(1, cfg.game)).toBeCloseTo(0.6);
    expect(pGood(9, cfg.game)).toBeCloseTo(0.8);
  });
  it('boss impact', () => {
    const spec = { ...cfg.game, boss: { ...cfg.game.boss, maxImpact: 0.3 } }; // formula from the spec
    expect(bossImpact(10000, 'buy', spec)).toBeCloseTo(0.2);
    expect(bossImpact(100000, 'buy', spec)).toBeCloseTo(0.3);
    expect(bossImpact(10000, 'sell', spec)).toBeCloseTo(-0.2);
    expect(bossImpact(1e7, 'buy', cfg.game)).toBeCloseTo(cfg.game.boss.maxImpact); // tuned cap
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
    (tile as any).price = 1200 / cfg.game.rentRate; // rent 1200 whatever the rate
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
  it('tracks the average cost of a holding: buys add, sells keep the average, flat clears it', () => {
    let s = start();
    const p = Object.values(s.players).find(x => x.role === 'staff' && x.teamId)!;
    let cash = p.cash;
    s = step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: 1 }).state;
    const paid1 = cash - s.players[p.id].cash; cash = s.players[p.id].cash;
    s = step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: 3 }).state;
    expect(s.players[p.id].shares.TECH).toBe(4);
    const paid2 = cash - s.players[p.id].cash;
    expect(s.players[p.id].cost?.TECH).toBe(paid1 + paid2);
    const r = step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: -2 });
    expect(r.error).toBeUndefined(); s = r.state;
    expect(s.players[p.id].cost?.TECH).toBe(Math.round((paid1 + paid2) / 2));
    s = step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: -2 }).state;
    expect(s.players[p.id].cost?.TECH).toBeUndefined();
    // other players never see your cost basis
    const other = Object.values(s.players).find(x => x.role === 'staff' && x.id !== p.id)!;
    s = step(s, { type: 'stock:trade', playerId: p.id, sector: 'FIN', qty: 1 }).state;
    expect(snapshotFor(s, other.id).players[p.id].cost).toBeUndefined();
    expect(snapshotFor(s, p.id).players[p.id].cost?.FIN).toBeGreaterThan(0);
  });
  it('crowd orders move the price and fill at the average, so a round trip loses a little', () => {
    let s = start();
    const p = Object.values(s.players).find(x => x.role === 'staff' && x.teamId)!;
    const before = s.stocks.TECH.price, cash = p.cash;
    s = step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: 5 }).state;
    expect(s.stocks.TECH.price).toBeGreaterThan(before);
    expect(cash - s.players[p.id].cash).toBeGreaterThan(5 * before); // paid above the quote
    s = step(s, { type: 'stock:trade', playerId: p.id, sector: 'TECH', qty: -5 }).state;
    expect(s.players[p.id].cash).toBeLessThan(cash);
    // 全買 sizing includes the order's own impact: exactly affordable, one more is not
    const q = maxBuy(s.players[p.id].cash, s.stocks.FIN.price, cfg.game);
    expect(step(s, { type: 'stock:trade', playerId: p.id, sector: 'FIN', qty: q + 1 }).error).toBe('insufficient cash');
    expect(step(s, { type: 'stock:trade', playerId: p.id, sector: 'FIN', qty: q }).error).toBeUndefined();
  });
  it('boss waits cooldownTurns team turns between trades, can gift without cooldown', () => {
    let s = start();
    let r = step(s, { type: 'boss:open', playerId: 'p01', sector: 'TECH', amount: cfg.game.boss.rumorThreshold, side: 'long' });
    expect(r.error).toBeUndefined();
    expect(r.state.stocks.TECH.price).toBeGreaterThan(100);
    expect(r.fx.some(f => f.type === 'fx:rumor')).toBe(true);
    expect(step(r.state, { type: 'boss:open', playerId: 'p01', sector: 'TECH', amount: 5000, side: 'long' }).error).toBe('cooldown');
    const cd = cfg.game.boss.cooldownTurns!;
    expect(r.state.boss.nextTradeStep).toBe(r.state.step + cd);
    const later = (n: number) => ({ ...r.state, step: r.state.step + n });
    expect(step(later(cd - 1), { type: 'boss:open', playerId: 'p01', sector: 'TECH', amount: 5000, side: 'long' }).error).toBe('cooldown');
    expect(step(later(cd), { type: 'boss:open', playerId: 'p01', sector: 'TECH', amount: 5000, side: 'long' }).error).toBeUndefined();
    expect(step(r.state, { type: 'boss:gift', playerId: 'p01', to: 'red', amount: 1000 }).error).toBeUndefined();
  });
});

/** whoever's turn it is to roll for the current team */
const roller = (s: GameState) => nextRoller(s, s.teams[s.currentTeam].id)!.id;

describe('roll', () => {
  it('only the designated teammate rolls, once', () => {
    const s = start();
    const team = s.teams[0];
    const first = nextRoller(s, team.id)!;
    const mem = [first, ...Object.values(s.players).filter(p => p.teamId === team.id && p.id !== first.id)];
    expect(step(s, { type: 'turn:roll', playerId: mem[1].id, step: s.step }).error).toBe('not your turn to roll');
    const r = step(s, { type: 'turn:roll', playerId: mem[0].id, step: s.step });
    expect(r.state.phase).toBe('MOVING');
    expect(step(r.state, { type: 'turn:roll', playerId: mem[1].id, step: s.step }).error).toBeDefined();
    const other = Object.values(s.players).find(p => p.teamId === s.teams[1].id)!;
    expect(step(s, { type: 'turn:roll', playerId: other.id, step: s.step }).error).toBe('not allowed to roll');
    expect(step(s, { type: 'turn:roll', playerId: mem[0].id, step: 99 }).error).toBe('stale');
  });

  it('a new day holds the roll until the market-open table times out', () => {
    let s = start(3);
    // play one full round: the turn that wraps to the first team opens a new day
    while (s.round === 0) { s = step(s, { type: 'turn:roll', playerId: roller(s), step: s.step }).state; s = finishTurn(s, false); }
    expect(s.phase).toBe('WAIT_ROLL');
    expect(s.dayOpen).toBe(true);
    expect(step(s, { type: 'turn:roll', playerId: roller(s), step: s.step }).error).toBe('market opening');
    // paused mid-open: resuming restarts the server timer instead of leaving rolls held forever
    const paused = step(s, { type: 'host:pause' }).state;
    expect(step(paused, { type: 'host:resume' }).fx.some(f => f.phase === 'WAIT_ROLL')).toBe(true);
    s = step(s, { type: 'anim:done', step: s.step, phase: 'WAIT_ROLL' }).state;
    expect(s.dayOpen).toBe(false);
    expect(step(s, { type: 'turn:roll', playerId: roller(s), step: s.step }).state.phase).toBe('MOVING');
  });
});

/** Host enters a physical game's result: everyone the top prize. */
const award = (s: GameState): Action => ({ type: 'host:miniAward',
  prizes: Object.fromEntries(s.minigame!.participants.map(id => [id, s.minigame!.data.tiers[0]])) });

/** Host presses start if the rules card is up, then time passes. */
function tickMini(s: GameState, dt: number) {
  if (s.minigame?.kind === 'physical') return reduce(s, award(s), cfg).state;
  if (s.minigame && s.minigame.started === false) s = reduce(s, { type: 'host:miniStart' }, cfg).state;
  return reduce(s, { type: 'mg:tick', dt }, cfg).state;
}

/** finish the current turn without any decisions; `openDay` also lets a new day's market-open table time out */
function finishTurn(s: GameState, openDay = true) {
  let g = 0;
  while ((s.phase !== 'WAIT_ROLL' || (openDay && s.dayOpen)) && g++ < 30) {
    if (['MOVING', 'CARD', 'END_TURN', 'WAIT_ROLL'].includes(s.phase)) s = reduce(s, adv(s), cfg).state;
    else if (s.phase === 'BUY_DECISION') s = reduce(s, { type: 'host:pass' }, cfg).state;
    else if (s.phase === 'MINIGAME') s = tickMini(s, 100);
  }
  return s;
}

/** Drive a full game with random bot inputs. */
function playGame(seed: number, turns: number) {
  let s = start(seed);
  const brng = new Rng(seed * 31 + 1);
  let guard = 0;
  while (s.step < turns && guard++ < 20000) {
    let a: Action | null = null;
    if (s.phase === 'WAIT_ROLL' && !s.dayOpen) {
      a = { type: 'turn:roll', playerId: roller(s), step: s.step };
    } else if (['MOVING', 'CARD', 'END_TURN', 'WAIT_ROLL'].includes(s.phase)) a = adv(s);
    else if (s.phase === 'BUY_DECISION') {
      const p = s.pending as any;
      const who = p.kind === 'upgrade' ? p.deciderId : s.rollerId!;
      a = brng.next() < 0.7 ? { type: p.kind === 'upgrade' ? 'land:upgrade' : 'land:buy', playerId: who, step: s.step } as Action : { type: 'land:pass', playerId: who, step: s.step };
      const r0 = reduce(s, a, cfg);
      if (r0.error) a = { type: 'host:pass' };
    } else if (s.phase === 'MINIGAME') {
      if (s.minigame!.kind === 'physical') { s = reduce(s, award(s), cfg).state; continue; }
      if (s.minigame!.started === false) { s = reduce(s, { type: 'host:miniStart' }, cfg).state; continue; }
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
      const sector = SECTORS[brng.int(5)];
      const r = reduce(s, brng.next() < 0.3
        ? { type: 'boss:close', playerId: 'p01', sector, fraction: brng.next() < 0.5 ? 0.5 : 1 }
        : { type: 'boss:open', playerId: 'p01', sector, amount: 1000 + brng.int(20000), side: brng.next() < 0.5 ? 'long' : 'short' }, cfg);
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
        if (['MOVING', 'CARD', 'END_TURN', 'WAIT_ROLL'].includes(s.phase)) s = reduce(s, adv(s), cfg).state;
        else if (s.phase === 'BUY_DECISION') s = reduce(s, { type: 'host:pass' }, cfg).state;
        else if (s.phase === 'MINIGAME') s = tickMini(s, 100);
      }
      expect(s.phase).toBe('SETTLEMENT');
      expect(s.result!.individual).toHaveLength(15);
      expect(s.result!.teams).toHaveLength(3);
      const nets = s.result!.individual.map(i => i.net);
      expect([...nets].sort((a, b) => b - a)).toEqual(nets);
      // the income report accounts for every GF of each player's result
      for (const i of s.result!.individual) {
        const rep = incomeReport(s, i.id);
        expect(rep.net).toBe(i.net);
        expect(Math.abs(rep.other)).toBeLessThanOrEqual(SECTORS.length);
      }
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
      s = reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, cfg).state;
      let g = 0;
      while ((s.phase !== 'WAIT_ROLL' || s.dayOpen) && g++ < 20) {
        if (['MOVING', 'CARD', 'END_TURN', 'WAIT_ROLL'].includes(s.phase)) s = reduce(s, adv(s), cfg).state;
        else if (s.phase === 'BUY_DECISION') s = reduce(s, { type: 'host:pass' }, cfg).state;
        else if (s.phase === 'MINIGAME') s = tickMini(s, 100);
      }
      if (i === 0) expect(s.players[p.id].status).toBe('jail');
    }
    expect(s.players[p.id].status).toBe('active');
  });
});

describe('Gary as a whale', () => {
  const trade = (s: GameState, side: 'buy' | 'sell', amount: number) =>
    reduce(s, { type: 'boss:open', playerId: 'p01', sector: 'SHIP', amount, side: side === 'buy' ? 'long' : 'short' }, cfg);
  const close = (s: GameState, fraction: number) =>
    reduce({ ...s, boss: { ...s.boss, nextTradeStep: 0 } }, { type: 'boss:close', playerId: 'p01', sector: 'SHIP', fraction }, cfg);
  it('fills at the average of the before/after price', () => {
    const s = start(21); const p0 = s.stocks.SHIP.price;
    const r = trade(s, 'buy', 9000); expect(r.error).toBeUndefined();
    const imp = Math.min(cfg.game.boss.maxImpact, 9000 / cfg.game.boss.depth);
    expect(r.state.stocks.SHIP.price).toBeCloseTo(p0 * (1 + imp), 1);
    expect(r.state.players.p01.shares.SHIP).toBe(Math.floor(9000 / (p0 * (1 + imp / 2))));
  });
  it('enforces the single-order limit', () => {
    expect(trade(start(22), 'buy', cfg.game.boss.maxTrade! + 1).error).toBe('over trade limit');
  });
  it('can short up to the limit, which counts against net worth', () => {
    let s = start(23);
    const r = trade(s, 'sell', 9000); expect(r.error).toBeUndefined();
    s = r.state;
    expect(s.players.p01.shares.SHIP).toBeLessThan(0);
    expect(s.players.p01.cash).toBeGreaterThan(cfg.game.boss.startChips);
    expect(netWorth(s, s.players.p01)).toBeLessThan(s.players.p01.cash);
    let blocked = false;
    for (let i = 0; i < 8; i++) {
      s.boss.nextTradeStep = 0; // skip the cooldown
      const x = trade(s, 'sell', 9000);
      if (x.error) { expect(x.error).toBe('over short limit'); blocked = true; break; }
      s = x.state;
    }
    expect(blocked).toBe(true);
  });
  it('must close a position before trading the other way', () => {
    const s = trade(start(26), 'buy', 5000).state;
    expect(trade({ ...s, boss: { ...s.boss, nextTradeStep: 0 } }, 'sell', 5000).error).toBe('close first');
    expect(reduce(s, { type: 'boss:close', playerId: 'p01', sector: 'TECH', fraction: 1 }, cfg).error).toBe('cooldown');
    expect(close(s, 1).error).toBeUndefined();
    expect(reduce({ ...s, boss: { ...s.boss, nextTradeStep: 0 } }, { type: 'boss:close', playerId: 'p01', sector: 'TECH', fraction: 1 }, cfg).error).toBe('no position');
  });
  it('tracks the average entry and books the pnl on close', () => {
    let s = trade(start(27), 'buy', 5000).state;
    const first = s.boss.records.at(-1)!, q1 = s.players.p01.shares.SHIP;
    s = trade({ ...s, boss: { ...s.boss, nextTradeStep: 0 } }, 'buy', 5000).state;
    const second = s.boss.records.at(-1)!, q2 = s.players.p01.shares.SHIP - q1;
    expect(first.kind).toBe('open');
    expect(s.boss.avg!.SHIP).toBeCloseTo((first.amount + second.amount) / (q1 + q2), 0);
    const avg = s.boss.avg!.SHIP!, cash = s.players.p01.cash;
    s = close(s, 0.5).state;
    const rec = s.boss.records.at(-1)!;
    const closed = q1 + q2 - s.players.p01.shares.SHIP;
    expect(closed).toBe(Math.round((q1 + q2) / 2));
    expect(rec).toMatchObject({ kind: 'close', side: 'sell' });
    expect(Math.abs(rec.pnl! - (rec.amount - closed * avg))).toBeLessThanOrEqual(1); // both sides rounded
    expect(s.players.p01.cash - cash).toBe(rec.amount);
    expect(s.boss.avg!.SHIP).toBe(avg); // a partial close keeps the entry
    s = close(s, 1).state;
    expect(s.players.p01.shares.SHIP).toBe(0);
    expect(s.boss.avg!.SHIP).toBeUndefined();
  });
  it('a short profits when it is covered lower', () => {
    let s = trade(start(28), 'sell', 9000).state;
    s.stocks.SHIP.price = Math.round(s.stocks.SHIP.price * 0.7);
    s = close(s, 1).state;
    expect(s.players.p01.shares.SHIP).toBe(0);
    expect(s.boss.records.at(-1)).toMatchObject({ kind: 'close', side: 'buy' });
    expect(s.boss.records.at(-1)!.pnl).toBeGreaterThan(0);
  });
  it('caps one close at maxTrade, so a big position unwinds over several orders', () => {
    let s = start(29);
    for (let i = 0; i < 3; i++) s = trade({ ...s, boss: { ...s.boss, nextTradeStep: 0 } }, 'buy', 9000).state;
    const held = s.players.p01.shares.SHIP, price = s.stocks.SHIP.price;
    s = close(s, 1).state;
    expect(held - s.players.p01.shares.SHIP).toBe(Math.floor(cfg.game.boss.maxTrade! / price));
    expect(s.players.p01.shares.SHIP).toBeGreaterThan(0);
  });
  it('prices drift back toward the open when left alone', () => {
    const flat = Object.fromEntries(Object.entries(cfg.game.stock.sectors).map(([k, v]) => [k, { ...v, sigma: 0 }]));
    const g = { ...cfg.game, stock: { ...cfg.game.stock, mu: 0, sectors: flat as typeof cfg.game.stock.sectors } };
    const open = cfg.game.stock.sectors.TECH.open;
    const s = start(24); s.stocks.TECH.price = open * 3; // pumped to 3x the open
    const rng = new Rng(1);
    for (let i = 0; i < 30; i++) fluctuate(s, g, rng);
    expect(s.stocks.TECH.price).toBeLessThan(open * 3 * 0.6);
    expect(s.stocks.TECH.price).toBeGreaterThan(open);
  });
});

describe('land counts toward individual net worth', () => {
  it('owner gets the invested value; team total is the sum of members', () => {
    let s = start(25);
    const t = s.teams[0];
    const who = Object.values(s.players).find(p => p.teamId === t.id)!;
    const pr = s.properties[0]; pr.teamId = t.id; pr.ownerId = who.id; pr.invested = 2500;
    expect(netWorth(s, s.players[who.id]) - s.players[who.id].cash).toBeGreaterThanOrEqual(2500);
    s = reduce(s, { type: 'host:settle' }, cfg).state;
    const me = s.result!.individual.find(i => i.id === who.id)!;
    expect(me.landValue).toBe(2500);
    expect(me.net).toBe(Math.round(me.cash + me.stockValue + 2500));
    const team = s.result!.teams.find(x => x.id === t.id)!;
    expect(team.total).toBe(s.result!.individual.filter(i => s.players[i.id].teamId === t.id).reduce((a, i) => a + i.net, 0));
  });
});

describe('team bonus', () => {
  const withBonus = { ...cfg, game: { ...cfg.game, teamBonus: 3000 } };
  it('pays every member of the top team, counted in their cash and net', () => {
    let s = start(26);
    const top = s.teams[1];
    const rich = Object.values(s.players).find(p => p.teamId === top.id)!;
    rich.cash += 50_000;
    const cashBefore = Object.fromEntries(Object.values(s.players).map(p => [p.id, p.cash]));
    s = reduce(s, { type: 'host:settle' }, withBonus).state;
    const r = s.result!;
    expect(r.teams[0].id).toBe(top.id);
    for (const i of r.individual) {
      const won = s.players[i.id].teamId === top.id;
      expect(s.players[i.id].cash).toBe(cashBefore[i.id] + (won ? 3000 : 0));
      expect(i.bonus).toBe(won ? 3000 : undefined);
    }
    const n = r.individual.filter(i => s.players[i.id].teamId === top.id).length;
    expect(r.teams[0].bonus).toBe(3000 * n);
    expect(r.teams.slice(1).every(t => !t.bonus)).toBe(true);
  });
  it('is off when unset', () => {
    let s = start(26);
    s = reduce(s, { type: 'host:settle' }, { ...cfg, game: { ...cfg.game, teamBonus: 0 } }).state;
    expect(s.result!.individual.some(i => i.bonus) || s.result!.teams.some(t => t.bonus)).toBe(false);
  });
});

describe('minigame prizes', () => {
  it('physical game: waits for the host, then pays each team member what they won', () => {
    let s: GameState | undefined;
    // land on game tiles until the draw picks the physical one
    for (let seed = 1; seed < 400 && s?.minigame?.kind !== 'physical'; seed++) {
      s = start(seed);
      // teammates in jail or hospital are still listed and can win
      const [x, y] = teamMembers(s, s.players[roller(s)].teamId!).filter(p => p.id !== roller(s!));
      x.status = 'jail'; y.status = 'hospital';
      s = reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, cfg).state;
      for (let g = 0; g < 5 && s.phase === 'MOVING'; g++) s = reduce(s, adv(s), cfg).state;
      expect(s.minigame?.kind).not.toBe('whack');
    }
    expect(s!.minigame?.kind).toBe('physical');
    const g = s!, a = g.players[g.rollerId!].teamId!;
    const ids = teamMembers(g, a).map(p => p.id);
    expect([...g.minigame!.participants].sort()).toEqual([...ids].sort());
    expect(teamMembers(g, a).map(p => p.status)).toEqual(expect.arrayContaining(['jail', 'hospital']));
    expect(g.minigame!.data.tiers).toEqual([800, 500, 300]);
    expect(reduce(g, { type: 'mg:tick', dt: 999 }, cfg).state).toBe(g);
    expect(reduce(g, { type: 'host:miniAward', prizes: { [ids[0]]: 9999 } }, cfg).error).toBe('bad prize');
    // only two win; anyone left out gets nothing, other teams neither
    const want: Record<string, number> = { [ids[0]]: 800, [ids[1]]: 300, [ids[2]]: 0 };
    const r = reduce(g, { type: 'host:miniAward', prizes: want }, cfg);
    expect(r.error).toBeUndefined();
    expect(r.state.phase).toBe('END_TURN');
    for (const p of Object.values(g.players).filter(x => x.teamId))
      expect(r.state.players[p.id].cash - p.cash).toBe(want[p.id] ?? 0);
    expect(reduce(r.state, { type: 'host:miniAward', prizes: want }, cfg).error).toBeTruthy();
  });
  it('pays a fixed prize per grade, never more than S', () => {
    const m = initMini('whack', ['a', 'b'], 'a', 'red', 1);
    m.data.hits = 27;
    expect(miniPayouts(m, null)).toEqual({ a: 800, b: 800 });
    m.data.hits = 8; expect(miniPayouts(m, null)).toEqual({ a: 300, b: 300 });
    m.data.hits = 0; expect(miniPayouts(m, null)).toEqual({});
    const c = initMini('catch', ['a', 'b'], 'a', 'red', 1);
    c.data.scores = { a: 40, b: -3 };
    expect(miniPayouts(c, null)).toEqual({ a: 800 });
    expect(gradeOf('catch', 200)).toBe('S');
  });
  it('clicker: the whole team taps and is paid by place; ties share one, no taps no prize', () => {
    const k = initMini('clicker', ['a', 'b', 'c', 'd', 'e'], 'a', 'red', 1);
    k.started = true; k.elapsed = 1;
    miniInput(k, 'b', {}, null); miniInput(k, 'outsider', {}, null);
    expect(k.data.counts).toEqual({ a: 0, b: 1, c: 0, d: 0, e: 0 });
    k.data.counts = { a: 20, b: 60, c: 40, d: 5, e: 0 };
    expect(miniPayouts(k, null)).toEqual({ b: 800, c: 500, a: 300, d: 100 });
    k.data.counts = { a: 60, b: 60, c: 40, d: 5, e: 5 };
    expect(miniPayouts(k, null)).toEqual({ a: 800, b: 800, c: 300, d: 100, e: 100 });
  });
  it('catch: green bills are worth 3, coins 1, bombs −2', () => {
    const c = initMini('catch', ['a'], 'a', 'red', 1);
    const bills = c.data.coins.filter((x: any) => x.bill);
    expect(bills.length).toBe(8);
    c.data.coins = [
      { id: 1, x: 0.5, t0: 0, fall: 1, bomb: false, bill: true, done: false },
      { id: 2, x: 0.5, t0: 0, fall: 1, bomb: false, bill: false, done: false },
      { id: 3, x: 0.5, t0: 0, fall: 1, bomb: true, done: false },
    ];
    c.elapsed = 0; c.data.baskets.a = 0.5;
    miniTick(c, 2);
    expect(c.data.scores.a).toBe(3 + 1 - 2);
  });
  it('catch: repeated input cannot move a basket faster or collect a drop before arrival', () => {
    // times in "seconds to cover this distance", so the test holds for any BASKET_SPEED
    const t = (dist: number) => dist / BASKET_SPEED;
    const game = initMini('catch', ['a', 'b'], 'a', 'red', 1);
    game.started = true;
    game.data.coins = [
      { id: 1, x: 0.9, t0: 0, fall: t(0.1) }, // still out of reach
      { id: 2, x: 0.7, t0: 0, fall: t(0.2), bill: true }, // caught on the way
      { id: 3, x: 0.9, t0: 0, fall: t(0.5), bomb: true }, // reached the target
    ];
    for (let i = 0; i < 20; i++) miniInput(game, 'a', { x: 0.9 }, null);
    miniInput(game, 'b', { x: 0.9 }, null);
    expect(game.data.baskets).toEqual({ a: 0.5, b: 0.5 });
    const singleTick = structuredClone(game);
    miniTick(singleTick, t(0.5));
    for (let i = 0; i < 5; i++) miniTick(game, t(0.1));
    expect(game.data.scores).toEqual({ a: 1, b: 1 });
    expect(singleTick.data.scores).toEqual(game.data.scores);
    expect(recentCatches(game, 'a').map(drop => drop.id)).toEqual([2, 3]);
    expect(game.data.baskets.a).toBeCloseTo(0.9);
    expect(game.data.baskets.b).toBeCloseTo(0.9);
    miniInput(game, 'a', { x: -1 }, null);
    miniTick(game, t(0.1));
    expect(game.data.baskets.a).toBeCloseTo(0.8);
    miniTick(game, t(1));
    expect(game.data.baskets.a).toBe(0);
    expect(game.data.baskets.b).toBeCloseTo(0.9);
    expect(recentCatches(game, 'a')).toEqual([]);
  });
  it('catch: basket targets snap to the nearest stop, and every stop gap is within catch reach', () => {
    const game = initMini('catch', ['a'], 'a', 'red', 1);
    game.started = true;
    miniInput(game, 'a', { x: 0.34 }, null);
    expect(game.data.targets.a).toBeCloseTo(0.35);
    miniInput(game, 'a', { x: 1.7 }, null);
    expect(game.data.targets.a).toBe(1);
    expect(snapCatch(0.5)).toBe(0.5);
    expect(1 / (CATCH_STOPS - 1) / 2).toBeLessThanOrEqual(0.09);
  });
});

describe('roll rotation', () => {
  it('cycles through every teammate in order and skips held ones', () => {
    let s = start(12);
    const team = s.teams[0];
    const ms = teamMembers(s, team.id).map(p => p.id);
    const seen: string[] = [];
    for (let turn = 0; turn < ms.length * 3; turn++) {
      if (s.currentTeam === 0) seen.push(roller(s));
      s = reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, cfg).state;
      for (const p of Object.values(s.players)) if (p.role === 'staff') { p.status = 'active'; delete p.heldUntilStep; } // keep everyone in play
      s = finishTurn(s);
      for (const p of Object.values(s.players)) if (p.role === 'staff') { p.status = 'active'; delete p.heldUntilStep; }
    }
    const k = ms.indexOf(seen[0]);
    expect(seen.slice(0, ms.length)).toEqual(ms.map((_, i) => ms[(k + i) % ms.length]));
    // a held teammate is skipped, and comes back in their place later
    const next = nextRoller(s, team.id)!;
    s.players[next.id].status = 'jail';
    expect(nextRoller(s, team.id)!.id).toBe(ms[(ms.indexOf(next.id) + 1) % ms.length]);
  });
  it('records everyone\'s net worth each turn and at settlement', () => {
    let s = start(13);
    expect(s.wealth).toHaveLength(1);
    for (let i = 0; i < 6; i++) { s = reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, cfg).state; s = finishTurn(s); }
    expect(s.wealth!.map(w => w.step)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    s = reduce(s, { type: 'host:settle' }, cfg).state;
    const last = s.wealth![s.wealth!.length - 1];
    for (const i of s.result!.individual) expect(last.values[i.id]).toBe(i.net);
    // phones only see their own curve before settlement
    const mid = { ...s, phase: 'WAIT_ROLL' as const };
    const snap = snapshotFor(mid, 'p02');
    expect(Object.keys(snap.wealth[0].values)).toEqual(['p02']);
  });
});

describe('board representative (one model per team)', () => {
  it('starts as a random member who also rolls first, then follows the roller', () => {
    let s = start(3);
    for (const t of s.teams) {
      expect(Object.values(s.players).find(p => p.id === t.repId)?.teamId).toBe(t.id);
      expect(nextRoller(s, t.id)!.id).toBe(t.repId);
    }
    const team = s.teams[s.currentTeam];
    const who = roller(s);
    s = reduce(s, { type: 'turn:roll', playerId: who, step: s.step }, cfg).state;
    expect(s.teams.find(t => t.id === team.id)!.repId).toBe(who);
  });
  it('hands over to the next active teammate when the rep is held; null when all are held', () => {
    const s = start(4);
    const team = s.teams[0];
    const ms = teamMembers(s, team.id); // seat (rotation) order, which ensureRep walks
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

describe('minigame waits for the host', () => {
  function toMinigame() {
    let s = start(5);
    const team = s.teams[s.currentTeam];
    const roller = Object.values(s.players).find(p => p.teamId === team.id)!;
    const gameTile = cfg.board.find(t => t.type === 'game')!;
    s.phase = 'MOVING'; s.rollerId = roller.id; s.pending = { kind: 'land', tileId: gameTile.id };
    return reduce(s, { type: 'anim:done', step: s.step, phase: 'MOVING' }, cfg).state;
  }
  it('shows rules (not started) until host:miniStart, then counts down', () => {
    let s = toMinigame();
    expect(s.phase).toBe('MINIGAME');
    expect(s.minigame!.started).toBe(false);
    const before = s.minigame!.elapsed;
    s = reduce(s, { type: 'mg:tick', dt: 50 }, cfg).state;           // time does not pass on the rules card
    expect(s.minigame!.elapsed).toBe(before);
    expect(s.phase).toBe('MINIGAME');
    const r = reduce(s, { type: 'host:miniStart' }, cfg);
    expect(r.error).toBeUndefined();
    expect(r.state.minigame!.started).toBe(true);
    expect(r.state.minigame!.elapsed).toBe(-3);
    expect(reduce(r.state, { type: 'host:miniStart' }, cfg).error).toBe('already started');
  });
  it('ignores player input while the rules are up', () => {
    let s = toMinigame();
    const m = s.minigame!;
    const p = m.participants[0];
    s = reduce(s, { type: 'mg:input', playerId: p, data: { x: 0.1, cell: 0, choice: 'rock' } }, cfg).state;
    expect(JSON.stringify(s.minigame!.data)).toBe(JSON.stringify(m.data));
  });
  it('movement waits for dice + every step + arrival before resolving the tile', () => {
    const s = start(6);
    const team = s.teams[s.currentTeam];
    const r = reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, cfg);
    const move = r.fx.find(f => f.type === 'fx:move')!;
    const wait = Math.max(...r.fx.filter(f => f.phase).map(f => f.duration));
    expect(wait).toBe(2200 + move.steps * 350 + 700);
  });
});

describe('stock candles (K-line)', () => {
  it('has 24 mock pre-game days ending at the open, then daily OHLC during play', () => {
    const s0 = initState(cfg, 77);
    for (const sec of SECTORS) {
      const cs = s0.stocks[sec].candles!;
      const open = cfg.game.stock.sectors[sec].open;
      expect(cs).toHaveLength(25);
      expect(cs[0].d).toBe(-24); expect(cs[23].d).toBe(-1); expect(cs[24].d).toBe(0);
      expect(cs[23].c).toBeCloseTo(open, 2);   // backstory flows into day 1
      for (let i = 1; i < 24; i++) expect(Math.abs(cs[i].o / cs[i - 1].c - 1)).toBeLessThan(0.05); // only small gaps
      for (const c of cs) { expect(c.h).toBeGreaterThanOrEqual(Math.max(c.o, c.c)); expect(c.l).toBeLessThanOrEqual(Math.min(c.o, c.c)); }
      expect(Math.max(...cs.map(c => c.h)) / Math.min(...cs.map(c => c.l))).toBeLessThan(1.75); // range capped
    }
    const s = playGame(13, 90);
    for (const sec of SECTORS) {
      const cs = s.stocks[sec].candles!;
      const days = cs.map(c => c.d);
      expect([...days].sort((a, b) => a - b)).toEqual(days);
      expect(new Set(days).size).toBe(days.length);
      expect(days.at(-1)).toBe(s.round);
      for (const c of cs) {
        expect(c.l).toBeLessThanOrEqual(Math.min(c.o, c.c) + 1e-9);
        expect(c.h).toBeGreaterThanOrEqual(Math.max(c.o, c.c) - 1e-9);
        expect(c.l).toBeGreaterThanOrEqual(cfg.game.stock.sectors[sec].open * cfg.game.stock.minRatio - 0.01);
      }
      expect(cs.at(-1)!.c).toBeCloseTo(s.stocks[sec].price, 2);
    }
  });
  it('a card shock shows up in today\'s wick', () => {
    let s = start(2);
    const before = s.stocks.ENERGY.candles!.at(-1)!;
    const card = { id: 'x', title: 'x', text: 'x', tone: 'good', effects: [{ type: 'stock', sector: 'ENERGY', pct: 25 }] } as any;
    const c2: Config = { ...cfg, cards: [card] };
    const team = s.teams[s.currentTeam]; const roller = Object.values(s.players).find(p => p.teamId === team.id)!;
    s.phase = 'MOVING'; s.rollerId = roller.id; s.pending = { kind: 'land', tileId: cfg.board.find(t => t.type === 'event')!.id };
    s.deckGood = ['x']; s.deckOther = ['x'];
    s = reduce(s, { type: 'anim:done', step: s.step, phase: 'MOVING' }, c2).state;
    s = reduce(s, { type: 'card:reveal' }, c2).state;
    const after = s.stocks.ENERGY.candles!.at(-1)!;
    expect(after.d).toBe(before.d);
    expect(after.h).toBeGreaterThan(before.h * 1.2);
  });
});

describe('host decides on behalf of a team', () => {
  function atBuy(rollerCash: number, seed = 8) {
    let s = start(seed);
    const team = s.teams[s.currentTeam];
    const ms = Object.values(s.players).filter(p => p.teamId === team.id);
    const roller = ms[0];
    roller.cash = rollerCash;
    const land = cfg.board.find(t => t.type === 'land')!;
    s.phase = 'MOVING'; s.rollerId = roller.id; s.pending = { kind: 'land', tileId: land.id };
    s = reduce(s, { type: 'anim:done', step: s.step, phase: 'MOVING' }, cfg).state;
    // reduce() returns a fresh copy: hand back that state's player objects, in the same order
    return { s, roller, ms: ms.map(p => s.players[p.id]), land };
  }
  it('host:buy buys for the roller when they can afford it', () => {
    const { s, roller, land } = atBuy(10000);
    expect(s.phase).toBe('BUY_DECISION');
    const r = reduce(s, { type: 'host:buy' }, cfg);
    expect(r.error).toBeUndefined();
    const prop = r.state.properties.find(p => p.tileId === land.id)!;
    expect(prop.ownerId).toBe(roller.id);
    expect(r.state.players[roller.id].cash).toBe(10000 - land.price!);
  });
  it('host:buy falls back to the richest teammate when the roller is short', () => {
    const { s, ms, land } = atBuy(10);
    ms[2].cash = 20000;
    const r = reduce(s, { type: 'host:buy' }, cfg);
    expect(r.state.properties.find(p => p.tileId === land.id)!.ownerId).toBe(ms[2].id);
  });
  it('host:buy refuses when nobody can afford it; host:pass ends the turn', () => {
    const { s, ms } = atBuy(10);
    ms.forEach(p => (p.cash = 5));
    expect(reduce(s, { type: 'host:buy' }, cfg).error).toBe('nobody on the team can afford it');
    const r = reduce(s, { type: 'host:pass' }, cfg);
    expect(r.error).toBeUndefined();
    expect(r.state.phase).toBe('WAIT_ROLL');
  });
});

describe('manual teams', () => {
  function manual(teams: { id: string; members: string[] }[]) {
    let s = step(initState(cfg, 5), { type: 'host:start' }).state;
    s = step(s, { type: 'host:setTeams', teams }).state;
    return step(s, { type: 'anim:done', step: 0, phase: 'TEAM_DRAW' }).state;
  }
  it('follows the host line-up: team order, roll order, empty teams and unlisted staff sit out', () => {
    let s = manual([{ id: 'blue', members: ['p06', 'p07'] }, { id: 'red', members: ['p02', 'p03', 'p04'] }, { id: 'green', members: [] }]);
    expect(s.teams.map(t => t.id)).toEqual(['blue', 'red']);
    expect(teamMembers(s, 'red').map(p => p.id)).toEqual(['p02', 'p03', 'p04']);
    expect(s.players.p05.teamId).toBeNull();
    const rolls: string[] = [];
    for (let i = 0; i < 6; i++) {
      const who = nextRoller(s, s.teams[s.currentTeam].id)!.id;
      rolls.push(who);
      const r = step(s, { type: 'turn:roll', playerId: who, step: s.step });
      expect(r.error).toBeUndefined();
      s = r.state;
      for (const p of Object.values(s.players)) if (p.role === 'staff') { p.status = 'active'; delete p.heldUntilStep; }
      let g = 0;
      while ((s.phase !== 'WAIT_ROLL' || s.dayOpen) && s.phase !== 'SETTLEMENT' && g++ < 30) {
        if (['MOVING', 'CARD', 'END_TURN', 'WAIT_ROLL'].includes(s.phase)) s = step(s, adv(s)).state;
        else if (s.phase === 'BUY_DECISION') s = step(s, { type: 'host:pass' }).state;
        else if (s.phase === 'MINIGAME') s = tickMini(s, 60);
        for (const p of Object.values(s.players)) if (p.role === 'staff') { p.status = 'active'; delete p.heldUntilStep; }
      }
    }
    expect(rolls).toEqual(['p06', 'p02', 'p07', 'p03', 'p06', 'p04']);
    // left-out staff aren't ranked and can't trade
    expect(reduce(s, { type: 'stock:trade', playerId: 'p05', sector: 'TECH', qty: 1 }, cfg).error).toBe('not in this game');
    s = step(s, { type: 'host:settle' }).state;
    expect(s.result!.individual.map(i => i.id).sort()).toEqual(['p02', 'p03', 'p04', 'p06', 'p07']);
    expect(s.result!.teams).toHaveLength(2);
  });
  it('rejects a bad line-up and lets a latecomer join the end of a rotation', () => {
    let s = step(initState(cfg, 5), { type: 'host:start' }).state;
    expect(reduce(s, { type: 'host:setTeams', teams: [{ id: 'red', members: ['p02', 'p02'] }] }, cfg).error).toBe('listed twice');
    expect(reduce(s, { type: 'host:setTeams', teams: [{ id: 'red', members: [] }] }, cfg).error).toBe('empty line-up');
    expect(reduce(s, { type: 'host:setTeams', teams: [{ id: 'red', members: ['p01'] }] }, cfg).error).toBe('not staff');
    s = manual([{ id: 'red', members: ['p02'] }, { id: 'blue', members: ['p06'] }]);
    s = step(s, { type: 'host:assign', playerId: 'p05', teamId: 'red' }).state;
    expect(teamMembers(s, 'red').map(p => p.id)).toEqual(['p02', 'p05']);
    expect(reduce(s, { type: 'host:assign', playerId: 'p05', teamId: 'blue' }, cfg).error).toBe('already on a team');
  });
});

describe('buy decision', () => {
  /** Land the current team's roller on the first unowned land tile. */
  function atLand(seed: number) {
    let s = start(seed);
    const team = s.teams[s.currentTeam];
    const [roller, mate] = teamMembers(s, team.id);
    const tile = cfg.board.find(t => t.type === 'land')!;
    s.phase = 'MOVING'; s.rollerId = roller.id; s.pending = { kind: 'land', tileId: tile.id };
    s = reduce(s, { type: 'anim:done', step: s.step, phase: 'MOVING' }, cfg).state;
    return { s, roller, mate, tile };
  }
  it('has no time limit: nothing ends the decision but a choice', () => {
    const { s } = atLand(31);
    expect(s.phase).toBe('BUY_DECISION');
    expect(reduce(s, { type: 'land:timeout' as any, step: s.step }, cfg).state.phase).toBe('BUY_DECISION');
  });
  it('the roller can name a teammate who pays and owns the land', () => {
    const { s, roller, mate, tile } = atLand(32);
    const before = s.players[mate.id].cash;
    const r = reduce(s, { type: 'land:buy', playerId: roller.id, buyerId: mate.id, step: s.step }, cfg);
    expect(r.error).toBeUndefined();
    expect(r.state.players[mate.id].cash).toBe(before - tile.price!);
    expect(r.state.properties.find(p => p.tileId === tile.id)!.ownerId).toBe(mate.id);
  });
  it('only the roller names a buyer, and only a teammate who can pay', () => {
    const { s, roller, mate } = atLand(33);
    const other = Object.values(s.players).find(p => p.role === 'staff' && p.teamId && p.teamId !== roller.teamId)!;
    expect(reduce(s, { type: 'land:buy', playerId: mate.id, buyerId: mate.id, step: s.step }, cfg).error).toBe('only roller can pick the buyer');
    expect(reduce(s, { type: 'land:buy', playerId: roller.id, buyerId: other.id, step: s.step }, cfg).error).toBe('buyer not on this team');
    s.players[mate.id].cash = 0;
    expect(reduce(s, { type: 'land:buy', playerId: roller.id, buyerId: mate.id, step: s.step }, cfg).error).toBe('insufficient cash');
  });
});

describe('AI celebrity characters', () => {
  it('are all in the game and always AI-played', () => {
    const s = initState(cfg, 3);
    const fam = Object.values(s.players).filter(p => p.role === 'family');
    expect(fam.map(p => p.id)).toEqual(cfg.characters!.map(c => c.id));
    expect(fam.every(p => p.ai && p.cash === cfg.game.family!.startCash)).toBe(true);
  });
  it('trade on their own every so often; nobody can place orders for them', () => {
    let s = start(21);
    expect(reduce(s, { type: 'stock:trade', playerId: 'cook', sector: 'TECH', qty: 1 }, cfg).error).toBe('not an employee');
    for (let i = 0; i < 30; i++) {
      s = reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, cfg).state;
      s = finishTurn(s);
    }
    const aiTrades = s.log.filter(e => e.kind === 'trade' && e.ai);
    expect(aiTrades.length).toBeGreaterThan(10);
    // nobody goes into debt from AI orders
    for (const p of Object.values(s.players)) if (p.role === 'family') expect(p.cash).toBeGreaterThanOrEqual(0);
  });
  it('count as holders for Gary\'s impact but never in the ranking or minigames', () => {
    let s = start(22);
    for (const p of Object.values(s.players)) if (p.role !== 'boss') p.shares.SHIP = p.id === 'buffett' ? 10 : 0;
    s = step(s, { type: 'boss:open', playerId: 'p01', sector: 'SHIP', amount: 5000, side: 'short' }).state;
    expect(s.boss.records.at(-1)!.affected).toBe(1);
    s = step(s, { type: 'host:settle' }).state;
    expect(s.result!.individual.some(i => s.players[i.id].role === 'family')).toBe(false);
  });
  it('sit out team minigames', () => {
    for (let seed = 1; seed < 80; seed++) {
      let s = start(seed);
      const roller = teamMembers(s, s.teams[s.currentTeam].id)[0];
      const gameTile = cfg.board.find(t => t.type === 'game')!;
      s.phase = 'MOVING'; s.rollerId = roller.id; s.pending = { kind: 'land', tileId: gameTile.id };
      s = reduce(s, { type: 'anim:done', step: s.step, phase: 'MOVING' }, cfg).state;
      const m = s.minigame!;
      if (m.kind !== 'catch' && m.kind !== 'whack') continue;
      expect(m.participants.every(id => s.players[id].role === 'staff')).toBe(true);
      return;
    }
    throw new Error('no team minigame found in 80 seeds');
  });
});

describe('event card reveal', () => {
  it('lands face down: nothing happens until the host or the roller flips it', () => {
    let s = start(9);
    const team = s.teams[s.currentTeam];
    const roller = teamMembers(s, team.id)[0];
    const mate = teamMembers(s, team.id)[1];
    s.phase = 'MOVING'; s.rollerId = roller.id; s.pending = { kind: 'land', tileId: cfg.board.find(t => t.type === 'event')!.id };
    const logLen = s.log.length;
    s = reduce(s, { type: 'anim:done', step: s.step, phase: 'MOVING' }, cfg).state;
    expect(s.phase).toBe('CARD');
    expect(s.pending.kind).toBe('cardReveal');
    expect(s.lastCard).toBeNull();
    expect(s.log.slice(logLen).some(e => e.kind === 'card')).toBe(false);
    // a stale animation timer doesn't skip it
    s = reduce(s, { type: 'anim:done', step: s.step, phase: 'CARD' }, cfg).state;
    expect(s.pending.kind).toBe('cardReveal');
    expect(reduce(s, { type: 'card:reveal', playerId: mate.id }, cfg).error).toBe('not your card');
    s = reduce(s, { type: 'card:reveal', playerId: roller.id }, cfg).state;
    expect(s.lastCard).not.toBeNull();
    expect(s.log.some(e => e.kind === 'card')).toBe(true);
    expect(reduce(s, { type: 'card:reveal' }, cfg).error).toBe('no card to reveal');
    // face up: only the host's 繼續 closes it, a timer never does
    s = reduce(s, { type: 'anim:done', step: s.step, phase: 'CARD' }, cfg).state;
    expect(s.phase).toBe('CARD');
    expect(s.lastCard?.card?.id).toBe(s.lastCard?.cardId);
    const r = reduce(s, { type: 'host:cardClose' }, cfg);
    expect(r.state.phase).not.toBe('CARD');
    expect(r.fx.some(f => f.type === 'fx:cardClose')).toBe(true);
    expect(reduce(r.state, { type: 'host:cardClose' }, cfg).error).toBe('no card open');
  });
});

describe('daily prices', () => {
  // unset = one full round of the three teams; otherwise exactly game.turnsPerDay team turns
  it.each([[undefined, 6], [6, 3]] as const)('prices only drift when a new day opens (turnsPerDay %s → %i days in 18 turns)', (turnsPerDay, wantDays) => {
    // no hidden whale and no crowd impact: both move prices mid-day on purpose, like Gary
    const quiet: Config = { ...cfg, game: { ...cfg.game, turnsPerDay, whale: undefined, stock: { ...cfg.game.stock, crowdImpact: 0 } }, cards: cfg.cards.filter(c => !c.effects.some(e => e.type === 'stock')) };
    let s = initState(quiet, 31);
    s = reduce(s, { type: 'host:start' }, quiet).state;
    s = reduce(s, { type: 'host:drawTeams' }, quiet).state;
    s = reduce(s, { type: 'anim:done', step: 0, phase: 'TEAM_DRAW' }, quiet).state;
    const snap = () => SECTORS.map(x => s.stocks[x].price).join();
    let moved = 0, days = 0;
    for (let t = 0; t < 18; t++) {
      const before = snap(), round = s.round;
      s = reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, quiet).state;
      let g = 0;
      while ((s.phase !== 'WAIT_ROLL' || s.dayOpen) && g++ < 30) {
        if (s.phase === 'BUY_DECISION') s = reduce(s, { type: 'host:pass' }, quiet).state;
        else if (s.phase === 'MINIGAME') s = tickMini(s, 100);
        else s = reduce(s, adv(s), quiet).state;
      }
      if (s.round === round) expect(snap()).toBe(before);      // same day: frozen
      else { days++; if (snap() !== before) moved++; }          // new day: the market moved
    }
    expect(days).toBe(wantDays);
    expect(moved).toBe(wantDays);
  });
});

describe('saved decks', () => {
  it('skips card ids that are no longer in cards.json', () => {
    let s = start(3);
    s.deckGood = ['gone-1', 'gone-2']; s.deckOther = ['gone-3'];
    const team = s.teams[s.currentTeam];
    s.phase = 'MOVING'; s.rollerId = teamMembers(s, team.id)[0].id;
    s.pending = { kind: 'land', tileId: cfg.board.find(t => t.type === 'event')!.id };
    s = step(s, { type: 'anim:done', step: s.step, phase: 'MOVING' }).state;
    const r = step(s, { type: 'card:reveal' });
    expect(r.error).toBeUndefined();
    expect(cfg.cards.some(c => c.id === r.state.lastCard?.cardId)).toBe(true);
  });
});

describe('hidden whale', () => {
  /** play n full team turns, passing on land and skipping minigames */
  function play(s: GameState, n: number, c: Config = cfg) {
    const fx: any[] = [];
    for (let t = 0; t < n && s.phase !== 'SETTLEMENT'; t++) {
      let r = reduce(s, { type: 'turn:roll', playerId: roller(s), step: s.step }, c); s = r.state; fx.push(...r.fx);
      let g = 0;
      while ((s.phase !== 'WAIT_ROLL' || s.dayOpen) && s.phase !== 'SETTLEMENT' && g++ < 30) {
        if (s.phase === 'BUY_DECISION') r = reduce(s, { type: 'host:pass' }, c);
        else if (s.phase === 'MINIGAME') { s = tickMini(s, 100); continue; }
        else r = reduce(s, adv(s), c);
        s = r.state; fx.push(...r.fx);
      }
    }
    return { s, fx };
  }

  it('secretly picks a celebrity, off when disabled', () => {
    const s = initState(cfg, 7);
    expect(cfg.characters!.map(c => c.id)).toContain(s.whale!.id);
    expect(s.whale!.chips).toBe(cfg.game.whale!.startChips);
    const off: Config = { ...cfg, game: { ...cfg.game, whale: { ...cfg.game.whale!, enabled: 0 } } };
    expect(initState(off, 7).whale).toBeNull();
  });

  it('does not shift game randomness: same decks with or without a whale', () => {
    const off: Config = { ...cfg, game: { ...cfg.game, whale: undefined } };
    const a = initState(cfg, 9), b = initState(off, 9);
    expect(a.deckGood).toEqual(b.deckGood);
    expect(a.rngState).toBe(b.rngState);
  });

  it('accumulates, pumps, then dumps — at most once a day, on its own chip pool', () => {
    const fast: Config = { ...cfg, game: { ...cfg.game, turnsPerDay: 3 } };
    let s = initState(fast, 3);
    for (const a of [{ type: 'host:start' }, { type: 'host:drawTeams' }, { type: 'anim:done', step: 0, phase: 'TEAM_DRAW' }] as Action[]) s = reduce(s, a, fast).state;
    ({ s } = play(s, 60, fast));
    const w = s.whale!;
    const kinds = w.records.map(r => r.kind);
    expect(kinds.slice(0, 4)).toEqual(['accumulate', 'accumulate', 'accumulate', 'pump']);
    expect(kinds).toContain('dump');
    const days = w.records.map(r => r.round);
    expect(new Set(days).size).toBe(days.length);
    // the celebrity it hides behind keeps its ordinary wallet
    const p = s.players[w.id];
    expect(p.cash + SECTORS.reduce((a, x) => a + p.shares[x] * s.stocks[x].price, 0)).toBeLessThan(w.startChips);
    // quiet buys stay under the rumor line, the pump crosses it
    for (const r of w.records.filter(r => r.kind === 'accumulate')) expect(r.amount).toBeLessThan(cfg.game.boss.rumorThreshold);
    for (const r of w.records.filter(r => r.kind === 'pump')) expect(r.amount).toBeGreaterThanOrEqual(cfg.game.boss.rumorThreshold);
  });

  it('stays hidden from every snapshot and log, then is revealed at the settlement', () => {
    let { s } = play(start(3), 30);
    expect(s.whale!.records.length).toBeGreaterThan(0);
    expect(snapshotFor(s, 'screen').log.some((e: any) => e.kind === 'whaleTrade')).toBe(true);
    for (const v of ['screen', 'host', 'boss', s.whale!.id, roller(s)]) {
      const snap = snapshotFor(s, v);
      expect(snap.whale, v).toBeNull();
      // its pump-and-dump trades are logged without a name (its ordinary celebrity trades are logged as usual)
      for (const e of snap.log.filter((e: any) => e.kind === 'whaleTrade')) expect(e.player).toBeUndefined();
    }
    s = reduce(s, { type: 'host:settle' }, cfg).state;
    ({ s } = play(s, 3));
    expect(s.phase).toBe('SETTLEMENT');
    const rv = s.result!.whale!;
    expect(rv.id).toBe(s.whale!.id);
    expect(rv.name).toBe(s.players[rv.id].name);
    expect(rv.records.length).toBe(s.whale!.records.length);
    expect(snapshotFor(s, 'screen').whale).not.toBeNull();
  });
});

describe('roster', () => {
  const staffOf = (s: GameState) => Object.values(s.players).filter(p => p.role === 'staff');

  it('rosterError rejects bad ids, duplicates, celebrity ids, two bosses and unknown models', () => {
    const ok = cfg.players;
    expect(rosterError(ok, cfg.characters)).toBeNull();
    expect(rosterError([...ok, { ...ok[1] }], cfg.characters)).toMatch(/重複/);
    expect(rosterError([...ok, { id: 'Bad Id', name: 'x', role: 'staff', avatar: '' }], cfg.characters)).toMatch(/小寫/);
    expect(rosterError([...ok, { id: cfg.characters![0].id, name: 'x', role: 'staff', avatar: '' }], cfg.characters)).toMatch(/AI 名人/);
    expect(rosterError([...ok, { id: 'b2', name: 'x', role: 'boss', avatar: '' }], cfg.characters)).toMatch(/老闆/);
    expect(rosterError([...ok, { id: 'n1', name: 'x', role: 'staff', avatar: '', model: 'nope' }], cfg.characters, ['gary'])).toMatch(/模型/);
    expect(rosterError([...ok, { id: 'n1', name: '  ', role: 'staff', avatar: '' }], cfg.characters)).toMatch(/名字/);
  });

  it('lobby: adds, renames, re-models and removes players', () => {
    const s0 = initState(cfg, 1);
    const [boss, a, b, ...rest] = cfg.players;
    const players = [boss, { ...a, name: 'Renamed', model: 'gary' }, ...rest, { id: 'newbie', name: '新人', role: 'staff' as const, avatar: 'avatars/newbie.png' }];
    const r = reduce(s0, { type: 'host:roster', players }, cfg);
    expect(r.error).toBeUndefined();
    expect(r.state.players[b.id]).toBeUndefined();
    expect(r.state.players[a.id]).toMatchObject({ name: 'Renamed', model: 'gary' });
    expect(r.state.players.newbie).toMatchObject({ role: 'staff', teamId: null, cash: cfg.game.startCash });
    // clearing the model goes back to automatic
    const r2 = reduce(r.state, { type: 'host:roster', players: players.map(p => ({ ...p, model: undefined })) }, cfg);
    expect(r2.state.players[a.id].model).toBeUndefined();
  });

  it('mid-game: newcomers join teamless, team members and the boss cannot be removed', () => {
    const s = start();
    const onTeam = staffOf(s).find(p => p.teamId)!;
    const withNew = [...cfg.players, { id: 'late', name: 'Late', role: 'staff' as const, avatar: '' }];
    const r = reduce(s, { type: 'host:roster', players: withNew }, cfg);
    expect(r.state.players.late).toMatchObject({ teamId: null });
    expect(reduce(r.state, { type: 'host:assign', playerId: 'late', teamId: s.teams[0].id }, cfg).error).toBeUndefined();
    expect(reduce(s, { type: 'host:roster', players: cfg.players.filter(p => p.id !== onTeam.id) }, cfg).error).toMatch(/隊伍/);
    expect(reduce(s, { type: 'host:roster', players: cfg.players.filter(p => p.role !== 'boss') }, cfg).error).toMatch(/老闆/);
  });
});

describe('cash privacy in phone snapshots', () => {
  it('the roller picking a buyer sees teammates\' cash; nobody else sees others\' cash', () => {
    const s0 = start(5);
    const rid = nextRoller(s0, s0.teams[s0.currentTeam].id)!.id;
    const team = s0.players[rid].teamId!;
    const mate = Object.values(s0.players).find(p => p.role === 'staff' && p.teamId === team && p.id !== rid)!;
    const rival = Object.values(s0.players).find(p => p.role === 'staff' && p.teamId && p.teamId !== team)!;
    const s: GameState = { ...s0, phase: 'BUY_DECISION', rollerId: rid, pending: { kind: 'buy', tileId: 1, price: 500, allowProxy: true } as any };
    const roller = snapshotFor(s, rid);
    expect(roller.players[mate.id].cash).toBe(mate.cash);
    expect(roller.players[mate.id].shares.TECH).toBe(0);
    expect(roller.players[rival.id].cash).toBe(0);
    // the teammate doesn't see the roller's cash, and outside a buy decision nobody sees anyone's
    expect(snapshotFor(s, mate.id).players[rid].cash).toBe(0);
    expect(snapshotFor({ ...s, phase: 'WAIT_ROLL', pending: { kind: 'none' } }, rid).players[mate.id].cash).toBe(0);
  });
});
