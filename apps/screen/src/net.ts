import { io } from 'socket.io-client';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_THEME, type Config, type Fx, type GameState, type ThemeId } from '@astra/shared';

export const socket = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
export const send = (ev: string, msg: any = {}) =>
  new Promise<{ ok: boolean; error?: string }>(res => socket.timeout(5000).emit(ev, msg, (e: any, r: any) => res(e ? { ok: false, error: 'timeout' } : r)));

export interface TimedFx extends Fx { t0: number }

/** Server's offline stand-in (host switch): on/off and its latest move, pushed on connect and on change. */
export function useProxy() {
  const [st, setSt] = useState<{ on: boolean; last: string }>({ on: false, last: '' });
  useEffect(() => {
    socket.on('host:proxyState', setSt);
    return () => { socket.off('host:proxyState', setSt); };
  }, []);
  const toggle = () => send('host:proxy', { on: !st.on });
  return { ...st, toggle };
}
/** World theme picked on the settings page; the server pushes it on connect and on every change. */
let lastTheme: ThemeId = DEFAULT_THEME;
socket.on('theme', (t: ThemeId) => { lastTheme = t; });
export function useTheme(): ThemeId {
  const [theme, setTheme] = useState<ThemeId>(lastTheme);
  useEffect(() => {
    setTheme(lastTheme);
    socket.on('theme', setTheme);
    return () => { socket.off('theme', setTheme); };
  }, []);
  return theme;
}
const PIN_KEY = 'astra.hostPin';
const loadPin = () => { try { return localStorage.getItem(PIN_KEY) ?? ''; } catch { return ''; } };
const savePin = (p: string) => { try { localStorage.setItem(PIN_KEY, p); } catch { /* private mode: ask again next time */ } };
/** True on /test.html and on the screen it embeds (`/?test`): these join as host without the PIN. */
export const isTestView = location.pathname.endsWith('/test.html') || new URLSearchParams(location.search).has('test');
export function useScreen() {
  const [state, setState] = useState<GameState | null>(null);
  const [fx, setFx] = useState<TimedFx[]>([]);
  const [connected, setConnected] = useState(false);
  const [cfg, setCfg] = useState<{
    board: Config['board']; players: Config['players']; publicUrl?: string; game?: Pick<Config['game'], 'drawApart'>;
  } | null>(null);
  const [hostOk, setHostOk] = useState(false);
  const [checked, setChecked] = useState(false); // first join answered (so we know whether to ask for the PIN)
  const pin = useRef<string>(loadPin());
  useEffect(() => {
    fetch('/api/config').then(r => r.json()).then(setCfg);
    // the main screen is the host console: it joins with the host PIN (remembered in this browser)
    const join = () => {
      setConnected(true);
      socket.emit('screen:join', { pin: pin.current, test: isTestView }, (r: any) => { setHostOk(!!r?.ok); setChecked(true); });
    };
    socket.on('connect', join); socket.on('disconnect', () => setConnected(false));
    socket.on('state:sync', setState);
    socket.on('fx', (list: Fx[]) => {
      const now = Date.now();
      setFx(prev => [...prev.filter(f => now - f.t0 < f.duration + 4000), ...list.map(f => ({ ...f, t0: now }))]);
    });
    if (socket.connected) join();
    return () => { socket.off('connect', join); socket.off('state:sync', setState); socket.off('fx'); };
  }, []);
  const auth = (p: string) => new Promise<boolean>(res => socket.emit('screen:join', { pin: p }, (r: any) => {
    if (r?.ok) { pin.current = p; savePin(p); setHostOk(true); }
    res(!!r?.ok);
  }));
  return { state, fx, connected, cfg, hostOk, checked, auth };
}
