import { useEffect, useState } from 'react';
import { SECTORS, netWorth } from '@astra/shared';
import type { GameState, Tile } from '@astra/shared';
import { WealthTable } from './WealthTable';
import { IncomeReport } from './IncomeReport';
import { SECTOR_COLOR, SECTOR_NAME } from './layout';
import { Gf } from './Gf';

const fmt = (n: number) => Math.round(n).toLocaleString();
export function Settlement({ state, board }: { state: GameState; board?: Tile[] }) {
  const r = state.result!;
  const [table, setTable] = useState<'wealth' | 'income' | null>(null);
  // reveal order: teams from last to champion, then every player — 4th place and below all at once,
  // then 3rd, 2nd, 1st one by one — then Gary's review
  const nt = r.teams.length;
  const ranked = r.individual;
  const podium = Math.min(3, ranked.length);
  const playerSteps = podium + (ranked.length > podium ? 1 : 0);
  const total = nt + playerSteps + 1;
  const [shown, setShown] = useState(0);
  useEffect(() => { const i = setInterval(() => setShown(s => Math.min(s + 1, total)), 2200); return () => clearInterval(i); }, [total]);
  const teamsShown = r.teams.slice(nt - Math.min(shown, nt));
  const ps = Math.min(Math.max(shown - nt, 0), playerSteps); // player reveal steps done
  const restShown = ranked.length > podium && ps >= 1;
  const podiumShown = Math.max(0, ps - (ranked.length > podium ? 1 : 0));
  const visible = ranked.slice(podium - podiumShown, restShown ? ranked.length : podium);
  const teamColor = (id: string) => state.teams.find(t => t.id === id)?.color;
  const boss = Object.values(state.players).find(p => p.role === 'boss')!;
  const bossNet = Math.round(netWorth(state, boss));
  const startChips = state.wealth?.[0]?.values[boss.id] ?? 100000;
  const recs = state.boss.records;
  // trading alone (gifts and minigames left out): cash in and out of his orders + what he still holds
  const tradePnl = Math.round(recs.reduce((a, x) => a + (x.side === 'sell' ? x.amount : -x.amount), 0)
    + SECTORS.reduce((a, s) => a + boss.shares[s] * state.stocks[s].price, 0));
  const worst = recs.reduce<any>((a, x) => (!a || x.empDelta < a.empDelta ? x : a), null);
  const gifts = state.boss.gifts;
  const bigGift = gifts.reduce<any>((a, x) => (!a || x.amount > a.amount ? x : a), null);
  const whale = r.whale;
  const WHALE_KIND = { accumulate: '吸籌', pump: '拉抬', dump: '倒貨' } as const;
  return (
    <div className="overlay settle">
      {table === 'wealth' && <div className="wealthwrap"><WealthTable state={state} board={board} onClose={() => setTable(null)} /></div>}
      {table === 'income' && <div className="wealthwrap"><IncomeReport state={state} board={board} onClose={() => setTable(null)} /></div>}
      <div className="wbtns">
        <button className="wbtn" onClick={() => setTable('income')}>📑 收入明細</button>
        <button className="wbtn" onClick={() => setTable('wealth')}>📊 資產一覽</button>
      </div>
      <h1>🏁 最終排名</h1>
      <h2 className="stitle">組別排名</h2>
      <div className="rank teams">{teamsShown.map(t => { const place = r.teams.indexOf(t) + 1; return (
        <div key={t.id} className={'line pop ' + (place === 1 ? 'top first' : '')} style={{ borderLeftColor: teamColor(t.id) }}>
          <span>{place === 1 ? '🏆 冠軍' : `第 ${place} 名`} · <b style={{ color: teamColor(t.id) }}>{t.name}</b>{t.bonus ? <small className="mut"> · 團隊獎勵 +{fmt(t.bonus)}</small> : null}</span><b><Gf v={t.total} /></b></div>); })}</div>
      {shown > nt && <>
        <h2 className="stitle">個人排名(全部 {ranked.length} 人)</h2>
        <div className="rank">{visible.filter(i => ranked.indexOf(i) < podium).map(i => { const place = ranked.indexOf(i) + 1; return (
          <div key={i.id} className="line pop top" style={{ borderLeft: `10px solid ${teamColor(state.players[i.id]?.teamId ?? '') ?? '#ccc'}` }}>
            <span>{['🥇', '🥈', '🥉'][place - 1]} {i.name}</span><b><Gf v={i.net} /></b></div>); })}</div>
        {restShown && <div className="rank all">{ranked.slice(podium).map((i, k) => (
          <div key={i.id} className="line pop" style={{ borderLeftColor: teamColor(state.players[i.id]?.teamId ?? '') ?? '#ccc' }}>
            <span><small className="mut">{podium + k + 1}</small> {i.name}</span><b><Gf v={i.net} /></b></div>))}</div>}
      </>}
      {shown >= total && (
        <div className="review"><h2>👔 Gary 的主力紀錄</h2>
          {/* net worth, not cash: open shorts are a debt and holdings are worth their market price */}
          <div className="line"><span>主力淨值(籌碼 + 持股 − 空單)</span><b><Gf v={bossNet} /> ({bossNet - startChips >= 0 ? '+' : ''}{fmt(bossNet - startChips)})</b></div>
          {recs.length > 0 && <div className="line"><span>炒股損益(不含施捨、小遊戲) · {tradePnl >= 0 ? '🐍 割韭菜成功' : '🥬 被散戶反割'}</span><b className={tradePnl >= 0 ? '' : 'neg'}>{tradePnl >= 0 ? '+' : ''}{fmt(tradePnl)}</b></div>}
          {SECTORS.some(s => boss.shares[s] < 0) && <div className="line"><span>未回補空單</span><span className="mut">{SECTORS.filter(s => boss.shares[s] < 0).map(s => `${SECTOR_NAME[s]} ${-boss.shares[s]} 股`).join('、')}</span></div>}
          {worst && <div className="line"><span>最狠一刀:第 {worst.round + 1} 天 {worst.side === 'buy' ? '▲買' : '▼賣'}{SECTOR_NAME[worst.sector]} <Gf v={worst.amount} /></span><b className="neg">{worst.affected} 人受影響 · {fmt(worst.empDelta)}</b></div>}
          {bigGift && <div className="line"><span>最佛心一次:施捨 <Gf v={bigGift.amount} /> → {state.teams.find(t => t.id === bigGift.to)?.name ?? state.players[bigGift.to]?.name}</span></div>}
          <div className="trades">{recs.map((x, i) => <span key={i} className="chip" style={{ borderColor: SECTOR_COLOR[x.sector] }}>D{x.round + 1} {x.side === 'buy' ? '▲' : '▼'}{SECTOR_NAME[x.sector]} <Gf v={x.amount} /></span>)}</div>
        </div>)}
      {shown >= total && whale && (
        <div className="review pop"><h2>🕵️ 隱藏主力揭曉:{whale.emoji} {whale.name}</h2>
          <div className="line"><span>主力淨值(籌碼 + 持股)</span><b><Gf v={whale.net} /> ({whale.net - whale.startChips >= 0 ? '+' : ''}{fmt(whale.net - whale.startChips)})</b></div>
          <div className="trades">{whale.records.map((x, i) => <span key={i} className="chip" style={{ borderColor: SECTOR_COLOR[x.sector] }}>D{x.round + 1} {WHALE_KIND[x.kind]}{SECTOR_NAME[x.sector]} <Gf v={x.amount} /></span>)}</div>
        </div>)}
    </div>
  );
}
