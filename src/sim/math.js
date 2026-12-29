export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const hyp = (x, z) => Math.sqrt(x * x + z * z);
export const dist = (a, b) => hyp(a.x - b.x, a.z - b.z);
export const wrap = a => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };
export const turn = (a, b, max) => a + clamp(wrap(b - a), -max, max);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// State-carried RNG so a whole match is reproducible from its seed.
export function rnd(g) { let a = g.rng = g.rng + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
export const gauss = g => { let s = 0; for (let i = 0; i < 4; i++) s += rnd(g); return (s - 2) * 1.73; };
