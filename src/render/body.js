// Turns the raw body model into a football player, once, at load: works out what every piece is, throws away the loose trim,
// and sculpts real mass onto the arms, legs, neck, chest and shoulder pads. A second, heavier shape is stored alongside for linemen.
import * as T from 'three';
export const KIT = { JERSEY: 1, SHELL: 2, PANTS: 3, TRIM: 4, SKIN: 5, SOCK: 6, SHOE: 7, GLOVE: 8, MASK: 9, RUBBER: 10, VISOR: 11, SOLE: 12 };
const K = KIT, sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mixn = (a, b, t) => a + (b - a) * t;
// Smooth curve through [position, value] points.
const curve = pts => x => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x < pts[i][0]) return mixn(pts[i - 1][1], pts[i][1], sm(pts[i - 1][0], pts[i][0], x)); return pts[pts.length - 1][1]; };
function islands(g) {
  const P = g.attributes.position, id = new Map(), par = [], w = new Int32Array(P.count), find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let i = 0; i < P.count; i++) { const k = Math.round(P.getX(i) * 5000) + ',' + Math.round(P.getY(i) * 5000) + ',' + Math.round(P.getZ(i) * 5000); let e = id.get(k); if (e === undefined) { e = par.length; id.set(k, e); par.push(e); } w[i] = e; }
  const I = g.index; for (let i = 0; i < I.count; i += 3) { const a = find(w[I.getX(i)]); par[find(w[I.getX(i + 1)])] = a; par[find(w[I.getX(i + 2)])] = a; }
  const M = new Map(), of = new Array(P.count); for (let i = 0; i < P.count; i++) { const r = find(w[i]); let e = M.get(r); if (!e) M.set(r, e = { n: 0, lo: [9, 9, 9], hi: [-9, -9, -9], ax: 9 }); of[i] = e; e.n++; [P.getX(i), P.getY(i), P.getZ(i)].forEach((v, c) => { e.lo[c] = Math.min(e.lo[c], v); e.hi[c] = Math.max(e.hi[c], v); }); e.ax = Math.min(e.ax, Math.abs(P.getX(i))); }
  return of;
}
// What a loose piece is, from where it sits and how big it is. null = not wanted.
function name(e, jersey) {
  const [x0, y0, z0] = e.lo, [x1, y1, z1] = e.hi, h = y1 - y0, mid = Math.abs(x0 + x1) / 2; if (jersey) return K.JERSEY;
  if (e.n > 3000) return K.SKIN; if (e.n > 1800) return K.GLOVE; if (e.n > 1300) return y0 > 1.5 ? K.SHELL : K.PANTS;
  if (y1 < .15) return e.n > 500 ? K.SHOE : e.n > 150 && h < .02 ? K.SOLE : e.n === 40 ? K.SOLE : e.n === 35 ? K.SHOE : null;
  if (y0 > .05 && y1 < .52 && h > .3) return K.SOCK;
  if (y0 > 1.55) { if (e.n > 60 && e.n < 75 && z0 > .05 && y0 > 1.77 && x1 - x0 > .2) return K.VISOR; if (z1 < .185 && z0 < 0 && x1 - x0 < .06) return null; if (x1 - x0 < .03 && z1 < .13 || y0 > 1.88) return K.RUBBER; if (e.n === 188) return K.TRIM; return K.MASK; }
  return null; // hems, piping, pad outlines and lettering: all repainted in the shader instead
}
// Radial size along each limb: [distance down the bone, how much wider side to side, how much deeper front to back].
const SHAPE = {
  upperarm: { x: [[0, .86], [.3, .92], [.5, 1.3], [.68, 1.46], [.85, 1.32], [1, 1.2]], z: [[0, .82], [.3, .86], [.5, 1.16], [.68, 1.26], [.85, 1.22], [1, 1.2]], bx: .20, bz: .20 },
  forearm: { x: [[0, 1.2], [.14, 1.38], [.3, 1.42], [.55, 1.36], [.8, 1.3], [.97, 1.24], [1.02, 1]], z: [[0, 1.2], [.14, 1.34], [.3, 1.36], [.55, 1.32], [.8, 1.18], [.97, 1.08], [1.02, 1]], bx: .16, bz: .16 },
  thigh: { x: [[0, 1.03], [.2, 1.08], [.45, 1.12], [.75, 1.08], [1, 1.02]], z: [[0, 1.06], [.2, 1.1], [.45, 1.12], [.75, 1.06], [1, 1.02]], bx: .17, bz: .14 },
  calf: { x: [[0, 1.02], [.12, 1.06], [.28, 1.2], [.5, 1.16], [.8, 1.04], [.95, 1], [1, 1]], z: [[0, 1.02], [.12, 1.08], [.28, 1.2], [.5, 1.16], [.8, 1.04], [.95, 1], [1, 1]], bx: .12, bz: .12 },
}; for (const k in SHAPE) for (const a of ['x', 'z']) SHAPE[k][a] = curve(SHAPE[k][a]);
// Spread the shoulder joint over more of the cloth, so a raised arm lifts the pads instead of folding a crease into them.
function soften(g, names, rounds, zone) {
  const P = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, id = new Map(), w = new Int32Array(P.count), B = names.length; for (let i = 0; i < P.count; i++) { const k = Math.round(P.getX(i) * 2000) + ',' + Math.round(P.getY(i) * 2000) + ',' + Math.round(P.getZ(i) * 2000); if (!id.has(k)) id.set(k, id.size); w[i] = id.get(k); }
  const n = id.size; let W = new Float32Array(n * B); const y = new Float32Array(n), ax = new Float32Array(n), nb = Array.from({ length: n }, () => new Set()); for (let i = 0; i < P.count; i++) { const v = w[i]; y[v] = P.getY(i); ax[v] = Math.abs(P.getX(i)); for (let b = 0; b < B; b++) W[v * B + b] = 0; for (let q = 0; q < 4; q++) W[v * B + si.getComponent(i, q)] += sw.getComponent(i, q); }
  const I = g.index; for (let i = 0; i < I.count; i += 3) { const a = w[I.getX(i)], b = w[I.getX(i + 1)], c = w[I.getX(i + 2)]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
  for (let r = 0; r < rounds; r++) { const O = W.slice(); for (let v = 0; v < n; v++) { const k = zone(y[v], ax[v]); if (!k || !nb[v].size) continue; for (let b = 0; b < B; b++) { let s = 0; for (const u of nb[v]) s += W[u * B + b]; O[v * B + b] = mixn(W[v * B + b], s / nb[v].size, k); } } W = O; }
  for (let i = 0; i < P.count; i++) { const v = w[i], top = []; for (let b = 0; b < B; b++) { const q = W[v * B + b]; if (q > .004) top.push([q, b]); } top.sort((a, b) => b[0] - a[0]); top.length = Math.min(4, top.length); const s = top.reduce((a, t) => a + t[0], 0) || 1; for (let q = 0; q < 4; q++) { si.setComponent(i, q, top[q]?.[1] || 0); sw.setComponent(i, q, (top[q]?.[0] || 0) / s); } }
}
export function build(meshes, rest) {
  const bone = n => (rest[n] || rest[n.replace('.', '')]).bp, seg = {}; for (const s of ['L', 'R']) for (const [a, b] of [['upperarm', 'forearm'], ['forearm', 'hand'], ['thigh', 'calf'], ['calf', 'foot']]) { const A = bone(a + '.' + s), B = bone(b + '.' + s), d = B.clone().sub(A), len = d.length(); seg[a + s] = { A, d: d.divideScalar(len), len, S: SHAPE[a], out: s === 'L' ? 1 : -1, kind: a }; }
  const p = new T.Vector3(), r = new T.Vector3(), acc = new T.Vector3(), X = new T.Vector3(), Z = new T.Vector3();
  // Move one point for a given heaviness (0 = a receiver, 1 = a lineman).
  const shape = (out, x, y, z, inf, kit, heavy) => {
    out.set(x, y, z); if (kit === K.GLOVE || kit === K.SHOE || kit === K.SOLE || kit === K.SHELL || kit === K.MASK || kit === K.RUBBER) return; if (kit === K.VISOR) { out.y = y < 1.8 ? y - .03 : y; out.z += .004; return; }
    const ax = Math.abs(x), sx = Math.sign(x) || 1;
    if (kit === K.JERSEY) { // pads: a flat, square shelf across the shoulders, then a close-fitting sleeve
      const pad = sm(1.33, 1.46, y) * sm(.05, .13, ax) * sm(.40, .27, ax); out.x += sx * pad * .022; out.y += pad * .026; const zc = .018, dz = z - zc, arm = sm(.19, .27, ax); out.z += Math.sign(dz) * pad * .022 * (1 - arm);
      const plate = sm(1.27, 1.33, y) * sm(1.56, 1.47, y) * sm(.23, .15, ax) * sm(.02, .06, Math.abs(dz)); out.z += Math.sign(dz) * plate * .014; const lim = mixn(.17, .118, arm); const e = Math.abs(out.z - zc); if (e > lim * .72) out.z = zc + Math.sign(dz) * lim * (.72 + .28 * Math.tanh((e / lim - .72) / .28));
      const lat = sm(1.12, 1.3, y) * sm(1.45, 1.34, y) * sm(.1, .17, ax) * sm(.27, .22, ax); out.x += sx * lat * .012; const belly = sm(1.36, 1.14, y) * sm(.27, .2, ax) * heavy; out.x += (x) * belly * .16; out.z += dz * belly * (dz > 0 ? .34 : .10) + heavy * pad * Math.sign(dz) * .012 * (1 - arm); out.x += sx * heavy * pad * .014; }
    if (kit === K.PANTS) { const hip = sm(.80, .95, y), dz = z - .02; out.z += (dz < 0 ? dz * .16 : dz * heavy * .22) * hip; out.x += x * heavy * .15 * hip; const leg = seg['thigh' + (x > 0 ? 'L' : 'R')], t = (.98 - y) / .45, cx = mixn(.125, .163, t), front = sm(.02, .09, z) * sm(.075, .03, Math.abs(ax - cx)); out.z += front * .012 * sm(.68, .73, y) * sm(.90, .85, y); out.z += sm(.02, .08, z) * sm(.07, .03, Math.abs(ax - cx)) * .012 * sm(.505, .53, y) * sm(.62, .59, y); }
    if (kit === K.SKIN && y > 1.45) { const nk = sm(1.74, 1.66, y); if (ax < .16) { out.x += x * nk * (.24 + heavy * .16); out.z += (z - .02) * nk * (.14 + heavy * .14); } return; }
    if (kit === K.TRIM) { out.x *= 1.16 + heavy * .1; out.z = .018 + (z - .018) * (1.1 + heavy * .1); out.y += .004; return; }
    acc.set(0, 0, 0); let sum = 0; for (const [n, w] of inf) { const s = seg[n]; if (!s) continue; if (kit === K.JERSEY && s.kind !== 'upperarm') continue; if (kit === K.PANTS && s.kind === 'upperarm') continue; p.copy(out).sub(s.A); const l = p.dot(s.d), t = l / s.len; r.copy(p).addScaledVector(s.d, -l); X.set(1, 0, 0).addScaledVector(s.d, -s.d.x).normalize(); Z.crossVectors(X, s.d).normalize(); const rx = r.dot(X), rz = r.dot(Z); let kx = s.S.x(t), kz = s.S.z(t); if (kit === K.JERSEY) { kx = curveS(t); kz = curveZ(t); } const hv = sm(-.02, .15, t) * sm(1.03, .9, t) * heavy; kx *= 1 + s.S.bx * hv; kz *= 1 + s.S.bz * hv;
      // muscle: biceps in front, triceps behind, the calf sits at the back
      const zz = Z.z > 0 ? rz : -rz; if (s.kind === 'upperarm' && kit === K.SKIN) kz += (zz > 0 ? .10 : .06) * sm(.35, .62, t) * sm(.95, .75, t); if (s.kind === 'calf' && zz < 0) kz += .10 * sm(.08, .26, t) * sm(.6, .4, t);
      acc.addScaledVector(X, rx * (kx - 1) * w).addScaledVector(Z, rz * (kz - 1) * w); sum += w; } if (sum) out.add(acc);
  };
  const curveS = curve([[0, 1], [.25, .97], [.5, .95], [.7, 1]]), curveZ = curve([[0, 1], [.25, .94], [.5, .86], [.7, .9]]), v0 = new T.Vector3(), v1 = new T.Vector3();
  for (const m of meshes) {
    const g = m.geometry, P = g.attributes.position, n = P.count, of = islands(g), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, names = m.skeleton.bones.map(b => b.name.replace('.', '')), kit = new Float32Array(n), ref = new Float32Array(P.array.length), bulk = new Float32Array(n * 3), fg = new Float32Array(n * 3), jersey = m.material.name === 'Main', kinds = new Map();
    for (const e of new Set(of)) kinds.set(e, name(e, jersey)); const I = g.index, keep = []; for (let i = 0; i < I.count; i += 3) if (kinds.get(of[I.getX(i)]) !== null) keep.push(I.getX(i), I.getX(i + 1), I.getX(i + 2)); const vol = new Map(), cen = e => e.lo.map((v, c) => (v + e.hi[c]) / 2); for (let i = 0; i < keep.length; i += 3) { const e = of[keep[i]], c = cen(e), [a, b, d] = [0, 1, 2].map(q => [P.getX(keep[i + q]) - c[0], P.getY(keep[i + q]) - c[1], P.getZ(keep[i + q]) - c[2]]); vol.set(e, (vol.get(e) || 0) + a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0])); }
    for (let i = 0; i < keep.length; i += 3) if (vol.get(of[keep[i]]) < 0) { const t = keep[i + 1]; keep[i + 1] = keep[i + 2]; keep[i + 2] = t; } // some pieces were modelled inside out
    (globalThis.__flip ||= []).push(...[...vol].filter(([, v]) => v < 0).map(([e]) => kinds.get(e) + ':' + e.n)); g.setIndex(keep);
    for (let i = 0; i < n; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = kinds.get(of[i]) || 0, inf = []; kit[i] = k; ref.set([x, y, z], i * 3); let side = 0; for (let q = 0; q < 4; q++) { const w = sw.getComponent(i, q), b = names[si.getComponent(i, q)]; if (w > .001) inf.push([b, w]); if (w > .5 && b === 'handL') side = 1; if (w > .5 && b === 'handR') side = -1; }
      if (side) { fg[i * 3] = Math.max(0, .968 - y - .112); fg[i * 3 + 1] = -(x - side * .352) * side; fg[i * 3 + 2] = side; }
      shape(v0, x, y, z, inf, k, 0); shape(v1, x, y, z, inf, k, 1); if (k === K.PANTS || k === K.SOCK) { const s = x > 0 === bone('calf.L').x > 0 ? 'L' : 'R', c = bone('calf.' + s), q = k === K.SOCK ? 1 - .17 * sm(.40, .50, y) : 1 - .10 * sm(c.y + .02, c.y - .05, y); for (const v of [v0, v1]) { v.x = c.x + (v.x - c.x) * q; v.z = c.z + (v.z - c.z) * q; } } if (k === K.PANTS) { const hp = bone("pelvis"), w = sm(.70, .84, y) * .30; for (const v of [v0, v1]) { const b = hp.z - .05 - v.z; if (b > 0) v.z += b * w; } } // snug hem, flatter seat
      P.setXYZ(i, v0.x, v0.y, v0.z); bulk.set([v1.x - v0.x, v1.y - v0.y, v1.z - v0.z], i * 3); }
    g.setAttribute('kit', new T.BufferAttribute(kit, 1)); g.setAttribute('ref', new T.BufferAttribute(ref, 3)); g.setAttribute('bulk', new T.BufferAttribute(bulk, 3)); g.setAttribute('fg', new T.BufferAttribute(fg, 3));
    // One smooth set of normals across texture seams, per piece.
    g.computeVertexNormals(); const N = g.attributes.normal, map = new Map(); for (let i = 0; i < n; i++) { const k = kit[i] + '|' + Math.round(ref[i * 3] * 5000) + ',' + Math.round(ref[i * 3 + 1] * 5000) + ',' + Math.round(ref[i * 3 + 2] * 5000); let e = map.get(k); if (!e) map.set(k, e = [0, 0, 0, []]); e[0] += N.getX(i); e[1] += N.getY(i); e[2] += N.getZ(i); e[3].push(i); } for (const [x, y, z, ids] of map.values()) { const l = Math.hypot(x, y, z) || 1; for (const i of ids) N.setXYZ(i, x / l, y / l, z / l); }
    { if (!(g.attributes.skinWeight.array instanceof Float32Array)) { const s = g.attributes.skinWeight, f = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let q = 0; q < 4; q++) f[i * 4 + q] = s.getComponent(i, q); g.setAttribute('skinWeight', new T.BufferAttribute(f, 4)); } if (jersey) soften(g, names, 14, (y, x) => sm(1.2, 1.3, y) * sm(.06, .13, x) * .6); else { // pants, sock and leg share one knee bend, so nothing gaps or flares when it folds
      const S = g.attributes.skinIndex, W = g.attributes.skinWeight; for (const s of ['L', 'R']) { const ky = bone('calf.' + s).y, th = names.indexOf('thigh' + s), ca = names.indexOf('calf' + s); for (let i = 0; i < n; i++) { const y = P.getY(i), x = P.getX(i); if ((x > 0) !== (bone('calf.' + s).x > 0) || Math.abs(x) > .3 || y < ky - .16 || y > ky + .16) continue; const c = sm(ky + .07, ky - .07, y); S.setXYZW(i, th, ca, 0, 0); W.setXYZW(i, 1 - c, c, 0, 0); } } } }
    g.boundingSphere = null;
  }
}
