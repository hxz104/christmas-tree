import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the built site works on any static host / sub-path
  // (Cloudflare Pages, Vercel, GitHub Pages project sites, S3...).
  base: './',
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: 2048,
    chunkSizeWarningLimit: 1600,
  },
});
