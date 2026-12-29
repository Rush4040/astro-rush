import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { JOINTS, Motion, spinYaw } from './motion.js';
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
  const rest = {}; src.traverse(o => { if (o.isBone || JOINTS.includes(o.name)) { rest[o.name] = { w: o.getWorldQuaternion(new T.Quaternion()), pw: o.parent.getWorldQuaternion(new T.Quaternion()), p: o.position.clone() }; } });
  return { src, rest };
}

function numberTexture(num, name, fg, edge) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d'); x.textAlign = 'center'; x.lineJoin = 'round'; x.fillStyle = fg; x.strokeStyle = edge;
  x.font = '900 40px "Barlow Condensed", Impact, sans-serif'; x.fillText(name.toUpperCase(), 128, 44, 220); x.font = '900 196px "Barlow Condensed", Impact, sans-serif'; x.lineWidth = 16; x.strokeText(num, 128, 218, 236); x.fillText(num, 128, 218, 236);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
const lum = c => .3 * c.r + .59 * c.g + .11 * c.b;
function kitMaterial(base, u) {
  const m = new T.MeshStandardMaterial({ map: base.map, normalMap: base.normalMap, normalScale: new T.Vector2(.7, .7), roughnessMap: base.roughnessMap, roughness: 1, metalness: 0, envMapIntensity: .55 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kit; varying float vKit; varying vec3 vBind; varying float vBack;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKit = kit; vBind = position; vBack = normal.z;\n if (kit > .5 && kit < 1.5) { float pad = smoothstep(1.30, 1.47, position.y) * smoothstep(.05, .13, abs(position.x)); transformed += normal * vec3(.5, .8, 1.) * pad * .05; transformed.y += pad * .018; }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vKit; varying vec3 vBind; varying float vBack; uniform vec3 cMain, cAlt, cTrim, cSkin, cHelm; uniform sampler2D tNum; uniform float uDim;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { int k = int(vKit + .5); float l = dot(diffuseColor.rgb, vec3(.3,.59,.11)); vec3 c = diffuseColor.rgb;
        if (k == 1) { c = cMain * (.42 + .62 * l); vec2 q = vec2(vBind.x * (vBack > 0. ? 1. : -1.) / .30 + .5, (vBind.y - (vBack > 0. ? 1.13 : 1.15)) / .33);
          if (abs(vBind.y - 1.10) < .012) c = cTrim; if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < (vBack > 0. ? .82 : 1.) && abs(vBack) > .25) { vec4 n = texture2D(tNum, q); c = mix(c, n.rgb, n.a); } }
        else if (k == 2) { c = cHelm * (.6 + .5 * l); float a = abs(vBind.x); if (a < .022 && vBind.y > 1.8) c = cAlt; else if (a < .034 && vBind.y > 1.8) c = cTrim; }
        else if (k == 3) { c = cAlt * (.5 + .6 * l); if (abs(abs(vBind.x) - .19) < .016 && vBind.y < 1.0) c = cMain; }
        else if (k == 4) c = cTrim; else if (k == 5) c = cSkin * clamp(l * 5.2, .35, 1.35); else if (k == 6) c = cMain * .62;
        diffuseColor.rgb = c * uDim; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if (vKit > 1.5 && vKit < 2.5) roughnessFactor = .24; else roughnessFactor = max(roughnessFactor, .55);'); };
  m.customProgramCacheKey = () => 'kit3'; return m;
}

export class Athlete {
  constructor(lib, id) {
    this.id = id; this.lib = lib; this.group = new T.Group(); this.rig = cloneRig(lib.src); this.group.add(this.rig); this.motion = new Motion(id); this.bones = []; this.b = {};
    this.u = { cMain: { value: new T.Color() }, cAlt: { value: new T.Color() }, cTrim: { value: new T.Color() }, cSkin: { value: new T.Color() }, cHelm: { value: new T.Color() }, tNum: { value: null }, uDim: { value: 1 } };
    this.rig.traverse(o => { if (o.isSkinnedMesh) { o.material = kitMaterial(o.material, this.u); o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
    for (const n of JOINTS) { const key = Object.keys(lib.rest).find(k => k === n || k === n.replace('.', '')); let bone; this.rig.traverse(o => { if (o.name === key) bone = o; }); const r = lib.rest[key]; this.bones.push(bone); this.b[n] = bone; bone.userData = { iw: r.pw.clone().invert(), w: r.w, p: r.p }; }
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
    for (let i = 0; i < 22; i++) { const b = this.bones[i], u = b.userData; this.e.set(pose[i * 3] * D, pose[i * 3 + 1] * D, pose[i * 3 + 2] * D, 'XYZ'); if (i === 0) this.e.order = 'YXZ'; this.q.setFromEuler(this.e); b.quaternion.copy(u.iw).multiply(this.q).multiply(u.w); }
    const hop = p.act === ACT.CELE ? m.hop || 0 : 0; this.pel.position.copy(this.v.set(0, m.root.y / this.h + hop, -.03).applyQuaternion(this.pelInv));
  }
  // World position of a carried ball for the current pose.
  hold(out, kind) { this.group.updateWorldMatrix(true, true); const h = this.b['hand.R'], f = this.b['forearm.R'], a = this.v; h.getWorldPosition(out); f.getWorldPosition(a); if (kind === 'tuck') { out.lerp(a, .32); const s = Math.sin(this.group.rotation.y), k = Math.cos(this.group.rotation.y); out.x += s * .07 - k * .015; out.z += k * .07 + s * .015; out.y += .07; } else { out.lerp(a, -.38); } return out; }
}
