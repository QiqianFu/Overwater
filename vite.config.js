import { defineConfig } from 'vite';
export default defineConfig({
  cacheDir: '.vite',
  server: { host: '127.0.0.1' },
  optimizeDeps: { entries: ['index.html', 'spike.html'] },
  worker: { format: 'es' },
  build: { target: 'es2023', rolldownOptions: { input: ['index.html', 'spike.html'] } },
});
