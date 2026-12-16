import { randomBytes } from 'node:crypto';
import { initState, initialTeams, reduce, snapshotFor } from '@astra/shared';
import type { Action, Config, Fx, GameState } from '@astra/shared';
import type { Store } from './store.js';

export interface Emitter {
  /** send state snapshots to every connected viewer */
  broadcastState(snapshotFor: (viewer: string) => any): void;
  broadcastFx(fx: Fx[]): void;
  broadcastError?(viewer: string, msg: string): void;
}

/** Owns the single authoritative GameState; serialises every action through the reducer. */
/** Same sectors and board as the running config? */
function fitsConfig(s: GameState, cfg: Config): boolean {
  const want = Object.keys(cfg.game.stock.sectors).sort().join();
  return Object.keys(s.stocks ?? {}).sort().join() === want && s.properties?.length === cfg.board.filter(t => t.type === 'land').length
    && (cfg.characters ?? []).every(ch => s.players?.[ch.id]?.role === 'family');
}

export class Game {
  state: GameState;
  tokens: Record<string, string> = {};
  private timers = new Set<NodeJS.Timeout>();
  private tick?: NodeJS.Timeout;

  constructor(private cfg: Config, private store: Store, private out: Emitter, seed?: number) {
    let saved = store.load();
    // dev: a save from an older config (renamed sectors, different board) would crash the clients — start fresh instead
    if (saved && !fitsConfig(saved.state, cfg)) { console.log('[game] save does not match the current config, starting a new game'); saved = null; }
    if (saved) { this.state = saved.state; this.tokens = saved.tokens ?? {}; console.log(`[game] restored step ${this.state.step} phase ${this.state.phase}`); }
    else this.state = initState(cfg, seed);
    for (const p of Object.values(this.state.players)) p.connected = false; // sockets are gone after restart
    // saves from when relatives could claim a celebrity: hand every character back to the AI
    for (const p of Object.values(this.state.players)) if (p.role === 'family') { p.ai = true; delete (p as { familyOf?: unknown }).familyOf; }
  }

  start(tickMs = 100) {
    this.rescheduleAfterRestore();
    this.tick = setInterval(() => {
      if (this.state.phase === 'MINIGAME') this.dispatch({ type: 'mg:tick', dt: tickMs / 1000 });
    }, tickMs);
  }
  stop() { if (this.tick) clearInterval(this.tick); this.timers.forEach(clearTimeout); }

  snapshot(viewer: string) { return snapshotFor(this.state, viewer); }

  issueToken(playerId: string): string {
    const t = randomBytes(12).toString('hex'); this.tokens[playerId] = t; this.persist(); return t;
  }

  /** returns error string or undefined */
  dispatch(action: Action): string | undefined {
    const r = reduce(this.state, action, this.cfg);
    if (r.error) return r.error;
    const changed = r.state !== this.state;
    this.state = r.state;
    // a whole team mashing buttons would send the full state to every phone dozens of times a second;
    // the 10×/s minigame tick saves and broadcasts these inputs anyway
    if (action.type === 'mg:input' && this.state.phase === 'MINIGAME') return undefined;
    if (changed) {
      this.persist();
      this.out.broadcastState(v => snapshotFor(this.state, v));
      if (r.fx.length) this.out.broadcastFx(r.fx);
      this.schedule(r.fx);
    }
    return undefined;
  }

  /** The server waits for fx durations before advancing, so animations are never cut short. */
  private schedule(fx: Fx[]) {
    const s = this.state;
    const phaseFx = fx.filter(f => f.phase);
    if (phaseFx.length) {
      const ms = Math.max(...phaseFx.map(f => f.duration));
      const step = s.step, phase = s.phase;
      this.later(ms, () => this.dispatch({ type: 'anim:done', step, phase }));
    }
  }
  private later(ms: number, fn: () => void) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
    this.timers.add(t);
  }

  private rescheduleAfterRestore() {
    const s = this.state;
    if (s.phase === 'MOVING' || s.phase === 'CARD' || s.phase === 'END_TURN')
      this.later(1500, () => this.dispatch({ type: 'anim:done', step: s.step, phase: s.phase }));
    else if (s.phase === 'WAIT_ROLL' && s.dayOpen) // a save made mid market-open: don't hold rolls forever
      this.later(1500, () => this.dispatch({ type: 'anim:done', step: s.step, phase: 'WAIT_ROLL' }));
    else if (s.phase === 'TEAM_DRAW' && Object.values(s.players).some(p => p.teamId))
      this.later(1500, () => this.dispatch({ type: 'anim:done', step: s.step, phase: 'TEAM_DRAW' }));
  }

  private persist() {
    this.store.save({ state: this.state, tokens: this.tokens, savedAt: Date.now() });
  }

  /**
   * Start a brand-new game (fresh seed) back in the lobby. Phones keep their tokens and stay
   * connected, so nobody has to rescan; the previous save is archived first.
   */
  reset() {
    this.timers.forEach(clearTimeout); this.timers.clear();
    const archived = this.store.archive();
    if (archived) console.log(`[game] restart: previous game archived to ${archived}`);
    const prev = this.state.players;
    this.state = initState(this.cfg);
    for (const p of Object.values(this.state.players)) p.connected = prev[p.id]?.connected ?? false;
    this.persist();
    this.out.broadcastState(v => snapshotFor(this.state, v));
  }

  /**
   * Settings changed: a game still in the lobby has no team assignments yet, so it takes the new
   * team count right away instead of waiting for the next game.
   */
  applyLobbySettings() {
    if (this.state.phase !== 'LOBBY') return;
    const teams = initialTeams(this.cfg.game);
    if (teams.length === this.state.teams.length) return;
    this.state = { ...this.state, teams, currentTeam: 0 };
    this.persist();
    this.out.broadcastState(v => snapshotFor(this.state, v));
  }

  /** host:restore — reload the last good save from disk (e.g. after a bad click). */
  restoreFromDisk(): boolean {
    const saved = this.store.load();
    if (!saved) return false;
    this.timers.forEach(clearTimeout); this.timers.clear();
    this.state = saved.state; this.tokens = saved.tokens ?? this.tokens;
    this.out.broadcastState(v => snapshotFor(this.state, v));
    this.rescheduleAfterRestore();
    return true;
  }
}
