// Turns CMU motion capture (BVH) into the small clips the game plays. Offline tool: node tools/mocap.mjs <folder with the .bvh files>
// Every joint becomes "how far has this bone turned from rest, relative to its parent", in body axes, which is what src/render/motion.js speaks.
import fs from 'node:fs'; import path from 'node:path';
export const JOINTS = ['pelvis','spine1','spine2','spine3','neck','head','clavicle.L','upperarm.L','forearm.L','hand.L','clavicle.R','upperarm.R','forearm.R','hand.R','thigh.L','calf.L','foot.L','toe.L','thigh.R','calf.R','foot.R','toe.R'];
export const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
const SRC = ['Hips','LowerBack','Spine','Spine1','Neck1','Head','LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand','LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase','RightUpLeg','RightLeg','RightFoot','RightToeBase'];
const D = Math.PI / 180;
export const mul = (a, b) => [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0], a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
export const inv = q => [-q[0], -q[1], -q[2], q[3]];
export const rot = (q, v) => { const [x, y, z, w] = q, tx = 2*(y*v[2]-z*v[1]), ty = 2*(z*v[0]-x*v[2]), tz = 2*(x*v[1]-y*v[0]); return [v[0]+w*tx+y*tz-z*ty, v[1]+w*ty+z*tx-x*tz, v[2]+w*tz+x*ty-y*tx]; };
export const ax = (i, a) => { const q = [0, 0, 0, Math.cos(a / 2)]; q[i] = Math.sin(a / 2); return q; };
const norm = v => { const n = Math.hypot(...v) || 1; return v.map(x => x / n); };
const between = (a, b) => { a = norm(a); b = norm(b); const d = a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; return norm([a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0], 1 + d]); };
export function restPose(glb) { // joint positions of our own player, from the model file
  const b = fs.readFileSync(glb), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), P = {}; const go = (i, p, q) => { const o = j.nodes[i], t = o.translation || [0,0,0], r = o.rotation || [0,0,0,1], s = rot(q, t), w = [p[0]+s[0], p[1]+s[1], p[2]+s[2]]; P[(o.name || '').replace('.', '')] = w; for (const c of o.children || []) go(c, w, mul(q, r)); }; for (const i of j.scenes[j.scene || 0].nodes) go(i, [0,0,0], [0,0,0,1]); return JOINTS.map(k => P[k.replace('.', '')]);
}
export function bvh(file) {
  const L = fs.readFileSync(file, 'utf8').split(/\r?\n/), J = []; let i = 0, st = [], cur = null, end = false;
  for (; !/^MOTION/.test(L[i]); i++) { const w = L[i].trim().split(/\s+/); if (w[0] === 'ROOT' || w[0] === 'JOINT') { cur = { n: w[1], p: st.length ? st[st.length - 1] : null, ch: [] }; J.push(cur); end = false; } else if (w[0] === 'End') end = true; else if (w[0] === '{') st.push(end ? { end: 1, p: cur } : cur); else if (w[0] === '}') { st.pop(); end = false; cur = st[st.length - 1]; } else if (w[0] === 'OFFSET') { const o = w.slice(1).map(Number); if (end) st[st.length - 1].p.tip = o; else cur.o = o; } else if (w[0] === 'CHANNELS') cur.ch = w.slice(2); }
  const n = +L[i + 1].split(':')[1], dt = +L[i + 2].split(':')[1], F = []; for (let k = 0; k < n; k++) { const v = L[i + 3 + k]?.trim().split(/\s+/).map(Number); if (!v || v.length < 10) break; let a = 0; const f = {}; for (const j of J) { let q = [0,0,0,1], t = null; for (const c of j.ch) { const x = v[a++]; if (c[1] === 'p') (t ||= [0,0,0])['XYZ'.indexOf(c[0])] = x; else q = mul(q, ax('XYZ'.indexOf(c[0]), x * D)); } f[j.n] = { q, t }; } F.push(f); }
  return { J: Object.fromEntries(J.map(j => [j.n, j])), F, dt };
}
export function retarget(file, rest, step = 4) {
  const { J, F, dt } = bvh(file), leg = o => Math.hypot(...o), scale = (Math.hypot(...rest[14].map((v, i) => v - rest[15][i])) + Math.hypot(...rest[15].map((v, i) => v - rest[16][i]))) / (leg(J.LeftLeg.o) + leg(J.LeftFoot.o));
  // our rest direction of each limb -> the capture's rest direction
  const seg = { 7: ['LeftForeArm', 8], 8: ['LeftHand', 9], 11: ['RightForeArm', 12], 12: ['RightHand', 13], 14: ['LeftLeg', 15], 15: ['LeftFoot', 16], 18: ['RightLeg', 19], 19: ['RightFoot', 20] }, C = JOINTS.map((_, i) => seg[i] ? between(rest[seg[i][1]].map((v, k) => v - rest[i][k]), J[seg[i][0]].o) : [0,0,0,1]); C[9] = C[8]; C[13] = C[12];
  const chain = SRC.map(n => { const c = []; for (let j = J[n]; j; j = j.p) c.unshift(j.n); return c; }); const out = [];
  for (let k = 0; k < F.length; k += step) { const f = F[k], W = chain.map(c => c.reduce((q, n) => mul(q, f[n].q), [0,0,0,1])), G = W.map((q, i) => mul(q, C[i])); out.push({ g: G, p: f.Hips.t.map(v => v * scale) }); }
  return { f: out, dt: dt * step, n: out.length };
}
export const local = G => G.map((q, i) => i ? mul(inv(G[PARENT[i]]), q) : q);
export const yawOf = q => { const v = rot(q, [0, 0, 1]); return Math.atan2(v[0], v[2]); };
export function fk(rest, G, p) { const P = []; for (let i = 0; i < 22; i++) { if (!i) { P.push([...p]); continue; } const a = PARENT[i], o = rot(G[a], rest[i].map((v, k) => v - rest[a][k])); P.push(P[a].map((v, k) => v + o[k])); } return P; }
/* ---------- baking ---------- */
const slerp = (a, b, t) => { let d = a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3], s = d < 0 ? -1 : 1; const r = a.map((v, i) => v * (1 - t) + b[i] * s * t), n = Math.hypot(...r); return r.map(v => v / n); };
const at = (c, i) => { i = Math.max(0, Math.min(c.n - 1, i)); const a = Math.floor(i), b = Math.min(c.n - 1, a + 1), t = i - a; return { g: c.f[a].g.map((q, k) => slerp(q, c.f[b].g[k], t)), p: c.f[a].p.map((v, k) => v + (c.f[b].p[k] - v) * t) }; };
const turnBy = (s, a) => ({ g: s.g.map(q => mul(ax(1, a), q)), p: s.p });
const euler = (q, o) => { const m = [rot(q, [1,0,0]), rot(q, [0,1,0]), rot(q, [0,0,1])], M = (r, c) => m[c][r], c1 = v => Math.max(-1, Math.min(1, v)); return (o === 'YXZ' ? [Math.asin(-c1(M(1,2))), Math.atan2(M(0,2), M(2,2)), Math.atan2(M(1,0), M(1,1))] : [Math.atan2(-M(1,2), M(2,2)), Math.asin(c1(M(0,2))), Math.atan2(-M(0,1), M(0,0))]).map(v => v / D); };
const SOLE = .082, low = (rest, s) => { const P = fk(rest, s.g, s.p); return Math.min(P[16][1] - SOLE, P[20][1] - SOLE, P[17][1] - .02, P[21][1] - .02); };
const dist = (a, b) => a.g.reduce((s, q, i) => s + (i === 9 || i === 13 ? 0 : 1 - Math.abs(q.reduce((t, v, k) => t + v * b.g[i][k], 0))), 0);
// One full stride (left foot down to left foot down), resampled so every gait shares the same phase.
function gait(rest, file, from, lo, hi, N = 24) {
  const c = retarget(file, rest, 1), fwd = i => { const s = c.f[i], P = fk(rest, s.g, s.p); return rot(ax(1, -yawOf(s.g[0])), P[16].map((v, a) => v - s.p[a]))[2]; }; let s0 = from; for (let i = from - 12; i <= from + 12; i++) if (c.f[i] && i > 1 && fwd(i) > fwd(s0)) s0 = i;
  let e = 0, m = 1e9; for (let L = lo; L <= hi && s0 + L < c.n; L++) { const d = dist(turnBy(c.f[s0], -yawOf(c.f[s0].g[0])), turnBy(c.f[s0 + L], -yawOf(c.f[s0 + L].g[0]))); if (d < m) { m = d; e = L; } }
  const a = c.f[s0], b = c.f[s0 + e], head = Math.atan2(b.p[0] - a.p[0], b.p[2] - a.p[2]), F = []; const shift = Math.round(e * .05); // touchdown comes just after the furthest reach
  for (let k = 0; k < N; k++) { const u = k / N, i = s0 + shift + u * e, x = turnBy(at(c, i), -head), y = turnBy(at(c, i - e), -head), w = i > s0 + e ? 1 : Math.max(0, (u - .72) / .28); const s = i - e >= 1 || w ? { g: x.g.map((q, j) => slerp(q, y.g[j], i - e >= 1 ? w * .5 : 0)), p: x.p } : x; F.push(s); }
  // take the leftover loop error out evenly
  const z0 = turnBy(at(c, s0 + shift), -head), z1 = turnBy(at(c, Math.min(c.n - 1, s0 + shift + e)), -head); F.forEach((s, k) => { const u = k / N; s.g = s.g.map((q, j) => mul(slerp([0,0,0,1], mul(z0.g[j], inv(z1.g[j])), u), q)); });
  const air = F.map(s => low(rest, s)), base = Math.min(...air), rows = F.map((s, k) => [...local(s.g).flatMap((q, i) => euler(q, i ? 'XYZ' : 'YXZ')).map(v => Math.round(v * 10)), Math.round((air[k] - base) * 1000)]);
  const v = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) / (e * c.dt); console.log(path.basename(file), 'stride frames', e, 'speed', v.toFixed(2), 'loop error', m.toFixed(3), 'air', Math.max(...rows.map(r => r[66])) + 'mm'); return { v: +v.toFixed(2), f: rows };
}
// A one-off action. face: which frame counts as "facing forward"; straight: turn left over at the end is taken out on the way.
function clip(rest, file, a, b, { face = a, straight = false, lie = 0, fps = 30, ease = null } = {}) {
  const c = retarget(file, rest, 120 / fps); let h; if (lie) { const P = fk(rest, c.f[face].g, c.f[face].p); h = Math.atan2((P[4][0] - P[0][0]) * lie, (P[4][2] - P[0][2]) * lie); } else h = yawOf(c.f[face].g[0]);
  const end = straight ? wrap(yawOf(c.f[b].g[0]) - h) : 0, F = []; for (let i = a; i <= b; i++) F.push(turnBy(c.f[i], -h - end * ((i - a) / (b - a)))); const P = F.map(s => fk(rest, s.g, s.p)), feet = Math.min(...P.map(p => Math.min(p[16][1] - SOLE, p[20][1] - SOLE, p[0][1] - .1)));
  return { n: F.length, fps, y: F.map(s => Math.round((s.p[1] - feet) * 1000)), q: F.map(s => local(s.g).map(q => (q[3] < 0 ? q.map(v => -v) : q))) };
}
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
if (process.argv[1] && import.meta.url.endsWith('mocap.mjs') && process.argv[1].endsWith('mocap.mjs')) {
  const root = path.resolve(process.argv[1], '../..'), dir = process.argv[2], rest = restPose(root + '/public/models/athlete-hi.glb'), f = n => path.join(dir, n + '.bvh');
  const gaits = [gait(rest, f('35_01'), 144, 110, 160), gait(rest, f('16_35'), 96 - 84, 70, 100), gait(rest, f('127_06'), 64, 62, 92)];
  const clips = { fallF: clip(rest, f('90_16'), 101, 128, { lie: 1, face: 118 }), fallB: clip(rest, f('90_18'), 16, 52, { face: 13 }), upF: clip(rest, f('140_01'), 48, 146, { straight: true, lie: 1, face: 48 }), upB: clip(rest, f('140_08'), 52, 156, { straight: true, lie: -1, face: 52 }), throw: clip(rest, f('34_02'), 214, 258, { face: 243 }), spin: clip(rest, f('102_11'), 13, 34, { face: 13 }), jukeL: clip(rest, f('102_19'), 13, 34, { face: 34 }), jukeR: clip(rest, f('102_18'), 13, 36, { face: 36 }), dive: clip(rest, f('90_16'), 97, 124, { lie: 1, face: 118 }) };
  const names = Object.keys(clips), out = []; for (const n of names) for (const F of clips[n].q) for (const q of F) for (const v of q) out.push(Math.round(v * 32767)); const raw = Buffer.from(Int16Array.from(out).buffer).toString('base64');
  fs.writeFileSync(root + '/src/render/capture-data.js', `// Made by tools/mocap.mjs. Motion data from mocap.cs.cmu.edu (created with funding from NSF EIA-0196217).\nexport const GAITS = ${JSON.stringify(gaits)};\nexport const CLIPS = ${JSON.stringify(Object.fromEntries(names.map(n => [n, { n: clips[n].n, fps: clips[n].fps, y: clips[n].y }])))};\nexport const DATA = '${raw}';\n`); for (const n of names) console.log(n, clips[n].n, 'frames', 'hip', clips[n].y[0], '->', clips[n].y.at(-1)); console.log(((fs.statSync(root + '/src/render/capture-data.js').size) / 1024).toFixed(0) + ' KB');
}
