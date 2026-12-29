import { build, context } from 'esbuild';
import { cpSync, mkdirSync, rmSync, statSync } from 'node:fs';
const serve = process.argv.includes('--serve'), out = 'dist';
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); cpSync('public', out, { recursive: true }); for (const f of ['index.html', 'style.css']) cpSync(f, `${out}/${f}`);
const o = { entryPoints: ['src/main.js'], bundle: true, format: 'esm', target: 'es2022', outfile: `${out}/game.js`, minify: !serve, sourcemap: serve ? 'inline' : false, legalComments: 'none' };
if (serve) { const c = await context(o); await c.watch(); const s = await c.serve({ servedir: out, port: +(process.env.PORT || 4190), host: '127.0.0.1' }); console.log('http://localhost:' + s.port); } else { await build(o); console.log('built', (statSync(o.outfile).size / 1024).toFixed(0) + ' KB'); }
