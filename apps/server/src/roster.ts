import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cleanRoster, rosterError } from '@astra/shared';
import type { Config, PlayerConfig } from '@astra/shared';

/** Pawn models on disk: `villager_<id>.glb` → `<id>` (the bare `villager.glb` is the generic fallback). */
export function listModels(configDir: string): string[] {
  const dir = join(configDir, 'models/props');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map(f => /^villager_(.+)\.glb$/.exec(f)?.[1])
    .filter((m): m is string => !!m)
    .sort();
}

/**
 * Host-edited player list. Like SettingsStore it lives in the data dir (players.json) so
 * config/players.json stays as shipped; when present it replaces cfg.players at boot, so every
 * reader (/api/config, initState on restart) sees the edited list.
 */
export class RosterStore {
  readonly base: PlayerConfig[];

  constructor(private readonly file: string, private readonly cfg: Config, readonly models: string[]) {
    this.base = cfg.players;
    if (!existsSync(file)) return;
    try {
      const saved: unknown = JSON.parse(readFileSync(file, 'utf8'));
      const err = rosterError(saved, cfg.characters, models);
      if (err) { console.warn(`[roster] ignoring ${file}: ${err}`); return; }
      cfg.players = cleanRoster(saved as PlayerConfig[]);
      console.log(`[roster] ${cfg.players.length} player(s) from ${file}`);
    } catch (e) {
      console.error(`[roster] could not read ${file}, using config/players.json`, e);
    }
  }

  get players(): PlayerConfig[] { return this.cfg.players; }

  /** Shape check for a list from the settings page; null when it is usable. */
  check(players: unknown): string | null {
    return rosterError(players, this.cfg.characters, this.models);
  }

  /** Make `players` the live roster and persist it (call only after the game accepted it). */
  save(players: PlayerConfig[]) {
    this.cfg.players = players;
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    writeFileSync(tmp, JSON.stringify(players, null, 2));
    renameSync(tmp, this.file);
  }
}
