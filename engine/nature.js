// Three small signs of life (v0.15): dolphins that leap offshore, golden pollen and chaff in the air, and trees that lean out of the sight line to the car.
import * as THREE from 'three';
import { clamp, smooth } from './util.js';
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
// one dolphin, 2.6 m, 200 triangles: a lathe-like body bent by its own back, beak, three fins and the tail; grey back, pale belly
function dolphin() {
  const P = [], C = [], I = [], S = 10, prof = [[-1.30, 0.03, 0.02], [-1.05, 0.09, 0.01], [-0.6, 0.20, 0.02], [0, 0.30, 0.03], [0.45, 0.29, 0.02], [0.80, 0.20, 0], [0.98, 0.10, -0.05], [1.12, 0.055, -0.08], [1.30, 0.03, -0.09]];
  const col = y => { const k = smooth(-0.10, 0.10, y); return [0.50 - 0.45 * k, 0.54 - 0.47 * k, 0.58 - 0.485 * k]; };
  for (const [z, r, y] of prof) for (let i = 0; i < S; i++) { const a = i / S * 6.283, yy = Math.sin(a) * r; P.push(Math.cos(a) * r * 0.86, y + yy, z); C.push(...col(yy)); }
  for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < S; i++) { const a = k * S + i, b = k * S + (i + 1) % S; I.push(a, a + S, b, b, a + S, b + S); }
  const fin = (...v) => { const b = P.length / 3; for (const p of v) { P.push(...p); C.push(0.045, 0.06, 0.085); } I.push(b, b + 1, b + 2); if (v.length > 3) I.push(b, b + 2, b + 3); };
  fin([0, 0.28, 0.18], [0, 0.62, -0.26], [0, 0.26, -0.24]); for (const s of [-1, 1]) { fin([s * 0.20, -0.08, 0.55], [s * 0.62, -0.26, 0.18], [s * 0.22, -0.10, 0.28]); fin([0, 0.02, -1.18], [s * 0.42, 0.03, -1.52], [s * 0.05, 0.02, -1.36]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
export class Nature {
  constructor(g, scene) {
    Object.assign(this, { g, w: g.world, t: 0, wait: 2, pod: null, leaps: 0, bow: new Set(), k: 0, kw: 0 });
    this.dm = new THREE.InstancedMesh(dolphin(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 4); this.dm.frustumCulled = false; this.dm.visible = false; this.dm.receiveShadow = false; scene.add(this.dm);
    // pollen: points in a box that travels with the view; every point keeps its own place in the world
    const n = 420, a = new Float32Array(n * 3), b = new Float32Array(n); for (let i = 0; i < n; i++) { a[i * 3] = Math.random() * 80; a[i * 3 + 1] = 0.4 + Math.random() ** 1.6 * 9; a[i * 3 + 2] = Math.random() * 80; b[i] = Math.random(); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(a, 3)); G.setAttribute('r', new THREE.BufferAttribute(b, 1));
    this.mu = { t: g.U.time, c: { value: new THREE.Vector3() }, k: { value: 0 }, w: { value: 0 }, px: { value: 1 }, sun: g.U.sunCol }; this.mm = new THREE.Points(G, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.mu,
      vertexShader: 'attribute float r;uniform float t,px,k;uniform vec3 c;varying float a;void main(){ vec3 p=position; p.x+=t*(.35+.5*r)+sin(t*.7+r*40.)*.7; p.z+=t*.22+cos(t*.6+r*31.)*.7; p.y+=sin(t*(.5+r)+r*20.)*.5; vec2 q=mod(p.xz-c.xz+40.,80.)-40.; float e=max(abs(q.x),abs(q.y)); a=smoothstep(40.,30.,e)*(.35+.65*pow(.5+.5*sin(t*(1.1+r*1.7)+r*50.),2.)); vec4 v=viewMatrix*vec4(c.x+q.x,c.y+p.y,c.z+q.y,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(px*(.16+.12*r)/-v.z,1.4,9.); }',
      fragmentShader: 'uniform vec3 sun;uniform float k,w;varying float a;void main(){ float d=length(gl_PointCoord-.5)*2.; float s=pow(max(0.,1.-d),1.5); gl_FragColor=vec4(mix(vec3(1.,.95,.62),vec3(1.,.78,.36),w)*sun*s*a*k,1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' })); this.mm.frustumCulled = false; this.mm.renderOrder = 6; this.mm.visible = false; scene.add(this.mm);
  }
  step(dt, c, look, cam, far, level) {
    this.t += dt; if (far) { this.dm.visible = this.mm.visible = false; return; } this.sea(dt, c); this.air(dt, look, level); this.lean(dt, c, cam.position);
  }
  // a pod of three or four shows up in deep water that the player can really see: north of the car, 30 to 95 m away
  sea(dt, c) {
    const w = this.w, D = this.dm; if (!this.pod) { D.visible = false; if ((this.wait -= dt) > 0) return; this.wait = 1.5; for (let q = 0; q < 14; q++) { const x = c.x + (Math.random() - 0.5) * 80, z = c.z - 24 - Math.random() * 66; if (x < w.x0 + 40 || z < w.z0 + 40 || x > -w.x0 - 40) continue; const s = Math.random() < 0.5 ? -1 : 1; if ([-14, 0, 14, 30].every(o => w.height(x + s * o, z) < -2.0)) { this.pod = { x, z, s, t: 0, n: 3 + (Math.random() < 0.4), y: (Math.random() - 0.5) * 0.4 }; break; } } if (!this.pod) return; }
    const P = this.pod; P.t += dt; let any = false; const F = this.g.fx; for (let i = 0; i < 4; i++) { const u = (P.t - i * 0.42) / 1.55, k = Math.floor(u), f = u - k, on = i < P.n && u > 0 && k < 5; if (on) any = true; const fl = clamp(f / 0.72, 0, 1), y = this.w.sea - 0.9 + Math.sin(fl * Math.PI) * 2.6, X = P.x + P.s * (u * 5.4 - i * 0.8), Z = P.z + i * 1.7 - (i % 2) * 0.9; const pitch = Math.cos(fl * Math.PI) * 0.95; _q.setFromAxisAngle(UP, P.s > 0 ? Math.PI / 2 + P.y : -Math.PI / 2 + P.y); _q2.setFromAxisAngle(_a.set(1, 0, 0), -pitch); _m.compose(_p.set(X, on && f < 0.74 ? y : -60, Z), _q.multiply(_q2), _s.setScalar(1.38 - i * 0.09)); D.setMatrixAt(i, _m);
      if (on) { P['h' + i] ??= -1; const ph = k * 2 + (f > 0.62 ? 1 : 0); if (ph !== P['h' + i] && f < 0.9) { P['h' + i] = ph; F.burst(X, w.sea + 0.1, Z, P.s * 2, 0, ph % 2 ? 9 : 5, 1, 1.3); if (!(ph % 2)) this.leaps++; if (i === 0) this.g.sound.living?.('splash', 0.35 * smooth(95, 30, Math.hypot(X - c.x, Z - c.z))); } } }
    D.instanceMatrix.needsUpdate = true; D.visible = any; if (!any && P.t > 3) { this.pod = null; this.wait = 9 + Math.random() * 9; }
  }
  air(dt, look, level) {
    const w = this.w, U = this.mu; if ((this.at = (this.at || 0) - dt) <= 0) { this.at = 0.4; let k = 0, wh = 0; for (const [x, z] of [[0, 0], [14, 0], [-14, 0], [0, -14], [0, 12]]) { const X = look.x + x, Z = look.z + z, a = w.fine('wheat', X, Z), f = w.weight('forest', X, Z), t = Math.max(w.fine('tall', X, Z), w.fine('bed', X, Z), w.fine('lawn', X, Z) * 0.5); wh += a; k += Math.max(a, f > 0.12 ? 0.85 : 0, t * 0.8); } this.goal = clamp(k / 2.4, 0, 1); this.gw = clamp(wh / 2, 0, 1); }
    const e = 1 - Math.exp(-1.2 * dt); this.k += (this.goal - this.k) * e; this.kw += (this.gw - this.kw) * e; U.k.value = this.k * (level === 'low' ? 0 : 0.95) * (1 - this.g.U.night.value * 0.8); U.w.value = this.kw; U.c.value.set(look.x, look.y, look.z); U.px.value = this.g.renderer_h || 1100; this.mm.visible = U.k.value > 0.03;
  }
  // A tree whose crown stands between the camera and the car bows out of the way, as if the draught of the car pushed it: up to 23 degrees, solid all the time, and it swings back behind the car
  lean(dt, c, P) {
    const B = this.bow, pr = this.g.props; if (!pr.trees) return; for (const it of B) it.want = 0; const X = c.x + c.vx * 0.22, Z = c.z + c.vz * 0.22, Y = c.y + 0.9;
    pr.trees.near(X, Z + 4, 20, it => { if (it.state || it.lv === 2) return; const s = it.shape ||= pr.crown(it), h = it.y + it.H * s[0] - Y; if (h < 0.5) return; const k = h / Math.max(5, P.y - Y), sx = X + (P.x - X) * k, sz = Z + (P.z - Z) * k, dx = it.x - sx, dz = it.z - sz, D = Math.hypot(dx, dz), r = it.R * s[2] + 1.9 + it.H * s[1] * 0.55 * Math.hypot(P.x - X, P.z - Z) / Math.max(5, P.y - Y); if (D > r) return; if (!it.bw) { const l = D > 0.4 ? D : 1; it.bx = D > 0.4 ? dx / l : 0; it.bz = D > 0.4 ? dz / l : 1; } it.want = clamp((r - D) / (it.H * s[0]) / 0.36 + 0.25, 0.2, 1); B.add(it); });
    for (const it of B) { it.bw = (it.bw || 0) + (it.want - (it.bw || 0)) * (1 - Math.exp(-(it.want > (it.bw || 0) ? 5.5 : 1.8) * dt)); if (it.state) { it.bw = 0; B.delete(it); continue; } if (!it.want && it.bw < 0.012) { it.bw = 0; B.delete(it); pr.rest(it); pr.send(it); continue; } const A = it.bw * 0.40; it.lx = Math.sin(A) * it.bx; it.lz = Math.sin(A) * it.bz; _q2.setFromAxisAngle(_a.set(it.bz, 0, -it.bx), A); _q.setFromAxisAngle(UP, it.yaw).premultiply(_q2); _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.s, it.sy, it.sz)).toArray(it.m); pr.send(it); }
  }
}
