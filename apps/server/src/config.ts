import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from '@astra/shared';

export function loadConfig(dir: string): Config {
  const rd = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  return { game: rd('game.json'), board: rd('board.json'), cards: rd('cards.json'), players: rd('players.json') };
}
