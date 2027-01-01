import { CATCH_TICKS } from './slow.js';
import { clamp, dist, gauss, hyp, lerp, rnd, turn, wrap } from './math.js';
import { charge, quality, reachable, scatter, slingRange } from './qb.js';
import { ACT, BACK, BTN, DT, DUR, GOAL, GRAV, HW, PASS, accelOf, dirOf, facing, flightTime, free, helped, isDown, kickBar, kickSwing, leadPoint, move, possTeam, seek, setAct, topSpeed } from './core.js';
import { FORMATIONS, LINE, OFFENSE, byId } from './playbook.js';
import { DIFF, callDefense, callOffense, leadOn, leadsScreen, rusher, SCREEN, think } from './ai.js';
import { TEAMS, buildRoster } from './teams.js';
export { ACT, BTN, DT, dirOf } from './core.js';

const RUNOFF = 9, CALL_TIME = 25, SNAP_TIME = 20;
const newTeamStats = () => ({ pass: 0, comp: 0, att: 0, rush: 0, car: 0, sacks: 0, to: 0, fd: 0, big: 0, td: 0 });

const KICKRUN = { kickoff: .98, fg: .66, xp: .66, punt: .72 }; // seconds from the first step to the foot meeting the ball
export class Game {
  // opts: {seed, teams:[idx,idx], qlen seconds, diff 0..2, humans:[{team,name}], practice}
  constructor(o = {}) {
    this.rng = (o.seed ?? 1) | 0; this.t = 0; this.tick = 0; this.teams = o.teams || [0, 1]; this.qlen = o.qlen || 180; this.diff = o.diff ?? 1; this.practice = !!o.practice;
    this.roster = this.teams.map((t, i) => buildRoster(TEAMS[t], i));
    this.ctl = (o.humans || []).map(h => ({ team: h.team, name: h.name || 'Player', pid: h.team * 7, idle: 9, lastIn: 0, late: 0 }));
    this.score = [0, 0]; this.to = [2, 2]; this.q = 1; this.clock = this.qlen; this.runoff = 0; this.last = [null, null]; this.calls = [null, null]; this.flips = [1, 1];
    this.off = 0; this.los = 0; this.first = 10; this.down = 1; this.bx = 0; this.play = null; this.def = null; this.flip = 1; this.car = -1; this.next = null; this.conv = null; this.ev = []; this.evId = 0; this.note = ''; this.kick = null;
    this.stats = [newTeamStats(), newTeamStats()]; this.drive = { plays: 0, start: 0 }; this.serial = 0;
    this.ball = { m: 'held', x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, t: 0 };
    this.live = { t: 0, kind: 'scrim' };
    this.p = Array.from({ length: 14 }, (_, id) => { const team = id < 7 ? 0 : 1, slot = id % 7, R = this.roster[team][slot]; return { id, team, slot, R, r: R.o, x: (slot - 3) * 2.4, z: dirOf(team) * -6, y: 0, vx: 0, vz: 0, face: team ? Math.PI : 0, st: 100, act: 0, at: 0, ad: 0, eng: -1, engT: 0, imm: 0, cd: 0, tcd: 0, slow: 0, boost: 1, bt: -1, want: -1, hx: 0, hz: 0, s: { pass: 0, comp: 0, att: 0, rush: 0, car: 0, rec: 0, recY: 0, td: 0, tkl: 0, sack: 0, int: 0 } }; });
    this.ctl.forEach(c => this.assignControl(c, 0));
    if (this.practice) { this.off = this.ctl[0]?.team ?? 0; this.startDrive(this.off, -20 * dirOf(this.off)); }
    else { this.phase = 'coin'; this.pt = 5; this.recv = rnd(this) < .5 ? 0 : 1; this.firstRecv = this.recv; this.emit('coin', { team: this.recv }); }
  }
  cpu(team) { return this.isHuman(team) ? DIFF[1] : DIFF[this.diff]; }
  isHuman(team) { return this.ctl.some(c => c.team === team && !c.gone); }
  captain(team) { return this.ctl.findIndex(c => c.team === team && !c.gone); }
  emit(t, d = {}) { this.ev.push({ id: ++this.evId, t, ...d }); if (this.ev.length > 40) this.ev.shift(); }
  say(s) { this.note = s; this.noteId = (this.noteId || 0) + 1; }

  /* ================= drives and downs ================= */
  startDrive(team, z) { this.off = team; this.los = clamp(z, -49, 49); this.setFirst(); this.down = 1; this.drive = { plays: 0, start: this.los }; this.bx = clamp(this.bx, -3.1, 3.1); this.toCall(); }
  setFirst() { const d = dirOf(this.off); this.first = clamp(this.los + 10 * d, -50, 50); }
  toCall() {
    this.phase = 'call'; this.pt = CALL_TIME; this.calls = [null, null]; this.play = this.def = null; this.car = -1; this.kick = null; this.serial++; this.callT = 0; this.live = { t: 0, kind: 'scrim' };
    for (const p of this.p) { p.eng = -1; p.imm = 0; p.boost = this.isHuman(p.team) ? 1 : DIFF[this.diff].spd; p.st = Math.min(100, p.st + 30); if (p.act === ACT.DOWN || p.act === ACT.TACKLED || p.act === ACT.DIVE) setAct(p, ACT.GETUP); else if (p.act !== ACT.GETUP) setAct(p, 0); p.y = 0; }
    this.ball = { m: 'spot', x: this.bx, y: .16, z: this.los, vx: 0, vy: 0, vz: 0, t: 0 };
  }
  lineUp() {
    const play = byId[this.calls[this.off]], def = byId[this.calls[1 - this.off]], d = dirOf(this.off); this.play = play.id; this.def = def?.id || 'cover3';
    this.flip = this.flips[this.off]; const f = this.flip; this.last[this.off] = play.id;
    if (play.special) return this.lineKick(play.special);
    const F = FORMATIONS[play.form], wx = x => clamp(this.bx + x * d, -16.6, 16.6);
    // In a flipped play the left receiver keeps his job on the other side.
    for (let s = 0; s < 7; s++) {
      const p = this.p[this.off * 7 + s]; p.r = p.R.o; const [x, z] = s < 4 ? F.p[s] : LINE[s - 4]; p.hx = s < 4 ? wx(x * f) : wx(x); p.hz = this.los + z * d; p.rt = null; p.as = null; p.lane = undefined; p.lane0 = undefined;
      const r = play.r?.[s]; if (r && !r.block) p.rt = { p: r.p.map(([a, b]) => [clamp(p.hx + a * f * d, -17.2, 17.2), clamp(p.hz + b * d, -58.5, 58.5)]), i: 0, end: r.end, s: [p.hx, p.hz], d };
    }
    this.pull = play.pull ? f > 0 ? play.pull : 11 - play.pull : -1; // flipped, the guard from the other side pulls
    this.lead = play.lead ? f > 0 ? play.lead : 11 - play.lead : -1; /* the guard who goes for the linebacker: always the one from the far side of the hole */
    this.lane = play.run ? clamp(this.bx + play.lane * f * d, -15, 15) : undefined;
    if (play.run) this.p[this.off * 7 + (play.qb ? 0 : 1)].lane = this.lane, this.p[this.off * 7 + 5].lane = this.p[this.off * 7 + 6].lane = this.lane;
    const o = 1 - this.off, sorted = [1, 2, 3].map(s => this.p[this.off * 7 + s]).sort((a, b) => (a.hx - b.hx) * d);
    const A = byId[this.def].a, zoned = byId[this.def].cat === 'Zone';
    for (let s = 0; s < 7; s++) {
      const p = this.p[o * 7 + s]; p.r = p.R.d; p.rt = null; p.lane = p.lane0 = undefined; let x, z;
      if (s >= 4) { x = this.bx + [0, -2.3, 2.3][s - 4] * d; z = 1.15; p.as = { t: 'rush' }; }
      else {
        const a = p.as = { ...A[s] };
        if (a.t === 'man') { const r = this.p[this.off * 7 + a.m]; const back = (this.los - r.hz) * d > 3; x = back ? this.bx + (r.hx - this.bx) * .5 : r.hx + (r.hx > this.bx ? -.6 : .6); z = back ? 4.5 : a.press ? 1.6 : s < 2 ? 5.5 : 5; }
        else if (a.t === 'deep') { x = wx(a.x * (s >= 2 && zoned ? 1 : .8)); z = a.z * (s >= 2 ? .62 : .86); if (s >= 2) x = (s === 2 ? sorted[0] : sorted[2]).hx * .75 + x * .25; }
        else if (a.t === 'zone') { x = wx(a.x); z = clamp(a.z, 4, 11); }
        else if (a.t === 'spy') { x = this.bx; z = 4.5; } else if (a.t === 'box') { x = wx(a.x); z = a.z; }
        else { x = wx(a.gap * (Math.abs(a.gap) > 4 ? 1 : 1)); z = Math.abs(a.gap) > 4 ? 1.8 : 3.4; }
      }
      p.hx = clamp(x, -17, 17); p.hz = clamp(this.los + z * d, -59, 59);
    }
    this.phase = 'set'; this.pt = SNAP_TIME; this.setT = 0; this.hike = false; this.cpuSnap = 1.1 + rnd(this) * 1.4;
    for (const p of this.p) { p.boost = this.isHuman(p.team) ? 1 : DIFF[this.diff].spd; const far = hyp(p.hx - p.x, p.hz - p.z); p.rush = far > 12 && far < 60 ? Math.min(1.9, far / 12) : 1; if (far > 34) { const k = 33 / far; p.x = p.hx + (p.x - p.hx) * k; p.z = p.hz + (p.z - p.hz) * k; } this.reset(p); }
    this.ball = { m: 'spot', x: this.bx, y: .16, z: this.los, vx: 0, vy: 0, vz: 0, t: 0 };
    for (const c of this.ctl) this.assignControl(c, c.team === this.off ? 0 : c.dslot ?? 1);
    this.emit('set', { off: this.off });
  }
  reset(p) { p.eng = -1; p.engT = 0; p.imm = p.cd = p.tcd = p.slow = 0; p.bt = p.want = -1; p.react = p.aware = undefined; p.scram = p.pressed = p.pick = p.chip = false; p.think = 0; p.chg = 0; p.y = 0; p.tried = false; p.hist = null; p.moves = 0; setAct(p, 0); }
  // Co-op friends never share a player.
  assignControl(c, slot) { const taken = this.ctl.filter(o => o !== c && !o.gone && o.team === c.team).map(o => o.pid % 7), order = [slot, 0, 2, 3, 1, 4, 5, 6]; const i = this.ctl.indexOf(c); c.pid = c.team * 7 + order.find(s => !taken.includes(s) || this.ctl.findIndex(o => o.team === c.team && o.pid === c.team * 7 + s) > i); c.idle = 9; }

  /* ================= kicks ================= */
  kickoff(team) {
    this.serial++; this.off = team; const d = dirOf(team); this.los = -15 * d; this.bx = 0; this.conv = null; this.runoff = 0; this.live = { t: 0, kind: 'kick' };
    for (let s = 0; s < 7; s++) {
      const k = this.p[team * 7 + s], r = this.p[(1 - team) * 7 + s]; k.r = k.R.d; r.r = r.R.o; k.rt = r.rt = k.as = r.as = null; k.lane = r.lane = k.lane0 = r.lane0 = undefined;
      const kx = [0, -4.5, -15, 15, 4.5, -9.5, 9.5][s]; k.hx = kx; k.hz = this.los - (s ? 1 : 6) * d;
      const rx = [-5, 0, -13, 13, 0, -7, 7][s], rz = [22, 58, 20, 20, 13, 14, 14][s]; r.hx = rx; r.hz = this.los + rz * d;
    }
    this.place(); this.startMeter('kickoff', team);
  }
  lineKick(type) {
    const d = dirOf(this.off), o = 1 - this.off, back = type === 'punt' ? 11 : 6.5; this.live = { t: 0, kind: 'kick' };
    for (let s = 0; s < 7; s++) {
      const k = this.p[this.off * 7 + s], r = this.p[o * 7 + s]; k.r = k.R.o; r.r = r.R.d; k.rt = r.rt = k.as = r.as = null; k.lane = r.lane = k.lane0 = r.lane0 = undefined;
      const kp = [type === 'punt' ? [0, -back - 1.3] : [1.05, -back - 1.5], /* room for his steps up to the ball */ [-3.4, -1.2], [type === 'punt' ? -12 : -5, -1], [type === 'punt' ? 12 : 5, -1], [0, -.8], [-1.7, -1], [1.7, -1]][s]; k.hx = clamp(this.bx + kp[0] * d, -17, 17); k.hz = this.los + kp[1] * d;
      const rp = type === 'punt' ? [[0, 40], [2, 6], [-12, 2], [12, 2], [0, 1], [-2, 1], [2, 1]][s] : [[0, 7], [3.4, 1.1], [-6, 1.1], [6, 1.1], [0, 1], [-1.9, 1], [1.9, 1]][s]; r.hx = clamp(this.bx + rp[0] * d, -17, 17); r.hz = clamp(this.los + rp[1] * d, -56, 56);
    }
    this.place(); this.startMeter(type, this.off);
  }
  place() { for (const p of this.p) { p.x = p.hx; p.z = p.hz; p.vx = p.vz = 0; p.face = dirOf(p.team) > 0 ? 0 : Math.PI; p.boost = this.isHuman(p.team) ? 1 : DIFF[this.diff].spd; this.reset(p); } this.car = -1; }
  startMeter(type, team) {
    const k = this.p[team * 7], d = dirOf(team); this.phase = 'kickset'; this.pt = 14; this.kick = { type, team, stage: 0, aim: 0, t: 0, val: 0, pow: 0, acc: 0, onside: false, cpuT: 1 + rnd(this) * .6, dist: Math.abs(BACK * d - k.z) - (type === 'fg' || type === 'xp' ? 1.5 : 0) };
    this.ball = { m: 'tee', x: type === 'punt' ? k.x - .06 * d : type === 'kickoff' ? 0 : k.x - .7 * d, y: type === 'punt' ? 1.12 : .2, z: type === 'kickoff' ? this.los : k.z + (type === 'punt' ? .42 : 2.4) * d, vx: 0, vy: 0, vz: 0, t: 0 };
    for (const c of this.ctl) { this.assignControl(c, c.team === team ? 0 : type === 'kickoff' ? 1 : type === 'punt' ? 0 : 4); }
    this.emit('kickset', { type });
  }
  meter(inp) {
    const k = this.kick, human = this.isHuman(k.team), press = human && inp && (inp.a & BTN.A), dt = DT; k.t += dt; this.pt -= dt;
    if (k.stage === 0) {
      if (human && !k.remote) { k.aim = kickSwing(k.t, k.type === 'fg' || k.type === 'xp'); if (inp && inp.a & BTN.B && k.type === 'kickoff') { k.onside = !k.onside; } }
      if (press || human && this.pt < 5) { k.stage = 1; k.t = 0; }
      if (!human && k.t > k.cpuT) { const q = DIFF[this.diff]; k.aim = k.type === 'kickoff' ? (rnd(this) - .5) * .9 : k.type === 'punt' ? (rnd(this) - .5) * .8 : 0; k.onside = k.type === 'kickoff' && this.q >= 4 && this.clock < 50 && this.score[k.team] < this.score[1 - k.team]; k.pow = k.type === 'fg' || k.type === 'xp' ? clamp((k.dist - 32) / 38 + .12, .3, 1) - rnd(this) * .05 : clamp(.93 + gauss(this) * .05, .7, 1); k.acc = gauss(this) * (k.type === 'xp' ? .035 : .055) * (.7 + q.read * .3); this.launch(); }
    } else if (k.stage === 1) { k.val = kickBar(k.t); if (press && k.t > .12 || k.t > (k.remote ? 6 : 5)) { k.pow = clamp(k.val, .08, 1); k.acc = 0; this.launch(); } }
  }
  launch() {
    const k = this.kick, d = dirOf(k.team), b = this.ball, p = this.p[k.team * 7]; k.stage = 3; k.t = 0; if (p.act) setAct(p, 0);
    const side = (k.aim * .28 + k.acc * (k.type === 'fg' || k.type === 'xp' ? .75 : .6)) * d; let R, T;
    if (k.type === 'kickoff') { R = k.onside ? 11.5 + k.pow * 4 : 30 + k.pow * 23; // a perfect one comes down near the 12 and hops on towards the 4
      T = k.onside ? .95 : 2.7 + k.pow * 1.1; }
    else if (k.type === 'punt') { R = Math.min(53, Math.max(18, 40 - b.z * d)) * (.5 + .5 * k.pow); // never aimed past the 10-yard line
      T = 2.7 + k.pow * 1.1; }
    else { R = 34 + k.pow * 39; T = Math.sqrt(2 * R / GRAV); }
    const land = BACK * d - b.z; k.go = { tx: b.x + side * R, tz: b.z + d * R, T, land };
    if (k.type !== 'fg' && k.type !== 'xp') k.go.tx = clamp(k.go.tx, -22, 22);
  }
  kicked() {
    const k = this.kick, b = this.ball, G = k.go; this.phase = 'live'; this.live = { t: 0, kind: 'kick', type: k.type };
    b.m = 'air'; b.kind = 'kick'; b.t = 0; b.T = G.T; b.tx = G.tx; b.tz = G.tz; b.team = k.team; b.vx = (G.tx - b.x) / G.T; b.vz = (G.tz - b.z) / G.T; b.vy = (0.1 - b.y + .5 * GRAV * G.T * G.T) / G.T; b.goal = k.type === 'fg' || k.type === 'xp'; b.x0 = b.x; b.z0 = b.z;
    const o = 1 - k.team; let m = 1e9; b.ret = -1; if (!b.goal) for (const p of this.p) if (p.team === o) { const e = dist(p, { x: b.tx, z: b.tz }); if (e < m) { m = e; b.ret = p.id; } }
    if (b.ret >= 0) for (const c of this.ctl) if (c.team === o && !this.ctl.some(q => q.pid === b.ret)) { c.pid = b.ret; c.idle = 9; break; }
    this.emit('kick', { type: k.type });
  }

  /* ================= input ================= */
  command(ci, m) {
    const c = this.ctl[ci]; if (!c || !m) return;
    if (m.t === 'call' && this.phase === 'call' && this.captain(c.team) === ci && this.calls[c.team] === null) {
      const pl = byId[m.id]; if (!pl) return; const isOff = c.team === this.off;
      if (isOff ? pl.a || (pl.special === 'xp') !== (!!this.conv && !!pl.special) : !pl.a) return;
      this.calls[c.team] = m.id; this.flips[c.team] = m.flip === -1 ? -1 : 1; this.emit('called', { team: c.team });
    } else if (m.t === 'throw' || m.t === 'away') this.throwPass(c.pid, m, true);
    else if (m.t === 'charge') { const p = this.p[c.pid]; p.chg = m.on && this.phase === 'live' && this.car === p.id && p.slot === 0 && p.team === this.off && !this.live.ran && !this.live.thrown ? 1 : 0; }
    else if (m.t === 'timeout' && ['dead', 'call', 'set'].includes(this.phase) && this.to[c.team] > 0 && this.runoff > 0 && !this.practice) { this.to[c.team]--; this.runoff = 0; this.say('TIMEOUT'); this.emit('whistle', {}); }
    else if (m.t === 'audible' && this.phase === 'set' && c.team === this.off && this.captain(c.team) === ci && this.setT > .4) { const keep = this.calls[1 - this.off]; this.toCall(); this.calls[1 - this.off] = keep; }
    else if (m.t === 'meter' && this.phase === 'kickset' && c.team === this.kick.team && this.captain(c.team) === ci) { // a guest times the kick on their own screen, so lag never spoils it
      const k = this.kick, v = Number(m.v) || 0; if (m.stage === 0 && k.stage === 0) { k.aim = clamp(Number(m.aim) || 0, -1, 1); k.onside = !!m.onside && k.type === 'kickoff'; k.stage = 1; k.t = 0; k.remote = true; }
      else if (m.stage === 1 && k.stage < 2) { k.pow = clamp(v, .08, 1); k.acc = 0; this.launch(); }
    }
    else if (m.t === 'reset' && this.practice) { this.bx = 0; this.startDrive(this.off, -20 * dirOf(this.off)); }
  }
  throwPass(id, m, person) {
    const p = this.p[id], L = this.live, d = dirOf(p.team); if (this.phase !== 'live' || this.car !== id || p.team !== this.off || L.kind !== 'scrim' || L.thrown || L.ran || L.turnover || p.act === ACT.THROW || isDown(p) || p.eng >= 0 || (p.z - this.los) * d > -.2) return;
    let type = PASS[m.type] ? m.type : 'touch', x, z, to = -1, aim = null; p.chg = 0;
    if (m.t === 'away') { x = (p.x > 0 ? 1 : -1) * 23; z = p.z + 14 * d; }
    else {
      const elig = [1, 2, 3].map(s => this.p[p.team * 7 + s]).filter(r => !isDown(r)); let r = elig.find(r => r.id === m.to);
      if (Number.isFinite(m.hold) || m.sling) { // hand-aimed: receivers react to the throw, the throw never bends towards them
        if (m.sling) { const n = hyp(m.ax, m.az), R = slingRange(clamp(m.pow, 0, 1.2)); if (!(n > .01) || !Number.isFinite(R)) return; x = p.x + m.ax / n * R; z = p.z + m.az / n * R; type = m.type === 'lob' ? 'lob' : 'bullet'; }
        else { if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) return; x = m.x; z = m.z; const n = elig.find(q => q.id === m.near); if (n && hyp(m.dx, m.dz) < 40) { x = n.x + m.dx; z = n.z + m.dz; } type = m.type === 'lob' ? 'lob' : charge(m.hold).type; }
        ({ x, z } = reachable(p, x, z)); aim = { held: clamp(Number(m.hold) || 0, 0, .8) }; let best = 12; const T = flightTime(hyp(x - p.x, z - p.z), type) + .2;
        for (const q of elig) { const e = hyp(q.x + q.vx * T * .8 - x, q.z + q.vz * T * .8 - z); if (e < best) { best = e; to = q.id; } }
        if (!m.sling) { const H = helped(p, elig, x, z, type); x = H.x; z = H.z; if (H.to >= 0) to = H.to; } // a throw that is nearly right is helped the rest of the way
      }
      else if (r) { const L = leadPoint(p, r, type); x = L.x + clamp(m.lx || 0, -1, 1) * 2.4; z = L.z + clamp(m.lz || 0, -1, 1) * 2.8; to = r.id; }
      else if (Number.isFinite(m.x) && Number.isFinite(m.z)) {
        x = clamp(m.x, -24, 24); z = clamp(m.z, -60, 60); let best = 6.5;
        for (const q of elig) { const L = leadPoint(p, q, type), e = hyp(L.x - x, L.z - z); if (e < best) { best = e; to = q.id; r = L; } }
        if (to >= 0) { const k = .7 * clamp(1.25 - best / 6.5, 0, 1); x = lerp(x, r.x, k); z = lerp(z, r.z, k); }
      } else return;
    }
    const D = hyp(x - p.x, z - p.z), max = 38 + p.r.thr * .2; if (D > max) { x = p.x + (x - p.x) * max / D; z = p.z + (z - p.z) * max / D; }
    p.throw = { x, z, to, type, aim, away: m.t === 'away' }; setAct(p, ACT.THROW); if (aim) p.at = .08; // the arm is already loaded
    p.face = turn(p.face, Math.atan2(x - p.x, z - p.z), 2.2);
  }
  release(p) {
    const w = p.throw; p.throw = null; if (!w || this.car !== p.id || this.live.ran) return; const b = this.ball, sx = p.x + Math.sin(p.face) * .45, sz = p.z + Math.cos(p.face) * .45, D = hyp(w.x - sx, w.z - sz), T = flightTime(D, w.type);
    let press = 0; for (const q of this.p) if (q.team !== p.team && !isDown(q)) press = Math.max(press, clamp((3.2 - dist(p, q)) / 2.4, 0, 1) * (q.eng >= 0 ? .4 : 1));
    const mv = clamp(hyp(p.vx, p.vz) / 8, 0, 1), cross = clamp(-facing(p, w), 0, 1), e = (.22 + D * .021 + (w.type === 'bullet' && D > 24 ? .3 : 0)) * (1.75 - p.r.thr * .0105) * (1 + press * .8 + mv * .45 + cross * .5) * (this.ctl.some(c => c.pid === p.id && !c.gone) ? .9 : this.ctl.length ? 1.5 : 1); // a computer passer beside or against people is only decent
    const q = w.aim && quality(this.p, p, w, w.aim.held), o = q ? scatter(q, rnd(this), rnd(this)) : { x: gauss(this) * e, z: gauss(this) * e }, tx = w.x + o.x, tz = w.z + o.z, y1 = PASS[w.type].y;
    Object.assign(b, { m: 'air', kind: 'pass', type: w.type, x: sx, y: 2.05, z: sz, t: 0, T, tx, tz, to: w.to, from: p.id, team: p.team, away: w.away, ax: w.x, az: w.z, rad: q ? q.radius : 0, tip: false, x0: sx, z0: sz, vx: (tx - sx) / T, vz: (tz - sz) / T, vy: (y1 - 2.05 + .5 * GRAV * T * T) / T });
    this.car = -1; this.live.thrown = true; this.live.air = this.live.t; for (const q of this.p) { q.aware = undefined; q.tried = false; q.pd = 99; }
    if (!this.conv) { this.stats[p.team].att++; p.s.att++; } this.emit('throw', { type: w.type, pid: p.id });
    // You stay the passer until somebody has the ball: take() hands you the man who catches it.
  }
  switchTo(c) {
    const taken = this.ctl.filter(o => o !== c && !o.gone).map(o => o.pid), b = this.car >= 0 ? this.p[this.car] : this.ball, ok = p => p.team === c.team && !taken.includes(p.id) && p.id !== c.pid && !isDown(p);
    if (this.phase === 'set' || c.team === possTeam(this) && this.ball.m === 'held') { if (this.phase === 'live' && c.pid === this.car) return; let s = c.pid % 7; for (let i = 0; i < 7; i++) { s = (s + 1) % 7; const p = this.p[c.team * 7 + s]; if (ok(p)) { if (this.phase === 'set' && c.team !== this.off) c.dslot = s; c.pid = p.id; c.idle = 0; return; } } return; }
    const tx = this.ball.m === 'air' ? this.ball.tx : b.x, tz = this.ball.m === 'air' ? this.ball.tz : b.z; let m = 1e9, n = null;
    for (const p of this.p) if (ok(p)) { const e = hyp(p.x - tx, p.z - tz) + (p.eng >= 0 ? 5 : 0) + (p.act === ACT.STUMBLE ? 4 : 0); if (e < m) { m = e; n = p; } } if (n) { c.pid = n.id; c.idle = 0; }
  }

  /* ================= main step ================= */
  step(inputs = []) {
    const dt = DT; this.t += dt; this.tick++;
    for (let i = 0; i < this.ctl.length; i++) { const c = this.ctl[i], n = inputs[i]; c.in = n && !c.gone ? n : null; if (c.in) { const on = Math.abs(n.mx) + Math.abs(n.mz) > .15 || n.a; const same = c.hold && c.hs && hyp(n.mx - c.hs[0], n.mz - c.hs[1]) < .45; if (c.hold && !n.a && ((c.holdT = (c.holdT || 0) + dt) < .22 || same && on && this.ball.m === 'air')) c.idle = 9; else { c.idle = on ? 0 : c.idle + dt; c.hold = false; c.holdT = 0; } } if (c.in && c.in.a & BTN.Q && (this.phase === 'live' || this.phase === 'set')) this.switchTo(c); }
    this.remember(inputs);
    for (const p of this.p) { p.px = p.x; p.pz = p.z; p.ball = p.id === this.car; }
    this[('ph_' + this.phase)]?.(dt);
  }
  // A friend over the internet sees everyone a moment late. Each input says how late, and his tackles are judged against the
  // runner he was looking at when he pressed, so lag does not turn a good hit into a miss. Two thirds of the delay measured out even: with all of it he tackled better than a
  // person with no lag, because the runner never saw him coming.
  remember(inputs) {
    let any = false; this.ctl.forEach((c, i) => { const n = inputs[i]?.late; c.late = n > 1 ? Math.min(10, Math.round(n * .65)) : 0; any ||= c.late > 0; }); if (!any) { this.past = null; return; }
    const P = this.past ||= []; P.push(this.p.map(p => ({ x: p.x, z: p.z, vx: p.vx, vz: p.vz }))); if (P.length > 11) P.shift();
  }
  lateFor(p) { if (!this.past) return 0; for (const c of this.ctl) if (c.pid === p.id && !c.gone) return c.idle < .7 ? c.late : 0; return 0; }
  seen(p, c) { const n = this.lateFor(p), P = this.past; return n && P.length > n ? P[P.length - 1 - n][c.id] : c; } // where p's player saw c
  tickRunoff(dt) { if (this.runoff > 0 && !this.practice) { const k = Math.min(this.runoff, dt * 4.5, Math.max(0, this.clock)); this.runoff -= dt * 4.5; this.clock -= k; } }
  ph_coin(dt) { this.pt -= dt; for (const p of this.p) { const a = (p.slot - 3) * .32; this.go(p, (p.slot - 3) * 1.5, -dirOf(p.team) * (3.4 + Math.cos(a) * 1.2), dt); if (hyp(p.vx, p.vz) < .8) p.face = turn(p.face, p.team ? Math.PI : 0, dt * 6); } this.animate(dt); if (this.pt <= 0) this.kickoff(1 - this.recv); }
  go(p, x, z, dt) { const m = seek(p, x, z, true, 1.5); move(p, m.mx, m.mz, m.sp, dt); }
  // Back to his own side between plays: a jog when it is far, a walk when it is close.
  huddle(p, off, los, dt, pace) {
    const d = dirOf(off), s = p.team === off ? -1 : 1, a = p.slot / 7 * 6.28, hz = clamp(los + d * s * (s < 0 ? 8.5 : 6.5), -57, 57), x = clamp(this.bx + Math.cos(a) * 1.9, -17, 17), z = hz + Math.sin(a) * 1.9, e = hyp(x - p.x, z - p.z), m = seek(p, x, z, false, 1.2), k = pace * (e > 9 ? 1 : e > 4 ? .72 : .5);
    move(p, m.mx * k, m.mz * k, false, dt); if (hyp(p.vx, p.vz) < .7) p.face = turn(p.face, Math.atan2(this.bx - p.x, hz - p.z), dt * 5);
  }
  ph_call(dt) {
    this.tickRunoff(dt); this.pt -= dt; this.callT += dt; const d = dirOf(this.off);
    for (const p of this.p) { if (p.act === ACT.GETUP && p.at < DUR[ACT.GETUP]) { p.vx = p.vz = 0; continue; } this.huddle(p, this.off, this.los, dt, .9); }
    this.separate(); this.animate(dt);
    for (const t of [this.off, 1 - this.off]) if (this.calls[t] === null) { const human = this.isHuman(t); if (!human && this.callT > 1.1 || this.pt <= 0 || this.conv && !this.conv.two && t !== this.off) { this.calls[t] = t === this.off ? callOffense(this, t) : callDefense(this, t); this.flips[t] = rnd(this) < .5 ? 1 : -1; if (this.conv && t === this.off) this.conv.two = this.calls[t] !== 'xp'; } }
    if (this.calls[0] !== null && this.calls[1] !== null && this.callT > .7) { if (this.conv) this.conv.two = this.calls[this.off] !== 'xp'; this.lineUp(); }
  }
  ph_set(dt) {
    this.tickRunoff(dt); this.setT += dt; this.pt -= dt; const d = dirOf(this.off); let set = true;
    for (const p of this.p) { const c = this.ctl.find(c => c.pid === p.id && !c.gone), e = hyp(p.hx - p.x, p.hz - p.z), df = p.team !== this.off && p.slot < 4;
      if (c && c.in && df && c.idle < .4) { const nz = (p.z + c.in.mz * .3 - this.los) * d; move(p, c.in.mx, nz < 1 && c.in.mz * d < 0 ? 0 : c.in.mz, false, dt); p.hx = p.x; p.hz = p.z; }
      else if (e > .15) { this.go(p, p.hx, p.hz, dt); if (p.rush > 1 && e > 4) { p.x += p.vx * dt * (p.rush - 1); p.z += p.vz * dt * (p.rush - 1); } /* hurrying in from far downfield */ if (e > .9 && (p.team === this.off || this.setT < 3)) set = false; } else { p.vx = p.vz = 0; p.face = turn(p.face, p.team === this.off === (d > 0) ? 0 : Math.PI, dt * 9); if (!p.act) setAct(p, p.team === this.off && p.slot === 0 && (this.los - p.hz) * d < 2.5 ? ACT.CENTER : p.slot >= 4 ? ACT.STANCE : ACT.READY); }
      if (e > .5 && p.act >= 20) setAct(p, 0);
    }
    this.separate(); this.animate(dt); const cap = this.ctl[this.captain(this.off)]; if (cap?.in?.a & BTN.A) this.hike = true; // an early press counts as soon as everyone is set
    if (set && (cap ? this.hike && this.setT > .35 || this.pt <= 0 : this.setT > this.cpuSnap && !(this.score[this.off] > this.score[1 - this.off] && this.q === 4 && this.runoff > 0) || this.pt <= 0)) this.snap();
  }
  snap() {
    this.phase = 'live'; const pl = byId[this.play]; this.live = { t: 0, kind: 'scrim', fake: pl.pa || pl.run && pl.pull ? 1 : 0 }; this.car = this.off * 7; this.ball.m = 'held'; this.runoff = 0; this.drive.plays++; this.stats[this.off].plays = (this.stats[this.off].plays || 0) + 1;
    for (const p of this.p) { if (p.act >= 20) setAct(p, 0); p.hist = null; p.think = 0; } this.emit('snap', {});
  }
  ph_kickset(dt) { const c = this.ctl[this.captain(this.kick.team)]; for (const p of this.p) if (!p.act && p.slot >= 4 && this.kick.type !== 'kickoff') setAct(p, ACT.STANCE); this.animate(dt); const k = this.kick;
    if (k.stage < 3) this.meter(c?.in); else { k.t += dt; const p = this.p[k.team * 7], b = this.ball, d = dirOf(k.team), punt = k.type === 'punt', T = KICKRUN[k.type] || .66, u = Math.pow(clamp(k.t / T, 0, 1), 1.35); if (k.x0 === undefined) { k.x0 = p.x; k.z0 = p.z; }
      // He runs up, plants his left foot beside the ball and swings the right one through it. A punter walks into it and lets the ball drop onto his foot.
      const gx = punt ? k.x0 : b.x + .17 * d, gz = punt ? k.z0 + 1.0 * d : b.z - .40 * d, nx = lerp(k.x0, gx, u), nz = lerp(k.z0, gz, u); p.vx = (nx - p.x) / dt; p.vz = (nz - p.z) / dt; p.x = nx; p.z = nz; if (!p.act && k.t >= T - .42) setAct(p, ACT.KICK);
      if (punt) { const w = clamp((k.t - T + .24) / .24, 0, 1); b.x = p.x - .06 * d - .06 * d * w; b.z = p.z + (.42 + .33 * w) * d; b.y = 1.12 - .62 * w * w; }
      if (k.t >= T) { p.vx = 0; p.vz = 3 * d; this.kicked(); } } }

  ph_live(dt) {
    const L = this.live, b = this.ball; L.t += dt; if (!this.conv && !this.practice && !(L.kind === 'kick' && b.kind === 'kick' && b.m === 'air')) this.clock = Math.max(0, this.clock - dt);
    if (L.kind === 'scrim') { if (this.tick % 3 === 0) for (let s = 1; s < 4; s++) { const p = this.p[this.off * 7 + s]; (p.hist ||= []).unshift({ x: p.x, z: p.z, vx: p.vx, vz: p.vz }); if (p.hist.length > 14) p.hist.pop(); } if (!byId[this.play]?.run) { const r = rusher(this); if (r && !r.chip && r.eng < 0) for (let s = 4; s < 7; s++) if (dist(this.p[this.off * 7 + s], r) < 1.9) { r.chip = true; r.slow = .7; r.vx *= .55; r.vz *= .55; this.emit('pads', {}); break; } } /* squeezing through the line costs him a step */ this.handoffs(); }
    for (const p of this.p) this.drive1(p, dt);
    this.engagements(dt); this.separate(); this.animate(dt);
    if (this.phase !== 'live') return; this.ballStep(dt); if (this.phase !== 'live') return;
    if (this.car >= 0) this.carrierChecks();
    if (this.phase === 'live' && L.t > 40) this.endPlay('Whistle');
  }
  handoffs() {
    const pl = byId[this.play], L = this.live, qb = this.p[this.off * 7], rb = this.p[this.off * 7 + 1]; if (!pl.run || L.ran) return;
    if (pl.qb) { if (L.t >= pl.at) L.ran = true; return; }
    if (this.car !== qb.id || L.t < pl.at || isDown(qb)) return; const e = dist(qb, rb);
    if (e < (pl.toss ? 7.5 : 1.9) && !isDown(rb) || L.t > pl.at + 1 && e < 5) { L.ran = true; this.car = rb.id; setAct(qb, ACT.HAND); rb.lane = this.lane; this.follow(qb.id, rb.id); this.emit(pl.toss ? 'throw' : 'handoff', { type: 'touch', pid: qb.id }); } else if (L.t > pl.at + 1.2) L.ran = true;
  }
  // Whoever was holding the ball keeps control of it, unless a friend already plays the new carrier.
  follow(from, to) { if (this.ctl.some(c => c.pid === to && !c.gone)) return; const c = this.ctl.find(c => c.pid === from && !c.gone) || this.ctl.find(c => c.team === this.p[to].team && !c.gone); if (c) { c.pid = to; c.idle = Math.min(c.idle, 9); } }
  drive1(p, dt) {
    if (p.imm > 0) p.imm -= dt; if (p.cd > 0) p.cd -= dt; if (p.tcd > 0) p.tcd -= dt;
    if (p.act === ACT.TACKLED || p.act === ACT.DOWN) { const k = Math.exp(-6 * dt); p.vx *= k; p.vz *= k; p.x += p.vx * dt; p.z += p.vz * dt; return; }
    if (p.act === ACT.GETUP) { p.vx = p.vz = 0; return; }
    if (p.act === ACT.DIVE) { p.x += p.vx * dt; p.z += p.vz * dt; return; }
    const c = this.ctl.find(c => c.pid === p.id && !c.gone), carrier = this.car === p.id, pl = byId[this.play], scripted = this.live.kind === 'scrim' && pl?.run && !this.live.ran && p.team === this.off;
    const human = c && c.in && !scripted && (c.idle < (carrier ? 1e9 : p.team === possTeam(this) && !this.live.thrown ? .25 : .7)); // hands off = the player keeps doing his job
    const m = human && !(carrier && c.idle > .9 && p.slot === 0 && !this.live.ran && !this.live.caught && this.live.t < 1.6) ? { mx: c.in.mx, mz: c.in.mz, sp: c.in.sp, btn: c.in.a } : think(this, p, !!c);
    // A press is remembered for a moment, so one made while the last move is finishing, or just before the hand-off, still counts. Until the hand-off the quarterback himself takes no orders: a double click on the snap must not send him to the ground.
    if (c && c.in) { const role = scripted || carrier ? 'ball' : p.team === possTeam(this) ? 'block' : 'def'; if (c.in.a) { c.buf = c.in.a & ~(scripted ? BTN.D : 0) & ~(role === 'ball' ? 0 : BTN.Q); c.bufT = .45; c.bufR = role; m.btn = c.in.a; } else if (c.buf && c.bufR === role && (c.bufT -= dt) > 0) m.btn = c.buf; else c.buf = 0; if (scripted && p.slot === 0) m.btn = 0; }
    const act0 = p.act, cd0 = p.cd, used = () => { if (c && (p.act !== act0 || p.cd > cd0)) c.buf = 0; };
    if (human && carrier && p.slot === 0 && this.live.kind === 'scrim' && !this.live.ran && !m.sp && !this.live.turnover && !this.live.caught) { m.fx = p.x + m.mx * 2; m.fz = p.z + 12 * dirOf(p.team); }
    if (m.cmd) { if (m.cmd.t === 'kneel') { this.endPlay('Touchback', { touchback: 1 }); return; } if (!c) this.throwPass(p.id, m.cmd); }
    if (human) { p.want = p.team === possTeam(this) && !carrier && this.ball.m === 'held' ? this.nearFoe(p, 1.5) : -1; if (this.ball.m === 'air' && p.team !== this.ball.team || p.team !== possTeam(this)) p.wantDir = [m.mx, m.mz]; }
    if (p.eng >= 0) { p.wx = m.mx; p.wz = m.mz; if (m.btn && c) { this.button(p, m, true); used(); } return; }
    if (m.btn & BTN.J && !carrier) m.btn = m.btn & ~BTN.J | BTN.B; if (m.btn) { this.button(p, m, !!c); used(); }
    if (isDown(p)) return;
    if (p.act === ACT.THROW) { m.mx *= .35; m.mz *= .35; m.sp = false; m.fx = p.throw ? p.throw.x : m.fx; m.fz = p.throw ? p.throw.z : m.fz; }
    if (p.act === ACT.JUKE || p.act === ACT.LUNGE) { m.mx *= .25; m.mz *= .25; const n = hyp(p.vx, p.vz) || 1; m.mx += p.vx / n * .8; m.mz += p.vz / n * .8; }
    if (p.act === ACT.STIFF && p.sq >= 0 && carrier) { const q = this.p[p.sq], v = hyp(p.vx, p.vz); if (!isDown(q) && dist(p, q) < 6 && v > .5) { const run = Math.atan2(p.vx, p.vz), a = run + clamp(wrap(Math.atan2(q.x - p.x, q.z - p.z) - run), -1.15, 1.15); m.fx = p.x + Math.sin(a) * 5; m.fz = p.z + Math.cos(a) * 5; } } // square the shoulders to the man, keep running
    // Ball hawk: a person who breaks on the pass gets an extra step towards the landing spot.
    const b = this.ball; if (human && b.m === 'air' && b.kind === 'pass' && p.team !== b.team) { const x = b.tx - p.x, z = b.tz - p.z, d = hyp(x, z); if (d > .5 && (m.mx * x + m.mz * z) / d > .8) { p.boost = 1.1; move(p, m.mx, m.mz, m.sp, dt, m.fx, m.fz); p.boost = 1; if (!carrier) { p.x = clamp(p.x, -HW - 1.2, HW + 1.2); p.z = clamp(p.z, -60.5, 60.5); } return; } }
    move(p, m.mx, m.mz, m.sp, dt, m.fx, m.fz);
    if (!carrier) { p.x = clamp(p.x, -HW - 1.2, HW + 1.2); p.z = clamp(p.z, -60.5, 60.5); }
  }
  // Who is about to hit him: close, and closing fastest.
  threat(p) { let b = -1, m = 5.5; for (const q of this.p) if (q.team !== p.team && !isDown(q) && q.eng < 0) { const e = dist(p, q), cl = -((q.x - p.x) * (q.vx - p.vx) + (q.z - p.z) * (q.vz - p.vz)) / (e || 1), s = e - clamp(cl, -3, 6) * .3; if (e < 5.5 && s < m) { m = s; b = q.id; } } return b; }
  nearFoe(p, r) { let b = -1; for (const q of this.p) if (q.team !== p.team && !isDown(q)) { const e = dist(p, q); if (e < r) { r = e; b = q.id; } } return b; }
  button(p, m, human) {
    const a = m.btn, L = this.live, carrier = this.car === p.id, air = this.ball.m === 'air';
    if (p.eng >= 0) { if (a & (BTN.B | BTN.A) && p.team !== possTeam(this) && p.cd <= 0) { p.cd = .55; const o = this.p[p.eng]; if (rnd(this) < .17 + (p.r.str - o.r.blk) * .008 + p.engT * .08) this.shed(o, p); else this.emit('pads', {}); } return; }
    if (carrier) {
      if (L.kind === 'scrim' && p.slot === 0 && p.team === this.off && !L.ran && !L.caught && (p.z - this.los) * dirOf(p.team) < 0 && !(a & (BTN.B | BTN.D))) return; p.chg = 0;
      if (p.act && !(human && p.act === ACT.CATCH && p.at > .13) || p.cd > 0) return; /* once the ball is in his hands a person can go straight into a move */ const tired = p.st < 12; let v = hyp(p.vx, p.vz);
      if (a & BTN.D) { const n = v || 1, d = v > 1 ? [p.vx / n, p.vz / n] : [Math.sin(p.face), Math.cos(p.face)]; setAct(p, ACT.DIVE); p.vx = d[0] * Math.max(6, v * .95); p.vz = d[1] * Math.max(6, v * .95); this.emit('dive', { pid: p.id }); return; }
      if (tired) return;
      if (a & BTN.J || a & BTN.A && !human) { const fx = Math.sin(p.face), fz = Math.cos(p.face); let s = m.mx * fz - m.mz * fx; if (Math.abs(s) < .25) { const q = this.nearFoe(p, 5); s = q >= 0 ? -((this.p[q].x - p.x) * fz - (this.p[q].z - p.z) * fx) : 1; } s = s >= 0 ? 1 : -1; v = Math.max(v, 3); setAct(p, ACT.JUKE, s); p.vx = fx * v * .6 + fz * s * 5.2; p.slow = .4; p.vz = fz * v * .6 - fx * s * 5.2; p.cd = 1; p.st -= 16; }
      else if (a & BTN.B) { setAct(p, ACT.SPIN, rnd(this) < .5 ? 1 : -1); p.vx *= .8; p.vz *= .8; p.slow = .4; p.cd = 1.1; p.st -= 16; }
      else if (a & BTN.C) { const q = this.threat(p); p.sq = q; setAct(p, ACT.STIFF, q >= 0 ? Math.sign((this.p[q].x - p.x) * Math.cos(p.face) - (this.p[q].z - p.z) * Math.sin(p.face)) || 1 : 1); p.slow = .5; p.cd = 1.15; p.st -= 16; }
      else if (a & BTN.Q) { setAct(p, ACT.TRUCK); p.cd = 1; p.st -= 16; }
      else if (a & (BTN.H | BTN.A)) { setAct(p, ACT.HURDLE); p.cd = 1.1; p.st -= 18; }
      if (p.act) { p.moves = (p.moves || 0) + 1; p.moveT = this.t; }
      return;
    }
    if (p.act || p.cd > 0 || isDown(p)) return;
    if (a & BTN.D) { const c = this.car >= 0 ? this.seen(p, this.p[this.car]) : this.ball, aim = facing(p, c) > .6 && p.team !== possTeam(this) || air; let dx = c.x + (c.vx || 0) * .22 - p.x, dz = c.z + (c.vz || 0) * .22 - p.z; if (air) { dx = this.ball.tx - p.x; dz = this.ball.tz - p.z; } let n = hyp(dx, dz) || 1; if (!aim || n > 6) { dx = Math.sin(p.face); dz = Math.cos(p.face); n = 1; } setAct(p, ACT.DIVE); p.face = Math.atan2(dx, dz); const s = Math.max(7.2, Math.min(10, hyp(p.vx, p.vz) * 1.05)); p.vx = dx / n * s; p.vz = dz / n * s; p.cd = .5; this.emit('dive', { pid: p.id }); }
    else if (a & BTN.A && (air || human)) { setAct(p, ACT.JUMP); p.cd = .5; p.jumpT = this.t; }
    else if (a & BTN.B && p.team !== possTeam(this) && this.car >= 0) { const c = this.seen(p, this.p[this.car]), e = dist(p, c); if (human && e > 2.6) { p.cd = .3; } setAct(p, ACT.LUNGE); const n = e || 1, s = Math.max(7.5, hyp(p.vx, p.vz) + 1); if (facing(p, c) > .2) { const lead = .12; let x = c.x + c.vx * lead - p.x, z = c.z + c.vz * lead - p.z, k = hyp(x, z) || 1; p.vx = x / k * s; p.vz = z / k * s; } p.cd = human ? .75 : .8; }
  }
  animate(dt) {
    for (const p of this.p) {
      p.at += dt; const D = DUR[p.act]; p.y = 0; if (Math.abs(p.x) > 22.5) { p.x = Math.sign(p.x) * 22.5; p.vx = 0; } if (Math.abs(p.z) > 63.5) { p.z = Math.sign(p.z) * 63.5; p.vz = 0; } // the wall
      if (p.act === ACT.JUMP || p.act === ACT.HURDLE) { const u = p.at / D; p.y = (p.act === ACT.JUMP ? 3.4 : 3.1) * u * (1 - u); }
      if (p.act === ACT.TACKLED && this.phase === 'live' && p.at > .8 && p.id !== this.car && !p.held) setAct(p, ACT.DOWN); // run over, and the play goes on
      if (p.act === ACT.THROW && p.throw && p.at > .2) this.release(p);
      if (D && p.at >= D) { if (p.act === ACT.DIVE) { const c = this.car === p.id && this.phase === 'live'; setAct(p, ACT.DOWN, 0); if (c) this.endPlay('Down by diving'); } else if (p.act === ACT.DOWN) { if (this.phase === 'live') { setAct(p, ACT.GETUP); p.at = .55; } } else setAct(p, 0); }
    }
  }

  /* ================= bodies ================= */
  engagements(dt) {
    const T = possTeam(this), c = this.car >= 0 ? this.p[this.car] : null, L = this.live, d = dirOf(T), run = L.ran || L.caught || L.turnover || L.kind === 'kick' || c && c.slot !== 0, called = L.kind === 'scrim' && byId[this.play]?.run && !L.turnover, hole = called && (!c || (c.z - this.los) * d < 3) ? this.lane : undefined;
    for (const b of this.p) {
      if (b.eng >= 0 && b.slot >= 4 && L.t > SCREEN.go && L.t < 2.6 && leadsScreen(this, b) && this.p[b.eng].slot >= 4) { const q = this.p[b.eng]; this.unlink(b); q.imm = 1.2; b.imm = .4; continue; } // screen: let him by
      if (b.team !== T || b.id === this.car) { if (b.team === T && b.eng >= 0) this.unlink(b); continue; }
      if (b.eng < 0) {
        if (b.want < 0 || !free(b) || b.act || b.cd > 0) continue; let q = null, m = called && b.slot >= 4 && L.t < 1.1 ? 1.6 : 1.25;
        for (const e of this.p) if (e.team !== T && e.eng < 0 && !isDown(e) && e.act !== ACT.LUNGE && e.imm <= 0 && !(e.slot >= 4 && L.t > SCREEN.go && leadsScreen(this, b)) && !(called && b.slot === this.lead && L.t < 1.8 && e.slot !== 1 && leadOn(this))) { const r = dist(b, e); if (r < m && facing(b, e) > 0 && facing(e, b) > -.55) { m = r; q = e; } }
        if (!q || this.ball.m === 'loose') continue; b.eng = q.id; q.eng = b.id; b.engT = q.engT = 0; q.wx = q.wz = 0; setAct(b, 0); setAct(q, 0); this.emit('pads', {}); continue;
      }
      const q = this.p[b.eng]; b.engT += dt; q.engT += dt; const gap = dist(b, q); if (gap > 1.9 || isDown(q) || isDown(b) || this.ball.m === 'loose') { this.unlink(b); continue; }
      const k = (q.r.str - b.r.blk) * .012, cx = c ? c.x : this.ball.x, cz = c ? c.z : this.ball.z; let wx = cx - q.x, wz = cz - q.z, n = hyp(wx, wz) || 1; wx /= n; wz /= n;
      if (q.wx || q.wz) { const h = this.ctl.some(o => o.pid === q.id && !o.gone && o.idle < .5); if (h) { wx = q.wx; wz = q.wz; } }
      let nx = (q.x - b.x) / (gap || 1), nz = (q.z - b.z) / (gap || 1);
      const rush = run || called ? .3 : Math.min(1.5, .55 + b.engT * .3) * (1 + k * 1.6), drv = run || called ? 1.5 - k * 3 : 0, off = hole === undefined ? 9 : q.x - hole, wall = Math.abs(off) < 3.6 ? (Math.sign(off) || 1) * (1.5 - k * 3) : 0; // on a run, turn him out of the hole
      const vx = wx * rush + nx * drv * (wall ? .3 : 1) + wall, vz = wz * rush + (nz * .5 + d * .5) * drv, e = 7 * dt;
      q.vx += (vx - q.vx) * e; q.vz += (vz - q.vz) * e; q.x += q.vx * dt; q.z += q.vz * dt;
      const tx = q.x + wx * .92, tz = q.z + wz * .92, s = Math.min(1, dt * 3.4); let gx = lerp(b.x, tx, s) - q.x, gz = lerp(b.z, tz, s) - q.z; const g = hyp(gx, gz) || 1; const ox = b.x, oz = b.z; b.x = q.x + gx / g * .92; b.z = q.z + gz / g * .92; b.vx = (b.x - ox) / dt * .5 + q.vx * .5; b.vz = (b.z - oz) / dt * .5 + q.vz * .5;
      b.face = turn(b.face, Math.atan2(q.x - b.x, q.z - b.z), 12 * dt); q.face = turn(q.face, Math.atan2(b.x - q.x, b.z - q.z), 12 * dt);
      const cpu = this.cpu(q.team), hz = (called && b.slot === this.lead && q.slot === 1 ? 1.2 + b.engT * 4.5 : called ? (b.engT < (byId[this.play].draw ? .9 : .6) ? .03 : .15 + b.engT * .27) * (this.lead >= 0 ? byId[this.play].pull ? 3.4 : 2.1 : 1) : run ? .28 + b.engT * .3 : L.t < (this.isHuman(b.team) ? 2.4 : .8) ? .015 : (.055 + .085 * b.engT) * (this.isHuman(b.team) ? .56 : 1)) * clamp(1 + k * 2.4, .4, 2) * cpu.shed; if (rnd(this) < hz * dt) { this.shed(b, q); continue; }
      if (c && dist(q, c) < 1.05 && q.tcd <= 0 && c.act !== ACT.HURDLE) { q.tcd = .8; if (rnd(this) < (called ? .18 : .3)) { this.unlink(b); this.contact(q, c, .22); if (this.phase !== 'live') return; } }
    }
  }
  unlink(b) { const q = this.p[b.eng]; if (q && q.eng === b.id) { q.eng = -1; } b.eng = -1; }
  shed(b, q) { this.unlink(b); b.cd = .75; b.slow = .6; b.vx *= .4; b.vz *= .4; q.imm = 1.15; q.bt = -1; setAct(q, ACT.SHED, rnd(this) < .5 ? 1 : -1); setAct(b, ACT.STUMBLE); b.at = .3; const s = q.ad, fx = Math.sin(q.face), fz = Math.cos(q.face); q.vx = fx * 2 + fz * s * 3.6; q.vz = fz * 2 - fx * s * 3.6; this.emit('pads', { hard: 1 }); }
  // Nobody shares space. A man on the ground takes up his whole length, and a man in the air still has a body.
  separate() {
    const lying = p => p.act === ACT.TACKLED || p.act === ACT.DIVE ? .78 * Math.min(1, p.at / .35) : p.act === ACT.DOWN ? .78 : p.act === ACT.GETUP ? .78 * Math.max(0, 1 - p.at / 1.5) : 0;
    const P = this.p; for (let i = 0; i < 14; i++) for (let j = i + 1; j < 14; j++) { const a = P[i], b = P[j]; if (a.eng === b.id) continue; if (Math.abs(a.x - b.x) > 2.2 || Math.abs(a.z - b.z) > 2.2) continue; const live = this.phase === 'live', la = lying(a), lb = lying(b), down = isDown(a) || isDown(b); if (a.act === ACT.HURDLE && a.y > .3 || b.act === ACT.HURDLE && b.y > .3) continue;
      if (down) { if ((a.with === b.id || b.with === a.id) && a.act !== ACT.GETUP && b.act !== ACT.GETUP && Math.min(a.at, b.at) < .3 || live && (a.id === this.car || b.id === this.car)) continue; let m = 9, ux = 0, uz = 0; const ax = Math.sin(a.face) * la, az = Math.cos(a.face) * la, bx = Math.sin(b.face) * lb, bz = Math.cos(b.face) * lb; for (let i = -1; i <= 1; i += .5) for (let j = -1; j <= 1; j += .5) { const x = b.x + bx * j - a.x - ax * i, z = b.z + bz * j - a.z - az * i, e = hyp(x, z); if (e < m) { m = e; ux = x; uz = z; } }
        const up = Math.max(a.act === ACT.GETUP ? a.at : 0, b.act === ACT.GETUP ? b.at : 0), r = (live ? la && lb ? .5 : .56 : la && lb ? .62 : .84) + (live ? .3 : .16) * Math.min(1, up / .9); if (m >= r) continue; if (m < .02) { ux = b.x - a.x || .01; uz = b.z - a.z; m = hyp(ux, uz) || .01; } const n = hyp(ux, uz) || 1, k = Math.min(live ? .055 : .13, r - Math.min(m, r)), wa = isDown(a) ? isDown(b) ? .5 : live ? .25 : .1 : isDown(b) ? live ? .75 : .9 : .5; a.x -= ux / n * k * wa; a.z -= uz / n * k * wa; b.x += ux / n * k * (1 - wa); b.z += uz / n * k * (1 - wa); if (!live && isDown(a) !== isDown(b)) { const w = isDown(a) ? b : a, o = isDown(a) ? 1 : -1, nx = ux / n * o, nz = uz / n * o, q = w.vx * nx + w.vz * nz; if (q < -.3) { const t = -w.vx * nz + w.vz * nx, g = (t < 0 ? -1 : 1) * Math.min(.05, -q / 60); w.x -= nz * g; w.z += nx * g; } } /* walk round him, not over him */ continue; }
      const r = !live && (this.phase === 'call' || this.phase === 'dead') ? 1.06 : a.team === b.team ? .68 : .84, dx = b.x - a.x, dz = b.z - a.z, e = hyp(dx, dz); if (e >= r || e < 1e-5) continue; const k = (r - e) / e * .5, wa = a.id === this.car ? .3 : 1, wb = b.id === this.car ? .3 : 1; a.x -= dx * k * wa; a.z -= dz * k * wa; b.x += dx * k * wb; b.z += dz * k * wb; }
  }
  // A tackler holds on: he is dragged round behind the way the runner falls, and lands across his legs.
  holdOn(dt) {
    for (const p of this.p) { if (p.act !== ACT.TACKLED && p.act !== ACT.DIVE && p.act !== ACT.DOWN) { p.tf = undefined; p.with = -1; continue; } if (p.tf !== undefined) p.face = turn(p.face, p.tf, (p.with >= 0 ? 9 : 7) * dt); const c = p.with >= 0 ? this.p[p.with] : null; if (!c || c.fall === undefined || !isDown(c) || c.act === ACT.GETUP || p.act === ACT.DOWN && p.at > .1) continue; const s = Math.sin(c.fall), k = Math.cos(c.fall), m = 1 - Math.exp(-10 * dt), back = c.ad < 0 && c.act === ACT.TACKLED && c.at > .2 || c.act === ACT.DOWN && c.ad < 0, w = back ? .70 : .36, l = back ? .92 : 1.02; /* on his back his legs lie toward the tackler, so the tackler ends up beside them */ p.x += (c.x - s * l + k * w * p.side - p.x) * m; p.z += (c.z - k * l - s * w * p.side - p.z) * m; p.vx = c.vx; p.vz = c.vz; }
  }
  carrierChecks() {
    const c = this.p[this.car], T = c.team, d = dirOf(T), L = this.live;
    if (L.kind === 'scrim' && T === this.off && c.slot === 0 && !L.ran && !L.thrown && (c.z - this.los) * d > .02) L.ran = L.scramble = true;
    if (L.ezone === T && c.z * d > -49) L.ezone = undefined;
    if ((c.z * d) + .35 >= GOAL && Math.abs(c.x) < HW) { this.touchdown(c); return; }
    if (Math.abs(c.x) > HW - .1) { this.endPlay('Out of bounds', { oob: 1 }); return; }
    if (c.z * d < -BACK + .2) { this.endPlay('Out of the end zone'); return; }
    const pocket = L.kind === 'scrim' && c.slot === 0 && T === this.off && !L.ran && !L.thrown; // a lagging passer is hit when the man reaches him on his own screen, so the throw he got away in time counts
    for (const q of this.p) {
      if (q.team === T || q.eng >= 0 || q.tcd > 0 || q.act === ACT.DOWN || q.act === ACT.GETUP || q.act === ACT.TACKLED || q.act === ACT.STUMBLE) continue;
      const w = this.seen(q, c), e = pocket && !this.lateFor(q) ? dist(this.seen(c, q), c) : dist(q, w), reach = q.act === ACT.DIVE ? 1.15 : q.act === ACT.LUNGE ? 1.12 : c.act === ACT.STIFF && c.at < .5 && facing(c, q) > -.2 ? 1.12 : .88; if (e > reach) continue; if (q.act !== ACT.DIVE && facing(q, w) < -.1) continue; if (L.grace > L.t) continue;
      // A person rushing the passer has to press tackle or dive. Bumping into him is not a sack.
      if (L.kind === 'scrim' && c.slot === 0 && T === this.off && !L.ran && !L.thrown && !L.caught && q.act !== ACT.DIVE && q.act !== ACT.LUNGE && this.ctl.some(o => o.pid === q.id && !o.gone && o.idle < .5)) continue;
      q.tcd = .7; this.contact(q, c, 0); if (this.phase !== 'live' || this.car !== c.id) return;
    }
  }
  contact(q, c, bonus) {
    const front = facing(c, q), v = hyp(c.vx, c.vz), at = c.at, dive = q.act === ACT.DIVE, lunge = q.act === ACT.LUNGE; let k = .11 + bonus + (c.r.elu - q.r.tak) * .0042 + (c.r.str - q.r.str) * .0015 + (v > 7 && Math.abs(front) < .6 ? .04 : 0);
    const spam = Math.pow(.62, Math.max(0, (c.moves || 0) - 1));
    // Every move has a short window. Early, late or from behind, it does next to nothing.
    const behind = front < -.15, hit = (a, b, z) => at >= a && at <= b ? 1 : at > b && at < b + z ? .3 : .12; if (behind && c.act !== ACT.SPIN) k -= .03;
    else if (c.act === ACT.JUKE) k += .46 * hit(0, .26, .08) * spam + (dive || lunge ? .12 : 0); else if (c.act === ACT.SPIN) k += (behind ? .2 : .50) * hit(.06, .26, .12) * spam;
    else if (c.act === ACT.STIFF) k += (.56 + (c.r.str - q.r.str) * .006) * hit(.03, .22, .12) * spam - (dive ? .25 : 0); else if (c.act === ACT.TRUCK) k += front > .4 ? (.55 + (c.r.str - q.r.str) * .008) * hit(.03, .26, .12) * spam : 0; else if (c.act === ACT.HURDLE) k += dive ? .85 : (at > .1 && at < .45 ? .22 : -.05); else if (dive) k += .06;
    if (c.act === ACT.THROW) k -= .05; if (c.slot === 0 && !this.live.ran) k -= .02; if (lunge && !(c.act)) k -= .03;
    for (const o of this.p) if (o.team === q.team && o !== q && !isDown(o) && dist(o, c) < 1.7) k -= .1;
    const cd = this.cpu(q.team); if (!this.isHuman(q.team)) k += this.diff === 0 ? .06 : 0;
    k = clamp(k, .02, .88);
    if (rnd(this) < k) { const s = Math.sign((q.x - c.x) * Math.cos(c.face) - (q.z - c.z) * Math.sin(c.face)) || 1; if (dive) { q.vx *= .5; q.vz *= .5; } else { setAct(q, ACT.STUMBLE, s); q.vx = q.vx * .3; q.vz = q.vz * .3; if (c.act === ACT.STIFF || c.act === ACT.TRUCK) { const n = hyp(q.x - c.x, q.z - c.z) || 1, arm = c.act === ACT.STIFF, f = arm ? 4.4 : 3.6; let ux = (q.x - c.x) / n, uz = (q.z - c.z) / n; if (arm) { ux = ux * .45 + Math.cos(c.face) * s * .9; uz = uz * .45 - Math.sin(c.face) * s * .9; const m = hyp(ux, uz) || 1; ux /= m; uz /= m; } /* the arm throws him aside, out of the running path */ q.vx = ux * f + c.vx * (arm ? .1 : .25); q.vz = uz * f + c.vz * (arm ? .1 : .25); } } if (c.act === ACT.TRUCK) { const a = Math.atan2(c.vx, c.vz); setAct(q, ACT.TACKLED, -1); q.tf = undefined; q.with = -1; q.face = a + Math.PI; q.vx = c.vx * .55 + Math.cos(a) * s * 1.6; q.vz = c.vz * .55 - Math.sin(a) * s * 1.6; } q.tcd = 1.2; if (c.act !== ACT.HURDLE) { const f = c.act === ACT.STIFF ? .74 : c.act === ACT.JUKE ? .9 : c.act === ACT.TRUCK ? .68 : .76; c.vx *= f; c.vz *= f; c.slow = c.act === ACT.JUKE ? .3 : .55; } /* winning a collision still costs speed */ if (!c.act) { setAct(c, ACT.STIFF, s); c.at = .15; } if (c.act === ACT.STIFF) c.at = Math.min(c.at, .16); this.emit('broke', { pid: c.id, stiff: c.act === ACT.STIFF }); return; }
    const closing = hyp(c.vx - q.vx, c.vz - q.vz), hard = closing > 10.5 || dive && closing > 8.5;
    const fum = L_fum(this, c, hard, dive); c.act === ACT.THROW && c.throw && (c.throw = null);
    if (rnd(this) < fum) { this.fumble(c, q); return; }
    this.tackle(c, q, hard, front);
  }
  tackle(c, q, hard, front) {
    const d = dirOf(c.team), v = c.vz * d; // fall the way the hit sends him: 1 forward, -1 backward, 2 and 3 over the right or left shoulder
    const n0 = hyp(c.x - q.x, c.z - q.z) || 1, drive = 3.4 + hyp(q.vx, q.vz) * (hard ? .5 : .3); c.fall = Math.atan2((c.x - q.x) / n0 * drive + c.vx * .55, (c.z - q.z) / n0 * drive + c.vz * .55); const go = wrap(c.fall - c.face), back = Math.abs(go) > 1.85, side = back ? Math.abs(go) < 2.6 ? go > 0 ? 3 : 2 : 1 : Math.abs(go) > .5 ? go > 0 ? 3 : 2 : 1;
    setAct(c, ACT.TACKLED, back ? -side : side); c.tf = back ? c.fall + Math.PI : c.fall; c.with = -1; const diving = q.act === ACT.DIVE; if (diving) q.ad = 1; else setAct(q, ACT.DIVE, 1); q.tf = c.fall; q.side = Math.sign((q.x - c.x) * Math.cos(c.fall) - (q.z - c.z) * Math.sin(c.fall)) || 1;
    const mx = (c.vx * .6 + q.vx * .4) * (hard ? 1 : .8), mz = (c.vz * .6 + q.vz * .4) * (hard ? 1 : .8); c.vx = mx; c.vz = mz; q.vx = mx; q.vz = mz; q.with = c.id;
    q.s.tkl++; const sack = this.live.kind === 'scrim' && c.team === this.off && c.slot === 0 && !this.live.ran && !this.live.thrown && !this.live.turnover;
    this.emit('tackle', { hard, sack, pid: c.id, by: q.id }); const fwd = clamp(v * .1, 0, .75); this.endPlay(sack ? 'SACKED' : 'Tackle', { spot: c.z + fwd * d, by: q.id, sack, hard });
  }
  fumble(c, q) {
    const b = this.ball; this.car = -1; const a = c.face + (rnd(this) - .5) * 2.6; Object.assign(b, { m: 'loose', kind: 'fumble', x: c.x, y: 1.1, z: c.z, vx: Math.sin(a) * 3.2, vz: Math.cos(a) * 3.2, vy: 3, t: 0, team: c.team, lost: c.id }); setAct(c, ACT.TACKLED, 1); setAct(q, ACT.TACKLED, 1); c.fumT = this.t; this.live.fz = c.z; for (const p of this.p) if (p.eng >= 0) this.unlink(p); this.say('FUMBLE!'); this.emit('fumble', { pid: c.id });
    setTimeoutDown(q); setTimeoutDown(c); this.live.fumbled = true; this.credit(c);
  }

  /* ================= ball ================= */
  ballStep(dt) {
    const b = this.ball, L = this.live; b.t += dt;
    if (b.m === 'held') { const c = this.p[this.car]; b.x = c.x; b.z = c.z; b.y = 1.15 + c.y; b.vx = c.vx; b.vz = c.vz; return; }
    b.px = b.x; b.py = b.y; b.pz = b.z; b.vy -= GRAV * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.m === 'air' && b.kind === 'pass') return this.passStep(dt);
    if (b.m === 'air') return this.kickStep(dt);
    // loose ball
    if (b.y < .16) this.bounce(b, dt);
    const d = dirOf(b.team), kick = b.kind === 'kick';
    if (kick && b.z * d > GOAL) return this.endPlay('Touchback', { touchback: 1 });
    if (Math.abs(b.x) > HW || Math.abs(b.z) > BACK) { if (kick) return this.kickOut(); if (b.z * d < -GOAL) return this.endPlay('SAFETY', { safety: b.team }); if (b.z * d > GOAL) return this.endPlay('Touchback', { touchback: 1, to: 1 - b.team }); return this.endPlay('Out of bounds', { oob: 1, spot: b.z, fumOut: b.team }); }
    if (b.t < (kick ? .1 : .45) || b.y > 1.3) { if (b.t < 12) return; }
    if (kick && b.t > 7) return this.endPlay('Downed', { downed: 1, spot: b.z });
    let n = null, m = 1; for (const p of this.p) { if (isDown(p) || p.act === ACT.STUMBLE || p.id === b.lost && b.t < 1.4) continue; if (kick && p.team === b.team && this.live.type !== 'punt' && Math.abs(b.z - b.z0) < 10) continue; const e = dist(p, b); if (e < m) { m = e; n = p; } } if (!n) return;
    if (kick && n.team === b.team) { if (L.type === 'punt') return this.endPlay('Punt downed', { downed: 1, spot: b.z }); this.say('ONSIDE KICK RECOVERED!'); this.take(n); this.live.turnover = false; this.live.kept = true; this.endPlay('Recovered', { keep: n.team, spot: b.z }); return; }
    const scrum = this.p.filter(p => p.team !== n.team && !isDown(p) && dist(p, n) < 1.9).length; this.take(n); if (!kick) { if (n.team !== b.team) { this.live.turnover = true; this.stats[b.team].to++; this.zoneCheck(n); this.say('TURNOVER!'); this.emit('turnover', { team: n.team }); } else this.live.recov = true; setAct(n, ACT.CATCH); n.at = .2; if (scrum) { setAct(n, ACT.TACKLED, 1); n.vx = n.vz = 0; this.endPlay('Fumble recovered', { spot: n.z }); } } else { this.live.returned = true; this.live.caughtIn = false; }
  }
  // A football never bounces true: every hop loses speed and kicks off sideways, then it rolls to a stop.
  bounce(b, dt) { if (this.phase !== 'live') b.m = 'loose'; b.y = .16; if (Math.abs(b.vy) > 1.2) { b.vy = -b.vy * .48; const w = b.kind === 'kick' ? 1.2 : 1.8; b.vx = b.vx * .7 + (rnd(this) - .5) * w; b.vz = b.vz * .7 + (rnd(this) - .5) * w; } else { b.vy = 0; const k = Math.exp(-(b.kind === 'kick' ? 2.1 : 1.5) * dt); b.vx *= k; b.vz *= k; } }
  zoneCheck(p) { this.live.ezone = p.z * dirOf(p.team) < -GOAL ? p.team : undefined; }
  take(p) { this.car = p.id; this.ball.m = 'held'; this.live.takeZ = p.z; this.live.grace = this.live.t + .22; p.moves = 0; p.lane = undefined; if (p.act === ACT.JUMP) p.at = Math.max(p.at, .35); this.follow(-1, p.id); for (const q of this.p) q.react = this.live.thrown ? (this.ball.t > (q.aware ?? 1) ? 0 : .15) : undefined; }
  kickOut() { const b = this.ball, L = this.live; if (L.type === 'kickoff') return this.endPlay('Kick out of bounds', { kickOob: 1 }); return this.endPlay('Out of bounds', { downed: 1, spot: b.z }); }
  kickStep() {
    const b = this.ball, L = this.live, d = dirOf(b.team);
    if (b.goal) { const pz = b.pz * d, z = b.z * d; if (pz < BACK && z >= BACK) { const u = (BACK - pz) / (z - pz), x = lerp(b.px, b.x, u), y = lerp(b.py, b.y, u), good = Math.abs(x) < 3.08 && y > 3.33; b.good = good; if (!good && Math.abs(Math.abs(x) - 3.08) < .22 && y > 3) { this.emit('doink', {}); b.vz *= -.3; b.vx *= -.5; } this.goalResult(good); } else if (b.y < .1) { b.y = .1; this.goalResult(false, true); } return; }
    if (b.y < 2.3 && b.vy < 0) { const r = this.p[b.ret]; let n = null, m = 1.25; for (const p of this.p) if (p.team !== b.team && !isDown(p)) { const e = dist(p, b); if (e < m) { m = e; n = p; } } if (n && b.y > .3) { const muff = rnd(this) < .012; if (!muff) { this.zoneCheck(n); this.take(n); L.returned = true; L.caughtIn = n.z * dirOf(n.team) < -GOAL; setAct(n, ACT.CATCH); n.at = .22; L.grace = L.t + .1; this.emit('catch', { pid: n.id, kick: 1 }); return; } } }
    if (b.y <= .12) { if (b.z * d > GOAL) return this.endPlay('Touchback', { touchback: 1 }); if (Math.abs(b.x) > HW) return this.kickOut(); b.m = 'loose'; b.t = 0; b.y = .16; b.vy = Math.min(6, -b.vy * .42); b.vx = b.vx * .5 + (rnd(this) - .5) * 3; b.vz = b.vz * (L.type === 'kickoff' ? .33 : .28) + (rnd(this) - .5) * 2.6; this.emit('bounce', {}); }
  }
  passStep(dt) {
    const b = this.ball, L = this.live, off = b.team;
    if (b.y <= .1) { this.emit('bounce', {}); return this.incomplete(b.away ? 'Thrown away' : 'Incomplete'); }
    if (Math.abs(b.x) > HW + 3 || Math.abs(b.z) > BACK + 3) return this.incomplete(b.away ? 'Thrown away' : 'Out of bounds');
    if (b.t < .1) return; const v = hyp(b.vx, b.vz);
    if (this.slowed !== this.serial && !b.tip && !b.away && b.T - b.t < .19 && this.p.some(p => p.team === off && p.slot < 4 && p.id !== b.from && p.eng < 0 && !isDown(p) && hyp(p.x + p.vx * .1 - b.tx, p.z + p.vz * .1 - b.tz) < 1.3)) { this.slowed = this.serial; this.slo = -this.tick; } // the last moment before his hands, and the catch itself
    let hits = null; for (const p of this.p) {
      if (p.id === b.from && !b.tip || p.team === off && p.slot >= 4 || p.act === ACT.TACKLED || p.act === ACT.DOWN || p.act === ACT.GETUP || p.act === ACT.STUMBLE || p.tried) continue;
      const line = p.eng >= 0 || p.slot >= 4 && p.team !== off; const dive = p.act === ACT.DIVE, jump = p.act === ACT.JUMP, R = line ? .45 : dive ? 1.35 : jump ? 1.15 : p.team === off && this.isHuman(off) ? 1.2 : 1.05, top = (dive ? 1.4 : line ? 2.35 : 2.45) + p.y; const e = dist(p, b), was = p.pd ?? 99; p.pd = e;
      if (e > R || b.y > top || b.y < .12) continue; if (e < was - .004 && e > .42 && b.t < b.T + .15) continue; // let it travel to the closest point
      const c = this.ctl.find(c => c.pid === p.id && !c.gone), timed = !!c && jump && p.at + c.late / 60 > .08 && p.at < .5; if (p.team !== off && !c && b.t < (p.aware ?? .3) * .8 && !line) continue; (hits ||= []).push({ p, e, line, dive, jump, c, timed });
    }
    if (!hits) return; // A well-timed jump gets first touch on the ball: that is the reward for reading the throw yourself.
    for (const h of hits) h.o = h.e + (rnd(this) - .5) * .5 - (h.timed ? .55 : 0); hits.sort((a, c) => a.o - c.o); const rival = hits.find(h => h.timed);
    for (const h of hits) if (this.attempt(h, v, rival && rival.p.team !== h.p.team)) return;
  }
  attempt({ p, e, line, dive, jump, c, timed }, v, beaten) {
    const b = this.ball, off = b.team, foe = this.p.filter(q => q.team !== p.team && !isDown(q) && q.act !== ACT.STUMBLE && q.slot !== 0 | q.team !== off && dist(q, b) < 1.75); p.tried = true;
    const near = foe.reduce((m, q) => Math.min(m, dist(q, b)), 9), tight = clamp((1.75 - near) / 1.2, 0, 1); let k, see = clamp(facing(p, { x: b.x - b.vx * .2, z: b.z - b.vz * .2 }) + 1, 0, 1); if (e < .35) see = Math.max(see, .7);
    if (p.team === off) {
      k = .935 + (this.isHuman(off) ? .03 : 0) + (p.r.cat - 86) * .006 - Math.max(0, e - .55) * .34 - tight * (.40 - (this.isHuman(off) ? .06 : 0) + (foe[0]?.r.cov || 70) * .0012 - 0.06) - (b.type === 'bullet' && b.T < .45 ? .05 : 0) - (dive ? .2 : 0) - (1 - see) * .15 + (timed ? .16 : 0) - (beaten ? .22 : 0) - (b.tip ? .3 : 0) - (p.act === ACT.JUKE ? .1 : 0);
      if (rnd(this) < k) return this.caught(p); const r = rnd(this);
      if (tight > .2) { const q = foe.sort((a, c) => dist(a, b) - dist(c, b))[0]; if (!q.act) setAct(q, ACT.SWAT); return r < .27 ? this.tip(p) : this.bat(q, 'BROKEN UP'); } return r < .16 ? this.tip(p) : this.bat(p, 'DROPPED');
    }
    const cpu = this.cpu(p.team), mate = near < 1.2;
    if (line) k = .03; else { k = (.47 + (p.r.cat - 70) * .006 + (p.r.cov - 85) * .003 - Math.max(0, e - .45) * .45 - (mate ? .26 : 0) - (v > 24 ? .1 : 0) - (dive ? .18 : 0) - (1 - see) * .25) * cpu.pick + (timed ? .34 : 0) + (b.tip ? .12 : 0) + (c && !timed ? -.12 : 0); if (this.conv) k *= .3; }
    const r = rnd(this); if (r < clamp(k, .01, .9)) return this.caught(p); if (line && rnd(this) < .75) return false;
    const touch = line ? .8 : mate ? .5 + (p.r.cov - 85) * .008 + (timed || jump ? .2 : 0) - Math.max(0, e - .6) * .5 : .7 - Math.max(0, e - .6) * .6; if (rnd(this) > touch) return false;
    if (!p.act) setAct(p, ACT.SWAT); return rnd(this) < .24 ? this.tip(p) : this.bat(p, 'SWATTED');
  }
  tip(p) { const b = this.ball; b.tip = true; b.vx = b.vx * .14 + (rnd(this) - .5) * 4; b.vz = b.vz * .14 + (rnd(this) - .5) * 4; b.vy = 4 + rnd(this) * 2.6; b.y = Math.max(b.y, 1.2); const T = (b.vy + Math.sqrt(b.vy * b.vy + 2 * GRAV * Math.max(.1, b.y - 1.2))) / GRAV; b.tx = b.x + b.vx * T; b.tz = b.z + b.vz * T; b.t = .12; b.T = T; b.type = 'lob'; for (const q of this.p) { q.tried = false; q.pd = 99; q.aware = Math.min(q.aware ?? .2, .1) + .12 * rnd(this); } p.tried = true; this.say('TIPPED!'); this.emit('tip', { pid: p.id }); return true; }
  bat(p, why) { const b = this.ball; this.emit('swat', { pid: p.id }); this.say(why); b.vx *= .25; b.vz *= .25; b.vx += (rnd(this) - .5) * 4; b.vy = Math.min(b.vy, 1); b.dead = true; for (const q of this.p) q.tried = true; return true; }
  caught(p) {
    const b = this.ball, L = this.live, off = b.team, pick = p.team !== off; if (Math.abs(p.x) > HW - .05 || Math.abs(p.z) > BACK - .2) { this.say('OUT OF BOUNDS'); this.bat(p, 'OUT OF BOUNDS'); return true; }
    const dive = p.act === ACT.DIVE, high = b.y > 2.1; const ps = this.p[b.from]; this.zoneCheck(p); if (!pick) L.ezone = undefined; this.take(p); L.caught = true; L.catchZ = p.z; if (!dive) { if (p.act !== ACT.JUMP) setAct(p, ACT.CATCH, high ? 1 : 0); p.vx *= .9; p.vz *= .9; }
    L.grace = L.t + (pick ? .3 : .16);
    if (pick) { L.turnover = true; { const n = this.tick + this.slo; this.slo = this.slo < 0 && n <= 19 ? -this.slo : this.slo < 0 && n <= CATCH_TICKS ? this.slo : this.tick; } this.stats[off].to++; p.s.int++; this.say('INTERCEPTED!'); this.emit('int', { pid: p.id, team: p.team }); if (this.conv) { this.endPlay('No good', {}); return true; } }
    else { if (this.tick + this.slo > CATCH_TICKS || this.slo >= 0) this.slo = -this.tick; if (!this.conv) { this.stats[off].comp++; ps.s.comp++; p.s.rec++; } this.emit('catch', { pid: p.id, tight: this.nearFoe(p, 1.6) >= 0, deep: Math.abs(p.z - this.los) > 18 }); }
    return true;
  }
  incomplete(why) { this.endPlay(why, { inc: 1 }); }

  /* ================= results ================= */
  credit(c) { // yardage for the box score
    if (this.conv) return 0; const L = this.live, d = dirOf(c.team); if (c.team !== this.off || L.turnover) return 0;
    if (L.credited) return 0; if (L.kind === 'kick') return 0; L.credited = true; const z = clamp(c.z * d, -50, 50) - this.los * d, y = Math.round(z), S = this.stats[c.team];
    if (L.caught) { const q = this.p[this.ball.from]; S.pass += y; q.s.pass += y; c.s.recY += y; } else if (L.ran) { S.rush += y; S.car++; c.s.rush += y; c.s.car++; } else S.pass += Math.min(0, y); if (y >= 20) S.big++; return y;
  }
  touchdown(c) {
    const T = c.team, L = this.live; this.credit(c); if (this.conv) { if (T === this.conv.team) { this.score[T] += 2; this.say('TWO-POINT CONVERSION GOOD!'); this.emit('score', { team: T, pts: 2 }); } setAct(c, ACT.CELE); this.finish(T === this.conv.team ? 'Good' : 'No good', 4, { k: 'kickoff', team: this.conv.team }); return; }
    this.score[T] += 6; this.stats[T].td++; c.s.td++; if (L.caught && !L.turnover) this.p[this.ball.from].s.td++; setAct(c, ACT.CELE); c.vx *= .3; c.vz *= .3; for (const p of this.p) if (p.eng >= 0) this.unlink(p); this.say('TOUCHDOWN!'); this.emit('td', { team: T, pid: c.id }); this.result = `${TEAMS[this.teams[T]].name} touchdown`; this.finish('TOUCHDOWN', this.practice ? 4 : 10, this.practice ? { k: 'drive', team: this.off, z: -20 * dirOf(this.off) } : this.q > 4 ? { k: 'over' } : { k: 'conv', team: T });
  }
  goalResult(good, short) {
    const b = this.ball, T = b.team, o = 1 - T; if (b.judged) return; b.judged = true; this.result = ''; const xp = this.kick.type === 'xp';
    if (good) { this.score[T] += xp ? 1 : 3; this.say(xp ? 'EXTRA POINT GOOD' : 'FIELD GOAL IS GOOD!'); this.emit('score', { team: T, pts: xp ? 1 : 3 }); } else { this.say(short ? 'SHORT — NO GOOD' : 'NO GOOD'); this.emit('miss', {}); }
    const next = this.practice ? { k: 'drive', team: T, z: -20 * dirOf(T) } : good && !xp && this.q > 4 ? { k: 'over' } : good || xp ? { k: 'kickoff', team: T } : { k: 'drive', team: o, z: clampSpot(this.los - 6.5 * dirOf(T), o) }; this.finish(good ? 'Good' : 'No good', 3.6, next);
  }
  finish(why, time, next) { const L = this.live, c = this.car; this.cheer = why === 'Good' && this.kick ? { id: this.kick.team * 7, team: this.kick.team } : why === 'SACKED' && this.by >= 0 ? { id: this.by, team: this.p[this.by].team } : L.turnover && c >= 0 ? { id: c, team: this.p[c].team } : null; this.phase = 'dead'; this.pt = this.deadT = time; this.next = next; this.why = why; this.emit('dead', { why }); }
  endPlay(why, o = {}) {
    if (this.phase !== 'live') return; this.by = o.by ?? -1; const L = this.live, b = this.ball, c = this.car >= 0 ? this.p[this.car] : null, off = this.off, d = dirOf(off), poss = o.keep ?? (c ? c.team : o.fumOut ?? off), pd = dirOf(poss); let spot = o.spot ?? (c ? c.z : b.z); const y = c ? this.credit(c) : 0;
    this.bx = clamp(c ? c.x : L.thrown && o.inc ? this.bx : b.x, -3.1, 3.1); if (o.sack) { this.stats[poss].sacksTaken = (this.stats[poss].sacksTaken || 0) + 1; this.stats[1 - poss].sacks++; this.p[o.by].s.sack++; } let T = 2.7, next; for (const p of this.p) if (p.eng >= 0 && this.p[p.eng].eng !== p.id) p.eng = -1;
    this.runoff = 0; this.result = '';
    if (this.conv) { this.say('NO GOOD'); return this.finish('No good', 3, { k: 'kickoff', team: this.conv.team }); }
    if (this.practice) { if (o.inc) { this.say(why.toUpperCase()); spot = this.los; } return this.practiceNext(poss, spot, o, y); }
    if (o.inc) { this.say(b.dead ? this.note : why.toUpperCase()); next = this.nextDown(this.los, false); this.result = 'Incomplete pass'; }
    else if (o.touchback) { this.say('TOUCHBACK'); const t = o.to ?? (L.kind === 'kick' ? 1 - off : poss); next = { k: 'drive', team: t, z: -(L.type === 'kickoff' ? 25 : 30) * dirOf(t) }; }
    else if (o.kickOob) { this.say('OUT OF BOUNDS'); const t = 1 - off; next = { k: 'drive', team: t, z: -15 * dirOf(t) }; }
    else if (o.downed) { this.say(why.toUpperCase()); next = { k: 'drive', team: 1 - off, z: clampSpot(spot, 1 - off) }; }
    else if (o.safety !== undefined || c && c.z * pd < -GOAL && L.ezone !== poss) { const t = o.safety ?? poss; this.score[1 - t] += 2; this.say('SAFETY!'); this.emit('score', { team: 1 - t, pts: 2, safety: 1 }); next = this.q > 4 ? { k: 'over' } : { k: 'kickoff', team: t }; T = 4; this.result = 'Safety'; }
    else if (L.ezone === poss && c && c.z * pd < -GOAL) { this.say('TOUCHBACK'); next = { k: 'drive', team: poss, z: -30 * pd }; }
    else if (L.kind === 'kick' || L.turnover || poss !== off) { next = { k: 'drive', team: poss, z: clampSpot(spot, poss) }; if (L.kind === 'kick') this.result = 'Return'; else this.runoff = 0; if (L.turnover) T = 4.5; }
    else {
      if (!o.oob) this.runoff = this.clock > 40 || this.q % 2 ? RUNOFF : 5; next = this.nextDown(spot, true); let g = Math.round((spot - this.los) * d); if (g > 0 && g >= 50 - this.los * d) g = Math.max(0, Math.ceil(50 - this.los * d) - 1); this.result = o.sack ? `Sack, loss of ${Math.abs(g)}` : g === 0 ? 'No gain' : g > 0 ? `Gain of ${g}` : `Loss of ${-g}`; if (o.sack) this.say('SACK!'); else if (next.fd && Math.abs(this.first) < 50) this.say('FIRST DOWN'); else if (g >= 15) this.say(`${g} YARD GAIN`); else if (o.hard) this.say('BIG HIT'); else this.say(this.result.toUpperCase());
    }
    this.emit('whistle', {}); this.finish(why, T, next);
  }
  practiceNext(poss, spot, o, y) { const d = dirOf(this.off); this.emit('whistle', {}); if (!o.inc) this.say(poss !== this.off ? 'TURNOVER' : y >= 0 ? `GAIN OF ${Math.max(0, y)}` : `LOSS OF ${-y}`); const z = poss !== this.off || this.live.kind === 'kick' || spot * d > 44 ? -20 * d : spot; this.finish('', 2, { k: 'drive', team: this.off, z }); }
  nextDown(spot, moved) {
    const d = dirOf(this.off); spot = clamp(spot, -49.6, 49.6); if (moved && (spot - this.first) * d >= -.01) { this.stats[this.off].fd++; this.emit('first', { team: this.off }); return { k: 'down', z: spot, down: 1, fd: true }; }
    if (this.down >= 4) { this.say('TURNOVER ON DOWNS'); this.emit('turnover', { team: 1 - this.off }); this.runoff = 0; return { k: 'drive', team: 1 - this.off, z: spot, tod: 1 }; } return { k: 'down', z: spot, down: this.down + 1 };
  }
  ph_dead(dt) {
    this.pt -= dt; const el = this.deadT - this.pt; if (el > (this.why === 'TOUCHDOWN' ? 2 : .9) && this.pt > .05 && this.ctl.filter(c => !c.gone).length === 1 && this.ctl.some(c => c.in && c.in.a & BTN.A)) this.pt = .05; /* playing alone: on to the next play */ if (el > .8) this.tickRunoff(dt); const b = this.ball;
    if (b.m === 'air' || b.m === 'loose') { b.vy -= GRAV * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.y < .16) this.bounce(b, dt); if (Math.abs(b.z) > 66) { b.vz *= -.2; b.z = Math.sign(b.z) * 66; } if (Math.abs(b.x) > 24) { b.vx *= -.2; b.x = Math.sign(b.x) * 24; } } else if (b.m === 'held' && this.car >= 0) { const c = this.p[this.car]; b.x = c.x; b.z = c.z; b.y = 1; }
    if (b.m === 'held' && this.car >= 0) { const c = this.p[this.car]; if (c.act === ACT.CELE || this.why === 'TOUCHDOWN' && el > 1.3) { b.m = 'loose'; b.x = c.x + Math.sin(c.face) * .7; b.z = c.z + Math.cos(c.face) * .7; b.y = 1.6; b.vx = Math.sin(c.face) * 1.2; b.vz = Math.cos(c.face) * 1.2; b.vy = -9; this.emit('bounce', {}); } } // spike it: hands are free to celebrate
    for (const p of this.p) {
      if (p.eng >= 0) p.eng = -1; if (p.act === ACT.CELE && this.why !== 'TOUCHDOWN' && p.at > 1.5) setAct(p, 0); if (isDown(p) || p.act === ACT.CELE) { if ((p.act === ACT.TACKLED || p.act === ACT.DOWN) && p.at > .75 + p.slot % 4 * .09) setAct(p, ACT.GETUP); const k = Math.exp(-5 * dt); p.vx *= k; p.vz *= k; p.x += p.vx * dt; p.z += p.vz * dt; continue; }
      let mx = 0, mz = 0; const N = this.next, cheer = this.cheer && p.team === this.cheer.team;
      // After the whistle: run it out, celebrate a big play, then head back for the next one.
      if (this.why !== 'TOUCHDOWN' || this.car < 0 || p.team !== this.p[this.car].team) {
        const out = .3 + p.slot * .06; if (el < out) { const v = hyp(p.vx, p.vz) || 1; mx = p.vx / v * .3; mz = p.vz / v * .3; }
        else if (cheer && el < 2.3 + p.slot * .05 && dist(p, this.p[this.cheer.id]) < 12) { const c = this.p[this.cheer.id]; if (p === c || dist(p, c) < 1.6 + p.slot * .15) { setAct(p, ACT.CELE); continue; } const m = seek(p, c.x, c.z, false); mx = m.mx * .85; mz = m.mz * .85; }
        else { const t = N && N.k === 'drive' ? N.team : this.off, z = N && N.z !== undefined ? N.z : this.los; this.huddle(p, t, z, dt, .8); p.x = clamp(p.x, -20, 20); p.z = clamp(p.z, -63, 63); continue; }
      }
      if (this.why === 'TOUCHDOWN' && this.car >= 0) { const c = this.p[this.car]; if (p.team === c.team && dist(p, c) > 1.8 + p.slot * .25 && el > .3) { const m = seek(p, c.x, c.z, true); mx = m.mx * .9; mz = m.mz * .9; } else if (p.team === c.team && el > 1.4 && !p.act) setAct(p, ACT.CELE); }
      move(p, mx, mz, false, dt); p.x = clamp(p.x, -20, 20); p.z = clamp(p.z, -63, 63);
    }
    this.holdOn(dt); this.separate(); this.animate(dt); if (this.pt <= 0) this.advance();
  }
  advance() {
    const n = this.next || { k: 'down', z: this.los, down: 1 }; this.next = null;
    if (n.k === 'over') return this.over();
    if (!this.practice && this.clock <= .05 && n.k !== 'conv') { // period change
      if (this.q === 2) { this.phase = 'half'; this.pt = 9; this.emit('half', {}); return; }
      if (this.q >= 4) { if (this.score[0] !== this.score[1] || this.q >= 5) return this.over(); this.q = 5; this.clock = this.qlen; this.to = [1, 1]; this.say('OVERTIME'); this.emit('quarter', { q: 5 }); return this.kickoff(rnd(this) < .5 ? 0 : 1); }
      this.q++; this.clock = this.qlen; this.emit('quarter', { q: this.q });
    }
    if (n.k === 'down') { this.los = clamp(n.z, -49.6, 49.6); this.down = n.down; if (n.fd) this.setFirst(); this.toCall(); }
    else if (n.k === 'drive') this.startDrive(n.team, n.z); else if (n.k === 'kickoff') this.kickoff(n.team);
    else if (n.k === 'conv') { this.off = n.team; const d = dirOf(n.team); this.los = 47 * d; this.first = 50 * d; this.down = 1; this.bx = 0; this.conv = { team: n.team, two: false }; const df = this.score[n.team] - this.score[1 - n.team]; this.convTwo = this.q >= 4 && [-2, -5, 1, 5, -10].includes(df) || rnd(this) < .06; this.toCall(); }
  }
  ph_half(dt) { this.pt -= dt; for (const p of this.p) this.go(p, (p.slot - 3) * 2, dirOf(p.team) * -(14), dt); this.animate(dt); if (this.pt <= 0) { this.q = 3; this.clock = this.qlen; this.to = [2, 2]; this.emit('quarter', { q: 3 }); this.kickoff(this.firstRecv); } }
  over() { this.phase = 'over'; this.emit('over', {}); const w = this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1; this.winner = w; }
  ph_over(dt) { // the winners run together and celebrate, the losers walk off
    const T = this.p.filter(p => p.team === this.winner), h = T[0]; for (const p of this.p) { if (isDown(p)) { p.vx *= .9; p.vz *= .9; if (p.act !== ACT.GETUP && p.at > .8) setAct(p, ACT.GETUP); else if (p.act === ACT.GETUP && p.at > DUR[ACT.GETUP]) setAct(p, 0); continue; } if (p.team === this.winner && (p === h || dist(p, h) < 1.7 + p.slot * .3)) { p.vx *= .8; p.vz *= .8; if (!p.act) setAct(p, ACT.CELE); continue; } if (p.act) setAct(p, 0); if (p.team === this.winner) this.go(p, h.x, h.z, dt); else { const m = seek(p, 17 * Math.sign(p.x || 1), p.z, false, 1.2); move(p, m.mx * .45, m.mz * .45, false, dt); } } this.separate(); this.animate(dt); }
}
const clampSpot = (z, team) => clamp(z, dirOf(team) > 0 ? -48 : -49.5, dirOf(team) > 0 ? 49.5 : 48);
const setTimeoutDown = p => { p.at = 0; p.fallen = true; };
const L_fum = (g, c, hard, dive) => { const L = g.live; if (g.conv || L.fumbled) return 0; let k = .009 + (hard ? .022 : 0) + (dive ? .006 : 0); if (c.act === ACT.THROW) k += .06; else if (c.act === ACT.TRUCK || c.act === ACT.SPIN) k += .012; if (L.caught && L.t - (L.air || 0) < .5) k *= .3; return k; };
