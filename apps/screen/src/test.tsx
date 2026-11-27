import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { send, socket, useScreen } from './net';
import { WealthTable } from './WealthTable';
import './style.css';

// Dev server serves the phone app on :5174; in production both live on the same origin.
const MOBILE_BASE = location.port === '5173' ? `${location.protocol}//${location.hostname}:5174/m/` : '/m/';
const SCREEN_URL = '/';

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
  const [a, setA] = useState('jonas');
  const [b, setB] = useState('gary');
  const [msg, setMsg] = useState('');
  const [auto, setAuto] = useState<{ on: boolean; fast: boolean; days: number; actions: number; last: string } | null>(null);
  const [fast, setFast] = useState(false);
  const [days, setDays] = useState(5);
  const [table, setTable] = useState(false);
  useEffect(() => { const f = (st: any) => setAuto(st); socket.on('test:autoState', f); return () => { socket.off('test:autoState', f); }; }, []);
  const toggleAuto = () => socket.emit('test:auto', { on: !auto?.on, fast, days }, (r: any) => r && setAuto(r));
  if (!cfg) return <div style={{ padding: 20 }}>連線中…</div>;
  if (!cfg.testMode) return <div style={{ padding: 20 }}>Server 不是測試模式。請用 <code>just dev-test</code>(TEST_MODE=1)啟動。</div>;
  const act = async (ev: string) => { const r = await send(ev); setMsg(r.ok ? '' : `${ev}: ${r.error}`); };
  const reset = () => { if (confirm('重置整場遊戲?')) socket.emit('test:reset', {}, () => {}); };
  // family characters too: picking one in test mode claims it for the first employee
  const ps = [...cfg.players, ...((cfg as any).characters ?? []).map((c: any) => ({ id: c.id, name: `${c.emoji} ${c.name}(家屬)` }))];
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
          {auto?.on && <span className="mut">{auto.actions} 動作</span>}
          {auto?.last && <span className="autolast" title={auto.last}>{auto.last}</span>}
        </span>
        <button onClick={() => setTable(t => !t)}>{table ? '收起資產表' : '📊 資產一覽'}</button>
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
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<TestPage />);
