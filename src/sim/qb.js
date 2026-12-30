// Quarterback passing, carried over from the first Astro Rush: aim at a spot on the grass, hold to charge,
// let go to throw. The ball goes where you aimed, inside the circle you were shown. Nothing snaps to a receiver.
import { clamp, hyp } from './math.js';
export const FULL = .8, LOB = .25, TOUCH = .55, SLING = 140;
export function charge(held) { const s = clamp(Number(held) || 0, 0, FULL); return { s, power: clamp(s / FULL, .01, 1), type: s < LOB ? 'lob' : s < TOUCH ? 'touch' : 'bullet' }; }
export const slingRange = pow => 6 + 36 * pow;
export const maxRange = p => 38 + p.r.thr * .2;
export function reachable(p, x, z) { x = clamp(x, -24, 24); z = clamp(z, -60, 60); const D = hyp(x - p.x, z - p.z), m = maxRange(p); return D > m ? { x: p.x + (x - p.x) * m / D, z: p.z + (z - p.z) * m / D } : { x, z }; }
// How big the landing circle is. Better arms start smaller; running, pressure and throwing across the body grow it.
export function quality(players, p, t, held = 0) {
  let near = 20; for (const q of players) if (q.team !== p.team && q.act !== 11 && q.act !== 15) near = Math.min(near, hyp(q.x - p.x, q.z - p.z) + (q.eng >= 0 ? 1.2 : 0));
  const pressure = clamp((4.6 - near) / 3.6, 0, 1), movement = clamp(hyp(p.vx, p.vz) / 7, 0, 1), dx = t.x - p.x, dz = t.z - p.z, n = Math.max(.01, hyp(dx, dz));
  const cross = clamp((1 - (Math.sin(p.face) * dx + Math.cos(p.face) * dz) / n) / 2, 0, 1), backing = clamp(-(p.vx * dx + p.vz * dz) / n / 7, 0, 1);
  const base = 1.34 - clamp((p.r.thr - 60) / 9, 0, 4) * .24, far = .75 + clamp(n / 40, 0, 1) * .5;
  const radius = base * far * (1 + (movement * .25 + pressure * .25 + cross * .15 + backing * .1) * 1.5 * (1 - Math.min(.3, held) * .4 * (1 - movement)));
  return { radius, accuracy: Math.round(clamp(100 - radius * 16, 55, 99)), pressure, movement, cross, backing };
}
export function scatter(q, a, r) { const risk = clamp(q.pressure * .55 + q.movement * .3 + q.cross * .1 + q.backing * .05, 0, 1), R = clamp(r, 0, 1) ** (1.5 - risk) * q.radius; return { x: Math.cos(a * 6.2832) * R, z: Math.sin(a * 6.2832) * R }; }
// Pull distance on screen (pixels) and its field direction, to a throw the other way.
export const pull = (x, z, len, max = SLING) => { const n = hyp(x, z); return len < 10 || n < 1e-5 ? null : { ax: x / n, az: z / n, pow: clamp((len - 10) / (max - 10), .01, 1.2) }; };
