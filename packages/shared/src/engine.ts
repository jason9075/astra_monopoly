import type {
  Action, BossRecord, Card, CardEffect, Config, Fx, GameConfig, GameState, Phase, Player, PlayerConfig, ReduceResult, Sector, Team,
  Tile, WhaleState,
} from './types';
import { SECTORS } from './types';
import { Rng } from './rng';
import { applyShock, backstory, bossImpact, crowdFill, crowdImpact, fluctuate, pGood, setPrice, updateCandle } from './stock';
import { familyDecision } from './family';
import { whaleDecision, whaleNet } from './whale';
import { DEFAULT_MINI_PRIZE, MINI_KINDS, dropBomb, gradeOf, initMini, miniInput, miniPayouts, miniScores, miniTick } from './minigame';

class EngineError extends Error {}
function fail(m: string): never { throw new EngineError(m); }

interface Ctx { s: GameState; cfg: Config; g: GameConfig; rng: Rng; fx: Fx[] }

const TEAM_META = [
  { id: 'red', name: '紅隊', color: '#e5484d' },
  { id: 'blue', name: '藍隊', color: '#3e63dd' },
  { id: 'green', name: '綠隊', color: '#30a46c' },
  { id: 'yellow', name: '黃隊', color: '#f5a524' },
  { id: 'pink', name: '粉紅隊', color: '#f472b6' },
] as const;
export const MIN_TEAMS = 2;
export const MAX_TEAMS = TEAM_META.length;

/** The empty teams a new game starts with: `game.teamCount` of them (default 3, clamped to 2–5). */
export function initialTeams(g: GameConfig): Team[] {
  const n = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, Math.round(g.teamCount ?? 3)));
  return TEAM_META.slice(0, n).map(t => ({ ...t, position: 0 }));
}
const zeroShares = (): Record<Sector, number> => ({ TECH: 0, FIN: 0, SHIP: 0, ENERGY: 0, TOUR: 0 });

/** A fresh staff / boss player from its roster entry. */
function newPlayer(p: PlayerConfig, g: GameConfig): Player {
  return {
    id: p.id, name: p.name, role: p.role, teamId: null, avatarUrl: p.avatar,
    cash: p.role === 'boss' ? g.boss.startChips : g.startCash, shares: zeroShares(), status: 'active', connected: false,
    ...(p.model ? { model: p.model } : {}),
  };
}

export function initState(cfg: Config, seed = Date.now() >>> 0): GameState {
  const g = cfg.game;
  const rng = new Rng(seed);
  const players: Record<string, Player> = {};
  for (const p of cfg.players) players[p.id] = newPlayer(p, g);
  // employees' family play celebrity characters; until someone claims one, the AI trades for it
  for (const ch of cfg.characters ?? []) {
    players[ch.id] = {
      id: ch.id, name: ch.name, role: 'family', teamId: null, avatarUrl: '', emoji: ch.emoji, ai: true,
      cash: g.family?.startCash ?? g.startCash, shares: zeroShares(), status: 'active', connected: false,
    };
  }
  const stocks = {} as GameState['stocks'];
  const past = new Rng((seed ^ 0x5eed5) >>> 0); // separate stream: the backstory never shifts game randomness
  for (const sec of SECTORS) {
    const open = g.stock.sectors[sec].open;
    stocks[sec] = { price: open, history: [open], candles: [...backstory(g, sec, past), { d: 0, o: open, h: open, l: open, c: open }] };
  }
  const whale = pickWhale(cfg, new Rng((seed ^ 0x3a1e5) >>> 0)); // own stream: on/off never shifts game randomness
  const good = cfg.cards.filter(c => c.tone === 'good').map(c => c.id);
  const other = cfg.cards.filter(c => c.tone !== 'good').map(c => c.id);
  return {
    phase: 'LOBBY', step: 0, round: 0, currentTeam: 0, rollerId: null,
    players, teams: initialTeams(g),
    properties: cfg.board.filter(t => t.type === 'land').map(t => ({ tileId: t.id, teamId: null, ownerId: null, level: 0, invested: 0 })),
    stocks, deckGood: rng.shuffle(good), deckOther: rng.shuffle(other), rngState: rng.state,
    pending: { kind: 'none' }, minigame: null, lastCard: null,
    boss: { nextTradeStep: 0, records: [], gifts: [] },
    whale,
    settleRequested: false, result: null, log: [], seq: 0,
  };
}

/** Secretly pick the celebrity the hidden whale hides behind (null when off or no celebrities). */
function pickWhale(cfg: Config, rng: Rng): WhaleState | null {
  const wc = cfg.game.whale;
  const chars = cfg.characters ?? [];
  if (!wc?.enabled || !chars.length) return null;
  return {
    id: chars[rng.int(chars.length)].id,
    chips: wc.startChips, startChips: wc.startChips, shares: zeroShares(),
    phase: 'accumulate', target: null, cost: 0, buys: 0, pumpRound: -1, peopleAtPump: 0,
    lastTradeRound: -1, records: [],
  };
}

// ---------- helpers ----------
const allStaff = (s: GameState) => Object.values(s.players).filter(p => p.role === 'staff');
/** Staff who are in this game (on a team). Anyone the host left out just watches. */
const staff = (s: GameState) => allStaff(s).filter(p => p.teamId);
const family = (s: GameState) => Object.values(s.players).filter(p => p.role === 'family');
/** Everyone whose shares Gary's moves hit: employees in the game plus their family. */
const holders = (s: GameState) => [...staff(s), ...family(s)];
const bossPlayer = (s: GameState) => Object.values(s.players).find(p => p.role === 'boss') ?? null;
/** A team's members in roll order (seat), the order the host lined them up in. */
export const teamMembers = (s: GameState, teamId: string) =>
  allStaff(s).filter(p => p.teamId === teamId).sort((a, b) => (a.seat ?? 1e9) - (b.seat ?? 1e9));
const members = teamMembers;
const active = (s: GameState, teamId: string) => members(s, teamId).filter(p => p.status === 'active');
const curTeam = (s: GameState) => s.teams[s.currentTeam];
const tileOf = (c: Ctx, id: number): Tile => c.cfg.board[id];
const propOf = (s: GameState, tileId: number) => s.properties.find(p => p.tileId === tileId)!;
/** Land counts at what its owner put in (purchase + upgrades). */
export const landValue = (s: GameState, p: Player) =>
  s.properties.reduce((a, x) => a + (x.ownerId === p.id ? x.invested : 0), 0);
/** Net worth = GF + stocks at market + own land. Shorts (negative shares) count against you. */
export const netWorth = (s: GameState, p: Player) =>
  p.cash + SECTORS.reduce((a, sec) => a + p.shares[sec] * s.stocks[sec].price, 0) + landValue(s, p);

function log(c: Ctx, kind: string, data: Record<string, any> = {}) {
  c.s.log.push({ seq: c.s.seq++, step: c.s.step, ...data, kind }); // kind last: data can't clobber it
}
function touchHistory(s: GameState, sec: Sector) {
  const h = s.stocks[sec].history; h[h.length - 1] = s.stocks[sec].price;
}
function nextHoldStep(s: GameState, teamId: string): number {
  const idx = s.teams.findIndex(t => t.id === teamId);
  const n = s.teams.length;
  return s.step + (((idx - s.currentTeam + n) % n) || n);
}
function setPhase(c: Ctx, phase: Phase) { c.s.phase = phase; }

/** Keep a team's board representative valid: if they're held, hand over to the next active
 *  teammate in member order (wrapping); if everyone is held, nobody stands on the board. */
export function ensureRep(s: GameState, teamId: string) {
  const team = s.teams.find(t => t.id === teamId);
  if (!team) return;
  const ms = members(s, teamId);
  const cur = ms.find(p => p.id === team.repId);
  if (cur && cur.status === 'active') return;
  const start = cur ? ms.indexOf(cur) : -1;
  for (let k = 1; k <= ms.length; k++) {
    const cand = ms[(start + k) % ms.length];
    if (cand.status === 'active') { team.repId = cand.id; return; }
  }
  team.repId = null;
}
/** Whose turn it is to roll for a team: members take turns in a fixed order, skipping held ones. */
export function nextRoller(s: GameState, teamId: string): Player | null {
  const team = s.teams.find(t => t.id === teamId);
  const ms = members(s, teamId);
  if (!team || !ms.length) return null;
  const start = team.rollIdx ?? 0;
  for (let k = 0; k < ms.length; k++) {
    const cand = ms[(start + k) % ms.length];
    if (cand.status === 'active') return cand;
  }
  return null;
}
/** Snapshot everyone's net worth for the settlement overview (one point per turn). */
function recordWealth(s: GameState) {
  const values: Record<string, number> = {};
  for (const p of Object.values(s.players)) values[p.id] = Math.round(netWorth(s, p));
  (s.wealth ??= []).push({ step: s.step, round: s.round, values });
}
const secs = (ms: number) => ms;
/** Animation timing shared with the main screen (dice settle, then one tile per STEP_MS). */
export const DICE_MS = 2200, STEP_MS = 350, ARRIVE_MS = 700;
/** How long the main screen shows a new day's market-open table; nobody rolls meanwhile. */
export const DAY_OPEN_MS = 5000;

// ---------- turn flow ----------
function doRoll(c: Ctx, rollerId: string | null) {
  const { s, g } = c;
  const team = curTeam(s);
  const dice: number[] = [];
  for (let i = 0; i < g.diceCount; i++) dice.push(1 + c.rng.int(6));
  const sum = dice.reduce((a, b) => a + b, 0);
  const N = c.cfg.board.length;
  const from = team.position;
  const to = (from + sum) % N;
  if (from + sum >= N) {
    for (const p of active(s, team.id)) p.cash += g.salary;
    log(c, 'salary', { team: team.id, amount: g.salary, to: active(s, team.id).map(p => p.id) });
  }
  team.position = to;
  s.rollerId = rollerId;
  if (rollerId) {
    team.repId = rollerId; // whoever rolled now represents the team on the board
    const ms = members(s, team.id);
    team.rollIdx = (ms.findIndex(p => p.id === rollerId) + 1) % ms.length; // next teammate's turn next time
  }
  s.pending = rollerId ? { kind: 'land', tileId: to } : { kind: 'none' };
  setPhase(c, 'MOVING');
  log(c, 'roll', { team: team.id, roller: rollerId, dice, from, to });
  c.fx.push({ type: 'fx:dice', team: team.id, roller: rollerId, dice, duration: secs(DICE_MS) });
  // the walk starts after the dice settle; wait for dice + every step + a beat on arrival before resolving the tile
  c.fx.push({ type: 'fx:move', team: team.id, from, to, steps: sum, duration: secs(DICE_MS + sum * STEP_MS + ARRIVE_MS) });
  c.fx.forEach(f => (f.phase = 'MOVING'));
}

function waitEnd(c: Ctx, fx?: Fx) {
  setPhase(c, 'END_TURN');
  c.s.pending = { kind: 'none' };
  if (fx) c.fx.push({ ...fx, phase: 'END_TURN' });
  else c.fx.push({ type: 'fx:wait', duration: 300, phase: 'END_TURN' });
}

function endTurn(c: Ctx) {
  const { s, g } = c;
  // release held players of the team whose turn just ended
  for (const p of members(s, curTeam(s).id)) {
    if (p.status !== 'active' && p.heldUntilStep !== undefined && p.heldUntilStep <= s.step) {
      c.fx.push({ type: 'fx:release', player: p.id, from: p.status, duration: 0 });
      p.status = 'active'; delete p.heldUntilStep;
      ensureRep(s, p.teamId!);
      log(c, 'release', { player: p.id });
    }
  }
  macroNews(c);
  familyAI(c);
  whaleAI(c, perDayOf(g) ? (s.dayTurns ?? 0) + 1 >= perDayOf(g) : s.currentTeam === s.teams.length - 1);
  s.step++;
  recordWealth(s);
  s.currentTeam = (s.currentTeam + 1) % s.teams.length;
  // a day is game.turnsPerDay team turns, or (unset) one full round of the teams
  const perDay = perDayOf(g);
  if (perDay) s.dayTurns = (s.dayTurns ?? 0) + 1;
  if (perDay ? s.dayTurns! >= perDay : s.currentTeam === 0) {
    // a new day opens a fresh candle, then the market moves once for the whole day (one random step per team turn,
    // batched) — prices stay put between rolls so nobody has to watch the board every turn. Cards and Gary still
    // move prices on the spot.
    if (perDay) s.dayTurns = 0;
    s.round++;
    for (const sec of SECTORS) updateCandle(s, sec);
    for (let k = 0; k < (perDay || s.teams.length); k++) fluctuate(s, g, c.rng);
    c.fx.push({ type: 'fx:newDay', round: s.round, duration: DAY_OPEN_MS });
    s.dayOpen = true;
  }
  s.rollerId = null; s.pending = { kind: 'none' }; s.minigame = null; s.lastCard = null;
  c.fx.push({ type: 'fx:stocks', duration: 0 });
  if (s.settleRequested) { s.dayOpen = false; return settle(c); }
  if (active(s, curTeam(s).id).length === 0 && members(s, curTeam(s).id).length > 0) {
    s.dayOpen = false; // nobody to hold back: the system rolls for a fully jailed team
    doRoll(c, null);
  } else {
    setPhase(c, 'WAIT_ROLL');
    c.fx.push({ type: 'fx:turn', team: curTeam(s).id, duration: 0 });
    // the server's fx timer ends the market-open table (anim:done in WAIT_ROLL), then rolling opens
    if (s.dayOpen) c.fx.push({ type: 'fx:wait', duration: DAY_OPEN_MS, phase: 'WAIT_ROLL' });
  }
}

/**
 * Market news: from day macroStartRound on, and at least macroGapDays after the previous item, a turn
 * end draws the next item off the news pile (Config.macro, reshuffled when empty) with probability
 * game.macroChance and moves those sectors on the spot. It stays on screen (state.news, carrying the
 * character's name and emoji) and holds the next roll until the host closes it.
 */
function macroNews(c: Ctx) {
  const { s, g } = c;
  const list = c.cfg.macro ?? [];
  // no rng draw when news is off: seeded games without news replay exactly as before
  if (!list.length || !g.macroChance) return;
  if (s.round < (g.macroStartRound ?? 3)) return;
  if (s.lastMacroRound !== undefined && s.round - s.lastMacroRound < (g.macroGapDays ?? 3)) return;
  if (c.rng.next() >= g.macroChance) return;
  if (!s.deckMacro?.length) s.deckMacro = c.rng.shuffle(list.map(m => m.id));
  const id = s.deckMacro.shift()!;
  const ev = list.find(m => m.id === id) ?? list[0];
  const moves = ev.effects.map(e => {
    const before = s.stocks[e.sector].price;
    applyShock(s, g, e.sector, e.pct); touchHistory(s, e.sector);
    return { sector: e.sector, pct: e.pct, before, after: s.stocks[e.sector].price };
  });
  const ch = c.cfg.characters?.find(x => x.id === ev.character);
  log(c, 'macro', { macro: ev.id, title: ev.title, character: ev.character });
  s.news = { id: ev.id, title: ev.title, text: ev.text, character: ev.character, name: ch?.name ?? ev.character, emoji: ch?.emoji ?? '📰', moves };
  s.lastMacroRound = s.round;
  c.fx.push({ type: 'fx:macro', ...s.news, duration: 0 });
}

const perDayOf = (g: GameConfig) => (g.turnsPerDay && g.turnsPerDay > 0 ? Math.round(g.turnsPerDay) : 0);

/** Chance the hidden whale acts at a given turn end, so it doesn't always strike on the day's first turn. */
const WHALE_TURN_CHANCE = 0.35;

/**
 * Hidden whale: at most once a day, at a random turn end (forced on the day's last turn), it places
 * its next pump-and-dump order. Fills like Gary (eats half its own impact) but on its own chip pool.
 * The log entry and the rumor flash carry no identity.
 */
function whaleAI(c: Ctx, lastTurnOfDay: boolean) {
  const { s, g } = c;
  const w = s.whale, wc = g.whale;
  // no rng draw when there is no whale: seeded games without one replay exactly as before
  if (!w || !wc || w.lastTradeRound >= s.round) return;
  if (!lastTurnOfDay && c.rng.next() >= WHALE_TURN_CHANCE) return;
  const opens = Object.fromEntries(SECTORS.map(x => [x, g.stock.sectors[x].open])) as Record<Sector, number>;
  const o = whaleDecision(s, w, wc, crowdHoldings(s), opens);
  if (!o) return;
  const price = s.stocks[o.sector].price;
  let shares: number, v: number, impact: number;
  if (o.side === 'buy') {
    const budget = Math.min(o.amount, w.chips);
    impact = bossImpact(budget, 'buy', g) * wc.impactRate;
    shares = Math.floor(budget / (price * (1 + impact / 2)));
    if (shares < 1) return;
    v = Math.round(shares * price * (1 + impact / 2));
    w.chips -= v; w.shares[o.sector] += shares; w.cost += v;
  } else {
    shares = w.shares[o.sector];
    impact = bossImpact(shares * price, 'sell', g) * wc.impactRate;
    v = Math.round(shares * price * (1 + impact / 2));
    w.chips += v; w.shares[o.sector] = 0; w.cost = 0;
  }
  setPrice(s, g, o.sector, price * (1 + impact)); touchHistory(s, o.sector);
  w.lastTradeRound = s.round;
  if (o.kind === 'accumulate') { w.target = o.sector; w.buys++; }
  else if (o.kind === 'pump') { w.target = o.sector; w.phase = 'hold'; w.pumpRound = s.round; w.peopleAtPump = crowdHoldings(s)[o.sector].people; }
  else { w.phase = 'accumulate'; w.target = null; w.buys = 0; }
  const rec = { round: s.round, kind: o.kind, sector: o.sector, side: o.side, amount: v, pctImpact: impact };
  w.records.push(rec);
  log(c, 'whaleTrade', { sector: o.sector, side: o.side, amount: v, pctImpact: impact });
  if (v >= g.boss.rumorThreshold) c.fx.push({ type: 'fx:rumor', duration: 0 });
}

/** Unclaimed family characters make their (personality-driven) move once per step. */
function familyAI(c: Ctx) {
  const chars = c.cfg.characters ?? [];
  if (!chars.length) return;
  const opens = Object.fromEntries(SECTORS.map(x => [x, c.g.stock.sectors[x].open])) as Record<Sector, number>;
  for (const ch of chars) {
    const p = c.s.players[ch.id];
    if (!p?.ai) continue;
    const o = familyDecision(c.s, p, ch, opens, c.rng);
    if (o) tradeStock(c, p, o.sector, o.qty, true);
  }
}

/** Buy (qty > 0) or sell at the current price. `soft` returns false instead of throwing (AI orders). */
function tradeStock(c: Ctx, p: Player, sector: Sector, qty: number, soft = false): boolean {
  const { s, g } = c;
  const before = s.stocks[sector].price;
  const price = crowdFill(before, qty, g);
  const value = Math.round(price * Math.abs(qty));
  const bad = (e: string) => { if (soft) return false; fail(e); return false; };
  if (qty > 0) {
    if (p.cash < 0 || p.cash < value) return bad('insufficient cash');
    p.cash -= value; p.shares[sector] += qty;
    p.cost = { ...p.cost, [sector]: (p.cost?.[sector] ?? 0) + value };
  } else {
    const held = p.shares[sector];
    if (held < -qty) return bad('not enough shares');
    p.cash += value; p.shares[sector] += qty;
    // selling keeps the average cost: drop the sold shares' share of the basis
    const { [sector]: basis = 0, ...rest } = p.cost ?? {};
    p.cost = p.shares[sector] ? { ...rest, [sector]: Math.round(basis * p.shares[sector] / held) } : rest;
  }
  const impact = crowdImpact(before * Math.abs(qty), qty > 0 ? 'buy' : 'sell', g);
  if (impact) { setPrice(s, g, sector, before * (1 + impact)); touchHistory(s, sector); }
  log(c, 'trade', { player: p.id, sector, qty, price, ...(p.ai ? { ai: true } : {}) });
  return true;
}

function resolveLanding(c: Ctx) {
  const { s, g } = c;
  const p = s.pending;
  if (p.kind !== 'land' || !s.rollerId) return endTurn(c);
  const tile = tileOf(c, p.tileId);
  const roller = s.players[s.rollerId];
  if (tile.type === 'land') {
    const prop = propOf(s, tile.id);
    const price = tile.price!;
    if (!prop.teamId) {
      s.pending = { kind: 'buy', tileId: tile.id, price, allowProxy: roller.cash < price || roller.cash < 0 };
      setPhase(c, 'BUY_DECISION'); // no time limit: the roller (or the host) decides
    } else if (prop.teamId === curTeam(s).id) {
      const owner = prop.ownerId ? s.players[prop.ownerId] : null;
      const cost = Math.floor(price * g.upgradeCostRate);
      if (owner && owner.status === 'active' && prop.level < g.maxLevel && owner.cash >= cost && owner.cash >= 0) {
        s.pending = { kind: 'upgrade', tileId: tile.id, cost, deciderId: owner.id };
        setPhase(c, 'BUY_DECISION');
      } else endTurn(c);
    } else payRent(c, tile);
  } else if (tile.type === 'event') promptCard(c);
  else if (tile.type === 'game') startMini(c);
  else endTurn(c);
}

function payRent(c: Ctx, tile: Tile) {
  const { s, g } = c;
  const prop = propOf(s, tile.id);
  const amount = Math.round(tile.price! * g.rentRate * Math.pow(g.rentMultiplier, prop.level));
  const payers = active(s, curTeam(s).id);
  const receivers = active(s, prop.teamId!);
  if (!payers.length || !receivers.length) return endTurn(c);
  const share = Math.ceil(amount / payers.length);
  const total = share * payers.length;
  for (const p of payers) p.cash -= share;
  const owner = receivers.find(r => r.id === prop.ownerId);
  const gains: Record<string, number> = {};
  if (owner) {
    const others = receivers.filter(r => r !== owner);
    const ownerBase = others.length ? Math.round(total * 0.5) : total;
    const each = others.length ? Math.floor((total - ownerBase) / others.length) : 0;
    const rem = others.length ? total - ownerBase - each * others.length : 0;
    gains[owner.id] = ownerBase + rem;
    for (const o of others) gains[o.id] = each;
  } else {
    const each = Math.floor(total / receivers.length);
    receivers.forEach((r, i) => (gains[r.id] = each + (i === 0 ? total - each * receivers.length : 0)));
  }
  for (const [id, v] of Object.entries(gains)) s.players[id].cash += v;
  log(c, 'rent', { tile: tile.id, amount, share, payers: payers.map(p => p.id), gains, fromTeam: curTeam(s).id, toTeam: prop.teamId });
  waitEnd(c, { type: 'fx:rent', tile: tile.id, amount: total, share, payers: payers.map(p => p.id), gains, fromTeam: curTeam(s).id, toTeam: prop.teamId, duration: secs(3500) });
}


/** Event tile: announce it and wait; the card is drawn only when someone presses 翻開. */
function promptCard(c: Ctx) {
  const { s } = c;
  s.pending = { kind: 'cardReveal' }; s.lastCard = null;
  setPhase(c, 'CARD');
  log(c, 'cardPrompt', { roller: s.rollerId });
  c.fx.push({ type: 'fx:cardPrompt', roller: s.rollerId, duration: 0 }); // no phase: nothing auto-advances
}

function drawCard(c: Ctx) {
  const { s, g } = c;
  const roller = s.players[s.rollerId!];
  const k = members(s, roller.teamId!).filter(p => p.cash < 0).length;
  const good = c.rng.next() < pGood(k, g);
  const key = good ? 'deckGood' : 'deckOther';
  const tone = good ? (x: Card) => x.tone === 'good' : (x: Card) => x.tone !== 'good';
  // ids left in a saved deck from an older cards.json are skipped; an empty pile is reshuffled
  let card: Card | undefined;
  while (!card) {
    if (s[key].length === 0) {
      const pool = c.cfg.cards.filter(tone);
      s[key] = c.rng.shuffle((pool.length ? pool : c.cfg.cards).map(x => x.id));
    }
    const id = s[key].shift()!;
    card = c.cfg.cards.find(x => x.id === id);
  }
  s.pending = { kind: 'card', cardId: card.id };
  s.lastCard = { cardId: card.id, rollerId: roller.id, effects: card.effects };
  const summary: Fx[] = [];
  const before = Object.fromEntries(Object.values(s.players).map(p => [p.id, p.cash]));
  for (const e of card.effects) applyEffect(c, e, roller, summary);
  const cash: Record<string, number> = {};
  for (const p of Object.values(s.players)) if (p.cash !== before[p.id]) cash[p.id] = p.cash - before[p.id];
  log(c, 'card', { card: card.id, title: card.title, roller: roller.id, cash });
  s.lastCard.card = card; s.lastCard.summary = summary;
  setPhase(c, 'CARD');
  // no phase: the card stays up until the host presses 繼續 (host:cardClose)
  c.fx.push({ type: 'fx:card', card, roller: roller.id, effects: summary, duration: 0 });
}

function targets(c: Ctx, e: { target: 'roller' | 'team' | 'all'; includeHeld?: boolean }, roller: Player): Player[] {
  const { s } = c;
  const incl = (p: Player) => e.includeHeld || p.status === 'active';
  if (e.target === 'roller') return [roller];
  if (e.target === 'team') return members(s, roller.teamId!).filter(incl);
  return staff(s).filter(incl);
}

function applyEffect(c: Ctx, e: CardEffect, roller: Player, summary: Fx[]) {
  const { s, g } = c;
  if (e.type === 'cash') {
    const ts = targets(c, e, roller);
    for (const p of ts) p.cash += e.amount;
    summary.push({ type: 'cash', amount: e.amount, players: ts.map(p => p.id), duration: 0 });
  } else if (e.type === 'stock') {
    const before = s.stocks[e.sector].price;
    applyShock(s, g, e.sector, e.pct); touchHistory(s, e.sector);
    summary.push({ type: 'stock', sector: e.sector, pct: e.pct, before, after: s.stocks[e.sector].price, duration: 0 });
  } else if (e.type === 'jail' || e.type === 'hospital') {
    const ts = targets(c, { target: e.target }, roller).filter(p => p.status === 'active');
    for (const p of ts) {
      p.status = e.type; p.heldUntilStep = nextHoldStep(s, p.teamId!);
      ensureRep(s, p.teamId!);
      if (e.type === 'hospital') p.cash -= g.hospitalFee;
    }
    summary.push({ type: e.type, players: ts.map(p => p.id), fee: e.type === 'hospital' ? g.hospitalFee : 0, duration: 0 });
  } else if (e.type === 'move') {
    const team = curTeam(s); const N = c.cfg.board.length;
    const raw = team.position + e.steps;
    if (raw >= N) for (const p of active(s, team.id)) p.cash += g.salary;
    team.position = ((raw % N) + N) % N;
    summary.push({ type: 'move', steps: e.steps, to: team.position, duration: 0 });
  } else if (e.type === 'boss') {
    const b = bossPlayer(s); if (b) b.cash += e.amount;
    summary.push({ type: 'boss', amount: e.amount, duration: 0 });
  }
}

function startMini(c: Ctx) {
  const { s } = c;
  const roller = s.players[s.rollerId!];
  const kind = MINI_KINDS[c.rng.int(MINI_KINDS.length)];
  const team = active(s, roller.teamId!).map(p => p.id);
  const boss = bossPlayer(s);
  let parts = team;
  if (kind === 'rps') parts = boss ? [roller.id, boss.id] : [roller.id];
  const m = initMini(kind, parts, roller.id, roller.teamId!, c.rng.int(2 ** 31));
  m.elapsed = -3; // intro countdown
  if (kind === 'physical') {
    // the roller's whole team competes among themselves (the host decides who gets what, so
    // members in jail or hospital are listed too); tiers are the same money as the S / A / B grades
    const z = c.g.minigamePrize ?? DEFAULT_MINI_PRIZE;
    m.elapsed = 0;
    m.participants = members(s, roller.teamId!).map(p => p.id);
    m.data.tiers = [z.S, z.A, z.B];
  }
  s.minigame = m; s.pending = { kind: 'game' };
  setPhase(c, 'MINIGAME');
  log(c, 'minigame', { game: kind, participants: parts });
  c.fx.push({ type: 'fx:minigame', kind, participants: parts, duration: 0 });
}

function finishMini(c: Ctx) {
  const { s } = c;
  const m = s.minigame!;
  const boss = bossPlayer(s);
  const pay = miniPayouts(m, boss?.id ?? null, c.g.minigamePrize);
  for (const [id, v] of Object.entries(pay)) s.players[id].cash += v;
  const scores = miniScores(m);
  const grades = Object.fromEntries(Object.entries(scores).map(([id, sc]) => [id, gradeOf(m.kind, sc)]));
  log(c, 'minigameResult', { game: m.kind, payouts: pay, scores, grades });
  waitEnd(c, { type: 'fx:miniResult', kind: m.kind, payouts: pay, scores, grades, duration: secs(5000) });
}

// ---------- settlement ----------
function settle(c: Ctx) {
  const { s, g } = c;
  const nets = () => staff(s).map(p => {
    const stockValue = SECTORS.reduce((a, sec) => a + p.shares[sec] * s.stocks[sec].price, 0);
    const land = landValue(s, p);
    return { id: p.id, name: p.name, net: Math.round(p.cash + stockValue + land), cash: p.cash, stockValue: Math.round(stockValue), landValue: land };
  }).sort((a, b) => b.net - a.net);
  // members' nets already include the land they own
  const teamTotal = (list: { id: string; net: number }[], id: string) =>
    list.filter(i => s.players[i.id].teamId === id).reduce((a, i) => a + i.net, 0);
  // team bonus: the top team by pre-bonus total (ties all win) pays every member into cash, then everything is recounted
  const bonus = Math.max(0, g.teamBonus ?? 0);
  const before = nets();
  const best = Math.max(...s.teams.map(t => teamTotal(before, t.id)));
  const winners = new Set(bonus && before.length ? s.teams.filter(t => teamTotal(before, t.id) === best).map(t => t.id) : []);
  for (const p of staff(s)) if (p.teamId && winners.has(p.teamId)) p.cash += bonus;
  const individual = nets().map(i => (winners.has(s.players[i.id].teamId ?? '') ? { ...i, bonus } : i));
  const teams = s.teams.map(t => {
    const propValue = s.properties.filter(p => p.teamId === t.id).reduce((a, p) => a + p.invested, 0);
    const total = teamTotal(individual, t.id);
    const won = winners.has(t.id) ? bonus * individual.filter(i => s.players[i.id].teamId === t.id).length : 0;
    return { id: t.id, name: t.name, total, propValue, ...(won ? { bonus: won } : {}) };
  }).sort((a, b) => b.total - a.total);
  const w = s.whale;
  const ch = w ? s.players[w.id] : null;
  s.result = {
    individual, teams,
    ...(w && ch ? { whale: { id: w.id, name: ch.name, emoji: ch.emoji ?? '🕵️', startChips: w.startChips, net: Math.round(whaleNet(s, w)), records: w.records } } : {}),
  };
  if (s.wealth?.length && s.wealth[s.wealth.length - 1].step === s.step) s.wealth.pop();
  if (s.wealth) recordWealth(s); // final point at settlement prices
  s.settleRequested = false; s.pending = { kind: 'none' }; s.minigame = null;
  setPhase(c, 'SETTLEMENT');
  log(c, 'settlement');
  c.fx.push({ type: 'fx:settlement', duration: 0 });
}

/**
 * Shuffle for the round-robin deal (i-th id → team i % teamCount). Reshuffles, a bounded number of
 * times, until no drawApart pair lands on the same team; without rules it is a single shuffle.
 * Shared by the engine's draw and the screen's random line-up so both honour game.drawApart.
 */
export function dealOrder<T extends string>(
  ids: T[], teamCount: number, drawApart: Record<string, string[]> | undefined, shuffle: (a: T[]) => T[],
): T[] {
  const rules = Object.entries(drawApart ?? {});
  const ok = (order: T[]) => {
    const team = new Map<string, number>(order.map((id, i) => [id, i % teamCount]));
    return rules.every(([a, bs]) => !team.has(a) || bs.every(b => !team.has(b) || team.get(a) !== team.get(b)));
  };
  let order = shuffle(ids);
  for (let i = 0; i < 500 && !ok(order); i++) order = shuffle(ids);
  return order;
}

/** Gary, checked for a trade on `sector` now (market open, cooldown over). */
function bossTrader(c: Ctx, playerId: string, sector: Sector): Player {
  const { s } = c;
  if (!TRADE_PHASES.includes(s.phase)) fail('market closed');
  const b = s.players[playerId];
  if (!b || b.role !== 'boss') fail('boss only');
  if (s.step < (s.boss.nextTradeStep ?? 0)) fail('cooldown');
  if (!SECTORS.includes(sector)) fail('bad order');
  return b;
}

/**
 * Fill one of Gary's orders: moves the price by his impact, fills at the before/after average,
 * starts the cooldown and records it (rumor fx on a big one). Only an opening buy checks cash: a close
 * always goes through. `entry` (a close's average entry price) adds the realised pnl to the record.
 * `size` is the GF the order is judged by for impact and the rumor (default: shares at the quote).
 */
function bossFill(
  c: Ctx, b: Player, sector: Sector, side: 'buy' | 'sell', shares: number, kind: 'open' | 'close',
  { entry, size }: { entry?: number; size?: number } = {},
): { rec: BossRecord; fill: number } {
  const { s, g } = c;
  const price = s.stocks[sector].price;
  const v0 = size ?? shares * price;
  const impact = bossImpact(Math.round(v0), side, g);
  const fill = price * (1 + impact / 2);
  const v = Math.round(shares * fill);
  if (side === 'buy' && kind === 'open' && b.cash < v) fail('not enough chips');
  const emp = holders(s); // employees and their family both feel the whale
  const heldByCrowd = emp.reduce((x, p) => x + p.shares[sector], 0);
  b.cash += side === 'buy' ? -v : v;
  b.shares[sector] += side === 'buy' ? shares : -shares;
  setPrice(s, g, sector, price * (1 + impact)); touchHistory(s, sector);
  const after = s.stocks[sector].price;
  s.boss.nextTradeStep = s.step + (g.boss.cooldownTurns ?? 3);
  const rec: BossRecord = {
    step: s.step, round: s.round, sector, side, amount: v, priceBefore: price, pctImpact: impact, kind,
    affected: emp.filter(p => p.shares[sector] > 0).length, empDelta: Math.round(heldByCrowd * (after - price)),
    // a long closes by selling (gains when the fill is above entry), a short by buying back
    ...(entry !== undefined ? { pnl: Math.round((side === 'sell' ? 1 : -1) * shares * (fill - entry)) } : {}),
  };
  s.boss.records.push(rec);
  log(c, 'bossTrade', rec);
  if (v0 >= g.boss.rumorThreshold) c.fx.push({ type: 'fx:rumor', duration: 0 });
  return { rec, fill };
}

// ---------- reducer ----------
const TRADE_PHASES: Phase[] = ['TEAM_DRAW', 'WAIT_ROLL', 'MOVING', 'BUY_DECISION', 'CARD', 'MINIGAME', 'END_TURN'];

export function reduce(prev: GameState, action: Action, cfg: Config): ReduceResult {
  const s = structuredClone(prev);
  const c: Ctx = { s, cfg, g: cfg.game, rng: new Rng(s.rngState), fx: [] };
  try {
    run(c, action);
  } catch (e) {
    if (e instanceof EngineError) return { state: prev, fx: [], error: e.message };
    throw e;
  }
  s.rngState = c.rng.state;
  return { state: s, fx: c.fx };
}

function run(c: Ctx, a: Action) {
  const { s, g } = c;
  switch (a.type) {
    case 'conn': {
      const p = s.players[a.playerId]; if (!p) fail('no such player');
      p.connected = a.connected; return;
    }
    case 'host:start':
      if (s.phase !== 'LOBBY') fail('not in lobby');
      setPhase(c, 'TEAM_DRAW'); return;
    case 'host:drawTeams': {
      if (s.phase !== 'TEAM_DRAW') fail('not drawing');
      if (staff(s).length) fail('already drawn');
      const order = dealOrder(allStaff(s).map(p => p.id), s.teams.length, c.g.drawApart, a => c.rng.shuffle(a));
      order.forEach((id, i) => { s.players[id].teamId = s.teams[i % s.teams.length].id; s.players[id].seat = Math.floor(i / s.teams.length); });
      // each team starts with a random member standing on the board, and they roll first
      for (const t of s.teams) {
        const ms = members(s, t.id);
        const k = ms.length ? c.rng.int(ms.length) : 0;
        t.repId = ms.length ? ms[k].id : null; t.rollIdx = k;
      }
      s.wealth = []; recordWealth(s);
      log(c, 'teamDraw', { teams: Object.fromEntries(s.teams.map(t => [t.id, members(s, t.id).map(p => p.id)])) });
      c.fx.push({ type: 'fx:teamDraw', order, duration: secs(6000), phase: 'TEAM_DRAW' });
      return;
    }
    case 'host:setTeams': {
      if (s.phase !== 'TEAM_DRAW') fail('not drawing');
      if (staff(s).length) fail('already drawn');
      const seen = new Set<string>();
      const lineup = (a.teams ?? []).map(t => {
        const team = s.teams.find(x => x.id === t.id);
        if (!team) fail('unknown team');
        for (const id of t.members) {
          if (s.players[id]?.role !== 'staff') fail('not staff');
          if (seen.has(id)) fail('listed twice');
          seen.add(id);
        }
        return { team: team!, ids: t.members };
      }).filter(x => x.ids.length);
      if (!lineup.length) fail('empty line-up');
      if (new Set(lineup.map(x => x.team.id)).size !== lineup.length) fail('team listed twice');
      for (const p of allStaff(s)) { p.teamId = null; delete p.seat; }
      for (const { team, ids } of lineup) ids.forEach((id, i) => { s.players[id].teamId = team.id; s.players[id].seat = i; });
      // turn order follows the line-up; teams nobody joined sit this game out
      s.teams = lineup.map(x => x.team);
      s.currentTeam = 0;
      for (const t of s.teams) { t.repId = members(s, t.id)[0].id; t.rollIdx = 0; } // first in line stands on the board and rolls first
      s.wealth = []; recordWealth(s);
      log(c, 'teamDraw', { manual: true, teams: Object.fromEntries(s.teams.map(t => [t.id, members(s, t.id).map(p => p.id)])) });
      // reveal row by row (1st of every team, then 2nd, ...)
      const longest = Math.max(...lineup.map(x => x.ids.length));
      const order = Array.from({ length: longest }, (_, i) => lineup.map(x => x.ids[i]).filter(Boolean)).flat();
      c.fx.push({ type: 'fx:teamDraw', order, duration: secs(Math.min(6000, 1500 + order.length * 250)), phase: 'TEAM_DRAW' });
      return;
    }
    case 'host:assign': {
      if (['LOBBY', 'TEAM_DRAW', 'SETTLEMENT'].includes(s.phase)) fail('not now');
      const p = s.players[a.playerId], team = s.teams.find(t => t.id === a.teamId);
      if (!p || p.role !== 'staff') fail('not staff');
      if (p.teamId) fail('already on a team');
      if (!team) fail('unknown team');
      const ms = members(s, team.id);
      p.teamId = team.id; p.seat = ms.length ? (ms[ms.length - 1].seat ?? ms.length - 1) + 1 : 0;
      if (!team.repId) ensureRep(s, team.id);
      log(c, 'assign', { player: p.id, team: team.id });
      return;
    }
    case 'host:roster': {
      // shape is checked by rosterError on the server; here only what depends on the running game
      const next = new Map(a.players.map(p => [p.id, p]));
      const gone = Object.values(s.players).filter(p => p.role !== 'family' && !next.has(p.id));
      const playing = gone.find(p => p.teamId);
      if (playing) fail(`${playing.name} 已經在隊伍裡,這局結束(重新開始)後才能移除`);
      if (gone.some(p => p.role === 'boss')) fail('老闆不能移除');
      if (a.players.some(p => p.role === 'boss' && s.players[p.id] && s.players[p.id].role !== 'boss')) fail('不能把員工改成老闆');
      if (a.players.some(p => p.role === 'staff' && s.players[p.id]?.role === 'boss')) fail('不能把老闆改成員工');
      const added = a.players.filter(p => !s.players[p.id]).map(p => p.id);
      for (const p of gone) delete s.players[p.id];
      for (const pc of a.players) {
        const p = s.players[pc.id];
        // newcomers mid-game join without a team; the host puts them in with 加人
        if (!p) { s.players[pc.id] = newPlayer(pc, g); continue; }
        p.name = pc.name; p.avatarUrl = pc.avatar;
        if (pc.model) p.model = pc.model; else delete p.model;
      }
      log(c, 'roster', { added, removed: gone.map(p => p.id) });
      return;
    }
    case 'host:pause':
      if (['LOBBY', 'PAUSED', 'SETTLEMENT'].includes(s.phase)) fail('cannot pause');
      s.pausedFrom = s.phase; setPhase(c, 'PAUSED'); return;
    case 'host:resume': {
      if (s.phase !== 'PAUSED' || !s.pausedFrom) fail('not paused');
      const from = s.pausedFrom; delete s.pausedFrom; setPhase(c, from);
      if (['MOVING', 'CARD', 'END_TURN', 'TEAM_DRAW'].includes(from) || (from === 'WAIT_ROLL' && s.dayOpen))
        c.fx.push({ type: 'fx:resume', duration: 600, phase: from });
      return;
    }
    case 'host:settle':
      if (s.phase === 'SETTLEMENT') fail('already settled');
      if (['LOBBY', 'TEAM_DRAW', 'WAIT_ROLL', 'PAUSED'].includes(s.phase)) settle(c);
      else s.settleRequested = true;
      return;
    case 'turn:roll': {
      if (s.phase !== 'WAIT_ROLL') fail('not waiting for roll');
      if (s.news) fail('news open');
      if (s.dayOpen) fail('market opening');
      if (a.step !== s.step) fail('stale');
      const p = s.players[a.playerId];
      if (!p || p.role !== 'staff' || p.teamId !== curTeam(s).id || p.status !== 'active') fail('not allowed to roll');
      if (nextRoller(s, p.teamId!)?.id !== p.id) fail('not your turn to roll');
      doRoll(c, p.id); return;
    }
    case 'anim:done': {
      if (a.step !== s.step || a.phase !== s.phase) return; // stale timer
      if (s.phase === 'TEAM_DRAW') { setPhase(c, 'WAIT_ROLL'); c.fx.push({ type: 'fx:turn', team: curTeam(s).id, duration: 0 }); }
      else if (s.phase === 'WAIT_ROLL') s.dayOpen = false; // market-open table done: rolling opens
      else if (s.phase === 'MOVING') resolveLanding(c);
      else if (s.phase === 'CARD' && s.pending.kind === 'cardReveal') return; // still face down: wait for 翻開
      else if (s.phase === 'CARD' && s.pending.kind === 'card') return; // face up: wait for the host's 繼續
      else if (s.phase === 'CARD' || s.phase === 'END_TURN') endTurn(c);
      return;
    }
    case 'land:buy': {
      const pd = s.pending;
      if (s.phase !== 'BUY_DECISION' || pd.kind !== 'buy' || a.step !== s.step) fail('nothing to buy');
      const onTeam = (x: Player | undefined): x is Player => !!x && x.role === 'staff' && x.teamId === curTeam(s).id && x.status === 'active';
      const actor = s.players[a.playerId];
      if (!onTeam(actor)) fail('not on this team');
      // the roller may name any active teammate to pay for (and own) the land; without a name it's the actor
      if (a.buyerId && actor.id !== s.rollerId) fail('only roller can pick the buyer');
      const p = a.buyerId ? s.players[a.buyerId] : actor;
      if (!onTeam(p)) fail('buyer not on this team');
      if (actor.id !== s.rollerId && !pd.allowProxy) fail('only roller can decide');
      if (p.cash < 0 || p.cash < pd.price) fail('insufficient cash');
      p.cash -= pd.price;
      const prop = propOf(s, pd.tileId);
      prop.teamId = p.teamId; prop.ownerId = p.id; prop.invested = pd.price;
      log(c, 'buy', { tile: pd.tileId, by: p.id, price: pd.price });
      waitEnd(c, { type: 'fx:buy', tile: pd.tileId, by: p.id, price: pd.price, duration: 1800 });
      return;
    }
    case 'land:pass': {
      const pd = s.pending;
      if (s.phase !== 'BUY_DECISION' || a.step !== s.step) fail('nothing pending');
      const who = pd.kind === 'upgrade' ? pd.deciderId : s.rollerId;
      if (a.playerId !== who) fail('not your decision');
      endTurn(c); return;
    }
    // ---- host decides on a team's behalf (phones lost, people away from their phone)
    case 'host:buy': {
      const pd = s.pending;
      if (s.phase !== 'BUY_DECISION' || pd.kind !== 'buy') fail('nothing to buy');
      const team = curTeam(s).id;
      const can = (p: Player) => p.role === 'staff' && p.teamId === team && p.status === 'active' && p.cash >= 0 && p.cash >= pd.price;
      const roller = s.rollerId ? s.players[s.rollerId] : null;
      // the roller pays if they can; otherwise the richest teammate who can afford it (same rule as phone proxy-buy)
      const buyer = roller && can(roller) ? roller
        : pd.allowProxy ? active(s, team).filter(can).sort((a, b) => b.cash - a.cash)[0] : undefined;
      if (!buyer) fail('nobody on the team can afford it');
      return run(c, { type: 'land:buy', playerId: buyer.id, step: s.step });
    }
    case 'host:pass': {
      const pd = s.pending;
      if (s.phase !== 'BUY_DECISION') fail('nothing pending');
      const who = pd.kind === 'upgrade' ? pd.deciderId : s.rollerId;
      if (!who) fail('nothing pending');
      return run(c, { type: 'land:pass', playerId: who, step: s.step });
    }
    case 'host:upgrade': {
      const pd = s.pending;
      if (s.phase !== 'BUY_DECISION' || pd.kind !== 'upgrade') fail('nothing to upgrade');
      return run(c, { type: 'land:upgrade', playerId: pd.deciderId, step: s.step });
    }
    case 'land:upgrade': {
      const pd = s.pending;
      if (s.phase !== 'BUY_DECISION' || pd.kind !== 'upgrade' || a.step !== s.step) fail('nothing to upgrade');
      if (a.playerId !== pd.deciderId) fail('only the owner decides');
      const p = s.players[a.playerId];
      if (p.status !== 'active') fail('owner is held');
      if (p.cash < 0 || p.cash < pd.cost) fail('insufficient cash');
      p.cash -= pd.cost;
      const prop = propOf(s, pd.tileId); prop.level = (prop.level + 1) as 1 | 2; prop.invested += pd.cost;
      log(c, 'upgrade', { tile: pd.tileId, by: p.id, cost: pd.cost, level: prop.level });
      waitEnd(c, { type: 'fx:upgrade', tile: pd.tileId, by: p.id, level: prop.level, duration: 1800 });
      return;
    }
    case 'stock:trade': {
      if (!TRADE_PHASES.includes(s.phase)) fail('market closed');
      const p = s.players[a.playerId];
      // celebrity characters trade only through the AI (tradeStock), never from a socket
      if (!p || p.role !== 'staff') fail('not an employee');
      if (!p.teamId) fail('not in this game');
      if (p.status === 'jail') fail('assets frozen');
      if (!Number.isInteger(a.qty) || a.qty === 0 || !SECTORS.includes(a.sector)) fail('bad order');
      tradeStock(c, p, a.sector, a.qty);
      return;
    }
    case 'boss:open': {
      const b = bossTrader(c, a.playerId, a.sector);
      if (a.side !== 'long' && a.side !== 'short') fail('bad order');
      if (!(a.amount > 0)) fail('bad order');
      if (g.boss.maxTrade && a.amount > g.boss.maxTrade) fail('over trade limit');
      const held = b.shares[a.sector];
      if (a.side === 'long' ? held < 0 : held > 0) fail('close first');
      const price = s.stocks[a.sector].price;
      let shares: number;
      // a long is judged by the amount asked (its impact is set before shrinking to fit the fill)
      const size = a.side === 'long' ? a.amount : undefined;
      if (a.side === 'long') {
        // the whale eats his own impact: sized so the average fill fits the amount
        const est = Math.floor(a.amount / price);
        shares = Math.floor(a.amount / (price * (1 + bossImpact(Math.round(est * price), 'buy', g) / 2)));
      } else {
        // the short limit is a fixed share count (shortLimit at the opening price), so a falling price doesn't widen it
        const maxShort = Math.floor((g.boss.shortLimit ?? 0) / g.stock.sectors[a.sector].open);
        shares = Math.min(Math.floor(a.amount / price), maxShort + held);
        if (shares < 1 && Math.floor(a.amount / price) >= 1) fail('over short limit');
      }
      if (shares < 1) fail('amount too small');
      const { fill } = bossFill(c, b, a.sector, a.side === 'long' ? 'buy' : 'sell', shares, 'open', { size });
      const avg = (s.boss.avg ??= {});
      const was = Math.abs(held);
      avg[a.sector] = ((avg[a.sector] ?? fill) * was + fill * shares) / (was + shares);
      return;
    }
    case 'boss:close': {
      const b = bossTrader(c, a.playerId, a.sector);
      const held = b.shares[a.sector];
      if (!held) fail('no position');
      if (!(a.fraction > 0 && a.fraction <= 1)) fail('bad order');
      const price = s.stocks[a.sector].price;
      // capped at maxTrade like an open: impact is capped per order, so one huge close would undo
      // several capped pumps for a fraction of their price move
      const cap = g.boss.maxTrade ? Math.max(1, Math.floor(g.boss.maxTrade / price)) : Infinity;
      const qty = Math.min(cap, Math.abs(held), Math.max(1, Math.round(Math.abs(held) * a.fraction)));
      const entry = s.boss.avg?.[a.sector] ?? price; // old saves have no average: count from here
      bossFill(c, b, a.sector, held > 0 ? 'sell' : 'buy', qty, 'close', { entry });
      if (!b.shares[a.sector] && s.boss.avg) delete s.boss.avg[a.sector];
      return;
    }
    case 'boss:gift': {
      const b = s.players[a.playerId];
      if (!b || b.role !== 'boss') fail('boss only');
      if (!TRADE_PHASES.includes(s.phase) && s.phase !== 'PAUSED') fail('not now');
      const amt = Math.floor(a.amount);
      if (!(amt > 0) || b.cash < amt) fail('bad amount');
      const team = s.teams.find(t => t.id === a.to);
      const recv = team ? members(s, team.id) : [s.players[a.to]].filter(p => p && p.role === 'staff' && p.teamId);
      if (!recv.length) fail('no recipient');
      const each = Math.floor(amt / recv.length);
      const got: Record<string, number> = {};
      recv.forEach((p, i) => { got[p.id] = each + (i === 0 ? amt - each * recv.length : 0); p.cash += got[p.id]; });
      b.cash -= amt;
      s.boss.gifts.push({ step: s.step, to: a.to, amount: amt });
      log(c, 'gift', { to: a.to, amount: amt, recipients: recv.map(p => p.id), got });
      c.fx.push({ type: 'fx:gift', to: a.to, amount: amt, recipients: recv.map(p => p.id), duration: 0 });
      return;
    }
    case 'boss:bomb': {
      if (s.phase !== 'MINIGAME' || !s.minigame) fail('no game');
      if (s.players[a.playerId]?.role !== 'boss') fail('boss only');
      if (!dropBomb(s.minigame, a.x)) fail('cannot bomb now');
      return;
    }
    case 'mg:input': {
      if (s.phase !== 'MINIGAME' || !s.minigame) return;
      miniInput(s.minigame, a.playerId, a.data, bossPlayer(s)?.id ?? null);
      if (s.minigame.finished) finishMini(c);
      return;
    }
    case 'host:cardClose': {
      if (s.phase !== 'CARD' || s.pending.kind !== 'card') fail('no card open');
      // arrest scenes etc. start from this moment, once the overlay is gone
      c.fx.push({ type: 'fx:cardClose', effects: s.lastCard?.summary ?? [], duration: 0 });
      endTurn(c);
      return;
    }
    case 'host:newsClose': {
      if (!s.news) fail('no news open');
      s.news = null;
      c.fx.push({ type: 'fx:newsClose', duration: 0 });
      return;
    }
    case 'card:reveal': {
      if (s.phase !== 'CARD' || s.pending.kind !== 'cardReveal') fail('no card to reveal');
      if (a.playerId && a.playerId !== s.rollerId) fail('not your card');
      s.pending = { kind: 'none' };
      drawCard(c);
      return;
    }
    case 'host:miniStart': {
      if (s.phase !== 'MINIGAME' || !s.minigame) fail('no minigame');
      if (s.minigame.started !== false) fail('already started');
      s.minigame.started = true; s.minigame.elapsed = -3; // 3-2-1 countdown
      c.fx.push({ type: 'fx:miniStart', kind: s.minigame.kind, duration: 0 });
      return;
    }
    case 'host:miniAward': {
      const m = s.minigame;
      if (s.phase !== 'MINIGAME' || m?.kind !== 'physical') fail('no physical game');
      const ok = [0, ...m!.data.tiers];
      const prizes = Object.fromEntries(m!.participants.map(id => [id, a.prizes?.[id] ?? 0]));
      if (!Object.values(prizes).every(v => ok.includes(v))) fail('bad prize');
      const pay = Object.fromEntries(Object.entries(prizes).filter(([, v]) => v));
      for (const [id, v] of Object.entries(pay)) s.players[id].cash += v;
      m!.data.prizes = prizes; m!.finished = true;
      log(c, 'minigameResult', { game: m!.kind, payouts: pay });
      waitEnd(c, { type: 'fx:miniResult', kind: m!.kind, payouts: pay, duration: secs(5000) });
      return;
    }
    case 'mg:tick': {
      // nothing runs on a clock; refusing keeps the server from saving and broadcasting 10×/s meanwhile
      if (s.phase === 'MINIGAME' && s.minigame?.kind === 'physical') fail('waiting for host');
      if (s.phase !== 'MINIGAME' || !s.minigame || s.minigame.started === false) return;
      miniTick(s.minigame, a.dt);
      if (s.minigame.finished) finishMini(c);
      return;
    }
  }
}

// ---------- role-based snapshots ----------
/** Shares held per sector by everyone Gary's moves hit (employees in the game + family), and how many hold any. */
export function crowdHoldings(s: GameState): Record<Sector, { shares: number; people: number }> {
  const hs = holders(s);
  return Object.fromEntries(SECTORS.map(x => [x, { shares: hs.reduce((a, p) => a + Math.max(0, p.shares[x]), 0), people: hs.filter(p => p.shares[x] > 0).length }])) as Record<Sector, { shares: number; people: number }>;
}
export function snapshotFor(state: GameState, viewer: string): any {
  // the hidden whale stays hidden from everyone (main screen and host included) until the settlement reveal
  const whale = state.phase === 'SETTLEMENT' ? state.whale : null;
  if (viewer === 'screen' || viewer === 'host') return { ...state, whale, rngState: 0, deckGood: [], deckOther: [], deckMacro: [] };
  const me = state.players[viewer];
  // everyone's money is private, except that the roller picking who pays for land has to see what
  // their teammates can afford (shares stay hidden either way)
  const picksBuyer = state.phase === 'BUY_DECISION' && state.pending.kind === 'buy' && viewer === state.rollerId;
  const players: Record<string, Player> = {};
  for (const [id, p] of Object.entries(state.players)) {
    if (id === viewer) players[id] = p;
    else if (picksBuyer && p.role === 'staff' && p.teamId === me?.teamId) players[id] = { ...p, shares: zeroShares(), cost: undefined };
    else players[id] = { ...p, cash: 0, shares: zeroShares(), cost: undefined };
  }
  return {
    ...state, whale, players, rngState: 0, deckGood: [], deckOther: [], deckMacro: [], log: [],
    // only your own wealth curve until the game is settled, then everyone's for the overview
    wealth: state.phase === 'SETTLEMENT' ? state.wealth : state.wealth?.map(w => ({ ...w, values: { [viewer]: w.values[viewer] } })),
    boss: me?.role === 'boss' ? state.boss : { nextTradeStep: state.boss.nextTradeStep, records: [], gifts: [] },
    // Gary can't see anyone's portfolio, only how much the crowd (staff + family) holds per sector and how many people
    ...(me?.role === 'boss' ? { crowd: crowdHoldings(state) } : {}),
    result: state.result,
  };
}
