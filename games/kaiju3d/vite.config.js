import { defineConfig } from 'vite';
// base './' so the built page works from any folder (the phone artifact too)
export default defineConfig({
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 },
  server: { host: true },
});
