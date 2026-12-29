// Peer-to-peer rooms. The host's PC runs the match; friends send inputs and receive frames.
// Reliable JSON goes over the PeerJS connection, fast unordered data over a second channel on the same link.
import { Peer } from 'peerjs';
const PREFIX = 'astrorush2-', ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), v => ABC[v % 32]).join('');
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }] };
const opts = () => { const o = globalThis.__peer || {}; return { config: ICE, debug: 0, ...o }; };
function fastChannel(conn, onData) { const pc = conn.peerConnection; const c = pc.createDataChannel('fast', { negotiated: true, id: 200, ordered: false, maxRetransmits: 0 }); c.binaryType = 'arraybuffer'; c.onmessage = e => { if (typeof e.data !== 'string' && e.data.byteLength < 4000) onData(e.data); }; return c; }
class Link {
  constructor(conn, h) { this.conn = conn; this.h = h; this.rtt = 0; this.last = performance.now(); this.fast = fastChannel(conn, d => { this.last = performance.now(); h.fast(this, d); }); conn.on('data', m => { this.last = performance.now(); if (!m || typeof m !== 'object') return; if (m.k === 'ping') return this.send({ k: 'pong', t: m.t }); if (m.k === 'pong') { const r = performance.now() - m.t; if (r >= 0 && r < 9000) this.rtt = this.rtt ? this.rtt * .7 + r * .3 : r; return; } h.data(this, m); }); const end = () => { if (this.dead) return; this.dead = true; clearInterval(this.iv); h.close(this); }; conn.on('close', end); conn.on('error', end); this.iv = setInterval(() => { this.send({ k: 'ping', t: performance.now() }); if (performance.now() - this.last > 12000) { conn.close(); end(); } }, 1000); }
  send(m) { try { if (this.conn.open) this.conn.send(m); } catch { /* closing */ } }
  sendFast(b) { const c = this.fast; if (c.readyState === 'open' && c.bufferedAmount < 6000) { try { c.send(b); } catch { /* closing */ } } }
  close() { clearInterval(this.iv); this.dead = true; this.conn.close(); }
}
const explain = e => ({ 'unavailable-id': 'That room code is already in use. Try again.', 'peer-unavailable': 'No open room with that code. Check it with your friend, and make sure their game tab is still open.', network: 'Could not reach the room service. Check your internet connection and try again.', 'browser-incompatible': 'This browser does not support online play. Try Chrome, Edge or Firefox.' })[e?.type] || 'The connection failed. Try again.';
export class Host {
  constructor(h) { this.h = h; this.links = []; }
  open() { return new Promise((ok, no) => { this.code = newCode(); const p = this.peer = new Peer(PREFIX + this.code, opts()); let done = false; p.on('open', () => { done = true; ok(this.code); }); p.on('error', e => { if (!done) { done = true; p.destroy(); no(new Error(explain(e))); } }); p.on('disconnected', () => { if (!p.destroyed) setTimeout(() => { if (!p.destroyed && p.disconnected) p.reconnect(); }, 1500); });
    p.on('connection', c => { c.on('open', () => { if (this.links.length >= 5) { c.send({ k: 'full' }); setTimeout(() => c.close(), 400); return; } const l = new Link(c, { fast: (l, d) => this.h.fast(l, d), data: (l, m) => this.h.data(l, m), close: l => { this.links = this.links.filter(x => x !== l); this.h.leave(l); } }); this.links.push(l); }); }); }); }
  send(m) { for (const l of this.links) l.send(m); } sendFast(b) { for (const l of this.links) l.sendFast(b); }
  close() { this.links.forEach(l => l.close()); this.links = []; this.peer?.destroy(); }
}
export class Guest {
  constructor(h) { this.h = h; }
  join(code) { return new Promise((ok, no) => { const p = this.peer = new Peer(opts()); let done = false; const fail = e => { if (done) return; done = true; clearTimeout(to); p.destroy(); no(new Error(explain(e))); }; const to = setTimeout(() => fail({ type: 'timeout' }), 20000); p.on('error', fail); p.on('open', () => { const c = p.connect(PREFIX + code, { reliable: true, serialization: 'json' }); c.on('open', () => { if (done) return; done = true; clearTimeout(to); this.link = new Link(c, { fast: (l, d) => this.h.fast(d), data: (l, m) => this.h.data(m), close: () => this.h.close() }); ok(); }); c.on('error', fail); }); }); }
  send(m) { this.link?.send(m); } sendFast(b) { this.link?.sendFast(b); } close() { if (this.link) { this.link.h.close = () => {}; this.link.close(); } this.peer?.destroy(); }
}
// Guest-side timeline: plays frames a little behind the newest one, and adapts that delay to the connection's jitter.
export class Timeline {
  constructor() { this.f = []; this.clock = null; this.delay = 5; this.jit = 0; this.lastAt = 0; this.infos = []; }
  push(m, now) { if (this.f.length && m.tick <= this.f[this.f.length - 1].tick) return false; this.f.push(m); if (this.f.length > 60) this.f.shift(); if (this.clock !== null) { const off = Math.abs((m.tick - this.lastTick) - (now - this.lastAt) * .06); this.jit += (Math.min(off, 20) - this.jit) * .06; } this.lastTick = m.tick; this.lastAt = now; return true; }
  sample(dt) { const F = this.f; if (!F.length) return null; const newest = F[F.length - 1].tick; this.delay += ((3.2 + Math.min(9, this.jit * 2.2)) - this.delay) * Math.min(1, dt); const want = newest - this.delay; if (this.clock === null || Math.abs(want - this.clock) > 45) this.clock = want; else { this.clock += dt * 60 * (1 + Math.max(-.12, Math.min(.12, (want + dt * 30 - this.clock) * .02))); } if (this.clock > newest) this.clock = newest; while (F.length > 2 && F[1].tick <= this.clock) F.shift(); const a = F[0], b = F[1] || a; return { a: a.f, b: b.f, t: b === a ? 1 : Math.max(0, Math.min(1, (this.clock - a.tick) / (b.tick - a.tick))), tick: this.clock }; }
}
