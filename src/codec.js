import { SIZE, PF } from './view.js';
/* ---- compact frames: 16-bit fixed point, ~300 bytes at 30 Hz ---- */
const HEAD = 16;
export function encode(f, tick, acks) {
  const n = HEAD + 14 * 18 + 20 + acks.length * 4, b = new ArrayBuffer(n), d = new DataView(b), i16 = (o, v, s) => d.setInt16(o, Math.max(-32767, Math.min(32767, Math.round(v * s))), true); d.setUint8(0, 7); d.setUint8(1, acks.length); d.setUint32(4, tick, true);
  let o = HEAD; for (let i = 0; i < 14; i++, o += 18) { const k = i * PF; i16(o, f[k], 400); i16(o + 2, f[k + 1], 400); i16(o + 4, f[k + 2], 1000); i16(o + 6, f[k + 3], 1000); i16(o + 8, f[k + 4], 1000); i16(o + 10, Math.atan2(Math.sin(f[k + 5]), Math.cos(f[k + 5])), 10000); d.setUint8(o + 12, f[k + 6]); d.setUint8(o + 13, Math.min(255, f[k + 7] * 100)); d.setInt8(o + 14, f[k + 8]); d.setInt8(o + 15, f[k + 9]); d.setUint8(o + 16, f[k + 10]); }
  const k = 14 * PF; i16(o, f[k], 400); i16(o + 2, f[k + 1], 400); i16(o + 4, f[k + 2], 400); i16(o + 6, f[k + 3], 500); i16(o + 8, f[k + 4], 500); i16(o + 10, f[k + 5], 500); i16(o + 12, f[k + 6], 1000); d.setUint8(o + 14, f[k + 7]); d.setInt8(o + 15, f[k + 8]); o += 20; for (const a of acks) { d.setUint32(o, a, true); o += 4; } return b;
}
export function decode(b) {
  const d = new DataView(b); if (b.byteLength < HEAD + 14 * 18 + 20 || d.getUint8(0) !== 7) return null; const f = new Float32Array(SIZE); let o = HEAD; for (let i = 0; i < 14; i++, o += 18) { const k = i * PF, g = (q, s) => d.getInt16(o + q, true) / s; f[k] = g(0, 400); f[k + 1] = g(2, 400); f[k + 2] = g(4, 1000); f[k + 3] = g(6, 1000); f[k + 4] = g(8, 1000); f[k + 5] = g(10, 10000); f[k + 6] = d.getUint8(o + 12); f[k + 7] = d.getUint8(o + 13) / 100; f[k + 8] = d.getInt8(o + 14); f[k + 9] = d.getInt8(o + 15); f[k + 10] = d.getUint8(o + 16); }
  const k = 14 * PF, g = (q, s) => d.getInt16(o + q, true) / s; f[k] = g(0, 400); f[k + 1] = g(2, 400); f[k + 2] = g(4, 400); f[k + 3] = g(6, 500); f[k + 4] = g(8, 500); f[k + 5] = g(10, 500); f[k + 6] = g(12, 1000); f[k + 7] = d.getUint8(o + 14); f[k + 8] = d.getInt8(o + 15); o += 20; const acks = []; for (let i = 0; i < d.getUint8(1); i++, o += 4) acks.push(d.getUint32(o, true)); return { f, tick: d.getUint32(4, true), acks };
}
