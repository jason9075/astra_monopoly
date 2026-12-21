import { useEffect, useState } from 'react';
import { SECTORS, bossImpact, fmtPct, teamMembers } from '@astra/shared';
import type { BossSide, GameConfig, GameState, Player, Sector } from '@astra/shared';
import { send } from './socket';
import { Gf } from './Gf';

const NAME: Record<Sector, string> = { TECH: '💻 科技', FIN: '🏦 金融', SHIP: '🚢 航運', ENERGY: '⚡ 能源', TOUR: '🍜 觀光餐飲' };
const f = (n: number) => Math.round(n).toLocaleString();

const ERR: Record<string, string> = {
  cooldown: '冷卻中', 'not enough chips': '籌碼不足', 'amount too small': '金額太小', 'market closed': '休市',
  'over short limit': '放空額度用完了', 'close first': '反方向還有部位,先平倉', 'no position': '沒有部位',
};

/** Rules Gary's panel previews with: /api/config's game section (hostPin stripped), fetched once. */
type Rules = Pick<GameConfig, 'boss' | 'stock'>;
let rulesCache: Rules | null = null;
function useRules(): Rules | null {
  const [r, setR] = useState<Rules | null>(rulesCache);
  useEffect(() => {
    if (rulesCache) return;
    fetch('/api/config').then(x => x.json()).then(c => setR(rulesCache = c.game)).catch(() => {});
  }, []);
  return r;
}

/** One open position, as the panel shows it. */
interface Position { sector: Sector; side: BossSide; qty: number; avg: number; price: number; pnl: number; pct: number }

/** Gary's open positions from his signed share counts and average entry prices (old saves: entry = now). */
function positions(state: GameState, player: Player): Position[] {
  return SECTORS.filter(s => player.shares[s] !== 0).map(sector => {
    const held = player.shares[sector], price = state.stocks[sector].price;
    const avg = state.boss.avg?.[sector] ?? price;
    const dir = held > 0 ? 1 : -1;
    return { sector, side: held > 0 ? 'long' : 'short', qty: Math.abs(held), avg, price,
      pnl: dir * Math.abs(held) * (price - avg), pct: dir * (price / avg - 1) };
  });
}

/** Today's move of a sector: last close vs today's open. */
const dayMove = (state: GameState, s: Sector) => {
  const c = state.stocks[s].candles?.at(-1);
  return c && c.o ? state.stocks[s].price / c.o - 1 : 0;
};

/**
 * Gary's futures-style desk: account summary, an order ticket (做多 / 做空), and open positions
 * with close buttons. A position must be closed before trading the other way; every order,
 * opening or closing, starts the cooldown.
 */
export function BossPanel({ state, player }: { state: GameState; player: Player }) {
  const rules = useRules();
  const [sector, setSector] = useState<Sector>('TECH');
  const [amount, setAmount] = useState(5000);
  const [msg, setMsg] = useState('');
  if (!rules) return <div className="card mut">載入規則中…</div>;

  const wait = Math.max(0, (state.boss.nextTradeStep ?? 0) - state.step);
  const cooling = wait > 0;
  const pos = positions(state, player);
  const unreal = pos.reduce((a, p) => a + p.pnl, 0);
  const realised = state.boss.records.reduce((a, r) => a + (r.pnl ?? 0), 0);
  const equity = player.cash + SECTORS.reduce((a, s) => a + player.shares[s] * state.stocks[s].price, 0);
  const exposure = pos.reduce((a, p) => a + p.qty * p.price, 0);
  const maxTrade = rules.boss.maxTrade ?? Infinity;
  // the server only tells Gary the crowd's totals (employees in the game + their family, AI celebrities included)
  const crowd = (state as GameState & { crowd?: Record<Sector, { shares: number; people: number }> }).crowd;

  const price = state.stocks[sector].price;
  const held = player.shares[sector];
  // mirrors the server: a fixed number of shares (shortLimit at the opening price)
  const shortRoom = Math.max(0, Math.floor((rules.boss.shortLimit ?? 0) / rules.stock.sectors[sector].open) + Math.min(0, held));
  const preview = (side: BossSide) => {
    const raw = Math.floor(amount / price);
    const qty = side === 'short' ? Math.min(raw, shortRoom)
      : Math.floor(amount / (price * (1 + bossImpact(raw * price, 'buy', rules as GameConfig) / 2)));
    const impact = bossImpact(qty * price, side === 'long' ? 'buy' : 'sell', rules as GameConfig);
    return { qty, impact, fill: price * (1 + impact / 2) };
  };
  const long = preview('long'), short = preview('short');
  const blocked = (side: BossSide) => (side === 'long' ? held < 0 : held > 0);

  const reply = (r: { ok: boolean; error?: string }, ok: string) => setMsg(r.ok ? ok : ERR[r.error!] ?? r.error ?? '失敗');
  const open = async (side: BossSide) =>
    reply(await send('boss:open', { sector, side, amount }), `已${side === 'long' ? '做多' : '做空'} ${NAME[sector]}`);
  const close = async (p: Position, fraction: number) =>
    reply(await send('boss:close', { sector: p.sector, fraction }), `已平倉 ${NAME[p.sector]}`);

  return (
    <>
      <div className="card"><h2>帳戶</h2>
        <div className="acct">
          <div><span className="mut">權益</span><b><Gf v={equity} /></b></div>
          <div><span className="mut">未實現損益</span><b className={unreal > 0 ? 'up' : unreal < 0 ? 'down' : ''}><Gf v={unreal} sign /></b></div>
          <div><span className="mut">已實現損益</span><b className={realised > 0 ? 'up' : realised < 0 ? 'down' : ''}><Gf v={realised} sign /></b></div>
          <div><span className="mut">部位總值</span><b><Gf v={exposure} /></b></div>
        </div>
        <div className="mut" style={{ marginTop: 8 }}>{cooling ? <b className="cd">⏳ 再 {wait} 回合可下單</b> : <b className="ready">✅ 可下單</b>} · 開倉、平倉都會冷卻 {rules.boss.cooldownTurns ?? 3} 回合</div>
      </div>

      <div className="card"><h2>下單</h2>
        <ul className="sector-list" aria-label="選擇產業">{SECTORS.map(s => {
          const move = dayMove(state, s);
          const shares = player.shares[s];
          return (
            <li key={s}>
              <button className="sector-option" aria-pressed={s === sector} onClick={() => setSector(s)}>
                <span>
                  {NAME[s]}
                  {shares !== 0 && <span className={'tag ' + (shares > 0 ? 'long' : 'short')}>
                    {shares > 0 ? '多' : '空'}
                  </span>}
                </span>
                <b>{f(state.stocks[s].price)}</b>
                <small className={move > 0 ? 'up' : move < 0 ? 'down' : 'mut'}>
                  {move >= 0 ? '▲' : '▼'}{fmtPct(move * 100)}
                </small>
                <small className="mut">👥{crowd?.[s].people ?? 0}</small>
              </button>
            </li>
          );
        })}</ul>
        <div className="bossform">
          <label className="mut" htmlFor="boss-order-amount">下單金額（GF）</label>
          <input id="boss-order-amount" type="number" inputMode="numeric"
            value={amount} step={1000} max={rules.boss.maxTrade}
            onChange={e => setAmount(Math.min(maxTrade, Number(e.target.value)))} />
          <div className="row">{AMOUNT_PRESETS.filter(v => v <= maxTrade).map(v => (
            <button key={v} className={'b' + (amount === v ? ' y' : '')} onClick={() => setAmount(v)}>{f(v)}</button>))}</div>
        </div>
        <div className="ticket">
          <div>
            <button className="b long" disabled={cooling || blocked('long') || long.qty < 1} onClick={() => open('long')}>做多</button>
            <div className="mut">{blocked('long') ? '先平空單' : `約 ${long.qty} 口 @${f(long.fill)} · ▲${fmtPct(long.impact * 100)}`}</div>
          </div>
          <div>
            <button className="b short" disabled={cooling || blocked('short') || short.qty < 1} onClick={() => open('short')}>做空</button>
            <div className="mut">{blocked('short') ? '先平多單' : short.qty < 1 ? '放空額度用完了' : `約 ${short.qty} 口 @${f(short.fill)} · ▼${fmtPct(-short.impact * 100)}`}</div>
          </div>
        </div>
        <div className="mut" style={{ marginTop: 8 }}>
          {NAME[sector]} 還能放空 {shortRoom} 口 · 👥 散戶 {crowd?.[sector].people ?? 0} 人持有 {crowd?.[sector].shares ?? 0} 股
          {amount >= rules.boss.rumorThreshold && ' · ⚠️ 主畫面會跳「傳聞主力動手了」'}
        </div>
        {msg && <div className="mut" style={{ marginTop: 6 }}><b>{msg}</b></div>}
        <div className="mut" style={{ fontSize: 12, marginTop: 8 }}>💡 1 口 = 1 股。成交價是下單前後的平均價(大單自己吃滑價);單筆上限 <Gf v={rules.boss.maxTrade ?? 0} />,影響上限 {Math.round(rules.boss.maxImpact * 100)}%。股價每天會慢慢回到合理價,要連續出手才撐得住;拉抬後散戶追高會推得更高,再平倉倒給他們。要反手得先平倉。</div>
      </div>

      <div className="card"><h2>部位</h2>
        {!pos.length && <div className="mut">目前空手</div>}
        {pos.map(p => {
          const cap = Math.max(1, Math.floor(maxTrade / p.price));
          return (
            <div key={p.sector} className="pos">
              <div className="poshead">
                <b>{NAME[p.sector]}</b>
                <span className={'tag ' + p.side}>{p.side === 'long' ? '多' : '空'} {p.qty} 口</span>
                <span className={'grow r ' + (p.pnl > 0 ? 'up' : p.pnl < 0 ? 'down' : '')}><Gf v={p.pnl} sign /> ({p.pct >= 0 ? '+' : '−'}{fmtPct(p.pct * 100)})</span>
              </div>
              <div className="mut">成本 {f(p.avg)} → 現價 {f(p.price)}{p.qty > cap && ` · 單筆最多平 ${cap} 口`}</div>
              <div className="row" style={{ marginTop: 6 }}>
                <button className="b" disabled={cooling} onClick={() => close(p, 0.5)}>平一半</button>
                <button className="b y" disabled={cooling} onClick={() => close(p, 1)}>{p.qty > cap ? `平 ${cap} 口` : '全平'}</button>
              </div>
            </div>);
        })}
      </div>

      <AlmsBox state={state} player={player} />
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
