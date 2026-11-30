import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SETTINGS, type SettingDef } from '@astra/shared';
import { socket } from './net';
import './style.css';
import './settings.css';

interface SettingView { path: string; value: number | undefined; base: number | undefined }
type Ack = { ok: boolean; error?: string; settings?: SettingView[] };

const PIN_KEY = 'astra.hostPin';
const loadPin = (): string => { try { return localStorage.getItem(PIN_KEY) ?? ''; } catch { return ''; } };
const savePin = (p: string): void => { try { localStorage.setItem(PIN_KEY, p); } catch { /* private mode */ } };

const emit = (ev: string, msg: unknown = {}): Promise<Ack> =>
  new Promise(res => socket.timeout(5000).emit(ev, msg, (e: unknown, r: Ack) => res(e ? { ok: false, error: 'timeout' } : r)));

/** Stored value → what the input shows (fractions as percentages, without float noise). */
const toInput = (d: SettingDef, v: number | undefined): string =>
  v === undefined ? '' : String(Number((d.pct ? v * 100 : v).toFixed(6)));
/** Input text → stored value (NaN when not a number). */
const fromInput = (d: SettingDef, s: string): number => {
  const n = s.trim() === '' ? NaN : Number(s);
  return d.pct ? Number((n / 100).toFixed(8)) : n;
};

const GROUPS = [...new Set(SETTINGS.map(d => d.group))];

function SettingsPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [pin, setPin] = useState('');
  const [view, setView] = useState<Map<string, SettingView>>(new Map());
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = (list: SettingView[]) => {
    setView(new Map(list.map(v => [v.path, v])));
    setDraft(Object.fromEntries(SETTINGS.map(d => [d.path, toInput(d, list.find(v => v.path === d.path)?.value)])));
  };

  const auth = async (p: string): Promise<boolean> => {
    const r = await emit('host:auth', { pin: p });
    if (!r.ok) return false;
    savePin(p);
    const s = await emit('host:settings');
    if (s.ok && s.settings) load(s.settings);
    else setMsg({ ok: false, text: `讀取設定失敗:${s.error}` });
    return true;
  };

  useEffect(() => {
    // the host PIN is remembered by the main screen in this browser; ask only if it is missing or wrong
    const go = () => { void auth(loadPin()).then(setAuthed); };
    socket.on('connect', go);
    if (socket.connected) go();
    return () => { socket.off('connect', go); };
  }, []);

  if (authed === null) return <div className="pingate"><h1>連線中…</h1></div>;
  if (!authed) return (
    <div className="pingate">
      <h1>⚙️ 遊戲設定</h1>
      <div className="mut">輸入主持人 PIN</div>
      <input type="password" autoFocus value={pin} onChange={e => setPin(e.target.value)}
        onKeyDown={async e => { if (e.key === 'Enter') setAuthed(await auth(pin)); }} />
      <button className="startbtn" onClick={async () => setAuthed(await auth(pin))}>進入</button>
    </div>
  );

  const changed = SETTINGS.filter(d => draft[d.path] !== toInput(d, view.get(d.path)?.value));
  const save = async () => {
    const patch: Record<string, number | null> = {};
    for (const d of changed) {
      const v = fromInput(d, draft[d.path]);
      if (Number.isNaN(v)) { setMsg({ ok: false, text: `${d.label}:請輸入數字` }); return; }
      patch[d.path] = v;
    }
    const r = await emit('host:settingsSet', { patch });
    if (r.ok && r.settings) { load(r.settings); setMsg({ ok: true, text: `已儲存 ${changed.length} 項` }); }
    else setMsg({ ok: false, text: `儲存失敗:${r.error}` });
  };

  return (
    <div className="settings">
      <header>
        <h1>⚙️ 遊戲設定</h1>
        <div className="mut">大部分設定下一回合就生效;標 <span className="tag">下局</span> 的要「重新開始」新的一局才會用到。
          改過的值存在 data/settings.json,不會動到 config/game.json。</div>
      </header>
      {GROUPS.map(g => (
        <section key={g}>
          <h2>{g}</h2>
          {SETTINGS.filter(d => d.group === g).map(d => {
            const v = view.get(d.path);
            const dirty = draft[d.path] !== toInput(d, v?.value);
            const overridden = v?.value !== v?.base;
            return (
              <label key={d.path} className={'srow' + (dirty ? ' dirty' : '')}>
                <div className="sl">
                  <b>{d.label}</b>{d.nextGame && <span className="tag">下局</span>}
                  {d.hint && <div className="mut">{d.hint}</div>}
                </div>
                <div className="sv">
                  <input type="number" step={d.pct ? d.step * 100 : d.step} min={d.pct ? d.min * 100 : d.min} max={d.pct ? d.max * 100 : d.max}
                    value={draft[d.path] ?? ''} placeholder="引擎預設"
                    onChange={e => setDraft({ ...draft, [d.path]: e.target.value })} />
                  <span className="unit">{d.pct ? '%' : ''}</span>
                  <button type="button" className="reset" disabled={!overridden && !dirty} title="恢復 config/game.json 的值"
                    onClick={() => setDraft({ ...draft, [d.path]: toInput(d, v?.base) })}>
                    ↺ {v?.base === undefined ? '預設' : toInput(d, v.base) + (d.pct ? '%' : '')}
                  </button>
                </div>
              </label>
            );
          })}
        </section>
      ))}
      <footer>
        {msg && <span className={msg.ok ? 'ok' : 'err'}>{msg.text}</span>}
        <button className="ghost" disabled={!changed.length} onClick={() => setDraft(Object.fromEntries(SETTINGS.map(d => [d.path, toInput(d, view.get(d.path)?.value)])))}>取消變更</button>
        <button className="startbtn" disabled={!changed.length} onClick={save}>儲存{changed.length ? `(${changed.length})` : ''}</button>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<SettingsPage />);
