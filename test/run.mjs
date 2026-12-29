// node test/run.mjs <games> <firstSeed> [diff] : CPU v CPU season for balance numbers.
import { Game } from '../src/sim/sim.js';
const [n = 6, s0 = 1, diff = 1] = process.argv.slice(2).map(Number), A = {}, add = (k, v = 1) => A[k] = (A[k] || 0) + v; const T0 = Date.now(); let ticks = 0;
for (let i = 0; i < n; i++) {
  const g = new Game({ seed: s0 * 1000 + i, diff, teams: [i % 8, (i * 3 + 1) % 8] }); let last = 0, ph = '', stuck = 0, pre;
  while (g.phase !== 'over') {
    g.step(); ticks++; if (g.phase !== ph) { if (g.phase === 'live' && g.live.kind === 'scrim' && !g.conv) { pre = { los: g.los, off: g.off, play: g.play, def: g.def }; } if (g.phase === 'dead' && pre) { const L = g.live, c = byCat(g, pre), y = L.thrown && !L.caught ? 0 : L.turnover ? 0 : (clampz(g) - pre.los) * (pre.off ? -1 : 1); add('n_' + c); add('y_' + c, y); add('T', L.t); add('Tn'); add('p_' + pre.play); add('py_' + pre.play, y); if (y > 20) add('explosive'); pre = null; } ph = g.phase; stuck = 0; } else if (++stuck > 60 * 60) { console.log('STUCK', i, ph, g.live, g.ball, g.kick); process.exit(1); }
    for (const e of g.ev) if (e.id > last) { last = e.id; add('ev_' + e.t); if (e.t === 'tackle' && e.sack) add('sack'); if (e.t === 'score') add('pts' + e.pts); if (e.t === 'dead') add('why_' + e.why); }
    for (const p of g.p) if (!Number.isFinite(p.x + p.z + p.face + p.vx)) { console.log('NaN', p, ph); process.exit(1); }
    if (g.tick > 60 * 60 * 60) { console.log('too long'); break; }
  }
  add('min', g.t / 60); add('pts', g.score[0] + g.score[1]); add('margin', Math.abs(g.score[0] - g.score[1])); add('w' + g.winner); g.stats.forEach(s => { for (const k in s) add('s_' + k, s[k]); });
}
function byCat(g, p) { const L = g.live; return L.thrown ? 'pass' : L.scramble ? 'scramble' : L.ran ? 'run' : 'sackish'; } function clampz(g) { return g.car >= 0 ? g.p[g.car].z : g.ball.z; }
const r = x => +(x).toFixed(2); if (process.argv.includes('--json')) console.log(JSON.stringify({ n, ...A })); else {
  console.log(`games ${n} ms/game ${r((Date.now() - T0) / n)} us/tick ${r((Date.now() - T0) * 1000 / ticks)}`);
  console.log(`minutes ${r(A.min / n)} pts/game ${r(A.pts / n)} margin ${r(A.margin / n)} wins ${A.w0 || 0}-${A.w1 || 0}-${A['w-1'] || 0}`);
  console.log(`comp% ${r(100 * A.s_comp / A.s_att)} att/g ${r(A.s_att / n)} YPA ${r(A.s_pass / A.s_att)} INT% ${r(100 * (A.ev_int || 0) / A.s_att)} sack% ${r(100 * (A.sack || 0) / (A.s_att + (A.sack || 0)))} YPC ${r(A.s_rush / A.s_car)} car/g ${r(A.s_car / n)} fum/g ${r((A.ev_fumble || 0) / n)} brk/g ${r((A.ev_broke || 0) / n)} tip/g ${r((A.ev_tip || 0) / n)} explosive/g ${r((A.explosive || 0) / n)}`);
  console.log(`avg play s ${r(A.T / A.Tn)} td/g ${r((A.ev_td || 0) / n)} fg ${A.pts3 || 0} xp ${A.pts1 || 0} 2pt+saf ${A.pts2 || 0}`);
  console.log('plays', Object.keys(A).filter(k => k.startsWith('p_')).map(k => k.slice(2) + ':' + A[k] + '/' + r(A['py_' + k.slice(2)] / A[k])).join(' ')); console.log(Object.keys(A).filter(k => k.startsWith('why')).map(k => k.slice(4) + ':' + A[k]).join(' ')); }
