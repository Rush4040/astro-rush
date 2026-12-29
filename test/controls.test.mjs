import test from 'node:test'; import assert from 'node:assert/strict';
import { assign, clean, defaults, table } from '../src/binds.js'; import { slowAt, SLOW_TICKS } from '../src/sim/slow.js'; import { charge, pull, slingRange } from '../src/sim/qb.js';
test('changing a key swaps with whatever used it', () => { const b = assign(defaults(), 'b', 0, 'KeyF'); assert.equal(b.b[0], 'KeyF'); assert.equal(b.c[0], 'KeyE'); assert.equal(table(b).KeyF, 'b'); });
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
