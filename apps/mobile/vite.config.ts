import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  base: '/m/',
  plugins: [react()],
  server: { port: 5174, proxy: { '/socket.io': { target: 'http://localhost:8080', ws: true }, '/api': 'http://localhost:8080', '/avatars': 'http://localhost:8080', '/brand': 'http://localhost:8080' } },
});
