import { BTN } from './sim/core.js';
import { clean, table } from './binds.js';
// Keyboard, mouse, gamepad and touch all end up as the same few intents.
const PRESS = { a: BTN.A, b: BTN.B, c: BTN.C, d: BTN.D, q: BTN.Q, j: BTN.J }, HELD = ['up', 'down', 'left', 'right', 'sprint'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export class Input {
  constructor(cv, h) {
    this.h = h; this.cv = cv; this.k = {}; this.mask = 0; this.mouse = { x: innerWidth / 2, y: innerHeight * .36, on: false }; this.stick = { x: 0, y: 0 }; this.tSprint = false; this.pad = {}; this.device = 'kb'; this.chg = null; this.style = 'hold'; this.sens = { aim: 1, look: 1, pad: 1 }; this.capture = true; this.bind({});
    const typing = e => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range';
    addEventListener('keydown', e => { if (typing(e)) return; this.device = 'kb'; const act = this.map[e.code]; if (h.key(e, act)) { e.preventDefault(); return; } if (act || e.code === 'Space') e.preventDefault(); this.down(act, e.repeat); });
    addEventListener('keyup', e => this.up(this.map[e.code]));
    addEventListener('blur', () => { this.k = {}; this.cancel(); this.stick.x = this.stick.y = 0; });
    cv.addEventListener('pointermove', e => this.moved(e)); cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') { if (this.style !== 'num' && h.canThrow() && !this.chg) this.touchThrow(e); return; }
      this.device = 'kb'; if (!this.locked) this.point(e); if (this.capture && h.wantLock() && !this.locked) this.lock();
      if (e.button === 0) { if (h.canThrow()) this.begin({ mouse: true }); else { const m = h.click(); if (m > 0) this.press(m); else if (!m && this.map.Mouse0 && !h.key({ code: 'Mouse0', repeat: false }, this.map.Mouse0)) this.down(this.map.Mouse0); } return; }
      if (e.button === 2 && h.canThrow()) { if (this.chg?.mouse) this.cancel(); else h.lob(); return; } const act = this.map['Mouse' + e.button]; if (act && !h.key({ code: 'Mouse' + e.button, repeat: false }, act)) this.down(act); e.preventDefault();
    });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse') { if (e.button === 0 && this.chg?.mouse) this.end(); else this.up(this.map['Mouse' + e.button]); } else if (this.chg?.id === e.pointerId) { this.point(e); this.end(); } });
    addEventListener('pointercancel', e => { if (this.chg?.id === e.pointerId) this.cancel(); });
    // The pointer is held inside the game while a play is on, so aiming never runs off the window.
    document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === cv; if (!on && this.locked && !this.letGo) h.escaped(); this.locked = on; this.letGo = false; if (on) this.wasLocked = true; });
    document.addEventListener('pointerlockerror', () => { this.wasLocked = false; });
  }
  bind(b) { this.binds = clean(b); this.map = table(this.binds); this.k = {}; }
  lock() { try { const r = this.cv.requestPointerLock?.(); r?.catch?.(() => { this.wasLocked = false; }); } catch { this.wasLocked = false; } }
  release() { if (this.locked) { this.letGo = true; document.exitPointerLock(); } }
  sync() { const w = this.capture && this.h.wantLock(); if (!w) this.release(); else if (!this.locked && this.wasLocked && !this.letGo && document.hasFocus()) { this.wasLocked = false; this.lock(); } }
  // A finger pressed right on a man throws to him. Anywhere else the aim sits above the finger, so the thumb never hides it.
  touchThrow(e) { this.device = 'touch'; this.lift = this.h.near(e.clientX, e.clientY) < 46 ? 0 : 64; this.point(e); this.begin({ id: e.pointerId, tp: true }); this.cv.setPointerCapture?.(e.pointerId); }
  point(e) { this.mouse.x = e.clientX; this.mouse.y = e.clientY - (e.pointerType !== 'mouse' && this.style === 'hold' ? this.lift ?? 64 : 0); this.mouse.on = e.pointerType === 'mouse'; }
  moved(e) {
    const c = this.chg; if (e.pointerType !== 'mouse' && c?.id !== e.pointerId) return; const dx = this.locked ? e.movementX || 0 : e.clientX - (this.lx ?? e.clientX), dy = this.locked ? e.movementY || 0 : e.clientY - (this.ly ?? e.clientY); this.lx = e.clientX; this.ly = e.clientY;
    if (c?.sling) { const s = this.locked ? this.sens.aim : 1; c.dx += dx * s; c.dy += dy * s; return; } if (!this.locked) { this.point(e); return; }
    if (this.h.aiming()) this.slide(dx * this.sens.aim, dy * this.sens.aim); else this.h.look(dx * this.sens.look * .0021);
  }
  slide(dx, dy) { this.mouse.x = clamp(this.mouse.x + dx, 14, innerWidth - 14); this.mouse.y = clamp(this.mouse.y + dy, 14, innerHeight - 14); }
  down(act, repeat) { if (!act) return; if (HELD.includes(act)) { this.k[act] = 1; return; } if (repeat) return; if (PRESS[act]) this.press(PRESS[act]); else if (act === 'away') this.h.away(); else if (act === 'lob') { if (this.h.canThrow()) this.h.lob(); } else if (/^r[123]$/.test(act) && this.style === 'num') this.begin({ n: +act[1] }); }
  up(act) { if (!act) return; if (HELD.includes(act)) this.k[act] = 0; if (this.chg?.n && act === 'r' + this.chg.n && !this.chg.pad) this.end(); }
  // A throw in progress: hold to charge, slingshot pull, or a receiver button.
  begin(c) { if (!this.h.canThrow() || this.chg) return; const m = c.n ? '' : this.style === 'sling' && !c.pad ? 'sling' : 'hold'; this.chg = { ...c, t: 0, dx: 0, dy: 0, [m || 'num']: true }; this.h.charging(true); }
  cancel() { if (!this.chg) return; this.chg = null; this.h.charging(false); }
  end() { const c = this.chg; this.chg = null; if (!c) return; if (this.h.canThrow()) this.h.throw(c); this.h.charging(false); }
  press(m) { if (!m || this.h.button(m)) return; this.mask |= m; }
  padButtons() {
    const g = [...(navigator.getGamepads?.() || [])].find(g => g && g.connected && g.mapping === 'standard'); if (!g) return null; const B = g.buttons.map(b => b.pressed), was = this.pad.b || [], hit = i => B[i] && !was[i], up = i => !B[i] && was[i]; this.pad.b = B; if (B.some(Boolean) || g.axes.some(a => Math.abs(a) > .4)) this.device = 'pad'; const h = this.h, thr = h.canThrow();
    if (h.padMenu(hit, g)) return { x: 0, y: 0 };
    if (thr) { [[2, 1], [3, 2], [1, 3]].forEach(([b, n]) => { if (hit(b)) this.begin({ n, pad: b }); if (up(b) && this.chg?.pad === b) this.end(); }); if (hit(5)) this.begin({ pad: 5 }); if (up(5) && this.chg?.pad === 5) this.end(); if (hit(12)) h.lob(); if (hit(4)) h.away(); }
    else { const m = h.running() ? { 0: BTN.J, 1: BTN.B, 2: BTN.D, 3: BTN.A, 5: BTN.C, 4: BTN.Q } : h.offense() ? { 0: BTN.A, 1: BTN.B, 2: BTN.D, 3: BTN.H, 5: BTN.C, 4: BTN.Q } : { 0: BTN.A, 1: BTN.Q, 2: BTN.B, 3: BTN.A, 5: BTN.D, 4: BTN.Q }; for (const i in m) if (hit(+i)) this.press(m[i]); }
    const dead = (x, y) => { const n = Math.hypot(x, y); return n < .18 ? [0, 0] : [x * Math.min(1, (n - .18) / .7) / n, y * Math.min(1, (n - .18) / .7) / n]; }, [x, y] = dead(g.axes[0], g.axes[1]), [rx, ry] = dead(g.axes[2] || 0, g.axes[3] || 0); return { x, y, rx, ry, sp: B[7] || B[6] };
  }
  // The camera has just come round behind the player. Whatever he is holding keeps sending him the same way until he lets go or changes direction.
  turned(was) { const k = this.keep ||= [null, null]; for (let i = 0; i < 2; i++) { const s = this.sg?.[i] || 0; k[i] = s ? { s, d: k[i] && k[i].s === s ? k[i].d : was } : null; } }
  // heading: +1/-1, the way "up" points on the field; yaw: how far the player has turned the camera
  read(dt, d, side, yaw = 0) {
    const p = this.padButtons(), k = this.k; let x = (k.right ? 1 : 0) - (k.left ? 1 : 0) + this.stick.x, y = (k.down ? 1 : 0) - (k.up ? 1 : 0) + this.stick.y, sp = !!k.sprint || this.tSprint;
    if (p) { x += p.x; y += p.y; sp ||= !!p.sp; if (p.rx || p.ry) { const s = this.sens.pad; if (this.h.aiming()) this.slide(p.rx * 880 * s * dt, p.ry * 700 * s * dt); else this.h.look(p.rx * 2.1 * s * dt); } }
    const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; }
    if (this.chg) { if (!this.h.canThrow()) this.cancel(); else { this.chg.t += dt; if (this.chg.num && this.chg.t > .5) this.end(); } }
    const a = this.mask; this.mask = 0; if (side) return { mx: -y, mz: x, sp, a }; const sg = (this.sg ||= [0, 0]), K = this.keep ||= [null, null]; sg[0] = Math.abs(x) > .25 ? Math.sign(x) : 0; sg[1] = Math.abs(y) > .25 ? Math.sign(y) : 0; for (let i = 0; i < 2; i++) if (K[i] && K[i].s !== sg[i]) K[i] = null; const mx = -x * (K[0] ? K[0].d : d), mz = -y * (K[1] ? K[1].d : d), c = Math.cos(yaw), s = Math.sin(yaw); return { mx: mx * c + mz * s, mz: mz * c - mx * s, sp, a };
  }
}
