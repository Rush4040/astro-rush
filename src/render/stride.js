// The running stride. Walk and jog are recorded; the sprint is built from measured sprinter joint angles, because the recordings top out at a jog.
import { clamp, lerp, smooth } from '../sim/math.js';
import { GAITS } from './capture-data.js';
const N = 48, D = Math.PI / 180, SWAP = [0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 6, 7, 8, 9, 18, 19, 20, 21, 14, 15, 16, 17], L1 = .456, L2 = .479;
// A closed, smooth curve through [percent of stride, value] keys.
function loop(keys) {
  const n = keys.length, X = i => keys[((i % n) + n) % n][0] + Math.floor(i / n) * 100, Y = i => keys[((i % n) + n) % n][1], M = i => (Y(i + 1) - Y(i - 1)) / (X(i + 1) - X(i - 1));
  return x => { x = ((x % 100) + 100) % 100; let i = n - 1; while (i >= 0 && keys[i][0] > x) i--; const a = X(i), h = X(i + 1) - a, t = (x - a) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * Y(i) + (t3 - 2 * t2 + t) * h * M(i) + (3 * t2 - 2 * t3) * Y(i + 1) + (t3 - t2) * h * M(i + 1); };
}
// 0 = this foot lands, 22 = it leaves the ground, 65 = knee at its highest.
const HIP = loop([[0, 30], [10, 10], [22, -14], [30, -18], [42, 8], [54, 48], [66, 74], [78, 66], [90, 44]]);
const KNEE = loop([[0, 18], [9, 45], [22, 33], [31, 62], [43, 112], [52, 120], [64, 92], [78, 44], [90, 16]]);
const FOOT = loop([[0, 0], [9, 6], [22, 42], [31, 80], [43, 112], [53, 92], [65, 34], [78, -8], [90, -14]]); // slope of the sole, + = heel up
const drop = f => { const a = HIP(f) * D, k = a - KNEE(f) * D, s = FOOT(f) * D; return L1 * Math.cos(a) + L2 * Math.cos(k) + .079 + Math.max(0, Math.sin(s)) * .15 + Math.max(0, -Math.sin(s)) * .05; };
// How far off the turf the lower foot is through the stride: planted for the first 22, then a real ballistic arc to the other foot's landing.
const AIR = Array.from({ length: N + 1 }, (_, i) => { const p = i / N * 50; if (p <= 22) return 0; const u = (p - 22) / 28, y0 = drop(22), y1 = drop(0), y = lerp(y0, y1, u) + 4 * .016 * u * (1 - u); return Math.max(0, y - Math.max(drop(p), drop(p + 50))); });
// Recordings are of one person with one good side: average each side with the other half a stride later.
const EVEN = GAITS.map(g => { const F = g.f, n = F.length; return { v: g.v, f: F.map((r, k) => { const m = F[(k + n / 2) % n], o = new Float32Array(67); for (let j = 0; j < 22; j++) for (let c = 0; c < 3; c++) o[j * 3 + c] = (r[j * 3 + c] + (c ? -1 : 1) * m[SWAP[j] * 3 + c]) * .05; o[66] = (r[66] + m[66]) * .0005; return o; }) }; });
// Length of one step at 1, 1.5, 2 ... 9.5 m/s, fitted so a planted foot stays where it landed instead of skating.
export const STEP = [.68, .738, .832, .955, 1.093, 1.196, 1.287, 1.394, 1.466, 1.498, 1.533, 1.613, 1.682, 1.751, 1.813, 1.878, 1.95, 2.0];
export function stepLength(v) { const x = clamp(v * 2 - 2, 0, STEP.length - 1), i = Math.min(STEP.length - 2, Math.floor(x)); return lerp(STEP[i], STEP[i + 1], x - i); }
// Put every recording on the sprint's clock (0 = this foot lands), or blending between them blurs the legs.
[-.20, -.10, -.22].forEach((o, i) => { const F = EVEN[i].f, m = F.length; EVEN[i].f = F.map((_, j) => { const x = ((j / m - o) % 1 + 1) % 1 * m, k = Math.floor(x) % m, q = (k + 1) % m, t = x - Math.floor(x); return F[k].map((v, c) => lerp(v, F[q][c], t)); }); });
const COLS = 67, n = EVEN[0].f.length;
export function gait(out, speed, phase) {
  const i = speed < EVEN[1].v ? 0 : 1, a = EVEN[i], b = EVEN[i + 1], w = clamp((speed - a.v) / (b.v - a.v), 0, 1), x = ((phase % 1) + 1) % 1 * n, k = Math.floor(x) % n, q = (k + 1) % n, t = x - Math.floor(x); for (let c = 0; c < COLS; c++) out[c] = lerp(lerp(a.f[k][c], a.f[q][c], t), lerp(b.f[k][c], b.f[q][c], t), w);
  for (const [T, sg] of [[14, 1], [18, -1]]) { out[T * 3 + 7] = sg * 5; out[T * 3 + 8] = -out[T * 3 + 2] - out[2]; out[T * 3 + 4] = out[T * 3 + 5] = 0; } // hinge knees, level feet
  const s = smooth(3.4, 6.4, speed); if (s > 0) for (const [T, off, sg] of [[14, 0, 1], [18, 50, -1]]) { const f = phase * 100 + off, big = clamp((speed - 4) / 4.5, 0, 1), h = 9 + (HIP(f) - 9) * lerp(.6, 1, big), kn = 26 + (KNEE(f) - 26) * lerp(.78, 1, big), so = FOOT(f), toe = clamp(so - 34, 0, 38) * smooth(30, 12, ((f % 100) + 100) % 100); const set = (j, x, y, z) => { out[j * 3] = lerp(out[j * 3], x, s); out[j * 3 + 1] = lerp(out[j * 3 + 1], y, s); out[j * 3 + 2] = lerp(out[j * 3 + 2], z, s); };
    set(T, -h - out[0] * 1, 0, sg * -7); set(T + 1, kn, 0, 0); set(T + 2, clamp(so + h - kn, -22, 38), sg * 4, sg * 5); set(T + 3, -toe, 0, 0); }
  if (s > 0) { const p = (((phase * 2) % 1) + 1) % 1 * N, k0 = Math.floor(p); out[66] = lerp(out[66], lerp(AIR[k0], AIR[k0 + 1], p - k0), s); } return out;
}
// Arm drive for one side. f: that side's own leg phase. Returns [forward swing, out, turn in, elbow, wrist].
export function swing(out, f, speed) {
  const run = smooth(2.2, 7.5, speed), jog = smooth(1.4, 3.2, speed), c = Math.cos((f - .73) * 6.2832), fwd = -c, amp = lerp(lerp(17, 30, jog), 50, run), mid = lerp(lerp(2, -8, jog), -8, run); // fwd +1 = hand at the chin, -1 = hand by the hip pocket
  const up = Math.sin((f - .73) * 6.2832); out[0] = mid + amp * fwd; out[1] = lerp(12, 15, jog) + (1 - fwd) * 4 * run; out[2] = lerp(6, 24, jog) * (.5 + .5 * fwd) + 4; out[3] = lerp(lerp(16 + 8 * fwd, 86 + 8 * fwd, jog), 88 + 16 * fwd - 14 * up, run); out[4] = 0; return out;
}
