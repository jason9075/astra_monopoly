import { GARY_MEMORY_START, Rng, SECTORS, garyAction, garyDecision, nextRoller } from '@astra/shared';
import type { Action, BossSide, Config, GameState, GaryMemory, GaryOrder, GaryStrategyId, Player } from '@astra/shared';
import type { Game } from './game.js';

/** `gary`: scripted boss style (default `random`, the original free-form whale). `self`: a staff
 *  player the tester plays by hand, so the bot never rolls, decides or trades for them. */
export interface AutoOpts { fast: boolean; days: number; gary?: GaryStrategyId; self?: string | null }
/** `all`: the test page's bot plays everyone, host included. `offline`: only stands in for players
 *  whose phone isn't connected (rolls, card flips, buy/upgrade, minigame input); it presses the host's
 *  continue / start only when every player concerned is offline. */
export type AutoMode = 'all' | 'offline';
export interface AutoStatus extends AutoOpts { on: boolean; actions: number; last: string }

const DECIDE_MS = 1200;   // a "human" beat before rolling / deciding, so the main screen can be followed
const RULES_MS = 2500;    // how long the minigame rules stay up before the bot host presses start
// offline mode: give a phone that just dropped (screen lock, Wi-Fi hop) a moment to reconnect first
const OFFLINE_GRACE_MS = 3000;
// offline mode: how long a rules card / event card stays up before the bot continues for the host,
// when nobody it concerns has a phone online (otherwise the game would wait for a button forever)
const OFFLINE_HOST_MS = 5000;

/**
 * Test-mode bot: plays every phone and Gary straight through the reducer (same rules as real input).
 * Normal speed waits for the server's own animation timers; fast mode skips them with anim:done.
 */
export class AutoPlay {
  private timer?: NodeJS.Timeout;
  private rng = new Rng((Date.now() ^ 0x9e3779b9) >>> 0);
  private opts: AutoOpts = { fast: false, days: 0 };
  private actions = 0;
  private last = '';
  private phaseKey = '';
  private phaseSince = 0;
  private campaign: { sec: (typeof SECTORS)[number]; side: BossSide; left: number } | null = null;
  private garyMem: GaryMemory = GARY_MEMORY_START;
  private garyStep = -1;

  constructor(private game: Game, private cfg: Config, private notify: (st: AutoStatus) => void, private mode: AutoMode = 'all') {}

  /** Whether this bot may act for `pid`: everyone in `all` mode, only disconnected players in `offline`. */
  private actsFor(pid: string | null | undefined): pid is string {
    if (!pid) return false;
    return this.mode === 'all' ? pid !== this.opts.self : this.game.state.players[pid]?.connected === false;
  }

  status(): AutoStatus { return { on: !!this.timer, ...this.opts, actions: this.actions, last: this.last }; }

  start(opts: AutoOpts) {
    this.stop(false);
    this.opts = opts; this.actions = 0; this.last = '';
    this.campaign = null; this.garyMem = GARY_MEMORY_START; this.garyStep = -1;
    this.timer = setInterval(() => this.tick(), opts.fast ? 120 : 300);
    this.notify(this.status());
  }
  stop(announce = true) {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    if (announce) this.notify(this.status());
  }

  private do(a: Action, label?: string): boolean {
    const err = this.game.dispatch(a);
    if (err) return false;
    this.actions++;
    if (label) { this.last = label; this.notify(this.status()); }
    return true;
  }
  private name = (id: string) => this.game.state.players[id]?.name ?? id;

  private tick() {
    const s = this.game.state;
    const key = `${s.step}:${s.phase}:${s.minigame?.started ?? ''}`;
    if (key !== this.phaseKey) { this.phaseKey = key; this.phaseSince = Date.now(); }
    const waited = (ms: number) => this.opts.fast || Date.now() - this.phaseSince >= ms;
    if (this.mode === 'offline') return this.tickOffline(s, waited);

    this.sideTrades(s);
    // market news holds the next roll until the host closes it
    if (s.news) { if (waited(DECIDE_MS)) this.do({ type: 'host:newsClose' }, '主持人關閉市場快訊'); return; }
    switch (s.phase) {
      case 'LOBBY': this.do({ type: 'host:start' }, '開始遊戲'); return;
      case 'TEAM_DRAW':
        if (!Object.values(s.players).some(p => p.teamId)) this.do({ type: 'host:drawTeams' }, '抽籤分組');
        else if (this.opts.fast) this.do({ type: 'anim:done', step: s.step, phase: s.phase });
        return;
      case 'WAIT_ROLL': {
        if (this.opts.days && s.round >= this.opts.days) { this.do({ type: 'host:settle' }, `第 ${this.opts.days} 天結束 → 結算`); return; }
        // the market-open table holds rolls until the server's timer clears it (fast runs skip ahead)
        if (s.dayOpen) { if (this.opts.fast) this.do({ type: 'anim:done', step: s.step, phase: s.phase }); return; }
        if (!waited(DECIDE_MS)) return;
        const who = nextRoller(s, s.teams[s.currentTeam].id);
        if (who && this.actsFor(who.id)) this.do({ type: 'turn:roll', playerId: who.id, step: s.step }, `${who.name} 擲骰`);
        return;
      }
      case 'CARD':
        if (s.pending.kind === 'cardReveal') { if (waited(DECIDE_MS) && this.actsFor(s.rollerId)) this.do({ type: 'card:reveal', playerId: s.rollerId }, `${this.name(s.rollerId)} 翻開事件卡`); return; }
        if (this.opts.fast || waited(DECIDE_MS)) this.do({ type: 'host:cardClose' }, '主持人按繼續');
        return;
      case 'MOVING': case 'END_TURN':
        if (this.opts.fast) this.do({ type: 'anim:done', step: s.step, phase: s.phase });
        return;
      case 'BUY_DECISION': if (waited(DECIDE_MS)) this.decide(s); return;
      case 'MINIGAME': this.minigame(s, waited(RULES_MS)); return;
      case 'SETTLEMENT': this.last = '已結算'; this.stop(); return;
      default: return; // PAUSED: wait for the host
    }
  }

  /** Only the moves a player's own phone would make, and only for players who aren't connected. */
  private tickOffline(s: GameState, waited: (ms: number) => boolean) {
    if (s.news || s.dayOpen) return; // the host closes market news; the market-open table times out
    switch (s.phase) {
      case 'WAIT_ROLL': {
        const who = nextRoller(s, s.teams[s.currentTeam].id);
        if (who && this.actsFor(who.id) && waited(OFFLINE_GRACE_MS)) this.do({ type: 'turn:roll', playerId: who.id, step: s.step }, `${who.name} 離線,代擲骰`);
        return;
      }
      case 'CARD':
        if (s.pending.kind === 'cardReveal' && this.actsFor(s.rollerId) && waited(OFFLINE_GRACE_MS))
          this.do({ type: 'card:reveal', playerId: s.rollerId }, `${this.name(s.rollerId)} 離線,代翻事件卡`);
        else if (s.pending.kind === 'card' && this.actsFor(s.rollerId) && waited(OFFLINE_HOST_MS))
          this.do({ type: 'host:cardClose' }, `${this.name(s.rollerId)} 離線,代按繼續`);
        return;
      case 'BUY_DECISION': if (waited(OFFLINE_GRACE_MS)) this.decide(s); return;
      case 'MINIGAME': {
        // the rules card waits for the host; if every player in it is offline there is nobody to
        // wait for, so start it ourselves (with anyone online, the host still decides when to go)
        const m = s.minigame;
        if (m?.started === false && m.participants.every(id => this.actsFor(id)) && waited(OFFLINE_HOST_MS))
          this.do({ type: 'host:miniStart' }, `${m.participants.map(this.name).join('、')} 都離線,自動開始小遊戲`);
        else this.minigame(s, false);
        return;
      }
      default: return;
    }
  }

  private decide(s: GameState) {
    const pd = s.pending;
    if (pd.kind === 'upgrade') {
      if (!this.actsFor(pd.deciderId)) return;
      if (this.rng.next() < 0.6) this.do({ type: 'land:upgrade', playerId: pd.deciderId, step: s.step }, `${this.name(pd.deciderId)} 升級`);
      else this.do({ type: 'land:pass', playerId: pd.deciderId, step: s.step }, `${this.name(pd.deciderId)} 不升級`);
      return;
    }
    if (pd.kind !== 'buy' || !this.actsFor(s.rollerId)) return;
    const roller = s.players[s.rollerId];
    // offline mode never spends an online teammate's money for them
    const team = Object.values(s.players).filter(p => p.teamId === roller.teamId && p.status === 'active' && this.actsFor(p.id));
    // roller buys when it leaves a cushion; a short roller gets bailed out by the richest teammate
    let buyer: Player | undefined;
    if (roller.cash >= pd.price * 1.3 && this.rng.next() < 0.8) buyer = roller;
    else if (pd.allowProxy) buyer = [...team].sort((a, b) => b.cash - a.cash).find(p => p.cash >= pd.price * 1.2);
    if (buyer && this.do({ type: 'land:buy', playerId: buyer.id, step: s.step }, `${buyer.name} 買地 ${pd.price} GF`)) return;
    this.do({ type: 'land:pass', playerId: roller.id, step: s.step }, `${roller.name} 放棄買地`);
  }

  private minigame(s: GameState, rulesRead: boolean) {
    const m = s.minigame;
    if (!m) return;
    if (m.kind === 'physical') {
      // only the host knows who won in the room; bots make one up in a full bot game
      if (rulesRead && this.mode === 'all') {
        const prizes = Object.fromEntries(m.participants.map(id => [id, [0, ...m.data.tiers][this.rng.int(4)]]));
        this.do({ type: 'host:miniAward', prizes }, '主持人公布實體遊戲結果');
      }
      return;
    }
    if (m.started === false) { if (rulesRead && this.mode === 'all') this.do({ type: 'host:miniStart' }, '開始小遊戲'); return; }
    if (this.opts.fast) this.do({ type: 'mg:tick', dt: 0.4 }); // the server ticks too; this just speeds it up
    if (m.elapsed < 0) return;
    const d = m.data;
    const boss = Object.values(s.players).find(p => p.role === 'boss');
    for (const pid of m.participants.filter(id => this.actsFor(id))) {
      if (m.kind === 'catch') {
        // chase the next coin that will land, a little sloppily
        const coins = (d.coins as any[]).filter(c => !c.done && !c.bomb && m.elapsed >= c.t0 - 0.2).sort((a, b) => a.t0 + a.fall - (b.t0 + b.fall));
        const target = coins[this.rng.int(Math.min(3, coins.length) || 1)];
        if (target) {
          const cur = d.baskets[pid] ?? 0.5;
          const x = cur + Math.max(-0.12, Math.min(0.12, target.x - cur)) + (this.rng.next() - 0.5) * 0.04;
          this.do({ type: 'mg:input', playerId: pid, data: { x } });
        }
      } else if (m.kind === 'whack') {
        const up = (d.moles as any[]).find(mo => !mo.hit && m.elapsed >= mo.t0 && m.elapsed < mo.t0 + mo.dur);
        if (up && this.rng.next() < 0.45) this.do({ type: 'mg:input', playerId: pid, data: { cell: up.cell } });
      } else if (m.kind === 'rps') {
        const side = pid === m.rollerId ? 'roller' : 'boss';
        if (d.choices[side] == null && this.rng.next() < 0.3)
          this.do({ type: 'mg:input', playerId: pid, data: { choice: ['rock', 'paper', 'scissors'][this.rng.int(3)] } });
      } else if (m.kind === 'clicker') {
        for (let i = 0; i < 2 + this.rng.int(3); i++) this.do({ type: 'mg:input', playerId: pid, data: {} });
      }
    }
    if (m.kind === 'catch' && boss && this.actsFor(boss.id) && this.rng.next() < 0.08) this.do({ type: 'boss:bomb', playerId: boss.id, x: 0.1 + this.rng.next() * 0.8 }, 'Gary 丟炸彈 💣');
  }

  /** Background market activity: staff trade a few shares, Gary makes his once-a-day move and hands out the odd red envelope. */
  private sideTrades(s: GameState) {
    if (['LOBBY', 'SETTLEMENT', 'PAUSED'].includes(s.phase) || !Object.values(s.players).some(p => p.teamId)) return;
    const r = this.rng;
    if (r.next() < (this.opts.fast ? 0.35 : 0.12)) {
      const staff = Object.values(s.players).filter(p => p.role === 'staff' && p.status !== 'jail' && this.actsFor(p.id));
      const p = staff[r.int(staff.length)];
      const sec = SECTORS[r.int(SECTORS.length)];
      const price = s.stocks[sec].price;
      const held = p?.shares[sec] ?? 0;
      if (!p) { /* everyone left is jailed or played by hand */ }
      else if (held > 0 && r.next() < 0.4) {
        const q = 1 + r.int(held);
        this.do({ type: 'stock:trade', playerId: p.id, sector: sec, qty: -q }, `${p.name} 賣 ${this.cfg.game.stock.sectors[sec].name} ${q} 股`);
      } else if (p.cash > price * 2) {
        const q = 1 + r.int(Math.max(1, Math.min(10, Math.floor((p.cash * 0.3) / price))));
        this.do({ type: 'stock:trade', playerId: p.id, sector: sec, qty: q }, `${p.name} 買 ${this.cfg.game.stock.sectors[sec].name} ${q} 股`);
      }
    }
    const boss = Object.values(s.players).find(p => p.role === 'boss');
    if (!boss || !this.actsFor(boss.id)) return;
    if ((this.opts.gary ?? 'random') !== 'random') return this.scriptedGary(s, boss.id);
    if (s.step >= (s.boss.nextTradeStep ?? 0) && r.next() < (this.opts.fast ? 0.15 : 0.04)) {
      // a whale with a plan: keeps working one sector for a few days (pump or short), then switches
      const b = this.cfg.game.boss;
      if (!this.campaign || this.campaign.left <= 0) this.campaign = { sec: SECTORS[r.int(SECTORS.length)], side: r.next() < 0.6 ? 'long' : 'short', left: 3 + r.int(4) };
      this.campaign.left--;
      const { sec, side } = this.campaign;
      const amount = Math.min(b.maxTrade ?? Infinity, 4000 + r.int(6000));
      // a leftover position on the other side has to be closed before the campaign can build
      const held = boss.shares[sec];
      const o: GaryOrder = (side === 'long' ? held < 0 : held > 0)
        ? { kind: 'close', sector: sec, fraction: 1 }
        : { kind: 'open', sector: sec, side, amount };
      this.do(garyAction(o, boss.id), `Gary ${this.garyVerb(o)}`);
    }
    if (r.next() < (this.opts.fast ? 0.01 : 0.004) && boss.cash > 3000) {
      const inGame = Object.values(s.players).filter(p => p.role === 'staff' && p.teamId);
      const p = inGame[r.int(inGame.length)];
      const amount = 1000 * (1 + r.int(3));
      if (p) this.do({ type: 'boss:gift', playerId: boss.id, to: p.id, amount }, `Gary 施捨 ${amount} GF 給 ${p.name}`);
    }
  }

  /** Scripted boss style: one decision at the start of each team turn, like a person who checks in every roll. */
  private scriptedGary(s: GameState, bossId: string) {
    if (s.phase !== 'WAIT_ROLL' || s.step === this.garyStep) return;
    this.garyStep = s.step;
    const ready = s.step >= (s.boss.nextTradeStep ?? 0);
    const [o, mem] = garyDecision(this.opts.gary!, s, this.cfg.game, this.garyMem, ready, this.rng);
    this.garyMem = mem;
    if (!o) return;
    this.do(garyAction(o, bossId), `Gary ${this.garyVerb(o)}`);
  }

  /** Log line for a bot order, e.g. 做多 🚢 航運 9000 GF. */
  private garyVerb(o: GaryOrder): string {
    if (o.kind === 'gift') return `施捨 ${o.amount} GF 給 ${this.name(o.to)}`;
    const sec = this.cfg.game.stock.sectors[o.sector].name;
    if (o.kind === 'close') return `平倉 ${sec} ${Math.round(o.fraction * 100)}%`;
    return `${o.side === 'long' ? '做多' : '做空'} ${sec} ${Math.round(o.amount)} GF`;
  }
}
