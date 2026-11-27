import type { MiniKind, MiniState } from './types';
import { Rng } from './rng';

export const MINI_KINDS: MiniKind[] = ['catch', 'whack', 'rps', 'clicker'];

/** Rules card shown on the main screen and phones before the host starts a minigame. */
export const MINI_INFO: Record<MiniKind, { name: string; who: string; how: string; reward: string }> = {
  catch: { name: '接錢大作戰', who: '全組在場組員', how: 'GF 幣從天而降!在手機上左右滑動自己的籃子接錢,共 20 秒。小心 Gary 丟下來的炸彈 💣', reward: '每接到一張 +50 GF 幣,接到炸彈扣分' },
  whack: { name: '打老闆地鼠', who: '全組在場組員', how: '主畫面九宮格會冒出老闆的頭,看準位置在手機點同一格打下去!共 20 秒', reward: '每打中一次,全組每人 +100 GF 幣' },
  rps: { name: '老闆猜拳', who: '擲骰者 vs Gary', how: '擲骰者和 Gary 本人用手機出拳,三戰兩勝。15 秒沒出拳會自動幫你出', reward: '贏了拿 Gary 1,000 GF 幣;輸了付給 Gary 1,000 GF 幣' },
  clicker: { name: '狂點加班', who: '擲骰者', how: '10 秒內狂點手機上的按鈕,點越多加班費越多', reward: '每點一下 +20 GF 幣,上限 3,000' },
};
const CELLS = 9;

export function initMini(kind: MiniKind, participants: string[], rollerId: string, teamId: string, seed: number): MiniState {
  const rng = new Rng(seed);
  const base: MiniState = { kind, participants, rollerId, teamId, elapsed: 0, duration: 20, seed, data: {}, finished: false, started: false };
  if (kind === 'catch') {
    const coins = [];
    for (let i = 0; i < 55; i++) coins.push({ id: i, x: 0.05 + rng.next() * 0.9, t0: 0.3 + (i / 55) * 17, fall: 1.6 + rng.next(), bomb: false, done: false });
    base.data = { baskets: Object.fromEntries(participants.map(p => [p, 0.5])), scores: Object.fromEntries(participants.map(p => [p, 0])), coins, nextId: 1000, bombs: 0, lastBomb: -99 };
  } else if (kind === 'whack') {
    const moles = [];
    for (let i = 0; i < 28; i++) moles.push({ t0: 0.5 + i * 0.65 + rng.next() * 0.3, cell: rng.int(CELLS), dur: 1.1, hit: false });
    base.data = { moles, hits: 0 };
  } else if (kind === 'rps') {
    base.duration = 60;
    base.data = { wins: { roller: 0, boss: 0 }, choices: { roller: null, boss: null }, roundStart: 0, history: [], stake: 1000, bossId: participants.find(p => p !== rollerId) ?? null };
  } else {
    base.duration = 10;
    base.data = { counts: { [rollerId]: 0 } };
  }
  return base;
}

export function miniInput(m: MiniState, playerId: string, input: any, bossId: string | null) {
  if (m.finished || m.elapsed < 0) return;
  const d = m.data;
  if (m.kind === 'catch' && m.participants.includes(playerId)) {
    const x = Number(input?.x); if (Number.isFinite(x)) d.baskets[playerId] = Math.max(0, Math.min(1, x));
  } else if (m.kind === 'whack' && m.participants.includes(playerId)) {
    const cell = Number(input?.cell);
    const mole = d.moles.find((mo: any) => mo.cell === cell && !mo.hit && m.elapsed >= mo.t0 && m.elapsed < mo.t0 + mo.dur);
    if (mole) { mole.hit = true; d.hits++; }
  } else if (m.kind === 'rps') {
    const ch = input?.choice;
    if (!['rock', 'paper', 'scissors'].includes(ch)) return;
    const side = playerId === m.rollerId ? 'roller' : playerId === bossId ? 'boss' : null;
    if (side && d.choices[side] == null) { d.choices[side] = ch; resolveRps(m); }
  } else if (m.kind === 'clicker' && playerId === m.rollerId) {
    if (d.counts[playerId] < 12 * Math.max(m.elapsed, 0.25) + 3) d.counts[playerId]++;
  }
}

const BEATS: Record<string, string> = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
function resolveRps(m: MiniState) {
  const d = m.data;
  const { roller, boss } = d.choices;
  if (roller == null || boss == null) return;
  let winner: 'roller' | 'boss' | 'tie' = 'tie';
  if (roller !== boss) winner = BEATS[roller] === boss ? 'roller' : 'boss';
  if (winner !== 'tie') d.wins[winner]++;
  d.history.push({ roller, boss, winner });
  d.choices = { roller: null, boss: null };
  d.roundStart = m.elapsed;
  if (d.wins.roller >= 2 || d.wins.boss >= 2) m.finished = true;
}

export function miniTick(m: MiniState, dt: number) {
  if (m.finished) return;
  m.elapsed += dt;
  const d = m.data;
  if (m.kind === 'catch') {
    for (const c of d.coins) {
      if (c.done || m.elapsed < c.t0 + c.fall) continue;
      c.done = true;
      for (const p of m.participants) {
        if (Math.abs(d.baskets[p] - c.x) <= 0.09) d.scores[p] += c.bomb ? -2 : 1;
      }
    }
  } else if (m.kind === 'rps') {
    if (m.elapsed - d.roundStart > 15) {
      const pick = () => ['rock', 'paper', 'scissors'][new Rng(m.seed + d.history.length * 7 + Math.floor(m.elapsed)).int(3)];
      if (d.choices.roller == null) d.choices.roller = pick();
      if (d.choices.boss == null) d.choices.boss = ['rock', 'paper', 'scissors'][(Math.floor(m.elapsed) + 1) % 3];
      resolveRps(m);
    }
  }
  if (m.elapsed >= m.duration) m.finished = true;
}

export function dropBomb(m: MiniState, x: number): boolean {
  if (m.kind !== 'catch' || m.finished || m.elapsed < 0) return false;
  const d = m.data;
  if (d.bombs >= 6 || m.elapsed - d.lastBomb < 1.5 || m.elapsed > m.duration - 2) return false;
  d.bombs++; d.lastBomb = m.elapsed;
  d.coins.push({ id: d.nextId++, x: Math.max(0.05, Math.min(0.95, x)), t0: m.elapsed, fall: 1.6, bomb: true, done: false });
  return true;
}

/** Cash deltas per player id. Boss money comes from his own pocket only in rps. */
export function miniPayouts(m: MiniState, bossId: string | null): Record<string, number> {
  const d = m.data, out: Record<string, number> = {};
  if (m.kind === 'catch') for (const p of m.participants) out[p] = Math.max(0, d.scores[p]) * 50;
  else if (m.kind === 'whack') for (const p of m.participants) out[p] = d.hits * 100;
  else if (m.kind === 'clicker') out[m.rollerId] = Math.min(d.counts[m.rollerId] * 20, 3000);
  else if (m.kind === 'rps') {
    if (d.wins.roller > d.wins.boss) { out[m.rollerId] = d.stake; if (bossId) out[bossId] = -d.stake; }
    else if (d.wins.boss > d.wins.roller) { out[m.rollerId] = -d.stake; if (bossId) out[bossId] = d.stake; }
  }
  return out;
}
