// Plays recorded human motion. Gaits feed the pose maths in motion.js; one-off clips (throws, falls, cuts) take over the joints directly.
import * as T from 'three';
import { CLIPS, DATA } from './capture-data.js';
import { ACT } from '../sim/core.js';
import { clamp, lerp } from '../sim/math.js';
const raw = Uint8Array.from(atob(DATA), c => c.charCodeAt(0)), Q16 = new Int16Array(raw.buffer); let at = 0; for (const k in CLIPS) { CLIPS[k].o = at; at += CLIPS[k].n * 88; }
// The falls were recorded jumping onto a mat, so their heights are fitted to somebody standing on grass.
const fit = (c, a, b) => { const y = c.y, y0 = y[0], y1 = y[y.length - 1]; c.h = y.map(v => b + (v - y1) / (y0 - y1) * (a - b)); }; fit(CLIPS.fallF, .92, .2); fit(CLIPS.fallB, .92, .19); fit(CLIPS.dive, .86, .21); for (const k in CLIPS) CLIPS[k].h ||= CLIPS[k].y.map(v => v / 1000);
const UPY = new T.Vector3(0, 1, 0); const A = ACT, UP = 1, ALL = 2, q0 = new T.Quaternion(), q1 = new T.Quaternion();
export class Capture {
  constructor() { this.key = ''; this.from = Array.from({ length: 22 }, () => new T.Quaternion()); this.fade = 1; this.y = 0; this.w = 0; this.load = 0; this.last = Array.from({ length: 22 }, () => new T.Quaternion()); this.ly = 1; }
  // Which clip, which moment of it, and how much of the body it drives.
  pick(p, c, m, dt) {
    const t = p.at; this.load = c.pocket && p.act === A.NONE && p.ad === 1 ? Math.min(.42, this.load + dt) : 0;
    switch (p.act) {
      case A.TACKLED: return p.ad > 0 ? ['fallF', 1.3 * t * t / (t + (c.tackler ? .15 : .07)), ALL] : ['fallB', .1 + 1.2 * t * t / (t + .06), ALL];
      case A.DOWN: return m.supine ? ['fallB', 9, ALL] : ['dive', 9, ALL];
      case A.DIVE: return ['dive', .02 + t * 1.6, ALL];
      case A.GETUP: return ['upF', (UPFROM + (1 - UPFROM) * (m.supine ? clamp((t - .34) / (GETUP - .34), 0, 1) : clamp(t / GETUP, 0, 1))) * CLIPS.upF.n / 30, ALL];
      case A.THROW: return ['throw', t < .2 ? lerp(.56, .83, clamp((t - .06) / .14, 0, 1)) : .83 + (t - .2) * 1.7, UP]; // arms and back from the recording; the step into it is posed in motion.js
      case A.SPIN: return ['spin', t * 1.45, ALL];
      case A.JUKE: return [p.ad > 0 ? 'jukeL' : 'jukeR', .05 + t * 1.7, ALL];
    }
    return this.load ? ['throw', .06 + this.load * 1.1, UP] : null;
  }
  // bones: [{ quaternion }], q(i): procedural quaternion already written into the bone in body terms
  apply(body, rootY, p, c, m, dt) {
    if (p.act === A.TACKLED) m.supine = p.ad <= 0; else if (p.act === A.DIVE) m.supine = false; const s = this.pick(p, c, m, dt), key = s ? s[0] + s[2] : ''; if (key !== this.key) { this.key = key; for (let i = 0; i < 22; i++) this.from[i].copy(this.last[i]); this.fy = this.ly; this.fade = 0; } this.fade = Math.min(1, this.fade + dt / (p.act === A.THROW ? .06 : p.act === A.TACKLED ? .3 : p.act === A.JUKE ? .09 : p.act === A.GETUP ? .34 : m.wasUp ? .3 : .17)); m.wasUp = p.act === A.GETUP || m.wasUp && this.fade < 1; let y = rootY;
    if (s) { const C = CLIPS[s[0]], x = clamp(s[1] * C.fps, 0, C.n - 1), k = Math.floor(x), n = Math.min(C.n - 1, k + 1), u = x - k; for (let i = s[2] === UP ? 1 : 0; i < 22; i++) { if (s[2] === UP && i > 13) break; const a = C.o + (k * 22 + i) * 4, b = C.o + (n * 22 + i) * 4; q0.set(Q16[a], Q16[a + 1], Q16[a + 2], Q16[a + 3]).normalize(); q1.set(Q16[b], Q16[b + 1], Q16[b + 2], Q16[b + 3]).normalize(); body[i].copy(q0).slerp(q1, u); }
      if (s[2] === ALL) y = p.act === A.JUKE || p.act === A.SPIN || p.act === A.THROW ? rootY + (lerp(C.h[k], C.h[n], u) - 1) * .0 : lerp(C.h[k], C.h[n], u);
      // Off his back: he rolls over onto his front, pushes up, and turns round as he rises.
      if (p.act === A.GETUP && m.supine) { const e = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }, r = 1 - e(p.at / .52), w = 1 - e((p.at - .75) / .85), s = m.rollS ||= Math.sin(p.x * 9 + p.z * 5) > 0 ? 1 : -1; body[0].premultiply(q0.setFromAxisAngle(UPY, Math.PI * w * s)).multiply(q1.setFromAxisAngle(UPY, Math.PI * r * s)); y += Math.sin(Math.PI * r) * .07; } else m.rollS = 0; }
    if (this.fade < 1) { const w = this.fade * this.fade * (3 - 2 * this.fade); for (let i = 0; i < 22; i++) body[i].copy(q0.copy(this.from[i]).slerp(body[i], w)); y = lerp(this.fy, y, w); }
    for (let i = 0; i < 22; i++) this.last[i].copy(body[i]); this.ly = y; this.free = !!s && s[2] === ALL && (p.act === A.JUKE || p.act === A.SPIN || p.act === A.THROW); return y;
  }
}
export const GETUP = 1.7, UPFROM = .07; // the recordings begin with a long lie-still
