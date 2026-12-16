import type { MiniKind, MiniState } from './types';
import { Rng } from './rng';

/** Games a ⭐ tile can draw. 'whack' is hidden for now: add it back here to bring it back. */
export const MINI_KINDS: MiniKind[] = ['catch', 'rps', 'clicker', 'physical'];

export type MiniGrade = 'S' | 'A' | 'B' | 'C';
/** Prize per person by grade (GF 幣). Fixed amounts so a lucky minigame can't outweigh the board. */
export const DEFAULT_MINI_PRIZE: Record<MiniGrade, number> = { S: 800, A: 500, B: 300, C: 100 };
/** Score needed for S / A / B / C (C = scored at all). clicker pays by rank, rps is a straight bet with Gary. */
export const MINI_GRADES: Record<'catch' | 'whack', [number, number, number, number]> = {
  catch: [24, 16, 8, 1],     // own points: coin 1, green bill 3, bomb −2
  whack: [20, 14, 7, 1],     // team hits, shared by everyone in the game
};
const UNIT = { catch: '分', whack: '下' };
export function gradeOf(kind: MiniKind, score: number): MiniGrade | null {
  if (kind !== 'catch' && kind !== 'whack') return null;
  const t = MINI_GRADES[kind];
  return score >= t[0] ? 'S' : score >= t[1] ? 'A' : score >= t[2] ? 'B' : score >= t[3] ? 'C' : null;
}
const gradeLine = (kind: 'catch' | 'whack') =>
  MINI_GRADES[kind].map((v, i) => `${'SABC'[i]} ≥${v}${UNIT[kind]}`).join(' / ');

/** Rules card shown on the main screen and phones before the host starts a minigame. */
export const MINI_INFO: Record<MiniKind, { name: string; who: string; how: string; reward: string }> = {
  catch: { name: '接錢大作戰', who: '全組在場組員', how: '在手機上左右滑動，籃子會等速移向指尖。看準落點，提早移動！限時 20 秒，GF 幣 1 分，綠色 GF 鈔票落得較快，值 3 分。小心 Gary 的炸彈 💣（扣 2 分）', reward: `看自己的分數評分:${gradeLine('catch')},每人獎金 S 800 / A 500 / B 300 / C 100 GF 幣` },
  whack: { name: '打老闆地鼠', who: '全組在場組員', how: '主畫面九宮格會冒出老闆的頭,看準位置在手機點同一格打下去!共 20 秒', reward: `全組合計打中次數評分:${gradeLine('whack')},每人獎金 S 800 / A 500 / B 300 / C 100 GF 幣` },
  rps: { name: '老闆猜拳', who: '擲骰者 vs Gary', how: '擲骰者和 Gary 本人用手機出拳,三戰兩勝。15 秒沒出拳會自動幫你出', reward: '贏了拿 Gary 1,000 GF 幣;輸了付給 Gary 1,000 GF 幣' },
  clicker: { name: '狂點加班', who: '全組在場組員', how: '全組一起比手速!10 秒內狂點手機上的按鈕,點最多的人第 1 名', reward: '組內排名給獎金:第 1 名 800 / 第 2 名 500 / 第 3 名 300 / 第 4 名以後 100 GF 幣(同分同名次,沒點就沒有)' },
  physical: { name: '實體遊戲', who: '踩到的那一隊全員', how: '放下手機,看主持人!隊員現場比一場,由主持人宣布結果', reward: '依現場結果,每個人各自拿 800 / 500 / 300 / 0 GF 幣' },
};
const CELLS = 9;

export function initMini(kind: MiniKind, participants: string[], rollerId: string, teamId: string, seed: number): MiniState {
  const rng = new Rng(seed);
  const base: MiniState = { kind, participants, rollerId, teamId, elapsed: 0, duration: 20, seed, data: {}, finished: false, started: false };
  if (kind === 'catch') {
    const coins = [];
    // every 7th drop is a green GF bill: worth 3, falls faster
    for (let i = 0; i < 55; i++) { const bill = i % 7 === 3; coins.push({ id: i, x: 0.05 + rng.next() * 0.9, t0: 0.3 + (i / 55) * 17, fall: (bill ? 1.2 : 1.6) + rng.next() * (bill ? 0.5 : 1), bomb: false, bill, done: false }); }
    base.data = { baskets: Object.fromEntries(participants.map(p => [p, 0.5])), targets: {}, scores: Object.fromEntries(participants.map(p => [p, 0])), coins, nextId: 1000, bombs: 0, lastBomb: -99 };
  } else if (kind === 'whack') {
    const moles = [];
    for (let i = 0; i < 28; i++) moles.push({ t0: 0.5 + i * 0.65 + rng.next() * 0.3, cell: rng.int(CELLS), dur: 1.1, hit: false });
    base.data = { moles, hits: 0 };
  } else if (kind === 'rps') {
    base.duration = 60;
    base.data = { wins: { roller: 0, boss: 0 }, choices: { roller: null, boss: null }, roundStart: 0, history: [], stake: 1000, bossId: participants.find(p => p !== rollerId) ?? null };
  } else if (kind === 'physical') {
    // no rules card, no clock: it stays open until the host enters the result
    base.duration = 0; base.started = true;
    base.data = { tiers: [], prizes: null };
  } else {
    base.duration = 10;
    base.data = { counts: Object.fromEntries(participants.map(p => [p, 0])) };
  }
  return base;
}

export function miniInput(m: MiniState, playerId: string, input: any, bossId: string | null) {
  if (m.finished || m.elapsed < 0) return;
  const d = m.data;
  if (m.kind === 'catch' && m.participants.includes(playerId)) {
    const x = Number(input?.x);
    if (m.started !== false && Number.isFinite(x)) (d.targets ??= {})[playerId] = snapCatch(x);
  } else if (m.kind === 'whack' && m.participants.includes(playerId)) {
    const cell = Number(input?.cell);
    const mole = d.moles.find((mo: any) => mo.cell === cell && !mo.hit && m.elapsed >= mo.t0 && m.elapsed < mo.t0 + mo.dur);
    if (mole) { mole.hit = true; d.hits++; }
  } else if (m.kind === 'rps') {
    const ch = input?.choice;
    if (!['rock', 'paper', 'scissors'].includes(ch)) return;
    const side = playerId === m.rollerId ? 'roller' : playerId === bossId ? 'boss' : null;
    if (side && d.choices[side] == null) { d.choices[side] = ch; resolveRps(m); }
  } else if (m.kind === 'clicker' && m.participants.includes(playerId)) {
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

// field widths per second; 1 looked like teleporting on the big screen. Half the field still takes
// under a second, well inside a coin's 1.6–2.6 s fall (bills 1.2–1.7 s).
export const BASKET_SPEED = 0.6;
/**
 * Baskets stop only on these evenly spaced points (0 … 1). Spacing 0.05 is well under the 0.09 catch
 * reach, so every drop is still catchable; the stops just make "where will I end up" obvious.
 */
export const CATCH_STOPS = 21;
/** Nearest basket stop to x (clamped to the field). */
export const snapCatch = (x: number): number =>
  Math.round(Math.max(0, Math.min(1, x)) * (CATCH_STOPS - 1)) / (CATCH_STOPS - 1);
export interface CatchDrop {
  id: number; x: number; t0: number; fall: number; bomb: boolean; bill?: boolean; done: boolean;
  caughtBy?: string[];
}
export const catchPoints = (drop: CatchDrop) => drop.bomb ? -2 : drop.bill ? 3 : 1;
export function recentCatches(m: MiniState, playerId: string): CatchDrop[] {
  return m.data.coins.filter((drop: CatchDrop) => drop.caughtBy?.includes(playerId) && m.elapsed - (drop.t0 + drop.fall) < 0.8);
}

function basketAfter(x: number, target: number, seconds: number) {
  const distance = target - x;
  return x + Math.sign(distance) * Math.min(Math.abs(distance), BASKET_SPEED * seconds);
}

export function miniTick(m: MiniState, dt: number) {
  if (m.finished) return;
  const start = Math.max(0, m.elapsed);
  m.elapsed += dt;
  const d = m.data;
  if (m.kind === 'catch') {
    const end = Math.min(m.elapsed, m.duration);
    if (end < start) return;
    for (const c of d.coins) {
      const landsAt = c.t0 + c.fall;
      if (c.done || end < landsAt) continue;
      c.done = true;
      for (const p of m.participants) {
        const x = d.baskets[p];
        const atLanding = basketAfter(x, d.targets?.[p] ?? x, Math.max(0, landsAt - start));
        if (Math.abs(atLanding - c.x) <= 0.09) {
          d.scores[p] += catchPoints(c);
          (c.caughtBy ??= []).push(p);
        }
      }
    }
    for (const p of m.participants) {
      const x = d.baskets[p];
      d.baskets[p] = basketAfter(x, d.targets?.[p] ?? x, end - start);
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

/** Each participant's score (rps: the roller's wins). */
export function miniScores(m: MiniState): Record<string, number> {
  const d = m.data, out: Record<string, number> = {};
  if (m.kind === 'catch') for (const p of m.participants) out[p] = Math.max(0, d.scores[p]);
  else if (m.kind === 'whack') for (const p of m.participants) out[p] = d.hits;
  else if (m.kind === 'clicker') for (const p of m.participants) out[p] = d.counts[p];
  else if (m.kind === 'rps') out[m.rollerId] = d.wins.roller;
  return out;
}

/** Place by score, 1 = best. Equal scores share a place (1, 1, 3); a score of 0 has none. */
export function miniRanks(scores: Record<string, number>): Record<string, number> {
  const all = Object.values(scores);
  return Object.fromEntries(Object.entries(scores).filter(([, sc]) => sc > 0).map(([p, sc]) => [p, 1 + all.filter(x => x > sc).length]));
}

/** Cash deltas per player id: a fixed prize per grade (clicker: 1st / 2nd / 3rd / rest get the S / A / B / C prize); rps is Gary's own money either way. */
export function miniPayouts(m: MiniState, bossId: string | null, prize: Record<MiniGrade, number> = DEFAULT_MINI_PRIZE): Record<string, number> {
  const d = m.data, out: Record<string, number> = {};
  if (m.kind === 'rps') {
    if (d.wins.roller > d.wins.boss) { out[m.rollerId] = d.stake; if (bossId) out[bossId] = -d.stake; }
    else if (d.wins.boss > d.wins.roller) { out[m.rollerId] = -d.stake; if (bossId) out[bossId] = d.stake; }
    return out;
  }
  if (m.kind === 'clicker') {
    for (const [p, r] of Object.entries(miniRanks(miniScores(m)))) out[p] = prize[(['S', 'A', 'B'] as const)[r - 1] ?? 'C'];
    return out;
  }
  for (const [p, sc] of Object.entries(miniScores(m))) {
    const g = gradeOf(m.kind, sc);
    if (g) out[p] = prize[g];
  }
  return out;
}
