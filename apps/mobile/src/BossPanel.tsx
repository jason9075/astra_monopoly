import { useState } from 'react';
import { SECTORS } from '@astra/shared';
import type { GameState, Player, Sector } from '@astra/shared';
import { send } from './socket';
import { Gf } from './Gf';

const NAME: Record<Sector, string> = { TECH: '科技', FIN: '金融', SHIP: '航運', BIO: '生技', TOUR: '觀光餐飲' };
const f = (n: number) => Math.round(n).toLocaleString();

export function BossPanel({ state, player }: { state: GameState; player: Player }) {
  const [sector, setSector] = useState<Sector>('TECH');
  const [amount, setAmount] = useState(5000);
  const [msg, setMsg] = useState('');
  const [to, setTo] = useState('red');
  const [gift, setGift] = useState(1000);
  const cooling = state.boss.lastTradeRound >= state.round;
  const staff = Object.values(state.players).filter(p => p.role === 'staff');
  const empHeld = (s: Sector) => staff.reduce((a, p) => a + p.shares[s], 0);
  // preview mirrors the server: clip(V / depth, ±30%)
  const impactBuy = Math.max(-0.3, Math.min(0.3, amount / 50000));
  const act = async (side: 'buy' | 'sell') => { const r = await send('boss:trade', { sector, amount, side }); setMsg(r.ok ? '已出手' : ({ cooldown: '今天已出手', 'not enough chips': '籌碼不足', 'amount too small': '金額太小或持股不足', 'market closed': '休市' } as any)[r.error!] ?? r.error!); };
  const doGift = async () => { const r = await send('boss:gift', { to, amount: gift }); setMsg(r.ok ? '紅包已發' : r.error!); };
  return (
    <>
      <div className="card"><h2>出手面板</h2>
        <div className="mut">剩餘籌碼 <Gf v={player.cash} /> · {cooling ? '今天已出手,明天再來(三組都擲完 = 過一天)' : '可出手'}</div>
        <div className="row" style={{ margin: '10px 0' }}>
          <select value={sector} onChange={e => setSector(e.target.value as Sector)} style={{ padding: 10, fontSize: 16 }}>
            {SECTORS.map(s => <option key={s} value={s}>{NAME[s]} {state.stocks[s].price.toFixed(2)}</option>)}
          </select>
          <input type="number" value={amount} step={1000} onChange={e => setAmount(Number(e.target.value))} style={{ padding: 10, fontSize: 16 }} />
        </div>
        <div className="mut">買進預估 +{(impactBuy * 100).toFixed(1)}% / 賣出 -{(impactBuy * 100).toFixed(1)}%(單次上限 30%){amount >= 5000 && ' · 主畫面會跳「傳聞主力動手了」'}</div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="b g" disabled={cooling} onClick={() => act('buy')}>買進</button>
          <button className="b r" disabled={cooling} onClick={() => act('sell')}>賣出</button>
        </div>
        {msg && <div className="mut" style={{ marginTop: 6 }}>{msg}</div>}
      </div>
      <div className="card"><h2>發紅包(不受冷卻)</h2>
        <div className="row">
          <select value={to} onChange={e => setTo(e.target.value)} style={{ padding: 10, fontSize: 16 }}>
            {state.teams.map(t => <option key={t.id} value={t.id}>{t.name}(全組平分)</option>)}
            {staff.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input type="number" value={gift} step={500} onChange={e => setGift(Number(e.target.value))} style={{ padding: 10, fontSize: 16 }} />
        </div>
        <button className="b y" style={{ width: '100%', marginTop: 8 }} onClick={doGift}>發紅包 🧧</button>
      </div>
      <div className="card"><h2>持股 / 員工合計</h2>
        {SECTORS.map(s => <div className="row" key={s}><span>{NAME[s]}</span><span style={{ textAlign: 'right' }}>我 {player.shares[s]} · 員工 {empHeld(s)}</span></div>)}
      </div>
      {state.phase === 'MINIGAME' && state.minigame?.kind === 'catch' && <BombBtn />}
    </>
  );
}

function BombBtn() {
  return <div className="card"><h2>接錢大作戰:丟炸彈</h2>
    <div className="row">{[0.15, 0.4, 0.6, 0.85].map(x => <button key={x} className="b r" onClick={() => send('boss:bomb', { x })}>💣 {Math.round(x * 100)}%</button>)}</div></div>;
}
