import { useEffect, useState } from 'react';
import { SECTORS, netWorth } from '@astra/shared';
import type { GameState, Tile } from '@astra/shared';
import { WealthTable } from './WealthTable';
import { SECTOR_COLOR, SECTOR_NAME } from './layout';
import { Gf } from './Gf';

const fmt = (n: number) => Math.round(n).toLocaleString();
export function Settlement({ state, board }: { state: GameState; board?: Tile[] }) {
  const r = state.result!;
  const [table, setTable] = useState(false);
  const n = r.individual.length;
  const [shown, setShown] = useState(0); // reveal from last place upward, then the champion team
  useEffect(() => { const i = setInterval(() => setShown(s => Math.min(s + 1, n + 2)), 2200); return () => clearInterval(i); }, [n]);
  const revealed = r.individual.slice(n - Math.min(shown, n)).reverse().reverse();
  const boss = Object.values(state.players).find(p => p.role === 'boss')!;
  const bossNet = Math.round(netWorth(state, boss));
  const startChips = state.wealth?.[0]?.values[boss.id] ?? 100000;
  const recs = state.boss.records;
  const worst = recs.reduce<any>((a, x) => (!a || x.empDelta < a.empDelta ? x : a), null);
  const gifts = state.boss.gifts;
  const bigGift = gifts.reduce<any>((a, x) => (!a || x.amount > a.amount ? x : a), null);
  return (
    <div className="overlay settle">
      {table && <div className="wealthwrap"><WealthTable state={state} board={board} onClose={() => setTable(false)} /></div>}
      <button className="wbtn" onClick={() => setTable(true)}>📊 資產一覽</button>
      <h1>🏁 最終排名</h1>
      <div className="rank">{revealed.map(i => { const place = r.individual.indexOf(i) + 1; return <div key={i.id} className={'line pop ' + (place <= 3 ? 'top' : '')}><span>第 {place} 名 · {i.name}</span><b><Gf v={i.net} /></b></div>; })}</div>
      {shown > n && <div className="champ">🏆 冠軍組:<b style={{ color: state.teams.find(t => t.id === r.teams[0].id)?.color }}>{r.teams[0].name}</b> <Gf v={r.teams[0].total} />
        <div className="mut">{r.teams.map((t, i) => <span key={t.id}>{i ? ' · ' : ''}{t.name} <Gf v={t.total} /></span>)}</div></div>}
      {shown > n + 1 && (
        <div className="review"><h2>👔 Gary 的主力紀錄</h2>
          {/* net worth, not cash: open shorts are a debt and holdings are worth their market price */}
          <div className="line"><span>主力淨值(籌碼 + 持股 − 空單)</span><b><Gf v={bossNet} /> ({bossNet - startChips >= 0 ? '+' : ''}{fmt(bossNet - startChips)})</b></div>
          {SECTORS.some(s => boss.shares[s] < 0) && <div className="line"><span>未回補空單</span><span className="mut">{SECTORS.filter(s => boss.shares[s] < 0).map(s => `${SECTOR_NAME[s]} ${-boss.shares[s]} 股`).join('、')}</span></div>}
          {worst && <div className="line"><span>最狠一刀:第 {worst.round + 1} 天 {worst.side === 'buy' ? '▲買' : '▼賣'}{SECTOR_NAME[worst.sector]} <Gf v={worst.amount} /></span><b className="neg">{worst.affected} 人受影響 · {fmt(worst.empDelta)}</b></div>}
          {bigGift && <div className="line"><span>最佛心一次:紅包 <Gf v={bigGift.amount} /> → {state.teams.find(t => t.id === bigGift.to)?.name ?? state.players[bigGift.to]?.name}</span></div>}
          <div className="trades">{recs.map((x, i) => <span key={i} className="chip" style={{ borderColor: SECTOR_COLOR[x.sector] }}>D{x.round + 1} {x.side === 'buy' ? '▲' : '▼'}{SECTOR_NAME[x.sector]} <Gf v={x.amount} /></span>)}</div>
        </div>)}
    </div>
  );
}
