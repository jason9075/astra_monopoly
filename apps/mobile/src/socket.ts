import { io } from 'socket.io-client';
import { useEffect, useState } from 'react';
import type { GameState } from '@astra/shared';

export const socket = io({ transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 500, reconnectionDelayMax: 3000 });
const TOKEN_KEY = 'astra.token';
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t: string | null) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };

export const send = (ev: string, msg: any = {}) =>
  new Promise<{ ok: boolean; error?: string }>(res => socket.timeout(5000).emit(ev, msg, (err: any, r: any) => res(err ? { ok: false, error: 'timeout' } : r)));

export const asPlayer = new URLSearchParams(location.search).get('as'); // test mode: impersonate

export interface Me { playerId: string | null; connected: boolean }
export function useGame() {
  const [state, setState] = useState<GameState | null>(null);
  const [me, setMe] = useState<Me>({ playerId: null, connected: false });
  const [fxLast, setFx] = useState<any[]>([]);
  useEffect(() => {
    const resume = () => {
      setMe(m => ({ ...m, connected: true }));
      if (asPlayer) { socket.emit('test:join', { playerId: asPlayer }, (r: any) => r?.ok && setMe({ playerId: asPlayer, connected: true })); return; }
      const t = getToken();
      if (t) socket.emit('player:resume', { token: t }, (r: any) => {
        if (r?.ok) setMe({ playerId: r.playerId, connected: true }); else setToken(null);
      });
    };
    socket.on('connect', resume);
    socket.on('disconnect', () => setMe(m => ({ ...m, connected: false })));
    socket.on('state:sync', setState);
    socket.on('fx', setFx);
    if (socket.connected) resume();
    return () => { socket.off('connect', resume); socket.off('state:sync', setState); socket.off('fx', setFx); };
  }, []);
  return { state, me, setMe, fxLast };
}
