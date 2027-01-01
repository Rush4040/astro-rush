import test from 'node:test'; import assert from 'node:assert/strict';
import { assign, clean, defaults, table } from '../src/binds.js'; import { slowAt, SLOW_TICKS } from '../src/sim/slow.js'; import { charge, pull, slingRange } from '../src/sim/qb.js';
test('changing a key swaps with whatever used it', () => { const b = assign(defaults(), 'b', 0, 'KeyQ'); assert.equal(b.b[0], 'KeyQ'); assert.equal(b.c[0], 'KeyE'); assert.equal(table(b).KeyQ, 'b'); });
test('damaged saved keys fall back to the defaults', () => { assert.deepEqual(clean({ a: ['<x>', ''], b: 5 }), defaults()); assert.deepEqual(clean(null), defaults()); });
test('hold time picks the throw', () => { assert.deepEqual([.1, .4, .7, 9].map(s => charge(s).type), ['lob', 'touch', 'bullet', 'bullet']); });
test('the slingshot throws further the further it is pulled', () => { assert.equal(pull(1, 0, 5), null); const a = pull(0, 1, 50), b = pull(0, 1, 130); assert.ok(slingRange(b.pow) > slingRange(a.pow) + 10); });
test('interception slow motion eases in, eases out, and is under two and a half seconds', () => { let t = 100, n = 0, low = 1; assert.equal(slowAt(99, 100), 1); assert.equal(slowAt(500, 0), 1); while (t <= 100 + SLOW_TICKS) { const s = slowAt(t, 100); low = Math.min(low, s); t += s; n++; } assert.ok(low < .3); assert.ok(n / 60 > 1.2 && n / 60 < 2.5, n / 60 + ' s'); assert.equal(slowAt(t, 100), 1); });

test('holding the mouse charges in real time on any screen', async () => {
  const { build } = await import('esbuild'), out = (await build({ entryPoints: ['src/session.js'], bundle: true, format: 'esm', write: false, define: { window: 'globalThis' } })).outputFiles[0].text; const { LocalMatch } = await import('data:text/javascript;base64,' + Buffer.from(out).toString('base64'));
  for (const hz of [30, 60, 144, 165, 240]) {
    const m = new LocalMatch({ seed: 3, teams: [0, 1], practice: true, humans: [{ team: 0, name: 'A' }] }); let held = 0; for (let i = 0; i < hz; i++) m.update(1 / hz, dt => { held += dt; return { mx: 0, mz: 0, sp: false, a: 0 }; });
    assert.ok(Math.abs(held - 1) < .035, `${hz} Hz counted ${held.toFixed(3)} s of 1 s`);
  }
});

const { Game } = await import('../src/sim/sim.js').then(m => ({ Game: m.Sim || m.Game || m.Match })); const { helped, ACT, BTN } = await import('../src/sim/core.js');
const idle = () => ({ mx: 0, mz: 0, sp: false, a: 0 });
function carrying() { const g = new Game({ seed: 3, teams: [0, 1], practice: true, humans: [{ team: 0, name: 'A' }] }); let n = 0; while (g.phase !== 'live' && n++ < 4000) { if (g.phase === 'call' && g.calls[0] === null) g.command(0, { t: 'call', id: 'dive' }); g.step([{ ...idle(), a: g.phase === 'set' ? BTN.A : 0 }]); } return g; }
test('a throw at a running man is led to where he will be, and open grass is left alone', () => {
  const r = { arm: 80, thr: 85, spd: 88, agi: 85, acc: 85 }, qb = { x: 0, z: 0, r }, man = { id: 2, x: 5, z: 10, vx: 6, vz: 0, r, st: 100, slow: 0, face: Math.PI / 2 };
  const a = helped(qb, [man], 5, 10, 'touch'); assert.equal(a.to, 2); assert.ok(a.x > 6.5, 'led him: ' + a.x); assert.deepEqual(helped(qb, [man], -12, 25, 'touch'), { x: -12, z: 25, to: -1 });
});
test('a move pressed just before the hand-off still happens', () => {
  const g = carrying(); let seen = false; for (let i = 0; i < 90 && !seen; i++) { const soon = g.car === 0 && g.live.t > .42 && !g.pressed; if (soon) g.pressed = true; g.step([{ mx: 0, mz: 1, sp: false, a: soon ? BTN.C : 0 }]); seen = g.p[1].act === ACT.STIFF; } assert.ok(g.pressed && seen);
});
test('a double click on the snap does not make the quarterback dive', () => {
  const g = carrying(); for (let i = 0; i < 20; i++) { g.step([{ ...idle(), a: i === 3 ? BTN.D : 0 }]); assert.notEqual(g.p[0].act, ACT.DIVE); }
});

test('the aiming circle leads a man the same with and without the rules running beside it', () => {
  const r = { arm: 80, thr: 85, spd: 88, agi: 85, acc: 85 }, qb = { x: 0, z: 0, r }, man = { id: 2, x: 5, z: 10, vx: 0, vz: 6, r, st: 100, face: 0, rt: { p: [[5, 40]], i: 0, end: 'go', s: [5, 0], d: 1 } };
  const a = helped(qb, [man], 5, 10, 'touch'), b = helped(qb, [{ ...man, slow: 0, boost: 1 }], 5, 10, 'touch'); assert.ok(a.z > 12, 'led him: ' + a.z); assert.deepEqual(a, b);
});
test('a throw from a lagging friend goes to the man he pointed at, not the grass behind him', () => {
  const g = new Game({ seed: 3, teams: [0, 1], practice: true, humans: [{ team: 0, name: 'A' }] }); let n = 0; while (!(g.phase === 'live' && g.live.t > 1) && n++ < 4000) { if (g.phase === 'call' && g.calls[0] === null) g.command(0, { t: 'call', id: 'slants' }); g.step([{ ...idle(), a: g.phase === 'set' ? BTN.A : 0 }]); }
  const q = g.p[2], x = q.x, z = q.z; for (let i = 0; i < 12; i++) g.step([idle()]); assert.ok(Math.hypot(q.x - x, q.z - z) > .8); const want = helped(g.p[0], [1, 2, 3].map(s => g.p[s]), q.x, q.z, 'touch'); g.command(0, { t: 'throw', x, z, near: 2, dx: 0, dz: 0, hold: .3 }); const w = g.p[0].throw; assert.equal(w.to, 2); assert.ok(Math.hypot(w.x - want.x, w.z - want.z) < .01);
});

test('running straight at the passer is a gamble, not a sack every time', () => {
  const T = []; for (const off of ['slants', 'cross', 'texas']) for (let s = 1; s <= 6; s++) {
    const g = new Game({ seed: s * 77, teams: [s, s - 1], humans: [{ team: 0, name: 'A' }, { team: 1, name: 'B' }] }); g.startDrive(1, -10); let t = 9;
    for (let n = 0; n < 2000; n++) { if (g.phase === 'call') { if (g.calls[1] === null) g.command(1, { t: 'call', id: off }); if (g.calls[0] === null) g.command(0, { t: 'call', id: 'man' }); } const m = g.p[g.ctl[0].pid], q = g.p[7], live = g.phase === 'live', dx = q.x - m.x, dz = q.z - m.z, e = Math.hypot(dx, dz) || 1; if (live && g.live.t > 5) break; g.step([live ? { mx: dx / e, mz: dz / e, sp: true, a: e < 1.9 && n % 20 === 0 ? BTN.J : 0 } : idle(), { ...idle(), a: g.phase === 'set' ? BTN.A : 0 }]); if (live && g.phase !== 'live') { t = g.live.t; break; } } T.push(t);
  } T.sort((a, b) => a - b); assert.ok(T[9] > 2.3, 'middle sack time ' + T[9]);
});
