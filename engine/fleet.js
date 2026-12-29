// Draws every moving vehicle. One instanced batch per model and detail level, filled again each frame. Also contact shadows and light pools on the ground.
import * as THREE from 'three';
import { baseGeometry } from './props.js';
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
export class Fleet {
  constructor(scene, lib, mats, w) { Object.assign(this, { scene, lib, mats, w, B: {}, D: 130 }); this.decals(); }
  batch(model, l) {
    const k = model + '#' + l; if (this.B[k]) return this.B[k]; const n = /Wheel/.test(model) ? 8 : /SignalLamp/.test(model) ? 200 : 26, g = baseGeometry(this.lib[model].lods[l]), im = new THREE.InstancedMesh(g, this.mats.shiny, n); im.frustumCulled = false; im.receiveShadow = true; im.castShadow = /otor/.test(model); /* vehicles cast through their own map, see carshade.js */ im.customDepthMaterial = this.mats.depth; im.instanceMatrix.usage = THREE.DynamicDrawUsage;
    const t = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3), s = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); t.usage = s.usage = THREE.DynamicDrawUsage; g.setAttribute('tint', t); g.setAttribute('state', s); this.scene.add(im); return this.B[k] = { im, t, s, n: 0, max: n };
  }
  begin(look) { this.look = look; for (const k in this.B) this.B[k].n = 0; this.dn = 0; this.fn = 0; }
  // state: brake light, beacon, infection 0..1, headlight boost
  add(model, x, y, z, yaw, pitch, roll, tint, a = 0, b = 0, c = 0, d = 0, spin = 0) {
    const L = this.lib[model].lods.length, D = Math.hypot(x - this.look.x, z - this.look.z); if (D > this.D && !/Heli|otor|Boat|boat/.test(model)) return; const B = this.batch(model, L > 1 && D > (this.lodA || 60) ? 1 : 0); if (B.n >= B.max) return;
    _q.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ')); if (spin) _q.multiply(_q2.setFromAxisAngle(_x.set(1, 0, 0), spin)); B.im.setMatrixAt(B.n, _m.compose(_p.set(x, y, z), _q, _s.setScalar(1))); this.put(B, tint, a, b, c, d);
  }
  matrix(model, m, tint, a = 0, b = 0, c = 0, d = 0) { const B = this.batch(model, 0); if (B.n >= B.max) return; B.im.setMatrixAt(B.n, m); this.put(B, tint, a, b, c, d); }
  put(B, tint, a, b, c, d) { const T = B.t.array, S = B.s.array, i = B.n++; T[i * 3] = tint ? tint[0] : 1; T[i * 3 + 1] = tint ? tint[1] : 1; T[i * 3 + 2] = tint ? tint[2] : 1; S[i * 4] = a; S[i * 4 + 1] = b; S[i * 4 + 2] = c; S[i * 4 + 3] = d; }
  end() { for (const k in this.B) { const b = this.B[k]; b.im.count = b.n; b.im.visible = b.n > 0; if (b.n) b.im.instanceMatrix.needsUpdate = b.t.needsUpdate = b.s.needsUpdate = true; } this.dm.count = this.dn; this.dm.visible = this.dn > 0; if (this.dn) this.dm.instanceMatrix.needsUpdate = this.dc.needsUpdate = true; this.fm.geometry.instanceCount = this.fn; this.fm.visible = this.fn > 0; if (this.fn) this.fp.needsUpdate = this.fc.needsUpdate = true; }
  /* ground decals: rgb adds light, alpha darkens. One draw call */
  decals() {
    const n = 220, g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); this.dc = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.dc.usage = THREE.DynamicDrawUsage; g.setAttribute('k', this.dc);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -14, polygonOffsetUnits: -420, vertexShader: 'attribute vec4 k;varying vec2 u;varying vec4 c;void main(){u=uv*2.-1.;c=k;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;varying vec4 c;void main(){vec2 q=max(abs(u)-.45,0.)/.55;float a; if(c.a<-.5){ float f=u.y*.5+.5,w=mix(.16,.95,pow(f,.8)); a=smoothstep(1.,.15,abs(u.x)/w)*smoothstep(0.,.10,f)*pow(1.-f,1.15)*1.35; a+=.35*smoothstep(1.,.0,length((u-vec2(0.,-.35))/vec2(.55,.45))); } else a=c.a>0.?1.-smoothstep(0.,1.,length(q)):pow(max(1.-length(u),0.),1.6);gl_FragColor=vec4(c.rgb*a,max(c.a,0.)*a);}' });
    this.dm = new THREE.InstancedMesh(g, m, n); this.dm.frustumCulled = false; this.dm.renderOrder = 1; this.dmax = n; this.scene.add(this.dm); this.dn = 0;
    // lamp glow: camera-facing additive sprites, one draw call. They stand in for bloom, which would cost a full-screen pass
    const f = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), N = 160; f.index = q.index; f.setAttribute('position', q.attributes.position); this.fp = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.fc = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); this.fp.usage = this.fc.usage = THREE.DynamicDrawUsage; f.setAttribute('p', this.fp); f.setAttribute('k', this.fc);
    this.fm = new THREE.Mesh(f, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec4 p;attribute vec3 k;varying vec2 u;varying vec3 c;void main(){u=position.xy*2.;c=k;vec4 v=viewMatrix*vec4(p.xyz,1.);v.xy+=position.xy*p.w;v.xyz*=1.-.9/length(v.xyz);gl_Position=projectionMatrix*v;}', fragmentShader: 'varying vec2 u;varying vec3 c;void main(){float r=max(1.-length(u),0.);gl_FragColor=vec4(c*(r*r*.55+pow(r,6.)*1.3),1.);}' })); this.fm.frustumCulled = false; this.fm.renderOrder = 4; this.fmax = N; this.fn = 0; this.scene.add(this.fm);
  }
  flare(x, y, z, s, r, g, b) { if (this.fn >= this.fmax) return; this.fp.array.set([x, y, z, s], this.fn * 4); this.fc.array.set([r, g, b], this.fn * 3); this.fn++; }
  beam(x, z, yaw, hx, hz, r, g, b) { this.decal(x, z, yaw, hx, hz, r, g, b, -1); }
  decal(x, z, yaw, hx, hz, r, g, b, a, y) { if (this.dn >= this.dmax) return; const w = this.w, e = 1.6, h = y ?? w.height(x, z); _y.set(w.height(x - e, z) - w.height(x + e, z), 2 * e, w.height(x, z - e) - w.height(x, z + e)).normalize(); _z.set(Math.sin(yaw), 0, Math.cos(yaw)); _x.crossVectors(_y, _z).normalize(); _z.crossVectors(_x, _y); _m.makeBasis(_x.multiplyScalar(hx), _y, _z.multiplyScalar(hz)).setPosition(x, h + 0.05, z); this.dm.setMatrixAt(this.dn, _m); this.dc.array.set([r, g, b, a], this.dn * 4); this.dn++; }
  shadow(x, z, yaw, hw, hl, lift = 0) { this.decal(x, z, yaw, hw * 1.35, hl * 1.18, 0, 0, 0, 0.45 * Math.max(0, 1 - lift / 2.5)); }
}
const _q2 = new THREE.Quaternion();
