import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const STATIC_PUBLIC = [
  'manifest.json',
  'orbit.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png'
];

function offlineShell() {
  return {
    name: 'nodenote-offline',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      // Remove bare `crossorigin` (anonymous, strips cookies on InfinityFree __test) from same-origin
      // module/style tags while preserving `crossorigin="use-credentials"` on manifest.json.
      return html.replace(/(<(?:script|link)\b[^>]*?)\s+crossorigin(?=[\s>])/gi, '$1');
    },
    generateBundle(_, bundle) {
      const worker = readFileSync(new URL('./src/service-worker.js', import.meta.url), 'utf8');
      // Heavy streamed video and legacy 8K JPEG stay outside the shell; optimized Milky Way WebP IS cached.
      const files = [...Object.keys(bundle), ...STATIC_PUBLIC].sort();
      const hash = createHash('sha256')
        .update(JSON.stringify(files))
        .update(worker)
        .update(bundle['index.html'].source);
      for (const file of STATIC_PUBLIC) hash.update(readFileSync(`public/${file}`));
      const revision = hash.digest('hex').slice(0, 16);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const REVISION = '${revision}';\nconst FILES = ${JSON.stringify(files)};\n${worker}`
      });
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [offlineShell()],
  optimizeDeps: { include: ['markdown-it'] },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    watch: { usePolling: true },
    fs: { allow: ['..', '/node_modules', '.'] }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/')) return 'three';
        }
      }
    }
  }
});
