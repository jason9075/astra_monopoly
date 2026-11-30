import type { CharacterConfig, PlayerConfig } from './types';

/** Player ids double as token keys and model filenames, so keep them to a safe ASCII slug. */
export const PLAYER_ID_RE = /^[a-z0-9_-]{1,24}$/;
export const PLAYER_NAME_MAX = 16;

/**
 * Why a roster from the settings page (or data/players.json) can't be used, or null when it can.
 * Checks shape only; whether a removal is allowed mid-game is the reducer's call.
 */
export function rosterError(players: unknown, characters: CharacterConfig[] = [], models?: readonly string[]): string | null {
  if (!Array.isArray(players)) return 'players must be a list';
  const ids = new Set<string>();
  const taken = new Set(characters.map(c => c.id));
  let bosses = 0;
  for (const p of players as Partial<PlayerConfig>[]) {
    if (!p || typeof p !== 'object') return 'bad player entry';
    if (typeof p.id !== 'string' || !PLAYER_ID_RE.test(p.id)) return `id「${String(p.id)}」只能用小寫英數、_、-(最多 24 字)`;
    if (ids.has(p.id)) return `id「${p.id}」重複`;
    if (taken.has(p.id)) return `id「${p.id}」和 AI 名人撞名`;
    ids.add(p.id);
    const name = typeof p.name === 'string' ? p.name.trim() : '';
    if (!name || name.length > PLAYER_NAME_MAX) return `${p.id}:名字要 1–${PLAYER_NAME_MAX} 個字`;
    if (p.role !== 'staff' && p.role !== 'boss') return `${p.id}:role 只能是 staff 或 boss`;
    if (p.role === 'boss') bosses++;
    if (typeof p.avatar !== 'string') return `${p.id}:avatar 必須是字串`;
    if (p.model !== undefined && (typeof p.model !== 'string' || (models && !models.includes(p.model))))
      return `${p.id}:找不到模型「${String(p.model)}」`;
  }
  if (bosses > 1) return '只能有一位老闆';
  if (!players.some(p => (p as PlayerConfig).role === 'staff')) return '至少要有一位員工';
  return null;
}

/** Trimmed copy with only the known fields, so whatever the client sent never leaks into config. */
export const cleanRoster = (players: PlayerConfig[]): PlayerConfig[] =>
  players.map(p => ({
    id: p.id, name: p.name.trim(), role: p.role, avatar: p.avatar,
    ...(p.model ? { model: p.model } : {}),
  }));
