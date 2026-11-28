import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HOSP_POS, JAIL_POS, PATH, TILE, frameAt, teamMembers, tileNormal, tilePos } from '@astra/shared';
import type { Config, GameConfig, GameState, Player, Team, Tile } from '@astra/shared';
import { Gf } from './Gf';

type BoardCfg = { board: Tile[]; game: GameConfig };

// /api/config never changes during a game: fetch it once per page load and share the promise.
let cfgPromise: Promise<BoardCfg> | null = null;
const loadCfg = (): Promise<BoardCfg> =>
  (cfgPromise ??= fetch('/api/config')
    .then(r => r.json() as Promise<Pick<Config, 'board' | 'game'>>)
    .catch((e: unknown) => { cfgPromise = null; throw e; }));

const TYPE_FILL: Record<Tile['type'], string> = { start: '#fdd32a', land: '#ffffff', event: '#efe8ff', game: '#e3f6ea' };
const TYPE_ICON: Partial<Record<Tile['type'], string>> = { start: '🏁', event: '🔮', game: '🎮' };
const TYPE_DESC: Record<Tile['type'], string> = {
  start: '起點:每次經過或停在這裡,全隊在場成員都領薪水。',
  land: '',
  event: '命運格:擲骰者翻一張命運卡,只影響踩到的人。',
  game: '小遊戲格:全隊一起上場(家屬也會加入),依成績拿獎金。',
};

/** Rent the visiting team pays on a land tile at a given level (mirrors engine payRent). */
const rentOf = (g: GameConfig, price: number, level: number): number =>
  Math.round(price * g.rentRate * Math.pow(g.rentMultiplier, level));

/** Fitted viewBox around the road plus room for pawns sitting outside it. */
const VB = (() => {
  const xs = PATH.map(p => p[0]), zs = PATH.map(p => p[1]);
  const m = TILE * 1.6;
  const x = Math.min(...xs) - m, y = Math.min(...zs) - m;
  return { x, y, w: Math.max(...xs) + m - x, h: Math.max(...zs) + m - y };
})();
const ZOOMS = [1, 1.6, 2.4, 3.2] as const;

/** Chance of each dice total when rolling `n` six-sided dice (2 dice → 2..12). */
function diceOdds(n: number): Map<number, number> {
  let ways = new Map<number, number>([[0, 1]]);
  for (let d = 0; d < n; d++) {
    const next = new Map<number, number>();
    for (const [sum, w] of ways) for (let f = 1; f <= 6; f++) next.set(sum + f, (next.get(sum + f) ?? 0) + w);
    ways = next;
  }
  const total = 6 ** n;
  return new Map([...ways].map(([sum, w]) => [sum, w / total]));
}

/** Where a roll from `from` ends up, per dice total. */
interface Reach { sum: number; tile: number; p: number }
const reachFrom = (from: number, nTiles: number, diceCount: number): Reach[] =>
  [...diceOdds(diceCount)].map(([sum, p]) => ({ sum, p, tile: (from + sum) % nTiles }));

const pct = (p: number): string => `${Math.round(p * 100)}%`;

/** 2D overview of the board: who stands where, who owns what, and the details of a tapped tile. */
export function BoardMap({ state, player }: { state: GameState; player: Player }) {
  const [cfg, setCfg] = useState<BoardCfg | null>(null);
  const [err, setErr] = useState(false);
  const myTeam = state.teams.find(t => t.id === player.teamId);
  const [sel, setSel] = useState<number>(() => myTeam?.position ?? state.teams[state.currentTeam]?.position ?? 0);

  const [zoomIdx, setZoomIdx] = useState(1); // open zoomed in on your team; － shows the whole board
  const [focus, setFocus] = useState(sel); // tile to centre on after a zoom
  const scroller = useRef<HTMLDivElement>(null);

  // keep the focused tile in the middle of the scroll viewport whenever the zoom or focus changes
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const [x, z] = tilePos(focus);
    el.scrollTo({
      left: ((x - VB.x) / VB.w) * el.scrollWidth - el.clientWidth / 2,
      top: ((z - VB.y) / VB.h) * el.scrollHeight - el.clientHeight / 2,
      behavior: 'smooth',
    });
  }, [zoomIdx, focus, cfg]);

  const zoomBy = (d: number) => {
    setFocus(sel);
    setZoomIdx(i => Math.min(ZOOMS.length - 1, Math.max(0, i + d)));
  };

  useEffect(() => {
    loadCfg().then(setCfg).catch((e: unknown) => { console.error('board map: /api/config failed', e); setErr(true); });
  }, []);

  const road = useMemo(() => PATH.map(p => p.join(',')).join(' '), []);

  if (err) return <div className="card"><h2>地圖</h2><div className="mut">讀不到棋盤設定,請重新整理</div></div>;
  if (!cfg) return <div className="card"><div className="mut">地圖載入中…</div></div>;

  const propOf = new Map(state.properties.map(p => [p.tileId, p]));
  const teamOf = new Map(state.teams.map(t => [t.id, t]));
  const playing = !['LOBBY', 'TEAM_DRAW'].includes(state.phase);
  const curTeam = playing ? state.teams[state.currentTeam] : undefined;
  const held = Object.values(state.players).filter(p => p.status !== 'active');
  const jailed = held.filter(p => p.status === 'jail'), hosp = held.filter(p => p.status === 'hospital');

  // dice preview from your own team (boss / family / benched: whoever is up now)
  const origin = playing ? (myTeam ?? curTeam) : undefined;
  const reach = origin ? reachFrom(origin.position, cfg.board.length, cfg.game.diceCount) : [];
  const reachAt = new Map<number, Reach[]>();
  for (const r of reach) reachAt.set(r.tile, [...(reachAt.get(r.tile) ?? []), r]);

  // teams sharing a tile fan out along the road so every pawn stays visible
  const byTile = new Map<number, Team[]>();
  if (playing) for (const t of state.teams) byTile.set(t.position, [...(byTile.get(t.position) ?? []), t]);

  return (
    <>
      <div className="card mapcard">
        <div className="mapzoom">
          <button className="b" disabled={zoomIdx === ZOOMS.length - 1} onClick={() => zoomBy(1)} aria-label="放大">＋</button>
          <button className="b" disabled={zoomIdx === 0} onClick={() => zoomBy(-1)} aria-label="縮小">－</button>
        </div>
        {/* the frame keeps the whole-board aspect at every zoom level; zooming only scrolls inside it */}
        <div className="mapscroll" ref={scroller} style={{ aspectRatio: `${VB.w} / ${VB.h}` }}>
        <svg className="boardmap" viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} role="img" aria-label="棋盤地圖"
          style={{ width: `${ZOOMS[zoomIdx] * 100}%` }}>
          <polyline points={road} className="road" />
          {cfg.board.map(t => {
            const { pos: [x, z], tangent: [tx, tz] } = frameAt(t.id);
            const prop = propOf.get(t.id);
            const owner = prop?.teamId ? teamOf.get(prop.teamId) : undefined;
            const s = TILE * 0.86;
            return (
              <g key={t.id} transform={`translate(${x} ${z}) rotate(${(Math.atan2(tz, tx) * 180) / Math.PI})`}
                className={'tile' + (sel === t.id ? ' sel' : '')} onClick={() => setSel(t.id)}>
                <rect x={-s / 2} y={-s / 2} width={s} height={s} rx={0.18}
                  fill={owner?.color ?? TYPE_FILL[t.type]} />
                {/* counter-rotate the label so it always reads upright */}
                <g transform={`rotate(${(-Math.atan2(tz, tx) * 180) / Math.PI})`}>
                  {TYPE_ICON[t.type]
                    ? <text className="ico">{TYPE_ICON[t.type]}</text>
                    : <text className={'num' + (owner ? ' on' : '')}>{prop?.level ? '★'.repeat(prop.level) : t.id}</text>}
                </g>
              </g>
            );
          })}
          {[...reachAt].map(([tile, rs]) => {
            const [x, z] = tilePos(tile), [nx, nz] = tileNormal(tile);
            // badge on the park side of the road, opposite the pawns
            return (
              <g key={'d' + tile} transform={`translate(${x - nx * TILE * 1.05} ${z - nz * TILE * 1.05})`}
                className="dice" onClick={() => setSel(tile)}>
                <circle r={0.46} />
                <text>{rs.map(r => r.sum).join('/')}</text>
              </g>
            );
          })}
          {[...byTile].flatMap(([tile, ts]) => ts.map((t, k) => {
            const [x, z] = tilePos(tile), [nx, nz] = tileNormal(tile);
            const { tangent: [tx, tz] } = frameAt(tile);
            const off = (k - (ts.length - 1) / 2) * TILE * 0.8;
            const px = x + nx * TILE * 1.15 + tx * off, pz = z + nz * TILE * 1.15 + tz * off;
            return (
              <g key={t.id} transform={`translate(${px} ${pz})`} className="pawn" onClick={() => setSel(tile)}>
                {curTeam?.id === t.id && <circle r={0.8} className="pulse" stroke={t.color} />}
                <circle r={0.62} fill={t.color} stroke={t.id === player.teamId ? '#141414' : '#fff'} strokeWidth={0.12} />
                <text>{t.name[0]}</text>
              </g>
            );
          }))}
          <HeldSpot pos={JAIL_POS} icon="🚔" label="監獄" people={jailed} teamOf={teamOf} />
          <HeldSpot pos={HOSP_POS} icon="🏥" label="醫院" people={hosp} teamOf={teamOf} />
        </svg>
        </div>
      </div>
      <TileInfo tile={cfg.board[sel]} state={state} g={cfg.game} teamsHere={byTile.get(sel) ?? []}
        reach={origin ? { team: origin, rolls: reachAt.get(sel) ?? [] } : undefined} />
    </>
  );
}

/** Jail / hospital in the park, with everyone currently inside listed by name (in their team colour). */
function HeldSpot({ pos: [x, z], icon, label, people, teamOf }: {
  pos: [number, number]; icon: string; label: string; people: Player[]; teamOf: Map<string, Team>;
}) {
  return (
    <g transform={`translate(${x} ${z})`} className="held">
      <text className="ico big">{icon}</text>
      <text y={1.5} className="lbl">{label}{people.length ? ` ×${people.length}` : ''}</text>
      {people.map((p, i) => (
        <text key={p.id} y={2.45 + i * 0.85} className="who" fill={teamOf.get(p.teamId ?? '')?.color ?? 'var(--fg)'}>
          {p.name}
        </text>))}
    </g>
  );
}

function TileInfo({ tile, state, g, teamsHere, reach }: {
  tile?: Tile; state: GameState; g: GameConfig; teamsHere: Team[];
  reach?: { team: Team; rolls: Reach[] };
}) {
  if (!tile) return null;
  const prop = state.properties.find(p => p.tileId === tile.id);
  const owner = prop?.teamId ? state.teams.find(t => t.id === prop.teamId) : undefined;
  const ownerName = prop?.ownerId ? state.players[prop.ownerId]?.name : undefined;
  const price = tile.price ?? 0;
  return (
    <div className="card tileinfo">
      <h2>#{tile.id} {TYPE_ICON[tile.type] ?? '🏠'} {tile.name}</h2>
      {!!reach?.rolls.length && <div className="reachline">🎲 {reach.team.name}擲出 {reach.rolls.map(r => r.sum).join(' 或 ')} 點會到這格
        ({pct(reach.rolls.reduce((a, r) => a + r.p, 0))})</div>}
      {tile.type !== 'land' && <div className="mut">{TYPE_DESC[tile.type]}{tile.type === 'start' && <> 薪水 <Gf v={g.salary} /></>}</div>}
      {tile.type === 'land' && prop && <>
        <div className="row"><span>地價</span><b className="r"><Gf v={price} /></b></div>
        <div className="row"><span>擁有者</span><b className="r" style={{ color: owner?.color }}>
          {owner ? `${owner.name}${ownerName ? ` · ${ownerName}` : ''}` : '尚無人購買'}</b></div>
        {owner && <div className="row"><span>等級</span><b className="r">Lv {prop.level} / {g.maxLevel}</b></div>}
        <div className="row"><span>過路費{owner ? '' : '(買下後)'}</span><b className="r"><Gf v={rentOf(g, price, prop.level)} /></b></div>
        {owner && prop.level < g.maxLevel && <div className="row"><span>下一級升級費</span><b className="r"><Gf v={Math.floor(price * g.upgradeCostRate)} /></b></div>}
        {owner && prop.level < g.maxLevel && <div className="row"><span>升級後過路費</span><b className="r"><Gf v={rentOf(g, price, prop.level + 1)} /></b></div>}
        <div className="mut" style={{ marginTop: 6 }}>過路費由踩到的隊伍在場成員平分支付,擁有隊伍在場成員平分收取。</div>
      </>}
      {!!teamsHere.length && <div className="here">{teamsHere.map(t => (
        <div key={t.id} className="row"><span><i style={{ background: t.color }} />{t.name} 在這格</span>
          <span className="mut r">{teamMembers(state, t.id).map(p => p.name).join('、')}</span></div>))}</div>}
    </div>
  );
}
