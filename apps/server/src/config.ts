import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from '@astra/shared';

export function loadConfig(dir: string): Config {
  const rd = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const characters = existsSync(join(dir, 'characters.json')) ? rd('characters.json') : [];
  const macro = existsSync(join(dir, 'macro.json')) ? rd('macro.json') : [];
  return { game: rd('game.json'), board: rd('board.json'), cards: rd('cards.json'), players: rd('players.json'), characters, macro };
}
