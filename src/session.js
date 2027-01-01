// One match, wherever it is simulated. LocalMatch runs the rules (solo, practice, or hosting for friends);
// RemoteMatch follows a host. Both feed the same View, so the renderer and HUD never care which it is.
import { Game, BTN, DT, dirOf } from './sim/sim.js';
import { ACT, along, move } from './sim/core.js';
import { buildRoster, TEAMS } from './sim/teams.js';
import { byId } from './sim/playbook.js';
import { clamp, hyp, wrap } from './sim/math.js';
import { PF, View, info, pack } from './view.js';
import { Timeline } from './net.js';
import { slowAt } from './sim/slow.js';
import { decode, encode } from './codec.js';

// Moves a guest starts with a button. They are shown from the newest news, not from the smoothed picture a moment behind it.
const OWN = new Set([ACT.JUMP, ACT.DIVE, ACT.JUKE, ACT.SPIN, ACT.STIFF, ACT.TRUCK, ACT.HURDLE, ACT.LUNGE]);
const HIGHLIGHT = { td: 1, int: 1, fumble: 1 };
export const rostersFor = teams => teams.map((t, i) => buildRoster(TEAMS[t], i));

/* ---------- replay: keeps the last ten seconds, shared by both kinds of match ---------- */
class Recorder {
  constructor() { this.f = []; this.infos = []; this.clip = null; this.count = 0; }
  frame(tick, f) { this.f.push({ tick, f }); if (this.f.length > 330) this.f.shift(); }
  info(tick, I) { this.infos.push({ tick, I }); if (this.infos.length > 260) this.infos.shift(); }
  start(c) { if (!this.f.length) return false; const from = Math.max(c.from, this.f[0].tick); if (c.to - from < 40) return false; this.clip = { ...c, from, at: from, n: this.count++ }; return true; }
  // Slows down around the moment that mattered.
  play(view, dt) {
    const c = this.clip, slow = Math.abs(c.at - c.mark) < 36 ? .28 : .5; c.at += dt * 60 * slow; if (c.at >= c.to) return -1;
    let i = this.f.findIndex(q => q.tick > c.at); if (i < 1) i = i < 0 ? this.f.length - 1 : 1; const a = this.f[i - 1], b = this.f[i]; let I = this.infos[0]; for (const q of this.infos) if (q.tick <= c.at) I = q; else break;
    if (I && I.I !== c.I) { c.I = I.I; view.apply(I.I); }
    view.replay = { id: c.n, cam: c.at > c.mark - 60 ? (c.n + 1) % 3 : c.n % 3, side: c.side, team: c.team }; view.blend(a.f, b.f, clamp((c.at - a.tick) / Math.max(1, b.tick - a.tick), 0, 1)); return slow;
  }
}

class Match {
  constructor(teams, me) { this.teams = teams; this.view = new View(); this.me = me; this.rec = new Recorder(); this.events = []; this.rosters = rostersFor(teams); }
  get mine() { return this.view.ctl[this.me] || null; }
  get team() { return this.mine ? this.mine.team : 0; }
  get player() { const c = this.mine; return c ? this.view.p[c.pid] : null; }
  get captain() { const V = this.view, c = this.mine; return !!c && V.ctl.findIndex(q => q.team === c.team && !q.gone) === this.me; }
  get replaying() { return !!this.rec.clip; }
  take() { const e = this.events; this.events = []; return e; }
}

export class LocalMatch extends Match {
  constructor(o, { net = null, replays = true, me = 0 } = {}) {
    super(o.teams, me); this.g = new Game(o); this.o = o; this.net = net; this.replays = replays; this.acc = 0; this.a = pack(this.g); this.b = pack(this.g); this.remote = []; this.seen = 0; this.sent = ''; this.publish(true);
  }
  command(m) { this.g.command(this.me, m); }
  /* friends */
  fast(ci, buf) { const d = new DataView(buf); if (buf.byteLength < 14 || d.getUint8(0) !== 9) return; const r = this.remote[ci] ||= { seq: 0, n: null, q: [], mx: 0, mz: 0, sp: false }, seq = d.getUint32(4, true); if (seq <= r.seq) return; r.seq = seq; if (buf.byteLength >= 16) { const l = (this.g.tick - d.getUint16(14, true)) & 65535; r.late = l < 90 ? l : 0; } r.sp = !!d.getUint8(1); r.mx = d.getInt8(2) / 127; r.mz = d.getInt8(3) / 127; const n = d.getUint16(8, true); if (r.n === null) r.n = n; const k = Math.min(4, (n - r.n) & 65535); r.n = n; for (let i = 4 - k; i < 4; i++) r.q.push(d.getUint8(10 + i)); if (r.q.length > 6) r.q.splice(0, r.q.length - 6); }
  gone(ci, on) { const c = this.g.ctl[ci]; if (c) { c.gone = on; delete this.remote[ci]; this.publish(true); } }
  // The last play again, whenever the ball is dead.
  watchAgain() { const g = this.g; if (this.rec.clip || !this.endT || !(g.phase === 'dead' && g.tick > this.endT + 30 || g.phase === 'call' && !this.net)) return false; const h = this.hot, mark = h ? h.mark : this.endT, c = { from: Math.max(this.snapT || 0, mark - 150), to: Math.min(g.tick, mark + 50), mark: mark - 14, team: h ? h.team : g.off, side: g.ball.x > 0 ? -1 : 1 }; this.due = 0; if (!this.rec.start(c)) return false; this.net?.send({ k: 'replay', c }); return true; }
  skip() { if (this.rec.clip) this.endReplay(); }
  endReplay() { this.rec.clip = null; this.view.replay = null; this.view.apply(this.I); this.net?.send({ k: 'replayEnd' }); }
  publish(force) {
    const g = this.g, I = info(g), ev = g.ev.filter(e => e.id > this.seen); this.seen = g.evId; this.I = I; if (g.phase !== 'call') this.rec.info(g.tick, I); if (!this.rec.clip) this.view.apply(I);
    if (ev.length) { this.events.push(...ev); this.watch(ev); }
    if (this.net) { const s = JSON.stringify(I); if (force || ev.length || s !== this.sent) { this.sent = s; this.net.send({ k: 'i', tick: g.tick, I, ev }); } }
  }
  watch(ev) {
    const g = this.g; for (const e of ev) { if (e.t === 'snap' || e.t === 'kick') { this.snapT = g.tick; this.hot = null; } if (HIGHLIGHT[e.t] || e.t === 'tackle' && e.sack && e.hard) if (!this.hot || HIGHLIGHT[e.t]) this.hot = { mark: g.tick, team: e.team ?? g.off }; if (e.t === 'dead') this.endT = g.tick; if (e.t === 'dead' && this.hot && this.replays && !g.practice) this.due = g.tick + 105; }
  }
  tick(input) {
    const g = this.g, was = g.phase; if (this.due && g.tick >= this.due) { const h = this.hot; this.due = 0; if (h && g.phase === 'dead') { const c = { from: Math.max(this.snapT || 0, h.mark - 130), to: Math.min(g.tick, h.mark + 60), mark: h.mark - 14, team: h.team, side: g.ball.x > 0 ? -1 : 1 }; if (this.rec.start(c)) { this.net?.send({ k: 'replay', c }); return; } } }
    const inp = []; inp[this.me] = input; this.remote.forEach((r, i) => { inp[i] = { mx: r.mx, mz: r.mz, sp: r.sp, a: r.q.shift() || 0, late: r.late || 0 }; }); g.step(inp);
    const t = this.a; this.a = this.b; this.b = pack(g, t);
    const evs = g.evId !== this.seen, ph = g.phase !== was; if (evs || ph || g.slo !== this.sloSeen || g.tick % 6 === 0 || g.phase === 'kickset') this.publish(ph); this.sloSeen = g.slo;
    if (g.tick % 2 === 0) { if (g.phase !== 'call') this.rec.frame(g.tick, Float32Array.from(this.b)); if (this.net) { const acks = g.ctl.map((_, i) => this.remote[i]?.seq || 0); this.net.sendFast(encode(this.b, g.tick, acks)); } }
  }
  // Returns the time scale the visuals should run at.
  update(dt, read) {
    if (this.rec.clip) { this.acc = 0; const k = this.rec.play(this.view, dt); if (k < 0) { this.endReplay(); this.view.blend(this.a, this.b, 1); return 1; } return k; }
    const k = this.view.slow = this.net && !this.g.slo ? 1 : slowAt(this.g.tick, this.g.slo); this.acc += Math.min(dt, .12) * k; this.since = (this.since || 0) + dt; let n = 0; // on a fast screen most frames have no tick: controls still get every millisecond
    while (this.acc >= DT && n++ < 8) { this.acc -= DT; const real = this.since; if (n === 1) this.since = 0; this.tick(n === 1 ? this.last = read(real) : { ...this.last, a: 0 }); if (this.rec.clip) return 1; } if (n > 8) this.acc = 0;
    this.view.blend(this.a, this.b, clamp(this.acc / DT, 0, 1)); return k;
  }
}

export class RemoteMatch extends Match {
  constructor(o, me, net) { super(o.teams, me); this.net = net; this.tl = new Timeline(); this.swAt = -1e9; this.early = null; this.age = 0; this.queue = []; this.seq = 0; this.presses = 0; this.masks = [0, 0, 0, 0]; this.hist = []; this.acc = 0; this.w = 0; this.idle = 9; this.pred = { x: 0, z: 0, vx: 0, vz: 0, face: 0, st: 100, act: 0, slow: 0, boost: 1 }; this.err = { x: 0, z: 0 }; this.buf = new ArrayBuffer(16); }
  command(m) { if (m.t === 'charge') this.chg = m.on; else if (m.t === 'throw') this.chg = false; this.net.send({ k: 'cmd', m }); }
  skip() { this.net.send({ k: 'skip' }); }
  fast(buf) { const m = decode(buf); if (!m || !this.tl.push(m, performance.now(), slowAt(m.tick, this.slo))) return; this.rec.frame(m.tick, m.f); this.newest = m; this.age = 0; const ack = m.acks[this.me] || 0; while (this.hist.length && this.hist[0].seq <= ack) this.hist.shift(); }
  data(m) { if (m.k === 'i') { this.slo = m.I.slo; const c = m.I.ctl[this.me], was = this.early?.c || this.mine; if (c && was && c.pid !== was.pid && performance.now() - this.swAt < 900 && /live|set/.test(m.I.phase)) this.early = { c, tick: m.tick }; /* a switch you asked for shows at once */ this.queue.push(m); this.rec.info(m.tick, m.I); if (this.queue.length > 400) this.queue.shift(); } else if (m.k === 'replay') this.rec.start(m.c); else if (m.k === 'replayEnd') { this.rec.clip = null; this.view.replay = null; if (this.I) this.view.apply(this.I); } }
  send(n) { const d = new DataView(this.buf); if (n.a & BTN.Q) this.swAt = performance.now(); if (n.a) { this.presses = this.presses + 1 & 65535; this.masks.push(n.a); this.masks.shift(); } d.setUint8(0, 9); d.setUint8(1, n.sp ? 1 : 0); d.setInt8(2, Math.round(clamp(n.mx, -1, 1) * 127)); d.setInt8(3, Math.round(clamp(n.mz, -1, 1) * 127)); d.setUint32(4, ++this.seq, true); d.setUint16(8, this.presses, true); this.masks.forEach((v, i) => d.setUint8(10 + i, v)); d.setUint16(14, Math.round(this.tl.clock || 0) & 65535, true); /* the moment on his screen */ this.net.sendFast(this.buf.slice(0)); this.hist.push({ seq: this.seq, mx: n.mx, mz: n.mz, sp: n.sp }); if (this.hist.length > 40) this.hist.shift(); }
  update(dt, read) {
    const k = this.view.slow = slowAt(this.tl.clock || 0, this.slo); dt *= k; this.age += dt; this.acc += Math.min(dt, .1); while (this.acc >= DT) { this.acc -= DT; const n = read(DT); this.idle = Math.abs(n.mx) + Math.abs(n.mz) > .15 ? 0 : this.idle + DT; this.send(n); }
    const S = this.tl.sample(dt), now = S ? S.tick : 0, V = this.view; if (!S) { for (const q of this.queue.splice(0)) { this.I = q.I; V.apply(q.I); } return 1; }
    while (this.queue.length && this.queue[0].tick <= now + 1) { const q = this.queue.shift(); this.I = q.I; if (!this.rec.clip) V.apply(q.I); this.events.push(...q.ev); }
    if (this.rec.clip) { const r = this.rec.play(V, dt); if (r < 0) { this.rec.clip = null; V.replay = null; V.apply(this.I); return 1; } return r; }
    V.blend(S.a, S.b, S.t); this.routes(); const E = this.early; if (E) { if (!this.I || this.queue.length && this.queue[0].tick <= E.tick || now < E.tick - 1) { if (V.ctl[this.me] !== E.c) { V.ctl = [...V.ctl]; V.ctl[this.me] = E.c; } } else { this.early = null; V.ctl = this.I.ctl; } } this.predict(dt); return k;
  }
  // Receivers' routes, followed on this side too, so the aiming circle leads them round their breaks.
  routes() { const V = this.view, o = V.off * 7; if (V.rt && V.rt !== this.rt) { this.rt = V.rt; V.p.forEach(p => { p.rt = null; }); V.rt.forEach((r, s) => { if (r.r) V.p[o + s].rt = { p: r.r, i: 0, end: r.e, s: r.h, d: dirOf(V.off) }; }); } if (V.phase === 'live') for (let s = 1; s < 4; s++) if (V.p[o + s].rt) along(V.p[o + s]); }
  // Your own player answers the stick straight away; the host's version pulls it back in line smoothly.
  predict(dt) {
    const V = this.view, c = this.mine, N = this.newest; if (!c || !N) return; const p = V.p[c.pid], k = c.pid * PF, f = N.f, run = byId[V.play]?.run && !V.live.ran && p.team === V.off && V.live.kind === 'scrim';
    const a = f[k + 6], own = OWN.has(a); if (V.phase === 'live' && (own || a === ACT.NONE && OWN.has(p.act))) { p.act = a; p.at = f[k + 7] + Math.min(.2, this.age); p.ad = f[k + 8]; p.y = f[k + 2]; }
    const on = V.phase === 'live' && (own || a === ACT.NONE && p.act === ACT.NONE) && f[k + 9] < 0 && !run && c.pid === this.pid, coast = own || this.idle >= .2; if (c.pid !== this.pid) { this.pid = c.pid; this.w = 0; } this.w = clamp(this.w + (on ? dt * 5 : -dt * 6), 0, 1); if (this.w <= 0) return;
    const q = this.pred, R = this.rosters[p.team][p.slot]; q.r = p.team === V.off && V.live.kind === 'scrim' ? R.o : R.d; q.x = f[k]; q.z = f[k + 1]; q.vx = f[k + 3]; q.vz = f[k + 4]; q.face = f[k + 5]; q.act = f[k + 6]; q.st = f[k + 10]; q.chg = this.chg && f[14 * PF + 8] === c.pid; q.ball = f[14 * PF + 8] === c.pid; if (coast) { const T = Math.min(.25, this.hist.length * DT); q.x += q.vx * T; q.z += q.vz * T; } else for (const h of this.hist) move(q, h.mx, h.mz, h.sp, DT);
    let dx = q.x + q.vx * this.acc - p.x, dz = q.z + q.vz * this.acc - p.z; const n = hyp(dx, dz), m = Math.min(1, 3 / (n || 1)); dx *= m; dz *= m; this.err.x += (dx - this.err.x) * Math.min(1, dt * 14); this.err.z += (dz - this.err.z) * Math.min(1, dt * 14); const w = this.w; p.x += this.err.x * w; p.z += this.err.z * w; p.vx += (q.vx - p.vx) * w; p.vz += (q.vz - p.vz) * w; p.face += wrap(q.face - p.face) * w;
    if (V.car === c.pid && V.ball.m === 'held') { V.ball.x += this.err.x * w; V.ball.z += this.err.z * w; }
  }
}
