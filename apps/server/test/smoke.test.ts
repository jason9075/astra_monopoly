import { describe, it, expect, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io, type Socket } from 'socket.io-client';

const PORT = 3917;
const data = mkdtempSync(join(tmpdir(), 'astra-'));
let proc: ChildProcess;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const up = async () => { try { return (await fetch(`http://localhost:${PORT}/healthz`)).ok; } catch { return false; } };
const boot = async () => {
  // a leftover server on this port would silently answer with stale state — refuse instead
  if (await up()) throw new Error(`port ${PORT} already in use (stale server?)`);
  // run node directly (not via npx) so kill() reaches the actual server process
  proc = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: data, TEST_MODE: '' }, stdio: 'pipe' });
  for (let i = 0; i < 100; i++) { if (await up()) return; await sleep(100); }
  throw new Error('server did not start');
};
const stop = async (sig: NodeJS.Signals = 'SIGTERM') => {
  if (!proc || proc.exitCode !== null) return;
  const gone = new Promise(r => proc.once('exit', r));
  proc.kill(sig);
  await gone;
};
afterAll(() => stop('SIGKILL'));
const emit = (s: Socket, ev: string, msg: any = {}) => new Promise<any>(res => s.emit(ev, msg, res));
const connect = () => new Promise<Socket>(res => { const s = io(`http://localhost:${PORT}`, { transports: ['websocket'] }); s.on('connect', () => res(s)); });
const lastState = (s: Socket) => { let st: any; s.on('state:sync', x => (st = x)); return () => st; };

describe('server smoke', () => {
  it('lobby → teams → roll → restart restores', async () => {
    await boot();
    const screen = await connect(); const sv = lastState(screen);
    await emit(screen, 'screen:join');
    expect((await emit(screen, 'host:start')).error).toBe('host only');
    expect((await emit(screen, 'host:auth', { pin: 'nope' })).ok).toBe(false);
    expect((await emit(screen, 'host:auth', { pin: '8888' })).ok).toBe(true);

    const phones: Record<string, Socket> = {}; const tokens: Record<string, string> = {};
    const names = ['gary', 'jonas', 'marco', 'milo', 'kelly', 'ray', 'mei', 'jason', 'vera', 'stella', 'joy', 'max', 'li', 'liv', 'tim', 'ching'];
    for (const n of names) { phones[n] = await connect(); const r = await emit(phones[n], 'player:join', { playerId: n }); expect(r.ok).toBe(true); tokens[n] = r.token; }
    // taking someone's identity while they're connected is refused
    const thief = await connect();
    expect((await emit(thief, 'player:join', { playerId: 'jonas' })).error).toBe('taken');
    // a phone can't spoof another player's action
    expect((await emit(thief, 'turn:roll', { step: 0 })).error).toBe('not joined');

    expect((await emit(screen, 'host:start')).ok).toBe(true);
    expect((await emit(screen, 'host:drawTeams')).ok).toBe(true);
    await sleep(6500); // team draw animation
    let st = sv();
    expect(st.phase).toBe('WAIT_ROLL');
    // mobile snapshots hide other people's money
    let jonasView: any; phones.jonas.on('state:sync', x => (jonasView = x));
    await emit(phones.marco, 'stock:trade', { sector: 'TECH', qty: 1 });
    await sleep(200);
    expect(jonasView.players.marco.cash).toBe(0);
    expect(jonasView.players.jonas.cash).toBeGreaterThan(0);

    const team = st.teams[st.currentTeam].id;
    const mate = names.slice(1).filter(n => st.players[n].teamId === team);
    const other = names.slice(1).find(n => st.players[n].teamId !== team)!;
    expect((await emit(phones[other], 'turn:roll', { step: st.step })).ok).toBe(false);
    const rolls = await Promise.all(mate.map(n => emit(phones[n], 'turn:roll', { step: st.step })));
    expect(rolls.filter(r => r.ok)).toHaveLength(1); // first press wins, the rest are locked out
    await sleep(100);
    expect(sv().phase).toBe('MOVING');

    // crash + restart mid-move: state restored, game continues
    await stop('SIGKILL');
    screen.close(); Object.values(phones).forEach(p => p.close());
    await boot();
    const screen2 = await connect(); const sv2 = lastState(screen2);
    await emit(screen2, 'screen:join'); await sleep(100);
    expect(sv2().players.marco.shares.TECH).toBe(1);
    // reconnect with saved token resumes the same identity
    const p2 = await connect();
    const res = await emit(p2, 'player:resume', { token: tokens.marco });
    expect(res).toMatchObject({ ok: true, playerId: 'marco' });
    await sleep(14000); // auto-advance after restore (move→landing→...)
    expect(['WAIT_ROLL', 'BUY_DECISION', 'CARD', 'MINIGAME', 'END_TURN']).toContain(sv2().phase);
    expect(sv2().step).toBeGreaterThanOrEqual(0);
    await stop();
  }, 60000);
});
