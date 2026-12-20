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

function rolling(): Game {
  const game = new Game(loadConfig(cfgDir), new Store(mkdtempSync(join(tmpdir(), 'astra-auto-'))), { broadcastState: () => {}, broadcastFx: () => {} }, 1);
  game.dispatch({ type: 'host:start' });
  game.dispatch({ type: 'host:drawTeams' });
  game.dispatch({ type: 'anim:done', step: game.state.step, phase: 'TEAM_DRAW' });
  return game;
}

let auto: AutoPlay | undefined;
afterEach(() => auto?.stop(false));

describe('test-page autoplay', () => {
  it('leaves the self-played employee to roll by hand, while a scripted Gary trades', async () => {
    const game = rolling();
    const s = game.state;
    const me = nextRoller(s, s.teams[s.currentTeam].id)!;
    auto = new AutoPlay(game, loadConfig(cfgDir), () => {});
    auto.start({ fast: true, days: 0, gary: 'guard', self: me.id });
    await sleep(800);
    expect(game.state.phase).toBe('WAIT_ROLL');
    expect(game.state.step).toBe(s.step);
    expect(Object.values(game.state.players[me.id].shares).every(q => q === 0)).toBe(true); // the bot never traded for me
    // guard buys at the first ready turn, and only once per team turn
    expect(game.state.boss.records.map(r => r.side)).toEqual(['buy']);
  }, 10_000);
});
