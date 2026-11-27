import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  build: { rollupOptions: { input: { main: 'index.html', test: 'test.html' } } },
  server: { port: 5173, proxy: { '/socket.io': { target: 'http://localhost:3000', ws: true }, '/api': 'http://localhost:3000', '/avatars': 'http://localhost:3000', '/textures': 'http://localhost:3000', '/models': 'http://localhost:3000', '/brand': 'http://localhost:3000', '/news': 'http://localhost:3000' } },
});
