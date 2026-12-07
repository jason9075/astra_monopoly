import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  build: { rollupOptions: { input: { main: 'index.html', test: 'test.html', settings: 'settings.html', pawns: 'pawns.html' } } },
  server: { port: 5173, proxy: { '/socket.io': { target: 'http://localhost:8080', ws: true }, '/api': 'http://localhost:8080', '/avatars': 'http://localhost:8080', '/textures': 'http://localhost:8080', '/models': 'http://localhost:8080', '/brand': 'http://localhost:8080', '/news': 'http://localhost:8080', '/cards': 'http://localhost:8080', '/sfx': 'http://localhost:8080' } },
});
