// Procedural athlete animation. Pure maths: a view of one player in, 22 joint rotations out.
// Every joint value is degrees in body axes (x = pitch, y = twist, z = side), so poses read like directions to an actor.
import { ACT } from '../sim/core.js';
import { lerp, clamp, hyp, smooth, wrap } from '../sim/math.js';
import { gait, swing, stepLength } from './stride.js';
export const JOINTS = ['pelvis','spine1','spine2','spine3','neck','head','clavicle.L','upperarm.L','forearm.L','hand.L','clavicle.R','upperarm.R','forearm.R','hand.R','thigh.L','calf.L','foot.L','toe.L','thigh.R','calf.R','foot.R','toe.R'];
const N = 22, PEL = 0, SP1 = 1, SP2 = 2, SP3 = 3, NECK = 4, HEAD = 5, UAL = 7, FAL = 8, HL = 9, UAR = 11, FAR = 12, HR = 13, THL = 14, CAL = 15, FTL = 16, THR = 18, CAR = 19, FTR = 20;
export const POSE = N * 3 + 2; // + lift, + ground-mode
const LIFT = N * 3, GROUND = N * 3 + 1, D = Math.PI / 180, L1 = .456, L2 = .476, ANK = .082;
const set = (o, j, x, y = 0, z = 0) => { j *= 3; o[j] = x; o[j + 1] = y; o[j + 2] = z; };
const add = (o, j, x, y = 0, z = 0) => { j *= 3; o[j] += x; o[j + 1] += y; o[j + 2] += z; };
// forward = swing the arm ahead, out = away from the ribs, turn = rotate inward, bend = elbow
const armL = (o, fwd, out, turn, bend, wrist = 0) => { set(o, UAL, -fwd, -turn, out - 14); set(o, FAL, -bend); set(o, HL, -wrist); };
const armR = (o, fwd, out, turn, bend, wrist = 0) => { set(o, UAR, -fwd, turn, 14 - out); set(o, FAR, -bend); set(o, HR, -wrist); };
// The body model's legs are splayed by SPL degrees at rest. Taking that out here stands the feet under the hips, and the sole is always kept flat side to side.
const SPL = 6; const legL = (o, fwd, knee, out = 0, foot = null) => { set(o, THL, -fwd, 0, out - SPL); set(o, CAL, knee); set(o, FTL, foot ?? fwd - knee - o[0], 7, SPL - out); };
const legR = (o, fwd, knee, out = 0, foot = null) => { set(o, THR, -fwd, 0, SPL - out); set(o, CAR, knee); set(o, FTR, foot ?? fwd - knee - o[0], -7, out - SPL); };
const trunk = (o, lean, twist = 0, side = 0) => { set(o, SP1, lean * .4, twist * .3, side * .4); set(o, SP2, lean * .35, twist * .35, side * .3); set(o, SP3, lean * .25, twist * .35, side * .3); set(o, NECK, -lean * .35, -twist * .3); set(o, HEAD, -lean * .4, -twist * .45); };
const T = () => new Float32Array(POSE);
const mix = (a, b, w, from, to) => { for (let i = from; i < to; i++) a[i] += (b[i] - a[i]) * w; };
const UP0 = 3, UP1 = 14 * 3, LO0 = 14 * 3, LO1 = 22 * 3;
const key = (u, ...k) => { for (let i = 1; i < k.length; i++) if (u < k[i][0]) { const [a, x] = k[i - 1], [b, y] = k[i], t = clamp((u - a) / (b - a), 0, 1), s = t * t * (3 - 2 * t); return x + (y - x) * s; } return k[k.length - 1][1]; };
const tmp = T(), tgt = T();

export class Motion {
  constructor(id) { this.id = id; this.cur = T(); this.g = new Float32Array(67); this.air = 0; this.first = true; this.phase = id * .37 % 1; this.py = 1; this.bank = 0; this.lean = 0; this.hip = 0; this.vx = this.vz = 0; this.v = 0; this.act = 0; this.blend = 1; this.reach = 0; this.back = false; this.root = { pitch: 0, roll: 0, yaw: 0, y: 1 }; this.seed = (id * 7919 % 97) / 97; }
  // c: {ball holder?, qb pocket?, engaged?, ball position relative info, time}
  update(p, c, dt) {
    const o = tgt; o.fill(0); o[GROUND] = 1; const sf = Math.sin(p.face), cf = Math.cos(p.face);
    const k = 1 - Math.exp(-dt * 12); const kv = 1 - Math.exp(-dt * 22), ox = this.vx, oz = this.vz; if (this.first) { this.vx = p.vx; this.vz = p.vz; } this.vx += (p.vx - this.vx) * kv; this.vz += (p.vz - this.vz) * kv; const ax = dt > 0 && !this.first ? (this.vx - ox) / dt : 0, az = dt > 0 && !this.first ? (this.vz - oz) / dt : 0;
    const v = hyp(p.vx, p.vz); this.v += (v - this.v) * (1 - Math.exp(-dt * 20)); const s = this.v;
    const lat = clamp((ax * cf - az * sf) * 1.5, -26, 26), fore = clamp((ax * sf + az * cf) * 1.2, -20, 16); this.bank += (lat - this.bank) * k * .6; this.lean += (fore - this.lean) * k * .6;
    let rel = v > .6 ? wrap(Math.atan2(p.vx, p.vz) - p.face) : 0; if (Math.abs(rel) > 1.9) this.back = true; else if (Math.abs(rel) < 1.45) this.back = false; if (this.back) rel = wrap(rel + Math.PI);
    this.hip += (clamp(rel, -1.35, 1.35) - this.hip) * k; const hip = this.hip / D;
    this.quick = (this.quick || 0) + ((c.pocket ? smooth(6.6, 4.8, s) : 0) - (this.quick || 0)) * k; const qk = this.quick, step = stepLength(this.back ? Math.min(s, 3) : s) * (1 - .4 * qk) / (1 + .9 * smooth(.45, 1, this.hurry || 0)), dir = this.back ? -1 : 1; this.phase += dir * s * dt / (2 * step); const f = this.phase;
    const go = smooth(.25, 1.5, s), run = smooth(2.4, 5.8, s) * (this.back ? .35 : 1);
    // Recorded walk, jog and sprint, blended by speed. Standing still is a set stance.
    const idle = 1 - go, sway = Math.sin(c.time * 1.7 + this.seed * 9), stance = lerp(.35, 1, this.nr ?? 0), G = gait(this.g, this.back ? Math.min(s, 3) : s, f);
    for (let i = 0; i < N * 3; i++) o[i] = G[i] * go; this.air = G[66] * go * run * (1 - .8 * qk);
    if (qk > .01) for (const [t, ca, ft] of [[THL, CAL, FTL], [THR, CAR, FTR]]) { const a = o[t * 3], b = o[ca * 3]; o[t * 3] = lerp(a, a * .58 - 9, qk); o[ca * 3] = lerp(b, b * .5 + 15, qk); o[ft * 3] = lerp(o[ft * 3], -(o[t * 3] + o[ca * 3]) - o[0] + 6, qk * .7); } /* a passer: short, quick, low steps */ const tw = Math.cos((f - .79) * 6.2832);
    // Standing: weight on one leg, the other a little ahead and softer at the knee; lower, wider and even when the ball is about to be snapped.
    const soft = c.ball && c.ball.live && !c.has && c.ball.d < 26 ? .6 : 0; this.nr = (this.nr ?? (c.ready ? 1 : 0)); this.nr += ((c.ready ? 1 : soft) - this.nr) * (1 - Math.exp(-dt * 7)); const x = tmp, near = this.nr, sd = this.seed > .5 ? 1 : -1, lo = (fwd, k, w) => [lerp(fwd, 26 + fwd * .3, near), lerp(k, 44, near), w + 6 * near]; x[0] = o[0]; legL(x, ...lo(sd > 0 ? 9 : 0, sd > 0 ? 15 : 5, 3 + this.seed * 2)); legR(x, ...lo(sd > 0 ? 0 : 9, sd > 0 ? 5 : 15, 3 + (1 - this.seed) * 2)); for (let i = LO0; i < LO1; i++) o[i] += x[i] * idle;
    // Leaning into speed changes and corners; a flat-out runner stands taller than one still accelerating.
    const lean = this.lean * .9 - (this.back ? G[0] * go * .8 - 20 * go : 6 * smooth(6, 8.5, s)) + idle * (4 + 14 * stance + sway * .8);
    add(o, SP1, lean * .4, -hip * .32, 0); add(o, SP2, lean * .35, -hip * .32, this.bank * .35); add(o, SP3, lean * .25, -hip * .36); add(o, NECK, -lean * .35); add(o, HEAD, -lean * .4 - G[0] * go * .35, 0, this.bank * .4); add(o, PEL, lean * .25, hip, -this.bank);
    // Run tall: the lean comes from the ankles, not from folding at the waist with the hips left behind.
    { const w = go * (this.back ? 0 : 1), cut = o[PEL * 3] - lerp(o[PEL * 3], clamp(o[PEL * 3] * .3, -4, 5) + Math.max(0, this.lean) * .55, w); o[PEL * 3] -= cut; o[THL * 3] += cut; o[THR * 3] += cut; const sum = o[SP1 * 3] + o[SP2 * 3] + o[SP3 * 3], want = lerp(sum, clamp(sum * .5 + 7 + Math.max(0, this.lean) * .45, 5, 27), w), dl = want - sum; o[SP1 * 3] += dl * .4; o[SP2 * 3] += dl * .35; o[SP3 * 3] += dl * .25; o[HEAD * 3] -= (dl - cut) * .7; }
    // Arms: hanging loose when standing, driving opposite the legs when moving.
    { const al = lerp(lean * .5 + 1 + sway, lean * .6 + 16, near), S1 = swing(this.s1 ||= [], f, s), S2 = swing(this.s2 ||= [], f + .5, s); armL(x, al + 2 - 2 * near, 11 + 4 * near, 12 + 10 * near, lerp(15 + this.seed * 8, 52, near)); armR(x, al - 1 + 4 * near, 11 + 4 * near, 12 + 10 * near, lerp(21 - this.seed * 7, 48, near)); for (const j of [UAL, FAL, HL, UAR, FAR, HR]) for (let c = 0; c < 3; c++) x[j * 3 + c] *= idle; const y = this.yy ||= T(); armL(y, S1[0] + lean * .5, S1[1], S1[2], S1[3]); armR(y, S2[0] + lean * .5, S2[1], S2[2], S2[3]); for (const j of [UAL, FAL, HL, UAR, FAR, HR]) for (let c = 0; c < 3; c++) o[j * 3 + c] = x[j * 3 + c] + y[j * 3 + c] * go; o[6 * 3] = o[6 * 3 + 1] = o[6 * 3 + 2] = o[10 * 3] = o[10 * 3 + 1] = o[10 * 3 + 2] = 0; }
    // Cutting or braking: the hips sink, the feet go wider and the chest comes over the knees.
    { const w = smooth(3.5, 11, Math.hypot(this.bank / 1.5, Math.min(0, this.lean) / 1.2)) * (c.eng || c.pocket ? .3 : 1); this.sink = (this.sink || 0) + (w - (this.sink || 0)) * (1 - Math.exp(-dt * 14)); const n = this.sink; if (n > .01) { for (const [t, s] of [[THL, 1], [THR, -1]]) { add(o, t, -19 * n, 0, s * 7 * n); add(o, t + 1, 36 * n); add(o, t + 2, -17 * n, 0, -s * 7 * n); } add(o, SP1, 5 * n); add(o, SP2, 4 * n); add(o, HEAD, -7 * n); add(o, UAL, 0, 0, 9 * n); add(o, UAR, 0, 0, -9 * n); } }
    this.carry(o, p, c, tw * go, run);
    this.action(o, p, c, dt);
    // Reach for a pass that is about to arrive.
    const B = c.ball; { // eyes, then shoulders, follow the ball
      const see = B && B.x !== undefined && !c.has && !p.act && !c.eng && !c.ready && B.d < 24 && B.d > .8, a = see ? wrap(Math.atan2(B.x - p.x, B.z - p.z) - p.face - this.hip * .3) / D : 0, w = see ? (B.live && B.eta < 1.5 ? 1 : .55) * smooth(150, 105, Math.abs(a)) : 0, ty = clamp(a, -78, 78) * w, tp = see ? clamp(Math.atan2(B.y - 1.7, Math.max(1.2, B.d)) / D, -14, 48) * w : 0, k = 1 - Math.exp(-dt * 7); this.ly = (this.ly || 0) + (ty - (this.ly || 0)) * k; this.lp = (this.lp || 0) + (tp - (this.lp || 0)) * k; add(o, SP3, -this.lp * .1, this.ly * .16); add(o, NECK, -this.lp * .35, this.ly * .3); add(o, HEAD, -this.lp * .45, this.ly * .42); }
    let want = 0, hi = 0, side = 0; if (B && B.live && !c.has && (p.act === ACT.NONE || p.act === ACT.JUMP) && B.eta < .5 && B.d < 6) { want = smooth(.5, .16, B.eta) * smooth(5, 2.5, B.d); hi = clamp((B.y - p.y - 1.25) / 1, -.7, 1); side = clamp(wrap(Math.atan2(B.x - p.x, B.z - p.z) - p.face), -1.5, 1.5) / D; }
    this.reach += (want - this.reach) * (1 - Math.exp(-dt * 13)); if (want) { this.rh = hi; this.rs = side; } if (this.reach > .02) { const r = tmp; r.set(o); this.hands(r, this.rh || 0, this.rs || 0); mix(o, r, this.reach, UP0, UP1); }
    // The shoulder blade lifts and swings with a raised arm.
    for (const [c, u, s] of [[6, UAL, 1], [10, UAR, -1]]) { const h = clamp(-o[u * 3] - 55, 0, 110), out = clamp(s * o[u * 3 + 2] - 20, 0, 80); set(o, c, -h * .36, -s * h * .10, s * (h * .30 + out * .35)); o[u * 3] += h * .30; o[u * 3 + 2] -= s * out * .35; }
    // settle
    if (p.act !== this.act) { this.act = p.act; this.blend = 0; } this.blend = Math.min(1, this.blend + dt * 5); const rate = 16 + 30 * this.blend + 160 * smooth(.6, 1, this.blend), w = this.first ? 1 : 1 - Math.exp(-dt * rate); this.first = false; const cur = this.cur; for (let i = 0; i < POSE; i++) cur[i] += (o[i] - cur[i]) * w;
    // plant the lower foot on the turf
    const pp = cur[0], drop = (t, ca, ft) => { const a = (cur[t * 3] + pp) * D, kk = a + cur[ca * 3] * D, tt = kk + cur[ft * 3] * D; return (L1 * Math.cos(a) + L2 * Math.cos(kk)) * Math.cos((cur[t * 3 + 2]) * D) + ANK + Math.max(0, Math.sin(tt)) * .15 + Math.max(0, -Math.sin(tt)) * .05; };
    const h = Math.max(drop(THL, CAL, FTL), drop(THR, CAR, FTR)) - .012; this.py = h > this.py ? h : Math.max(h, this.py - dt * 5); const g = cur[GROUND];
    this.root.y = (this.py + this.air) * g + cur[LIFT] * (1 - g) + p.y; return cur;
  }
  carry(o, p, c, tw, run) {
    if (!c.has) return; if (c.pocket) { trunk(o, 6, -14); set(o, PEL, 2, o[1], o[2]); armL(o, 40, 6, 42, 96); armR(o, 34, 14, 34, 108); return; }
    armR(o, 6 + tw * 10, 16, 34, 112, 12); if (c.danger) armL(o, 26, 8, 56, 104); // both hands on it in traffic
  }
  hands(o, hi, side) { const f = 82 + hi * 82, t = clamp(side, -70, 70); add(o, SP2, -hi * 8, t * .3); add(o, SP3, -hi * 8, t * .3); set(o, HEAD, -hi * 26, t * .35); const wide = 4 + Math.max(0, hi) * 17; armL(o, f, wide - clamp(-side, -30, 30) * .2, 16 - Math.max(0, hi) * 14, 26 - hi * 10, -20); armR(o, f, wide, 16 - Math.max(0, hi) * 14, 26 - hi * 10, -20); }
  action(o, p, c, dt) {
    const a = p.act, t = p.at, A = ACT, x = tmp;
    const up = (w = 1) => mix(o, x, w, UP0, UP1), lo = (w = 1) => mix(o, x, w, LO0, LO1), pel = () => { o[0] = x[0]; o[1] = x[1]; o[2] = x[2]; }; if (!a && !c.eng) return; x.set(o);
    if (c.eng && (!a || a === A.SHED)) { const sf = Math.sin(p.face), cf = Math.cos(p.face), fw = clamp((p.vx * sf + p.vz * cf) * 7, -15, 13); this.drv = (this.drv || 0) + (fw - (this.drv || 0)) * (1 - Math.exp(-dt * 6.3)); const pump = Math.sin(c.time * 5.2 + this.id * 2) * 3 + Math.sin(c.time * 8.3 + this.id) * 1.5; trunk(x, 15 + this.drv * .6 + pump * .5, pump, -11); set(x, HEAD, -14, 0, -5); set(x, PEL, 11, o[1] * .4, 0); armL(x, 74 + pump, 6, 16, 42, -40); armR(x, 74 - pump, 6, 16, 42, -40); // short, wide, choppy steps: one foot always down and pushing
      const st = this.bp = ((this.bp ?? this.seed) + dt * (1.7 + .75 * Math.min(3, this.v))) % 1, hop = u => u < .4 ? Math.sin(u / .4 * Math.PI) : 0, l = hop(st), r = hop((st + .5) % 1), dr = this.drv * .6; legL(x, 42 + l * 14 - dr, 64 + l * 26, 15); legR(x, 20 + r * 14 - dr, 60 + r * 26, 15); up(); lo(); pel(); return; }
    switch (a) {
      case A.STANCE: { const b = Math.sin(c.time * 1.9 + this.seed * 20), h = Math.sin(c.time * .8 + this.seed * 31); set(x, PEL, 66, 0, 0); trunk(x, 18 + b * 1.2); set(x, NECK, -26); set(x, HEAD, -34 + b * 1.5, h * 9); armR(x, 84, 2, 8, 4); armL(x, 50, 10, 30, 80); legL(x, 114, 98, 9); legR(x, 98, 96, 9, -32); up(); lo(); pel(); break; }
      case A.READY: { const off = c.wr; trunk(x, off ? 16 : 20, 0); set(x, HEAD, -14); set(x, PEL, off ? 10 : 12, 0, 0); // alive while he waits: breathing, shifting his weight, loose hands, eyes going from man to man
        const T = c.time + this.seed * 40, br = Math.sin(T * 1.9), sh = Math.sin(T * 1.05) * .7 + Math.sin(T * 2.3) * .3, s = br * 3, s2 = Math.sin(T * 1.4 + 1) * 6, look = Math.sin(T * .62) * .6 + Math.sin(T * 1.37) * .4; trunk(x, (off ? 16 : 20) + br * 1.6, sh * 5, sh * 2.5); set(x, HEAD, -14 - br, look * (off ? 12 : 22) - sh * 3); set(x, PEL, off ? 10 : 12, 0, -sh * 2.4); armL(x, 22 + s + s2, 10, 24, (off ? 50 : 62) + s2); armR(x, 22 + s - s2, 10, 24, (off ? 50 : 62) - s2); if (off) { legL(x, 40, 46, 2); legR(x, -8, 26, 2, 14); } else { legL(x, 38 + sh * 5, 52 + sh * 9, 12); legR(x, 38 - sh * 5, 52 - sh * 9, 12); } up(); lo(); pel(); break; }
      case A.CENTER: { const b = Math.sin(c.time * 1.8 + 2), h = Math.sin(c.time * .7) * .6 + Math.sin(c.time * 1.6) * .4; trunk(x, 26 + b * 1.4); set(x, HEAD, -22 - b, h * 20); set(x, PEL, 14, 0, 0); armL(x, 58, 0, 20, 26); armR(x, 58, 0, 20, 26); legL(x, 40, 54, 10); legR(x, 40, 54, 10); up(); lo(); pel(); break; }
      case A.THROW: { const w = key(t, [0, 0], [.13, 1], [.2, 1.55], [.27, 2.2], [.42, 2.6]); // cock, whip, follow through
        const tw = key(w, [0, -14], [1, -46], [1.55, 8], [2.2, 40], [2.6, 30]); trunk(x, key(w, [0, 4], [1, -8], [2.2, 20], [2.6, 14]), tw, key(w, [0, 0], [1.5, 10], [2.6, 0])); set(x, HEAD, 0, -tw * .8);
        armR(x, key(w, [0, 30], [1, -6], [1.55, 116], [2.2, 92], [2.6, 40]), key(w, [0, 24], [1, 96], [1.55, 44], [2.2, 14], [2.6, 0]), key(w, [0, 30], [1, -66], [1.55, 0], [2.6, 30]), key(w, [0, 106], [1, 102], [1.55, 52], [2.2, 12], [2.6, 34]), key(w, [1, 20], [2.2, -45], [2.6, 0])); armL(x, key(w, [0, 40], [1, 74], [2.2, 10]), key(w, [0, 8], [1, 28], [2.2, 18]), 26, key(w, [0, 90], [1, 24], [2.2, 90])); legL(x, key(w, [0, 10], [1, 34], [2.2, 22]), key(w, [0, 20], [1, 22], [2.2, 34]), 4); legR(x, key(w, [0, 6], [1, -10], [2.2, -20]), key(w, [0, 24], [1, 26], [2.2, 30]), 4, key(w, [1, 0], [2.2, 24])); up(); lo(.75 * (1 - smooth(3, 7, this.v))); break; }
      case A.CATCH: { const w = 1 - smooth(.16, .42, t); if (w > 0) { this.hands(x, p.ad ? .9 : clamp(this.rh ?? 0, -.5, .8), (this.rs || 0) * .6); const pull = smooth(.02, .3, t); add(x, FAL, -70 * pull); add(x, FAR, -70 * pull); add(x, UAL, 40 * pull); add(x, UAR, 40 * pull); up(w); } break; }
      case A.JUMP: { const u = t / .66; this.hands(x, .95, (this.rs || 0) * .5); legL(x, key(u, [0, 30], [.25, -6], [.7, 14], [1, 34]), key(u, [0, 50], [.25, 34], [.7, 30], [1, 52]), 4, 20); legR(x, key(u, [0, 30], [.25, 34], [.7, 18], [1, 34]), key(u, [0, 50], [.25, 72], [.7, 40], [1, 52]), 4, 20); up(smooth(0, .15, u) * (1 - smooth(.85, 1, u))); lo(.9); break; }
      case A.SWAT: { const u = t / .5; trunk(x, 2, 20); armR(x, key(u, [0, 60], [.3, 170], [.7, 90], [1, 30]), 8, 0, key(u, [0, 60], [.3, 10], [1, 40]), key(u, [.2, 40], [.6, -50])); up(1 - smooth(.7, 1, u)); break; }
      case A.DIVE: { const u = clamp(t / .46, 0, 1); set(x, PEL, key(u, [0, 34], [.5, 74], [1, 86]), 0, 0); trunk(x, -10); set(x, HEAD, -34); if (c.has) { armR(x, 10, 12, 30, 118); armL(x, 150, 14, 0, 14); } else { armL(x, 158, 12, 4, 12); armR(x, 158, 12, 4, 12); } legL(x, -8, key(u, [0, 40], [1, 12]), 5, 40); legR(x, -20, key(u, [0, 14], [1, 26]), 5, 40); x[GROUND] = 0; x[LIFT] = key(u, [0, .86], [.35, .82], [1, .24]); mix(o, x, 1, 0, POSE); break; }
      case A.JUKE: { const s = p.ad, u = t / .36, w = Math.sin(Math.min(1, u) * Math.PI); x[2] += -s * 20 * w; trunk(x, 16, -s * 20 * w, s * 16 * w); if (s > 0) { legR(x, 16, 40, 26 * w, -10); legL(x, 48, 70, 2); } else { legL(x, 16, 40, 26 * w, -10); legR(x, 48, 70, 2); } armL(x, 40, 46 * w + 10, 0, 60); if (!c.has) armR(x, 40, 46 * w + 10, 0, 60); up(w); lo(w); o[2] = x[2]; break; }
      case A.SPIN: { const u = clamp(t / .5, 0, 1); trunk(x, 22, p.ad * 20); armL(x, 30, 10, 56, 110); armR(x, 20, 10, 50, 116); legL(x, 24 + Math.sin(u * 9) * 24, 50, 5); legR(x, 24 - Math.sin(u * 9) * 24, 50, 5); up(); lo(.8); break; }
      case A.STIFF: { const s = p.ad || 1, u = t / .55, w = smooth(0, .15, u) * (1 - smooth(.75, 1, u)); trunk(x, 16, s * 14, s * 6); if (c.has || s > 0) armL(x, 102, 20, 0, 10, -50); else armR(x, 102, 20, 0, 10, -50); up(w); break; }
      case A.TRUCK: { const u = t / .5, w = smooth(0, .2, u) * (1 - smooth(.7, 1, u)); trunk(x, 46, 16); set(x, HEAD, -26); armL(x, 40, 8, 60, 116); armR(x, 24, 8, 44, 118); up(w); o[0] += 14 * w; break; }
      case A.HURDLE: { const u = t / .6; trunk(x, 24); legL(x, key(u, [0, 40], [.35, 98], [.7, 70], [1, 24]), key(u, [0, 60], [.35, 60], [.7, 20], [1, 24]), 6, 0); legR(x, key(u, [0, -10], [.4, -16], [.75, 40], [1, 30]), key(u, [0, 40], [.4, 108], [.75, 90], [1, 40]), 8, 10); armL(x, 50, 50, 0, 40); lo(); up(.6); break; }
      case A.LUNGE: { const u = t / .42, w = smooth(0, .25, u) * (1 - smooth(.8, 1, u) * .5); trunk(x, 40); set(x, HEAD, -30); armL(x, 84, 30, 24, 28); armR(x, 84, 30, 24, 28); up(w); o[0] += 14 * w; break; }
      case A.TACKLED: { const s = p.ad, u = clamp(t / .5, 0, 1), fall = u * u * (3 - 2 * u); set(x, PEL, (s > 0 ? 88 : -86) * fall, o[1] * .3, (this.seed - .5) * 40 * fall); trunk(x, s > 0 ? -8 * fall + 12 * (1 - fall) : 16); set(x, HEAD, s > 0 ? -22 : 20); const wrapd = c.tackler ? 1 : 0; if (c.has && !wrapd) { armR(x, 20, 16, 40, 116); armL(x, s > 0 ? 70 : 34, 30, 20, 50); } else if (wrapd) { armL(x, 86, 26, 44, 44); armR(x, 86, 26, 44, 44); } else { armL(x, s > 0 ? 80 : 26, 34, 14, 55); armR(x, s > 0 ? 70 : 32, 34, 14, 62); } legL(x, 14 * (1 - fall) + (s > 0 ? -4 : 9) * fall, 40 * (1 - fall) + (8 + this.seed * 14) * fall, 9, 26); legR(x, -10 * (1 - fall) + (s > 0 ? 4 : 8) * fall, 30 * (1 - fall) + 16 * this.seed, 9, 26); x[GROUND] = 0; x[LIFT] = key(u, [0, .92], [.35, .72], [.8, .2], [1, .19]); mix(o, x, 1, 0, POSE); this.down = s; break; }
      case A.DOWN: { set(x, PEL, 88, 0, 0); trunk(x, -10); set(x, HEAD, -24); if (c.has) { armR(x, 14, 14, 36, 116); armL(x, 140, 30, 0, 30); } else { armL(x, 146, 24, 0, 26); armR(x, 146, 24, 0, 26); } legL(x, -4, 8, 7, 44); legR(x, 6, 15, 7, 44); x[GROUND] = 0; x[LIFT] = .2; mix(o, x, 1, 0, POSE); this.down = 1; break; }
      case A.GETUP: { const u = clamp(t / .65, 0, 1), s = this.down || 1; const r = 1 - smooth(.1, .9, u); set(x, PEL, s * 86 * r, 0, 0); trunk(x, 30 * Math.sin(u * 3.14)); if (s > 0) { armL(x, 96 * r + 10, 14, 10, 30); armR(x, 96 * r + 10, 14, 10, 30); } else { armL(x, -40 * r, 24, 0, 24); armR(x, -40 * r, 24, 0, 24); } const w = Math.sin(u * 3.1416); legL(x, 88 * w + 14, 110 * w + 20, 6); legR(x, 24 * w + 10, 96 * w + 20, 6); x[GROUND] = smooth(.55, .95, u); x[LIFT] = key(u, [0, .2], [.5, .5], [1, .9]); mix(o, x, 1, 0, POSE); break; }
      case A.STUMBLE: { const u = t / .8, w = Math.sin(clamp(u, 0, 1) * 3.1416), s = p.ad || 1; trunk(x, 34 * w, s * 24 * w, s * 14 * w); armL(x, 40, 70 * w + 10, 0, 40); armR(x, 20, 70 * w + 10, 0, 40); up(w); o[0] += 18 * w; o[2] += -s * 18 * w; break; }
      case A.SHED: { const u = t / .34, w = Math.sin(clamp(u, 0, 1) * 3.1416), s = p.ad || 1; trunk(x, 18, s * 34 * w); if (s > 0) { armR(x, 40 + 120 * w, 20, 0, 30); armL(x, 30, 20, 40, 80); } else { armL(x, 40 + 120 * w, 20, 0, 30); armR(x, 30, 20, 40, 80); } up(w); break; }
      case A.KICK: { const u = t; const w = key(u, [0, 0], [.24, 1], [.42, 2], [.55, 3], [.7, 3.4]); trunk(x, key(w, [0, 12], [1, 8], [2, 14], [3, 24]), key(w, [1, -20], [3, 24])); legR(x, key(w, [0, 10], [1, -44], [2, 34], [3, 96], [3.4, 50]), key(w, [0, 30], [1, 92], [2, 22], [3, 8], [3.4, 40]), 2, 18); legL(x, key(w, [0, 20], [1, 18], [2, 0], [3, -8]), key(w, [0, 30], [1, 26], [2, 14], [3, 10]), 2); armL(x, key(w, [0, 20], [1, 90], [3, 20]), 46, 0, 20); armR(x, key(w, [0, 20], [1, -30], [3, 40]), 40, 0, 30); { const k = smooth(0, .12, t); up(k); lo(k); } break; }
      case A.HAND: { armR(x, 46, 40, -20, 24); up(1 - smooth(.6, 1, t / .3)); break; }
      case A.CELE: { const st = Math.floor(this.seed * 3), b = Math.sin(c.time * 7 + this.seed * 6), h = Math.max(0, Math.sin(c.time * 5.5 + this.seed * 6)); if (st === 0) { trunk(x, -6); armL(x, 160 + b * 8, 24, 0, 14); armR(x, 160 - b * 8, 24, 0, 14); legL(x, 10 + h * 20, 20 + h * 30, 6); legR(x, 10 + h * 20, 20 + h * 30, 6); x[GROUND] = 1; } else if (st === 1) { trunk(x, 4, b * 22, b * 6); armL(x, 70 + b * 60, 40, 0, 80); armR(x, 70 - b * 60, 40, 0, 80); legL(x, 22 + b * 16, 34 + b * 18, 12); legR(x, 22 - b * 16, 34 - b * 18, 12); } else { trunk(x, -10, 0); armL(x, 30, 78, 30, 104 + b * 14); armR(x, 30, 78, 30, 104 + b * 14); legL(x, 14, 26, 14); legR(x, 14, 26, 14); } up(); lo(); o[0] = 0; o[LIFT] = 0; if (st === 0) this.hop = h * .28; else this.hop = 0; break; }
    }
  }
}
export function spinYaw(p) { return p.act === ACT.SPIN ? p.ad * smooth(0, 1, clamp(p.at / .5, 0, 1)) * Math.PI * 2 : 0; }

// Relaxed standing poses for the bench.
export function posed(name) {
  const o = T(); set(o, HEAD, -2); trunk(o, 3); legL(o, 3, 7, 5); legR(o, -4, 5, 7);
  if (name === 'stand') { armL(o, 6, 9, 14, 18); armR(o, 2, 10, 14, 14); } else if (name === 'hips') { trunk(o, 1, 6); armL(o, -16, 40, 62, 84); armR(o, -16, 40, 62, 84); } else if (name === 'folded') { trunk(o, 0, -8); armL(o, 4, 10, 14, 22); armR(o, -16, 40, 62, 84); } // one hand on the hip
  else if (name === 'lean') { trunk(o, 30); legL(o, 20, 34, 7); legR(o, 16, 32, 8); armL(o, 48, 9, 20, 24); armR(o, 48, 9, 20, 24); } else { trunk(o, -5); armL(o, 162, 18, 0, 22); armR(o, 156, 20, 0, 30); }
  return o;
}
