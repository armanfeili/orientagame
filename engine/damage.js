// Wear of the agent's car. It has 15 units (v0.16.2); every heavy hit against a wall, a cliff or a police car takes exactly one. Nothing heals by itself: only a repair zone does.
// Jumps, landings, drifts, plants, umbrellas, café tables, fences and trees never cost anything. There is no blood and no red: hits darken the edges of the picture.
import { clamp, smooth } from './util.js';
const J = k => (Math.random() - 0.5) * k;
export const HEAVY = 7.5; // m/s across the contact: below this a touch is only a scrape
export const UNITS = 15;
export class Wear {
  constructor(g) { this.g = g; this.sparks = []; this.reset(); }
  reset() { Object.assign(this, { hp: 1, side: 0, flat: false, shock: 0, clean: 9, stop: 0, cool: 0, down: 0, smoke: 0, heavy: 0, rim: 0, z: [0, 0, 0, 0] }); this.apply(); }
  get units() { return Math.round(this.hp * UNITS); }
  // where the blow came from: front, rear, left, right. The model shows dents, scrapes and broken glass there and nowhere else (see materials.js)
  bruise(f, r, k) { const q = [Math.max(0, f), Math.max(0, -f), Math.max(0, -r), Math.max(0, r)]; this.z = this.z.map((a, i) => Math.min(1, a + (q[i] > 0.25 ? q[i] * k : 0))); }
  static loss(v) { return clamp(0.048 + (v - HEAVY) * 0.0009, 0.048, 0.066); }
  // part of the top speed that is left: full above 70 percent, 8 to 18 percent less down to 35, 20 to 30 percent less below
  static speed(hp) { return hp >= 0.70 ? 1 : hp >= 0.35 ? 0.92 - 0.10 * (0.70 - hp) / 0.35 : 0.80 - 0.10 * clamp((0.35 - hp) / 0.30, 0, 1); }
  apply() { const c = this.g.car, bad = 1 - this.hp; if (!c) return; c.wearK = Wear.speed(this.hp); c.pull = this.side * (smooth(0.28, 0.65, bad) * 0.09 + smooth(0.62, 0.95, bad) * 0.13); c.flat = this.flat; const Z = this.z; c.dent = Z.some(a => a > 0.03) ? 1 + Z.reduceRight((s, a) => s * 16 + Math.round(a * 15), 0) : 0; }
  // v: speed of the impact, n: direction that pushes the car away from the obstacle
  hit(v, nx, nz, mat = 'stone') {
    const g = this.g, c = g.car; if (v < 3 || this.cool > 0) return 0; const heavy = v >= HEAVY && !(c.shield > 0) && !(this.down > 0); this.cool = heavy ? 0.45 : 0.18; g.sound?.hit(mat === 'metal' ? 'crash' : mat === 'wood' ? 'wood' : 'stone', v * 1.3); const k = clamp(v / 26, 0.12, 1); g.cam?.kick(nx, nz, k); this.shock = Math.min(1, this.shock + 0.16 + 0.40 * k); this.clean = 0; if (v > 10 && !g.calm) this.stop = 0.03;
    for (let i = 0; i < 4 + 10 * k; i++) this.spark(c.x - nx * 1.1, c.y + 0.5, c.z - nz * 1.1, nx * 4, nz * 4, 5); if (!heavy) return 0;
    this.heavy++; g.sound?.duck?.(k); const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), right = -(nx * -fz + nz * fx); this.side = clamp(this.side * 0.6 + Math.sign(right || 1) * (0.4 + 0.4 * Math.abs(right)), -1, 1); this.bruise(-(nx * fx + nz * fz), right, 0.20 + 0.012 * clamp(v - HEAVY, 0, 14)); this.hp = Math.max(0, this.units - 1) / UNITS; this.hurt = 1; if (this.hp < 1e-3) this.reboot(); this.apply(); return 1 / UNITS;
  }
  spark(x, y, z, vx, vz, s = 4) { if (this.sparks.length > 60) this.sparks.shift(); this.sparks.push({ x, y, z, vx: vx + J(s * 2), vy: 1.5 + Math.random() * s, vz: vz + J(s * 2), t: 0.25 + Math.random() * 0.35 }); }
  puncture() { if (this.flat || this.g.car.shield > 0) return false; this.flat = true; const c = this.g.car; this.g.sound?.hit('burst', 20); this.shock = Math.min(1, this.shock + 0.35); this.clean = 0; for (let i = 0; i < 14; i++) this.spark(c.x, c.y + 0.2, c.z, c.vx * 0.3, c.vz * 0.3); this.g.ui?.toast('flat'); this.apply(); return true; }
  // zero: two seconds of restart, the pursuit drops two levels (or, while the violet car sends its waves, holds back for six seconds), half of the strength comes back. No game over
  reboot() { const g = this.g; this.hp = 8 / UNITS; this.z = this.z.map(a => a * 0.6); this.down = 2; g.ui?.toast('broken'); g.sound?.jingle('bad'); if (g.police) { if (g.police.stars) g.police.ease = 6; else g.police.heat = Math.max(0.5, g.police.heat - 2); } }
  repair() { const c = this.g.car; const did = this.hp < 0.999 || this.flat; Object.assign(this, { hp: 1, side: 0, flat: false, heavy: 0, shock: 0, z: [0, 0, 0, 0] }); this.apply(); if (did) { this.g.sound?.jingle('fix'); this.g.ui?.toast('fixed'); this.glow = 1; for (let i = 0; i < 8; i++) this.g.fx.puff(c.x + J(3), c.y + 0.4, c.z + J(3), J(2), 1.4, J(2), 0.5, 1.6, 0.8, 0.3, 1); } return did; }
  step(dt) {
    const g = this.g, c = g.car; this.cool = Math.max(0, this.cool - dt); this.clean += dt; if (this.clean > 0.35) this.shock = Math.max(0, this.shock - dt / 3.4); this.glow = Math.max(0, (this.glow || 0) - dt); if (this.down > 0) { this.down -= dt; c.in.gas = 0; c.in.brake = 0.7; c.in.reverse = false; }
    if (this.flat && !c.air && c.speed > 5) { this.rim += c.speed * dt; if (this.rim > 2.23) { this.rim = 0; g.sound?.hit('flat', c.speed); } if (Math.random() < dt * 22 && (c.surf === 'asphalt' || c.surf === 'stone')) { const s = this.side < 0 ? -0.86 : 0.86, cs = Math.cos(c.yaw), sn = Math.sin(c.yaw); this.spark(c.x + s * cs + 1.4 * sn, c.y + 0.08, c.z - s * sn + 1.4 * cs, c.vx * 0.35, c.vz * 0.35, 3); } }
    if (this.hp < 0.70) { this.smoke += dt * (4 + 26 * (0.70 - this.hp)) * g.fx.dustK; while (this.smoke > 1) { this.smoke--; const d = 1.7, dark = this.hp < 0.35; g.fx.puff(c.x - Math.sin(c.yaw) * d + J(0.7), c.y + 1.0, c.z - Math.cos(c.yaw) * d + J(0.7), c.vx * 0.35 + J(0.7), 2.0 + Math.random() * 1.2, c.vz * 0.35 + J(0.7), 0.7, 2.4 + Math.random() * 1.8, 1.3 + Math.random() * 0.8, dark ? 0.80 : 0.50, dark && Math.random() < 0.6 ? 4 : 3); } }
    for (let i = this.sparks.length - 1; i >= 0; i--) { const p = this.sparks[i]; p.t -= dt; p.vy -= 16 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.t <= 0) this.sparks.splice(i, 1); }
  }
  draw(F) { for (const p of this.sparks) F.flare(p.x, p.y, p.z, 0.26 + p.t * 0.4, 1.3, 0.72, 0.22); if (this.glow > 0) { const c = this.g.car; F.decal(c.x, c.z, 0, 7, 7, 0.05 * this.glow, 0.6 * this.glow, 0.28 * this.glow, 0); } }
}
