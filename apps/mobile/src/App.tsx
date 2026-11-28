import { useEffect, useState } from 'react';
import { SECTORS, landValue, netWorth, nextRoller, teamMembers } from '@astra/shared';
import type { GameState, Player, Sector } from '@astra/shared';
import { asPlayer, send, setToken, socket, useGame } from './socket';
import { Minigame } from './Minigame';
import { KLine, candlesFromHistory } from './KLine';
import { BossPanel } from './BossPanel';
import { Gf } from './Gf';
import { BoardMap } from './BoardMap';

const SECTOR_NAME: Record<Sector, string> = { TECH: '💻 科技', FIN: '🏦 金融', SHIP: '🚢 航運', ENERGY: '⚡ 能源', TOUR: '🍜 觀光餐飲' };
export const fmt = (n: number) => Math.round(n).toLocaleString();

function Avatar({ p }: { p: { name: string; avatarUrl: string; emoji?: string } }) {
  const [bad, setBad] = useState(false);
  if (p.emoji) return <div className="avatar">{p.name[0]}</div>; // family characters: plain initial, no emoji
  return <div className="avatar">{bad ? p.name[0] : <img src={'/' + p.avatarUrl} onError={() => setBad(true)} />}</div>;
}

type Character = { id: string; name: string; emoji: string; tagline: string; ai: boolean; familyOf: string | null; familyOfName: string | null };

function Login({ onJoined }: { onJoined: (id: string) => void }) {
  const [players, setPlayers] = useState<{ id: string; name: string; avatar: string; role: string }[]>([]);
  const [chars, setChars] = useState<Character[]>([]);
  const [pick, setPick] = useState<Character | null>(null); // family: chosen character, now choosing whose family
  const [err, setErr] = useState('');
  const [boss, setBoss] = useState<string | null>(null); // boss chosen: ask for the ID digits first
  const [pin, setPin] = useState('');
  useEffect(() => {
    fetch('/api/config').then(r => r.json()).then(c => setPlayers(c.players));
    fetch('/api/characters').then(r => r.json()).then(setChars).catch(() => {});
  }, []);
  const join = async (id: string, familyOf?: string, bossPin?: string) => {
    // iOS needs a user gesture to grant motion access (needed for the shake game later)
    try { const D: any = (window as any).DeviceMotionEvent; if (D?.requestPermission) await D.requestPermission(); } catch {}
    socket.emit('player:join', { playerId: id, familyOf, pin: bossPin }, (r: any) => {
      if (r.ok) { setToken(r.token); onJoined(id); }
      else if (r.error === 'boss pin required') { setBoss(id); setErr(''); }
      else setErr(({ taken: '這個名字已有人登入', 'already claimed': '這個角色剛被別人選走了', 'game over': '遊戲已結束', 'bad boss pin': '末三碼不對,再試一次' } as any)[r.error] ?? r.error);
    });
  };
  if (boss) return (
    <main>
      <div className="card fampick"><h2>👔 老闆登入</h2><div className="mut">請輸入身份證末三碼</div></div>
      {err && <div className="card" style={{ background: '#fff0f0', color: 'var(--bad)', borderColor: '#ffd0d0' }}>{err}</div>}
      <input className="pin" inputMode="numeric" autoComplete="off" maxLength={3} autoFocus value={pin}
        onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
        onKeyDown={e => { if (e.key === 'Enter' && pin.length === 3) join(boss, undefined, pin); }} />
      <button className="b big" style={{ width: '100%', marginTop: 12 }} disabled={pin.length !== 3} onClick={() => join(boss, undefined, pin)}>登入</button>
      <button className="b" style={{ width: '100%', marginTop: 12 }} onClick={() => { setBoss(null); setPin(''); setErr(''); }}>← 返回</button>
    </main>
  );
  if (pick) return (
    <main>
      <div className="card fampick"><h2>{pick.name}</h2><div className="mut">「{pick.tagline}」</div></div>
      <h2>你是哪位員工的家屬?</h2>
      {err && <div className="card" style={{ background: '#fff0f0', color: 'var(--bad)', borderColor: '#ffd0d0' }}>{err}</div>}
      <div className="grid names">
        {players.filter(p => p.role === 'staff').map(p => <button key={p.id} className="b" style={{ padding: 14, fontSize: 16 }} onClick={() => join(pick.id, p.id)}>{p.name}</button>)}
      </div>
      <button className="b" style={{ width: '100%', marginTop: 12 }} onClick={() => { setPick(null); setErr(''); }}>← 換一個角色</button>
    </main>
  );
  return (
    <main>
      <div style={{ textAlign: "center", margin: "18px 0 22px" }}><img src="/brand/astra_logo.svg" alt="astra" style={{ height: 44 }} /><div style={{ fontWeight: 800, fontSize: 20, marginTop: 6 }}>盛星大富翁</div></div>
      <h2>你是誰?</h2>
      <div className="mut" style={{ marginBottom: 10 }}>點選自己的名字登入(會要求動作感測權限,搖晃遊戲用)</div>
      {err && <div className="card" style={{ background: '#fff0f0', color: 'var(--bad)', borderColor: '#ffd0d0' }}>{err}</div>}
      <div className="grid names">
        {players.map(p => <button key={p.id} className="b" style={{ padding: 16, fontSize: 17 }} onClick={() => join(p.id)}>{p.name}{p.id === 'gary' ? ' 👔' : ''}</button>)}
      </div>
      {!!chars.length && <>
        <h2 style={{ marginTop: 22 }}>👨‍👩‍👧 員工家屬</h2>
        <div className="mut" style={{ marginBottom: 10 }}>選一位名人角色一起炒股!</div>
        <div className="grid names">
          {chars.map(ch => <button key={ch.id} className="b famchar"
            onClick={() => ch.ai ? setPick(ch) : join(ch.id)}>
            <b>{ch.name}</b>
          </button>)}
        </div>
      </>}
    </main>
  );
}

export function App() {
  const { state, me, setMe } = useGame();
  const [tab, setTab] = useState<'game' | 'map' | 'stock' | 'me'>('game');
  // The server only pushes state after a phone has joined, so the name list must not wait for it.
  if (!me.playerId) return <div className="app"><Login onJoined={id => setMe({ playerId: id, connected: true })} /></div>;
  if (!state) return <div className="app"><main>連線中…</main></div>;
  const player = state.players[me.playerId];
  if (!player) return <div className="app"><Login onJoined={id => setMe({ playerId: id, connected: true })} /></div>;
  const isBoss = player.role === 'boss';
  const isFamily = player.role === 'family';
  const sub = isBoss ? '老闆 · 籌碼' : isFamily ? `${state.players[player.familyOf ?? '']?.name ?? '?'} 的家屬 · 名人角色` : state.teams.find(t => t.id === player.teamId)?.name ?? '尚未分組';
  return (
    <div className="app">
      {!me.connected && <div className="net">連線中斷,自動重連中…</div>}
      <header className="top">
        <Avatar p={player} />
        <div className="grow"><b>{player.name}</b><div className="mut">{sub}</div></div>
        <div className={'cash' + (player.cash < 0 ? ' debt' : '')}><Gf v={player.cash} /></div>
      </header>
      <main>
        {tab === 'game' && <GameTab state={state} player={player} />}
        {tab === 'map' && <BoardMap state={state} player={player} />}
        {tab === 'stock' && (isBoss ? <BossPanel state={state} player={player} /> : <StockTab state={state} player={player} />)}
        {tab === 'me' && <MeTab state={state} player={player} />}
      </main>
      <nav className="tabs">
        {(['game', 'map', 'stock', 'me'] as const).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ game: '遊戲', map: '地圖', stock: isBoss ? '出手' : '股票', me: '資產' }[t]}</button>)}
      </nav>
    </div>
  );
}

function useCountdown(deadline: number) {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick(x => x + 1), 250); return () => clearInterval(i); }, []);
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

function BuyBox({ state, player }: { state: GameState; player: Player }) {
  const pd = state.pending as any;
  const [deadline] = useState(() => Date.now() + 15000);
  const left = useCountdown(deadline);
  const tile = pd.tileId;
  const isUpgrade = pd.kind === 'upgrade';
  const decider = isUpgrade ? pd.deciderId : state.rollerId;
  const roller = state.players[state.rollerId!];
  const price = isUpgrade ? pd.cost : pd.price;
  const mine = player.id === decider;
  const canProxy = !isUpgrade && pd.allowProxy && player.teamId === roller.teamId && player.status === 'active';
  const afford = player.cash >= price && player.cash >= 0;
  if (!mine && !canProxy) return <div className="card"><h2>{isUpgrade ? '升級決策中' : '買地決策中'}</h2><div className="mut">{state.players[decider].name} 正在決定…</div></div>;
  return (
    <div className="card">
      <h2>{isUpgrade ? '升級這塊地?' : mine ? '要買這塊地嗎?' : `${roller.name} 錢不夠,你要代買嗎?`}</h2>
      <div className="timer">{left}</div>
      <div className="mut" style={{ textAlign: 'center', marginBottom: 10 }}>格子 #{tile} · <Gf v={price} />{!afford && ' · 現金不足'}</div>
      <div className="row">
        <button className="b g" disabled={!afford} onClick={() => send(isUpgrade ? 'land:upgrade' : 'land:buy', { step: state.step })}>{isUpgrade ? '升級' : '買下'}</button>
        {mine && <button className="b r" onClick={() => send('land:pass', { step: state.step })}>放棄</button>}
      </div>
    </div>
  );
}

/** The team's roll rotation, starting with whoever is up now. */
function RollOrder({ state, teamId, me }: { state: GameState; teamId: string; me: string }) {
  const ms = teamMembers(state, teamId);
  const start = state.teams.find(t => t.id === teamId)?.rollIdx ?? 0;
  const order = ms.map((_, i) => ms[(start + i) % ms.length]);
  return (
    <div className="card order">
      <div className="mut">本組擲骰順序(系統自動輪流)</div>
      <div className="chips">{order.map((p, i) => (
        <span key={p.id} className={'chip' + (p.status !== 'active' ? ' held' : '') + (p.id === me ? ' me' : '') + (i === 0 && p.status === 'active' ? ' now' : '')}>
          {p.name}{p.status === 'jail' ? ' 🚔' : p.status === 'hospital' ? ' 🏥' : ''}
        </span>))}</div>
    </div>
  );
}

function GameTab({ state, player }: { state: GameState; player: Player }) {
  if (player.role === 'family') return <FamilyGame state={state} player={player} />;
  const team = state.teams[state.currentTeam];
  const roller = nextRoller(state, team.id);
  const myTurn = player.teamId === team.id;
  const phase = state.phase;
  if (player.status !== 'active') {
    return <div className="card"><h2>{player.status === 'jail' ? '🚔 你在監獄' : '🏥 你在醫院'}</h2><div className="mut">缺席一回合,本組下一回合結束後自動歸隊。{player.status === 'jail' ? '資產凍結,無法交易。' : '股票仍可交易。'}</div></div>;
  }
  if (phase === 'LOBBY') return <div className="card"><h2>等待開始</h2><div className="mut">主持人按下開始後會抽籤分組</div></div>;
  if (phase === 'TEAM_DRAW') return <div className="card"><h2>🎲 分組中…</h2><div className="mut">看主畫面!</div></div>;
  if (!player.teamId && player.role === 'staff' && phase !== 'SETTLEMENT') return <div className="card"><h2>👀 這局你沒有分到隊伍</h2><div className="mut">想加入的話請找主持人,把你加到某一組的擲骰順序最後面。</div></div>;
  if (phase === 'PAUSED') return <div className="card"><h2>⏸ 暫停中</h2></div>;
  if (phase === 'SETTLEMENT') return <Result state={state} player={player} />;
  if (phase === 'WAIT_ROLL') {
    return (
      <>
        <div className="card"><div className="mut">輪到</div><h2 style={{ color: team.color }}>{team.name}</h2>
          {roller && <div className="mut">擲骰者:<b style={{ color: 'var(--fg)' }}>{roller.id === player.id ? '你!' : roller.name}</b></div>}</div>
        {state.news ? <button className="big" disabled>📰 市場快訊中,等主持人按繼續</button>
          : roller?.id === player.id ? <button className="big" onClick={() => send('turn:roll', { step: state.step })}>🎲 擲骰!</button>
          : <button className="big" disabled>{myTurn ? `等 ${roller?.name ?? '隊友'} 擲骰` : '其他組擲骰中'}</button>}
        {myTurn && <RollOrder state={state} teamId={team.id} me={player.id} />}
      </>
    );
  }
  if (phase === 'BUY_DECISION') return <BuyBox key={state.step} state={state} player={player} />;
  if (phase === 'MINIGAME' && state.minigame) return <Minigame state={state} player={player} />;
  if (phase === 'CARD' && state.pending.kind === 'cardReveal') {
    const r = state.rollerId ? state.players[state.rollerId] : null;
    return r?.id === player.id
      ? <><div className="card"><h2>🔮 你踩到命運格!</h2><div className="mut">按下去揭曉這張命運卡(主持人也能在主畫面翻)</div></div>
          <button className="big" onClick={() => send('card:reveal')}>🔮 翻開命運卡</button></>
      : <div className="card"><h2>🔮 命運格</h2><div className="mut">等 {r?.name ?? '擲骰者'} 翻牌…看主畫面</div></div>;
  }
  if (phase === 'CARD' && state.lastCard) return <div className="card"><h2>🔮 命運卡</h2><div className="mut">看主畫面</div></div>;
  return <div className="card"><h2>{team.name} 行動中</h2><div className="mut">看主畫面</div></div>;
}

/** Most shares `cash` can buy at `price` (the engine charges Math.round(price * qty)); 0 when in debt. */
const maxBuy = (cash: number, price: number): number => {
  if (cash <= 0 || price <= 0) return 0;
  let q = Math.floor(cash / price);
  while (Math.round(price * (q + 1)) <= cash) q++;
  return q;
};

function StockTab({ state, player }: { state: GameState; player: Player }) {
  const [msg, setMsg] = useState('');
  // one sector expanded at a time so the whole list fits without scrolling
  const [open, setOpen] = useState<Sector | null>(null);
  const closed = ['LOBBY', 'PAUSED', 'SETTLEMENT'].includes(state.phase) || player.status === 'jail';
  const trade = async (sector: Sector, qty: number) => { const r = await send('stock:trade', { sector, qty }); setMsg(r.ok ? '' : ({ 'insufficient cash': '現金不足', 'not enough shares': '持股不足', 'assets frozen': '資產凍結', 'market closed': '休市中', 'played by the AI': 'AI 代打中' } as any)[r.error!] ?? r.error!); };
  return (
    <>
      {closed && <div className="card" style={{ background: '#fff0f0', color: 'var(--bad)', borderColor: '#ffd0d0' }}>目前無法交易{player.status === 'jail' ? '(資產凍結)' : ''}</div>}
      {player.cash < 0 && <div className="card" style={{ background: '#fff6e8', color: '#a35a00', borderColor: '#ffe0b0' }}>負債中:不能買股票,但可以賣出還債</div>}
      {msg && <div className="mut" style={{ color: 'var(--bad)' }}>{msg}</div>}
      <div className="mut stocknote">股價與 GF 幣 1:1 計價(股價 1,000 = <Gf v={1000} />)</div>
      {SECTORS.map(sec => {
        const st = state.stocks[sec]; const p = st.price;
        const candles = st.candles ?? candlesFromHistory(st.history);
        // change vs yesterday's close (the daily K-line's previous candle)
        const prev = candles.length > 1 ? candles[candles.length - 2].c : st.history[0];
        const chg = ((p - prev) / prev) * 100;
        const isOpen = open === sec;
        return (
          <div className={'card stock' + (isOpen ? ' open' : '')} key={sec}>
            <button className="stockhead" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : sec)}>
              <div className="grow"><b>{SECTOR_NAME[sec]}</b><div className="mut">持有 {player.shares[sec]} 股</div></div>
              <div style={{ textAlign: 'right' }}><b>{p.toFixed(2)}</b>
                <div className={chg >= 0 ? 'up' : 'down'}>{chg >= 0 ? '▲' : '▼'}{Math.abs(chg).toFixed(1)}%</div></div>
              <span className="chev">›</span>
            </button>
            {isOpen && <>
              <KLine candles={candles} />
              <div className="row">
                {[1, 10].map(q => <button key={'b' + q} className="b g" disabled={closed} onClick={() => trade(sec, q)}>買 {q}</button>)}
                <button className="b g" disabled={closed || maxBuy(player.cash, p) < 1} onClick={() => trade(sec, maxBuy(player.cash, p))}>全買</button>
                {[1, 10].map(q => <button key={'s' + q} className="b r" disabled={closed} onClick={() => trade(sec, -q)}>賣 {q}</button>)}
                <button className="b r" disabled={closed || player.shares[sec] < 1} onClick={() => trade(sec, -player.shares[sec])}>全賣</button>
              </div>
            </>}
          </div>
        );
      })}
      <div className="stockwarn">⚠️ 投資一定有風險,股票投資有賺有賠,下單前請詳閱公開說明書(與 Gary 的臉色)。</div>
    </>
  );
}

const netOf = netWorth; // GF + stocks + own land

function MeTab({ state, player }: { state: GameState; player: Player }) {
  const sv = SECTORS.reduce((a, s) => a + player.shares[s] * state.stocks[s].price, 0);
  return (
    <>
      <div className="card"><h2>我的資產</h2>
        <div className="row"><span>GF 幣</span><b style={{ textAlign: 'right' }} className={player.cash < 0 ? 'debt' : ''}><Gf v={player.cash} /></b></div>
        <div className="row"><span>股票市值</span><b style={{ textAlign: 'right' }}><Gf v={sv} /></b></div>
        {player.role !== 'family' && <div className="row"><span>地產({state.properties.filter(x => x.ownerId === player.id).length} 塊)</span><b style={{ textAlign: 'right' }}><Gf v={landValue(state, player)} /></b></div>}
        <div className="row"><span>總資產</span><b style={{ textAlign: 'right' }}><Gf v={netOf(state, player)} /></b></div>
      </div>
      <div className="card"><h2>持股</h2>{SECTORS.map(s => <div className="row" key={s}><span>{SECTOR_NAME[s]}</span><span style={{ textAlign: 'right' }}>{player.shares[s]} 股</span></div>)}</div>
      {!asPlayer && <button className="b" onClick={() => { setToken(null); location.reload(); }}>換人登入</button>}
    </>
  );
}

/** Family members don't roll: they follow the board and trade stocks (股票 tab). */
function FamilyGame({ state, player }: { state: GameState; player: Player }) {
  if (state.phase === 'SETTLEMENT') return <Result state={state} player={player} />;
  // their relative's team landed on a team game: the family plays too
  if (state.phase === 'MINIGAME' && state.minigame?.participants.includes(player.id)) return <Minigame state={state} player={player} />;
  const team = state.teams[state.currentTeam];
  const rel = state.players[player.familyOf ?? ''];
  return (
    <>
      <div className="card fampick"><h2>{player.name}</h2>
        <div className="mut">{rel?.name} 的家屬 · 名人角色</div></div>
      <div className="card"><h2>怎麼玩</h2>
        <div className="mut">你不用擲骰,專心炒股!到「股票」分頁買賣,最後和大家一起比總資產、搶個人排行(不算進隊伍分數)。家人那組踩到「接錢大作戰」或「打老闆地鼠」時,你也會一起上場拿獎金!
          小心 Gary 主力出手,你的持股也算在他看得到的持股人數裡。</div></div>
      {!['LOBBY', 'TEAM_DRAW'].includes(state.phase) && team && <div className="card"><div className="mut">現在輪到</div><h2 style={{ color: team.color }}>{team.name}</h2></div>}
    </>
  );
}

function Result({ state, player }: { state: GameState; player: Player }) {
  const r = state.result; if (!r) return null;
  if (player.role === 'family') {
    // ranked together with the employees (AI-played characters never count); never part of a team score
    const all = [...r.individual, ...(r.family ?? []).filter(f => !f.ai)].sort((a, b) => b.net - a.net);
    const k = all.findIndex(f => f.id === player.id); const mine = all[k];
    return <div className="card"><h2>🏆 你的成績單</h2><div className="timer">第 {k + 1} 名</div>
      <div className="row"><span>總資產</span><b style={{ textAlign: 'right' }}><Gf v={mine?.net ?? 0} /></b></div>
      <div className="mut" style={{ marginTop: 8 }}>和 {all.length - 1} 位員工、家屬一起排名(家屬不算進隊伍分數)</div></div>;
  }
  if (player.role === 'boss') return <div className="card"><h2>遊戲結束</h2><div className="mut">看主畫面的主力紀錄</div></div>;
  const idx = r.individual.findIndex(i => i.id === player.id);
  const mine = r.individual[idx];
  if (!mine) return <div className="card"><h2>遊戲結束</h2><div className="mut">這局你沒有上場,看主畫面的最終排名吧!</div></div>;
  return (
    <div className="card"><h2>🏆 你的成績單</h2>
      <div className="timer">第 {idx + 1} 名</div>
      <div className="row"><span>GF 幣</span><b style={{ textAlign: 'right' }}><Gf v={mine.cash} /></b></div>
      <div className="row"><span>股票</span><b style={{ textAlign: 'right' }}><Gf v={mine.stockValue} /></b></div>
      <div className="row"><span>地產</span><b style={{ textAlign: 'right' }}><Gf v={mine.landValue ?? 0} /></b></div>
      <div className="row"><span>總資產</span><b style={{ textAlign: 'right' }}><Gf v={mine.net} /></b></div>
      <div className="mut" style={{ marginTop: 8 }}>經歷事件:{state.log.length ? '' : '(詳細請看主畫面)'}</div>
    </div>
  );
}
