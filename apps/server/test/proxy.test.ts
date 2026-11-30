import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { nextRoller } from '@astra/shared';
import { AutoPlay } from '../src/autoplay.js';
import { loadConfig } from '../src/config.js';
import { Game } from '../src/game.js';
import { Store } from '../src/store.js';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const cfgDir = resolve(import.meta.dirname, '../../../config');

/** A game past the team draw, waiting for the first roll, with nothing broadcast anywhere. */
function rolling(): Game {
  const game = new Game(loadConfig(cfgDir), new Store(mkdtempSync(join(tmpdir(), 'astra-proxy-'))), { broadcastState: () => {}, broadcastFx: () => {} }, 1);
  game.dispatch({ type: 'host:start' });
  game.dispatch({ type: 'host:drawTeams' });
  game.dispatch({ type: 'anim:done', step: game.state.step, phase: 'TEAM_DRAW' });
  return game;
}

let proxy: AutoPlay | undefined;
afterEach(() => proxy?.stop(false));

describe('offline stand-in (host:proxy)', () => {
  it('leaves a connected roller alone', async () => {
    const game = rolling();
    const s = game.state;
    const who = nextRoller(s, s.teams[s.currentTeam].id)!;
    game.dispatch({ type: 'conn', playerId: who.id, connected: true });
    proxy = new AutoPlay(game, loadConfig(cfgDir), () => {}, 'offline');
    proxy.start({ fast: false, days: 0 });
    await sleep(3600);
    expect(game.state.phase).toBe('WAIT_ROLL');
  }, 10_000);

  it('rolls for a disconnected roller after the grace period', async () => {
    const game = rolling();
    const step = game.state.step;
    proxy = new AutoPlay(game, loadConfig(cfgDir), () => {}, 'offline');
    proxy.start({ fast: false, days: 0 });
    await sleep(1500);
    expect(game.state.step).toBe(step); // still within the grace period: the phone may come back
    await sleep(2100);
    expect(game.state.phase).not.toBe('WAIT_ROLL');
  }, 10_000);
});
