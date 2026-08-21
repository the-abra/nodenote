import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  cacheDir: '/node_modules/.vite',

  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    watch: {
      usePolling: true,
    },
    fs: {
      allow: ['..', '/node_modules', '.'],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  }
});


