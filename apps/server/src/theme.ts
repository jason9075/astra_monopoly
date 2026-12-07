import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_THEME, isThemeId, type ThemeId } from '@astra/shared';

/** The host-picked world theme, kept in the data dir (theme.json) so it survives a restart. */
export class ThemeStore {
  theme: ThemeId = DEFAULT_THEME;

  constructor(private readonly file: string) {
    if (!existsSync(file)) return;
    try {
      const saved = (JSON.parse(readFileSync(file, 'utf8')) as { theme?: unknown }).theme;
      if (isThemeId(saved)) this.theme = saved;
      else console.warn(`[theme] ignoring unknown theme ${String(saved)} in ${file}`);
    } catch (e) {
      console.error(`[theme] could not read ${file}, using ${DEFAULT_THEME}`, e);
    }
  }

  set(theme: ThemeId) {
    this.theme = theme;
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    writeFileSync(tmp, JSON.stringify({ theme }, null, 2));
    renameSync(tmp, this.file);
  }
}
