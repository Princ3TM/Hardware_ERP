import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
// @ts-ignore plain JavaScript
import { textsBabel, textsList } from './texts-plugin.mjs';

// Two builds. With the Supabase settings in .env it is the real system. Without them it is the practice company, which carries its own database.
export default defineConfig(({ mode }) => {
  const real = !!loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL;
  const lite = path.resolve('node_modules/@electric-sql/pglite/dist');
  const parts: Record<string, string> = { 'pg/pglite.wasm': 'pglite.wasm', 'pg/initdb.wasm': 'initdb.wasm', 'pg/pglite-data.wasm': 'pglite.data' };
  const practice: Plugin = {
    name: 'practice', enforce: 'pre',
    resolveId(id, from) { if (real && id === './practice' && from?.endsWith('db.ts')) return '\0none'; },
    load(id) { if (id === '\0none') return 'export {}'; },
    configureServer(s) { s.middlewares.use((q, r, n) => { const k = Object.keys(parts).find((x) => q.url?.split('?')[0].endsWith('/' + x)); if (!k) return n(); r.setHeader('Content-Type', 'application/wasm'); fs.createReadStream(path.join(lite, parts[k])).pipe(r); }); },
    generateBundle(_, b) { if (real) return; for (const k of Object.keys(b)) if (/pglite|initdb/.test(k) && /\.(wasm|data)$/.test(k)) delete b[k]; for (const [k, f] of Object.entries(parts)) this.emitFile({ type: 'asset', fileName: k, source: fs.readFileSync(path.join(lite, f)) }); },
  };
  // reading photos works without any outside service: the reader and its English words ship with BuildForge
  const ocr: Record<string, string> = { 'ocr/worker.min.js': 'tesseract.js/dist/worker.min.js', 'ocr/tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js', 'ocr/tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'ocr/tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'ocr/eng.wasm': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz' };
  // the reader names a language by its data instead of its code when the words are handed to it (tesseract.js 7). Put that right here, and stop the build if it ever changes
  const part = (f: string) => { const b = fs.readFileSync(path.resolve('node_modules', f)); if (!f.endsWith('worker.min.js')) return b; const t = b.toString(); const fixed = t.replace(/\.data(\}*\)*\.join\("\+"\))/, '.code$1'); if (fixed === t) throw new Error('The photo reader changed. Check vite.config.ts'); return fixed; };
  const reader: Plugin = {
    name: 'photo-reader', configureServer(s) { s.middlewares.use((q, r, n) => { const k = Object.keys(ocr).find((x) => q.url?.split('?')[0].endsWith('/' + x)); if (!k) return n(); r.setHeader('Content-Type', k.endsWith('.js') ? 'text/javascript' : 'application/wasm'); r.end(part(ocr[k])); }); },
    generateBundle() { for (const [k, f] of Object.entries(ocr)) this.emitFile({ type: 'asset', fileName: k, source: part(f) }); },
  };
  const stamp: Plugin = { name: 'offline-list', generateBundle: { order: 'post', handler(_, b) { const list = Object.keys(b).filter((f) => /\.(js|css|html|woff2|mjs)$/.test(f) && !/tesseract|pdf|ocr/.test(f)); this.emitFile({ type: 'asset', fileName: 'sw.js', source: fs.readFileSync('scripts/sw.js', 'utf8').replace('__FILES__', JSON.stringify(list)).replace('__BUILD__', Date.now().toString(36)) }); } } };
  return {
    base: './',
    plugins: [practice, react({ babel: (id: string) => (/src\/(App|components\/|screens\/).*\.?tsx$/.test(id) ? { plugins: [[textsBabel, { from: path.resolve('src/lib/text.ts') }]] } : {}) }), textsList(), reader, ...(real ? [stamp] : [])],
    optimizeDeps: { exclude: ['@electric-sql/pglite'] },
    build: { outDir: real ? 'dist' : 'dist-practice', target: 'es2022', chunkSizeWarningLimit: 2000 },
    server: { port: 5173, host: 'localhost' },
  };
});
