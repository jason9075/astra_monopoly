import { Fragment, useMemo, useState } from 'react';
import { SECTORS, incomeReport } from '@astra/shared';
import type { GameState, IncomeReport as Report, Tile } from '@astra/shared';
import { Gf } from './Gf';
import { SECTOR_NAME } from './layout';

const fmt = (n: number) => Math.round(n).toLocaleString();
const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n));
const tone = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : 'mut');
const cell = (n: number) => (n ? sign(n) : '—');

interface Bar { label: string; v: number; hint?: string }

/** The income lines of one report, in the order they are charted. */
const barsOf = (r: Report): Bar[] => [
  { label: '薪水', v: r.salary, hint: '經過起點' },
  { label: '股票 已實現', v: r.stock.realized, hint: '賣出價 − 平均成本' },
  { label: '股票 未實現', v: r.stock.unrealized, hint: '結算市價 − 持股成本' },
  { label: '收過路費', v: r.rentIn },
  { label: '付過路費', v: -r.rentOut },
  { label: '命運卡', v: r.card },
  { label: '小遊戲', v: r.minigame },
  { label: 'Gary 施捨', v: r.gift },
  { label: '團隊獎勵', v: r.bonus },
  ...(Math.abs(r.other) > SECTORS.length ? [{ label: '其他', v: r.other, hint: '紀錄對不上的部分' }] : []),
];

/** Diverging bars around zero: gains to the right in red, losses to the left in green (Taiwan colours). */
function Diverging({ bars }: { bars: Bar[] }) {
  const max = Math.max(1, ...bars.map(b => Math.abs(b.v)));
  return (
    <div className="divchart" role="table" aria-label="收入來源">
      {bars.map(b => {
        const w = `${(Math.abs(b.v) / max) * 100}%`;
        return (
          <div className="drow" role="row" key={b.label} title={`${b.label}${b.hint ? `(${b.hint})` : ''}:${sign(b.v)}`}>
            <span className="dl" role="cell">{b.label}</span>
            <span className="dneg">{b.v < 0 && <i style={{ width: w }} />}</span>
            <span className="dpos">{b.v > 0 && <i style={{ width: w }} />}</span>
            <b className={'num ' + tone(b.v)} role="cell">{sign(b.v)}</b>
          </div>
        );
      })}
    </div>
  );
}

/** Settlement report: each player's net income by source; click a row for the chart and details. */
export function IncomeReport({ state, board, onClose }: { state: GameState; board?: Tile[]; onClose?: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const tileName = (t: number) => board?.[t]?.name ?? `#${t}`;
  const rows = useMemo(
    () => (state.result?.individual ?? []).map(i => incomeReport(state, i.id)),
    [state],
  );
  const team = (id: string) => state.teams.find(t => t.id === state.players[id]?.teamId);
  return (
    <div className="wealth income">
      <div className="whead">
        <h2>📑 收入明細</h2>
        <span className="mut">單位 <Gf v={0} className="unit" /> GF 幣 · 每格都是淨額(賺 − 賠) · 買地與升級的錢仍算在淨值的地產裡,所以房地產的收入看過路費 · 點一列看圖表</span>
        {onClose && <button className="wclose" onClick={onClose}>✕</button>}
      </div>
      <table>
        <thead><tr>
          <th>#</th><th>姓名</th><th>隊伍</th><th className="num">起始</th><th className="num">薪水</th>
          <th className="num">股票</th><th className="num">過路費</th><th className="num">命運卡</th>
          <th className="num">小遊戲</th><th className="num">施捨</th><th className="num">團隊獎勵</th>
          <th className="num">淨收益</th><th className="num">最終淨值</th>
        </tr></thead>
        <tbody>
          {rows.map((r, i) => {
            const t = team(r.id);
            const stock = r.stock.realized + r.stock.unrealized;
            const rent = r.rentIn - r.rentOut;
            return (
              <Fragment key={r.id}>
                <tr className={'row' + (open === r.id ? ' open' : '')} onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <td className="mut">{i + 1}</td>
                  <td><b>{state.players[r.id]?.name}</b></td>
                  <td><span className="dot" style={{ background: t?.color ?? '#888' }} />{t?.name}</td>
                  <td className="num mut">{fmt(r.start)}</td>
                  {[r.salary, stock, rent, r.card, r.minigame, r.gift, r.bonus].map((v, k) => <td key={k} className={'num ' + tone(v)}>{cell(v)}</td>)}
                  <td className={'num ' + tone(r.total)}><b>{sign(r.total)}</b></td>
                  <td className="num"><b>{fmt(r.net)}</b></td>
                </tr>
                {open === r.id && (
                  <tr className="detail"><td colSpan={13}>
                    <div className="idetail">
                      <section>
                        <h3>收入來源</h3>
                        <Diverging bars={barsOf(r)} />
                        <div className="mut">起始 {fmt(r.start)} {sign(r.total)} = 最終淨值 {fmt(r.net)}{r.landHeld ? ` · 其中地產 ${fmt(r.landHeld)}` : ''}</div>
                      </section>
                      <section>
                        <h3>股票(各產業)</h3>
                        <table className="mini"><thead><tr><th>產業</th><th className="num">已實現</th><th className="num">未實現</th></tr></thead>
                          <tbody>{SECTORS.filter(x => r.stock.bySector[x].realized || r.stock.bySector[x].unrealized).map(x => (
                            <tr key={x}><td>{SECTOR_NAME[x]}</td>
                              <td className={'num ' + tone(r.stock.bySector[x].realized)}>{cell(r.stock.bySector[x].realized)}</td>
                              <td className={'num ' + tone(r.stock.bySector[x].unrealized)}>{cell(r.stock.bySector[x].unrealized)}</td></tr>
                          ))}</tbody></table>
                        {!(r.stock.realized || r.stock.unrealized) && <div className="mut">沒有交易紀錄</div>}
                      </section>
                      <section>
                        <h3>過路費(各地段)</h3>
                        <table className="mini"><thead><tr><th>地段</th><th className="num">收</th><th className="num">付</th></tr></thead>
                          <tbody>{r.rentByTile.slice(0, 8).map(x => (
                            <tr key={x.tile}><td>{tileName(x.tile)}</td>
                              <td className="num pos">{cell(x.collected)}</td>
                              <td className="num neg">{cell(-x.paid)}</td></tr>
                          ))}</tbody></table>
                        {!r.rentByTile.length && <div className="mut">沒有收付過路費</div>}
                      </section>
                    </div>
                  </td></tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
