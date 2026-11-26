import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { send, socket, useScreen } from './net';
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
  if (!cfg) return <div style={{ padding: 20 }}>連線中…</div>;
  if (!cfg.testMode) return <div style={{ padding: 20 }}>Server 不是測試模式。請用 <code>just dev-test</code>(TEST_MODE=1)啟動。</div>;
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
        <span className="err">{msg}</span>
        <span className="grow" />
        <span className="mut">不需 PIN · 手機視窗免登入</span>
      </div>
      <div className="tmain">
        <iframe className="tscreen" src={SCREEN_URL} title="screen" />
        <Phone players={ps} value={a} onChange={setA} state={state} />
        <Phone players={ps} value={b} onChange={setB} state={state} />
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<TestPage />);
