export type Sector = 'TECH' | 'FIN' | 'SHIP' | 'ENERGY' | 'TOUR';
export const SECTORS: Sector[] = ['TECH', 'FIN', 'SHIP', 'ENERGY', 'TOUR'];

export type Phase =
  | 'LOBBY' | 'TEAM_DRAW' | 'WAIT_ROLL' | 'MOVING' | 'BUY_DECISION'
  | 'CARD' | 'MINIGAME' | 'END_TURN' | 'PAUSED' | 'SETTLEMENT';

export interface Player {
  id: string; name: string; role: 'staff' | 'boss' | 'family'; teamId: string | null; avatarUrl: string;
  cash: number; shares: Record<Sector, number>;
  status: 'active' | 'jail' | 'hospital';
  heldUntilStep?: number;
  connected: boolean;
  /** position in the team's roll rotation (set by the draw or the host's manual line-up) */
  seat?: number;
  /** family characters (role 'family'): emoji avatar, whose relative they are, and whether the AI is playing them */
  emoji?: string;
  familyOf?: string | null;
  ai?: boolean;
}
export interface Team {
  id: string; name: string; position: number; color: string;
  /** the one member whose model stands on the board for this team (null = nobody active) */
  repId?: string | null;
  /** rotation pointer into the team's member list: the next roller is the first active member from here */
  rollIdx?: number;
}
export interface Property { tileId: number; teamId: string | null; ownerId: string | null; level: 0 | 1 | 2; invested: number }

export type TileType = 'start' | 'land' | 'event' | 'game';
export interface Tile { id: number; type: TileType; name: string; sector?: Sector; price?: number }

export type CardEffect =
  | { type: 'cash'; target: 'roller' | 'team' | 'all'; amount: number; includeHeld?: boolean }
  | { type: 'stock'; sector: Sector; pct: number }
  | { type: 'jail' | 'hospital'; target: 'roller' | 'team' | 'all' }
  | { type: 'move'; target: 'team'; steps: number }
  | { type: 'boss'; amount: number };
/** 命運卡: drawn on a 命運 tile, affects only the player who landed there (cash, jail, hospital, a few steps). */
export interface Card { id: string; title: string; text: string; tone: 'good' | 'bad'; effects: CardEffect[] }

/** Market news starring one of the celebrity characters: breaks at random at a turn end and only moves stock prices. */
/** A market-news item as shown: the event plus the sector moves it caused. */
export interface NewsShown {
  id: string; title: string; text: string; character: string; name: string; emoji: string;
  moves: { sector: Sector; pct: number; before: number; after: number }[];
}

export interface MacroEvent { id: string; character: string; title: string; text: string; effects: { sector: Sector; pct: number }[] }

export interface PlayerConfig { id: string; name: string; role: 'staff' | 'boss'; avatar: string }
/** AI trading personality for an unclaimed family character. */
export type FamilyStyle = 'tariff' | 'momentum' | 'tech' | 'meme' | 'follower' | 'steady' | 'contrarian' | 'value' | 'inverse';
/** Celebrity characters for employees' family: they only trade stocks; unclaimed ones are played by the AI. */
export interface CharacterConfig { id: string; name: string; emoji: string; tagline: string; style: FamilyStyle; favorite: Sector[]; activity: number }

export interface GameConfig {
  startCash: number; salary: number; hospitalFee: number; buyDecisionSeconds: number;
  /** teams a new game starts with (2–5, default 3); changed in the lobby it applies right away */
  teamCount?: number;
  /** team turns (one roll each) per day; unset = one round of every team. A day closes the daily candle,
   *  moves the market and resets Gary's once-a-day trade. */
  turnsPerDay?: number;
  /** chance that market news (Config.macro) breaks at the end of a turn; 0 / unset = never */
  macroChance?: number;
  /** no news before this day (round index, 0 = day 1); default 3 */
  macroStartRound?: number;
  /** at least this many days between two news items; default 3 */
  macroGapDays?: number;
  rentRate: number; rentMultiplier: number; maxLevel: number;
  upgradeCostRate: number; diceCount: number;
  /** minigame prize per person by grade; defaults to DEFAULT_MINI_PRIZE */
  minigamePrize?: Record<'S' | 'A' | 'B' | 'C', number>;
  /** family characters' starting GF (default: startCash) */
  family?: { startCash: number };
  weak: { p0: number; delta: number; pMax: number };
  stock: {
    mu: number; epsClip: number; minRatio: number;
    /** per-step pull back toward the opening price in log space (0 = pure random walk): pumps fade unless kept up */
    reversion?: number;
    sectors: Record<Sector, { name: string; open: number; sigma: number }>;
  };
  boss: {
    startChips: number; perUnit: number; depth: number; maxImpact: number; rumorThreshold: number;
    /** largest single order (GF); unset = no limit */
    maxTrade?: number;
    /** how far Gary may short a sector (GF at the sale price); shares go negative and must be bought back */
    shortLimit?: number;
  };
  hostPin: string;
}
export interface Config { game: GameConfig; board: Tile[]; cards: Card[]; players: PlayerConfig[]; characters?: CharacterConfig[]; macro?: MacroEvent[] }

export type MiniKind = 'catch' | 'whack' | 'rps' | 'clicker';
export interface MiniState {
  kind: MiniKind;
  participants: string[];
  rollerId: string;
  teamId: string;
  elapsed: number; duration: number;
  seed: number;
  data: Record<string, any>;
  finished: boolean;
  /** false while the rules are on screen; the host starts it. (undefined in old saves = started) */
  started?: boolean;
}

export type Pending =
  | { kind: 'none' }
  | { kind: 'land'; tileId: number }
  | { kind: 'buy'; tileId: number; price: number; allowProxy: boolean }
  | { kind: 'upgrade'; tileId: number; cost: number; deciderId: string }
  | { kind: 'card'; cardId: string }
  /** landed on an event tile: waiting for the host or the roller to flip the card */
  | { kind: 'cardReveal' }
  | { kind: 'game' };

export interface Candle { d: number; o: number; h: number; l: number; c: number }

export interface GameEvent { seq: number; step: number; kind: string; [k: string]: any }

export interface BossRecord { step: number; round: number; sector: Sector; side: 'buy' | 'sell'; amount: number; priceBefore: number; pctImpact: number; affected: number; empDelta: number }

export interface GameState {
  phase: Phase; pausedFrom?: Phase;
  step: number; round: number; currentTeam: number; rollerId: string | null;
  players: Record<string, Player>;
  teams: Team[];
  properties: Property[];
  /** history: one point per step; candles: daily OHLC (d < 0 = pre-game backstory, d = round) */
  stocks: Record<Sector, { price: number; history: number[]; candles?: Candle[] }>;
  deckGood: string[]; deckOther: string[];
  /** market-news draw pile (MacroEvent ids); unset in old saves */
  deckMacro?: string[];
  /** market news on screen; blocks the next roll until the host presses 繼續 (host:newsClose) */
  news?: NewsShown | null;
  /** turns played in the current day (only used when game.turnsPerDay is set) */
  dayTurns?: number;
  /** round the last news broke (for macroGapDays) */
  lastMacroRound?: number;
  rngState: number;
  pending: Pending;
  minigame: MiniState | null;
  /** `card` + `summary` (resolved effects: who paid, who went to jail…) let the screen redraw the
   *  open card from state alone, e.g. after a reload while waiting for the host's 繼續 */
  lastCard: { cardId: string; rollerId: string | null; effects: CardEffect[]; card?: Card; summary?: Fx[] } | null;
  boss: { lastTradeRound: number; records: BossRecord[]; gifts: { step: number; to: string; amount: number }[] };
  /** net worth (cash + stocks at market) of every player, one point per finished turn; step 0 = after the team draw */
  wealth?: { step: number; round: number; values: Record<string, number> }[];
  settleRequested: boolean;
  result: null | { individual: { id: string; name: string; net: number; cash: number; stockValue: number; landValue?: number }[]; teams: { id: string; name: string; total: number; propValue: number }[]; family?: { id: string; name: string; emoji?: string; net: number; familyOf?: string | null; ai?: boolean }[] };
  log: GameEvent[];
  seq: number;
}

export interface Fx { type: string; duration: number; [k: string]: any }

export type Action =
  | { type: 'conn'; playerId: string; connected: boolean }
  | { type: 'host:start' } | { type: 'host:drawTeams' }
  /** manual line-up: team order = turn order, member order = roll order; empty teams sit out, unlisted staff don't play */
  | { type: 'host:setTeams'; teams: { id: string; members: string[] }[] }
  /** an employee's family member takes over a celebrity character (it stops being AI-played) */
  | { type: 'family:claim'; playerId: string; familyOf: string }
  /** add a latecomer without a team to the end of a team's rotation */
  | { type: 'host:assign'; playerId: string; teamId: string }
  | { type: 'host:pause' } | { type: 'host:resume' } | { type: 'host:settle' }
  | { type: 'turn:roll'; playerId: string; step: number }
  | { type: 'anim:done'; step: number; phase: Phase }
  | { type: 'land:buy'; playerId: string; step: number }
  | { type: 'land:pass'; playerId: string; step: number }
  | { type: 'land:upgrade'; playerId: string; step: number }
  | { type: 'land:timeout'; step: number }
  | { type: 'stock:trade'; playerId: string; sector: Sector; qty: number }
  | { type: 'boss:trade'; playerId: string; sector: Sector; amount: number; side: 'buy' | 'sell' }
  | { type: 'boss:gift'; playerId: string; to: string; amount: number }
  | { type: 'boss:bomb'; playerId: string; x: number }
  | { type: 'mg:input'; playerId: string; data: any }
  | { type: 'mg:tick'; dt: number }
  | { type: 'host:miniStart' }
  /** flip the event card (host, or the roller from their phone) */
  | { type: 'card:reveal'; playerId?: string }
  /** close the open event card (host's 繼續); the turn ends here */
  | { type: 'host:cardClose' }
  /** close the market-news flash (host's 繼續); rolling is held until then */
  | { type: 'host:newsClose' }
  | { type: 'host:buy' } | { type: 'host:pass' } | { type: 'host:upgrade' };

export interface ReduceResult { state: GameState; fx: Fx[]; error?: string }
