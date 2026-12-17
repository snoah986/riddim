import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const backend = `http://127.0.0.1:${process.env.YTM_BACKEND_PORT || 5178}`;
// changeOrigin stays false: the backend only grants the full desktop API when
// the Host header is a loopback name (localhost/127.0.0.1), which it is here.
const proxy = { target: backend, changeOrigin: false, ws: false };

export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: Number(process.env.YTM_VITE_PORT || 5193),
    strictPort: true,
    // /mobile.html is the phone app in dev; its helpers (QR reader, service
    // worker, manifest, icon) come from the backend like in production.
    proxy: {
      '/api': proxy, '/media': proxy, '/party': proxy,
      '/jsQR.js': proxy, '/mobile-sw.js': proxy, '/mobile-manifest.webmanifest': proxy, '/mobile-icon.svg': proxy,
    },
  },
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
});
