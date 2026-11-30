import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { loadConfig } from './config.js';
import { Store } from './store.js';
import { Game } from './game.js';
import { attachSockets } from './sockets.js';
import { SettingsStore } from './settings.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const configDir = process.env.CONFIG_DIR ?? join(root, 'config');
const testMode = process.env.TEST_MODE === '1';
// test mode keeps its own save so it never clobbers a real event's save
const dataDir = process.env.DATA_DIR ?? join(root, testMode ? 'data-test' : 'data');
const port = Number(process.env.PORT ?? 8080);
// Public base URL for the join QR code (e.g. http://192.168.43.172:8080); unset → the screen's own origin.
const publicUrl = process.env.PUBLIC_URL?.replace(/\/+$/, '') || undefined;

const cfg = loadConfig(configDir);
const store = new Store(dataDir);
// host overrides from the settings page, applied onto cfg.game before anything reads it
const settings = new SettingsStore(join(dataDir, 'settings.json'), cfg.game);

if (process.argv.includes('--restore-s3')) {
  const ok = await store.restoreFromS3();
  console.log(ok ? '[s3] restored latest save' : '[s3] S3_BUCKET not set');
}

const app = express();
const http = createServer(app);
const io = new Server(http, { cors: { origin: '*' }, pingInterval: 5000, pingTimeout: 8000 });

const game = new Game(cfg, store, {
  broadcastState: snap => {
    for (const [, sock] of io.sockets.sockets) if (sock.data.viewer) sock.emit('state:sync', snap(sock.data.viewer));
  },
  broadcastFx: fx => io.emit('fx', fx),
});
// Gary's login check (ID card last digits); kept out of git, set in .env / the deploy environment
const bossPin = process.env.BOSS_PIN?.trim() || undefined;
if (!bossPin) console.warn('[astra] BOSS_PIN not set: anyone can log in as the boss');
attachSockets(io, game, cfg, settings, testMode, bossPin);
if (testMode) console.log('[astra] TEST MODE: no host PIN, /test.html enabled');

app.get('/healthz', (_q, r) => void r.send('ok'));
app.use('/avatars', express.static(join(configDir, 'avatars')));
app.use('/textures', express.static(join(configDir, 'textures')));
app.use('/brand', express.static(join(configDir, 'brand')));
app.use('/models', express.static(join(configDir, 'models')));
app.use('/news', express.static(join(configDir, 'news')));
app.get('/api/config', (_q, r) => void r.json({ testMode, publicUrl, board: cfg.board, cards: cfg.cards.map(c => ({ id: c.id, title: c.title })), players: cfg.players, characters: cfg.characters ?? [], game: { ...cfg.game, hostPin: undefined },
  // test page 特殊一覽: full fate cards and market news (only in test mode; the deck order stays server-side)
  ...(testMode ? { specials: { cards: cfg.cards, macro: cfg.macro ?? [] } } : {}) }));
// who's still free to pick on the phone login (claimed characters show whose family they are)
app.get('/api/characters', (_q, r) => void r.json((cfg.characters ?? []).map(ch => {
  const p = game.state.players[ch.id];
  return { ...ch, ai: p?.ai ?? true, familyOf: p?.familyOf ?? null, familyOfName: p?.familyOf ? game.state.players[p.familyOf]?.name : null };
})));
const mobileDist = join(root, 'apps/mobile/dist');
const screenDist = join(root, 'apps/screen/dist');
if (existsSync(mobileDist)) app.use('/m', express.static(mobileDist));
if (existsSync(screenDist)) app.use('/', express.static(screenDist));

game.start();
http.listen(port, () => console.log(`[astra] listening on :${port}`));
process.on('SIGTERM', () => { game.stop(); process.exit(0); });
