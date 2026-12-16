import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { SECTORS, fmtPct, netWorth, nextRoller, teamMembers } from '@astra/shared';
import type { GameState, NewsShown } from '@astra/shared';
import QRCode from 'qrcode';
import { Board3D } from './Board3D';
import { pawnName, preloadProps } from './scene/Prop';
import { isTestView, send, useProxy, useScreen, type TimedFx } from './net';
import { SECTOR_COLOR, SECTOR_NAME } from './layout';
import { MiniView } from './MiniView';
import { Settlement } from './Settlement';
import { Gf } from './Gf';
import { TeamSetup } from './TeamSetup';
import { useSfx, useSfxControl } from './sfx';

const fmt = (n: number) => Math.round(n).toLocaleString();
const net = netWorth; // GF + stocks + own land

function useNow(ms = 100) { const [n, set] = useState(Date.now()); useEffect(() => { const i = setInterval(() => set(Date.now()), ms); return () => clearInterval(i); }, [ms]); return n; }
const live = (fx: TimedFx[], type: string, now: number, extra = 0) => [...fx].reverse().find(f => f.type === type && now - f.t0 < f.duration + extra);

export function App() {
  const { state, fx, connected, cfg, hostOk, checked, auth } = useScreen();
  useEffect(() => {
    if (cfg) preloadProps(cfg.players.map(p => pawnName(p.id, p.model)));
  }, [cfg]);
  useSfx(fx);
  const now = useNow();
  if (checked && !hostOk) return <PinGate auth={auth} />;
  if (!state || !cfg) return <div className="boot">連線中…</div>;
  const nameOf = (id: string) => state.players[id]?.name ?? id;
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
      {isTestView && <div className="testbadge">TEST</div>}
      {!settled && <Scoreboard state={state} />}
      {!settled && <StockBoard state={state} />}
      {state.phase === 'LOBBY' && <Lobby state={state} compact={isTestView} publicUrl={cfg.publicUrl} />}
      {draw && <TeamDraw fx={draw as TimedFx} state={state} now={now} />}
      {state.phase === 'TEAM_DRAW' && !draw && hostOk && !Object.values(state.players).some(p => p.teamId) && <TeamSetup state={state} />}
      {state.phase === 'WAIT_ROLL' && !state.dayOpen && (
        <div className="banner" style={{ borderColor: team.color }}>輪到 <b style={{ color: team.color }}>{team.name}</b> — 請 <b>{nextRoller(state, team.id)?.name ?? '隊員'}</b> 用手機擲骰!
          {/* safety net for the host: roll for the team if phones misbehave */}
          {hostOk && <button className="hostroll" onClick={() => send('host:roll')}>🎲 主持人代擲</button>}
        </div>
      )}
      {state.phase === 'BUY_DECISION' && <BuyInfo key={state.step} state={state} hostOk={hostOk} />}
      {state.phase === 'CARD' && state.pending.kind === 'cardReveal' && <CardPrompt state={state} hostOk={hostOk} nameOf={nameOf} />}
      {state.phase === 'CARD' && state.pending.kind === 'card' && <CardView state={state} hostOk={hostOk} nameOf={nameOf} />}
      {rent && <div className="toast big">💸 {state.teams.find(t => t.id === rent.fromTeam)?.name} 付過路費 <Gf v={rent.amount} />(每人 <Gf v={rent.share} />)→ {state.teams.find(t => t.id === rent.toTeam)?.name}</div>}
      {buy && <div className="toast">{buy.type === 'fx:buy' ? '🏠 ' + nameOf(buy.by) + ' 買下了這塊地!' : '🏗 ' + nameOf(buy.by) + ' 升級到 Lv' + buy.level}</div>}
      {state.minigame && ['MINIGAME', 'END_TURN'].includes(state.phase) && <MiniView state={state} result={miniRes} hostOk={hostOk} />}
      {rumor && <div className="rumor">📢 傳聞主力動手了!</div>}
      {gift && <div className="toast">🪙 Gary 施捨 <Gf v={gift.amount} /> 給 {state.teams.find(t => t.id === gift.to)?.name ?? state.players[gift.to]?.name}!</div>}
      {/* the server holds rolls while this is up and clears dayOpen when it should go */}
      {state.dayOpen && !settled && <DayOpen key={state.round} state={state} />}
      {state.news && <NewsFlash key={state.step} news={state.news} hostOk={hostOk} />}
      <PauseCover state={state} />
      {settled && <Settlement state={state} board={cfg.board} />}
      <HostPanel state={state} publicUrl={cfg.publicUrl} />
    </div>
  );
}

/** build date + commit, set in vite.config.ts */
declare const __APP_VERSION__: string;
function TopBar({ state, teamName, color }: { state: GameState; teamName: string; color: string }) {
  const label: Record<string, string> = { LOBBY: '等待玩家', TEAM_DRAW: '分組抽籤', WAIT_ROLL: '擲骰', MOVING: '移動中', BUY_DECISION: '決策中', CARD: '命運卡', MINIGAME: '小遊戲', END_TURN: '結算中', PAUSED: '暫停', SETTLEMENT: '結算' };
  return <div className="topbar"><img className="logoimg" src="/brand/astra_logo.svg" alt="astra" /><span className="logo">盛星大富翁</span><span>第 {state.round + 1} 天 · 步 {state.step}</span>
    {state.phase !== 'LOBBY' && state.phase !== 'SETTLEMENT' && <span style={{ color }}>● {teamName}</span>}<span className="pill">{label[state.phase]}</span>
    <span className={'version' + (isTestView ? ' test' : '')}>v{__APP_VERSION__}</span></div>;
}

function Scoreboard({ state }: { state: GameState }) {
  const staff = Object.values(state.players).filter(p => p.role === 'staff' && p.teamId); // people left out just watch
  const rows = staff.map(p => ({ p, n: net(state, p) })).sort((a, b) => b.n - a.n).slice(0, 3);
  const teams = state.teams.map(t => ({ t, v: staff.filter(p => p.teamId === t.id).reduce((a, p) => a + net(state, p), 0) })).sort((a, b) => b.v - a.v);
  return (
    <div className="panel left">
      <h3>🏆 組別</h3>{teams.map(({ t, v }) => <div key={t.id} className="line"><span style={{ color: t.color }}>● {t.name}</span><b><Gf v={v} /></b></div>)}
      <h3>個人 Top 3</h3>{rows.map(({ p, n }, i) => <div key={p.id} className="line"><span>{i + 1}. {p.emoji ? p.emoji + ' ' : ''}{p.name}{p.status === 'jail' ? '🚔' : p.status === 'hospital' ? '🏥' : ''}</span><b className={n < 0 ? 'neg' : ''}><Gf v={n} /></b></div>)}

    </div>
  );
}

/** Today's prices only (no charts on the projector): price and change since the day's open. */
function StockBoard({ state }: { state: GameState }) {
  return (
    <div className="panel right"><h3>📈 今日股價 · 第 {state.round + 1} 天</h3>
      {SECTORS.map(s => {
        const st = state.stocks[s], p = st.price;
        const open = st.candles?.[st.candles.length - 1]?.o ?? st.history[0];
        const day = ((p - open) / open) * 100;                       // since today's open
        return (
          <div key={s} className="stock">
            <div><b style={{ color: SECTOR_COLOR[s] }}>{SECTOR_NAME[s]}</b>{Math.abs(day) >= 5 && <span className={'alert ' + (day > 0 ? 'up' : 'down')}>{day > 0 ? '今日大漲' : '今日大跌'}</span>}</div>
            <div className="sline"><b className="sprice">{Math.round(p).toLocaleString()}</b><span className={day >= 0 ? 'up' : 'down'}>{day >= 0 ? '▲' : '▼'}{fmtPct(day)}</span></div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * A new day just started: the market opens with the day's moves already applied, so show each
 * sector against yesterday's close (the previous daily candle). Non-blocking; fades by itself.
 */
function DayOpen({ state }: { state: GameState }) {
  return (
    <div className="dayopen">
      <table>
        <caption>☀️ 第 {state.round + 1} 天 · 股市開盤</caption>
        <thead><tr><th scope="col">類股</th><th scope="col">股價（GF）</th><th scope="col">較昨收</th></tr></thead>
        <tbody>{SECTORS.map(s => {
          const st = state.stocks[s], c = st.candles ?? [];
          const prev = c.length > 1 ? c[c.length - 2].c : st.history[0];
          const pct = ((st.price - prev) / prev) * 100;
          return (
            <tr key={s}>
              <th scope="row">{SECTOR_NAME[s]}</th>
              <td className="dayprice">{fmt(st.price)}</td>
              <td className={pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat'}>
                {pct === 0 ? '平盤' : (pct > 0 ? '▲ ' : '▼ ') + fmtPct(pct)}
              </td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

/** Entering the main screen takes the host PIN once; it's remembered in this browser. */
function PinGate({ auth }: { auth: (p: string) => Promise<boolean> }) {
  const [pin, setPin] = useState(''); const [msg, setMsg] = useState('');
  const go = async () => setMsg((await auth(pin)) ? '' : '密碼錯誤');
  return (
    <div className="pingate">
      <img src="/brand/astra_logo.svg" alt="astra" />
      <h1>盛星大富翁 · 主畫面</h1>
      <input autoFocus type="password" placeholder="主持人密碼" value={pin} onChange={e => setPin(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} />
      <button className="startbtn" onClick={go}>進入</button>
      {msg && <div className="err">{msg}</div>}
      <div className="mut">玩家請用手機掃 QR code 進入,不需要這個頁面</div>
    </div>
  );
}

function LobbyStart({ online, total }: { online: number; total: number }) {
  const [msg, setMsg] = useState('');
  const start = async () => { const r = await send('host:start'); setMsg(r.ok ? '' : r.error ?? '失敗'); };
  return (
    <div className="lobbystart">
      <button className="startbtn" onClick={start}>開始遊戲 ▶</button>
      <div className="mut">目前 {online}/{total} 人上線 · 不用等到齊,晚到的人隨時掃 QR 加入,會直接回到自己那組</div>
      {msg && <div className="err">{msg}</div>}
    </div>
  );
}

/** Phone login URL and its QR code (PUBLIC_URL when the server knows it, else this screen's origin). */
function useJoinQr(publicUrl?: string) {
  const [qr, setQr] = useState('');
  const url = `${publicUrl ?? location.origin}/m/`;
  useEffect(() => {
    QRCode.toDataURL(url, { width: 360, margin: 1 }).then(setQr).catch(e => console.error('[qr] could not render', url, e));
  }, [url]);
  return { qr, url };
}

/** Everyone who can log in on a phone; celebrity characters are AI-only, so they never count. */
const humans = (state: GameState) => Object.values(state.players).filter(p => p.role !== 'family');

/** Count under the name chips, with a lit / unlit sample so it's obvious what a lit chip means. */
function OnlineLegend({ online, total }: { online: number; total: number }) {
  return (
    <div className="olegend">
      <b>{online} / {total}</b> 已上線
      <span className="chip on mini">亮起來</span>= 手機已連線
      <span className="chip mini">暗的</span>= 還沒連
    </div>
  );
}

function Lobby({ state, compact, publicUrl }: { state: GameState; compact?: boolean; publicUrl?: string }) {
  const { qr, url } = useJoinQr(publicUrl);
  const ps = humans(state);
  if (compact) {
    // test mode: never block the board, host panel or anything underneath
    return <div className="lobby-mini"><b>等待開始</b> · {ps.filter(p => p.connected).length}/{ps.length} 在線 · 到「⚙ 主持人」開始</div>;
  }
  return (
    <div className="overlay lobby">
      <h1>掃 QR code 登入</h1>
      <div className="lobbyrow">{qr && <img src={qr} width={300} height={300} />}
        <div className="joined">{ps.map(p => <span key={p.id} className={'chip' + (p.connected ? ' on' : '')}>{p.name}</span>)}
          <OnlineLegend online={ps.filter(p => p.connected).length} total={ps.length} /></div></div>
      <div className="mut">{url}</div>
      <LobbyStart online={ps.filter(p => p.connected).length} total={ps.length} />
    </div>
  );
}

/**
 * Mid-game join sheet: the lobby's QR plus who is online, grouped by team colour. Staff already on a
 * team just scan and land back in their team; anyone not lined up can be added to a team right here.
 */
function JoinModal({ state, publicUrl, onClose }: { state: GameState; publicUrl?: string; onClose: () => void }) {
  const { qr, url } = useJoinQr(publicUrl);
  const ps = humans(state);
  const online = ps.filter(p => p.connected).length;
  const free = ps.filter(p => p.role === 'staff' && !p.teamId);
  const boss = ps.filter(p => p.role === 'boss');
  const chip = (p: GameState['players'][string]) => <span key={p.id} className={'chip' + (p.connected ? ' on' : '')}>{p.name}</span>;
  return (
    <div className="overlay joinmodal" onClick={onClose}>
      <div className="joinbox" onClick={e => e.stopPropagation()}>
        <button className="joinclose" onClick={onClose} aria-label="關閉">✕</button>
        <h1>掃 QR code 加入</h1>
        <div className="lobbyrow">
          {qr && <img className="joinqr" src={qr} width={300} height={300} />}
          <div className="joinlist">
            {state.teams.map(t => {
              const ms = teamMembers(state, t.id);
              if (!ms.length) return null;
              return <div key={t.id} className="jointeam"><span className="jtag" style={{ background: t.color }}>{t.name}</span><div>{ms.map(chip)}</div></div>;
            })}
            {!!boss.length && <div className="jointeam"><span className="jtag boss">👔 主力</span><div>{boss.map(chip)}</div></div>}
            {!!free.length && <div className="jointeam"><span className="jtag free">未分組</span><div>{free.map(chip)}</div></div>}
            <OnlineLegend online={online} total={ps.length} />
          </div>
        </div>
        <div className="mut">{url}</div>
        <div className="mut">已分組的人掃碼登入後直接回到自己那組;還沒分組的人,在下面把他排進某一組。</div>
        {!['LOBBY', 'TEAM_DRAW', 'SETTLEMENT'].includes(state.phase) && <AddLatecomer state={state} />}
      </div>
    </div>
  );
}

function TeamDraw({ fx, state, now }: { fx: TimedFx; state: GameState; now: number }) {
  const order: string[] = fx.order; const shown = Math.min(order.length, Math.floor(((now - fx.t0) / (fx.duration - 800)) * order.length) + 1);
  return (
    <div className="overlay draw"><h1>分組結果!</h1>
      <div className="teams">{state.teams.map(t => <div key={t.id} className="tcol" style={{ borderColor: t.color }}><h2 style={{ color: t.color }}>{t.name}</h2>
        {order.slice(0, shown).filter(id => state.players[id].teamId === t.id).map(id => <div key={id} className="pop">{state.players[id].name}</div>)}</div>)}</div>
      <div className="mut">Gary 是主力,不分組 👔</div>
    </div>
  );
}

const HOST_ERR: Record<string, string> = { 'nobody on the team can afford it': '全組都買不起', 'insufficient cash': '現金不足' };
function BuyInfo({ state, hostOk }: { state: GameState; hostOk: boolean }) {
  const pd = state.pending as any; const roller = state.players[state.rollerId!]; const tile = pd.tileId;
  const [msg, setMsg] = useState('');
  const act = async (ev: string) => { const r = await send(ev); setMsg(r.ok ? '' : HOST_ERR[r.error!] ?? r.error ?? '失敗'); };
  const upgrade = pd.kind === 'upgrade';
  return (
    <div className="banner">
      {upgrade ? <>{state.players[pd.deciderId].name} 決定是否升級(<Gf v={pd.cost} />)</> : <>{roller.name} 決定是否買下 #{tile}(<Gf v={pd.price} />){pd.allowProxy ? ' · 錢不夠,組員可代買' : ''}</>}
      {/* host can decide for the team (phone lost, player away) */}
      {hostOk && (upgrade
        ? <><button className="hostroll" onClick={() => act('host:upgrade')}>⬆ 升級</button><button className="hostroll alt" onClick={() => act('host:pass')}>不升級</button></>
        : <><button className="hostroll" onClick={() => act('host:buy')}>🏠 幫他買</button><button className="hostroll alt" onClick={() => act('host:pass')}>放棄</button></>)}
      {msg && <div className="err" style={{ fontSize: 18 }}>{msg}</div>}
    </div>
  );
}

/**
 * Market-news flash: a celebrity character moved the market at the end of the last turn. Like a
 * 命運 card it stays up (and holds the next roll) until the host presses 繼續.
 */
function NewsFlash({ news, hostOk }: { news: NewsShown; hostOk: boolean }) {
  const [msg, setMsg] = useState('');
  const close = async () => { const r = await send('host:newsClose'); setMsg(r.ok ? '' : r.error ?? '失敗'); };
  return (
    <div className="news">
      <div className="newstag">📰 市場快訊</div>
      {/* config/news/<id>.webp; events without art just show the text */}
      <img className="newsimg" src={`/news/${news.id}.webp`} alt="" onError={e => { e.currentTarget.style.display = 'none'; }} />
      <div className="newsbody">
        <div className="newswho"><span className="newsemoji">{news.emoji}</span>{news.name}</div>
        <h2>{news.title}</h2>
        <p>{news.text}</p>
        <div className="newsmoves">{news.moves.map(m => (
          <span key={m.sector} className={m.pct > 0 ? 'up' : 'down'}>
            <b style={{ color: SECTOR_COLOR[m.sector] }}>{SECTOR_NAME[m.sector]}</b> {m.pct > 0 ? '▲' : '▼'}{Math.abs(m.pct)}% <small>{Math.round(m.before).toLocaleString()} → {Math.round(m.after).toLocaleString()}</small>
          </span>
        ))}</div>
        <div className="newsnext">
          {hostOk ? <button className="startbtn" onClick={close}>繼續 ▶</button> : <span className="mut">等主持人按繼續…</span>}
          {msg && <div className="err">{msg}</div>}
        </div>
      </div>
    </div>
  );
}

/** The drawn card, open until the host presses 繼續 (drawn from state, so it survives a reload). */
function CardView({ state, hostOk, nameOf }: { state: GameState; hostOk: boolean; nameOf: (id: string) => string }) {
  const [msg, setMsg] = useState('');
  const lc = state.lastCard;
  if (!lc?.card) return null;
  const c = lc.card;
  const close = async () => { const r = await send('host:cardClose'); setMsg(r.ok ? '' : r.error ?? '失敗'); };
  const lines: ReactNode[] = ((lc.summary ?? []) as any[]).map(e => {
    if (e.type === 'cash') return <><Gf v={e.amount} sign /> → {e.players.map(nameOf).join('、') || '無人在場'}</>;
    if (e.type === 'stock') return `${SECTOR_NAME[e.sector]}股 ${e.pct >= 0 ? '+' : ''}${e.pct}%`;
    if (e.type === 'jail') return `🚔 ${e.players.map(nameOf).join('、')} 進監獄`;
    if (e.type === 'hospital') return `🏥 ${e.players.map(nameOf).join('、')} 進醫院(醫藥費 GF ${fmt(e.fee)})`;
    if (e.type === 'move') return `全組${e.steps > 0 ? '前進' : '後退'} ${Math.abs(e.steps)} 格`;
    if (e.type === 'boss') return <>Gary 籌碼 <Gf v={e.amount} sign /></>;
    return '';
  });
  return (
    <div className={'overlay cardv ' + c.tone}><div className="cardbox">
      {/* config/cards/<card id>.webp; cards without art just show the text */}
      <img className="cardimg" src={`/cards/${c.id}.webp`} alt="" onError={e => { e.currentTarget.style.display = 'none'; }} />
      {/* the card's story stars a colleague (title + art) but hits whoever drew it: lead with the drawer */}
      <div className="cardwho">🔮 <b>{lc.rollerId ? nameOf(lc.rollerId) : ''}</b> 抽到命運卡</div><h1>{c.title}</h1><p>{c.text}</p>
      <ul>{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      {hostOk ? <button className="startbtn" onClick={close}>繼續 ▶</button> : <div className="mut">等主持人按繼續…</div>}
      {msg && <div className="err">{msg}</div>}</div></div>
  );
}

function PauseCover({ state }: { state: GameState }) {
  if (state.phase !== 'PAUSED') return null;
  return <div className="overlay pause"><h1>⏸ 暫停中</h1></div>;
}

const PHASE_LABEL: Record<GameState['phase'], string> = {
  LOBBY: '大廳', TEAM_DRAW: '分組', WAIT_ROLL: '等擲骰', MOVING: '移動中', BUY_DECISION: '買地決定',
  CARD: '命運卡', MINIGAME: '小遊戲', END_TURN: '回合結束', PAUSED: '暫停中', SETTLEMENT: '已結算',
};

/** The one thing the host most likely has to press right now (null when the game runs by itself). */
function primaryAction(state: GameState): { ev: string; label: string }[] {
  const p = state.phase;
  if (p === 'LOBBY') return [{ ev: 'host:start', label: '▶ 開始遊戲' }];
  if (p === 'TEAM_DRAW') return [{ ev: 'host:drawTeams', label: '🎲 分組抽籤' }];
  if (p === 'WAIT_ROLL') return [{ ev: 'host:roll', label: '🎲 代擲骰' }];
  if (p === 'BUY_DECISION') return state.pending.kind === 'upgrade'
    ? [{ ev: 'host:upgrade', label: '⬆ 代為升級' }, { ev: 'host:pass', label: '不升級' }]
    : [{ ev: 'host:buy', label: '🏠 代為買地' }, { ev: 'host:pass', label: '放棄' }];
  if (p === 'MINIGAME' && state.minigame?.started === false) return [{ ev: 'host:miniStart', label: '🎮 開始小遊戲' }];
  if (p === 'PAUSED') return [{ ev: 'host:resume', label: '▶ 恢復' }];
  return [];
}

/** Bottom-left host dock: a status pill that opens a panel of grouped controls. */
function HostPanel({ state, publicUrl }: { state: GameState; publicUrl?: string }) {
  const [join, setJoin] = useState(false);
  const proxy = useProxy();
  const sfx = useSfxControl();
  const [open, setOpen] = useState(false); const [msg, setMsg] = useState(''); const [confirm, setConfirm] = useState<'settle' | 'restart' | null>(null);
  const act = async (ev: string) => { const r = await send(ev); setMsg(r.ok ? '' : r.error ?? '失敗'); };
  const p = state.phase;
  const ps = humans(state);
  const online = ps.filter(x => x.connected).length;
  const primary = primaryAction(state);
  const running = !['LOBBY', 'SETTLEMENT'].includes(p);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  return (
    <div className="host">
      {open && (
        <div className="hpanel">
          <div className="hhead">
            <b>主持人</b><span className="hphase">{PHASE_LABEL[p]}</span>
            <button className="hx" onClick={() => setOpen(false)} aria-label="收合">✕</button>
          </div>

          {primary.length > 0 && <div className="hrow">{primary.map((a, i) =>
            <button key={a.ev} className={i === 0 ? 'hmain' : 'hsub'} onClick={() => act(a.ev)}>{a.label}</button>)}</div>}

          <div className="hgrid">
            {running && p !== 'PAUSED' && <button className="htile" onClick={() => act('host:pause')}>⏸<span>暫停</span></button>}
            {p !== 'LOBBY' && <button className="htile" onClick={() => { setJoin(true); setOpen(false); }}>📱<span>加入 / 上線</span></button>}
            <a className="htile" href="/settings.html" target="_blank" rel="noopener">⚙️<span>遊戲設定</span></a>
            <button className="htile" onClick={() => { if (window.confirm('從最後存檔還原?')) act('host:restore'); }}>↩<span>還原存檔</span></button>
          </div>

          <label className={'hswitch' + (proxy.on ? ' on' : '')} title="開啟後,輪到沒連線的玩家時由系統自動擲骰、翻牌、決定買地、玩小遊戲">
            <input type="checkbox" checked={proxy.on} onChange={async () => { const r = await proxy.toggle(); if (!r.ok) setMsg(r.error ?? '失敗'); }} />
            <span className="knob" />
            <span className="hsw-text"><b>🤖 離線自動代打</b><small>{proxy.on ? proxy.last || '待命中' : '沒連線的玩家由系統代玩'}</small></span>
          </label>

          {!['LOBBY', 'TEAM_DRAW', 'SETTLEMENT'].includes(p) && <AddLatecomer state={state} />}
          {state.settleRequested && <div className="mut">結算已排程,等本步結束</div>}

          {p !== 'LOBBY' && (
            <div className="hdanger">
              {p !== 'SETTLEMENT' && <button onClick={() => setConfirm('settle')}>🏁 結算</button>}
              <button onClick={() => setConfirm('restart')}>🔄 重新開始</button>
            </div>
          )}
          {msg && <div className="err">{msg}</div>}
        </div>
      )}
      <div className="hdock">
        <button className={'hbtn' + (open ? ' open' : '')} onClick={() => setOpen(!open)}>
          ⚙ 主持人<span className="hphase">{PHASE_LABEL[p]}</span>
        </button>
        {/* the lobby already shows the QR full screen; afterwards latecomers need it one tap away */}
        {p !== 'LOBBY' && <button className="hbtn" onClick={() => setJoin(true)} title="掃碼加入 / 看誰在線">
          📱 <span className={'hdot' + (online ? ' on' : '')} />{online}/{ps.length}</button>}
        {/* audio stays off until the browser sees a click: say so, since a silent projector looks broken */}
        <button className={'hbtn' + (sfx.locked && !sfx.muted ? ' sfxlocked' : '')} onClick={sfx.toggle} title={sfx.muted ? '開啟音效' : '關閉音效'}>
          {sfx.muted ? '🔇' : '🔊'}{sfx.locked && !sfx.muted && <span>點一下啟用音效</span>}</button>
        {proxy.on && <span className="proxybadge" title={proxy.last}>🤖 代打中{proxy.last ? ` · ${proxy.last}` : ''}</span>}
      </div>
      {join && <JoinModal state={state} publicUrl={publicUrl} onClose={() => setJoin(false)} />}
      {/* at the end of the night the host shouldn't have to dig into the panel to start another round */}
      {p === 'SETTLEMENT' && <button className="restartbtn" onClick={() => setConfirm('restart')}>🔄 重新開始</button>}
      {confirm === 'settle' && <div className="overlay confirm"><div className="cardbox"><h1>確定要結算嗎?</h1><p>將鎖定所有交易並公布排名,無法復原。</p>
        <button className="danger" onClick={() => { act('host:settle'); setConfirm(null); }}>確認結算</button> <button onClick={() => setConfirm(null)}>取消</button></div></div>}
      {confirm === 'restart' && <div className="overlay confirm"><div className="cardbox"><h1>重新開始一局?</h1><p>回到大廳、重新分組,所有人的 GF 幣、股票和地產歸零。手機不用重新掃碼;這一局的存檔會另外備份。</p>
        <button className="danger" onClick={() => { act('host:restart'); setConfirm(null); setOpen(false); }}>確認重新開始</button> <button onClick={() => setConfirm(null)}>取消</button></div></div>}
    </div>
  );
}

function AddLatecomer({ state }: { state: GameState }) {
  const free = Object.values(state.players).filter(p => p.role === 'staff' && !p.teamId);
  const [pid, setPid] = useState(''); const [tid, setTid] = useState(state.teams[0]?.id ?? ''); const [msg, setMsg] = useState('');
  if (!free.length) return null;
  const go = async () => { const r = await send('host:assign', { playerId: pid || free[0].id, teamId: tid }); setMsg(r.ok ? '已加入' : r.error ?? '失敗'); setPid(''); };
  return (
    <div className="latecomer">
      <span>➕ 加人:</span>
      <select value={pid || free[0].id} onChange={e => setPid(e.target.value)}>{free.map(p => <option key={p.id} value={p.id}>{p.name}{p.connected ? ' ●' : ''}</option>)}</select>
      <span>到</span>
      <select value={tid} onChange={e => setTid(e.target.value)}>{state.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      <button onClick={go}>加入(排最後)</button>{msg && <span className="mut">{msg}</span>}
    </div>
  );
}

/** Landed on an event tile: a face-down card until the host (or the roller on their phone) flips it. */
function CardPrompt({ state, hostOk, nameOf }: { state: GameState; hostOk: boolean; nameOf: (id: string) => string }) {
  const team = state.teams[state.currentTeam];
  const [msg, setMsg] = useState('');
  const flip = async () => { const r = await send('host:cardReveal'); setMsg(r.ok ? '' : r.error ?? '失敗'); };
  return (
    <div className="overlay cardv prompt">
      <div className="cardback"><div className="q">🔮</div><div className="lbl">命運卡</div></div>
      <h1><b style={{ color: team?.color }}>{state.rollerId ? nameOf(state.rollerId) : team?.name}</b> 踩到命運格!</h1>
      <div className="mut">會是好運還是厄運?</div>
      {hostOk ? <button className="startbtn" onClick={flip}>翻開命運卡 ▶</button> : <div className="mut">等待翻牌…</div>}
      {state.rollerId && <div className="mut">{nameOf(state.rollerId)} 也可以在手機上翻牌</div>}
      {msg && <div className="err">{msg}</div>}
    </div>
  );
}
