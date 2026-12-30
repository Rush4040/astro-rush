// node test/closeups.mjs [games] : how often somebody stands between the close-up camera and the man it is showing.
import { Game, DT } from '../src/sim/sim.js'; import { Director } from '../src/render/camera.js'; import { ACT } from '../src/sim/core.js'; import { hyp } from '../src/sim/math.js';
const N = +process.argv[2] || 6; let shots = 0, frames = 0, bad = 0, worst = 0, badShots = 0, gave = 0;
for (let i = 0; i < N; i++) { const g = new Game({ seed: 500 + i, teams: [i % 8, (i * 3 + 1) % 8], qlen: 180 }), cam = { position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, lookAt() {}, updateProjectionMatrix() {}, aspect: 1.78, fov: 50 }, D = new Director(cam); D.cuts = true; let on = null, n = 0, b = 0, deads = 0, ph = '';
  const close = () => { if (on && n) { shots++; frames += n; bad += b; worst = Math.max(worst, b / n); if (b / n > .15) badShots++; } n = b = 0; };
  while (g.phase !== 'over' && g.tick < 200000) { g.step([]); g.slow = 1; D.update(g, null, DT, false); if (g.phase === 'dead' && ph !== 'dead') deads++; ph = g.phase; if (D.shot !== on) { close(); on = D.shot; } if (!on) continue; n++;
    const h = g.p[on.id], C = cam.position, ty = h.act === ACT.NONE ? 1.2 : .5, ux = h.x - C.x, uz = h.z - C.z, L = hyp(ux, uz) || 1; if (g.p.some(q => { if (q === h) return false; const dx = q.x - C.x, dz = q.z - C.z, t = (dx * ux + dz * uz) / L, off = Math.abs(dx * uz - dz * ux) / L, low = q.act === ACT.DOWN || q.act === ACT.TACKLED; return t > .2 && t < L - .9 && off < .5 && (low ? .5 : 1.85) > C.y + (ty - C.y) * t / L; })) b++; }
  close(); }
console.log(`${shots} close-ups in ${N} games, view blocked ${(100 * bad / frames).toFixed(1)}% of the time, ${badShots} badly blocked, average length ${(frames / shots / 60).toFixed(1)}s`);
