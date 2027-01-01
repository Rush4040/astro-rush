import { clamp, hyp, dist, rnd, gauss, smooth } from './math.js';
import { ACT, BTN, DT, dirOf, facing, flightTime, free, intercept, isDown, leadPoint, possTeam, routeMove, seek, timeTo, topSpeed } from './core.js';
import { OFFENSE, DEFENSE, byId } from './playbook.js';

export const DIFF = [
  { name:'Rookie',  react:.42, read:1.5, move:.5, pick:.62, shed:.8,  spd:.965 },
  { name:'Pro',     react:.28, read:1.0, move:1,  pick:1,   shed:1,   spd:1 },
  { name:'All-Pro', react:.19, read:.6,  move:1.5,pick:1.2, shed:1.12,spd:1.015 },
];
const enemies = (g, p) => g.p.filter(q => q.team !== p.team);
const nearest = (list, p) => { let b = null, m = 1e9; for (const q of list) { const d = dist(p, q); if (d < m) { m = d; b = q; } } return b; };
const still = { mx: 0, mz: 0, sp: false };

/* ---------- ball carrier ---------- */
export function runLane(g, p) {
  const d = dirOf(p.team), foes = enemies(g, p).filter(q => !isDown(q)), bias = p.lane;
  let best = -1e9, bx = 0, bz = d;
  for (let i = -5; i <= 5; i++) {
    const a = i * .27, sx = Math.sin(a), sz = Math.cos(a) * d; let s = Math.cos(a) * 3.2;
    for (const h of [1.4, 3.2, 5.5]) {
      const x = p.x + sx * h, z = p.z + sz * h;
      if (Math.abs(x) > 16.8) s -= (Math.abs(x) - 16.8) * 3;
      for (const q of foes) {
        const w = q.eng >= 0 ? .5 : q.act === ACT.STUMBLE ? .3 : 1, t = h / 8.5, qx = q.x + q.vx * t * .7, qz = q.z + q.vz * t * .7, dd = hyp(x - qx, z - qz);
        if (dd < 3.4) s -= (3.4 - dd) * w * (h < 2 ? 1.5 : h < 4 ? 1.1 : .55);
      }
      for (const m of g.p) if (m.team === p.team && m !== p && hyp(x - m.x, z - m.z) < .95) s -= .9;
    }
    if (bias !== undefined && (p.z - g.los) * d < .6) s -= Math.abs(x0(p, sx, sz, g, d) - bias) * (Math.abs(bias - g.bx) < 5 ? 1 : .6);
    s += (sx * p.vx + sz * p.vz) * .16;
    if (s > best) { best = s; bx = sx; bz = sz; }
  }
  return { mx: bx, mz: bz, sp: true };
}
const x0 = (p, sx, sz, g, d) => { const t = Math.max(0, (g.los - p.z) * d); return p.x + (Math.abs(sz) > .2 ? sx / Math.abs(sz) : sx * 4) * Math.min(t, 6); };
function carrierBtn(g, p) {
  if (p.cd > 0 || p.act || p.st < 18) return 0;
  const k = g.cpu(p.team), d = dirOf(p.team);
  for (const q of g.p) {
    if (q.team === p.team || isDown(q) || q.eng >= 0) continue;
    const r = dist(p, q); if (r > 2.5 || facing(p, q) < .1) continue;
    if (rnd(g) > 2.6 * k.move * DT) continue;
    if (q.act === ACT.DIVE) return BTN.H;
    const u = rnd(g); if (p.r.str > 72 && u < .4) return BTN.C;
    return u < .7 ? BTN.A : u < .9 || p.r.str < 74 ? BTN.B : BTN.Q;
  }
  if ((g.first - p.z) * d > 0 && (g.first - p.z) * d < 1.8 && g.live.t > 1) { const q = nearest(enemies(g, p).filter(free), p); if (q && dist(p, q) < 1.6 && rnd(g) < .05) return BTN.D; }
  return 0;
}

/* ---------- quarterback ---------- */
export function openness(g, qb, r, type) {
  const L = leadPoint(qb, r, type), dx = L.x - qb.x, dz = L.z - qb.z, n = hyp(dx, dz) || 1; let m = 3;
  for (const q of g.p) {
    if (q.team === qb.team || isDown(q)) continue;
    m = Math.min(m, timeTo(q, L.x, L.z, .8) + .3 - L.T);
    const s = ((q.x - qb.x) * dx + (q.z - qb.z) * dz) / n, off = Math.abs((q.x - qb.x) * dz - (q.z - qb.z) * dx) / n;
    if (s > 1.5 && s < n - 1.2 && off < 1.8 && q.eng < 0) { const h = type === 'lob' ? (s < 5 || s > n - 5 ? 1 : 0) : 1; m -= h * (1.8 - off) * .38; }
  }
  return { m, x: L.x, z: L.z, d: n, T: L.T };
}
function quarterback(g, p, human) {
  const L = g.live, d = dirOf(p.team), play = byId[g.play], deep = play.form === 'gun' || play.form === 'trips' || play.form === 'bunch' || play.form === 'empty' ? 6.6 : 7.4;
  const rush = g.p.filter(q => q.team !== p.team && q.eng < 0 && !isDown(q)); const near = nearest(rush, p), nd = near ? dist(near, p) : 99;
  let tx = g.bx, tz = g.los - deep * d;
  if (play.screen) tz = g.los - 7.6 * d;
  if (play.pa && L.t < 1.05) { tx = g.bx + .8 * g.flip * d; tz = g.los - 5.2 * d; }
  const m = seek(p, tx, tz, L.t < .9, 1.2); m.fx = p.x; m.fz = p.z + d * 10;
  if (human) return m;
  const k = g.cpu(p.team), pressure = nd < 3.2;
  if (nd < 4 && near) { const ax = p.x - near.x; m.mx += clamp(Math.sign(ax || 1) * (4 - nd) * .5, -.9, .9); m.mz += (near.z - p.z) * d > 0 ? -.15 * d : .5 * d; m.sp = nd < 2.4; }
  p.think = (p.think || 0) - DT;
  if (p.scram) {
    if ((g.los - p.z) * d < 1 || rnd(g) < .004) { /* commit */ }
    const r = runLane(g, p); if ((g.los - p.z) * d > 1.2 && rnd(g) < .06) { const o = best(g, p, play); if (o && o.m > .15) return throwTo(o, m); } return r;
  }
  const free1 = near && nd < 6.5 && (near.z - g.los) * d < .8, min = (play.screen ? 1.2 : free1 ? .7 : play.pa ? 1.45 : .95) + (g.ctl.length ? .3 : 0);
  if (L.t > min && p.think <= 0) {
    p.think = .1 + .06 * k.read; const o = best(g, p, play, free1 ? .7 : 0); if (!o) { if (nd < 2 && L.t > 1.3 && rnd(g) < .3) p.scram = true; return m; }
    if (play.screen && o.id === p.team * 7 + 1 && o.m > -.45) return throwTo(o, m);
    const hot = free1, late = smooth(1.3, 3.1, L.t), need = .26 - late * .5 - (pressure ? .16 : 0) - (hot ? .2 : 0) + gauss(g) * .1 * k.read;
    if (o.m > need) return throwTo(o, m);
    if (nd < 2.9 && L.t > 1 || L.t > 3.8) {
      if (o.m > -.2) return throwTo(o, m);
      const r = rnd(g); if (r < .3) p.scram = true; else if (r < .62) m.cmd = { t:'away' };
    }
  }
  return m;
}
const throwTo = (o, m) => { m.cmd = { t:'throw', to:o.id, type:o.type }; return m; };
function best(g, p, play, hot = 0) {
  let b = null; const togo = (g.first - g.los) * dirOf(p.team);
  (play.read || [1, 2, 3]).forEach((s, i) => {
    const r = g.p[p.team * 7 + s]; if (!r.rt || isDown(r)) return;
    const prog = g.live.t + hot - .85 - i * .33; if (prog < 0) return;
    for (const type of ['touch', 'bullet', 'lob']) {
      const o = openness(g, p, r, type); if (o.d > 46 || type === 'lob' && o.d < 14 || type === 'bullet' && o.d > 34) continue;
      const gain = (o.z - g.los) * dirOf(p.team); if (Math.abs(o.x) > 17.2) continue;
      const v = Math.min(o.m, .75) + clamp(gain, -4, 26) * .0085 + (g.down >= 3 && gain > togo ? .08 : 0) - i * .025 - (o.d > 26 ? .1 : 0);
      if (!b || v > b.v) b = { id: r.id, type, v, m: Math.min(o.m, .75) + clamp(gain - 3, -4, 15) * .008 - (o.d > 26 ? .1 : 0) };
    }
  }); return b;
}

/* ---------- blocking ---------- */
// The lead blocker has one job until it is done: the linebacker.
export const leadOn = g => { const q = g.p[(1 - g.off) * 7 + 1], b = g.p[g.off * 7 + g.lead]; return g.lead >= 0 && g.live.kind === 'scrim' && !g.live.turnover && !isDown(q) && !isDown(b) && (q.eng < 0 || q.eng === b.id) && (g.car < 0 || (q.z - g.p[g.car].z) * dirOf(g.off) > -1); };
// A person on defense who runs straight at the passer. Without this nobody had him, and it was a sack every single time.
export function rusher(g) {
  const L = g.live, q = g.p[g.off * 7], d = dirOf(g.off); if (L.kind !== 'scrim' || L.thrown || L.ran || L.caught || L.turnover || g.car !== q.id || L.t > 3.2) return null;
  for (const c of g.ctl) { const p = g.p[c.pid]; if (c.gone || c.idle > .5 || p.team === g.off || p.slot >= 4 || isDown(p) || (p.z - g.los) * d > 9) continue; const e = dist(p, q) || 1; if ((p.vx * (q.x - p.x) + p.vz * (q.z - p.z)) / e > 3) return p; }
  return null;
}
function blockMove(g, p, aim) {
  // Stand between the assigned man and whoever has the ball.
  const c = g.car >= 0 ? g.p[g.car] : null, d = dirOf(p.team); let t = p.bt >= 0 ? g.p[p.bt] : null;
  const mine = q => q.slot === 1 && g.lead >= 0 && leadOn(g), taken = q => p.slot !== g.lead && mine(q) || g.p.some(m => m.team === p.team && m !== p && m.bt === q.id);
  if (t && (isDown(t) || t.eng >= 0 && t.eng !== p.id || dist(p, t) > (p.pick ? 15 : 9))) t = null; if (p.slot === g.lead && leadOn(g)) { t = g.p[(1 - g.off) * 7 + 1]; p.bt = t.id; } else if (t && t.slot === 1 && p.slot !== g.lead && t.eng !== p.id && leadOn(g)) t = null;
  if (!t) {
    let m = 1e9; p.bt = -1;
    for (const q of g.p) {
      if (q.team === p.team || isDown(q) || q.eng >= 0 || taken(q)) continue;
      if (p.slot === 2 && q.slot >= 4 && g.lead >= 0 && byId[g.play].pull && g.live.t < 1.6) continue; // power: the wing takes the man outside, the guard has the end
      if (aim === 'pass' && p.slot < 4 && (q.slot >= 4 ? g.live.t < .7 : (q.z - g.los) * d > 3.6)) continue; // backs help with whoever the line leaves
      const cd = c ? dist(q, c) : 0, ahead = c ? (q.z - c.z) * d : 1; if (aim === 'run' && ahead < -1.5) continue;
      const s = dist(p, q) + cd * .45 + (aim === 'pass' && (q.z - g.los) * d > 3.5 ? 6 : 0) + (p.lane0 !== undefined ? Math.abs(q.x - p.lane0) * .5 : 0);
      if (s < m) { m = s; t = q; }
    }
    if (t && m < (aim === 'pass' ? 9 : 16)) p.bt = t.id; else t = null;
  }
  if (!t) { if (aim === 'pass') { const m = seek(p, p.hx, g.los - 1.7 * d, false); m.fx = p.x; m.fz = p.z + d * 9; return m; } return c ? seek(p, c.x + (p.x > c.x ? 1.6 : -1.6), c.z + d * 6, true) : still; }
  p.want = t.id;
  const hole = byId[g.play]?.run && g.live.kind === 'scrim' && g.lane !== undefined && !g.live.turnover && (!c || (c.z - g.los) * d < 0), k = aim === 'pass' ? .9 : .5, gx = hole ? (g.lane + (c ? c.x : g.bx)) / 2 : c ? c.x : g.bx, gz = hole ? g.los - 2.5 * d : c ? c.z : g.los - 7 * d, ex = t.x + t.vx * .18, ez = t.z + t.vz * .18, dx = gx - ex, dz = gz - ez, n = hyp(dx, dz) || 1;
  const m = seek(p, ex + dx / n * k, ez + dz / n * k, aim !== 'pass' || dist(p, t) > 3, aim === 'pass' ? .8 : 0); if (aim === 'pass') { m.fx = t.x; m.fz = t.z; } return m;
}

/* ---------- screens ---------- */
// The center and the near guard hold their men for a beat, let them go, and get out in front of the back.
export const SCREEN = { go: .78, back: .55, read: .2 };
export const leadsScreen = (g, p) => g.live.kind === 'scrim' && !!byId[g.play]?.screen && !g.live.turnover && p.team === g.off && (p.slot === 4 || p.slot === (g.flip > 0 ? 6 : 5));
function screenMove(g, p) {
  const d = dirOf(p.team), rb = g.p[p.team * 7 + 1], s = g.flip * d, near = p.slot !== 4, c = g.car === rb.id ? rb : null, foes = g.p.filter(q => q.team !== p.team && q.slot < 4 && !isDown(q) && q.eng < 0 && (q.z - rb.z) * d > -.5 && !g.p.some(m => m.team === p.team && m !== p && m.slot >= 4 && m.bt === q.id));
  let t = null, m = 1e9; for (const q of foes) { const e = dist(q, rb) + dist(q, p) * .5; if (e < m) { m = e; t = q; } }
  if (!t || dist(t, p) > (c ? 11 : 4.5)) { p.bt = -1; return c ? seek(p, c.x + (near ? 1.4 : -1.4) * s, c.z + 5 * d, true) : seek(p, g.bx + (near ? 6.2 : 3.9) * s, g.los + (near ? 1 : .6) * d, true, .8); }
  p.bt = p.want = t.id; const ex = t.x + t.vx * .2, ez = t.z + t.vz * .2, dx = rb.x - ex, dz = rb.z - ez, n = hyp(dx, dz) || 1; return seek(p, ex + dx / n * .5, ez + dz / n * .5, true, 0);
}

/* ---------- pursuit ---------- */
function pursue(g, p, c) {
  const d = dirOf(c.team), t = intercept(p, c), gap = dist(p, c); let x = t.x, z = t.z;
  if (gap > 4) { // spread out: outside men keep the edge, the deepest man stays over the top
    const side = p.slot === 2 || p.slot === 5 ? -1 : p.slot === 3 || p.slot === 6 ? 1 : 0;
    x += side * d * Math.min(2.2, gap * .12);
    const deepest = !g.p.some(q => q.team === p.team && q !== p && !isDown(q) && (q.z - p.z) * d > 0);
    if (deepest && gap > 10) { z = c.z + d * gap * .6; x = c.x + c.vx * .5; }
  }
  let m = seek(p, clamp(x, -17.4, 17.4), z, true, 0);
  if (gap < 5) { // break down: match the runner's speed and close the gap, instead of flying past him
    const cv = hyp(c.vx, c.vz) || 1, front = ((p.x - c.x) * c.vx + (p.z - c.z) * c.vz) / cv > gap * .45, s = topSpeed(p), tau = gap < 2 ? .22 : .42, f = front ? .3 : 1, vx = c.vx * f + (c.x - p.x) / tau, vz = c.vz * f + (c.z - p.z) / tau, n = hyp(vx, vz) || 1, k = Math.min(1, n / s); m = { mx: vx / n * k, mz: vz / n * k, sp: true }; if (front) { m.fx = c.x; m.fz = c.z; } // square up and step into him, never turn your back
  }
  if (free(p) && p.cd <= 0 && !p.act) {
    const back = facing(c, p) < -.3, closing = -((c.x - p.x) * (c.vx - p.vx) + (c.z - p.z) * (c.vz - p.vz)) / (gap || 1);
    if (gap < 1.55 && facing(p, c) > .5) m.btn = BTN.B;
    else if (gap > 1.5 && gap < 2.9 && back && closing < 1.4 && facing(p, c) > .9 && rnd(g) < 1.3 * DT) m.btn = BTN.D;
  }
  return m;
}

/* ---------- coverage ---------- */
// Zones hand off early, then every receiver gets a man of his own who stays with him until the play is over.
function matchUp(g) {
  const o = g.off * 7, D = [], R = [1, 2, 3].filter(s => !(g.p[o + s].rt === null)); const taken = new Set();
  for (let s = 0; s < 4; s++) { const p = g.p[(1 - g.off) * 7 + s], t = p.as?.t; if (t === 'man') taken.add(p.as.m); else if ((t === 'zone' || t === 'deep' || t === 'box') && !isDown(p)) D.push(p); }
  const need = R.filter(m => !taken.has(m)); g.live.matchT = g.live.t + .35; let best = null, cost = 1e9; const go = (i, used, c, a) => { if (c >= cost) return; if (i === need.length || used.length === D.length) { c += 200 * (need.length - used.length); if (c >= cost) return; cost = c; best = a; return; } const r = g.p[o + need[i]]; for (const p of D) if (!used.includes(p)) { const e = hyp(r.x + r.vx * .4 - p.x, r.z + r.vz * .4 - p.z); if (e < 9) go(i + 1, [...used, p], c + e * e, [...a, [p, need[i]]]); } go(i + 1, used, c, a); };
  go(0, [], 0, []); for (const [p, m] of best || []) p.as = { t: 'man', m, match: true };
}
const MATCH = .55;
function cover(g, p) {
  const o = 1 - p.team, d = dirOf(o), a = p.as || { t:'zone', x:0, z:8, r:8 }, k = g.cpu(p.team), T = g.live.t, qb = g.p[o * 7];
  const wx = x => clamp(g.bx + x * d, -16, 16), fake = g.live.fake && T > .35 && T < (byId[g.play]?.run ? .5 + (p.r.cov < 80 ? .1 : 0) : 1.15 + (p.r.cov < 80 ? .25 : 0));
  if (T > (g.live.matchT ?? MATCH) && !fake) { matchUp(g); return cover(g, p); }
  if (fake && p.slot < 2 && a.t !== 'man' && a.t !== 'blitz' && a.t !== 'deep') return seek(p, p.x + (g.bx - p.x) * .2, g.los + 3 * d, false);
  if (a.t === 'blitz') { if (T < (g.isHuman(1 - p.team) ? .85 : .22)) return seek(p, p.x, p.z, false); const past = (p.z - g.los) * d < .6; const x = past ? qb.x + qb.vx * .25 : wx(a.gap), z = past ? qb.z + qb.vz * .25 : g.los - .5 * d; const m = seek(p, x, z, true, 0); if (dist(p, qb) < 1.55) m.btn = BTN.B; return m; }
  if (a.t === 'spy') { const m = seek(p, qb.x * .9 + g.bx * .1, g.los + 4 * d, false); m.fx = qb.x; m.fz = qb.z; return m; }
  if (a.t === 'box') { const c = g.car >= 0 ? g.p[g.car] : qb; if (T > 1.6) { const r = g.p[o * 7 + 1]; return trail(g, p, r, d, .3); } const m = seek(p, wx(a.x) * .6 + c.x * .4, g.los + (T < .4 ? a.z : 1.5) * d, true); m.fx = c.x; m.fz = c.z; return m; }
  if (a.t === 'man') { const r = g.p[o * 7 + a.m]; if (a.m === 1 && T < 2.2 && (g.los - r.z) * d > 1 && Math.abs(r.x - g.bx) < 6) { const m = seek(p, r.x * .6 + g.bx * .4, g.los + 3.8 * d, false); m.fx = r.x; m.fz = r.z; return m; } /* his back is still in the backfield: hold your ground */ if (a.press && T < .5 && !p.pressed) { if (dist(p, r) < 1.35) { p.pressed = true; r.slow = .45 + (p.r.str - 60) * .006; r.vx *= .35; r.vz *= .35; } else { const m = seek(p, r.x, r.z + d * .7, true, .6); m.fx = r.x; m.fz = r.z; return m; } } return trail(g, p, r, d, k.react); }
  // zones: hold the landmark, carry whoever is the biggest threat inside it
  let threat = null, m0 = 1e9;
  for (let s = 1; s <= 3; s++) {
    const r = g.p[o * 7 + s], rx = r.x + r.vx * .3, rz = (r.z + r.vz * .35 - g.los) * d;
    if (a.t === 'deep') { if (Math.abs(rx - wx(a.x)) < a.w + 1.5 && rz > 5) { const s = -rz; if (s < m0) { m0 = s; threat = r; } } }
    else { const e = hyp(rx - wx(a.x), (rz - a.z)); if (e < a.r && e < m0) { m0 = e; threat = r; } }
  }
  let x = wx(a.x), z = g.los + a.z * d;
  if (a.t === 'deep') { const rz = threat ? (threat.z - g.los) * d : 0; x = threat ? x * .35 + (threat.x + threat.vx * .25) * .65 : x; z = g.los + d * Math.max(a.z * smooth(-.5, 1.6, T) + 9 * (1 - smooth(-.5, 1.6, T)), rz + 3.9 + Math.max(0, threat ? threat.vz * d * .3 : 0)); }
  else if (threat) { x = x * .3 + (threat.x + threat.vx * .15) * .7; z = z * .3 + (threat.z + d * 1.1) * .7; }
  const m = seek(p, x, clamp(z, -58, 58), hyp(x - p.x, z - p.z) > 3, 1.6); if (!m.sp) { m.fx = qb.x; m.fz = qb.z; } return m;
}
function trail(g, p, r, d, lag) {
  lag *= .4;
  // React to where the receiver was a beat ago, so sharp breaks really do win separation.
  const q = r.hist ? r.hist[Math.min(r.hist.length - 1, Math.round(lag * 20 * (1.42 - p.r.cov / 140)))] || r : r;
  const L = g.live, ins = r.x > g.bx ? -.35 : .35, mine = (p.z - g.los) * d, his = (r.z - g.los) * d, vert = q.vz * d > 2.5, over = mine - his;
  let x = q.x + q.vx * lag * .55 + ins, al = (q.z - g.los) * d + q.vz * d * lag * .55 + .2;
  // Keep a cushion while he runs straight at you; only drive downhill once he breaks.
  if (over > .4 && (vert || L.t < .45)) { al = Math.max(al + 1.6, mine + (over < 2.7 ? clamp((2.7 + .4 - over) * .8, .2, 3) : 0)); x = q.x * .8 + p.x * .2 + ins; }
  const z = g.los + al * d, far = hyp(x - p.x, z - p.z), m = seek(p, x, z, far > .7, .7); m.sp = far > 1 && !(over > 2.7 - .6 && vert); if (L.t < .9 && over > 1.5 && !m.sp) { m.fx = r.x; m.fz = r.z; } return m;
}

/* ---------- everyone ---------- */
export function think(g, p, human) {
  const L = g.live, c = g.car >= 0 ? g.p[g.car] : null, d = dirOf(p.team), b = g.ball; p.want = -1;
  if (c === p) {
    if (L.kind === 'scrim' && p.slot === 0 && p.team === g.off && !L.ran) {
      const pl = byId[g.play];
      if (!pl.run) return quarterback(g, p, human);
      if (!pl.qb) { const m = seek(p, g.bx + pl.lane * .12 * g.flip * d, g.los - (pl.draw ? 5 : 4) * d, false, 1); m.fx = p.x + pl.lane * .3 * g.flip * d; m.fz = p.z + (pl.draw ? 8 * d : 0); return m; }
      if (L.t < pl.at) return still;
    }
    if (L.kind === 'kick' && !human && p.z * d < -52.5 && L.caughtIn) return { ...still, cmd: { t:'kneel' } };
    const m = runLane(g, p); if (!human) m.btn = carrierBtn(g, p); return m;
  }
  if (L.kind === 'kick' && (L.type === 'fg' || L.type === 'xp')) return still; // the line holds while the kick is up
  if (b.m === 'loose') { const T = clamp(dist(p, b) / 9, 0, 1); return seek(p, b.x + b.vx * T * .7, b.z + b.vz * T * .7, true, 0); }
  if (b.m === 'air') return airborne(g, p, b);
  const poss = possTeam(g);
  if (p.team === poss) {
    if (L.caught && leadsScreen(g, p)) return screenMove(g, p);
    if (L.kind === 'kick' || L.turnover || L.caught) return blockMove(g, p, 'run');
    const pl = byId[g.play], handed = L.ran;
    if (pl.run) {
      if (p.slot === 1 && !handed && !pl.qb) { const w = p.lane ?? 0; if (pl.fake && L.t < .4) return seek(p, p.x + pl.fake * g.flip * d, p.z + 1.4 * d, true, 0); const h = pl.toss ? [g.bx + w * .55 - g.bx * .55, g.los - 5.5 * d] : pl.draw ? [g.p[g.off * 7].x + .7, g.p[g.off * 7].z + .2 * d] : [g.p[g.off * 7].x + Math.sign(w - g.bx || 1) * .7, g.p[g.off * 7].z - .2 * d]; return seek(p, h[0], h[1], !pl.draw, .5); }
      if (g.pull === p.slot && L.t < 1.05) { p.lane0 = p.lane; return seek(p, (g.lane ?? g.bx), g.los + (L.t < .55 ? -1.8 : 1.4) * d, true, 0); }
      if (p.slot < 4 && L.t < .5 && !handed && !(p.slot === 2 && pl.form === 'iform')) return routeMove({ ...p, rt: { p: [[p.hx, g.los + 5 * d]], i: 0, end:'go', s:[p.x, p.z], d } });
      return blockMove(g, p, 'run');
    }
    if (p.slot === 1 && p.rt && !pl.screen && (p.pick || L.t < 1.3 && (p.z - g.los) * d < -1)) { const r = rusher(g); p.pick = !!r && dist(p, r) < 14; if (p.pick) { p.bt = r.id; return blockMove(g, p, 'pass'); } } // the back leaves his route to pick him up
    if (p.slot >= 4 || !p.rt) { if (leadsScreen(g, p) && L.t > SCREEN.go) return screenMove(g, p); return blockMove(g, p, c && (c.z - g.los) * d > .5 ? 'run' : 'pass'); }
    if (c && c.slot === 0 && (c.z - g.los) * d > 0) return blockMove(g, p, 'run');
    if (c && c.scram && p.rt.i >= p.rt.p.length) return seek(p, clamp(p.x + (c.x - p.x) * .3, -15, 15), g.los + d * (6 + p.slot * 3), true);
    if (pl.screen && p.slot === 1 && L.t < SCREEN.back) { const m = seek(p, g.bx + 1.9 * g.flip * d, g.los - 4.4 * d, false, .3); m.fx = p.x; m.fz = p.z + d * 9; return m; } // show block, then slip out
    const m = routeMove(p); if (m.sit) { const q = g.p[g.off * 7]; m.fx = q.x; m.fz = q.z; } return m;
  }
  // defense
  if (L.kind === 'kick') return c ? pursue(g, p, c) : still;
  if (!c) return still;
  const committed = L.ran || L.caught || L.turnover || c.slot !== 0 || (c.z - g.los) * dirOf(c.team) > -.3;
  if (committed) {
    if (p.react === undefined || p.react > 5) p.react = (p.slot >= 4 ? .1 : p.as?.t === 'box' ? .28 : g.play && byId[g.play]?.run && !L.scramble ? (g.lead >= 0 && p.slot !== 1 ? .06 : byId[g.play].draw ? .46 : (p.z - g.los) * dirOf(1 - p.team) > 7 ? .12 : (p.slot > 1 ? .21 : .43) - Math.max(0, byId[g.play].at - .55) * 2) : .34) + g.cpu(p.team).react * (p.slot >= 4 ? .3 : .75);
    p.react -= DT; if (p.react <= 0 || dist(p, c) < 3) return pursue(g, p, c);
  }
  if (p.slot >= 4) {
    const qb = c, past = (p.z - g.los) * dirOf(1 - p.team) < 0, lane = p.hx + (p.slot === 4 ? 0 : Math.sign(p.hx - g.bx) * 1.1);
    const m = past ? seek(p, qb.x + qb.vx * .25, qb.z + qb.vz * .25, true, 0) : seek(p, lane, g.los - .4 * dirOf(1 - p.team), true, 0);
    if (dist(p, qb) < 1.55 && p.cd <= 0) m.btn = BTN.B; return m;
  }
  return cover(g, p);
}
function airborne(g, p, b) {
  const L = g.live;
  if (b.kind === 'kick') {
    const d = dirOf(p.team);
    if (p.team === b.team) return seek(p, b.tx + (p.x - b.tx) * (Math.abs(b.tz - p.z) > 14 ? .75 : .25), b.tz - d * 3, true, 2);
    if (p.id === b.ret) { const m = seek(p, b.tx, b.tz, true, 1); m.fx = b.x; m.fz = b.z; return m; }
    const back = clamp(b.tz + d * (10 + (p.slot % 4) * 3), -48, 48), foe = nearest(g.p.filter(q => q.team !== p.team && q.eng < 0 && !isDown(q)), p);
    if (foe && dist(foe, p) < 7) { p.want = foe.id; return seek(p, foe.x + foe.vx * .2, foe.z + foe.vz * .2 + d * -.3, true, 0); }
    return seek(p, p.x * .9 + b.tx * .1, back, true, 2);
  }
  // Passes: attack the point where the ball comes down into reach, not where it is now.
  const off = p.team === b.team, tgt = b.to === p.id;
  if (off && !tgt) { if (leadsScreen(g, p)) return screenMove(g, p); if (p.slot >= 4 || !p.rt) return blockMove(g, p, 'pass'); if (dist(p, { x:b.tx, z:b.tz }) > 7) return b.t < .35 ? routeMove(p) : blockMove(g, p, 'run'); }
  if (!off) {
    if (p.aware === undefined) p.aware = g.cpu(p.team).react * (1.7 - p.r.cov / 100) * (p.slot >= 4 ? 2 : 1) * (.7 + rnd(g) * .6) * (byId[g.play]?.screen ? SCREEN.read : 1);
    if (b.t < p.aware) { if (p.slot >= 4) return seek(p, p.x + p.vx, p.z + p.vz, false); const a = p.as; return a && a.t === 'man' ? trail(g, p, g.p[(1 - p.team) * 7 + a.m], dirOf(1 - p.team), .2) : { mx: p.vx / 9, mz: p.vz / 9, sp: true }; }
  }
  const left = Math.max(0, b.T - b.t); let x = b.tx, z = b.tz;
  if (!off) { // undercut when there is time, otherwise play through the receiver's hands
    const vx = b.vx, vz = b.vz, n = hyp(vx, vz) || 1, near = b.to >= 0 ? g.p[b.to] : null, spare = left - timeTo(p, x, z, .4);
    if (near && spare > -.1 && b.type !== 'lob') { x -= vx / n * .75; z -= vz / n * .75; }
    if (spare < -.75 && near) { x += near.vx * .35; z += near.vz * .35; }
  }
  const m = seek(p, x, z, true, .5); if (hyp(x - p.x, z - p.z) < 1.2 || !m.sp) { m.fx = b.x; m.fz = b.z; }
  const h = hyp(b.x - p.x, b.z - p.z), k = hyp(b.vx, b.vz) || 1;
  if (!p.act && h / k < .26 && h < 5 && b.y + b.vy * .2 > 2.35 && b.y + b.vy * .2 < 3.5) m.btn = BTN.A;
  else if (!p.act && left < .3 && left > .05) { const miss = hyp(b.tx - p.x - p.vx * left, b.tz - p.z - p.vz * left); if (miss > 1.2 && miss < 2.7 && (tgt || rnd(g) < .05)) m.btn = BTN.D; }
  return m;
}

/* ---------- play calling ---------- */
export function callOffense(g, team) {
  const d = dirOf(team), togo = (g.first - g.los) * d, toGoal = 50 - g.los * d, lead = g.score[team] - g.score[1 - team], late = g.q >= 4 && g.clock < g.qlen * .4, r = rnd(g);
  if (g.conv) return !g.convTwo ? 'xp' : pick(g, ['slants', 'mesh', 'dive', 'power', 'flood']);
  if (g.down === 4) {
    const must = late && lead < 0 && (lead < -3 || toGoal > 40) || g.q === 4 && g.clock < 25 && lead < 0;
    if (!must) { if (toGoal <= 36) return togo < 1.2 && toGoal < 6 && r < .3 ? 'dive' : 'fg'; if (!(togo < 1.6 && toGoal < 55 && r < .55)) return 'punt'; }
  }
  if (g.q === 2 && g.clock < 6 && toGoal < 36) return 'fg';
  const passy = clamp(.5 + (togo - 7) * .035 + (g.down === 3 ? .16 : 0) + (late && lead < 0 ? .3 : 0) - (late && lead > 0 ? .3 : 0) - (togo < 2.5 ? .22 : 0), .12, .96);
  const want = r > passy ? 'Run' : togo > 12 || rnd(g) < .22 ? 'Deep' : rnd(g) < .5 ? 'Medium' : 'Quick';
  const list = OFFENSE.filter(p => p.cat === want && p.id !== g.last[team] && !(want === 'Deep' && toGoal < 14)); return list.length ? pick(g, list).id : 'slants';
}
export function callDefense(g, team) {
  const o = 1 - team, d = dirOf(o), togo = (g.first - g.los) * d, r = rnd(g), toGoal = 50 - g.los * d;
  if (g.q % 2 === 0 && g.clock < 15 && toGoal > 35) return 'prevent';
  const w = { cover1:4, press:1.8, spy:.6, cover2:2, cover3:2.2, robber:1.2, lbblitz:1.1, cbblitz:.8, zero:.35, runstop: togo < 3 ? 3 : togo > 8 ? .2 : 1.1, prevent: togo > 16 ? 2 : .05 };
  let s = 0; for (const k in w) s += w[k]; let x = r * s; for (const k in w) { x -= w[k]; if (x <= 0) return k; } return 'cover3';
}
const pick = (g, a) => a[Math.floor(rnd(g) * a.length)];
