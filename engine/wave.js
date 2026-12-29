// The virus wave of the violet car: a ring of light that runs over ground, houses and trees (worked out in every shader, see LIGHTS in materials.js),
// a low curtain of energy that follows the ground, and sparks. Low and thin on purpose, so the road stays readable.
import * as THREE from 'three';
import { smooth } from './util.js';
const N = 96, R = 85;
export class Wave {
  constructor(g, scene) {
    this.g = g; const G = new THREE.BufferGeometry(), p = this.p = new THREE.BufferAttribute(new Float32Array((N + 1) * 2 * 3), 3), u = new Float32Array((N + 1) * 2 * 2), I = []; p.usage = THREE.DynamicDrawUsage; for (let i = 0; i <= N; i++) { u.set([i / N, 0, i / N, 1], i * 4); if (i < N) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); } G.setAttribute('position', p); G.setAttribute('q', new THREE.BufferAttribute(u, 2)); G.setIndex(I);
    this.u = { t: g.U.time, k: { value: 0 }, r: { value: 1 } }; this.m = new THREE.Mesh(G, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.u, vertexShader: 'attribute vec2 q;varying vec2 v;void main(){v=q;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform float t,k,r;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*4375.5);}
        void main(){ float n=floor(r*3.2),c=floor(v.x*n),y=v.y; float bar=h(vec2(c,floor(t*14.))),bit=step(.42,h(vec2(c,floor(y*7.)+floor(t*9.)*3.))); float up=pow(max(0.,1.-y),1.6); float a=up*(.30+.70*bit*step(y,.25+bar*.75)); a+=smoothstep(.10,.0,y)*1.2; gl_FragColor=vec4(mix(vec3(.55,.10,1.5),vec3(1.5,.35,1.9),up)*a*k,1.); }` })); this.m.frustumCulled = false; this.m.renderOrder = 5; this.m.visible = false; scene.add(this.m);
  }
  // light: slot 4 of the shared light list
  step(dt, far) {
    const g = this.g, W = g.villain.on || g.villain.wave ? g.villain.wave : null, L = g.U.lp.value[4], C = g.U.lc.value[4]; if (g.glitch > 0) g.glitch = Math.max(0, g.glitch - dt * 2.6); if (!W || far) { this.m.visible = false; C.set(0, 0, 0); return; }
    const w = g.world, r = W.r, k = Math.max(0, 1 - r / (R + 12)), P = this.p.array, s = 2.3 * (0.5 + 0.5 * k); L.set(W.x, r, W.z, k); C.set(2.6 * k, 0.22 * k, 7.6 * k);
    for (let i = 0; i <= N; i++) { const a = i / N * 6.28318, x = W.x + Math.cos(a) * r, z = W.z + Math.sin(a) * r, y = Math.max(w.height(x, z), w.sea); P[i * 6] = P[i * 6 + 3] = x; P[i * 6 + 2] = P[i * 6 + 5] = z; P[i * 6 + 1] = y; P[i * 6 + 4] = y + s; } this.p.needsUpdate = true; this.u.k.value = 0.75 * k; this.u.r.value = r; this.m.visible = k > 0.01;
    // it passes over the player: the picture stutters for a moment
    const c = g.car, D = Math.hypot(c.x - W.x, c.z - W.z); if (!W.me && r > D) { W.me = true; if (!g.calm) g.glitch = 0.55 * smooth(R, 10, D) + 0.2; }
  }
  start() { const g = this.g, c = g.villain.car, F = g.fx, n = Math.ceil(26 * F.dustK); for (let i = 0; i < n; i++) { const a = i / n * 6.283; F.puff(c.x + Math.cos(a) * 2, c.y + 0.5, c.z + Math.sin(a) * 2, Math.cos(a) * 17, 0.8 + Math.random() * 1.6, Math.sin(a) * 17, 0.5, 1.5, 0.8, 0.8, 5); } }
}
