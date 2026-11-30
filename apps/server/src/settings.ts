import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { SETTINGS, getSetting, setSetting, settingError } from '@astra/shared';
import type { GameConfig } from '@astra/shared';

/** path → value; null reverts a setting to config/game.json */
export type SettingsPatch = Record<string, number | null>;

/**
 * Host-edited overrides on top of config/game.json. They live in the data dir (settings.json, flat
 * `path → number`) so config/ stays as shipped in git, and are applied to the live GameConfig object in
 * place: the engine reads it on every action, so most changes take effect on the next turn.
 */
export class SettingsStore {
  private readonly base: GameConfig;
  private overrides: Record<string, number> = {};

  constructor(private readonly file: string, private readonly game: GameConfig) {
    this.base = structuredClone(game);
    if (!existsSync(file)) return;
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      for (const [path, v] of Object.entries(saved)) {
        const err = settingError(path, v);
        if (err) { console.warn(`[settings] ignoring ${path} from ${file}: ${err}`); continue; }
        this.overrides[path] = v as number;
        setSetting(game, path, v as number);
      }
      console.log(`[settings] ${Object.keys(this.overrides).length} override(s) from ${file}`);
    } catch (e) {
      console.error(`[settings] could not read ${file}, using config/game.json`, e);
    }
  }

  /** Current value and the config/game.json default for every setting. */
  view(): { path: string; value: number | undefined; base: number | undefined }[] {
    return SETTINGS.map(d => ({ path: d.path, value: getSetting(this.game, d.path), base: getSetting(this.base, d.path) }));
  }

  /** Validate the whole patch first, then apply and persist it (all or nothing). Returns an error or null. */
  apply(patch: SettingsPatch): string | null {
    for (const [path, v] of Object.entries(patch)) {
      if (v === null) { if (!SETTINGS.some(d => d.path === path)) return `unknown setting ${path}`; continue; }
      const err = settingError(path, v);
      if (err) return err;
    }
    for (const [path, v] of Object.entries(patch)) {
      const baseValue = getSetting(this.base, path);
      if (v === null || v === baseValue) {
        delete this.overrides[path];
        if (baseValue !== undefined) setSetting(this.game, path, baseValue);
        else this.unset(path);
      } else {
        this.overrides[path] = v;
        setSetting(this.game, path, v);
      }
    }
    this.persist();
    return null;
  }

  /** Drop a value config/game.json never had (back to the engine's built-in default). */
  private unset(path: string) {
    const keys = path.split('.');
    const parent = keys.slice(0, -1).reduce<any>((o, k) => o?.[k], this.game);
    if (parent) delete parent[keys[keys.length - 1]];
  }

  private persist() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    writeFileSync(tmp, JSON.stringify(this.overrides, null, 2));
    renameSync(tmp, this.file);
  }
}
