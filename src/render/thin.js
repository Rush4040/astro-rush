// Lighter copies of a model for when it is far away: points closer together than `cell` metres become one. Only the list of triangles is new, so paint, skin and size data stay exact.
import * as T from 'three';
export function thin(g, cell, apart = ['kit'], drop = -1) {
  const P = g.attributes.position, U = g.attributes.kit && g.attributes.uv, n = P.count, I = g.index?.array, K = apart.map(k => g.attributes[k]), key = new Array(n), at = new Array(n), here = new Map(), seen = new Map(), to = new Uint32Array(n), out = [];
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i); const kit = K[0].getX(i), c = U && (kit === 9 || kit === 12 || kit === 13) ? Math.min(cell, .009) : cell; /* face mask bars and straps are thinner than the grid, so they keep their shape */ let k = Math.round(x / c) + ',' + Math.round(y / c) + ',' + Math.round(z / c); for (const a of K) k += ',' + a.getX(i); if (U && kit === 5) k += ',' + Math.round(U.getX(i) * 24) + ',' + Math.round(U.getY(i) * 24); // bare skin: never join points from different parts of its photo
    key[i] = k; const p = at[i] = Math.round(x * 2e4) + ',' + Math.round(y * 2e4) + ',' + Math.round(z * 2e4), was = here.get(p); here.set(p, was === undefined || was === k ? k : '');
  }
  for (let i = 0; i < n; i++) { if (!here.get(at[i])) { to[i] = i; continue; } /* a seam, where two surfaces meet: it stays put, or a crack would open */ const v = seen.get(key[i]); if (v === undefined) seen.set(key[i], i); to[i] = v ?? i; }
  for (let i = 0, c = I ? I.length : n; i < c; i += 3) { const a = to[I ? I[i] : i], b = to[I ? I[i + 1] : i + 1], d = to[I ? I[i + 2] : i + 2]; if (a !== b && b !== d && a !== d && (drop < 0 || K[0].getX(a) !== drop)) out.push(a, b, d); }
  const t = new T.BufferGeometry(); for (const k in g.attributes) t.setAttribute(k, g.attributes[k]); t.setIndex(out); return t;
}
// How many pixels one metre covers at a distance of one metre, for the picture being drawn now.
export const lens = { px: 1000 };
