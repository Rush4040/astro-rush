import { Game } from '../src/sim/sim.js';
const [play, def, seed = 1, every = 20] = process.argv.slice(2);
const g = new Game({ seed: +seed, practice: true, humans: [], teams: [0, 1] }); g.calls = [play, def];
let k = 0, last = 0; const f = v => v.toFixed(1).padStart(5);
while (g.phase !== 'dead' && k++ < 3000) { if (g.phase === 'call') { g.calls = [play, def]; } const was = g.phase; g.step(); for (const e of g.ev) if (e.id > last) { last = e.id; if (g.phase === 'live' || g.phase === 'dead') console.log('   ev', e.t, e.pid ?? '', e.why ?? ''); } if ((g.phase === 'live' || g.phase === 'set' && was === 'call') && k % every === 0 || g.phase !== was) { console.log(g.phase, 't' + g.live.t.toFixed(2), 'car', g.car, 'ball', g.ball.m, f(g.ball.x), f(g.ball.z - g.los), f(g.ball.y)); console.log('  O ' + g.p.slice(0, 7).map(p => `${f(p.x)},${f(p.z - g.los)}${p.eng >= 0 ? 'e' + p.eng : p.act ? 'a' + p.act : ''}`).join(' |')); console.log('  D ' + g.p.slice(7).map(p => `${f(p.x)},${f(p.z - g.los)}${p.eng >= 0 ? 'e' + p.eng : p.act ? 'a' + p.act : ''}`).join(' |')); } }
console.log(g.note, g.why);
