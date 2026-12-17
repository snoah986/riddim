// Phone app build: one self-contained file at backend/static/mobile.html, so
// Flask keeps serving /mobile, /remote and /party (and the published site
// keeps serving /) with no backend change. Everything is inlined: JS, CSS and
// the Latin subset of Inter. jsQR.js, the service worker, the manifest and the
// icons beside it are left untouched (emptyOutDir: false).
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [svelte(), viteSingleFile({ removeViteModuleLoader: true })],
  base: './',
  publicDir: false,
  clearScreen: false,
  build: {
    target: 'es2020',
    outDir: 'backend/static',
    emptyOutDir: false,
    copyPublicDir: false,
    reportCompressedSize: false,
    rollupOptions: { input: 'mobile.html' },
  },
});
