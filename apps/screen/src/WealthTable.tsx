import { Fragment, useMemo, useState } from 'react';
import { Gf } from './Gf';
import type { BossRecord, GameEvent, GameState, Tile } from '@astra/shared';

const fmt = (n: number) => Math.round(n).toLocaleString();
const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n));

/** One player's cash moves, read back from the game log. */
function ledger(log: GameEvent[], id: string, tileName: (t: number) => string, isBoss: boolean) {
  const out: { step: number; text: string; amt: number }[] = [];
  for (const e of log) {
    const add = (amt: number, text: string) => amt && out.push({ step: e.step, text, amt });
    switch (e.kind) {
      case 'salary': if (e.to?.includes(id)) add(e.amount, '經過起點 · 薪水'); break;
      case 'buy': if (e.by === id) add(-e.price, `買地 ${tileName(e.tile)}`); break;
      case 'upgrade': if (e.by === id) add(-e.cost, `升級 ${tileName(e.tile)} → Lv${e.level}`); break;
      case 'rent':
        if (e.payers?.includes(id)) add(-e.share, `付過路費 ${tileName(e.tile)}`);
        if (e.gains?.[id]) add(e.gains[id], `收過路費 ${tileName(e.tile)}`);
        break;
      case 'card': if (e.cash?.[id]) add(e.cash[id], `命運卡「${e.title ?? e.card}」`); break;
      case 'minigameResult': if (e.payouts?.[id]) add(e.payouts[id], `${e.game === 'physical' ? '實體遊戲' : '小遊戲'}${e.grades?.[id] ? ` ${e.grades[id]} 級(${e.scores[id]} 分)` : ''}`); break;
      case 'trade': if (e.player === id) add(-Math.round(e.qty * e.price), `${e.qty > 0 ? '買' : '賣'} ${e.sector} ${Math.abs(e.qty)} 股 @${Math.round(e.price).toLocaleString()}`); break;
      case 'gift':
        if (e.got?.[id]) add(e.got[id], '🪙 Gary 施捨');
        if (isBoss) add(-e.amount, '施捨');
        break;
      case 'bossTrade': if (isBoss) add(e.side === 'buy' ? -e.amount : e.amount, bossLabel(e as GameEvent & BossRecord)); break;
    }
  }
  return out;
}

function Spark({ values, color, w = 150, h = 34 }: { values: number[]; color: string; w?: number; h?: number }) {
  if (values.length < 2) return <svg width={w} height={h} />;
  const hi = Math.max(...values), lo = Math.min(...values), span = hi - lo || 1;
  const x = (i: number) => (i / (values.length - 1)) * (w - 4) + 2;
  const y = (v: number) => h - 3 - ((v - lo) / span) * (h - 6);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const base = y(values[0]);
  return (
    <svg width={w} height={h} className="spark">
      <line x1={2} x2={w - 2} y1={base} y2={base} stroke="#00000025" strokeDasharray="2 3" />
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={2.6} fill={color} />
    </svg>
  );
}

type SortKey = 'final' | 'delta' | 'peak' | 'team';

/** Everyone's net worth over the game: one row per person, click a row for day-by-day and the ledger. */
const ROLE_ORDER: Record<string, number> = { staff: 0, family: 1, boss: 2 };
export function WealthTable({ state, board, onClose }: { state: GameState; board?: Tile[]; onClose?: () => void }) {
  const [sort, setSort] = useState<SortKey>('final');
  const [open, setOpen] = useState<string | null>(null);
  const w = state.wealth ?? [];
  const tileName = (t: number) => board?.[t]?.name ?? `#${t}`;
  const rows = useMemo(() => {
    const ps = Object.values(state.players).filter(p => p.role === 'boss' || p.teamId);
    return ps.map(p => {
      const series = w.map(x => x.values[p.id]).filter((v): v is number => typeof v === 'number');
      const start = series[0] ?? 0, final = series[series.length - 1] ?? 0;
      let peak = -Infinity, peakAt = 0, low = Infinity, lowAt = 0, bestJump = 0, bestAt = 0, worstJump = 0, worstAt = 0;
      series.forEach((v, i) => {
        if (v > peak) { peak = v; peakAt = i; }
        if (v < low) { low = v; lowAt = i; }
        if (i) { const dv = v - series[i - 1]; if (dv > bestJump) { bestJump = dv; bestAt = i; } if (dv < worstJump) { worstJump = dv; worstAt = i; } }
      });
      // end-of-day values: the last record of every day
      const days: { round: number; v: number }[] = [];
      w.forEach(x => { const v = x.values[p.id]; if (typeof v !== 'number') return; const last = days[days.length - 1]; if (last && last.round === x.round) last.v = v; else days.push({ round: x.round, v }); });
      const team = state.teams.find(t => t.id === p.teamId);
      const props = state.properties.filter(x => x.ownerId === p.id).length;
      const landVal = state.properties.reduce((a, x) => a + (x.ownerId === p.id ? x.invested : 0), 0);
      const stockVal = Object.entries(p.shares).reduce((a, [sec, n]) => a + n * state.stocks[sec as keyof typeof state.stocks].price, 0);
      return { p, team, series, start, final, delta: final - start, peak, peakAt, low, lowAt, bestJump, bestAt, worstJump, worstAt, days, props, stockVal, landVal };
    });
  }, [state, w]);
  const sorted = [...rows].sort((a, b) =>
    a.p.role !== b.p.role ? ROLE_ORDER[a.p.role] - ROLE_ORDER[b.p.role] // staff, then family (ranked on their own), then Gary
      : sort === 'team' ? (a.team?.id ?? '').localeCompare(b.team?.id ?? '') || b.final - a.final
        : sort === 'delta' ? b.delta - a.delta : sort === 'peak' ? b.peak - a.peak : b.final - a.final);
  const stepLabel = (i: number) => (w[i] ? `D${w[i].round + 1}·步${w[i].step}` : '');
  const th = (k: SortKey, label: string) => <th className={'sortable' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{label}</th>;
  return (
    <div className="wealth">
      <div className="whead">
        <h2>📊 資產一覽</h2>
        <span className="mut">單位 <Gf v={0} className="unit" /> GF 幣 · 淨值 = 手上 GF 幣 + 股票市值 + 自己買的地(買價+升級) · 每回合記錄一次,共 {w.length} 筆 · 點一列看每日明細與異動</span>
        {onClose && <button className="wclose" onClick={onClose}>✕</button>}
      </div>
      {!w.length ? <div className="mut">還沒有紀錄(分組後開始記錄)</div> : (
        <table>
          <thead><tr><th>#</th><th>姓名</th>{th('team', '隊伍')}<th>起始</th>{th('final', '目前 / 最終')}{th('delta', '變化')}{th('peak', '最高')}<th>最低</th><th>走勢</th><th>GF 幣</th><th>股票</th><th>地產</th></tr></thead>
          <tbody>
            {sorted.map((r, i) => (
              <Fragment key={r.p.id}>
                <tr className={'row' + (open === r.p.id ? ' open' : '') + (r.p.role === 'boss' ? ' boss' : '')} onClick={() => setOpen(open === r.p.id ? null : r.p.id)}>
                  <td className="mut">{r.p.role === 'boss' ? '👔' : i + 1}</td>
                  <td><b>{r.p.name}</b>{r.p.status !== 'active' && <span className="mut"> {r.p.status === 'jail' ? '🚔' : '🏥'}</span>}</td>
                  <td><span className="dot" style={{ background: r.team?.color ?? '#888' }} />{r.team?.name ?? '主力'}</td>
                  <td className="num">{fmt(r.start)}</td>
                  <td className="num"><b>{fmt(r.final)}</b></td>
                  <td className={'num ' + (r.delta >= 0 ? 'pos' : 'neg')}>{sign(r.delta)}</td>
                  <td className="num" title={stepLabel(r.peakAt)}>{fmt(r.peak)}</td>
                  <td className="num" title={stepLabel(r.lowAt)}>{fmt(r.low)}</td>
                  <td><Spark values={r.series} color={r.team?.color ?? '#ff8901'} /></td>
                  <td className={'num' + (r.p.cash < 0 ? ' neg' : '')}>{fmt(r.p.cash)}</td>
                  <td className="num">{fmt(r.stockVal)}</td>
                  <td className="num">{r.props ? <>{fmt(r.landVal)} <span className="mut">({r.props} 塊)</span></> : ''}</td>
                </tr>
                {open === r.p.id && (
                  <tr className="detail"><td colSpan={12}>
                    <div className="days">{r.days.map((d, k) => {
                      const prev = k ? r.days[k - 1].v : r.start;
                      return <span key={d.round} className="day"><i>D{d.round + 1}</i><b>{fmt(d.v)}</b><em className={d.v - prev >= 0 ? 'pos' : 'neg'}>{sign(d.v - prev)}</em></span>;
                    })}</div>
                    <div className="mut" style={{ margin: '6px 0' }}>
                      單回合最大進帳 <b className="pos">{sign(r.bestJump)}</b> ({stepLabel(r.bestAt)}) · 最大失血 <b className="neg">{sign(r.worstJump)}</b> ({stepLabel(r.worstAt)})
                    </div>
                    <div className="ledger">{ledger(state.log, r.p.id, tileName, r.p.role === 'boss').slice(-60).reverse().map((x, k) => (
                      <div key={k}><span className="mut">步 {x.step}</span><span>{x.text}</span><b className={x.amt >= 0 ? 'pos' : 'neg'}>{sign(x.amt)}</b></div>
                    ))}</div>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** 做多 / 做空 / 平多 / 平空 for one of Gary's logged orders (old saves without `kind`: buy / sell). */
function bossLabel(e: Pick<BossRecord, 'side' | 'kind' | 'sector' | 'pnl'>): string {
  if (e.kind === 'close') return `${e.side === 'sell' ? '平多' : '平空'} ${e.sector}${e.pnl !== undefined ? `(${e.pnl >= 0 ? '+' : ''}${e.pnl.toLocaleString()})` : ''}`;
  if (e.kind === 'open') return `${e.side === 'buy' ? '做多' : '做空'} ${e.sector}`;
  return `${e.side === 'buy' ? '大買' : '倒貨'} ${e.sector}`;
}
