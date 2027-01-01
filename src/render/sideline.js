// Everybody and everything along the touchlines: team-mates, benches, trunks, cameras.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lens, thin } from './thin.js';
import { mulberry } from '../sim/math.js';
const box = (w, h, d, x, y, z, c, ry = 0) => { const g = new T.BoxGeometry(w, h, d); g.rotateY(ry); g.translate(x, y, z); const n = g.attributes.position.count, col = new T.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; };
const cyl = (r, h, x, y, z, c, rx = 0, rz = 0) => { const g = new T.CylinderGeometry(r, r, h, 12).toNonIndexed(); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); const n = g.attributes.position.count, col = new T.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; };
const POSES = ['stand', 'hips', 'folded', 'lean', 'casual', 'cheer'], CHEER = 5;
export class Sideline {
  constructor(scene) { this.g = new T.Group(); scene.add(this.g); this.t = 0; this.m = []; this.props(); this.lift = [0, 0]; this.d = new T.Object3D(); this.pv = new T.Matrix4(); }
  props() {
    const P = []; for (const s of [-1, 1]) for (const z of [-9, 0, 9]) { const x = s * 23.75; P.push(box(.5, .06, 7, x, .46, z, '#c9d2d6'), box(.06, .36, 7, x + s * .27, .8, z, '#c9d2d6')); for (const q of [-3, 0, 3]) P.push(box(.46, .43, .08, x, .22, z + q, '#7d8a90')); }
    for (const s of [-1, 1]) { P.push(box(.75, .72, 1.7, s * 23.8, .36, -14.6, '#20272b'), box(.77, .05, 1.72, s * 23.8, .74, -14.6, '#aab4b8'), box(.75, .72, 1.2, s * 23.8, .36, 14.4, '#20272b'), box(.77, .05, 1.22, s * 23.8, .74, 14.4, '#aab4b8'), box(.8, .74, 1.9, s * 23.8, .37, 16.6, '#dfe5e7')); for (const q of [-.55, 0, .55]) P.push(cyl(.17, .46, s * 23.8, .97, 16.6 + q, q ? '#f28a1e' : '#e9eef0'), cyl(.18, .06, s * 23.8, 1.22, 16.6 + q, '#f7faFB')); }
    // television cameras on their stands, one per corner
    for (const s of [-1, 1]) for (const z of [-30, 30]) { const x = s * 22.6; for (const a of [0, 2.1, 4.2]) { const g = cyl(.025, 1.35, 0, 0, 0, '#30383c'); g.rotateX(.33); g.rotateY(a); g.translate(x + Math.sin(a) * .22, .66, z + Math.cos(a) * .22); P.push(g); } P.push(box(.24, .3, .62, x, 1.5, z, '#161b1e', s > 0 ? -1.57 : 1.57), cyl(.08, .34, x - s * .44, 1.5, z, '#0b0e10', 0, Math.PI / 2)); }
    const G = P.map(g => { const h = g.index ? g.toNonIndexed() : g; h.deleteAttribute('uv'); return h; }), m = new T.Mesh(mergeGeometries(G), new T.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .1, envMapIntensity: .6 })); m.receiveShadow = true; this.g.add(m); this.propMesh = m;
  }
  // Freeze a few poses of a real player into still copies that cost almost nothing to draw.
  cast(ath, make) {
    this.poses = POSES.map(k => { const g = ath.frozen(k); return [g, thin(g, .024)]; }); this.make = make; const r = mulberry(23); this.spots = [0, 1].map(t => { const s = t ? -1 : 1, S = []; let z = -13; for (let i = 0; i < 15; i++) { z += 1.35 + r() * .8; S.push({ x: s * (21.3 + r() * 1.15), z, a: (s > 0 ? -Math.PI / 2 : Math.PI / 2) + (r() - .5) * .9, p: [0, 2, 1, 4, 3, 2, 4, 0, 1, 3, 2, 4, 1, 0, 2][i], k: r(), h: .97 + r() * .07 }); } return S; });
  }
  dress(teams, rosters) {
    if (!this.poses) return; for (const m of this.m) { this.g.remove(m.mesh); m.mesh.dispose(); m.mesh.material.userData.off?.(); } this.m = [];
    teams.forEach((t, k) => [0, 1, 2, 3, 4, CHEER, CHEER, CHEER].forEach((p, n) => { const geo = this.poses[p], list = this.spots[k].filter((s, i) => p === CHEER ? i % 3 === n - CHEER : s.p === p); if (!list.length) return; const mat = this.make(t, { num: [54, 27, 71, 8, 92, 33, 46, 62][n] + k * 3, name: ['Hale', 'Ortiz', 'Boone', 'Quinn', 'Vance', 'Marsh', 'Pryor', 'Lund'][n] }); geo.forEach((g, far) => { const mesh = new T.InstancedMesh(g, mat, list.length); mesh.frustumCulled = false; mesh.castShadow = false; this.g.add(mesh); this.m.push({ mesh, list, far, team: k, cheer: p === CHEER }); }); }));
  }
  update(dt, hype, target, cam) { const F = this.fr ||= new T.Frustum(), ball = this.ball ||= new T.Sphere(new T.Vector3(), 1.5); cam.updateMatrixWorld(); F.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.t += dt; for (let k = 0; k < 2; k++) this.lift[k] += ((hype > .62 && (target === undefined || target === k) ? 1 : 0) - this.lift[k]) * (1 - Math.exp(-dt * 7)); const d = this.d;
    for (const m of this.m) { const on = this.lift[m.team] > .5; m.mesh.visible = m.cheer === on; if (!m.mesh.visible) continue; let n = 0; m.list.forEach(s => { ball.center.set(s.x, 1, s.z); if (!F.intersectsSphere(ball) || (ball.center.distanceTo(cam.position) > lens.px * .024) !== !!m.far) return; /* nobody you cannot see is drawn */ const b = this.t * (.7 + s.k * .5) + s.k * 20; d.position.set(s.x + Math.sin(b) * .02, m.cheer ? Math.abs(Math.sin(this.t * (6 + s.k * 2) + s.k * 9)) * .22 : 0, s.z); d.rotation.set(0, s.a + Math.sin(b * .6) * .1, Math.sin(b) * .008); d.scale.setScalar(s.h); d.updateMatrix(); m.mesh.setMatrixAt(n++, d.matrix); }); m.mesh.count = n; m.mesh.visible = n > 0; m.mesh.instanceMatrix.needsUpdate = true; }
  }
}
