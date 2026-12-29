import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/sim/sim.js';
import { OFFENSE, byId } from '../src/sim/playbook.js';
import { TEAMS, buildRoster } from '../src/sim/teams.js';
import { pack, info, View, SIZE } from '../src/view.js';

import { encode, decode } from '../src/codec.js';
test('a friend leaving mid-play hands over to the computer and can come back', () => { const g = new Game({ seed: 5, teams: [0, 1], qlen: 30, humans: [{ team: 0 }, { team: 1 }] }); for (let i = 0; i < 90000 && g.phase !== 'over'; i++) { if (i % 1500 === 700) g.ctl[1].gone = true; if (i % 1500 === 1400) g.ctl[1].gone = false; g.step([{ mx: 0, mz: 0, sp: false, a: i % 40 === 0 ? 1 : 0 }, { mx: 0, mz: 0, sp: false, a: i % 37 === 0 ? 1 : 0 }]); } assert.equal(g.phase, 'over'); });
test('the same seed plays the same game', () => { const run = () => { const g = new Game({ seed: 99, teams: [2, 3], qlen: 30 }); for (let i = 0; i < 9000; i++) g.step([]); return JSON.stringify([g.score, g.clock, g.p.map(p => [p.x, p.z])]); }; assert.equal(run(), run()); });
test('a kick timed on a friend\'s screen counts exactly as they saw it', () => { const g = new Game({ seed: 3, teams: [0, 1], humans: [{ team: 0 }, { team: 1 }] }); while (g.phase !== 'kickset') g.step([]); const c = g.kick.team; g.command(1 - c, { t: 'meter', stage: 0, aim: 0 }); assert.equal(g.kick.stage, 0, 'only the kicker may kick'); g.command(c, { t: 'meter', stage: 0, aim: .2 }); g.command(c, { t: 'meter', stage: 1, v: .95 }); g.command(c, { t: 'meter', stage: 2, v: 0 }); assert.equal(g.kick.pow, .95); assert.equal(g.kick.acc, 0); assert.equal(g.kick.stage, 3); });
test('every team has the same total rating budget', () => { const sum = i => buildRoster(TEAMS[i], 0).reduce((a, p) => a + Object.values(p.o).reduce((x, y) => x + y, 0) + Object.values(p.d).reduce((x, y) => x + y, 0), 0), T = TEAMS.map((_, i) => sum(i)); assert.ok(Math.max(...T) - Math.min(...T) < 70, T.join()); });
test('every play names only real routes', () => { for (const p of OFFENSE) { assert.ok(byId[p.id]); if (!p.run) assert.ok([1, 2, 3].filter(s => p.r[s] && !p.r[s].block).length >= 2, p.id); } });
test('frames survive the trip to a friend', async () => {
  const g = new Game({ seed: 8, teams: [0, 1] }); for (let i = 0; i < 2600; i++) g.step([]); const f = pack(g), d = decode(encode(f, 1234, [7, 9])); assert.equal(d.tick, 1234); assert.deepEqual(d.acks, [7, 9]); assert.ok(encode(f, 1, [1]).byteLength < 320); for (let i = 0; i < SIZE; i++) { let e = Math.abs(d.f[i] - f[i]); if (i < 154 && i % 11 === 5) e = Math.abs(Math.sin(d.f[i] - f[i])); const lim = i < 154 && i % 11 === 10 ? 1 : i < 154 && i % 11 === 7 ? 3 : .02; assert.ok(e < lim, `field ${i}: ${f[i]} became ${d.f[i]}`); } assert.equal(decode(new ArrayBuffer(3)), null);
  const v = new View().apply(info(g)).blend(f, f, 1); assert.ok(Math.abs(v.p[3].x - g.p[3].x) < .001);
});
test('one early press of the snap button is remembered', () => { for (let s = 1; s <= 40; s++) { const g = new Game({ seed: s, teams: [0, 1], practice: true, humans: [{ team: 0 }] }), I = a => [{ mx: 0, mz: 0, sp: false, a }]; for (let play = 0; play < 3; play++) { for (let i = 0; i < 3000 && g.phase !== 'set'; i++) { if (g.phase === 'call') g.command(0, { t: 'call', id: ['stretch', 'power', 'curls'][play], flip: s % 2 ? 1 : -1 }); g.step(I(0)); } g.step(I(1)); let n = 0; while (g.phase === 'set' && n++ < 400) g.step(I(0)); assert.equal(g.phase, 'live'); assert.ok(n < 330, `waited ${n} ticks (seed ${s})`); } } });
