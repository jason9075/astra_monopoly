import { useEffect, useState } from 'react';
import { SECTORS } from '@astra/shared';
import type { GameState } from '@astra/shared';
import QRCode from 'qrcode';
import { Board3D } from './Board3D';
import { send, useScreen, type TimedFx } from './net';
import { SECTOR_COLOR, SECTOR_NAME } from './layout';
import { MiniView } from './MiniView';
import { Settlement } from './Settlement';

const fmt = (n: number) => Math.round(n).toLocaleString();
const net = (s: GameState, p: GameState['players'][string]) => p.cash + SECTORS.reduce((a, k) => a + p.shares[k] * s.stocks[k].price, 0);

function useNow(ms = 100) { const [n, set] = useState(Date.now()); useEffect(() => { const i = setInterval(() => set(Date.now()), ms); return () => clearInterval(i); }, [ms]); return n; }
const live = (fx: TimedFx[], type: string, now: number, extra = 0) => [...fx].reverse().find(f => f.type === type && now - f.t0 < f.duration + extra);

export function App() {
  const { state, fx, connected, cfg, hostOk, auth } = useScreen();
  const now = useNow();
  if (!state || !cfg) return <div className="boot">連線中…</div>;
  const nameOf = (id: string) => state.players[id]?.name ?? id;
  const dice = live(fx, 'fx:dice', now, 1500);
  const card = live(fx, 'fx:card', now);
  const rent = live(fx, 'fx:rent', now);
  const buy = live(fx, 'fx:buy', now) ?? live(fx, 'fx:upgrade', now);
  const rumor = live(fx, 'fx:rumor', now, 3000);
  const gift = live(fx, 'fx:gift', now, 3000);
  const draw = live(fx, 'fx:teamDraw', now);
  const miniRes = live(fx, 'fx:miniResult', now);
  const team = state.teams[state.currentTeam];
  const settled = state.phase === 'SETTLEMENT';

  return (
    <div className="stage">
      <Board3D state={state} fx={fx} cfg={cfg} />
      {!connected && <div className="offline">連線中斷,自動重連…</div>}
      <TopBar state={state} teamName={team.name} color={team.color} />
      {cfg.testMode && <div className="testbadge">TEST MODE</div>}
      {!settled && <Scoreboard state={state} />}
      {!settled && <StockBoard state={state} />}
      {state.phase === 'LOBBY' && <Lobby state={state} compact={!!cfg.testMode} hostOk={hostOk} auth={auth} />}
      {draw && <TeamDraw fx={draw as TimedFx} state={state} now={now} />}
      {dice && <Dice fx={dice as TimedFx} now={now} />}
      {state.phase === 'WAIT_ROLL' && <div className="banner" style={{ borderColor: team.color }}>輪到 <b style={{ color: team.color }}>{team.name}</b> — 手機搶按擲骰!</div>}
      {state.phase === 'BUY_DECISION' && <BuyInfo state={state} />}
      {card && <CardView fx={card} state={state} nameOf={nameOf} />}
      {rent && <div className="toast big">💸 {state.teams.find(t => t.id === rent.fromTeam)?.name} 付過路費 ${fmt(rent.amount)}(每人 ${fmt(rent.share)})→ {state.teams.find(t => t.id === rent.toTeam)?.name}</div>}
      {buy && <div className="toast">{buy.type === 'fx:buy' ? '🏠 ' + nameOf(buy.by) + ' 買下了這塊地!' : '🏗 ' + nameOf(buy.by) + ' 升級到 Lv' + buy.level}</div>}
      {state.minigame && ['MINIGAME', 'END_TURN'].includes(state.phase) && <MiniView state={state} result={miniRes} />}
      {rumor && <div className="rumor">📢 傳聞主力動手了!</div>}
      {gift && <div className="toast">🧧 Gary 發了紅包 ${fmt(gift.amount)}!</div>}
      <PauseCover state={state} />
      {settled && <Settlement state={state} />}
      <HostPanel state={state} hostOk={hostOk} auth={auth} />
    </div>
  );
}

function TopBar({ state, teamName, color }: { state: GameState; teamName: string; color: string }) {
  const label: Record<string, string> = { LOBBY: '等待玩家', TEAM_DRAW: '分組抽籤', WAIT_ROLL: '擲骰', MOVING: '移動中', BUY_DECISION: '決策中', CARD: '事件卡', MINIGAME: '小遊戲', END_TURN: '結算中', PAUSED: '暫停', SETTLEMENT: '結算' };
  return <div className="topbar"><img className="logoimg" src="/brand/astra_logo_white.svg" alt="astra" /><span className="logo">盛星大富翁</span><span>第 {state.round + 1} 輪 · 步 {state.step}</span>
    {state.phase !== 'LOBBY' && state.phase !== 'SETTLEMENT' && <span style={{ color }}>● {teamName}</span>}<span className="pill">{label[state.phase]}</span></div>;
}

function Scoreboard({ state }: { state: GameState }) {
  const staff = Object.values(state.players).filter(p => p.role === 'staff');
  const rows = staff.map(p => ({ p, n: net(state, p) })).sort((a, b) => b.n - a.n).slice(0, 8);
  const teams = state.teams.map(t => ({ t, v: staff.filter(p => p.teamId === t.id).reduce((a, p) => a + net(state, p), 0) + state.properties.filter(x => x.teamId === t.id).reduce((a, x) => a + x.invested, 0) })).sort((a, b) => b.v - a.v);
  return (
    <div className="panel left">
      <h3>🏆 組別</h3>{teams.map(({ t, v }) => <div key={t.id} className="line"><span style={{ color: t.color }}>● {t.name}</span><b>${fmt(v)}</b></div>)}
      <h3>個人 Top 8</h3>{rows.map(({ p, n }, i) => <div key={p.id} className="line"><span>{i + 1}. {p.name}{p.status === 'jail' ? '🚔' : p.status === 'hospital' ? '🏥' : ''}</span><b className={n < 0 ? 'neg' : ''}>${fmt(n)}</b></div>)}
    </div>
  );
}

function Spark({ data, color }: { data: number[]; color: string }) {
  const d = data.slice(-40); const mn = Math.min(...d), mx = Math.max(...d), r = mx - mn || 1;
  const pts = d.map((v, i) => `${(i / Math.max(1, d.length - 1)) * 120},${34 - ((v - mn) / r) * 30}`).join(' ');
  return <svg width="120" height="36"><polyline points={pts} fill="none" stroke={color} strokeWidth="2" /></svg>;
}
function StockBoard({ state }: { state: GameState }) {
  return (
    <div className="panel right"><h3>📈 股價看板</h3>
      {SECTORS.map(s => {
        const h = state.stocks[s].history, p = state.stocks[s].price, prev = h.length > 1 ? h[h.length - 2] : p, chg = ((p - prev) / prev) * 100;
        return (
          <div key={s} className="stock">
            <div><b style={{ color: SECTOR_COLOR[s] }}>{SECTOR_NAME[s]}</b>{Math.abs(chg) >= 3 && <span className={'alert ' + (chg > 0 ? 'up' : 'down')}>{chg > 0 ? '本步大漲' : '本步大跌'}</span>}</div>
            <div className="sline"><b>{p.toFixed(1)}</b><span className={chg >= 0 ? 'up' : 'down'}>{chg >= 0 ? '▲' : '▼'}{Math.abs(chg).toFixed(1)}%</span></div>
            <Spark data={h} color={SECTOR_COLOR[s]} />
          </div>
        );
      })}
    </div>
  );
}

function LobbyStart({ online, total, hostOk, auth }: { online: number; total: number; hostOk: boolean; auth: (p: string) => Promise<boolean> }) {
  const [pin, setPin] = useState(''); const [msg, setMsg] = useState('');
  const start = async () => {
    if (!hostOk && !(await auth(pin))) return setMsg('PIN 錯誤');
    const r = await send('host:start'); setMsg(r.ok ? '' : r.error ?? '失敗');
  };
  return (
    <div className="lobbystart">
      {!hostOk && <input type="password" placeholder="主持人 PIN" value={pin} onChange={e => setPin(e.target.value)} onKeyDown={e => e.key === 'Enter' && start()} />}
      <button className="startbtn" onClick={start}>開始遊戲 ▶</button>
      <div className="mut">目前 {online}/{total} 人上線 · 不用等到齊,晚到的人隨時掃 QR 加入,會直接回到自己那組</div>
      {msg && <div className="err">{msg}</div>}
    </div>
  );
}

function Lobby({ state, compact, hostOk, auth }: { state: GameState; compact?: boolean; hostOk: boolean; auth: (p: string) => Promise<boolean> }) {
  const [qr, setQr] = useState('');
  const url = `${location.origin}/m/`;
  useEffect(() => { QRCode.toDataURL(url, { width: 360, margin: 1 }).then(setQr); }, [url]);
  const ps = Object.values(state.players);
  if (compact) {
    // test mode: never block the board, host panel or anything underneath
    return <div className="lobby-mini"><b>等待開始</b> · {ps.filter(p => p.connected).length}/{ps.length} 在線 · 到「⚙ 主持人」開始</div>;
  }
  return (
    <div className="overlay lobby">
      <h1>掃 QR code 登入</h1>
      <div className="lobbyrow">{qr && <img src={qr} width={300} height={300} />}
        <div className="joined">{ps.map(p => <span key={p.id} className={'chip' + (p.connected ? ' on' : '')}>{p.name}</span>)}
          <div className="mut">{ps.filter(p => p.connected).length} / {ps.length} 已上線</div></div></div>
      <div className="mut">{url}</div>
      <LobbyStart online={ps.filter(p => p.connected).length} total={ps.length} hostOk={hostOk} auth={auth} />
    </div>
  );
}

function TeamDraw({ fx, state, now }: { fx: TimedFx; state: GameState; now: number }) {
  const order: string[] = fx.order; const shown = Math.min(order.length, Math.floor(((now - fx.t0) / (fx.duration - 800)) * order.length) + 1);
  return (
    <div className="overlay draw"><h1>分組抽籤!</h1>
      <div className="teams">{state.teams.map(t => <div key={t.id} className="tcol" style={{ borderColor: t.color }}><h2 style={{ color: t.color }}>{t.name}</h2>
        {order.slice(0, shown).filter(id => state.players[id].teamId === t.id).map(id => <div key={id} className="pop">{state.players[id].name}</div>)}</div>)}</div>
      <div className="mut">Gary 是主力,不分組 👔</div>
    </div>
  );
}

const FACE: Record<number, string> = { 1: 'rotateX(0) rotateY(0)', 2: 'rotateY(-90deg)', 3: 'rotateX(90deg)', 4: 'rotateX(-90deg)', 5: 'rotateY(90deg)', 6: 'rotateY(180deg)' };
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function Dice({ fx, now }: { fx: TimedFx; now: number }) {
  const rolling = now - fx.t0 < 1700;
  return (
    <div className="dicebox">{(fx.dice as number[]).map((v, i) => (
      <div key={i} className="scene"><div className={'cube' + (rolling ? ' spin' : '')} style={rolling ? { animationDelay: `${i * 0.15}s` } : { transform: `rotateX(-20deg) rotateY(20deg) ${FACE[v]}` }}>
        {[1, 2, 3, 4, 5, 6].map(f => <div key={f} className={'face f' + f}>{Array.from({ length: 9 }, (_, k) => <i key={k} className={PIPS[f].includes(k) ? 'pip' : ''} />)}</div>)}
      </div></div>))}
      {!rolling && <div className="sum">{(fx.dice as number[]).reduce((a, b) => a + b, 0)} 點</div>}
    </div>
  );
}

function BuyInfo({ state }: { state: GameState }) {
  const pd = state.pending as any; const roller = state.players[state.rollerId!]; const tile = pd.tileId;
  return <div className="banner">{pd.kind === 'upgrade' ? `${state.players[pd.deciderId].name} 決定是否升級 ($${fmt(pd.cost)})` : `${roller.name} 決定是否買下 #${tile}($${fmt(pd.price)})${pd.allowProxy ? ' · 錢不夠,組員可代買' : ''}`}</div>;
}

function CardView({ fx, state, nameOf }: { fx: TimedFx; state: GameState; nameOf: (id: string) => string }) {
  const c = fx.card;
  const lines: string[] = (fx.effects as any[]).map(e => {
    if (e.type === 'cash') return `${e.amount >= 0 ? '+' : ''}${fmt(e.amount)} → ${e.players.map(nameOf).join('、') || '無人在場'}`;
    if (e.type === 'stock') return `${SECTOR_NAME[e.sector]}股 ${e.pct >= 0 ? '+' : ''}${e.pct}%`;
    if (e.type === 'jail') return `🚔 ${e.players.map(nameOf).join('、')} 進監獄`;
    if (e.type === 'hospital') return `🏥 ${e.players.map(nameOf).join('、')} 進醫院(醫藥費 ${e.fee})`;
    if (e.type === 'move') return `全組${e.steps > 0 ? '前進' : '後退'} ${Math.abs(e.steps)} 格`;
    if (e.type === 'boss') return `Gary 籌碼 ${fmt(e.amount)}`;
    return '';
  });
  return (
    <div className={'overlay cardv ' + c.tone}><div className="cardbox"><div className="mut">事件卡 · {nameOf(fx.roller)}</div><h1>{c.title}</h1><p>{c.text}</p>
      <ul>{lines.map((l, i) => <li key={i}>{l}</li>)}</ul></div></div>
  );
}

function PauseCover({ state }: { state: GameState }) {
  if (state.phase !== 'PAUSED') return null;
  return <div className="overlay pause"><h1>⏸ 暫停中</h1></div>;
}

function HostPanel({ state, hostOk, auth }: { state: GameState; hostOk: boolean; auth: (p: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false); const [pin, setPin] = useState(''); const [msg, setMsg] = useState(''); const [confirm, setConfirm] = useState(false);
  const act = async (ev: string) => { const r = await send(ev); setMsg(r.ok ? '' : r.error ?? '失敗'); };
  const p = state.phase;
  return (
    <div className="host">
      <button className="hbtn" onClick={() => setOpen(!open)}>⚙ 主持人</button>
      {open && (
        <div className="hpanel">
          {!hostOk ? <><input placeholder="PIN" type="password" value={pin} onChange={e => setPin(e.target.value)} />
            <button onClick={async () => setMsg((await auth(pin)) ? '' : 'PIN 錯誤')}>登入</button></> : <>
            {p === 'LOBBY' && <button onClick={() => act('host:start')}>開始遊戲</button>}
            {p === 'TEAM_DRAW' && <button onClick={() => act('host:drawTeams')}>🎲 分組抽籤</button>}
            {p === 'WAIT_ROLL' && <button onClick={() => act('host:roll')} title="這組沒人在線時用">🎲 代擲骰</button>}
            {p === 'PAUSED' ? <button onClick={() => act('host:resume')}>▶ 恢復</button> : !['LOBBY', 'SETTLEMENT'].includes(p) && <button onClick={() => act('host:pause')}>⏸ 暫停</button>}
            {p !== 'SETTLEMENT' && p !== 'LOBBY' && <button className="danger" onClick={() => setConfirm(true)}>🏁 結算</button>}
            <button onClick={() => { if (window.confirm('從最後存檔還原?')) act('host:restore'); }}>↩ 還原存檔</button>
            {state.settleRequested && <div className="mut">結算已排程,等本步結束</div>}
          </>}
          {msg && <div className="err">{msg}</div>}
        </div>
      )}
      {confirm && <div className="overlay confirm"><div className="cardbox"><h1>確定要結算嗎?</h1><p>將鎖定所有交易並公布排名,無法復原。</p>
        <button className="danger" onClick={() => { act('host:settle'); setConfirm(false); }}>確認結算</button> <button onClick={() => setConfirm(false)}>取消</button></div></div>}
    </div>
  );
}
