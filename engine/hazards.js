// Road events that come from the map data: police roadblocks, spike strips and repair zones. A roadblock never closes the road: barriers break, and side streets, shoulders or corridors lead around it.
import { clamp, smooth } from './util.js';
import { Unit } from './chase.js';
const J = k => (Math.random() - 0.5) * k;
export class Hazards {
  constructor(g) {
    this.g = g; const M = g.M, at = q => { const n = g.graph.near(q.x, q.z, 40), p = n.e.at(n.s); return { ...q, dx: p.dx, dz: p.dz, w: n.e.r.width, cx: p.x, cz: p.z, on: false, cool: 0 }; };
    this.blocks = (M.roadblocks || []).map(at); this.spikes = (M.spikes || []).map(q => { const o = at(q), side = Math.sign((q.x - o.cx) * -o.dz + (q.z - o.cz) * o.dx) || 1; // the strip starts at one kerb and leaves a gap at the other one
      o.side = side; o.len = Math.min(q.len, o.w - q.gap); const c = side * (o.w / 2 - o.len / 2); o.sx = o.cx - o.dz * c; o.sz = o.cz + o.dx * c; const f = -side * (o.w / 2 - (o.w - o.len) / 2); o.gx = o.cx - o.dz * f; o.gz = o.cz + o.dx * f; o.yaw = Math.atan2(-(-o.dx), -(-o.dz)); return o; });
    this.repair = (M.repair || []).map(q => ({ ...q, cool: 0 })); this.bars = []; this.think = 0;
  }
  clear() { for (const b of this.blocks) this.lift(b); for (const s of this.spikes) { s.on = false; s.cool = 0; } this.bars.length = 0; }
  lift(b) { b.on = false; b.cool = 14; const K = this.g.police; for (const u of b.units || []) if (u.state === 'Block') { const i = K.units.indexOf(u); if (i >= 0) K.units.splice(i, 1); } b.units = []; this.bars = this.bars.filter(q => q.b !== b); }
  nearest() { const c = this.g.car; return this.repair.reduce((a, q) => { const d = Math.hypot(q.x - c.x, q.z - c.z); return !a || d < a.d ? { q, d } : a; }, null); }
  // two units across the lanes, one breakable barrier line in the opening
  block(b) {
    const g = this.g, K = g.police, yaw = Math.atan2(-b.dx, -b.dz), P = (o, a = 0) => [b.cx - b.dz * o + b.dx * a, b.cz + b.dx * o + b.dz * a], s = Math.random() < 0.5 ? 1 : -1, big = K.level >= 4 ? 'PoliceVan' : 'PoliceSUV'; b.on = true; b.pass = false; b.units = [];
    for (const [m, o, t] of [[big, -b.w * 0.27, 1.32], ['PoliceCar', b.w * 0.33, 1.80]]) { const [x, z] = P(o * s, J(1)), u = new Unit(g, m, x, z, yaw + t * s, 1); u.state = 'Block'; u.home = [x, z]; K.units.push(u); b.units.push(u); }
    b.gap = b.w * 0.06 * s; for (let i = 0; i < 2; i++) { const [x, z] = P(b.gap + (i - 0.5) * 2.8, -1.5 + i * 0.4); this.bars.push({ b, x, z, y: g.world.height(x, z), yaw: yaw, vx: 0, vy: 0, vz: 0, rx: 0, wx: 0, t: 0 }); }
    g.emit('roadblock', b);
  }
  step(dt) {
    const g = this.g, c = g.car, K = g.police, W = g.wear; for (const q of this.repair) { q.cool = Math.max(0, q.cool - dt); if (q.cool <= 0 && Math.hypot(q.x - c.x, q.z - c.z) < q.r && W.repair()) q.cool = q.cooldown; }
    this.think -= dt; if (this.think < 0) { this.think = 0.3; const L = K.active ? K.level : 0, lim = L >= 5 ? 2 : 1;
      for (const [list, put, lo] of [[this.blocks, b => this.block(b), 95], [this.spikes, s => { s.on = true; s.hit = false; }, 80]]) { let n = list.filter(q => q.on).length; for (const q of list) { q.cool = Math.max(0, q.cool - 0.3); const D = Math.hypot(q.cx - c.x, q.cz - c.z), out = !g.inView(q.cx, q.cz, 1.3); if (q.on) { if (out && (D > 250 || !L)) { list === this.blocks ? this.lift(q) : (q.on = false, q.cool = 12); n--; } } else if (n < lim && L >= q.level && q.cool <= 0 && D > lo && D < 230 && out && !this.g.traffic.V.some(v => Math.hypot(v.x - q.cx, v.z - q.cz) < 12)) { put(q); n++; } } }
      for (const b of this.blocks) if (b.on) { const D = Math.hypot(b.cx - c.x, b.cz - c.z); if (D < 16) b.pass = true; if (b.pass && D > 40) for (const u of b.units) if (u.state === 'Block') { const n = K.units.filter(q => q.state !== 'Recovery' && q.state !== 'Block').length; u.set(n < (K.maxUnits || 5) ? 'Pursuit' : 'Recovery'); } } }
    for (const s of this.spikes) if (s.on) for (const [o, r] of [[c, true], ...(g.villain.on ? [[g.villain.car, false]] : [])]) { if (!r) continue; const px = o.x - s.sx, pz = o.z - s.sz; if (Math.abs(px) + Math.abs(pz) > 16 || o.y - g.world.height(o.x, o.z) > 0.35) continue; const cs = Math.cos(o.yaw), sn = Math.sin(o.yaw); for (const [a, b] of [[-0.86, -1.58], [0.86, -1.58], [-0.86, 1.46], [0.86, 1.46]]) { const x = px + a * cs + b * sn, z = pz - a * sn + b * cs, u = x * -s.dz + z * s.dx, v = x * s.dx + z * s.dz; if (Math.abs(u) < s.len / 2 + 0.12 && Math.abs(v) < 0.42 + Math.min(0.5, o.speed * dt)) { if (W.puncture()) { s.hit = true; W.side = a < 0 ? -0.6 : 0.6; W.apply(); } break; } } }
    for (const q of this.bars) { if (!q.t) { const a = c.x - q.x, b = c.z - q.z; if (Math.hypot(a, b) < 2.7 && c.speed > 2) { q.t = 1; q.vx = c.vx * 0.8 + J(5); q.vz = c.vz * 0.8 + J(5); q.vy = 3 + c.speed * 0.14; q.wx = J(12); c.vx *= 0.97; c.vz *= 0.97; g.sound.hit('wood', c.speed); g.cam.kick(0, 0, 0.15); } } else if (q.t < 2) { q.vy -= 18 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rx += q.wx * dt; const h = g.world.height(q.x, q.z) + 0.1; if (q.y < h) { q.y = h; q.vy *= -0.3; q.vx *= 0.6; q.vz *= 0.6; q.wx *= 0.4; if (Math.hypot(q.vx, q.vz) < 0.5) { q.t = 2; q.rx = 1.5; } } } }
  }
  lights(out) { for (const q of this.repair) { const d = Math.hypot(q.x - this.g.car.x, q.z - this.g.car.z); if (d < 70) out.push({ x: q.x, y: this.g.world.height(q.x, q.z) + 3, z: q.z, r: 11, c: q.cool > 0 ? [0.05, 0.18, 0.10] : [0.05, 0.9, 0.42], d: d + 12 }); } }
  draw(F) {
    const g = this.g, t = g.t, L = F.look, near = q => Math.abs(q.x - L.x) + Math.abs(q.z - L.z) < 170; for (const q of this.bars) if (near(q)) { F.add('Barrier', q.x, q.y, q.z, q.yaw, q.rx, 0, null); if (!q.t && Math.floor(t * 3) % 2) F.flare(q.x, q.y + 1.3, q.z, 1.1, 0.9, 0.5, 0.05); }
    for (const s of this.spikes) if (s.on && near(s)) { const n = Math.round(s.len); for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * s.len / n, x = s.sx - s.dz * o, z = s.sz + s.dx * o; F.add('SpikeStrip', x, g.world.height(x, z) + 0.13, z, s.yaw, 0, 0, null); } const b = 0.5 + 0.5 * Math.sin(t * 9); for (const o of [-s.len / 2, s.len / 2]) { const x = s.sx - s.dz * o, z = s.sz + s.dx * o; F.flare(x, g.world.height(x, z) + 0.5, z, 1.3, 1.1 * b, 0.55 * b, 0.05); } F.decal(s.sx, s.sz, s.yaw, s.len / 2 + 0.8, 1.7, 0.30 * b, 0.13 * b, 0.0, 0); F.decal(s.gx, s.gz, s.yaw, 1.5, 3.4, 0.03, 0.32, 0.16, 0); }
    for (const q of this.repair) if (near(q)) { const a = q.cool > 0 ? 0.08 : 0.24 + 0.10 * Math.sin(t * 3); F.decal(q.x, q.z, q.yaw, 5.0, 8.5, 0.02 * a, a, a * 0.45, 0); }
  }
}
