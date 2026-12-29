import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { Arm } from './limbs.js';
import { JOINTS, Motion, spinYaw , posed } from './motion.js';
import { Capture } from './capture.js';
import { ACT } from '../sim/core.js';
import { mulberry } from '../sim/math.js';
const D = Math.PI / 180, SKIN = ['#f0c6a4', '#d9a27a', '#b97a52', '#8a5636', '#643c26', '#4a2c1d'];

export async function loadAthlete(url) {
  const gltf = await new GLTFLoader().loadAsync(url), src = gltf.scene, meshes = []; src.updateMatrixWorld(true); src.traverse(o => o.isSkinnedMesh && meshes.push(o));
  const img = meshes[0].material.map.image, cv = document.createElement('canvas'); cv.width = cv.height = 512; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, 512, 512); const px = cx.getImageData(0, 0, 512, 512).data;
  // Classify each vertex from the colour-coded atlas once; the shader then paints teams, skin and trim from it.
  for (const m of meshes) { const g = m.geometry, uv = g.attributes.uv, pos = g.attributes.position, cls = new Float32Array(uv.count), jersey = m.material.name === 'Main';
    for (let i = 0; i < uv.count; i++) { const x = Math.min(511, Math.max(0, Math.floor(uv.getX(i) * 512))), y = Math.min(511, Math.max(0, Math.floor(uv.getY(i) * 512))), k = (y * 512 + x) * 4, r = px[k], G = px[k + 1], b = px[k + 2], h = pos.getY(i); let c = 0;
      if (jersey) c = 1; else if (b > r * 1.7 && G > 90) c = 4; else if (r > G * 1.22 && r > b * 1.3 && r > 30) c = 5; else if (r > 205 && b >= r - 2 && h > 1.55) c = 2; else if (r > 185 && h > .5 && h < 1.16 && Math.abs(pos.getX(i)) < .3) c = 3; else if (r < 60 && b > r + 5 && h < .62) c = 6; else c = 0; cls[i] = c; }
    g.setAttribute('kit', new T.BufferAttribute(cls, 1)); }
  for (const m of meshes) shapeUp(m);
  const rest = {}; src.traverse(o => { if (o.isBone || JOINTS.includes(o.name)) { rest[o.name] = { w: o.getWorldQuaternion(new T.Quaternion()), pw: o.parent.getWorldQuaternion(new T.Quaternion()), p: o.position.clone(), bp: o.getWorldPosition(new T.Vector3()) }; } });
  return { src, rest };
}

// Bind-pose sculpting, done once: real shoulder pads, a tapered waist, and fingers that can close.
function shapeUp(m) {
  const g = m.geometry, P = g.attributes.position, K = g.attributes.kit, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, names = m.skeleton.bones.map(b => b.name.replace('.', '')), hl = names.indexOf('handL'), hr = names.indexOf('handR'), fg = new Float32Array(P.count * 3), ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; let moved = false;
  for (let i = 0; i < P.count; i++) { let x = P.getX(i), y = P.getY(i), z = P.getZ(i), side = 0; for (let q = 0; q < 4; q++) { const j = si.getComponent(i, q), w = sw.getComponent(i, q); if (w > .5 && j === hl) side = 1; if (w > .5 && j === hr) side = -1; }
    if (side) { fg[i * 3] = Math.max(0, .968 - y - .112); fg[i * 3 + 1] = -(x - side * .352) * side; fg[i * 3 + 2] = side; }
    if (K.getX(i) === 1) { moved = true; const ax = Math.abs(x), sx = Math.sign(x), pad = ss(1.33, 1.45, y) * ss(.07, .15, ax), cap = pad * ss(.36, .22, ax); x += sx * (.022 * pad + .022 * cap * ss(.15, .24, ax)); y += pad * .030 + cap * .012; z += Math.sign(z - .01) * pad * .030; const waist = ss(1.30, 1.08, y) * ss(.26, .2, ax); x *= 1 - .05 * waist; z -= (z - .01) * .05 * waist; P.setXYZ(i, x, y, z); } }
  g.setAttribute('fg', new T.BufferAttribute(fg, 3)); if (!moved) return;
  // Recompute normals across texture seams so the pads catch light as one solid shape.
  g.computeVertexNormals(); const N = g.attributes.normal, map = new Map(); for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map(v => Math.round(v * 2000)).join(); const e = map.get(k) || [0, 0, 0, []]; e[0] += N.getX(i); e[1] += N.getY(i); e[2] += N.getZ(i); e[3].push(i); map.set(k, e); } for (const [x, y, z, ids] of map.values()) { const l = Math.hypot(x, y, z) || 1; for (const i of ids) N.setXYZ(i, x / l, y / l, z / l); }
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
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kit; attribute vec3 fg; uniform vec2 uGrip; flat varying float vKit; varying vec3 vBind; varying float vBack;').replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float curl = 0.; if (fg.x > 0.) { curl = min(fg.x / .034, 3.5) * (fg.z > 0. ? uGrip.x : uGrip.y); float cs = cos(curl), sn = sin(curl) * -fg.z; objectNormal.xy = vec2(cs * objectNormal.x + sn * -objectNormal.y, cs * objectNormal.y + sn * objectNormal.x); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vKit = kit; vBind = position; vBack = normal.z; if (curl > .01) { float R = fg.x / curl, q = R - fg.y; transformed.y = .856 - q * sin(curl); transformed.x = fg.z * (.352 - (R - q * cos(curl))); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      flat varying float vKit; varying vec3 vBind; varying float vBack; uniform vec3 cMain, cAlt, cTrim, cSkin, cHelm; uniform sampler2D tNum; uniform float uDim; float hz(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); } float ns(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(hz(i),hz(i+vec3(1,0,0)),f.x),mix(hz(i+vec3(0,1,0)),hz(i+vec3(1,1,0)),f.x),f.y),mix(mix(hz(i+vec3(0,0,1)),hz(i+vec3(1,0,1)),f.x),mix(hz(i+vec3(0,1,1)),hz(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float cloth(vec3 p, int k){ float o = 0.; if (k == 1) { float low = smoothstep(1.36, 1.08, p.y), ax = abs(p.x); float f = ns(vec3(p.x * 9. + p.y * 5. * sign(p.x), p.y * 15., p.z * 9.)); float g = ns(vec3(p.x * 26., p.y * 7. + ax * 12., p.z * 26.)); o = (f * .011 + g * .005) * (.25 + low); } else if (k == 3) o = ns(vec3(p.x * 16., p.y * 24. + p.z * 7., p.z * 16.)) * .0055; return o; }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { int k = int(vKit + .5); float l = dot(diffuseColor.rgb, vec3(.3,.59,.11)); vec3 c = diffuseColor.rgb;
        if (k == 1) { c = cMain * (.42 + .62 * l); float slv = abs(vBind.x); if (slv > .262 && slv < .278 || slv > .288 && slv < .304) c = cAlt; vec2 q = vec2(vBind.x * (vBack > 0. ? 1. : -1.) / .30 + .5, (vBind.y - (vBack > 0. ? 1.13 : 1.15)) / .33);
          if (abs(vBind.y - 1.10) < .012) c = cTrim; if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < (vBack > 0. ? .82 : 1.) && abs(vBack) > .25) { vec4 n = texture2D(tNum, q); c = mix(c, n.rgb, n.a); } }
        else if (k == 2) { c = cHelm * (.6 + .5 * l); float a = abs(vBind.x); if (a < .022 && vBind.y > 1.8) c = cAlt; else if (a < .034 && vBind.y > 1.8) c = cTrim; }
        else if (k == 3) { c = cAlt * (.5 + .6 * l); if (abs(abs(vBind.x) - .19) < .016 && vBind.y < 1.0) c = cMain; }
        else if (k == 4) c = cTrim; else if (k == 5) c = cSkin * clamp(l * 5.2, .35, 1.35); else if (k == 6) c = cMain * .62; if (vBind.y < .60 && k != 3) { float sole = smoothstep(.028, .02, vBind.y); if (vBind.y > .105) { c = vBind.y < .30 ? vec3(.82) * (.55 + .5 * l) : cMain * (.55 + .5 * l); if (abs(vBind.y - .325) < .012) c = cTrim; } else c = mix(vec3(.80) * (.6 + .5 * l), vec3(.03), sole); }
        if (k == 1 || k == 3) { float wv = length(vViewPosition) < 6. ? sin(vBind.y * 900.) * sin((vBind.x + vBind.z) * 900.) : 0.; c *= 1. + wv * .06 * smoothstep(6., 2.5, length(vViewPosition)); }
        diffuseColor.rgb = c * uDim; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n int kk = int(vKit + .5); if (kk == 2) roughnessFactor = .16; else if (kk == 5) roughnessFactor = .48; else if (kk == 1) roughnessFactor = .72; else if (kk == 3) roughnessFactor = .5; else roughnessFactor = max(roughnessFactor, .5);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n if (kk == 1 || kk == 3) { float h = cloth(vBind, kk); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1); vec3 gr = sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(dt) * normal - gr * 1.6); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n { float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.); totalEmissiveRadiance += diffuseColor.rgb * rim * .35 * clamp(normal.y * .5 + .6, 0., 1.); }'); };
  if (still) { const f = m.onBeforeCompile; m.onBeforeCompile = s => { f(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 posed, posedN;').replace('#include <defaultnormal_vertex>', 'objectNormal = posedN;\n#include <defaultnormal_vertex>').replace('#include <project_vertex>', 'transformed = posed;\n#include <project_vertex>'); }; }
  m.customProgramCacheKey = () => 'kit5' + (still ? 's' : ''); return m;
}

export class Athlete {
  constructor(lib, id) {
    this.id = id; this.lib = lib; this.group = new T.Group(); this.rig = cloneRig(lib.src); this.group.add(this.rig); this.motion = new Motion(id); this.cap = new Capture(); this.body = Array.from({ length: 22 }, () => new T.Quaternion()); this.bones = []; this.b = {};
    this.u = { cMain: { value: new T.Color() }, cAlt: { value: new T.Color() }, cTrim: { value: new T.Color() }, cSkin: { value: new T.Color() }, cHelm: { value: new T.Color() }, tNum: { value: null }, uDim: { value: 1 }, uGrip: { value: new T.Vector2(.5, .5) } };
    this.rig.traverse(o => { if (o.isSkinnedMesh) { o.material = kitMaterial(o.material, this.u); o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
    for (const n of JOINTS) { const key = Object.keys(lib.rest).find(k => k === n || k === n.replace('.', '')); let bone; this.rig.traverse(o => { if (o.name === key) bone = o; }); const r = lib.rest[key]; this.bones.push(bone); this.b[n] = bone; bone.userData = { iw: r.pw.clone().invert(), w: r.w, p: r.p, bp: r.bp }; }
    this.L = new Arm(this, 1); this.R = new Arm(this, -1); this.chest = this.b.spine3; this.chestInv = new T.Matrix4().compose(lib.rest.spine3.bp, lib.rest.spine3.w, new T.Vector3(1, 1, 1)).invert(); this.cm = new T.Matrix4(); this.t1 = new T.Vector3(); this.t2 = new T.Vector3(); this.t3 = new T.Vector3(); this.t4 = new T.Vector3(); this.t5 = new T.Vector3(); this.axis = new T.Vector3(0, 0, 1);
    this.q = new T.Quaternion(); this.e = new T.Euler(); this.pel = this.bones[0];
    const pp = this.pel.parent.getWorldQuaternion(new T.Quaternion()); this.pelBase = this.pel.position.clone(); this.pelInv = lib.rest.pelvis.pw.clone().invert(); this.v = new T.Vector3();
  }
  dress(team, player) {
    const rnd = mulberry(player.num * 131 + player.name.length * 17), c = v => new T.Color(v); this.u.cMain.value.copy(c(team.main)); this.u.cAlt.value.copy(c(team.alt)); this.u.cTrim.value.copy(c(team.trim)); this.u.cHelm.value.copy(c(lum(c(team.alt)) < .06 ? team.alt : team.main)); this.u.cSkin.value.set(SKIN[Math.floor(rnd() * SKIN.length)]);
    const dark = lum(c(team.main)) > .42; this.u.tNum.value?.dispose(); this.u.tNum.value = numberTexture(player.num, player.name, dark ? team.alt : '#ffffff', dark ? '#ffffff' : team.trim);
    // Builds: linemen are bigger, backs are compact.
    const slot = this.id % 7, w = slot >= 4 ? 1.13 : slot === 1 ? 1.03 : 1, h = slot >= 4 ? 1.03 : slot === 1 ? .97 : slot > 1 ? 1.01 : 1; this.group.scale.set(w, h, w); this.h = h;
  }
  update(p, c, dt) {
    const m = this.motion, pose = m.update(p, c, dt), sp = spinYaw(p); this.group.position.set(p.x, 0, p.z); this.group.rotation.y = p.face + sp;
    for (let i = 0; i < 22; i++) { this.e.set(pose[i * 3] * D, pose[i * 3 + 1] * D, pose[i * 3 + 2] * D, 'XYZ'); if (i === 0) this.e.order = 'YXZ'; this.body[i].setFromEuler(this.e); }
    let y = this.cap.apply(this.body, m.root.y, p, c, m, dt); if (this.cap.free) y = this.stand(y, p);
    for (let i = 0; i < 22; i++) { const b = this.bones[i], u = b.userData; b.quaternion.copy(u.iw).multiply(this.body[i]).multiply(u.w); }
    const hop = p.act === ACT.CELE ? m.hop || 0 : 0; this.pel.position.copy(this.v.set(0, y / this.h + hop, -.03).applyQuaternion(this.pelInv)); this.handsOn(p, c, dt);
  }
  // A still copy of this player in one standing pose, thinned out for use in the background.
  frozen(clip) {
    const B = this.body, keep = [this.group.position.clone(), this.group.rotation.y, this.group.scale.clone()]; let y; this.group.position.set(0, 0, 0); this.group.rotation.y = 0; this.group.scale.set(1, 1, 1); this.sy = undefined;
    const o = posed(clip); for (let i = 0; i < 22; i++) B[i].setFromEuler(this.e.set(o[i * 3] * D, o[i * 3 + 1] * D, o[i * 3 + 2] * D, 'XYZ')); y = this.stand(1, { y: 0 }); this.sy = undefined;
    for (let i = 0; i < 22; i++) { const b = this.bones[i], u = b.userData; b.quaternion.copy(u.iw).multiply(B[i]).multiply(u.w); } this.pel.position.copy(this.v.set(0, y, -.03).applyQuaternion(this.pelInv)); this.group.updateWorldMatrix(true, true); const parts = []; let low = 9; this.rig.traverse(o => o.isSkinnedMesh && parts.push(o)); const cell = .021, out = { position: [], normal: [], uv: [], kit: [], fg: [], posed: [], posedN: [] }, idx = [], p = new T.Vector3(), q = new T.Vector3(), nb = new T.Matrix4(), acc = new T.Matrix4(), g3 = new T.Matrix3(); this.stillMap = parts[0].material;
    for (const m of parts) { m.skeleton.update(); const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, K = g.attributes.kit, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, map = new Map(), re = new Int32Array(P.count);
      for (let i = 0; i < P.count; i++) { const key = Math.round(P.getX(i) / cell) + ',' + Math.round(P.getY(i) / cell) + ',' + Math.round(P.getZ(i) / cell) + ',' + K.getX(i) + ',' + (N.getX(i) > 0) + (N.getZ(i) > 0); let e = map.get(key); if (e === undefined) { e = out.kit.length; map.set(key, e); p.fromBufferAttribute(P, i); m.applyBoneTransform(i, p); p.applyMatrix4(m.matrixWorld); low = Math.min(low, p.y); acc.makeScale(0, 0, 0); acc.elements[15] = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (!w) continue; const j = si.getComponent(i, k); nb.multiplyMatrices(m.skeleton.bones[j].matrixWorld, m.skeleton.boneInverses[j]); for (let c = 0; c < 16; c++) acc.elements[c] += nb.elements[c] * w; } q.fromBufferAttribute(N, i).applyMatrix3(g3.setFromMatrix4(acc)).normalize(); out.position.push(P.getX(i), P.getY(i), P.getZ(i)); out.normal.push(N.getX(i), N.getY(i), N.getZ(i)); out.uv.push(UV.getX(i), UV.getY(i)); out.kit.push(K.getX(i)); out.fg.push(0, 0, 0); out.posed.push(p.x, p.y, p.z); out.posedN.push(q.x, q.y, q.z); } re[i] = e; }
      const I = g.index; for (let i = 0; i < I.count; i += 3) { const a = re[I.getX(i)], b = re[I.getX(i + 1)], c = re[I.getX(i + 2)]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); } }
    for (let i = 1; i < out.posed.length; i += 3) out.posed[i] -= low; const g = new T.BufferGeometry(); for (const k in out) g.setAttribute(k, new T.Float32BufferAttribute(out[k], k === 'uv' ? 2 : k === 'kit' ? 1 : 3)); g.setIndex(idx); this.group.position.copy(keep[0]); this.group.rotation.y = keep[1]; this.group.scale.copy(keep[2]); return g;
  }
  still(team, player) { const u = {}; for (const k in this.u) { const v = this.u[k].value; u[k] = { value: v?.isColor || v?.isVector2 ? v.clone() : v }; } const old = this.u, id = this.id; this.u = u; u.tNum.value = null; const s = this.group.scale.clone(), h = this.h; this.dress(team, player); this.u = old; this.group.scale.copy(s); this.h = h; const m = kitMaterial(this.stillMap, u, true); m.userData.off = () => { u.tNum.value.dispose(); m.dispose(); }; return m; }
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
