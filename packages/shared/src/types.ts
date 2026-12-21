export type Sector = 'TECH' | 'FIN' | 'SHIP' | 'ENERGY' | 'TOUR';
export const SECTORS: Sector[] = ['TECH', 'FIN', 'SHIP', 'ENERGY', 'TOUR'];

export type Phase =
  | 'LOBBY' | 'TEAM_DRAW' | 'WAIT_ROLL' | 'MOVING' | 'BUY_DECISION'
  | 'CARD' | 'MINIGAME' | 'END_TURN' | 'PAUSED' | 'SETTLEMENT';

export interface Player {
  id: string; name: string; role: 'staff' | 'boss' | 'family'; teamId: string | null; avatarUrl: string;
  cash: number; shares: Record<Sector, number>;
  /** GF paid for each sector's current holding (average-cost basis); unset when flat or in old saves */
  cost?: Partial<Record<Sector, number>>;
  status: 'active' | 'jail' | 'hospital';
  heldUntilStep?: number;
  connected: boolean;
  /** position in the team's roll rotation (set by the draw or the host's manual line-up) */
  seat?: number;
  /** celebrity characters (role 'family'): emoji avatar; `ai` is always true for them */
  emoji?: string;
  ai?: boolean;
  /** 3D pawn: `villager_<model>.glb`; unset = the player's own model if there is one, else a generic villager */
  model?: string;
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

export interface PlayerConfig {
  id: string; name: string; role: 'staff' | 'boss'; avatar: string;
  /** 3D pawn model id (`villager_<model>.glb`); unset = `villager_<id>` when it exists, else generic */
  model?: string;
}
/** AI trading personality for a celebrity character. */
export type FamilyStyle = 'tariff' | 'momentum' | 'tech' | 'meme' | 'follower' | 'steady' | 'contrarian' | 'value' | 'inverse';
/** Celebrity characters (role 'family'): always played by the AI, they only trade stocks and move the market. */
export interface CharacterConfig { id: string; name: string; emoji: string; tagline: string; style: FamilyStyle; favorite: Sector[]; activity: number }

export interface GameConfig {
  startCash: number; salary: number; hospitalFee: number;
  /** teams a new game starts with (2–5, default 3); changed in the lobby it applies right away */
  teamCount?: number;
  /** team turns (one roll each) per day; unset = one round of every team. A day closes the daily candle,
   *  moves the market and resets Gary's once-a-day trade. */
  turnsPerDay?: number;
  /** random team draw: player id → ids it is never dealt onto the same team with (manual line-ups ignore it) */
  drawApart?: Record<string, string[]>;
  /** chance that market news (Config.macro) breaks at the end of a turn; 0 / unset = never */
  macroChance?: number;
  /** no news before this day (round index, 0 = day 1); default 3 */
  macroStartRound?: number;
  /** at least this many days between two news items; default 3 */
  macroGapDays?: number;
  /** settlement: every member of the top team (by pre-bonus total; ties share it) gets this much GF; 0 / unset = off */
  teamBonus?: number;
  rentRate: number; rentMultiplier: number; maxLevel: number;
  upgradeCostRate: number; diceCount: number;
  /** minigame prize per person by grade; defaults to DEFAULT_MINI_PRIZE */
  minigamePrize?: Record<'S' | 'A' | 'B' | 'C', number>;
  /** celebrity characters' starting GF (default: startCash) */
  family?: { startCash: number };
  weak: { p0: number; delta: number; pMax: number };
  stock: {
    mu: number; epsClip: number; minRatio: number;
    /** per-step pull back toward the opening price in log space (0 = pure random walk): pumps fade unless kept up */
    reversion?: number;
    /** crowd (employee / AI celebrity) orders move the price by this share of Gary's impact for the same GF (0 = not at all) */
    crowdImpact?: number;
    sectors: Record<Sector, { name: string; open: number; sigma: number }>;
  };
  boss: {
    startChips: number; perUnit: number; depth: number; maxImpact: number; rumorThreshold: number;
    /** largest single order (GF); unset = no limit */
    maxTrade?: number;
    /** how far Gary may short a sector (GF at the sale price); shares go negative and must be bought back */
    shortLimit?: number;
    /** team turns Gary waits after a trade before the next one (0 = no wait) */
    cooldownTurns?: number;
  };
  /** hidden whale: one celebrity secretly picked at game start runs a pump-and-dump; unset = off */
  whale?: WhaleConfig;
  hostPin: string;
}
/** Hidden-whale tuning. Impact uses Gary's depth/maxImpact scaled by impactRate. */
export interface WhaleConfig {
  /** 1 = pick a hidden whale when a new game starts, 0 = off */
  enabled: number;
  startChips: number;
  /** share of Gary's price impact (0–1) */
  impactRate: number;
  /** GF per quiet daily buy (keep it under boss.rumorThreshold) and how many before the pump */
  accumulateAmount: number; accumulateDays: number;
  pumpAmount: number;
  /** dump once the price is this far above the average cost (0.15 = +15%) … */
  takeProfit: number;
  /** … or this many days after the pump at the latest */
  holdDays: number;
}
export interface WhaleRecord { round: number; kind: 'accumulate' | 'pump' | 'dump'; sector: Sector; side: 'buy' | 'sell'; amount: number; pctImpact: number }
/** Hidden-whale state. Stripped from every snapshot until the settlement reveal. */
export interface WhaleState {
  /** the celebrity it hides behind (a role 'family' player id) */
  id: string;
  /** its own pool, never on the celebrity's Player */
  chips: number; startChips: number; shares: Record<Sector, number>;
  phase: 'accumulate' | 'hold';
  target: Sector | null;
  /** GF paid for the current position (for the average cost) */
  cost: number;
  /** quiet buys done in this cycle */
  buys: number;
  pumpRound: number; peopleAtPump: number;
  lastTradeRound: number;
  records: WhaleRecord[];
}
/** Settlement reveal of the hidden whale. */
export interface WhaleReveal { id: string; name: string; emoji: string; startChips: number; net: number; records: WhaleRecord[] }

export interface Config { game: GameConfig; board: Tile[]; cards: Card[]; players: PlayerConfig[]; characters?: CharacterConfig[]; macro?: MacroEvent[] }

/** 'physical': played for real in the room; the host only enters who won how much */
export type MiniKind = 'catch' | 'whack' | 'rps' | 'clicker' | 'physical';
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

/** Gary's position side: long holds shares, short owes them (shares < 0). */
export type BossSide = 'long' | 'short';
/**
 * One of Gary's orders. `side` is the price direction of the fill (buy = opens a long or covers a
 * short); `kind` says whether it opened/added or closed, and a close carries the realised `pnl`.
 */
export interface BossRecord {
  step: number; round: number; sector: Sector; side: 'buy' | 'sell'; amount: number; priceBefore: number;
  pctImpact: number; affected: number; empDelta: number;
  /** unset in old saves */
  kind?: 'open' | 'close'; pnl?: number;
}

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
  /** a new day's market-open table is on screen; holds the next roll until it times out (DAY_OPEN_MS) */
  dayOpen?: boolean;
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
  boss: {
    /** first step (team turn) Gary may trade again; set from boss.cooldownTurns on each trade */
    nextTradeStep: number; records: BossRecord[]; gifts: { step: number; to: string; amount: number }[];
    /** average entry price of each open position (per share, always positive); unset when flat */
    avg?: Partial<Record<Sector, number>> };
  /** hidden whale (unset in old saves or when off); snapshots strip it before the settlement */
  whale?: WhaleState | null;
  /** net worth (cash + stocks at market) of every player, one point per finished turn; step 0 = after the team draw */
  wealth?: { step: number; round: number; values: Record<string, number> }[];
  settleRequested: boolean;
  result: null | { individual: { id: string; name: string; net: number; cash: number; stockValue: number; landValue?: number; bonus?: number }[]; teams: { id: string; name: string; total: number; propValue: number; bonus?: number }[]; whale?: WhaleReveal };
  log: GameEvent[];
  seq: number;
}

export interface Fx { type: string; duration: number; [k: string]: any }

export type Action =
  | { type: 'conn'; playerId: string; connected: boolean }
  | { type: 'host:start' } | { type: 'host:drawTeams' }
  /** manual line-up: team order = turn order, member order = roll order; empty teams sit out, unlisted staff don't play */
  | { type: 'host:setTeams'; teams: { id: string; members: string[] }[] }
  /** add a latecomer without a team to the end of a team's rotation */
  | { type: 'host:assign'; playerId: string; teamId: string }
  /** settings page roster: add / rename / re-model players; removing someone already on a team is refused */
  | { type: 'host:roster'; players: PlayerConfig[] }
  | { type: 'host:pause' } | { type: 'host:resume' } | { type: 'host:settle' }
  | { type: 'turn:roll'; playerId: string; step: number }
  | { type: 'anim:done'; step: number; phase: Phase }
  /** `buyerId`: the roller names the teammate who pays and owns it (default: the sender) */
  | { type: 'land:buy'; playerId: string; step: number; buyerId?: string }
  | { type: 'land:pass'; playerId: string; step: number }
  | { type: 'land:upgrade'; playerId: string; step: number }
  | { type: 'stock:trade'; playerId: string; sector: Sector; qty: number }
  /** open or add to a position worth `amount` GF; fails on the opposite side ('close first') */
  | { type: 'boss:open'; playerId: string; sector: Sector; side: BossSide; amount: number }
  /** close `fraction` (0–1] of the position, capped at boss.maxTrade per order */
  | { type: 'boss:close'; playerId: string; sector: Sector; fraction: number }
  | { type: 'boss:gift'; playerId: string; to: string; amount: number }
  | { type: 'boss:bomb'; playerId: string; x: number }
  | { type: 'mg:input'; playerId: string; data: any }
  | { type: 'mg:tick'; dt: number }
  | { type: 'host:miniStart' }
  /** physical game result: prize by player id for the roller's team (a preset tier or 0; left out = 0) */
  | { type: 'host:miniAward'; prizes: Record<string, number> }
  /** flip the event card (host, or the roller from their phone) */
  | { type: 'card:reveal'; playerId?: string }
  /** close the open event card (host's 繼續); the turn ends here */
  | { type: 'host:cardClose' }
  /** close the market-news flash (host's 繼續); rolling is held until then */
  | { type: 'host:newsClose' }
  | { type: 'host:buy' } | { type: 'host:pass' } | { type: 'host:upgrade' };

export interface ReduceResult { state: GameState; fx: Fx[]; error?: string }
