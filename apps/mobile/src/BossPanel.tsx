import { useEffect, useState } from 'react';
import { SECTORS, fmtPct, teamMembers } from '@astra/shared';
import type { GameState, Player, Sector } from '@astra/shared';
import { send } from './socket';
import { Gf } from './Gf';

const NAME: Record<Sector, string> = { TECH: '💻 科技', FIN: '🏦 金融', SHIP: '🚢 航運', ENERGY: '⚡ 能源', TOUR: '🍜 觀光餐飲' };
const f = (n: number) => Math.round(n).toLocaleString();

type BossRules = { depth: number; maxImpact: number; rumorThreshold: number; maxTrade?: number; shortLimit?: number; open: Record<Sector, number> };
let rulesCache: BossRules | null = null;
function useBossRules() {
  const [r, setR] = useState<BossRules | null>(rulesCache);
  useEffect(() => {
    if (rulesCache) return;
    fetch('/api/config').then(x => x.json()).then(c => setR(rulesCache = {
      ...c.game.boss,
      open: Object.fromEntries(Object.entries(c.game.stock.sectors).map(([k, v]: [string, any]) => [k, v.open])) as Record<Sector, number>,
    })).catch(() => {});
  }, []);
  return r ?? { depth: 50000, maxImpact: 0.18, rumorThreshold: 8000, maxTrade: 9000, shortLimit: 0, open: { TECH: 100, FIN: 50, SHIP: 30, ENERGY: 60, TOUR: 40 } };
}

export function BossPanel({ state, player }: { state: GameState; player: Player }) {
  const rules = useBossRules();
  const [sector, setSector] = useState<Sector>('TECH');
  const [amount, setAmount] = useState(5000);
  const [msg, setMsg] = useState('');
  // team turns until the next trade (the server sets nextTradeStep from boss.cooldownTurns)
  const wait = Math.max(0, (state.boss.nextTradeStep ?? 0) - state.step);
  const cooling = wait > 0;
  // the server only tells Gary the crowd's totals (employees in the game + their family, AI celebrities included)
  const crowd = (state as GameState & { crowd?: Record<Sector, { shares: number; people: number }> }).crowd;
  const empHeld = (s: Sector) => crowd?.[s].shares ?? 0;
  const empCount = (s: Sector) => crowd?.[s].people ?? 0;
  // preview mirrors the server: clip(V / depth, ±maxImpact)
  const impactBuy = Math.max(-rules.maxImpact, Math.min(rules.maxImpact, amount / rules.depth));
  const held = player.shares[sector];
  // mirrors the server: a fixed number of shares (shortLimit at the opening price)
  const shortRoom = Math.max(0, Math.floor((rules.shortLimit ?? 0) / rules.open[sector]) + Math.min(0, held));
  const act = async (side: 'buy' | 'sell') => { const r = await send('boss:trade', { sector, amount, side }); setMsg(r.ok ? '已出手' : ({ cooldown: '冷卻中', 'not enough chips': '籌碼不足', 'amount too small': '金額太小或持股不足', 'market closed': '休市', 'over trade limit': `單筆上限 ${f(rules.maxTrade ?? 0)}`, 'over short limit': '放空額度用完了' } as any)[r.error!] ?? r.error!); };
  return (
    <>
      <div className="card"><h2>出手面板</h2>
        <div className="mut">剩餘籌碼 <Gf v={player.cash} /> · {cooling ? <b className="cd">⏳ 再 {wait} 回合可出手</b> : <b className="ready">✅ 可出手</b>}</div>
        <div className="bossform">
          <select value={sector} onChange={e => setSector(e.target.value as Sector)}>
            {SECTORS.map(s => <option key={s} value={s}>{NAME[s]} {Math.round(state.stocks[s].price).toLocaleString()}</option>)}
          </select>
          <input type="number" inputMode="numeric" value={amount} step={1000} max={rules.maxTrade}
            onChange={e => setAmount(Math.min(rules.maxTrade ?? Infinity, Number(e.target.value)))} />
          <div className="row">{AMOUNT_PRESETS.filter(v => v <= (rules.maxTrade || Infinity)).map(v => (
            <button key={v} className={'b' + (amount === v ? ' y' : '')} onClick={() => setAmount(v)}>{f(v)}</button>))}</div>
        </div>
        <div className="mut">買進預估 +{fmtPct(impactBuy * 100)} / 賣出 -{fmtPct(impactBuy * 100)}(單筆上限 <Gf v={rules.maxTrade ?? 0} />,影響上限 {Math.round(rules.maxImpact * 100)}%){amount >= rules.rumorThreshold && ' · 主畫面會跳「傳聞主力動手了」'}</div>
        <div className="mut">{NAME[sector]}:{held >= 0 ? `持有 ${held} 股` : `空單 ${-held} 股`} · 還能放空 {shortRoom} 股 · 👥 散戶 {empCount(sector)} 人持有 {empHeld(sector)} 股</div>
        <div className="mut" style={{ fontSize: 12 }}>💡 成交價是出手前後的平均價(大單自己吃滑價);股價每天會慢慢回到合理價,要連續出手才撐得住。散戶買賣也會推動股價:拉抬後有人追高,價格會被推得更高,再倒貨給他們。沒有持股也能賣出 = 放空,記得之後買回來。</div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="b g" disabled={cooling} onClick={() => act('buy')}>買進</button>
          <button className="b r" disabled={cooling} onClick={() => act('sell')}>賣出</button>
        </div>
        {msg && <div className="mut" style={{ marginTop: 6 }}>{msg}</div>}
      </div>
      <AlmsBox state={state} player={player} />
      <div className="card"><h2>持股 / 散戶合計</h2>
        <table className="bosshold">
          <thead><tr><th>類股</th><th>股價</th><th>我</th><th>散戶股數</th><th>人數</th></tr></thead>
          <tbody>{SECTORS.map(s => (
            <tr key={s}><td>{NAME[s]}</td><td>{f(state.stocks[s].price)}</td>
              <td className={player.shares[s] < 0 ? 'down' : ''}>{player.shares[s] < 0 ? `空 ${-player.shares[s]}` : player.shares[s]}</td>
              <td>{empHeld(s)}</td><td>{empCount(s)}</td></tr>))}</tbody>
        </table>
      </div>
      {state.phase === 'MINIGAME' && state.minigame?.kind === 'catch' && <BombBtn />}
    </>
  );
}

/** one-tap order sizes; the last is the default maxTrade */
const AMOUNT_PRESETS = [2000, 5000, 9000];
const ALMS_PRESETS = [500, 1000, 3000, 5000];
const ALMS_ERR: Record<string, string> = { 'bad amount': '金額不對或籌碼不足', 'not now': '現在不能施捨', 'no recipient': '對方不在遊戲中' };

/** 施捨: pick an amount, then one employee in the game (chips coloured by team); no cooldown. */
function AlmsBox({ state, player }: { state: GameState; player: Player }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(1000);
  const [to, setTo] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const valid = Number.isInteger(amount) && amount > 0 && amount <= player.cash;
  const target = to ? state.players[to] : null;
  const give = async () => {
    if (!target || !valid) return;
    const r = await send('boss:gift', { to: target.id, amount });
    setMsg(r.ok ? `已施捨 ${f(amount)} GF 給 ${target.name}` : ALMS_ERR[r.error!] ?? r.error!);
    if (r.ok) setTo(null);
  };
  if (!open) return <button className="b y" style={{ width: '100%', marginBottom: 12 }} onClick={() => setOpen(true)}>🪙 施捨(不受冷卻)</button>;
  return (
    <div className="card alms"><h2>🪙 施捨</h2>
      <div className="mut">1. 金額(剩餘籌碼 <Gf v={player.cash} />)</div>
      <input type="number" inputMode="numeric" value={amount} min={1} step={500} onChange={e => setAmount(Math.floor(Number(e.target.value)))}
        style={{ width: '100%', padding: 10, fontSize: 18, margin: '6px 0' }} />
      <div className="row">{ALMS_PRESETS.map(v => <button key={v} className={'b' + (amount === v ? ' y' : '')} onClick={() => setAmount(v)}>{f(v)}</button>)}</div>
      <div className="mut" style={{ marginTop: 10 }}>2. 給誰</div>
      {state.teams.map(t => {
        const ms = teamMembers(state, t.id);
        if (!ms.length) return null;
        return (
          <div key={t.id} className="almsteam">
            <span className="almstag" style={{ background: t.color }}>{t.name}</span>
            <div className="chips">{ms.map(p => (
              <button key={p.id} className={'chip' + (to === p.id ? ' on' : '')} onClick={() => setTo(p.id)}
                style={{ borderColor: t.color, ...(to === p.id ? { background: t.color, color: '#fff' } : {}) }}>{p.name}</button>
            ))}</div>
          </div>
        );
      })}
      <button className="b y" style={{ width: '100%', marginTop: 10 }} disabled={!target || !valid} onClick={give}>
        {target ? `施捨 ${valid ? f(amount) : '?'} GF 給 ${target.name}` : '先選一個人'}
      </button>
      {msg && <div className="mut" style={{ marginTop: 6 }}>{msg}</div>}
      <button className="b" style={{ width: '100%', marginTop: 6 }} onClick={() => { setOpen(false); setMsg(''); }}>收起</button>
    </div>
  );
}

function BombBtn() {
  return <div className="card"><h2>接錢大作戰:丟炸彈</h2>
    <div className="row">{[0.15, 0.4, 0.6, 0.85].map(x => <button key={x} className="b r" onClick={() => send('boss:bomb', { x })}>💣 {Math.round(x * 100)}%</button>)}</div></div>;
}
