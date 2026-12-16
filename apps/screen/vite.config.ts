import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// shown top right on the main screen. Docker builds have no .git, so they get it as a build arg
const version = () => {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  try { return execSync('git log -1 --format=%cd-%h --date=format:%Y.%m.%d', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'dev'; }
};
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version()) },
  plugins: [react()],
  build: { rollupOptions: { input: { main: 'index.html', test: 'test.html', settings: 'settings.html', pawns: 'pawns.html' } } },
  server: { port: 5173, proxy: { '/socket.io': { target: 'http://localhost:8080', ws: true }, '/api': 'http://localhost:8080', '/avatars': 'http://localhost:8080', '/textures': 'http://localhost:8080', '/models': 'http://localhost:8080', '/brand': 'http://localhost:8080', '/news': 'http://localhost:8080', '/cards': 'http://localhost:8080', '/sfx': 'http://localhost:8080' } },
});
