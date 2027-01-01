import { clamp, hyp, dist, smooth, turn, wrap } from './math.js';
export const DT = 1 / 60, HW = 18, GOAL = 50, BACK = 60, GRAV = 10.7;
export const ACT = { NONE:0, THROW:1, CATCH:2, JUMP:3, DIVE:4, JUKE:5, SPIN:6, STIFF:7, TRUCK:8, HURDLE:9, LUNGE:10, TACKLED:11, STUMBLE:12, SHED:13, KICK:14, DOWN:15, GETUP:16, SWAT:17, CELE:18, HAND:19, STANCE:20, READY:21, CENTER:22 };
export const DUR = { 1:.6, 2:.45, 3:.66, 4:.46, 5:.36, 6:.5, 7:.55, 8:.5, 9:.6, 10:.42, 12:.8, 13:.34, 14:.7, 15:.7, 16:1.7, 17:.5, 19:.3 };
export const BTN = { A:1, B:2, C:4, D:8, Q:16, H:32, J:64 };
export const dirOf = team => team === 0 ? 1 : -1;
export const possTeam = g => g.car >= 0 ? g.p[g.car].team : g.off;
export const isDown = p => p.act === ACT.TACKLED || p.act === ACT.DOWN || p.act === ACT.GETUP || p.act === ACT.DIVE;
export const free = p => !isDown(p) && p.act !== ACT.STUMBLE && p.eng < 0;
export function setAct(p, a, ad = 0) { p.act = a; p.at = 0; p.ad = ad; }
export const topSpeed = p => (5.2 + p.r.spd * .045) * (.9 + .1 * Math.min(1, p.st / 35)) * p.boost;
export const accelOf = p => 10 + p.r.agi * .1;
// One movement model for people, CPUs and guest-side prediction.
export function move(p, mx, mz, sp, dt, faceX, faceZ) {
  const n = hyp(mx, mz); if (n > 1) { mx /= n; mz /= n; }
  if (p.act === ACT.STUMBLE) { mx *= .3; mz *= .3; sp = false; }
  if (sp && p.st < 3) sp = false;
  p.st = clamp(p.st + (sp && n > .3 ? -9 : 11) * dt, 0, 100);
  let top = topSpeed(p) * (sp ? 1 : .74);
  if (p.ball) top *= .935;
  if (p.chg) top *= .87;
  if (p.slow > 0) { top *= .72; p.slow -= dt; }
  if (faceX !== undefined && !sp) top *= .92;
  // Bodies have weight: the first step is strong, top speed is earned, and a hard cut at speed has to be paid for.
  const v0 = hyp(p.vx, p.vz), a0 = accelOf(p), dx = mx * top - p.vx, dz = mz * top - p.vz;
  if (v0 < .6) { const d = hyp(dx, dz), k = Math.min(1, a0 * dt / (d || 1)); p.vx += dx * k; p.vz += dz * k; }
  else {
    const ux = p.vx / v0, uz = p.vz / v0, u = Math.min(1, v0 / topSpeed(p)), f = dx * ux + dz * uz, s = dz * ux - dx * uz;
    const am = (f > 0 ? a0 * (1.02 - .62 * u) : a0 * (1.12 - .2 * u)) * dt, sm = a0 * (1.15 - .42 * u) * dt, F = clamp(f, -am, am), S = clamp(s, -sm, sm);
    p.vx += ux * F - uz * S; p.vz += uz * F + ux * S;
  }
  p.x += p.vx * dt; p.z += p.vz * dt;
  const v = hyp(p.vx, p.vz);
  if (faceX !== undefined) p.face = turn(p.face, Math.atan2(faceX - p.x, faceZ - p.z), 11 * dt);
  else if (v > .5) p.face = turn(p.face, Math.atan2(p.vx, p.vz), (v > 4 ? 10 : 13) * dt);
}
// Kick meter: the arrow swings on its own, then the power bar runs up and down. Shared, so a guest's own screen agrees with the host.
export const kickSwing = (t, goal) => Math.sin(t * (goal ? 2.1 : 2.5)) * (goal ? .75 : 1);
export const kickBar = t => { const s = t / .62 % 2; return s < 1 ? s : 2 - s; };
export const facing = (p, q) => Math.cos(wrap(Math.atan2(q.x - p.x, q.z - p.z) - p.face));
export function seek(p, x, z, sp = true, arrive = 1.4) {
  const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz);
  if (d < .12) return { mx: 0, mz: 0, sp: false };
  const s = arrive ? Math.min(1, d / arrive) : 1;
  return { mx: dx / d * s, mz: dz / d * s, sp: sp && d > 2 };
}
// Ticks off the corners of a route as he reaches them.
export function along(p) { const r = p.rt; while (r.i < r.p.length && hyp(r.p[r.i][0] - p.x, r.p[r.i][1] - p.z) < (r.end === 'sit' && r.i === r.p.length - 1 ? .5 : 1.1)) r.i++; }
export function routeMove(p) {
  const r = p.rt; if (!r) return { mx: 0, mz: 0, sp: false }; along(p);
  if (r.i < r.p.length) { const [x, z] = r.p[r.i]; return seek(p, x, z, true, r.end === 'sit' && r.i === r.p.length - 1 ? 1.2 : 0); }
  if (r.end === 'sit') return { mx: 0, mz: 0, sp: false, sit: true };
  const m = r.p.length, a = m > 1 ? r.p[m - 2] : r.s, b = r.p[m - 1]; let dx = b[0] - a[0], dz = b[1] - a[1]; const n = hyp(dx, dz) || 1; dx /= n; dz /= n;
  // Carry on past the last break, bending away from the boundary.
  if (Math.abs(p.x) > 14.2 && p.x * dx > 0) { dx = 0; dz = dz || r.d; dz = Math.sign(r.d); }
  if (Math.abs(p.z) > 57 && p.z * dz > 0) return { mx: Math.abs(p.x) > 14 ? -Math.sign(p.x) * .5 : dx, mz: 0, sp: false };
  return { mx: dx, mz: dz, sp: true };
}
// Runs a receiver's own route forward, so throws lead the break instead of the current heading.
const ghost = { r: null, rt: null };
export function predict(p, T) {
  const s = ghost; s.r = p.r; s.x = p.x; s.z = p.z; s.vx = p.vx; s.vz = p.vz; s.face = p.face; s.st = p.st; s.act = 0; s.slow = p.slow || 0; s.boost = p.boost ?? 1;
  s.rt = p.rt ? { ...p.rt } : null; const h = 1 / 20;
  for (let t = 0; t < T; t += h) { if (s.rt) { const m = routeMove(s); move(s, m.mx, m.mz, m.sp, Math.min(h, T - t)); } else { s.x += s.vx * h; s.z += s.vz * h; } }
  return { x: clamp(s.x, -17.3, 17.3), z: clamp(s.z, -59, 59) };
}
export const PASS = { bullet: { v: 29, y: 1.35 }, touch: { v: 21, y: 1.45 }, lob: { v: 15.5, y: 1.7 } };
export const flightTime = (d, type) => Math.max(.22, type === 'lob' ? .55 + d / 19 : d / PASS[type].v);
export function leadPoint(from, rec, type) {
  let q = { x: rec.x, z: rec.z }, T = .3;
  for (let i = 0; i < 4; i++) { T = flightTime(dist(from, q), type); q = predict(rec, T + .1); }
  return { x: q.x, z: q.z, T };
}
// Help for a hand-aimed throw. Pointing at a runner, or at the grass he is about to cover, means "throw it to him", so the ball
// goes most of the way to where he will be. The circle drawn on the field uses this same sum, so what you see is where it lands.
export function helped(from, recs, x, z, type) {
  let best = 1e9, to = -1, k = 0, P = null; for (const q of recs) {
    const L = leadPoint(from, q, type), dx = L.x - q.x, dz = L.z - q.z, n = dx * dx + dz * dz, u = n > .01 ? clamp(((x - q.x) * dx + (z - q.z) * dz) / n, 0, 1) : 0;
    const e = hyp(q.x + dx * u - x, q.z + dz * u - z), l = hyp(L.x - x, L.z - z); if (e < best) { best = e; to = q.id; P = L; k = Math.max(.85 * (1 - smooth(.9, 2.6, e)), .5 * (1 - smooth(1.2, 3.8, l))); }
  }
  return P && k > 0 ? { x: x + (P.x - x) * k, z: z + (P.z - z) * k, to } : { x, z, to: -1 };
}
export const timeTo = (p, x, z, reach = 1) => Math.max(0, hyp(x - p.x - p.vx * .15, z - p.z - p.vz * .15) - reach) / topSpeed(p);
// Where a pursuer should run to meet a moving target.
export function intercept(p, q, max = 3) {
  const s = topSpeed(p), rx = q.x - p.x, rz = q.z - p.z, a = q.vx * q.vx + q.vz * q.vz - s * s, b = 2 * (rx * q.vx + rz * q.vz), c = rx * rx + rz * rz;
  let t; if (Math.abs(a) < .01) t = b < 0 ? -c / b : max; else { const D = b * b - 4 * a * c; if (D < 0) t = max; else { const r = Math.sqrt(D), t1 = (-b - r) / (2 * a), t2 = (-b + r) / (2 * a); t = Math.min(t1 > 0 ? t1 : 1e9, t2 > 0 ? t2 : 1e9); } }
  t = clamp(t, 0, max); return { x: clamp(q.x + q.vx * t, -17.6, 17.6), z: clamp(q.z + q.vz * t, -59, 59), t };
}
