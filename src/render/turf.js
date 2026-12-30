// Standing grass: thin slices of the field stacked a few millimetres apart around the action. Each slice keeps only the blades tall enough to reach it.
import * as T from 'three';
import { mulberry } from '../sim/math.js';
const TILE = 3.2, TALL = .062;
export function blades() { // red: how tall the blade at this spot is, green: its own shade
  const n = 256, r = mulberry(21), H = new Float32Array(n * n).fill(.12), S = new Float32Array(n * n).fill(.5);
  for (let i = 0; i < 15000; i++) { const x = Math.floor(r() * n), y = Math.floor(r() * n), h = .45 + r() * .55, s = r(); for (let k = 0; k < 2; k++) { const j = ((y + k) % n) * n + x, v = h * (k ? .82 : 1); if (v > H[j]) { H[j] = v; S[j] = s; } } }
  const d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { d[i * 4] = H[i] * 255; d[i * 4 + 1] = S[i] * 255; d[i * 4 + 3] = 255; } const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
export class Turf {
  constructor(group, field, FW, FL, small, tex) {
    this.max = small ? 0 : 9; this.on = this.max; this.u = { tBlade: { value: tex }, uWind: { value: 0 } }; const mat = this.mat = new T.MeshLambertMaterial({ map: field.material.map, alphaToCoverage: true });
    mat.onBeforeCompile = s => { Object.assign(s.uniforms, this.u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vH;').replace('#include <uv_vertex>', `vec4 gw = modelMatrix * instanceMatrix * vec4(position, 1.); vW = gw.xyz; vH = gw.y / ${TALL.toFixed(3)}; vMapUv = vec2(gw.x / ${FW}. + .5, .5 - gw.z / ${FL}.);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vH; uniform sampler2D tBlade; uniform float uWind;').replace('#include <map_fragment>', `float stripe = mod(floor(vW.z / 5.), 2.) * 2. - 1.; vec2 lean = vec2(.010 + .006 * sin(vW.z * .7 + uWind), .016 * stripe) * vH; vec4 bl = texture2D(tBlade, (vW.xz - lean) / ${TILE.toFixed(1)}); float dist = length(vViewPosition), e = fwidth(bl.r) + .02; float al = smoothstep(vH - e, vH + e, bl.r) * smoothstep(40., 14., dist) * step(abs(vW.x), 19.4) * step(abs(vW.z), 61.4); if (al < .08) discard;
        diffuseColor = texture2D(map, vMapUv); float gn = smoothstep(.01, .06, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)); diffuseColor.rgb *= mix(1., (.38 + .96 * vH) * (.72 + .56 * bl.g), .35 + .65 * gn); diffuseColor.rgb += gn * vec3(.035, .04, .0) * vH * bl.g; diffuseColor.a = al;`); };
    const g = new T.PlaneGeometry(58, 58); g.rotateX(-Math.PI / 2); this.m = new T.InstancedMesh(g, mat, Math.max(1, this.max)); this.m.receiveShadow = true; this.m.frustumCulled = false; this.m.renderOrder = -1; group.add(this.m); this.set(this.max);
  }
  set(n) { n = Math.min(n, this.max); this.on = n; this.m.visible = n > 0; this.m.count = n; const q = new T.Matrix4(); for (let i = 0; i < n; i++) this.m.setMatrixAt(i, q.makeTranslation(0, TALL * (n - i) / n, 0)); this.m.instanceMatrix.needsUpdate = true; } // tallest slice first, so hidden ones are skipped
  follow(x, z, t) { this.m.position.set(x, 0, z); this.u.uWind.value = t * .8; }
}
