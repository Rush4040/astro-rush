// Arm solving: given a shoulder, a wrist target and an elbow hint, place the arm so the elbow can only ever bend the way a real one does.
import * as T from 'three';
const v = () => new T.Vector3(), S = v(), E = v(), W = v(), dir = v(), perp = v(), up = v(), fo = v(), n = v(), y = v(), z = v(), t = v(), M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Quaternion(), A = new T.Quaternion(), B = new T.Quaternion(), C = new T.Quaternion(), sc = v(), pos = v();
// Orientation of a limb that points along d and hinges around h.
export function frame(out, d, h) { y.copy(d).negate().normalize(); t.copy(h).addScaledVector(y, -h.dot(y)).normalize(); z.crossVectors(t, y); M.makeBasis(t, y, z); return out.setFromRotationMatrix(M); }
const X = new T.Vector3(1, 0, 0);
export function restLimb(bone, a, b) { const u = bone.userData, d = v().copy(b).sub(a); u.fix = frame(new T.Quaternion(), d, X).invert().multiply(u.w); }
export class Arm {
  constructor(ath, side) { const s = side > 0 ? 'L' : 'R', b = ath.b; this.side = side; this.up = b['upperarm.' + s]; this.fore = b['forearm.' + s]; this.hand = b['hand.' + s]; this.w = 0; this.off = v(); this.F = v(); this.N = v(); this.pole = v(); const R = o => o.userData.bp; restLimb(this.up, R(this.up), R(this.fore)); restLimb(this.fore, R(this.fore), R(this.hand)); this.hand.userData.fix = frame(new T.Quaternion(), new T.Vector3(0, -1, 0), X).invert().multiply(this.hand.userData.w); this.on = false; }
  // tx: wrist target, F: where the fingers point, N: where the palm faces, pole: which way the elbow points
  aim(tx, F, N, pole, base, dt, rate = 16) { t.copy(tx).sub(base); if (this.w < .05) this.off.copy(t); else this.off.lerp(t, 1 - Math.exp(-dt * 26)); this.F.copy(F); this.N.copy(N); this.pole.copy(pole); this.on = true; this.w += (1 - this.w) * (1 - Math.exp(-dt * rate)); }
  relax(dt, rate = 11) { this.on = false; this.w *= Math.exp(-dt * rate); if (this.w < .02) this.w = 0; }
  solve(base) {
    if (!this.w) return; const w = this.w * this.w * (3 - 2 * this.w); this.up.matrixWorld.decompose(S, A, sc); E.setFromMatrixPosition(this.fore.matrixWorld); W.setFromMatrixPosition(this.hand.matrixWorld); this.fore.matrixWorld.decompose(pos, B, sc); this.hand.matrixWorld.decompose(pos, C, sc); const a = S.distanceTo(E), b = E.distanceTo(W);
    dir.copy(base).add(this.off).sub(S); let d = dir.length(); dir.divideScalar(d || 1); d = Math.min(Math.max(d, Math.abs(a - b) + .12), (a + b) * .985); const c = (a * a + d * d - b * b) / (2 * a * d), h = a * Math.sqrt(Math.max(0, 1 - c * c));
    perp.copy(this.pole).addScaledVector(dir, -this.pole.dot(dir)); if (perp.lengthSq() < 1e-4) perp.set(0, -1, 0); perp.normalize(); up.copy(dir).multiplyScalar(a * c).addScaledVector(perp, h); fo.copy(dir).multiplyScalar(d).sub(up); n.crossVectors(fo, up); if (n.lengthSq() < 1e-7) return; n.normalize();
    this.up.parent.matrixWorld.decompose(pos, P, sc); frame(Q, up, n).multiply(this.up.userData.fix); A.slerp(Q, w); this.up.quaternion.copy(P.invert()).multiply(A);
    frame(Q, fo, n).multiply(this.fore.userData.fix); B.slerp(Q, w); this.fore.quaternion.copy(A).invert().multiply(B);
    t.copy(this.N).multiplyScalar(-this.side); n.copy(t); frame(Q, this.F, n).multiply(this.hand.userData.fix); C.slerp(Q, w); this.hand.quaternion.copy(B).invert().multiply(C);
  }
}
