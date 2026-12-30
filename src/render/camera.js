import * as T from 'three';
import { clamp, hyp, lerp, smooth } from '../sim/math.js';
import { ACT, dirOf } from '../sim/core.js';
// Broadcast-style virtual operator. It keeps one heading for a whole play (your team always attacks away
// from you), eases every move with critically damped springs and never cuts while the ball is live.
export const VIEWS = { standard: { back: 10.8, up: 5.7, fov: 50, look: 8.5 }, close: { back: 8.6, up: 4.3, fov: 55, look: 8 }, wide: { back: 17.5, up: 11, fov: 48, look: 10 }, coach: { back: 13, up: 24, fov: 46, look: 11 }, broadcast: { side: 1 } };
class Spring { constructor(v = 0) { this.x = v; this.v = 0; } to(t, w, dt) { const f = 1 + 2 * dt * w, oo = w * w, h = dt * oo, hh = dt * h, det = 1 / (f + hh); const x = (f * this.x + dt * this.v + hh * t) * det; this.v = (this.v + h * (t - this.x)) * det; this.x = x; return x; } set(v) { this.x = v; this.v = 0; } }
export class Director {
  constructor(cam) { this.cam = cam; this.p = [new Spring(), new Spring(8), new Spring(-20)]; this.l = [new Spring(), new Spring(), new Spring()]; this.f = new Spring(50); this.view = 'standard'; this.dview = 'behind'; this.shake = 0; this.yaw = this.yawT = 0; this.still = 9; this.key = ''; this.t = 0; }
  heading(team) { return dirOf(team); }
  hit(a) { this.shake = Math.min(1, this.shake + a); }
  cut() { this.snap = true; }
  // The player's own look around. It swings back behind the play once the hand comes off.
  turn(a) { this.yawT = clamp(this.yawT - a, -1.9, 1.9); this.still = 0; }
  // Between plays the broadcast cuts to whoever made the play, from an angle nobody is standing in.
  closeup(s, dt) {
    if (this.shot) { const k = this.shot, P = this.p, h = s.p[k.id], ux = h.x - P[0].x, uz = h.z - P[2].x, n = hyp(ux, uz) || 1, near = this.deadFor > k.t0 + .1 && s.p.some(q => { const dx = q.x - P[0].x, dz = q.z - P[2].x, t = (dx * ux + dz * uz) / n; return q !== h && t > -1 && t < 3.4 && Math.abs(dx * uz - dz * ux) / n < 1 + t * .25; }); if (near) k.over = 1; k.lift += (k.over - k.lift) * (1 - Math.exp(-dt * 5)); if (this.deadFor - k.t0 < 2.1) return true; this.shot = null; this.snap = true; return false; } if (!this.cuts || this.deadFor < 1 || this.done === s.serial || (s.pt || 0) < 1 || s.car < 0 || s.live.kind === 'kick' && !s.live.returned) return false; const c = s.p[s.car]; let h = c; this.done = s.serial;
    if (s.why === 'SACKED') { let m = 3; for (const q of s.p) { const e = hyp(q.x - c.x, q.z - c.z); if (q.team !== c.team && e < m) { m = e; h = q; } } }
    let best = null; const r = 5; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, sx = Math.sin(a), sz = Math.cos(a), x = h.x + sx * r, z = h.z + sz * r; let score = Math.cos(a - h.face) * 1.1 - (Math.abs(x) > 19 ? 9 : 0) - (Math.abs(z) > 62 ? 9 : 0) - Math.abs(Math.cos(a)) * 1.6; for (const q of s.p) { if (q === h) continue; const dx = q.x - h.x, dz = q.z - h.z, t = dx * sx + dz * sz, off = Math.abs(dx * sz - dz * sx); if (t > .5 && t < r + 1.5) score -= Math.max(0, 1.5 - off) * (t > 2 ? 3 : 1.2); for (const u of [.5, 1, 1.6]) score -= Math.max(0, 2.4 - hyp(q.x + (q.vx || 0) * u - x, q.z + (q.vz || 0) * u - z)) * .9; } if (!best || score > best.score) best = { score, a }; }
    if (best.score < -2.5) return false; this.shot = { id: h.id, a: best.a, r, t0: this.deadFor, lift: 0, over: 0, turn: s.serial % 2 ? 1 : -1 }; return true;
  }
  update(s, me, dt, reduced) {
    if (s.phase === 'dead' && !s.replay) this.deadFor = (this.deadFor || 0) + dt; else { this.deadFor = 0; if (this.shot && !s.replay) this.snap = true; this.shot = null; }
    this.t += dt; const V = VIEWS[this.view] || VIEWS.standard, team = me ? me.team : 0, kicked = s.live.kind === 'kick', onD = kicked ? team === s.off : team !== s.off, d = dirOf(team) * (onD && this.dview === 'offense' ? -1 : 1); this.d = d;
    let px, py, pz, lx, ly, lz, w = 5, fov = V.fov || 50, free = false; const car = s.car >= 0 ? s.p[s.car] : null, b = s.ball, los = s.los;
    if (s.replay) { const R = s.replay, f = b.m === 'held' && car ? car : b; const side = R.side; const k = this.t * .12; if (R.cam === 0) { px = side * 15.5; py = 2.1; pz = f.z - dirOf(R.team) * 5; lx = f.x; ly = 1.2; lz = f.z; fov = 38; } else if (R.cam === 1) { px = f.x * .5; py = 5.5; pz = f.z + dirOf(R.team) * 15; lx = f.x; ly = 1.1; lz = f.z; fov = 34; } else { px = f.x + Math.cos(k * 5 + side) * 7; pz = f.z + Math.sin(k * 5 + side) * 7; py = 2.4; lx = f.x; ly = 1.1; lz = f.z; fov = 46; } w = 5; }
    else if (s.phase === 'menu') { const a = this.t * .05; px = Math.sin(a) * 30; pz = Math.cos(a) * 52; py = 9 + Math.sin(a * 2) * 2; lx = 0; ly = 6.5; lz = -Math.cos(a) * 14; w = 2; fov = 52; }
    else if (s.phase === 'coin') { const a = -.9 + this.t * .1; px = Math.sin(a) * 12; pz = Math.cos(a) * 12; py = 3; lx = 0; ly = 1.5; lz = 0; w = 3; fov = 44; }
    else if (s.phase === 'half' || s.phase === 'over') { const a = this.t * .14; px = Math.sin(a) * 16; pz = Math.cos(a) * 24; py = 6; lx = 0; ly = 2.4; lz = 0; w = 2; }
    else if (s.phase === 'call') { px = s.bx * .4 + Math.sin(this.t * .1) * 2; py = 11; pz = los - d * 21; lx = s.bx * .5; ly = 0; lz = los + d * 7; w = 3; fov = 48; }
    else if (s.phase === 'dead' && s.why === 'TOUCHDOWN' && car) { const a = this.t * .5 + .6; px = car.x + Math.sin(a) * 6.2; pz = car.z + Math.cos(a) * 6.2; py = 2.2; lx = car.x; ly = 1.3; lz = car.z; w = 3.2; fov = 48; px = clamp(px, -22, 22); }
    else if (this.closeup(s, dt)) { const c = this.shot, h = s.p[c.id], a = c.a + (this.deadFor - c.t0) * .12 * c.turn, up = h.act === ACT.DOWN || h.act === ACT.TACKLED ? .5 : h.act === ACT.GETUP ? .5 + .75 * smooth(.5, 1.6, h.at) : 1.25; px = h.x + Math.sin(a) * c.r; pz = h.z + Math.cos(a) * c.r; py = 1.15 + 1.9 * c.lift; lx = h.x; ly = up; lz = h.z; w = 7; fov = 36; }
    else if (V.side) { const fx = car && b.m === 'held' ? car : b, z = s.phase === 'set' ? los + dirOf(s.off) * 3 : fx.z; const span = s.phase === 'live' ? clamp(Math.abs(fx.z - los) * .16, 0, 5) : 0; px = -30 * 1; py = 15.5 + span; pz = z; lx = -1; ly = 0; lz = z + (s.phase === 'live' ? clamp((fx.vz || 0) * .4, -4, 4) : 0); w = 3.4; fov = 36 + span; }
    else if (s.phase === 'kickset' || s.live.kind === 'kick' && b.m === 'air') { const k = s.kick, kd = dirOf(k ? k.team : 1 - team), kicking = !k || k.team === team, goal = k && (k.type === 'fg' || k.type === 'xp'); const kk = k ? s.p[k.team * 7] : b;
      if (kicking || goal) { const air = s.phase === 'live'; px = goal ? kk.x * .85 : 0; py = goal ? 3.9 : 7.4; pz = (goal ? kk.z : los) - kd * (goal ? 9 : 17); if (air && !goal) { pz += (b.z - los) * .42; py += b.y * .3 + 2; } lx = goal ? 0 : b.x * .4; ly = goal ? (air ? clamp(b.y * .55, 2.6, 9) : 3) : air ? b.y * .5 : 1; lz = goal ? kd * 60 : air ? b.z + kd * 6 : los + kd * 9; w = 3.5; fov = goal ? 46 : 50; }
      else { const r = b.ret >= 0 ? s.p[b.ret] : me; const x = r ? r.x : 0, z = r ? r.z : -d * 40; px = x * .7; py = 7; pz = z - d * 12; lx = x * .5 + b.x * .2; ly = clamp(b.y * .3, .5, 5); lz = z + d * 14; w = 4; } }
    else {
      const pre = s.phase === 'set', focus = b.m === 'air' ? b : car || b; let fx = focus.x, fz = focus.z, vx = focus.vx || 0, vz = focus.vz || 0;
      if (b.m === 'air') { const u = clamp(b.t / Math.max(.2, b.T), 0, 1); fx = b.x * (1 - u * .55) + b.tx * u * .55; fz = b.z * (1 - u * .55) + b.tz * u * .55; vx = vz = 0; }
      const mine = !onD && me && !pre && me !== car && !(me.slot === 0 && team === s.off) && !kicked && hyp(me.x - fx, me.z - fz) > 5; // playing receiver: stay with him, not with the quarterback
      if (mine) { const u = clamp((me.z - fz) * d, -14, 14); px = me.x * .78 + fx * .12; py = V.up + 1.2; pz = me.z - d * (V.back + clamp(u, 0, 9)); lx = me.x * .85 + fx * .1; ly = .9; lz = me.z + d * 6; }
      else if (!onD || this.dview === 'offense') { const drop = pre ? los - d * 4.4 : car && !kicked && !s.live.thrown && !s.live.ran && !s.live.turnover ? Math.min(fz * d, los * d - 1.5) * d : fz; const far = b.m === 'air' ? 1.5 : 0, passer = car && !pre && !kicked && !s.live.thrown && !s.live.ran && !s.live.turnover && !s.live.caught, runner = car && !pre && !passer; const kb = runner ? .8 : passer ? 1.06 : 1, ku = runner ? .78 : passer ? 1.14 : 1; // up and back to read the field, in tight behind a runner
        px = fx * .72 + clamp(vx * .12, -1.2, 1.2); py = V.up * ku + (pre ? .9 : 0) + far; pz = drop - d * (V.back * kb + (pre ? 3.2 : 0) + far); lx = fx * .86 + clamp(vx * .3, -2.4, 2.4); ly = .9; lz = drop + d * V.look * (passer ? 1.2 : 1) + clamp(vz * d, 0, 9) * .25 * d; }
      else { // defending: stand behind the defence, close enough to read your man, with the ball always in shot
        const m = me || focus, mix = pre ? .45 : smooth(16, 4, hyp(m.x - fx, m.z - fz)) * .35; // your own man never leaves the picture
        const deep = pre ? clamp((los - m.z) * d, 2, 14) : 0, zd = Math.max(Math.min(m.z * d, fz * d - 2), m.z * d - 11), far = clamp((fz - m.z) * d, 0, 40); px = m.x * (.8 - mix * .4) + fx * (.12 + mix * .4); py = V.up + .8 + clamp(far * .1, 0, 3); pz = (pre ? los - d * deep : zd * d) - d * (V.back + (pre ? 2.5 : 1.5)); py += pre ? 1.6 : 0; const k = smooth(4, 22, far); lx = lerp(m.x * .45 + fx * .45, m.x * .85 + fx * .12, k); ly = .8; lz = pre ? los + d * 2.5 : lerp(Math.max(fz * d, m.z * d) * d + d * 2.5, m.z + d * 7.5, k); }
      w = pre ? 4 : b.m === 'air' ? 4.2 : 6.5; if (me && me.act === ACT.NONE) fov += clamp(hyp(me.vx, me.vz) - 7, 0, 3) * .9;
      this.still += dt; const mv = me ? hyp(me.vx, me.vz) : 9; if (pre) this.yawT *= Math.exp(-4 * dt); else if (this.still > 1.1 && mv > 2) this.yawT *= Math.exp(-1.6 * dt); if (!me) this.yawT = 0; this.yaw += (this.yawT - this.yaw) * (1 - Math.exp(-16 * dt)); free = true;
      if (s.slow < 1) fov -= (1 - s.slow) * 13;
    }
    if (!free) { this.yaw = this.yawT = 0; } else if (Math.abs(this.yaw) > .002) { const o = me || car || b, c = Math.cos(this.yaw), n = Math.sin(this.yaw), R = (x, z) => [o.x + (x - o.x) * c + (z - o.z) * n, o.z + (z - o.z) * c - (x - o.x) * n]; [px, pz] = R(px, pz); [lx, lz] = R(lx, lz); w = 14; }
    px = clamp(px, -31, 31); const lim = 64; if (!V.side && s.phase !== 'menu' && !s.replay) pz = clamp(pz, -lim - 4, lim + 4);
    // Near the back wall trade distance for height rather than clipping into the stands.
    const key = s.replay ? 'r' + s.replay.id + s.replay.cam : this.shot ? 'c' + s.serial : ['menu', 'coin', 'half', 'over'].includes(s.phase) ? s.phase : s.phase === 'kickset' ? 'k' + s.serial : ''; const cutNow = this.snap || key !== this.key && (key || this.key) || Math.hypot(px - this.p[0].x, pz - this.p[2].x) > 38; this.key = key; this.snap = false;
    const P = [px, py, pz], L = [lx, ly, lz]; if (cutNow) { for (let i = 0; i < 3; i++) { this.p[i].set(P[i]); this.l[i].set(L[i]); } this.f.set(fov); } else for (let i = 0; i < 3; i++) { this.p[i].to(P[i], i === 1 ? w * .7 : w, dt); this.l[i].to(L[i], w * 1.15, dt); } this.f.to(fov, 3, dt);
    this.shake = Math.max(0, this.shake - dt * 2.6); const q = reduced ? 0 : this.shake * this.shake * .2, t = this.t * 37; this.cam.position.set(this.p[0].x + Math.sin(t) * q, this.p[1].x + Math.sin(t * 1.3 + 1) * q, this.p[2].x + Math.sin(t * .9 + 2) * q); this.cam.lookAt(this.l[0].x, this.l[1].x, this.l[2].x); const asp = this.cam.aspect; const F = asp < 1.3 ? this.f.x * clamp(1.5 / asp, 1, 1.45) : this.f.x; if (Math.abs(this.cam.fov - F) > .01) { this.cam.fov = F; this.cam.updateProjectionMatrix(); }
  }
}
