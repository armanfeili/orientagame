// Chase camera: near and narrow when slow, farther and wider (31 to 39 degrees) when fast. It looks ahead in a drift. Buildings and trees stay solid; only behind houses and hills the camera rises a little.
import * as THREE from 'three';
import { smooth, clamp } from './util.js';
const _w = new THREE.Vector3();
// Only houses and hills make the camera rise (v0.16.1), slowly and at most 13 degrees and 10 m. Trees, palms, lamps, signs and walls never move it.
// Five parallel rays (centre and 1.6 m around it) run from the car's roof to the place where the camera would stand without any obstacle.
export const OCC = { rays: 5, radius: 1.6, roof: 1.35, maxDeg: 13, maxHeight: 10, rise: 1.9, back: 2.2, hold: 0.60, tall: 3.4 };
export class SmoothCameraOcclusionController {
  constructor(w, props) { Object.assign(this, { w, props, s: 0, lift: 0, wait: 0, hits: 0, kind: '', jump: false }); }
  // the angle (over the horizon) that clears the obstacles, and how near the first one is
  probe(c, X, Y, Z) {
    const w = this.w, x0 = c.x, y0 = c.y + OCC.roof, z0 = c.z, dx = X - x0, dy = Y - y0, dz = Z - z0, R = OCC.radius; let near = 1e9, ang = 0, kind = '', n = 0; const reach = 34, L = Math.hypot(dx, dz) || 1;
    for (let q = 0; q < OCC.rays; q++) {
      const ox = q === 1 ? -R : q === 2 ? R : 0, oy = q === 3 ? R * 0.6 : 0, oz = q === 4 ? -R : 0, ax = x0 + ox, ay = y0 + oy, az = z0 + oz; let hit = 1e9;
      for (let s = 2; s < reach; s += q ? 4 : 2.2) { const x = ax + dx / L * s, z = az + dz / L * s, y = ay + dy / L * s; const g = w.height(x, z); if (g > y) { if (s < hit) { hit = s; kind = 'hill'; } ang = Math.max(ang, Math.atan2(g + 1 - y0, s)); }
        w.boxGrid.near(x, z, 0.01, o => { if (o.top < y || o.top - (o.gy ??= w.height(o.x, o.z)) < OCC.tall) return; const px = x - o.x, pz = z - o.z; if (Math.abs(px * o.c - pz * o.s) < o.hx && Math.abs(px * o.s + pz * o.c) < o.hz) { if (s < hit) { hit = s; kind = 'building'; } ang = Math.max(ang, Math.atan2(o.top + 0.5 - y0, s)); } }); }
      if (!q) for (let s = 36; s < L * 0.9; s += 8) { const g = w.height(ax + dx / L * s, az + dz / L * s); if (g > ay + dy / L * s) { hit = Math.min(hit, s); kind = 'hill'; ang = Math.max(ang, Math.atan2(g + 1 - y0, s)); } }
      if (hit < 1e8) n++; near = Math.min(near, hit);
    }
    this.hits = n; this.kind = n ? kind : ''; return { near, ang, n };
  }
  step(dt, cam, c, X, Y, Z, base, D, on) {
    const M = OCC.maxDeg * Math.PI / 180, P = this.probe(c, X, Y, Z); let goal = 0; if (P.n) { const sev = 0.55 + 0.45 * clamp(1 - P.near / 24, 0, 1), need = clamp((P.ang - base) / M, 0, 1), x = Math.min(1, Math.max(sev, need) * (P.n === 1 ? 0.8 : 1)); goal = 0.5 - Math.sin(Math.asin(1 - 2 * x) / 3); this.wait = OCC.hold; } else if ((this.wait -= dt) > 0) goal = this.s;
    if (this.jump) { this.s = goal; this.jump = false; } const tau = goal > this.s ? OCC.rise : OCC.back; this.v = this.v || 0; const k = 1.45 / tau, e = this.s - goal, h = Math.min(dt, 0.05), a = (this.v + k * e) * h, q = Math.exp(-k * h); this.v = (this.v - k * a) * q; this.s = clamp(goal + (e + a) * q, 0, 1); /* critically damped: starts and stops softly, never swings */
    const u = this.s * this.s * (3 - 2 * this.s); this.lift = Math.min(M * u, Math.asin(Math.min(1, Math.sin(base) + OCC.maxHeight / D)) - base); return P.n > 0 && P.ang > base + this.lift + 0.06;
  }
}
// 34 m when slow, 65 m at top speed (92 m up to v0.16), and 2 m more for every star of the police, so that a big pursuit stays in the picture
const VIEW = { near: 34, far: 65, star: 2, speed: [4, 38], pitch: [0.66, 0.75], overview: null };
export class ChaseCam {
  constructor(w, cam, calm, props) { this.occ = new SmoothCameraOcclusionController(w, props); Object.assign(this, { w, cam, calm, look: new THREE.Vector3(), dist: 60, fly: 1, lift: 0, arrive: 0, target: new THREE.Vector3(), far: true, fov: 32, kx: 0, kz: 0, kvx: 0, kvz: 0, tilt: 0, kt: 0, lead: 0, surge: 0, back: 0, bank: 0, ky: 0, kvy: 0, wasAir: false, vy0: 0 }); }
  snap(c) { this.look.set(c.x, c.y, c.z); this.lead = this.surge = this.back = this.bank = this.ky = this.kvy = 0; this.wasAir = false; this.occ.jump = true; }
  // a hit pushes the picture once in the direction of the blow and tilts it by up to one and a half degrees
  kick(nx, nz, k) { if (this.calm) return; this.kvx += nx * 26 * k; this.kvz += nz * 26 * k; this.kt += (nx || (Math.random() - 0.5)) * 0.30 * k; }
  step(dt, c, playing, t, focus) {
    VIEW.overview ??= this.w.M.camera.overview; const w = this.w, C = VIEW, L = this.look, cam = this.cam, a = cam.aspect, sp = this.sp = (this.sp ?? 0) + (smooth(C.speed[0], C.speed[1], c.speed) - (this.sp ?? 0)) * (1 - Math.exp(-3.5 * dt)), k = 1 - Math.exp(-3.4 * dt), lead = 0.40 + 0.22 * sp; this.arrive += ((focus || 0) * (1 - sp) - this.arrive) * (1 - Math.exp(-1.6 * dt)); const ar = this.arrive;
    // drift look-ahead: where the nose points, not only where the car slides
    this.lead += (clamp(Math.abs(c.slip) / 9, 0, 1) * Math.min(9, c.speed * 0.30) - this.lead) * (1 - Math.exp(-2.6 * dt)); const nx = -Math.sin(c.yaw) * this.lead, nz = -Math.cos(c.yaw) * this.lead;
    // the picture answers to what the car does: it falls back a little under power, closes up under braking, looks backwards in reverse, leans into a drift by less than one degree, and dips once on landing
    const feel = this.calm ? 0.35 : 1, fwd = -Math.sin(c.yaw) * c.vx - Math.cos(c.yaw) * c.vz; this.surge += (clamp((c.push || 0) / 9, -1.2, 1) * smooth(1, 7, c.speed) - this.surge) * (1 - Math.exp(-3.2 * dt)); this.back += ((fwd < -0.8 && !c.air ? 1 : 0) - this.back) * (1 - Math.exp(-2.2 * dt)); this.bank += ((c.air ? 0 : clamp((c.slip || 0) / 11, -1, 1)) * 0.013 * feel - this.bank) * (1 - Math.exp(-3 * dt));
    if (this.wasAir && !c.air) this.kvy -= clamp(-this.vy0 - 1.5, 0, 9) * 0.85 * feel; this.wasAir = !!c.air; this.vy0 = c.vy || 0;
    L.x += (c.x + clamp(c.vx * lead, -24, 24) + nx - L.x) * k; L.z += (c.z + clamp(c.vz * lead, -17, 17) + nz * 0.8 - 13 * ar - L.z) * k; { const e = c.y - L.y; L.y += e * (1 - Math.exp(-(1.5 + 2.4 * smooth(0.3, 2.2, Math.abs(e))) * dt)); } // small waves of the ground (dunes, ruts) are smoothed out, big climbs are followed at once
    this.stars = (this.stars || 0) + ((this.level || 0) - (this.stars || 0)) * (1 - Math.exp(-0.7 * dt)); this.dist += ((C.near + C.star * this.stars + (C.far - C.near) * sp) * Math.max(1, 1.45 / Math.max(0.5, a)) + 14 * ar + 2.2 * this.surge * feel + 3 * this.back + clamp(c.y - w.height(c.x, c.z), 0, 6) * 1.5 - this.dist) * (1 - Math.exp(-1.2 * dt)); if (playing) this.fly = this.calm ? 0 : Math.max(0, this.fly - dt / 2.6);
    this.fov += (31 + 7.5 * sp + (c.nitro > 0 ? 2.6 : 0) + 0.9 * this.surge * feel - this.fov) * (1 - Math.exp(-1.8 * dt)); const base = C.pitch[0] + (C.pitch[1] - C.pitch[0]) * sp, f = smooth(0, 1, this.fly), D = this.dist;
    // whatever stands between the camera and the car, the camera climbs a soft slope over it. Nothing is ever made transparent
    const need_ = this.occ.step(dt, this, c, L.x, L.y + Math.sin(base) * D, L.z + Math.cos(base) * D, base, D, playing); this.lift = this.occ.lift; this.hidden = need_; const pitch = base + this.lift; this.base = base;
    const kd = Math.min(dt, 0.03); this.kvx += (-190 * this.kx - 17 * this.kvx) * kd; this.kvz += (-190 * this.kz - 17 * this.kvz) * kd; this.kx += this.kvx * kd; this.kz += this.kvz * kd; this.kvy += (-120 * this.ky - 19 * this.kvy) * kd; this.ky = clamp(this.ky + this.kvy * kd, -0.7, 0.3); this.kt += (-170 * this.tilt - 15 * this.kt) * kd; this.tilt = clamp(this.tilt + this.kt * kd, -0.026, 0.026);
    c.shake = Math.max(0, c.shake - dt * 1.8); const s = this.calm ? 0 : c.shake * c.shake * 0.5; cam.position.set(L.x + Math.sin(t * 41) * s + this.kx, L.y + Math.sin(pitch) * D + Math.sin(t * 47) * s + this.ky, L.z + Math.cos(pitch) * D + this.kz); const v = this.target.copy(L);
    if (f > 0) { const o = C.overview, q = Math.sin(t * 0.05) * 0.1, R = o.dist * Math.max(1, 1.55 / a); cam.position.lerp(_w.set(o.x + Math.sin(q) * Math.cos(o.pitch) * R, Math.sin(o.pitch) * R, o.z + Math.cos(q) * Math.cos(o.pitch) * R), f); v.lerp(_w.set(o.x, 0, o.z), f); }
    this.pitch = pitch; this.far = f > 0.13; cam.fov = this.fov + (32 - this.fov) * f; cam.lookAt(v); { const r = this.tilt + this.bank * (1 - f); if (r) cam.rotateZ(r); } cam.near = f > 0.05 ? 20 : 8; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
}
