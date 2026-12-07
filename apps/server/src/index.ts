import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { loadConfig } from './config.js';
import { Store } from './store.js';
import { Game } from './game.js';
import { attachSockets } from './sockets.js';
import { SettingsStore } from './settings.js';
import { RosterStore, listModels } from './roster.js';
import { ThemeStore } from './theme.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const configDir = process.env.CONFIG_DIR ?? join(root, 'config');
const dataDir = process.env.DATA_DIR ?? join(root, 'data');
const port = Number(process.env.PORT ?? 8080);
// Public base URL for the join QR code (e.g. http://192.168.43.172:8080); unset → the screen's own origin.
const publicUrl = process.env.PUBLIC_URL?.replace(/\/+$/, '') || undefined;

const cfg = loadConfig(configDir);
const store = new Store(dataDir);
// host overrides from the settings page, applied onto cfg.game before anything reads it
const settings = new SettingsStore(join(dataDir, 'settings.json'), cfg.game);
// host-edited player list from the settings page; replaces cfg.players before the game is built
const roster = new RosterStore(join(dataDir, 'players.json'), cfg, listModels(configDir));
// world look picked on the settings page (spring / Christmas…)
const theme = new ThemeStore(join(dataDir, 'theme.json'));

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
attachSockets(io, game, cfg, settings, roster, theme, bossPin);

app.get('/healthz', (_q, r) => void r.send('ok'));
app.use('/avatars', express.static(join(configDir, 'avatars'), { maxAge: '1m' }));
for (const dir of ['textures', 'brand', 'models', 'news', 'cards', 'sfx']) {
  app.use('/' + dir, express.static(join(configDir, dir), { maxAge: '1h' }));
}
app.get('/api/config', (_q, r) => void r.json({ publicUrl, board: cfg.board, cards: cfg.cards.map(c => ({ id: c.id, title: c.title })), players: cfg.players, characters: cfg.characters ?? [], game: { ...cfg.game, hostPin: undefined },
  // test page 特殊一覽: full fate cards and market news (the deck order stays server-side)
  specials: { cards: cfg.cards, macro: cfg.macro ?? [] } }));
for (const [mount, dir] of [['/m', 'apps/mobile/dist'], ['/', 'apps/screen/dist']]) {
  const dist = join(root, dir);
  if (!existsSync(dist)) continue;
  const assets = join(dist, 'assets') + sep;
  app.use(mount, express.static(dist, {
    setHeaders(res, file) {
      // Vite fingerprints its assets, while entry pages keep the same URL across deploys.
      const immutable = file.startsWith(assets) && !file.endsWith('.html');
      res.setHeader('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));
}

game.start();
http.listen(port, () => console.log(`[astra] listening on :${port}`));
process.on('SIGTERM', () => { game.stop(); process.exit(0); });
