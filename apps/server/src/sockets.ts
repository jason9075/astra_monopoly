import type { Server, Socket } from 'socket.io';
import { cleanRoster, isGaryStrategy, isThemeId, nextRoller } from '@astra/shared';
import type { Action, Config, PlayerConfig } from '@astra/shared';
import { AutoPlay } from './autoplay.js';
import type { Game } from './game.js';
import type { SettingsPatch, SettingsStore } from './settings.js';
import type { RosterStore } from './roster.js';
import type { ThemeStore } from './theme.js';

type Ack = (res: { ok: boolean; error?: string; [k: string]: any }) => void;

/**
 * Socket handlers. `bossPin`: when set, logging in as the boss (first time, or from a new device
 * without its token) must also send it as `pin`.
 */
export function attachSockets(io: Server, game: Game, cfg: Config, settings: SettingsStore, roster: RosterStore, theme: ThemeStore, bossPin?: string) {
  const auto = new AutoPlay(game, cfg, st => io.emit('test:autoState', st));
  // host switch: stand in for anyone whose phone isn't connected (off by default, not persisted)
  const proxy = new AutoPlay(game, cfg, st => io.emit('host:proxyState', { on: st.on, last: st.last }), 'offline');
  const viewerOf = (s: Socket): string | null => s.data.viewer ?? null;
  const isHost = (s: Socket) => s.data.host === true;

  // own keys only: '__proto__' as an id would otherwise hand out Object.prototype as a "player"
  const playerOf = (id: unknown) => typeof id === 'string' && Object.hasOwn(game.state.players, id) ? game.state.players[id] : undefined;

  io.on('connection', (sock: Socket) => {
    // Anyone can send anything: a malformed message must not take the whole game down.
    const listen = (ev: string, fn: (msg: any, ack?: Ack) => void) =>
      sock.on(ev, (msg: unknown, ack: unknown) => {
        try { fn(msg, typeof ack === 'function' ? ack as Ack : undefined); }
        catch (e) { console.warn(`[socket] ${ev} failed:`, e instanceof Error ? e.message : e); }
      });
    // --- identity ---
    // The main screen *is* the host console: entering it takes the host PIN once. The test page
    // (and the screen embedded in it) joins with `test` and skips the PIN on purpose: it is a
    // dev tool that can already reset the game, so gating it buys nothing.
    listen('screen:join', (msg: { pin?: string; test?: boolean } | undefined, ack?: Ack) => {
      if (!msg?.test && msg?.pin !== cfg.game.hostPin) return ack?.({ ok: false, error: 'bad pin' });
      sock.data.viewer = 'screen';
      sock.data.host = true;
      sock.emit('state:sync', game.snapshot('screen'));
      ack?.({ ok: true });
    });

    listen('player:join', (msg: { playerId?: string; token?: string; pin?: string }, ack?: Ack) => {
      const pid = msg?.playerId;
      const p = playerOf(pid);
      // celebrity characters are AI-only: nobody logs in as one
      if (!pid || !p || p.role === 'family') return ack?.({ ok: false, error: 'unknown player' });
      const known = game.tokens[pid];
      const tokenOk = !!msg.token && msg.token === known;
      if (known && !tokenOk && p.connected) return ack?.({ ok: false, error: 'taken' });
      if (p.role === 'boss' && bossPin && !tokenOk && String(msg.pin ?? '').trim() !== bossPin) {
        return ack?.({ ok: false, error: msg.pin ? 'bad boss pin' : 'boss pin required' });
      }
      // someone else's reconnect isn't possible without the token once claimed & still connected
      const token = tokenOk ? known : game.issueToken(pid);
      sock.data.viewer = pid; sock.data.playerId = pid;
      sock.join(`p:${pid}`);
      game.dispatch({ type: 'conn', playerId: pid, connected: true });
      ack?.({ ok: true, token, playerId: pid });
      sock.emit('state:sync', game.snapshot(pid));
    });

    // reconnect by token alone (phone woke up, page reloaded)
    listen('player:resume', (msg: { token?: string }, ack?: Ack) => {
      const hit = Object.entries(game.tokens).find(([, t]) => t === msg?.token);
      // a token from an older save may belong to a celebrity character someone used to play
      if (!hit || game.state.players[hit[0]]?.role === 'family') return ack?.({ ok: false, error: 'bad token' });
      const pid = hit[0];
      sock.data.viewer = pid; sock.data.playerId = pid; sock.join(`p:${pid}`);
      game.dispatch({ type: 'conn', playerId: pid, connected: true });
      ack?.({ ok: true, playerId: pid });
      sock.emit('state:sync', game.snapshot(pid));
    });

    listen('disconnect', () => {
      const pid = sock.data.playerId as string | undefined;
      if (!pid) return;
      // only mark disconnected if no other socket for this player remains
      const still = io.sockets.adapter.rooms.get(`p:${pid}`)?.size ?? 0;
      if (still === 0) game.dispatch({ type: 'conn', playerId: pid, connected: false });
    });

    // --- test page: act as any player without a token, reset the game, autoplay (unprotected) ---
    listen('test:join', (msg: { playerId?: string }, ack?: Ack) => {
      const pid = msg?.playerId;
      const p = playerOf(pid);
      if (!pid || !p || p.role === 'family') return ack?.({ ok: false, error: 'unknown player' });
      sock.data.viewer = pid; sock.data.playerId = pid; sock.join(`p:${pid}`);
      game.dispatch({ type: 'conn', playerId: pid, connected: true });
      ack?.({ ok: true, playerId: pid });
      sock.emit('state:sync', game.snapshot(pid));
    });
    listen('test:reset', (_: unknown, ack?: Ack) => { auto.stop(); game.reset(); ack?.({ ok: true }); });
    // bots play every phone (rolls, land, stocks, minigames) and Gary (trades, gifts, bombs)
    // `gary`: scripted boss style; `self`: a staff member the tester plays by hand (the bot skips them)
    listen('test:auto', (msg: { on?: boolean; fast?: boolean; days?: number; gary?: unknown; self?: unknown }, ack?: Ack) => {
      if (msg?.on) {
        const gary = isGaryStrategy(msg.gary) ? msg.gary : 'random';
        const self = playerOf(msg.self)?.role === 'staff' ? msg.self as string : null;
        auto.start({ fast: !!msg.fast, days: Number(msg.days) || 0, gary, self });
      } else auto.stop();
      ack?.({ ok: true, ...auto.status() });
    });
    sock.emit('test:autoState', auto.status());

    sock.emit('host:proxyState', { on: proxy.status().on, last: proxy.status().last });
    // world theme: every client gets it on connect and whenever the host changes it
    sock.emit('theme', theme.theme);

    // --- host (PIN protected) ---
    listen('host:auth', (msg: { pin?: string }, ack?: Ack) => {
      if (msg?.pin === cfg.game.hostPin) { sock.data.host = true; ack?.({ ok: true }); }
      else ack?.({ ok: false, error: 'bad pin' });
    });
    // settings page: read every tunable, or apply a patch (path → number, null = back to config/game.json)
    listen('host:settings', (_: unknown, ack?: Ack) => {
      if (!isHost(sock)) return ack?.({ ok: false, error: 'host only' });
      ack?.({ ok: true, settings: settings.view() });
    });
    listen('host:settingsSet', (msg: { patch?: SettingsPatch }, ack?: Ack) => {
      if (!isHost(sock)) return ack?.({ ok: false, error: 'host only' });
      if (!msg?.patch || typeof msg.patch !== 'object') return ack?.({ ok: false, error: 'bad request' });
      const err = settings.apply(msg.patch);
      if (err) return ack?.({ ok: false, error: err });
      console.log('[settings] updated', msg.patch);
      game.applyLobbySettings();
      ack?.({ ok: true, settings: settings.view() });
    });
    // settings page: player list (names + pawn model). The running game must accept it first
    // (someone already on a team can't be removed mid-game), then it is persisted.
    const rosterView = () => ({ players: roster.players, base: roster.base, models: roster.models, characters: cfg.characters ?? [] });
    listen('host:roster', (_: unknown, ack?: Ack) => {
      if (!isHost(sock)) return ack?.({ ok: false, error: 'host only' });
      ack?.({ ok: true, ...rosterView() });
    });
    listen('host:rosterSet', (msg: { players?: unknown }, ack?: Ack) => {
      if (!isHost(sock)) return ack?.({ ok: false, error: 'host only' });
      const bad = roster.check(msg?.players);
      if (bad) return ack?.({ ok: false, error: bad });
      const players = cleanRoster(msg.players as PlayerConfig[]);
      const err = game.dispatch({ type: 'host:roster', players });
      if (err) return ack?.({ ok: false, error: err });
      roster.save(players);
      console.log(`[roster] updated: ${players.map(p => p.id).join(', ')}`);
      ack?.({ ok: true, ...rosterView() });
    });
    listen('host:themeSet', (msg: { theme?: unknown }, ack?: Ack) => {
      if (!isHost(sock)) return ack?.({ ok: false, error: 'host only' });
      if (!isThemeId(msg?.theme)) return ack?.({ ok: false, error: 'unknown theme' });
      theme.set(msg.theme);
      console.log(`[theme] ${msg.theme}`);
      io.emit('theme', msg.theme);
      ack?.({ ok: true, theme: msg.theme });
    });
    const hostAction = (ev: string, build: (msg: any) => Action | null) =>
      listen(ev, (msg: any, ack?: Ack) => {
        if (!isHost(sock)) return ack?.({ ok: false, error: 'host only' });
        if (ev === 'host:restore') return ack?.({ ok: game.restoreFromDisk() });
        if (ev === 'host:restart') { auto.stop(); game.reset(); return ack?.({ ok: true }); }
        const a = build(msg); if (!a) return ack?.({ ok: false, error: 'bad request' });
        const err = game.dispatch(a);
        ack?.(err ? { ok: false, error: err } : { ok: true });
      });
    listen('host:proxy', (msg: { on?: boolean }, ack?: Ack) => {
      if (!isHost(sock)) return ack?.({ ok: false, error: 'host only' });
      if (msg?.on) proxy.start({ fast: false, days: 0 }); else proxy.stop();
      console.log(`[proxy] offline stand-in ${msg?.on ? 'on' : 'off'}`);
      ack?.({ ok: true, on: proxy.status().on });
    });
    hostAction('host:start', () => ({ type: 'host:start' }));
    hostAction('host:drawTeams', () => ({ type: 'host:drawTeams' }));
    hostAction('host:setTeams', (m: { teams?: { id: string; members: string[] }[] }) =>
      Array.isArray(m?.teams) ? { type: 'host:setTeams', teams: m.teams.map(t => ({ id: String(t.id), members: (t.members ?? []).map(String) })) } : null);
    hostAction('host:assign', (m: { playerId?: string; teamId?: string }) =>
      m?.playerId && m?.teamId && playerOf(m.playerId) ? { type: 'host:assign', playerId: m.playerId, teamId: m.teamId } : null);
    hostAction('host:miniStart', () => ({ type: 'host:miniStart' }));
    hostAction('host:miniAward', (m: { prizes?: Record<string, number> }) =>
      m?.prizes && typeof m.prizes === 'object' ? { type: 'host:miniAward', prizes: m.prizes } : null);
    hostAction('host:cardReveal', () => ({ type: 'card:reveal' }));
    hostAction('host:cardClose', () => ({ type: 'host:cardClose' }));
    hostAction('host:newsClose', () => ({ type: 'host:newsClose' }));
    hostAction('host:buy', () => ({ type: 'host:buy' }));
    hostAction('host:pass', () => ({ type: 'host:pass' }));
    hostAction('host:upgrade', () => ({ type: 'host:upgrade' }));
    hostAction('host:pause', () => ({ type: 'host:pause' }));
    hostAction('host:resume', () => ({ type: 'host:resume' }));
    hostAction('host:settle', () => ({ type: 'host:settle' }));
    // roll on behalf of whoever's turn it is (e.g. they haven't joined or forgot)
    hostAction('host:roll', () => {
      const s = game.state;
      const team = s.teams[s.currentTeam];
      const who = team && nextRoller(s, team.id);
      return who ? { type: 'turn:roll', playerId: who.id, step: s.step } : null;
    });
    hostAction('host:restore', () => null);
    hostAction('host:restart', () => null); // new game back to the lobby (old save archived)

    // --- player actions: identity always comes from the socket, never from the payload ---
    const playerAction = (ev: string, build: (pid: string, msg: any) => Action) =>
      listen(ev, (msg: any, ack?: Ack) => {
        const pid = viewerOf(sock);
        if (!pid || pid === 'screen') return ack?.({ ok: false, error: 'not joined' });
        const err = game.dispatch(build(pid, msg ?? {}));
        ack?.(err ? { ok: false, error: err } : { ok: true });
      });
    playerAction('turn:roll', (playerId, m) => ({ type: 'turn:roll', playerId, step: Number(m.step) }));
    playerAction('card:reveal', playerId => ({ type: 'card:reveal', playerId })); // the roller flips their own card
    playerAction('land:buy', (playerId, m) => ({ type: 'land:buy', playerId, step: Number(m.step), ...(m.buyerId ? { buyerId: String(m.buyerId) } : {}) }));
    playerAction('land:pass', (playerId, m) => ({ type: 'land:pass', playerId, step: Number(m.step) }));
    playerAction('land:upgrade', (playerId, m) => ({ type: 'land:upgrade', playerId, step: Number(m.step) }));
    playerAction('stock:trade', (playerId, m) => ({ type: 'stock:trade', playerId, sector: m.sector, qty: Math.trunc(Number(m.qty)) }));
    playerAction('mg:input', (playerId, m) => ({ type: 'mg:input', playerId, data: m }));
    playerAction('boss:open', (playerId, m) => ({ type: 'boss:open', playerId, sector: m.sector, side: m.side, amount: Number(m.amount) }));
    playerAction('boss:close', (playerId, m) => ({ type: 'boss:close', playerId, sector: m.sector, fraction: Number(m.fraction) }));
    playerAction('boss:gift', (playerId, m) => ({ type: 'boss:gift', playerId, to: String(m.to), amount: Number(m.amount) }));
    playerAction('boss:bomb', (playerId, m) => ({ type: 'boss:bomb', playerId, x: Number(m.x) }));
  });
}
