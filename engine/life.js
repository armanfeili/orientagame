// Things that make the town feel alive and are not vehicles on the road: boats under way, fountain, flags on the signals, mission rings.
import * as THREE from 'three';
import { Water } from './water.js';
import { PAINTS } from './props.js';
import { clamp, wrap } from './util.js';
export class Life {
  constructor(g, scene) {
    this.g = g; this.boats = (g.M.boats || []).map((b, i) => { const P = b.path.map(p => new THREE.Vector3(p[0], 0, p[1])), C = new THREE.CatmullRomCurve3(P, true, 'centripetal'); return { ...b, C, L: C.getLength(), u: i * 0.23 % 1, x: 0, z: 0, yaw: 0, c: PAINTS[b.tint] }; }); this.fountains = g.M.buildings.filter(b => /Fountain/.test(b.model)); this.lh = g.M.buildings.find(b => /Lighthouse/.test(b.model)); this.f = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: g.U.time, c: { value: new THREE.Color('#ffb03a') } }, vertexShader: 'varying float h;varying float a;void main(){h=position.y;a=atan(position.z,position.x);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying float h;varying float a;uniform float t;uniform vec3 c;void main(){float k=(1.-h)*(1.-h)*.6+smoothstep(.07,.0,h)*.5;k*=.80+.20*sin(a*12.+t*2.6);gl_FragColor=vec4(c*1.3,k);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }), geo = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0); this.ring = g.M.missions.map(q => { const o = new THREE.Mesh(geo, m); o.scale.set(q.r, 3.2, q.r); o.position.set(q.x, g.world.height(q.x, q.z) - 0.1, q.z); o.renderOrder = 2; o.visible = false; scene.add(o); return { o, q }; });
  }
  step(dt, t, look) {
    const g = this.g; this.boats.forEach((b, i) => { b.u = (b.u + b.speed * dt / b.L) % 1; const p = b.C.getPointAt(b.u), d = b.C.getTangentAt(b.u); b.x = p.x; b.z = p.z; b.yaw = Math.atan2(-d.x, -d.z); if (Math.hypot(p.x - look.x, p.z - look.z) < 260) g.fx.lay(g.fx.wakes[i], p.x - d.x * 1.5, p.z - d.z * 1.5, 0, 0.9, t, 1.2, 0); });
    for (const f of this.fountains) if (Math.hypot(f.x - look.x, f.z - look.z) < 90) { this.f += dt * 26 * g.fx.dustK; while (this.f > 1) { this.f--; const a = Math.random() * 6.283, r = 0.5 + Math.random(); g.fx.puff(f.x, f.y + 2.6, f.z, Math.cos(a) * r, 3.4 + Math.random(), Math.sin(a) * r, 0.12, 0.5, 0.95, 0.65, 1); } }
  }
  rings(F, m, t) { for (const { o, q } of this.ring) o.visible = m.mode === 'free' ? !q.context && !m.done.has(q.site) : m.step === 'reach' && m.target === q;
    for (const a of m.step === 'masts' ? m.masts : []) { if (Math.hypot(a.x - F.look.x, a.z - F.look.z) > 160) continue; const y = this.g.world.height(a.x, a.z); F.add('Antenna', a.x, y, a.z, 0.4, 0, 0, null, 0, a.off ? 0 : 1, a.off ? 0 : 0.6, 0); F.shadow(a.x, a.z, 0, 1.4, 1.4); if (!a.off) { const p = 0.5 + 0.5 * Math.sin(t * 6); F.flare(a.x, y + 6.6, a.z, 2.6, 1.2 * p, 0.02, 0.05); F.decal(a.x, a.z, 0, 9, 9, 0.30 * p, 0.0, 0.02, 0); } } }
  draw(F, look, far) {
    const g = this.g; if (far) for (const r of this.ring) r.o.visible = !r.q.context; for (const b of this.boats) { if (!far && Math.hypot(b.x - look.x, b.z - look.z) > 240) continue; const y = Water.swell(b.x, b.z, g.t), k = 0.05; F.add(b.model, b.x, y + 0.08, b.z, b.yaw + Math.PI, Math.sin(g.t * 1.1 + b.L) * k, Math.sin(g.t * 0.8 + b.L) * k, [b.c.r, b.c.g, b.c.b]); }
    // street lamps: a warm pool on the ground under every standing lamp nearby
    const N = g.U.night.value; if (N > 0.2 && !far) { this.lampL ||= g.props.items.filter(o => /Lamp/.test(o.model)); let n = 0; for (const o of this.lampL) { if (o.state || Math.abs(o.x - look.x) > 78 || Math.abs(o.z - look.z) > 62) continue; if (++n > 26) break; F.decal(o.x, o.z, 0, 8, 8, 0.36 * N, 0.25 * N, 0.12 * N, 0); F.flare(o.x, o.y + o.top * 0.93, o.z, 1.7, 0.9 * N, 0.62 * N, 0.3 * N); } }
    if (this.lh && g.U.night.value > 0.5 && !far) { const a = g.t * 0.9; for (let i = 1; i < 6; i++) { const d = i * 17; F.decal(this.lh.x + Math.cos(a) * d, this.lh.z + Math.sin(a) * d, -a + Math.PI / 2, 3 + i * 1.6, 11, 0.4, 0.38, 0.28, 0, 0.3); } }
  }
}
