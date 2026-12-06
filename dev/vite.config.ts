import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// Local preview without Reddit: `npm run local`, then open /dev/game.html or /dev/splash.html (?day=2026-12-05)
export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  publicDir: 'public',
  plugins: [react(), tailwind()],
  resolve: { alias: { '@devvit/web/client': fileURLToPath(new URL('./mock-client.ts', import.meta.url)) } },
  server: { port: 5199, strictPort: true },
});
