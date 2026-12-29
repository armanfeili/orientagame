// Four non-violent anti-virus tools. One meter charges all of them: drifting, near misses, time in the air and cleaned relays. One key or button uses the chosen tool.
import { clamp } from './util.js';
export const TOOLS = ['emp', 'nitro', 'shield', 'jam'];
const TIME = { nitro: 3, shield: 5 };
export class Gadgets {
  constructor(g) { this.g = g; const k = g.store.get('tool'); this.i = Math.max(0, TOOLS.indexOf(k)); this.reset(); }
  reset() { this.charge = 0; this.rings = []; this.pulse = 0; if (this.g.car) this.g.car.nitro = this.g.car.shield = 0; }
  get tool() { return TOOLS[this.i]; } get ready() { return this.charge >= 1; }
  next() { this.i = (this.i + 1) % TOOLS.length; this.g.store.set('tool', this.tool); this.g.ui.gadget(); }
  add(v) { const was = this.ready; this.charge = clamp(this.charge + v, 0, 1); if (!was && this.ready) { this.g.sound?.jingle('ready'); this.pulse = 1; } }
  use() {
    const g = this.g, c = g.car; if (!this.ready || g.hold || g.wear.down > 0) return false; this.charge = 0; const U = g.police.units, n = this.tool; g.sound?.tool(n);
    if (n === 'emp') { this.rings.push({ x: c.x, z: c.z, r: 0, R: 20, c: [0.05, 0.75, 1.1] }); for (const u of U) if (Math.hypot(u.car.x - c.x, u.car.z - c.z) < 21) u.disable(3.5); }
    else if (n === 'nitro') c.nitro = TIME.nitro; else if (n === 'shield') c.shield = TIME.shield;
    else { const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw); this.rings.push({ x: c.x - fx * 6, z: c.z - fz * 6, r: 0, R: 42, c: [0.65, 0.25, 1.0], back: [fx, fz] }); for (const u of U) { const a = u.car.x - c.x, b = u.car.z - c.z, D = Math.hypot(a, b); if (D < 45 && (a * fx + b * fz) / (D || 1) < 0.25) u.slip = 1.8; } }
    g.ui.gadget(); return true;
  }
  step(dt) {
    const g = this.g, c = g.car; c.nitro = Math.max(0, (c.nitro || 0) - dt); c.shield = Math.max(0, (c.shield || 0) - dt); this.pulse = Math.max(0, this.pulse - dt); if (c.speed > 9) { if (!c.air && Math.abs(c.slip) > 3.2) this.add(dt * 0.13); if (c.air) this.add(dt * 0.22); }
    // near miss: something fast passed within a hand's breadth and nothing touched
    const L = [...g.traffic.V, ...g.police.units.map(u => u.car)]; for (const v of L) { const D = Math.hypot(v.x - c.x, v.z - c.z), was = v.nmD ?? 99; v.nmT = Math.max(0, (v.nmT || 0) - dt); if (D > was && was < 4.1 && !v.nmT && !v.loose && g.t - (g.lastTouch ?? -9) > 0.6) { const rv = Math.hypot((v.vx || 0) - c.vx, (v.vz || 0) - c.vz); if (rv > 11 && c.speed > 12) { v.nmT = 4; this.add(0.14); g.ui.near(); } } v.nmD = D; }
    if (c.shield > 0) for (const u of g.police.units) { const a = u.car.x - c.x, b = u.car.z - c.z, D = Math.hypot(a, b) || 1; if (D < 4.6) { u.car.vx += a / D * 60 * dt; u.car.vz += b / D * 60 * dt; } }
    for (let i = this.rings.length - 1; i >= 0; i--) { const q = this.rings[i]; q.r += dt * 62; if (q.r > q.R) this.rings.splice(i, 1); }
  }
  draw(F) {
    const g = this.g, c = g.car; for (const q of this.rings) { const k = 1 - q.r / q.R; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283, dx = Math.cos(a), dz = Math.sin(a); if (q.back && dx * q.back[0] + dz * q.back[1] > 0.2) continue; F.decal(q.x + dx * q.r, q.z + dz * q.r, -a + 1.571, 2.8, 2.8, q.c[0] * k, q.c[1] * k, q.c[2] * k, 0); } }
    if (c.nitro > 0) { const bx = Math.sin(c.yaw), bz = Math.cos(c.yaw), cs = Math.cos(c.yaw), sn = Math.sin(c.yaw); for (const s of [-0.58, 0.58]) for (let i = 0; i < 3; i++) F.flare(c.x + s * cs + bx * (2.7 + i * 0.55), c.y + 0.32, c.z - s * sn + bz * (2.7 + i * 0.55), 1.3 - i * 0.32 + Math.random() * 0.3, 0.12, 0.45, 1.3); F.decal(c.x + bx * 3.6, c.z + bz * 3.6, c.yaw, 1.6, 2.6, 0.02, 0.12, 0.42, 0); }
    if (c.shield > 0) { const p = 0.6 + 0.4 * Math.sin(g.t * 8), k = Math.min(1, c.shield * 1.5) * p; F.decal(c.x, c.z, 0, 4.4, 4.4, 0.02 * k, 0.28 * k, 0.42 * k, 0); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + g.t * 1.4; F.flare(c.x + Math.cos(a) * 3.2, c.y + 0.9 + 0.5 * Math.sin(a * 3 + g.t * 3), c.z + Math.sin(a) * 3.2, 1.2, 0.05 * k, 0.42 * k, 0.62 * k); } }
  }
}
