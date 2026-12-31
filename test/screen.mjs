// How one pass play does against every defence. usage: node test/screen.mjs [play] [n]
import { Game } from '../src/sim/sim.js'; import { DEFENSE } from '../src/sim/playbook.js';
const [play = 'screen', n = 40] = process.argv.slice(2); const all = [];
for (const D of DEFENSE) { const R = { n: 0, c: 0, y: 0, air: 0, yac: 0, sack: 0, away: 0, other: 0, int: 0, t: 0, big: 0, los: 0 };
  for (let i = 0; i < +n; i++) for (const flip of [1, -1]) { const g = new Game({ seed: i * 77 + 5, practice: true, humans: [], teams: [0, 1] }); let k = 0, got = null, who = -1, los = 0;
    while (g.phase !== 'dead' && k++ < 3000) { if (g.phase === 'call') g.calls = [play, D.id]; if (g.phase === 'set' && g.flip !== flip) { g.flip = flip; g.lineUp?.(); g.flip = flip; } if (g.phase === 'live') los = g.los; g.step(); if (!got && g.live.caught && g.car >= 0) { got = { z: g.p[g.car].z, t: g.live.t }; who = g.car; } }
    const e = g.car >= 0 ? g.p[g.car].z : los; R.n++; if (/SACK/.test(g.why)) { R.sack++; R.y += e - los; } else if (who >= 7) R.int++; else if (got) { R.c++; R.air += got.z - los; R.yac += e - got.z; R.y += e - los; R.t += got.t; if (e - los < 1) R.los++; if (e - los > 15) R.big++; if (who !== 1) R.other++; } }
  all.push(R); console.log(D.id.padEnd(9), `gain ${(R.y / R.n).toFixed(1)}  caught ${(100 * R.c / R.n).toFixed(0)}% (not the back ${R.other})  at ${(R.air / R.c).toFixed(1)} after ${(R.t / R.c).toFixed(2)}s, then ${(R.yac / R.c).toFixed(1)}  sacks ${R.sack} picks ${R.int} stuffed ${R.los} 15+ ${R.big}`); }
console.log('ALL gain', (all.reduce((a, r) => a + r.y, 0) / all.reduce((a, r) => a + r.n, 0)).toFixed(2));
