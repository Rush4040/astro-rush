import assert from 'node:assert/strict';
import { Game } from '../src/sim/sim.js';
import { OFFENSE, DEFENSE } from '../src/sim/playbook.js';
import { mulberry } from '../src/sim/math.js';
// Plays a whole game with people mashing buttons at random, and checks the rules every tick.
export function mash(seed, humans, o = {}) {
  const g = new Game({ seed, teams: [seed % 8, (seed + 3) % 8], qlen: 40, diff: seed % 3, humans, ...o }), r = mulberry(seed * 13 + 1), hold = humans.map(() => ({ mx: 0, mz: 0, sp: false })); let ticks = 0, inPhase = 0, last = '', prev = [0, 0]; const seen = new Set();
  while (g.phase !== 'over' && ticks < 160000) {
    ticks++; const inp = humans.map((h, i) => { if (r() < .04) { const a = r() * 6.28, k = r() < .15 ? 0 : 1; hold[i] = { mx: Math.cos(a) * k, mz: Math.sin(a) * k, sp: r() < .7 }; } return { ...hold[i], a: r() < .05 ? 1 << Math.floor(r() * 6) : 0, late: i && o.late ? o.late + r() * 6 : 0 }; });
    humans.forEach((h, i) => { if (r() < .06) { const off = h.team === g.off, L = off ? OFFENSE : DEFENSE; g.command(i, g.phase === 'call' ? { t: 'call', id: g.conv && off && r() < .7 ? 'xp' : off && g.down === 4 ? ['punt', 'fg', 'slants'][Math.floor(r() * 3)] : L[Math.floor(r() * L.length)].id, flip: r() < .5 ? -1 : 1 } : r() < .5 ? { t: 'throw', to: h.team * 7 + 1 + Math.floor(r() * 3), type: ['bullet', 'touch', 'lob'][Math.floor(r() * 3)], lx: r() * 2 - 1, lz: r() * 2 - 1 } : r() < .3 ? { t: 'throw', x: r() * 60 - 30, z: r() * 160 - 80, type: 'touch' } : r() < .1 ? { t: 'timeout' } : r() < .1 ? { t: 'audible' } : r() < .05 ? { t: 'away' } : { t: 'nonsense' }); } });
    g.step(inp); const key = g.phase + g.serial; inPhase = key === last ? inPhase + 1 : 0; last = key; seen.add(g.phase);
    assert.ok(inPhase < 60 * 62, `stuck in ${key} (seed ${seed})`);
    for (const p of g.p) { assert.ok(Number.isFinite(p.x + p.z + p.y + p.face + p.vx + p.vz + p.st), `bad number (seed ${seed}, ${key})`); assert.ok(Math.abs(p.x) < 27 && Math.abs(p.z) < 72, `player left the stadium (seed ${seed}, ${key}) ${p.x} ${p.z}`); }
    assert.ok(Number.isFinite(g.ball.x + g.ball.y + g.ball.z)); assert.ok(g.down >= 1 && g.down <= 4); assert.ok(Math.abs(g.los) <= 50);
    for (const t of [0, 1]) { assert.ok(g.score[t] >= prev[t] && g.score[t] - prev[t] <= 6, 'score jumped'); } prev = [...g.score];
    const pids = g.ctl.filter(c => !c.gone).map(c => c.pid); assert.equal(new Set(pids).size, pids.length, `two people share a player (seed ${seed}, ${key})`); g.ctl.forEach(c => assert.equal(Math.floor(c.pid / 7), c.team));
  }
  assert.equal(g.phase, 'over', `game never ended (seed ${seed})`); assert.ok(seen.has('half')); return g;
}
