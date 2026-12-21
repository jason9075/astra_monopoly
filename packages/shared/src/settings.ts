import type { GameConfig, Sector } from './types';
import { SECTORS } from './types';

/** One tunable number in GameConfig, addressed by a dotted path (e.g. `stock.sectors.TECH.sigma`). */
export interface SettingDef {
  path: string;
  group: string;
  label: string;
  hint?: string;
  min: number;
  max: number;
  step: number;
  /** only read when a new game starts (opening prices, starting cash…) */
  nextGame?: boolean;
  /** stored as a fraction, shown as a percentage */
  pct?: boolean;
}

const SECTOR_LABEL: Record<Sector, string> = { TECH: '💻 科技', FIN: '🏦 金融', SHIP: '🚢 航運', ENERGY: '⚡ 能源', TOUR: '🍜 觀光餐飲' };

/** Everything the host settings page can change. hostPin is deliberately not here. */
export const SETTINGS: SettingDef[] = [
  { path: 'teamCount', group: '隊伍', label: '隊伍數', min: 2, max: 5, step: 1, nextGame: true,
    hint: '大廳階段改了立即生效;遊戲進行中改的話下一局才會套用' },
  { path: 'turnsPerDay', group: '節奏', label: '每幾回合過一天', min: 1, max: 100, step: 1,
    hint: '一回合 = 一組擲一次骰。換日時 K 線收一根、股市結算一次' },

  { path: 'startCash', group: '金錢', label: '員工起始 GF', min: 0, max: 1_000_000, step: 500, nextGame: true },
  { path: 'family.startCash', group: '金錢', label: 'AI 名人起始 GF', min: 0, max: 1_000_000, step: 500, nextGame: true },
  { path: 'salary', group: '金錢', label: '經過起點薪水', min: 0, max: 100_000, step: 100 },
  { path: 'hospitalFee', group: '金錢', label: '住院費', min: 0, max: 100_000, step: 100 },
  { path: 'rentRate', group: '金錢', label: '過路費 = 地價 ×', min: 0, max: 5, step: 0.05 },
  { path: 'rentMultiplier', group: '金錢', label: '每升一級過路費 ×', min: 1, max: 10, step: 0.5 },
  { path: 'upgradeCostRate', group: '金錢', label: '升級費 = 地價 ×', min: 0, max: 5, step: 0.05 },
  { path: 'teamBonus', group: '金錢', label: '冠軍隊每人獎勵 GF', min: 0, max: 1_000_000, step: 500,
    hint: '結算時團隊總資產最高的組(同分都算),每位組員加這麼多 GF;0 = 不發' },
  ...(['S', 'A', 'B', 'C'] as const).map((k): SettingDef =>
    ({ path: `minigamePrize.${k}`, group: '小遊戲獎金(每人)', label: `${k} 級`, min: 0, max: 100_000, step: 100,
      ...(k === 'S' ? { hint: '狂點加班第 1 / 2 / 3 名和第 4 名以後 = S / A / B / C 級;實體遊戲的三種獎金 = S / A / B 級' } : {}) })),

  { path: 'stock.mu', group: '股市', label: '每步漂移', min: -0.05, max: 0.05, step: 0.001, pct: true },
  { path: 'stock.crowdImpact', group: '股市', label: '散戶下單影響力', min: 0, max: 1, step: 0.05, pct: true,
    hint: '員工和 AI 名人買賣也會推動股價,力道是 Gary 同金額出手的幾成;0 = 只有 Gary、主力、卡片和快訊會動股價' },
  { path: 'stock.reversion', group: '股市', label: '回歸起始價力道', min: 0, max: 0.5, step: 0.005, pct: true,
    hint: '每一步往起始價拉回的比例,0 = 純隨機漫步' },
  ...SECTORS.map((k): SettingDef =>
    ({ path: `stock.sectors.${k}.open`, group: '股市', label: `${SECTOR_LABEL[k]} 起始價`, min: 1, max: 1_000_000, step: 1, nextGame: true })),
  ...SECTORS.map((k): SettingDef =>
    ({ path: `stock.sectors.${k}.sigma`, group: '股市', label: `${SECTOR_LABEL[k]} 波動`, min: 0, max: 0.5, step: 0.001, pct: true })),

  { path: 'macroChance', group: '市場快訊', label: '每回合觸發機率', min: 0, max: 1, step: 0.05, pct: true },
  { path: 'macroStartRound', group: '市場快訊', label: '從第幾天開始', min: 0, max: 100, step: 1 },
  { path: 'macroGapDays', group: '市場快訊', label: '兩則之間至少隔幾天', min: 0, max: 100, step: 1 },

  { path: 'boss.startChips', group: 'Gary 主力', label: '起始籌碼', min: 0, max: 10_000_000, step: 1000, nextGame: true },
  { path: 'boss.cooldownTurns', group: 'Gary 主力', label: '出手冷卻(回合)', min: 0, max: 100, step: 1,
    hint: '每次出手後要等幾回合(幾組擲完骰)才能再出手;0 = 不冷卻' },
  { path: 'boss.maxTrade', group: 'Gary 主力', label: '單筆上限 GF', min: 0, max: 10_000_000, step: 500 },
  { path: 'boss.depth', group: 'Gary 主力', label: '市場深度 GF', min: 1, max: 10_000_000, step: 1000,
    hint: '影響% = 下單金額 ÷ 深度' },
  { path: 'boss.maxImpact', group: 'Gary 主力', label: '單筆影響上限', min: 0, max: 1, step: 0.01, pct: true },
  { path: 'boss.shortLimit', group: 'Gary 主力', label: '放空上限 GF', min: 0, max: 10_000_000, step: 1000 },
  { path: 'boss.rumorThreshold', group: 'Gary 主力', label: '跳出傳聞的金額', min: 0, max: 10_000_000, step: 500 },

  { path: 'whale.enabled', group: '隱藏主力', label: '啟用(1 開 / 0 關)', min: 0, max: 1, step: 1, nextGame: true,
    hint: '開局秘密抽一位 AI 名人當主力:先低調吸籌、再拉抬、最後倒貨,結算時才揭曉' },
  { path: 'whale.startChips', group: '隱藏主力', label: '起始籌碼', min: 0, max: 10_000_000, step: 1000, nextGame: true },
  { path: 'whale.impactRate', group: '隱藏主力', label: '影響力(Gary 的幾成)', min: 0, max: 1, step: 0.05, pct: true },
  { path: 'whale.accumulateAmount', group: '隱藏主力', label: '每次吸籌 GF', min: 0, max: 10_000_000, step: 500,
    hint: '低於「跳出傳聞的金額」才不會被發現' },
  { path: 'whale.accumulateDays', group: '隱藏主力', label: '吸籌幾次後拉抬', min: 0, max: 20, step: 1 },
  { path: 'whale.pumpAmount', group: '隱藏主力', label: '拉抬 GF', min: 0, max: 10_000_000, step: 500 },
  { path: 'whale.takeProfit', group: '隱藏主力', label: '漲多少就倒貨', min: 0, max: 2, step: 0.01, pct: true },
  { path: 'whale.holdDays', group: '隱藏主力', label: '最多抱幾天', min: 1, max: 20, step: 1 },
];

const DEF_BY_PATH = new Map(SETTINGS.map(d => [d.path, d]));

/** Read a number at a dotted path (undefined when any step is missing). */
export function getSetting(g: GameConfig, path: string): number | undefined {
  const v = path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), g);
  return typeof v === 'number' ? v : undefined;
}

/** Write a number at a dotted path in place, creating missing objects on the way. */
export function setSetting(g: GameConfig, path: string, value: number): void {
  const keys = path.split('.');
  let o = g as unknown as Record<string, unknown>;
  for (const k of keys.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
  o[keys[keys.length - 1]] = value;
}

/** Why `value` is not allowed for `path`, or null when it is. */
export function settingError(path: string, value: unknown): string | null {
  const d = DEF_BY_PATH.get(path);
  if (!d) return `unknown setting ${path}`;
  if (typeof value !== 'number' || !Number.isFinite(value)) return `${d.label}: not a number`;
  if (value < d.min || value > d.max) return `${d.label}: must be ${d.min}–${d.max}`;
  if (d.step >= 1 && !Number.isInteger(value)) return `${d.label}: must be a whole number`;
  return null;
}
