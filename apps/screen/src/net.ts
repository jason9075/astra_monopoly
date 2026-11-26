import { io } from 'socket.io-client';
import { useEffect, useRef, useState } from 'react';
import type { Config, Fx, GameState } from '@astra/shared';

export const socket = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
export const send = (ev: string, msg: any = {}) =>
  new Promise<{ ok: boolean; error?: string }>(res => socket.timeout(5000).emit(ev, msg, (e: any, r: any) => res(e ? { ok: false, error: 'timeout' } : r)));

export interface TimedFx extends Fx { t0: number }
export function useScreen() {
  const [state, setState] = useState<GameState | null>(null);
  const [fx, setFx] = useState<TimedFx[]>([]);
  const [connected, setConnected] = useState(false);
  const [cfg, setCfg] = useState<{ board: Config['board']; players: Config['players']; testMode?: boolean } | null>(null);
  const [hostOk, setHostOk] = useState(false);
  const pin = useRef<string | null>(null);
  useEffect(() => {
    fetch('/api/config').then(r => r.json()).then(c => { setCfg(c); if (c.testMode) { pin.current = ''; socket.emit('host:auth', { pin: '' }, (r: any) => setHostOk(!!r?.ok)); } });
    const join = () => {
      setConnected(true);
      socket.emit('screen:join', {}, () => {});
      if (pin.current) socket.emit('host:auth', { pin: pin.current }, (r: any) => setHostOk(!!r?.ok));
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
  const auth = (p: string) => new Promise<boolean>(res => socket.emit('host:auth', { pin: p }, (r: any) => { if (r?.ok) { pin.current = p; setHostOk(true); } res(!!r?.ok); }));
  return { state, fx, connected, cfg, hostOk, auth };
}
