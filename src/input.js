import { BTN } from './sim/core.js';
// Keyboard, mouse, gamepad and touch all end up as the same few intents.
const HELD = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'sp', ShiftRight: 'sp' };
const PRESS = { Space: BTN.A, KeyE: BTN.B, KeyF: BTN.C, KeyC: BTN.D, KeyQ: BTN.Q, KeyR: BTN.H };
export class Input {
  constructor(cv, h) {
    this.h = h; this.k = {}; this.mask = 0; this.mouse = { x: innerWidth / 2, y: innerHeight * .4, on: false }; this.stick = { x: 0, y: 0 }; this.tSprint = false; this.pad = {}; this.device = 'kb'; this.chg = null;
    const typing = e => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
    addEventListener('keydown', e => { if (typing(e)) return; this.device = 'kb'; if (h.key(e)) { e.preventDefault(); return; } if (HELD[e.code]) { this.k[HELD[e.code]] = 1; e.preventDefault(); } if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; } const n = +e.code.replace('Digit', ''); if (n >= 1 && n <= 3) this.begin({ n }); if (PRESS[e.code]) { this.press(PRESS[e.code]); e.preventDefault(); } if (e.code === 'KeyT') h.away(); });
    addEventListener('keyup', e => { if (HELD[e.code]) this.k[HELD[e.code]] = 0; const n = +e.code.replace('Digit', ''); if (n >= 1 && n <= 3 && this.chg?.n === n) this.end(); });
    addEventListener('blur', () => { this.k = {}; this.chg = null; this.stick.x = this.stick.y = 0; });
    cv.addEventListener('pointermove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.on = e.pointerType === 'mouse'; });
    cv.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; this.device = 'kb'; this.mouse.x = e.clientX; this.mouse.y = e.clientY; if (e.button === 0) { if (h.canThrow()) this.begin({ mouse: true }); else this.press(h.click()); } else if (e.button === 2) { if (h.canThrow()) h.throw({ mouse: true }, 'lob'); else this.press(BTN.D); } });
    addEventListener('pointerup', e => { if (e.button === 0 && this.chg?.mouse) this.end(); }); cv.addEventListener('contextmenu', e => e.preventDefault());
  }
  begin(c) { if (!this.h.canThrow()) return; this.chg = { ...c, t: 0 }; }
  end() { const c = this.chg; this.chg = null; if (c && this.h.canThrow()) this.h.throw(c, c.t >= .2 ? 'bullet' : 'touch'); }
  press(m) { if (!m) return; if (m === BTN.C && this.h.canThrow()) { this.h.lob(); return; } if (this.h.button(m)) return; this.mask |= m; }
  padButtons() {
    const g = [...(navigator.getGamepads?.() || [])].find(g => g && g.connected && g.mapping === 'standard'); if (!g) return null; const B = g.buttons.map(b => b.pressed), was = this.pad.b || [], hit = i => B[i] && !was[i], up = i => !B[i] && was[i]; this.pad.b = B; if (B.some(Boolean) || Math.abs(g.axes[0]) + Math.abs(g.axes[1]) > .4) this.device = 'pad'; const h = this.h, thr = h.canThrow();
    if (h.padMenu(hit, g)) return { x: 0, y: 0 }; if (thr) { [[2, 1], [3, 2], [1, 3]].forEach(([b, n]) => { if (hit(b)) this.begin({ n, pad: b }); if (up(b) && this.chg?.pad === b) this.end(); }); if (hit(5)) h.lob(); if (hit(4)) h.away(); } else { const m = h.offense() ? { 0: BTN.A, 1: BTN.B, 2: BTN.D, 3: BTN.H, 5: BTN.C, 4: BTN.Q } : { 0: BTN.A, 1: BTN.Q, 2: BTN.B, 3: BTN.A, 5: BTN.D, 4: BTN.Q }; for (const i in m) if (hit(+i)) this.press(m[i]); }
    const x = g.axes[0], y = g.axes[1], n = Math.hypot(x, y); return n < .18 ? { x: 0, y: 0, sp: B[7] } : { x: x * Math.min(1, (n - .18) / .7) / n, y: y * Math.min(1, (n - .18) / .7) / n, sp: B[7] || B[6] };
  }
  // heading: +1/-1, the way "up" points on the field
  read(dt, d, side) {
    const p = this.padButtons(); let x = (this.k.r ? 1 : 0) - (this.k.l ? 1 : 0) + this.stick.x, y = (this.k.d ? 1 : 0) - (this.k.u ? 1 : 0) + this.stick.y, sp = !!this.k.sp || this.tSprint; if (p) { x += p.x; y += p.y; sp ||= !!p.sp; } const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; }
    if (this.chg) { this.chg.t += dt; if (this.chg.t > .5 && !this.chg.mouse) this.end(); }
    const a = this.mask; this.mask = 0; return side ? { mx: -y, mz: x, sp, a } : { mx: -x * d, mz: -y * d, sp, a };
  }
}
