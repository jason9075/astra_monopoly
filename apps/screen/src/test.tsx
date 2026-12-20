import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { send, socket, useScreen } from './net';
import { GARY_STRATEGIES, MINI_INFO, MINI_KINDS, type Card, type CardEffect, type GaryStrategyId, type MacroEvent } from '@astra/shared';
import { SECTOR_NAME } from './layout';
import { WealthTable } from './WealthTable';
import './style.css';

// Dev server serves the phone app on :5174; in production both live on the same origin.
const MOBILE_BASE = location.port === '5173' ? `${location.protocol}//${location.hostname}:5174/m/` : '/m/';
const SCREEN_URL = '/?test';

function Phone({ players, value, onChange, state }: { players: { id: string; name: string }[]; value: string; onChange: (v: string) => void; state: any }) {
  return (
    <div className="tphone">
      <select value={value} onChange={e => onChange(e.target.value)}>
        {players.map(p => {
          const pl = state?.players?.[p.id];
          const tag = pl?.teamId ? ` · ${state.teams.find((t: any) => t.id === pl.teamId)?.name}` : '';
          return <option key={p.id} value={p.id}>{p.name}{tag}{pl && pl.status !== 'active' ? ` (${pl.status})` : ''}</option>;
        })}
      </select>
      {/* key forces a fresh socket + identity when switching person */}
      <iframe key={value} src={`${MOBILE_BASE}?as=${value}`} title={value} />
    </div>
  );
}

function TestPage() {
  const { state, cfg } = useScreen();
  const [a, setA] = useState('p02');
  const [b, setB] = useState('p01');
  const [msg, setMsg] = useState('');
  const [auto, setAuto] = useState<{ on: boolean; fast: boolean; days: number; actions: number; last: string; gary?: GaryStrategyId; self?: string | null } | null>(null);
  const [fast, setFast] = useState(false);
  const [days, setDays] = useState(5);
  const [gary, setGary] = useState<GaryStrategyId>('random');
  // play the left phone by hand: the bot never rolls, decides or trades for that employee
  const [selfPlay, setSelfPlay] = useState(false);
  const [table, setTable] = useState(false);
  const [specials, setSpecials] = useState(false);
  useEffect(() => { const f = (st: any) => setAuto(st); socket.on('test:autoState', f); return () => { socket.off('test:autoState', f); }; }, []);
  const toggleAuto = () => socket.emit('test:auto', { on: !auto?.on, fast, days, gary, self: selfPlay ? a : null }, (r: any) => r && setAuto(r));
  if (!cfg) return <div style={{ padding: 20 }}>連線中…</div>;
  const act = async (ev: string) => { const r = await send(ev); setMsg(r.ok ? '' : `${ev}: ${r.error}`); };
  const reset = () => { if (confirm('重置整場遊戲?')) socket.emit('test:reset', {}, () => {}); };
  const ps = cfg.players;
  return (
    <div className="tpage">
      <div className="tbar">
        <b>TEST</b>
        <span>{state ? `${state.phase} · 第 ${state.round + 1} 天 · 步 ${state.step}` : '…'}</span>
        <button onClick={() => act('host:start')}>開始</button>
        <button onClick={() => act('host:drawTeams')}>抽籤分組</button>
        <button onClick={() => act('host:roll')}>代擲骰</button>
        <button onClick={() => act('host:buy')}>幫買</button>
        <button onClick={() => act('host:pass')}>放棄</button>
        <button onClick={() => act('host:pause')}>暫停</button>
        <button onClick={() => act('host:resume')}>恢復</button>
        <button onClick={() => act('host:settle')}>結算</button>
        <button className="danger" onClick={reset}>重置</button>
        <span className={'auto' + (auto?.on ? ' on' : '')}>
          <button onClick={toggleAuto}>{auto?.on ? '⏹ 停止 auto' : '▶ auto 模擬'}</button>
          <label><input type="checkbox" checked={fast} disabled={auto?.on} onChange={e => setFast(e.target.checked)} />快轉</label>
          <label><input type="number" min={0} value={days} disabled={auto?.on} onChange={e => setDays(Math.max(0, Number(e.target.value)))} /> 天後結算</label>
          <label title={GARY_STRATEGIES.find(x => x.id === gary)?.hint}>Gary
            <select value={gary} disabled={auto?.on} onChange={e => setGary(e.target.value as GaryStrategyId)}>
              {GARY_STRATEGIES.map(x => <option key={x.id} value={x.id} title={x.hint}>{x.label}</option>)}
            </select>
          </label>
          <label title="左邊手機的員工由你自己操作,auto 不幫他擲骰、買地、買賣股票"><input type="checkbox" checked={selfPlay} disabled={auto?.on} onChange={e => setSelfPlay(e.target.checked)} />左手機自己玩</label>
          {auto?.on && <span className="mut">{auto.actions} 動作</span>}
          {auto?.last && <span className="autolast" title={auto.last}>{auto.last}</span>}
        </span>
        <button onClick={() => setTable(t => !t)}>{table ? '收起資產表' : '📊 資產一覽'}</button>
        <button onClick={() => setSpecials(t => !t)}>{specials ? '收起特殊一覽' : '🎴 特殊一覽'}</button>
        <span className="err">{msg}</span>
        <span className="grow" />
        <span className="mut" title="0 天 = 不自動結算">不需 PIN · 手機視窗免登入</span>
      </div>
      <div className="tmain">
        <iframe className="tscreen" src={SCREEN_URL} title="screen" />
        <Phone players={ps} value={a} onChange={setA} state={state} />
        <Phone players={ps} value={b} onChange={setB} state={state} />
      </div>
      {table && state && <div className="tpanel"><WealthTable state={state} board={cfg.board} /></div>}
      {specials && <div className="tpanel"><Specials cfg={cfg as any} /></div>}
    </div>
  );
}

const signed = (n: number) => (n > 0 ? '+' : '') + n.toLocaleString();
/** One fate-card effect in words (they all hit the player who drew it). */
function effectText(e: CardEffect): string {
  switch (e.type) {
    case 'cash': return `GF ${signed(e.amount)}`;
    case 'jail': return '坐牢';
    case 'hospital': return '住院';
    case 'move': return e.steps > 0 ? `前進 ${e.steps} 格` : `後退 ${-e.steps} 格`;
    case 'boss': return `Gary ${signed(e.amount)}`;
    case 'stock': return `${SECTOR_NAME[e.sector]} ${signed(e.pct)}%`;
  }
}
const TONE: Record<Card['tone'], string> = { good: '好', bad: '壞' };

/** 特殊一覽: the minigames, the 命運 cards and the market news (事件) as configured right now. */
function Specials({ cfg }: { cfg: { game?: { macroChance?: number }; characters?: { id: string; name: string; emoji: string }[]; specials?: { cards: Card[]; macro: MacroEvent[] } } }) {
  const sp = cfg.specials ?? { cards: [], macro: [] };
  const who = (id: string) => { const c = cfg.characters?.find(x => x.id === id); return c ? `${c.emoji} ${c.name}` : id; };
  const [big, setBig] = useState<string | null>(null);
  // config/cards/<id>.webp and config/news/<id>.webp; missing art leaves the cell empty, a click enlarges it
  const thumb = (src: string) => <td className="sthumb"><img src={src} alt="" loading="lazy" onClick={() => setBig(src)} onError={e => { e.currentTarget.style.display = 'none'; }} /></td>;
  return (
    <div className="specials">
      {big && <div className="sbig" onClick={() => setBig(null)}><img src={big} alt="" /></div>}
      <h3>🎮 遊戲({MINI_KINDS.length})</h3>
      <table><thead><tr><th>名稱</th><th>誰玩</th><th>玩法</th><th>獎勵</th></tr></thead><tbody>
        {MINI_KINDS.map(k => { const m = MINI_INFO[k]; return <tr key={k}><td><b>{m.name}</b></td><td>{m.who}</td><td>{m.how}</td><td>{m.reward}</td></tr>; })}
      </tbody></table>
      <h3>🔮 命運({sp.cards.length})<small>踩到命運格的人抽一張,只影響自己</small></h3>
      <table><thead><tr><th></th><th>圖</th><th>標題</th><th>敘述</th><th>效果</th></tr></thead><tbody>
        {sp.cards.map(c => <tr key={c.id} className={c.tone}><td>{TONE[c.tone]}</td>{thumb(`/cards/${c.id}.webp`)}<td><b>{c.title}</b></td><td>{c.text}</td><td>{c.effects.map(effectText).join('、')}</td></tr>)}
      </tbody></table>
      <h3>📰 事件({sp.macro.length})<small>每回合結束有 {Math.round((cfg.game?.macroChance ?? 0) * 100)}% 機率發生,只影響股價(game.json macroChance)</small></h3>
      <table><thead><tr><th>角色</th><th>圖</th><th>標題</th><th>敘述</th><th>股價</th></tr></thead><tbody>
        {sp.macro.map(m => <tr key={m.id}><td>{who(m.character)}</td>{thumb(`/news/${m.id}.webp`)}<td><b>{m.title}</b></td><td>{m.text}</td><td>{m.effects.map(e => `${SECTOR_NAME[e.sector]} ${signed(e.pct)}%`).join('、')}</td></tr>)}
      </tbody></table>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<TestPage />);
