/** Look of the 3D world on the main screen. Picked on the host settings page, pushed to every screen. */
export const THEMES = [
  { id: 'default', label: '🌸 春日台北', hint: '晴天、櫻花瓣與蝴蝶' },
  { id: 'xmas', label: '🎄 聖誕節', hint: '雪地、降雪、聖誕樹、雪人、禮物與麋鹿雪橇' },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];
export const DEFAULT_THEME: ThemeId = 'default';
export const isThemeId = (v: unknown): v is ThemeId => THEMES.some(t => t.id === v);
