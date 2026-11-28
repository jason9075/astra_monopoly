// Road geometry lives in @astra/shared so the phone's 2D map draws the same board.
export { HOSP_POS, JAIL_POS, N_TILES, PATH, PATH_LENGTH, TILE, distToPath, faceInward, frameAt, insideLoop, sampleAt, tileHeading, tileNormal, tilePos } from '@astra/shared';

export const SECTOR_COLOR: Record<string, string> = { TECH: '#4c8dff', FIN: '#e0b030', SHIP: '#5e7f99', ENERGY: '#34b56f', TOUR: '#ff8a4c' };
export const SECTOR_NAME: Record<string, string> = { TECH: '💻 科技', FIN: '🏦 金融', SHIP: '🚢 航運', ENERGY: '⚡ 能源', TOUR: '🍜 觀光餐飲' };
