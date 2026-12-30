// What makes a body look like it has weight: feet that stay where they land, and changes of pose that never snap.
import * as T from 'three';
import { ACT as A } from '../sim/core.js';
const V = () => new T.Vector3(), Qn = () => new T.Quaternion(), UP = new T.Vector3(0, 1, 0), X = new T.Vector3(1, 0, 0), hip = V(), knee = V(), ank = V(), ball = V(), a = V(), b = V(), t = V(), G0 = Qn(), TH = Qn(), CA = Qn(), FO = Qn(), R = Qn(), q = Qn(), D = Math.PI / 180;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v, wrap = r => { r %= Math.PI * 2; return r > Math.PI ? r - Math.PI * 2 : r < -Math.PI ? r + Math.PI * 2 : r; };
// Follows a set of joint angles. The target may jump to another pose or change speed at once; the body carries on the way it was moving and is drawn over by a critically damped spring.
export class Ease {
  constructor(n, limit, rate = 17) { const z = () => Array.from({ length: n }, V); this.n = n; this.lim = limit * D; this.w = rate; this.p = Array.from({ length: n }, Qn); this.v = z(); this.o = z(); this.ov = z(); this.hit = new Uint8Array(n); this.on = new Uint8Array(n); this.fresh = true; }
  run(get, dt, skip) {
    if (dt < 1e-4 && !this.fresh && !skip) { for (let i = 0; i < this.n; i++) if (this.on[i]) get(i).premultiply(exp(this.o[i], q)); return; } // paused
    dt = Math.max(dt, 1e-4); const lim = this.lim * Math.max(1, dt * 60);
    for (let i = 0; i < this.n; i++) { const c = get(i), p = this.p[i], v = this.v[i], o = this.o[i], ov = this.ov[i]; if (this.fresh || skip) { p.copy(c); v.set(0, 0, 0); o.set(0, 0, 0); ov.set(0, 0, 0); this.on[i] = this.hit[i] = 0; continue; }
      if (this.on[i]) { if (ov.length() > 16) ov.setLength(16); spring(o, ov, this.w, dt); if (o.length() < .004 && ov.length() < .05) { o.set(0, 0, 0); ov.set(0, 0, 0); this.on[i] = 0; } }
      log(q.copy(c).multiply(R.copy(p).invert()), t); a.copy(v).multiplyScalar(dt); b.copy(a).sub(t); // moved, expected, difference
      if (b.length() > lim) { exp(o, q).multiply(p); q.premultiply(exp(a, R)); log(q.multiply(R.copy(c).invert()), o); if (this.hit[i]) { t.divideScalar(dt); if (t.length() > 25) t.setLength(25); ov.add(v).sub(t); v.copy(t); this.hit[i] = 0; } else this.hit[i] = 1; this.on[i] = 1; } else { v.copy(t).divideScalar(dt); this.hit[i] = 0; }
      p.copy(c); if (this.on[i]) c.premultiply(exp(o, q)); }
    this.fresh = false;
  }
}
const log = (k, out) => { const s = k.w < 0 ? -1 : 1, n = Math.hypot(k.x, k.y, k.z); return n < 1e-7 ? out.set(0, 0, 0) : out.set(k.x, k.y, k.z).multiplyScalar(s * 2 * Math.atan2(n, k.w * s) / n); };
const exp = (r, out) => { const n = r.length(), s = n < 1e-7 ? .5 : Math.sin(n / 2) / n; return out.set(r.x * s, r.y * s, r.z * s, Math.cos(n / 2)); };
const tv = V(); const spring = (o, v, w, dt) => { const e = Math.exp(-w * dt); tv.copy(v).addScaledVector(o, w); o.addScaledVector(tv, dt).multiplyScalar(e); v.addScaledVector(tv, -w * dt).multiplyScalar(e); };
// The same for a position.
export class Glide {
  constructor(limit, rate) { this.lim = limit; this.w = rate; this.p = V(); this.v = V(); this.o = V(); this.ov = V(); this.hit = false; this.fresh = true; }
  run(c, dt, skip) {
    if (dt < 1e-4 && !this.fresh && !skip) return c.add(this.o); dt = Math.max(dt, 1e-4); if (this.fresh || skip) { this.p.copy(c); for (const k of [this.v, this.o, this.ov]) k.set(0, 0, 0); this.fresh = this.hit = false; return c; }
    if (this.ov.length() > 5) this.ov.setLength(5); spring(this.o, this.ov, this.w, dt); t.copy(c).sub(this.p); a.copy(this.v).multiplyScalar(dt); b.copy(a).sub(t); if (b.length() > this.lim * Math.max(1, dt * 60)) { this.o.add(b); if (this.hit) { t.divideScalar(dt); this.ov.add(this.v).sub(t); this.v.copy(t); this.hit = false; } else this.hit = true; } else { this.v.copy(t).divideScalar(dt); this.hit = false; }
    this.p.copy(c); if (this.o.length() > .32) this.o.setLength(.32); return c.add(this.o);
  }
}
const OFF = new Set([A.JUMP, A.HURDLE, A.DIVE, A.TACKLED, A.DOWN, A.GETUP]);
const LYING = new Set([A.DIVE, A.TACKLED, A.DOWN, A.GETUP]);
export class Feet {
  constructor(rest) { const bp = n => (rest[n] || rest[n.replace('.', '')]).bp, d = (m, n) => V().copy(bp(m)).sub(bp(n)); this.legs = [['L', 14], ['R', 18]].map(([s, j]) => ({ j, hip: d('thigh.' + s, 'pelvis'), th: d('calf.' + s, 'thigh.' + s), ca: d('foot.' + s, 'calf.' + s), toe: d('toe.' + s, 'foot.' + s), hy: bp('foot.' + s).y, ty: bp('toe.' + s).y, x: 0, z: 0, ex: 0, ez: 0, yaw: 0, ey: 0, on: false, step: 0, sx: 0, sz: 0, sy: 0, last: 9 })); this.w = 0; }
  reset() { for (const f of this.legs) { f.on = false; f.ex = f.ez = f.ey = f.step = 0; } }
  // B: joint rotations, y: pelvis height, g: where the body stands. Moves each planted foot back to the spot it landed on.
  run(B, y, dy, g, h, p, speed, dt) {
    const live = p.y < .02 && !OFF.has(p.act) && !(p.act === A.CELE), yaw = g.rotation.y, C = Math.cos(yaw), S = Math.sin(yaw), slow = speed < 1.3, L = this.legs; let far = 0; const upright = !LYING.has(p.act); G0.copy(B[0]);
    for (let i = 0; i < 2; i++) { const f = L[i], o = L[1 - i]; TH.copy(G0).multiply(B[f.j]); CA.copy(TH).multiply(B[f.j + 1]); FO.copy(CA).multiply(B[f.j + 2]); hip.copy(f.hip).applyQuaternion(G0); hip.y += y; hip.z -= .03; knee.copy(f.th).applyQuaternion(TH).add(hip); ank.copy(f.ca).applyQuaternion(CA).add(knee); ball.copy(f.toe).applyQuaternion(FO).add(ank);
      const low = Math.min(ball.y - f.ty, ank.y - f.hy + .012) + dy, wx = g.position.x + h * (ball.x * C + ball.z * S), wz = g.position.z + h * (-ball.x * S + ball.z * C), touch = live && low < (f.on ? .040 : .022) + (p.eng >= 0 && !p.act ? .04 : 0); let lift = 0, floor = 0; f.last += dt; if (upright && low < -.004) floor = -low - .004; f.sit = (f.sit || 0) + ((touch && p.eng >= 0 ? Math.max(0, low) : 0) - (f.sit || 0)) * (1 - Math.exp(-dt * 20)); floor -= f.sit;
      if (f.step > 0) { f.step -= dt / .27; const u = 1 - clamp(f.step, 0, 1), k = 1 - u * u * (3 - 2 * u); f.ex = f.sx * k; f.ez = f.sz * k; f.ey = f.sy * k; lift = Math.sin(u * Math.PI) * .065; f.on = false; if (f.step <= 0) { f.step = 0; f.last = 0; } if (!live) f.step = 0; }
      else if (touch) { if (!f.on) { f.on = true; f.x = wx + f.ex; f.z = wz + f.ez; f.yaw = yaw + f.ey; } f.ex = f.x - wx; f.ez = f.z - wz; f.ey = p.act === A.SPIN ? 0 : wrap(f.yaw - yaw); const n = Math.hypot(f.ex, f.ez), most = slow ? .30 : .36; far = Math.max(far, n / most); if (n > most) { f.ex *= most / n; f.ez *= most / n; f.x = wx + f.ex; f.z = wz + f.ez; } if (Math.abs(f.ey) > .75) { f.ey = Math.sign(f.ey) * .75; f.yaw = yaw + f.ey; }
        // Turning or drifting on the spot: pick the foot up and set it down again, one at a time.
        if (slow && !o.step && (n > .12 || Math.abs(f.ey) > .42) && n * 3 + Math.abs(f.ey) >= Math.hypot(o.ex, o.ez) * 3 + Math.abs(o.ey) - .02 && o.last > .05) { f.step = 1; f.sx = f.ex; f.sz = f.ez; f.sy = f.ey; } }
      else { f.on = false; const k = Math.exp(-dt * (live ? 13 : 9)); f.ex *= k; f.ez *= k; f.ey *= k; }
      if (Math.abs(f.ex) + Math.abs(f.ez) + lift + Math.abs(floor) + Math.abs(dy) < .002 && Math.abs(f.ey) < .01) continue;
      // Two-bone solve: bend the knee until the leg is the right length, then swing the thigh to point at the spot.
      a.copy(ank).sub(hip); t.set((f.ex * C - f.ez * S) / h, lift + floor + dy, (f.ex * S + f.ez * C) / h).add(a); const l1 = f.th.length(), l2 = f.ca.length(), max = Math.max(a.length(), (l1 + l2) * .988); let d = t.length(); { const L0 = a.length(), room = Math.max(.004, (l1 + l2) * .985 - L0); if (d > L0) { const n = L0 + room * (1 - Math.exp(-(d - L0) / room)); t.multiplyScalar(n / d); d = n; } } if (d > max) { const v = t.y; const r = Math.sqrt(Math.max(0, max * max - v * v)) / (Math.hypot(t.x, t.z) || 1); t.x *= Math.min(1, r); t.z *= Math.min(1, r); d = t.length(); }
      const bend = l => Math.acos(clamp((l1 * l1 + l2 * l2 - l * l) / (2 * l1 * l2), -1, 1)), dk = bend(a.length()) - bend(d); B[f.j + 1].multiply(q.setFromAxisAngle(X, dk)); CA.copy(TH).multiply(B[f.j + 1]); b.copy(f.th).applyQuaternion(TH).add(a.copy(f.ca).applyQuaternion(CA)); R.setFromUnitVectors(b.normalize(), t.normalize()); TH.premultiply(R); B[f.j].copy(R.copy(G0).invert()).multiply(TH); CA.copy(TH).multiply(B[f.j + 1]); FO.premultiply(q.setFromAxisAngle(UP, f.ey)); B[f.j + 2].copy(CA.invert()).multiply(FO); }
    this.far = far;
  }
}
