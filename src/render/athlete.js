import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { lighten } from './lighten.js';
import { build } from './body.js';
import { Arm } from './limbs.js';
import { JOINTS, Motion, spinYaw , posed } from './motion.js';
import { Capture } from './capture.js';
import { ACT } from '../sim/core.js';
import { mulberry } from '../sim/math.js';
const clampN = (v, a, b) => v < a ? a : v > b ? b : v;
const D = Math.PI / 180, SKIN = ['#f0c6a4', '#d9a27a', '#b97a52', '#8a5636', '#643c26', '#4a2c1d'];

export async function loadAthlete(url, light) {
  const gltf = await new GLTFLoader().loadAsync(url), src = gltf.scene, meshes = []; src.updateMatrixWorld(true); src.traverse(o => o.isSkinnedMesh && meshes.push(o));
  const rest = {}; src.traverse(o => { if (o.isBone || JOINTS.includes(o.name)) { rest[o.name] = { w: o.getWorldQuaternion(new T.Quaternion()), pw: o.parent.getWorldQuaternion(new T.Quaternion()), p: o.position.clone(), bp: o.getWorldPosition(new T.Vector3()) }; } });
  build(meshes, rest); if (light) for (const m of meshes) lighten(m.geometry, m.material.name === 'Main' ? 1500 : 5500); return { src, rest };
}

function numberTexture(num, name, fg, edge) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d'); x.textAlign = 'center'; x.lineJoin = 'round'; x.fillStyle = fg; x.strokeStyle = edge;
  x.font = '900 40px "Barlow Condensed", Impact, sans-serif'; x.fillText(name.toUpperCase(), 128, 44, 220); x.font = '900 196px "Barlow Condensed", Impact, sans-serif'; x.lineWidth = 16; x.strokeText(num, 128, 218, 236); x.fillText(num, 128, 218, 236);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
const lum = c => .3 * c.r + .59 * c.g + .11 * c.b;
function kitMaterial(base, u, still) {
  const m = new T.MeshStandardMaterial({ map: base.map, normalMap: base.normalMap, normalScale: new T.Vector2(.7, .7), roughnessMap: base.roughnessMap, roughness: 1, metalness: 0, envMapIntensity: .8 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kit; attribute vec3 fg, ref, bulk; uniform vec2 uGrip; uniform float uBulk; flat varying float vKit; varying vec3 vBind; varying float vBack;').replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float curl = 0.; if (fg.x > 0.) { curl = min(fg.x / .034, 3.5) * (fg.z > 0. ? uGrip.x : uGrip.y); float cs = cos(curl), sn = sin(curl) * -fg.z; objectNormal.xy = vec2(cs * objectNormal.x + sn * -objectNormal.y, cs * objectNormal.y + sn * objectNormal.x); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += bulk * uBulk; vKit = kit; vBind = ref; vBack = normal.z; if (curl > .01) { float R = fg.x / curl, q = R - fg.y; transformed.y = .856 - q * sin(curl); transformed.x = fg.z * (.352 - (R - q * cos(curl))); } vec3 rest0 = transformed;`)
      // A raised arm must not shrink the shoulder: keep every point of the joint as far from the joint as it is at rest.
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
#ifdef USE_SKINNING
      if ((kit > .5 && kit < 1.5 || kit > 4.5 && kit < 5.5) && ref.y > 1.33 && abs(ref.x) > .08) { float sd = ref.x > 0. ? 1. : -1., bi = ref.x > 0. ? 8. : 12., w = dot(skinWeight, vec4(equal(skinIndex, vec4(bi)))), k = .62 * clamp(4. * w * (1. - w), 0., 1.) * smoothstep(1.33, 1.43, ref.y); if (k > .02) { vec3 J = vec3(sd * .205, 1.515, .02), Js = (bindMatrixInverse * (getBoneMatrix(bi) * (bindMatrix * vec4(J, 1.)))).xyz, off = transformed - Js; float l = length(off), want = length(rest0 - J); transformed = Js + off * mix(1., clamp(want / max(l, .001), 1., 1.8), k); } }
#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      flat varying float vKit; varying vec3 vBind; varying float vBack; uniform vec3 cMain, cAlt, cTrim, cSkin, cHelm; uniform vec4 uGear; uniform sampler2D tNum; uniform float uDim; float hz(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); } float ns(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(hz(i),hz(i+vec3(1,0,0)),f.x),mix(hz(i+vec3(0,1,0)),hz(i+vec3(1,1,0)),f.x),f.y),mix(mix(hz(i+vec3(0,0,1)),hz(i+vec3(1,0,1)),f.x),mix(hz(i+vec3(0,1,1)),hz(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float cloth(vec3 p, int k){ float o = 0.; if (k == 1) { float low = smoothstep(1.36, 1.08, p.y), ax = sqrt(p.x * p.x + .0016); float f = ns(vec3(p.x * 11. + p.y * 3., p.y * 15., p.z * 9.)); float g = ns(vec3(p.x * 14. - p.y * 6., p.y * 12. + p.x * 5., p.z * 14.)); o = (f * .009 + g * .003) * (.25 + low); } else if (k == 3) o = ns(vec3(p.x * 16., p.y * 24. + p.z * 7., p.z * 16.)) * .0018; return o; }
      float band(float v, float c, float w){ float e = fwidth(v) + .0006; return smoothstep(w + e, w - e, abs(v - c)); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      int kk = int(vKit + .5); bool armSleeve = false; { float l = dot(diffuseColor.rgb, vec3(.3,.59,.11)), ax = abs(vBind.x), y = vBind.y; vec3 c = diffuseColor.rgb;
        if (kk == 1) { c = cMain * .92; float arm = (1.515 - y) + (ax - .205) * .35, on = smoothstep(.235, .25, ax); c = mix(c, cAlt, on * max(band(arm, .098, .010), band(arm, .126, .010))); if (ax < .13 && y > 1.5) { float d = length(vec2(vBind.x, vBind.z - .02) * vec2(1., 1.05)); c = mix(c, cTrim, 0.); }
          vec2 q = vec2(vBind.x * (vBack > 0. ? 1. : -1.) / .30 + .5, (y - (vBack > 0. ? 1.175 : 1.15)) / .33); if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < (vBack > 0. ? .82 : 1.) && abs(vBack) > .25) { vec4 n = texture2D(tNum, q); c = mix(c, n.rgb, n.a); } }
        else if (kk == 2) { c = cHelm; c = mix(c, cTrim, smoothstep(.036, .035, ax) * step(1.72, y)); c = mix(c, cAlt, smoothstep(.0225, .0215, ax) * step(1.72, y)); }
        else if (kk == 3) { c = cAlt * .94; float t = clamp((1.009 - y) / .454, 0., 1.), cx = mix(.119, .166, t), cz = mix(-.008, .03, t); float s = step(cx, ax) * step(y, 1.055); c = mix(c, cMain, s * band(vBind.z, cz, .024)); c = mix(c, cTrim, s * max(band(vBind.z, cz - .031, .004), band(vBind.z, cz + .031, .004))); c = mix(c, cMain * .92, smoothstep(1.026, 1.028, y)); c = mix(c, cTrim, band(y, 1.018, .010)); } // shirt hangs over the waistband
        else if (kk == 4) c = cTrim;
        else if (kk == 5) { c = cSkin * clamp(l * 5.2, .5, 1.3); float side = vBind.x > 0. ? uGear.x : uGear.y; if (ax > .2 && y < 1.5) { if (side > 2.5) { c = dot(cTrim, vec3(.3, .6, .1)) > .12 ? vec3(.022) : cTrim; armSleeve = true; } else if (side > 1.5) { if (y > 1.195 && y < 1.315) { c = vec3(.03); armSleeve = true; } } else if (side > .5 && y > .99 && y < 1.06) { c = vec3(.8); armSleeve = true; } if (y < .992) { c = mix(cAlt * .9, vec3(.035), step(.5, uGear.w)); armSleeve = true; } } }
        else if (kk == 6) { c = mix(cMain * .8, vec3(.8), smoothstep(.301, .299, y)); c = mix(c, cTrim, band(y, .325, .012)); }
        else if (kk == 7) { c = mix(vec3(.78), dot(cTrim, vec3(.3, .6, .1)) > .12 ? vec3(.8) : cTrim, step(.5, uGear.z) * .92); if (y < .034) c = vec3(.75); }
        else if (kk == 8) c = mix(cAlt * .9, vec3(.035), step(.5, uGear.w)); else if (kk == 9) c = mix(vec3(.62), cTrim, .75); else if (kk == 10) c = vec3(.012); else if (kk == 11) c = vec3(.012, .016, .022); else if (kk == 12) c = y < .015 ? vec3(.55) : vec3(.05);
        if (kk == 1 || kk == 3) { float wv = length(vViewPosition) < 6. ? sin(vBind.y * 900.) * sin((vBind.x + vBind.z) * 900.) : 0.; c *= 1. + wv * .06 * smoothstep(6., 2.5, length(vViewPosition)); }
        diffuseColor.rgb = c * uDim; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if (kk == 2) roughnessFactor = .16; else if (kk == 11) roughnessFactor = .05; else if (kk == 9) roughnessFactor = .3; else if (kk == 5) roughnessFactor = armSleeve ? .7 : .48; else if (kk == 1) roughnessFactor = .72; else if (kk == 3) roughnessFactor = .5; else roughnessFactor = max(roughnessFactor, .5);')
      .replace('#include <normal_fragment_maps>', `if (kk == 5) {
#include <normal_fragment_maps>
}\n if (kk == 1 || kk == 3) { float h = cloth(vBind, kk); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1); vec3 gr = sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(dt) * normal - gr * 1.6); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n { float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.); totalEmissiveRadiance += diffuseColor.rgb * rim * .35 * clamp(normal.y * .5 + .6, 0., 1.); }'); };
  if (still) { const f = m.onBeforeCompile; m.onBeforeCompile = s => { f(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 posed, posedN;').replace('#include <defaultnormal_vertex>', 'objectNormal = posedN;\n#include <defaultnormal_vertex>').replace('#include <project_vertex>', 'transformed = posed;\n#include <project_vertex>'); }; }
  m.customProgramCacheKey = () => 'kit9' + (still ? 's' : ''); return m;
}

export class Athlete {
  constructor(lib, id) {
    this.id = id; this.lib = lib; this.group = new T.Group(); this.rig = cloneRig(lib.src); this.group.add(this.rig); this.motion = new Motion(id); this.cap = new Capture(); this.body = Array.from({ length: 22 }, () => new T.Quaternion()); this.bones = []; this.b = {};
    this.u = { cMain: { value: new T.Color() }, cAlt: { value: new T.Color() }, cTrim: { value: new T.Color() }, cSkin: { value: new T.Color() }, cHelm: { value: new T.Color() }, tNum: { value: null }, uDim: { value: 1 }, uBulk: { value: 0 }, uGear: { value: new T.Vector4() }, uGrip: { value: new T.Vector2(.5, .5) } };
    this.rig.traverse(o => { if (o.isSkinnedMesh) { o.material = kitMaterial(o.material, this.u); o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
    for (const n of JOINTS) { const key = Object.keys(lib.rest).find(k => k === n || k === n.replace('.', '')); let bone; this.rig.traverse(o => { if (o.name === key) bone = o; }); const r = lib.rest[key]; this.bones.push(bone); this.b[n] = bone; bone.userData = { iw: r.pw.clone().invert(), w: r.w, p: r.p, bp: r.bp }; }
    this.L = new Arm(this, 1); this.R = new Arm(this, -1); this.chest = this.b.spine3; this.chestInv = new T.Matrix4().compose(lib.rest.spine3.bp, lib.rest.spine3.w, new T.Vector3(1, 1, 1)).invert(); this.cm = new T.Matrix4(); this.t1 = new T.Vector3(); this.t2 = new T.Vector3(); this.t3 = new T.Vector3(); this.t4 = new T.Vector3(); this.t5 = new T.Vector3(); this.axis = new T.Vector3(0, 0, 1);
    this.q = new T.Quaternion(); this.e = new T.Euler(); this.pel = this.bones[0];
    const pp = this.pel.parent.getWorldQuaternion(new T.Quaternion()); this.pelBase = this.pel.position.clone(); this.pelInv = lib.rest.pelvis.pw.clone().invert(); this.v = new T.Vector3();
  }
  dress(team, player) {
    const rnd = mulberry(player.num * 131 + player.name.length * 17), c = v => new T.Color(v); this.u.cMain.value.copy(c(team.main)); this.u.cAlt.value.copy(c(team.alt)); this.u.cTrim.value.copy(c(team.trim)); this.u.cHelm.value.copy(c(lum(c(team.alt)) < .06 ? team.alt : team.main)); this.u.cSkin.value.set(SKIN[Math.floor(rnd() * SKIN.length)]);
    const dark = lum(c(team.main)) > .42; this.u.tNum.value?.dispose(); this.u.tNum.value = numberTexture(player.num, player.name, dark ? team.alt : '#ffffff', dark ? '#ffffff' : team.trim);
    // Builds: linemen carry real weight, backs are compact, receivers are lean. Width comes from the body shape, never from stretching it.
    const slot = this.id % 7, h = slot >= 4 ? 1.03 : slot === 1 ? .965 : slot === 0 ? 1.01 : 1; this.u.uBulk.value = slot >= 4 ? .85 + rnd() * .3 : slot === 1 ? .5 : slot === 0 ? .25 : .05 + rnd() * .2; const g = () => { const v = rnd(); return v < .3 ? 0 : v < .6 ? 1 : v < .8 ? 2 : 3; }; this.u.uGear.value.set(g(), g(), rnd() < .45 ? 1 : 0, rnd() < .4 ? 1 : 0); this.group.scale.setScalar(h); this.h = h;
  }
  update(p, c, dt) {
    const m = this.motion, pose = m.update(p, c, dt), sp = spinYaw(p); this.group.position.set(p.x, 0, p.z); this.group.rotation.y = p.face + sp;
    // Blockers keep a chest's width between them instead of standing inside each other.
    { const foe = c.eng && c.foe; let w = 0; if (foe) { const dx = p.x - foe.x, dz = p.z - foe.z, d = Math.hypot(dx, dz) || 1; w = clampN((1.02 - d) / 2, 0, .22); this.ox = dx / d; this.oz = dz / d; } this.off = (this.off || 0) + (w - (this.off || 0)) * (1 - Math.exp(-dt * 12)); if (this.off > .002) { this.group.position.x += this.ox * this.off; this.group.position.z += this.oz * this.off; } }
    for (let i = 0; i < 22; i++) { this.e.set(pose[i * 3] * D, pose[i * 3 + 1] * D, pose[i * 3 + 2] * D, 'XYZ'); if (i === 0) this.e.order = 'YXZ'; this.body[i].setFromEuler(this.e); }
    let y = this.cap.apply(this.body, m.root.y, p, c, m, dt);
    { // a falling body folds at the hips and knees and lands with one leg drawn up, never flat as a board
      const dn = p.act === ACT.TACKLED || p.act === ACT.DOWN, back = m.supine, t = p.act === ACT.DOWN ? 9 : p.at, mid = dn ? Math.min(1, t / .16) * Math.max(0, Math.min(1, (.62 - t) / .3)) : 0, end = dn ? Math.min(1, t / .35) : 0, F = this.fold ||= new Float32Array(5), odd = this.id % 2, k = 1 - Math.exp(-dt * 14), G = back ? [30 * mid + 20 * end, 14 * mid + 5 * end, 52 * mid + 40 * end, 26 * mid + 12 * end, 13 * mid + 3 * end] : [22 * mid + 14 * end, 0, 40 * mid + 26 * end, 22 * mid + 8 * end, 5 * mid]; let any = 0;
      for (let i = 0; i < 5; i++) { F[i] += ((dn ? G[i] : 0) - F[i]) * k; any += Math.abs(F[i]); } if (any > .5) { const X = this.ax ||= new T.Vector3(1, 0, 0), q = this.fq ||= new T.Quaternion(), bend = (j, d) => this.body[j].multiply(q.setFromAxisAngle(X, d * D)); bend(odd ? 14 : 18, -F[0]); bend(odd ? 18 : 14, -F[1]); bend(odd ? 15 : 19, F[2]); bend(odd ? 19 : 15, F[3]); bend(1, F[4]); bend(2, F[4]); } } if (this.cap.free) y = this.stand(y, p);
    this.tumble(p, dt); this.hips(p.act === ACT.GETUP);
    if (p.act !== ACT.TACKLED && p.act !== ACT.DOWN && p.act !== ACT.DIVE && p.act !== ACT.GETUP) { const q = this.hq ||= new T.Quaternion(), r = this.hr ||= new T.Vector3(); q.copy(this.body[0]); for (let i = 1; i < 6; i++) q.multiply(this.body[i]); const ry = r.set(1, 0, 0).applyQuaternion(q).y, uy = r.set(0, 1, 0).applyQuaternion(q).y; if (uy > .3) this.body[5].multiply(q.setFromAxisAngle(r.set(0, 0, 1), -Math.atan2(ry, uy) * .8)); } // eyes stay level
    for (let i = 0; i < 22; i++) { const b = this.bones[i], u = b.userData; b.quaternion.copy(u.iw).multiply(this.body[i]).multiply(u.w); }
    const hop = p.act === ACT.CELE ? m.hop || 0 : 0; this.pel.position.copy(this.v.set(0, y / this.h + hop, -.03).applyQuaternion(this.pelInv)); this.handsOn(p, c, dt);
  }
  // A thigh stops where the stomach starts: past that point the hip gives way and the back rounds less.
  hips(rising) {
    const B = this.body, q = this.q, v = this.v, X = this.ax ||= new T.Vector3(1, 0, 0), up = v.set(0, 1, 0).applyQuaternion(q.copy(B[1]).multiply(B[2]).multiply(B[3])), lean = Math.atan2(up.z, up.y); let most = 0;
    for (const j of [14, 18]) { const d = v.set(0, -1, 0).applyQuaternion(B[j]); let f = Math.atan2(d.z, -d.y); if (f < -2.2) f += Math.PI * 2; const over = f + lean - (rising ? 96 : 78) * D; if (over <= 0 || f < 0) continue; const e = over * .62; most = Math.max(most, e); B[j].premultiply(q.setFromAxisAngle(X, Math.min(e * (rising ? .15 : .7), f))); }
    if (most) B[1].premultiply(q.setFromAxisAngle(X, -Math.min(22 * D, most * (rising ? .8 : .3))));
  }
  // Being hit: the body rolls onto the shoulder away from the hit, and arms, legs and head are thrown about on loose springs.
  tumble(p, dt) {
    const dn = p.act === ACT.TACKLED, kind = Math.abs(p.ad), S = this.rag ||= Array.from({ length: 9 }, () => [0, 0, 0, 0]), q = this.fq ||= new T.Quaternion(); if (dn && !this.wasDn) { this.jolt = 0; this.dirS = kind === 2 ? 1 : kind === 3 ? -1 : 0; this.rs = Math.abs(Math.sin(this.id * 12.9 + p.x * 7.7 + p.z * 3.1)); } this.wasDn = dn;
    const goal = dn || p.act === ACT.DOWN ? (this.dirS || 0) * 68 * Math.max(0, Math.min(1, (p.act === ACT.DOWN ? 1 : p.at - .06) / .34)) : 0; this.roll = (this.roll || 0) + (goal - (this.roll || 0)) * (1 - Math.exp(-dt * (dn ? 16 : 4.5))); if (Math.abs(this.roll) > .3) this.body[0].multiply(q.setFromAxisAngle(this.ay ||= new T.Vector3(0, 1, 0), this.roll * D));
    if (Math.abs(this.roll) > 4) { const B = this.body, w = Math.min(1, Math.abs(this.roll) / 60) * .68, m = (this.rq ||= new T.Quaternion()).copy(B[14]).slerp(B[18], .5); B[14].slerp(m, w); B[18].slerp(m, w); } // lying on his side, one leg rests on the other
    const kick = n => { const r = i => Math.sin(this.rs * 91 + i * 4.7 + n * 2.3), f = p.ad < 0 ? -1 : 1; S.forEach((s, i) => { s[1] += (f * 260 + r(i) * 300) * (n ? .6 : 1); s[3] += (this.dirS * 330 + r(i + 20) * 240) * (n ? .6 : 1); }); };
    if (dn && this.jolt === 0) { kick(0); this.jolt = 1; } else if (dn && this.jolt === 1 && p.at > .36) { kick(1); this.jolt = 2; }
    let live = 0; for (const s of S) { for (const i of [0, 2]) { s[i + 1] += (-95 * s[i] - 8.5 * s[i + 1]) * dt; s[i] = clampN(s[i] + s[i + 1] * dt, -48, 48); live += Math.abs(s[i]) + Math.abs(s[i + 1]) * .02; } } if (live < .4) return;
    // joint, forward/back share, sideways share, smallest bend allowed
    [[5, .45, .4], [3, .22, .2], [7, 1, 1], [11, 1, 1], [8, -.8, 0], [12, -.8, 0], [14, .7, .4], [18, .7, .4], [15, .9, 0]].forEach(([j, a, b], i) => { const s = S[i], x = i === 4 || i === 5 ? -Math.abs(s[0] * a) : i === 8 ? Math.abs(s[0] * a) : s[0] * a; this.body[j].multiply(q.setFromEuler(this.e.set(x * D, 0, s[2] * b * D, 'XYZ'))); if (i === 8) this.body[19].multiply(q.setFromEuler(this.e.set(Math.abs(s[2] * a) * D, 0, 0, 'XYZ'))); });
  }
  // A still copy of this player in one standing pose, thinned out for use in the background.
  frozen(clip) {
    const B = this.body, keep = [this.group.position.clone(), this.group.rotation.y, this.group.scale.clone()]; let y; this.group.position.set(0, 0, 0); this.group.rotation.y = 0; this.group.scale.set(1, 1, 1); this.sy = undefined;
    const o = posed(clip); for (let i = 0; i < 22; i++) B[i].setFromEuler(this.e.set(o[i * 3] * D, o[i * 3 + 1] * D, o[i * 3 + 2] * D, 'XYZ')); y = this.stand(1, { y: 0 }); this.sy = undefined;
    for (let i = 0; i < 22; i++) { const b = this.bones[i], u = b.userData; b.quaternion.copy(u.iw).multiply(B[i]).multiply(u.w); } this.pel.position.copy(this.v.set(0, y, -.03).applyQuaternion(this.pelInv)); this.group.updateWorldMatrix(true, true); const parts = []; let low = 9; this.rig.traverse(o => o.isSkinnedMesh && parts.push(o)); const cell = .034, out = { position: [], normal: [], uv: [], kit: [], fg: [], ref: [], bulk: [], posed: [], posedN: [] }, idx = [], p = new T.Vector3(), q = new T.Vector3(), nb = new T.Matrix4(), acc = new T.Matrix4(), g3 = new T.Matrix3(); this.stillMap = parts[0].material;
    for (const m of parts) { m.skeleton.update(); const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, K = g.attributes.kit, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, map = new Map(), re = new Int32Array(P.count);
      for (let i = 0; i < P.count; i++) { const key = Math.round(P.getX(i) / cell) + ',' + Math.round(P.getY(i) / cell) + ',' + Math.round(P.getZ(i) / cell) + ',' + K.getX(i) + ',' + (N.getX(i) > 0) + (N.getZ(i) > 0); let e = map.get(key); if (e === undefined) { e = out.kit.length; map.set(key, e); p.fromBufferAttribute(P, i); m.applyBoneTransform(i, p); p.applyMatrix4(m.matrixWorld); low = Math.min(low, p.y); acc.makeScale(0, 0, 0); acc.elements[15] = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (!w) continue; const j = si.getComponent(i, k); nb.multiplyMatrices(m.skeleton.bones[j].matrixWorld, m.skeleton.boneInverses[j]); for (let c = 0; c < 16; c++) acc.elements[c] += nb.elements[c] * w; } q.fromBufferAttribute(N, i).applyMatrix3(g3.setFromMatrix4(acc)).normalize(); out.position.push(P.getX(i), P.getY(i), P.getZ(i)); out.normal.push(N.getX(i), N.getY(i), N.getZ(i)); out.uv.push(UV.getX(i), UV.getY(i)); out.kit.push(K.getX(i)); out.fg.push(0, 0, 0); out.bulk.push(0, 0, 0); { const F = g.attributes.ref; out.ref.push(F.getX(i), F.getY(i), F.getZ(i)); } out.posed.push(p.x, p.y, p.z); out.posedN.push(q.x, q.y, q.z); } re[i] = e; }
      const I = g.index; for (let i = 0; i < I.count; i += 3) { const a = re[I.getX(i)], b = re[I.getX(i + 1)], c = re[I.getX(i + 2)]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); } }
    for (let i = 1; i < out.posed.length; i += 3) out.posed[i] -= low; const g = new T.BufferGeometry(); for (const k in out) g.setAttribute(k, new T.Float32BufferAttribute(out[k], k === 'uv' ? 2 : k === 'kit' ? 1 : 3)); g.setIndex(idx); this.group.position.copy(keep[0]); this.group.rotation.y = keep[1]; this.group.scale.copy(keep[2]); return g;
  }
  still(team, player) { const u = {}; for (const k in this.u) { const v = this.u[k].value; u[k] = { value: v?.isColor || v?.isVector2 || v?.isVector4 ? v.clone() : v }; } const old = this.u, id = this.id; this.u = u; u.tNum.value = null; const s = this.group.scale.clone(), h = this.h; this.dress(team, player); this.u = old; this.group.scale.copy(s); this.h = h; const m = kitMaterial(this.stillMap, u, true); m.userData.off = () => { u.tNum.value.dispose(); m.dispose(); }; return m; }
  // Hip height that puts the lower foot of the current pose exactly on the grass.
  stand(y, p) { const B = this.body, q = this.q, v = this.v; let d = 0; for (const [t, c, f] of [[14, 15, 16], [18, 19, 20]]) { q.copy(B[0]).multiply(B[t]); let h = v.set(0, -.456, 0).applyQuaternion(q).y; q.multiply(B[c]); h += v.set(0, -.476, 0).applyQuaternion(q).y; q.multiply(B[f]); h += Math.min(-.079, v.set(0, -.048, .15).applyQuaternion(q).y - .031) + .012; d = Math.max(d, -h); } this.sy = this.sy === undefined ? d : this.sy + (d - this.sy) * .75; return this.sy + p.y; }
  // Hands on real things: the ball, a tackler's chest, a blocker's pads, the runner's waist.
  handsOn(p, c, dt) {
    const L = this.L, R = this.R, A = ACT, g = this.group, a = p.act, down = a === A.TACKLED || a === A.DOWN || a === A.DIVE || a === A.GETUP, floor = down; const tuck = c.has && !c.pocket && a !== A.THROW && !(a === A.CATCH && p.at < .16) && a !== A.CELE && a !== A.KICK, foe = c.foe, busy = c.eng && foe || a === A.STIFF && foe || c.tackler && foe && p.at < .55 || a === A.LUNGE && foe || c.reach > 0 || c.pocket || a === A.THROW && p.at < .2;
    if (!tuck && !busy && !floor && !L.w && !R.w) { this.grip(c, .78, .78, dt); return; }
    g.updateWorldMatrix(true, true); const s = Math.sin(p.face), k = Math.cos(p.face), base = g.position, tx = this.t1, F = this.t2, N = this.t3, E = this.t4; let gl = .78, gr = .78, l = false, r = false;
    if (floor) { let low = 9; for (const n of ['head', 'foot.L', 'foot.R', 'toe.L', 'toe.R', 'calf.L', 'calf.R', 'forearm.L', 'forearm.R', 'hand.L', 'hand.R', 'spine2', 'pelvis']) { const y = this.b[n].matrixWorld.elements[13] - (n === 'head' ? .14 : n === 'spine2' || n === 'pelvis' ? .15 : n[0] === 'c' ? .075 : .05); if (y < low) low = y; } this.rise = Math.max(low < 0 ? -low : 0, (this.rise || 0) * Math.exp(-dt * 8)); if (this.rise > .001) { this.pel.position.add(this.v.set(0, this.rise / this.h, 0).applyQuaternion(this.pelInv)); g.updateWorldMatrix(true, true); } } else this.rise = 0;
    if (tuck) { // high and tight against the ribs, forearm under it, fingers over the nose
      this.cm.multiplyMatrices(this.chest.matrixWorld, this.chestInv); tx.set(-.150, 1.235, .235).applyMatrix4(this.cm); E.set(-.75, -.35, -.75).transformDirection(this.cm); F.set(.35, .25, .9).transformDirection(this.cm); N.set(.55, .85, -.1).transformDirection(this.cm); R.aim(tx, F, N, E, base, dt); r = true; gr = .5;
      if (c.danger && a !== A.STIFF && a !== A.TACKLED && a !== A.DIVE) { tx.set(-.03, 1.37, .285).applyMatrix4(this.cm); E.set(.8, -.7, -.1).transformDirection(this.cm); F.set(-.95, .15, .1).transformDirection(this.cm); N.set(-.1, -.5, -.85).transformDirection(this.cm); L.aim(tx, F, N, E, base, dt, 9); l = true; gl = .3; } }
    if (a === A.THROW && p.at < .2 || c.pocket && !a) { // ball at the chest in two hands, then up beside the ear with a bent elbow
      const M4 = this.cm.multiplyMatrices(this.chest.matrixWorld, this.chestInv), u = a ? Math.min(1, p.at / .12) : 0, w = u * u * (3 - 2 * u); tx.set(-.10 - .24 * w, 1.33 + .33 * w, .27 - .33 * w).applyMatrix4(M4); E.set(-.8, -.55 + .5 * w, -.3 - .3 * w).transformDirection(M4); F.set(.25 - .2 * w, .75 + .2 * w, .45 - .6 * w).transformDirection(M4); N.set(.75 - .3 * w, .1, .3 + .6 * w).transformDirection(M4); R.aim(tx, F, N, E, base, dt, a ? 30 : 16); r = true; gr = .42;
      if (!a) { tx.set(.075, 1.35, .30).applyMatrix4(M4); E.set(.8, -.6, -.2).transformDirection(M4); F.set(-.35, .75, .4).transformDirection(M4); N.set(-.85, .1, .1).transformDirection(M4); L.aim(tx, F, N, E, base, dt, 14); l = true; gl = .4; } }
    else if (a === A.STIFF && foe) { const dx = foe.x - p.x, dz = foe.z - p.z, d = Math.hypot(dx, dz) || 1, w = p.at < .5; if (w && d < 2.1) { tx.set(foe.x - dx / d * .27, Math.min(1.42, 1.02 + foe.h * .42), foe.z - dz / d * .27); F.set(dx / d * .25, 1, dz / d * .25); N.set(dx / d, .1, dz / d); E.set(k * .8 - s * .1, -.7, -s * .8 - k * .1); const arm = tuck ? L : p.ad > 0 ? L : R; arm.aim(tx, F, N, E, base, dt, 24); if (arm === L) { l = true; gl = .06; } else { r = true; gr = .06; } } }
    else if ((c.eng || a === A.LUNGE || c.tackler) && foe && !tuck) { const dx = foe.x - p.x, dz = foe.z - p.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, wrap = !c.eng, y = wrap ? Math.max(.25, (a === A.LUNGE ? 1.12 : 1.05) * foe.h) : 1.3 + Math.sin(c.time * 9 + this.id) * .03, w = wrap ? .24 : .13, bk = wrap ? -.06 : .29; if (d < (wrap ? 1.5 : 1.7) && (!c.tackler || p.at < .55)) for (const [arm, q] of [[L, 1], [R, -1]]) { tx.set(foe.x - ux * bk + uz * w * q, y, foe.z - uz * bk - ux * w * q); if (wrap) { F.set(ux - uz * q * .7, 0, uz + ux * q * .7); N.set(-uz * q, 0, ux * q); } else { F.set(ux * .3, 1, uz * .3); N.set(ux, .1, uz); } E.set(uz * q * .8, -.75, -ux * q * .8); arm.aim(tx, F, N, E, base, dt, 14); if (q > 0) { l = true; gl = wrap ? .45 : .2; } else { r = true; gr = wrap ? .45 : .2; } } }
    else if (c.reach > 0 && !c.has && !down) { const B = c.ball, hx = this.b.head.matrixWorld.elements, dx = B.x - hx[12], dy = B.y - hx[13] + .25, dz = B.z - hx[14], d = Math.hypot(dx, dy, dz) || 1; if (d < 1.5) for (const [arm, q] of [[L, 1], [R, -1]]) { tx.set(B.x - dx / d * .13 + k * .085 * q, B.y - .1, B.z - dz / d * .13 - s * .085 * q); F.set(dx / d * .5 - k * q * .15, .9, dz / d * .5 + s * q * .15); N.set(dx / d - k * q * .5, 0, dz / d + s * q * .5); E.set(k * q * .7, -.8, -s * q * .7); arm.aim(tx, F, N, E, base, dt, 18); if (q > 0) { l = true; gl = .18; } else { r = true; gr = .18; } } }
    if (!l) L.relax(dt); if (!r) R.relax(dt, a === A.THROW ? 26 : 11); L.solve(base); R.solve(base); this.grip(c, gl, gr, dt);
  }
  grip(c, l, r, dt) { const u = this.u.uGrip.value, k = 1 - Math.exp(-dt * 12); if (c.pocket) r = .4; u.x += (l - u.x) * k; u.y += (r - u.y) * k; }
  // World position of a carried ball for the current pose.
  hold(out, kind) { this.group.updateWorldMatrix(true, true); const h = this.b['hand.R'], f = this.b['forearm.R'], a = this.v; h.getWorldPosition(out); f.getWorldPosition(a); this.axis.copy(out).sub(a).normalize(); if (kind === 'tuck') { out.lerp(a, .42); this.cm.multiplyMatrices(this.chest.matrixWorld, this.chestInv); out.add(this.t5.set(.03, .118, .035).transformDirection(this.cm).multiplyScalar(.122)); } else { const h3 = this.t5.set(0, -1, 0).applyQuaternion(this.q.setFromRotationMatrix(h.matrixWorld).multiply(this.lib.rest[h.name].w.clone().invert())); out.addScaledVector(h3, .115); this.t5.set(1, 0, 0).applyQuaternion(this.q); out.addScaledVector(this.t5, .07); } return out; }
}
