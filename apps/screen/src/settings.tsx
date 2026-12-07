import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PLAYER_NAME_MAX, SETTINGS, THEMES, type CharacterConfig, type PlayerConfig, type SettingDef, type ThemeId } from '@astra/shared';
import { socket, useTheme } from './net';
import './style.css';
import './settings.css';

interface SettingView { path: string; value: number | undefined; base: number | undefined }
interface RosterView { players: PlayerConfig[]; base: PlayerConfig[]; models: string[]; characters: CharacterConfig[] }
type Ack = { ok: boolean; error?: string; settings?: SettingView[] } & Partial<RosterView>;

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

/** A new player's id: an ASCII slug of the name when there is one, else p1, p2… (ids name tokens and files). */
function newId(name: string, taken: Set<string>): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20);
  if (slug && !taken.has(slug)) return slug;
  let n = 1;
  while (taken.has(`p${n}`)) n++;
  return `p${n}`;
}

/** Player list: rename, pick a pawn model, add or remove people. Saved on its own, apart from the numbers. */
function RosterSection() {
  const [view, setView] = useState<RosterView | null>(null);
  const [draft, setDraft] = useState<PlayerConfig[]>([]);
  const [newName, setNewName] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = (v: RosterView) => { setView(v); setDraft(v.players); };
  useEffect(() => {
    void emit('host:roster').then(r => {
      if (r.ok && r.players) load(r as RosterView);
      else setMsg({ ok: false, text: `讀取名單失敗:${r.error}` });
    });
  }, []);
  if (!view) return <section><h2>👥 玩家名單</h2>{msg ? <div className="err">{msg.text}</div> : <div className="mut">讀取中…</div>}</section>;

  const known = new Map([...view.characters, ...view.base, ...view.players].map(p => [p.id, p.name]));
  const modelLabel = (m: string) => (known.has(m) ? `${known.get(m)}(${m})` : m);
  const saved = new Map(view.players.map(p => [p.id, p]));
  const dirty = JSON.stringify(draft) !== JSON.stringify(view.players);
  const edit = (id: string, patch: Partial<PlayerConfig>) => setDraft(draft.map(p => {
    if (p.id !== id) return p;
    const next = { ...p, ...patch };
    if (!next.model) delete next.model; // '' in the select = automatic
    return next;
  }));
  const add = () => {
    const name = newName.trim();
    if (!name) return;
    const id = newId(name, new Set([...draft.map(p => p.id), ...view.characters.map(c => c.id)]));
    setDraft([...draft, { id, name, role: 'staff', avatar: `avatars/${id}.png` }]);
    setNewName('');
  };
  const save = async () => {
    const r = await emit('host:rosterSet', { players: draft });
    if (r.ok && r.players) { load(r as RosterView); setMsg({ ok: true, text: '名單已儲存' }); }
    else setMsg({ ok: false, text: `儲存失敗:${r.error}` });
  };

  return (
    <section className="roster">
      <h2>👥 玩家名單</h2>
      <div className="mut">大廳階段立即生效;遊戲中新增的人沒有隊伍,用主持人面板的「➕ 加人」排進隊伍。
        已經在隊伍裡的人要等重新開始後才能移除。模型長相可到 <a href="/pawns.html" target="_blank" rel="noopener">/pawns.html</a> 看。
        名單存在 data/players.json,不會動到 config/players.json。</div>
      {draft.map(p => {
        const was = saved.get(p.id);
        const changed = !was || JSON.stringify(was) !== JSON.stringify(p);
        return (
          <div key={p.id} className={'srow prow' + (changed ? ' dirty' : '')}>
            <div className="sl">
              <input className="pname" value={p.name} maxLength={PLAYER_NAME_MAX} onChange={e => edit(p.id, { name: e.target.value })} />
              {p.role === 'boss' && <span className="tag">老闆</span>}
              {!was && <span className="tag">新</span>}
              <div className="mut">id: {p.id}</div>
            </div>
            <div className="sv">
              <select value={p.model ?? ''} onChange={e => edit(p.id, { model: e.target.value })}>
                <option value="">自動{view.models.includes(p.id) ? `(${modelLabel(p.id)})` : '(通用村民)'}</option>
                {view.models.map(m => <option key={m} value={m}>{modelLabel(m)}</option>)}
              </select>
              <button type="button" className="reset" disabled={p.role === 'boss'} title={p.role === 'boss' ? '老闆不能移除' : '移除'}
                onClick={() => setDraft(draft.filter(x => x.id !== p.id))}>✕ 移除</button>
            </div>
          </div>
        );
      })}
      <div className="srow prow">
        <div className="sl">
          <input className="pname" placeholder="新玩家名字" value={newName} maxLength={PLAYER_NAME_MAX}
            onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
        </div>
        <div className="sv">
          <button type="button" className="ghost" disabled={!newName.trim()} onClick={add}>➕ 新增</button>
        </div>
      </div>
      <div className="rfoot">
        {msg && <span className={msg.ok ? 'ok' : 'err'}>{msg.text}</span>}
        <button className="ghost" disabled={!dirty} onClick={() => setDraft(view.players)}>取消變更</button>
        <button className="startbtn" disabled={!dirty} onClick={save}>儲存名單</button>
      </div>
    </section>
  );
}

/** World theme: applied the moment it is picked, on every screen at once. */
function ThemeSection() {
  const theme = useTheme();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const pick = async (id: ThemeId) => {
    if (id === theme) return;
    const r = await emit('host:themeSet', { theme: id });
    setMsg(r.ok ? { ok: true, text: `已切換為 ${THEMES.find(t => t.id === id)!.label}` } : { ok: false, text: `切換失敗:${r.error}` });
  };
  return (
    <section className="themes">
      <h2>🎨 主題佈景</h2>
      <div className="mut">點一下立即套用到所有大螢幕,不用按儲存。選擇存在 data/theme.json。</div>
      <div className="tgrid">
        {THEMES.map(t => (
          <button key={t.id} type="button" className={'tcard t-' + t.id + (t.id === theme ? ' on' : '')} aria-pressed={t.id === theme} onClick={() => void pick(t.id)}>
            <b>{t.label}</b>
            <span className="mut">{t.hint}</span>
            {t.id === theme && <span className="tag">使用中</span>}
          </button>
        ))}
      </div>
      {msg && <div className={msg.ok ? 'ok' : 'err'}>{msg.text}</div>}
    </section>
  );
}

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
        <nav aria-label="測試工具">
          <a href="/test.html" target="_blank" rel="noopener">開啟遊戲測試台 ↗</a>
          <a href="/pawns.html" target="_blank" rel="noopener">開啟人物模型測試台 ↗</a>
        </nav>
      </header>
      <ThemeSection />
      <RosterSection />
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
