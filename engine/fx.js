// Grass that flattens, wheel tracks, wake, dust and seagulls. Same behaviour as the beach prototype, now endless over the whole map.
import * as THREE from 'three';
import { NOISE_GLSL, rng, noise, smooth, clamp } from './util.js';
import { FloraField } from './flora.js';
import { RutField } from './ruts.js';
import { Grit } from './grit.js';
const TN = 1100, DN = 700, heavy = t => (t > 5.5 && t < 8.5) || t > 10.5;
const _v = new THREE.Vector3();
export class Fx {
  constructor(w, scene, U, camera) { Object.assign(this, { w, scene, U, camera, run: { value: 0 }, dustK: 1 }); this.flora = new FloraField(w, scene, U); this.ruts = new RutField(1536); this.trackInit(); this.dustInit(); }
  inView(x, z, pad = 1.12) { _v.set(x, this.w.height(x, z), z).project(this.camera); return Math.abs(_v.x) < pad && Math.abs(_v.y) < pad + 0.06 && _v.z < 1; }
  /* ---------- ground cover that bends and recovers: see flora.js ---------- */
  fillGrass(frustum, look, far, dist) { this.flora.fill(frustum, look, far, dist); }
  press(x, z, vx, vz, r) { this.flora.trail.stamp(x, z, vx, vz, r, this.U.time.value); }
  // the way of a whole car through plants. The violet car is remembered also where no map exists yet: its trail is there when the player arrives
  sweep(c, x, z, keep) { const T = this.flora.trail, now = this.U.time.value, p = c.sw; if (!p || Math.hypot(p[0] - x, p[1] - z) > 6) { c.sw = [x, z]; return; } const L = Math.hypot(x - p[0], z - p[1]); if (L < 0.18) return; const slide = c.speed > 3 ? Math.min(1, Math.abs(c.slip || 0) / c.speed) * (c.hl || 2.4) * 0.55 : 0, a = [p[0], p[1], x, z, (c.hw || 0.97), now, keep ? 1.33 : 1, slide]; if (T.inside(x, z)) T.sweep(...a); else if (keep) { const M = this.memo ||= []; M.push(a); if (M.length > 1500) M.shift(); } c.sw = [x, z]; }
  recover(car, look) { const f = this.flora; f.eye.value.set(look.x, look.z); f.trail.follow(car.x, car.z, this.U.time.value); this.ruts.follow(car.x, car.z); const M = this.memo; if (M?.length) { const now = this.U.time.value; this.memo = M.filter(a => { if (now - a[5] > 55) return false; if (!f.trail.inside(a[2], a[3])) return true; f.trail.sweep(...a); return false; }); } }
  /* ---------- tracks and wake ---------- */
  ribbon(n, mat, order) {
    const g = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(new Float32Array(n * 6), 3), a = new THREE.BufferAttribute(new Float32Array(n * 8), 4), s = new THREE.BufferAttribute(new Float32Array(n * 4), 2), idx = []; for (const q of [p, a, s]) q.usage = THREE.DynamicDrawUsage; g.setAttribute('position', p); g.setAttribute('a', a); g.setAttribute('s', s);
    for (let i = 0; i < n; i++) { const k = (i + 1) % n; idx.push(i * 2, i * 2 + 1, k * 2, i * 2 + 1, k * 2 + 1, k * 2); } g.setIndex(idx); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = order; this.scene.add(m); return { p, a, s, n, i: 0, x: 0, z: 0, on: false };
  }
  trackInit() {
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -190, uniforms: { run: this.run, t: this.U.time }, vertexShader: 'attribute vec4 a;varying vec4 v;void main(){v=a;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec4 v;uniform float run,t;void main(){float e=abs(v.x),f=v.z*(v.w>.5&&v.w<1.5?1.-smoothstep(520.,600.,run-v.y):clamp(1.02-(t-v.y)/45.,0.,1.));float mid=1.-smoothstep(.45,.7,e),rim=smoothstep(.5,.75,e)*(1.-smoothstep(.8,1.,e)); vec3 c=mix(vec3(.27,.15,.06),vec3(1.,.78,.46),step(mid,rim)); float al=(mid*.52+rim*.36)*f; if(v.w>1.5){ float g=1.-smoothstep(.30,.62,e),ri=smoothstep(.55,.74,e)*(1.-smoothstep(.80,1.,e)),lit=.5+.5*sign(v.x)*.8; c=mix(vec3(.30,.20,.11),mix(vec3(.62,.47,.29),vec3(1.05,.90,.64),lit),step(g,ri)); al=max(g*.62,ri*.62)*f; } else if(v.w>.5){c=vec3(.018);al=(1.-smoothstep(.6,.95,e))*.62*f;} if(al<.01)discard; gl_FragColor=vec4(c,al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.tracks = [0, 1, 2, 3].map(() => this.ribbon(TN, mat, 0)); this.tracks2 = [0, 1].map(() => this.ribbon(420, mat, 0)); const U = this.U;
    const wm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: U.time, lev: U.sea, uNz: U.nz }, vertexShader: 'attribute vec4 a;attribute vec2 s;varying vec3 v;varying vec2 w;varying float g;uniform float t,lev;void main(){v=a.xyz;g=t-a.y;vec3 q=position;q.xz-=s*a.x*(1.05+min(g*.5,2.6));q.y=lev+.03;w=q.xz;gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}',
      fragmentShader: `varying vec3 v;varying vec2 w;varying float g;uniform float t;${NOISE_GLSL}void main(){float e=abs(v.x),n=texture2D(uNz,w*.075+vec2(t*.008,0.)).g*.6+texture2D(uNz,w.yx*.21).g*.4,old=smoothstep(0.,40.,g);float edge=smoothstep(.45,.85,e)*(1.-smoothstep(.88,1.,e)),core=(1.-smoothstep(.2,.9,e))*(1.-smoothstep(0.,9.,g));float cv=max(edge*.80,core*.92)*(1.-old*.75)*v.z;float f=smoothstep(1.02-cv,1.20-cv,n)*(1.-smoothstep(30.,46.,g));if(f<.01)discard;gl_FragColor=vec4(vec3(.97,.95,.88),f*.85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }); this.wake = this.ribbon(420, wm, 2); this.wakes = [0, 1, 2, 3, 4, 5, 6, 7].map(() => this.ribbon(130, wm, 2));
  }
  lay(T, x, z, w, st, born, gap, y, kind = 0) {
    const dx = x - T.x, dz = z - T.z, D = Math.hypot(dx, dz); if (D < gap) return; if (D > 6) T.on = false; if (st <= 0 && !T.on) { T.x = x; T.z = z; return; }
    const H = (a, b) => y ?? this.w.height(a, b) + 0.10, nx = -dz / D, nz = dx / D, i = T.i, k = (i + 1) % T.n, f = T.on ? st : 0; T.p.array.set([x + nx * w, H(x + nx * w, z + nz * w), z + nz * w, x - nx * w, H(x - nx * w, z - nz * w), z - nz * w], i * 6); T.a.array.set([-1, born, f, kind, 1, born, f, kind], i * 8); T.s.array.set([nx, nz, nx, nz], i * 4);
    T.a.array[k * 8 + 2] = T.a.array[k * 8 + 6] = 0; for (let c = 0; c < 2; c++) T.p.array.set([x, H(x, z), z], k * 6 + c * 3); for (const j of [i, k]) { T.p.addUpdateRange(j * 6, 6); T.a.addUpdateRange(j * 8, 8); T.s.addUpdateRange(j * 4, 4); } T.p.needsUpdate = T.a.needsUpdate = T.s.needsUpdate = true; T.i = k; T.x = x; T.z = z; T.on = st > 0;
  }
  cut() { for (const t of [...this.tracks, this.wake]) t.on = false; }
  clear() { this.memo = []; for (const t of [...this.tracks, ...this.tracks2, this.wake, ...this.wakes]) { t.a.array.fill(0); t.a.clearUpdateRanges(); t.a.needsUpdate = true; t.on = false; } this.flora.trail.clear(); this.ruts.clear(); }
  /* ---------- dust, spray, leaves, tyre smoke ---------- */
  dustInit() {
    this.dust = Array.from({ length: DN }, () => ({ life: 0 })); this.di = 0; const g = this.dg = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); this.dP = new THREE.InstancedBufferAttribute(new Float32Array(DN * 4), 4); this.dD = new THREE.InstancedBufferAttribute(new Float32Array(DN * 3), 3); this.dP.usage = this.dD.usage = THREE.DynamicDrawUsage; g.setAttribute('p', this.dP); g.setAttribute('d', this.dD);
    const n = 96, R = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, r = Math.hypot(u, v), f = noise(u * 2.6 + 9, v * 2.6 + 5) * 0.55 + noise(u * 6 + 3, v * 6) * 0.3 + noise(u * 13, v * 13 + 8) * 0.15, a = clamp((1 - r) * 1.7 * (0.35 + f * 1.1) - 0.08, 0, 1) * smooth(1, 0.72, r), k = (y * n + x) * 4; R[k] = R[k + 1] = R[k + 2] = a * 255; R[k + 3] = 255; }
    const t = new THREE.DataTexture(R, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.grit = new Grit(this.scene, this.U, t);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { m: { value: t } }, vertexShader: `attribute vec4 p;attribute vec3 d;varying vec2 q;varying vec2 L;varying float al,ty;void main(){q=uv;al=d.x;ty=d.z;float c=cos(d.y),s=sin(d.y);vec2 o=mat2(c,s,-s,c)*position.xy*p.w;vec3 sv=(viewMatrix*vec4(-.66,.50,-.44,0.)).xyz;L=mat2(c,-s,s,c)*normalize(sv.xy);vec4 v=viewMatrix*vec4(p.xyz,1.);v.xy+=o;v.xyz*=1.-min(p.w*.9,4.)/length(v.xyz);gl_Position=projectionMatrix*v;}`,
      fragmentShader: `varying vec2 q;varying vec2 L;varying float al,ty;uniform sampler2D m;void main(){float a=texture2D(m,q).r; if((ty>5.5&&ty<8.5)||ty>10.5){ vec2 z=abs(q-.5)*2.; if((ty>6.5&&ty<7.5)||(ty>10.5&&ty<11.5))z.x*=3.2; if(max(z.x,z.y)+.4*z.x>1.)discard; vec3 b=ty>11.5?vec3(.92,.90,.84)*(.7+.4*q.y):ty>10.5?mix(vec3(.46,.30,.08),vec3(.95,.72,.30),q.y):ty<6.5?mix(vec3(.20,.13,.07),vec3(.42,.34,.24),q.y):ty<7.5?mix(vec3(.12,.17,.04),vec3(.34,.40,.12),q.y):mix(vec3(.55,.42,.26),vec3(.95,.80,.56),q.y); gl_FragColor=vec4(b,min(1.,al*2.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        return; } if(a*al<.004)discard;float s=clamp(.5+(a-texture2D(m,q+L*.11).r)*1.5,0.,1.);
        vec3 c=ty<.5?mix(vec3(.36,.26,.15),vec3(1.08,.90,.64),s):ty<1.5?mix(vec3(.62,.78,.78),vec3(1.2,1.16,1.05),s):ty<2.5?mix(vec3(.16,.18,.05),vec3(.52,.50,.18),s):ty<3.5?mix(vec3(.50,.49,.48),vec3(1.05,1.0,.94),s):ty<4.5?mix(vec3(.10),vec3(.34),s):ty<5.5?mix(vec3(.16,.0,.40),vec3(1.35,.22,2.3),s):ty<9.5?mix(vec3(.13,.07,.035),vec3(.46,.29,.17),s):mix(vec3(.42,.30,.11),vec3(1.05,.80,.40),s); // 9 brown soil, 10 wheat chaff
         gl_FragColor=vec4(c,a*al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); m.frustumCulled = false; m.renderOrder = 3; this.scene.add(m);
  }
  puff(x, y, z, vx, vy, vz, s0, s1, life, al, type) { const j_ = 0.62 + Math.random() * 0.8, v_ = 0.75 + Math.random() * 0.55; s0 *= j_; s1 *= j_; vx *= v_; vy *= v_; vz *= v_; life *= 0.8 + Math.random() * 0.45; /* no two grains or drops are alike */  Object.assign(this.dust[this.di], { x, y, z, vx, vy, vz, s0, s1, life, max: life, al, type, r: Math.random() * 6.283, w: (Math.random() - 0.5) * 0.9 }); this.di = (this.di + 1) % DN; }
  burst(x, y, z, vx, vz, n, type, size) { n = Math.ceil(n * this.dustK); for (let i = 0; i < n; i++) { const j = () => (Math.random() - 0.5) * 5; this.puff(x + j() * 0.2, y + j() * 0.15, z + j() * 0.2, vx + j(), 1 + Math.random() * 2, vz + j(), size * 0.35, size * (1 + Math.random() * 0.6), 0.9 + Math.random() * 0.8, 0.5, type); } }
  stepDust(dt) {
    this.grit.flush();
    let n = 0; for (const p of this.dust) { if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) continue; const k = Math.exp(-(p.type === 1 || heavy(p.type) ? 1.0 : 2.6) * dt); p.vx = p.vx * k + 0.9 * dt; p.vz = p.vz * k + 0.5 * dt; p.vy = p.vy * k - (p.type === 1 ? 9 : p.type === 12 ? 3.2 : heavy(p.type) ? 12 : 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.w * dt; const a = 1 - p.life / p.max, s = p.s0 + (p.s1 - p.s0) * (1 - (1 - a) ** 2), i = n * 4, j = n * 3, A = this.dP.array, D = this.dD.array; A[i] = p.x; A[i + 1] = p.y; A[i + 2] = p.z; A[i + 3] = s; D[j] = p.al * smooth(0, 0.08, a) * (1 - a) ** 1.4; D[j + 1] = p.r; D[j + 2] = p.type; n++; }
    this.dg.instanceCount = n; if (n) { this.dP.clearUpdateRanges(); this.dD.clearUpdateRanges(); this.dP.addUpdateRange(0, n * 4); this.dD.addUpdateRange(0, n * 3); this.dP.needsUpdate = this.dD.needsUpdate = true; }
  }
  /* ---------- seagulls ---------- */
  gullsInit(geo, homes, birds = []) {
    const R = rng(77), w = this.w; this.gulls = []; for (const [x, z, n] of homes) for (let i = 0; i < n; i++) { const a = R() * 6.283, r = 1 + R() * 4.6, hx = x + Math.cos(a) * r, hz = z + Math.sin(a) * r * 0.7; this.gulls.push({ hx, hz, x: hx, y: w.height(hx, hz) + 0.12, z: hz, vx: 0, vy: 0, vz: 0, yaw: R() * 6.283, st: 'rest', t: R() * 9, ph: R() * 6.283, r: 9 + R() * 9, alt: 6.5 + R() * 5, w: (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.25), s: 0.95 + R() * 0.25 }); }
    for (let i = 0; i < 3; i++) this.gulls.push({ x: 0, y: 30, z: 0, hx: 0, hz: 0, vx: 0, vy: 0, vz: 0, yaw: 0, st: 'soar', t: 0, ph: i * 1.7, r: 18 + i * 5, alt: 13 + i * 1.4, w: i % 2 ? 0.28 : -0.24, s: 1.1 });
    for (const [x, z, n] of birds) for (let i = 0; i < n; i++) this.gulls.push({ hx: x, hz: z, x, y: w.height(x, z) + 16, z, vx: 0, vy: 0, vz: 0, yaw: 0, st: 'fly', t: 1e9, ph: R() * 6.283, r: 9 + R() * 16, alt: 13 + R() * 6, w: (0.55 + R() * 0.3), s: 0.42, bird: true });
    const n = 90, g = geo.clone(); this.wing = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); this.wing.usage = THREE.DynamicDrawUsage; g.setAttribute('wing', this.wing); const c = g.attributes.aC, col = new Float32Array(c.count * 3); for (let i = 0; i < c.count * 3; i++) col[i] = c.array[Math.floor(i / 3) * 4 + i % 3] / 127.5; g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 wing;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{float q=max(0.,abs(transformed.x)-.08);transformed.y+=q*wing.x*(1.+q*.35);transformed.x*=mix(1.,.30,wing.y);transformed.z+=q*wing.y*.55;}'); };
    const im = this.gullIM = new THREE.InstancedMesh(g, m, n); im.frustumCulled = false; im.castShadow = true; this.scene.add(im);
  }
  stepGulls(dt, c, look) {
    if (!this.gulls) return; const T = this.U.time.value, w = this.w; let n = 0; const M = this._m ||= new THREE.Matrix4(), Q = this._q ||= new THREE.Quaternion(), E = this._e ||= new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3();
    this.gulls.forEach((g, i) => {
      if (g.st !== 'soar' && (g.hx - look.x) ** 2 + (g.hz - look.z) ** 2 > 26000 && (g.x - look.x) ** 2 + (g.z - look.z) ** 2 > 26000) return; const near = (g.x - c.x) ** 2 + (g.z - c.z) ** 2; let flap = 0, fold = 1; g.t -= dt;
      if (g.st === 'rest') { g.y = Math.max(w.height(g.x, g.z), w.sea - 0.05) + 0.12; if (g.t < 0) { g.yaw += (Math.random() - 0.5) * 1.6; g.t = 1.5 + Math.random() * 6; } if (near < 260 && c.speed > 3) { g.st = 'fly'; g.t = 8 + Math.random() * 6; const a = Math.atan2(g.z - c.z, g.x - c.x) + (Math.random() - 0.5); g.vx = Math.cos(a) * 6; g.vz = Math.sin(a) * 6; g.vy = 4.8; g.ph = a; } }
      else { let tx, ty, tz, sp = 10; fold = 0; const away = (g.hx - c.x) ** 2 + (g.hz - c.z) ** 2 > 900, gy = w.height(g.hx, g.hz); if (g.st === 'fly' && g.t < 0 && away) g.st = 'land'; if (g.st === 'land') { const D = Math.hypot(g.hx - g.x, g.hz - g.z), h = gy + 0.12; tx = g.hx; tz = g.hz; ty = h + Math.min(8, D * 0.35); sp = clamp(D * 0.9, 1.2, 9); if (D < 0.7 && g.y < h + 0.8) Object.assign(g, { st: 'rest', x: g.hx, z: g.hz, t: 2 }); else if (!away) { g.st = 'fly'; g.t = 5; } } else { g.ph += g.w * dt; const so = g.st === 'soar', cx = so ? look.x : g.hx, cz = so ? look.z - 12 : g.hz; tx = cx + Math.cos(g.ph) * g.r; tz = cz + Math.sin(g.ph) * g.r; ty = g.alt + (so ? look.y : gy); if (so) sp = 14 + c.speed; }
        const dx = tx - g.x, dy = ty - g.y, dz = tz - g.z, D = Math.hypot(dx, dy, dz) || 1, k = Math.min(1, dt * 1.9), v = Math.min(sp, D * 1.6); if (D > 250) { g.x = tx; g.y = ty; g.z = tz; } g.vx += (dx / D * v - g.vx) * k; g.vy += (dy / D * v - g.vy) * k; g.vz += (dz / D * v - g.vz) * k; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt; if (Math.hypot(g.vx, g.vz) > 0.5) { const a = Math.atan2(-g.vx, -g.vz); g.yaw += Math.atan2(Math.sin(a - g.yaw), Math.cos(a - g.yaw)) * Math.min(1, dt * 5); } const effort = clamp(0.35 + g.vy * 0.25 + (g.st === 'soar' ? -0.28 : 0.2), 0.05, 1); flap = Math.sin(T * (9 + (i % 5)) + i) * (0.12 + 0.62 * effort) + 0.12; }
      if (n < 90) { this.wing.array[n * 2] = flap; this.wing.array[n * 2 + 1] = fold; this.gullIM.setMatrixAt(n++, M.compose(P.set(g.x, g.y, g.z), Q.setFromEuler(E.set(clamp(g.vy * 0.05, -0.4, 0.4) * (1 - fold), g.yaw, 0, 'YXZ')), S.setScalar(g.s))); }
    }); this.gullIM.count = n; this.gullIM.instanceMatrix.needsUpdate = this.wing.needsUpdate = true;
  }
}
