// Computer driver for fast cars. It uses the same physics as the player: steering, throttle and brakes only, never teleporting or extra speed.
import { clamp, wrap, smooth } from './util.js';
export class Driver {
  constructor(car, w, graph) { Object.assign(this, { car, w, graph, props: car.props, path: null, i: 0, s: 0, stuck: 0, back: 0, side: 1, lane: 0, avoid: 0, scan: Math.random() * 0.2 }); }
  follow(edges) { this.path = edges; this.i = 0; const q = this.graph.near(this.car.x, this.car.z, 40); this.s = q && (q.e === edges[0] || q.e === edges[0].rev) ? (q.e === edges[0] ? q.s : edges[0].len - q.s) : 0; }
  // Position on the path nearest to the car, moving only forwards
  advance() { const c = this.car, P = this.path; let best = 1e9, bi = this.i, bs = this.s; for (let i = this.i, s = this.s, n = 0; i < P.length && n < 14; n++) { const p = P[i].at(s), d = Math.hypot(p.x - c.x, p.z - c.z); if (d < best) { best = d; bi = i; bs = s; } s += 4; if (s > P[i].len) { s = 0; i++; } } this.i = bi; this.s = bs; this.offPath = best; }
  ahead(d) { const P = this.path; let i = this.i, s = this.s + d; while (i < P.length - 1 && s > P[i].len) { s -= P[i].len; i++; } const e = P[i], p = e.at(Math.min(s, e.len)); return { x: p.x - p.dz * this.lane, z: p.z + p.dx * this.lane, dx: p.dx, dz: p.dz }; }
  remaining() { let L = -this.s; for (let i = this.i; i < this.path.length; i++) L += this.path[i].len; return L; }
  // target: {x,z}; vmax: wished speed; others: moving obstacles
  steer(dt, tx, tz, vmax, others, ram) {
    const c = this.car, I = c.in, yaw = c.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw), slide = Math.atan2(c.slip, Math.max(6, c.vf || 0)); let err = wrap(Math.atan2(-(tx - c.x), -(tz - c.z)) - yaw);
    if (this.back > 0) { this.back -= dt; I.gas = 0; I.brake = 1; I.reverse = true; I.steer = this.side; return; }
    // Nine feelers in a fan. Each one knows how far it is free; the driver takes the direction that is free the longest and nearest to where he wants to go
    this.scan -= dt; if (this.scan < 0) { this.scan = this.keen ? 0.07 : 0.10; const w = this.w, L = 9 + c.speed * (this.keen ? 1.05 : 0.90), base = clamp(err, -0.45, 0.45) * 0.6, M = this.near_ ||= []; M.length = 0;
      for (const o of others) { if (o === c || o === ram) continue; const ox = o.x - c.x, oz = o.z - c.z; if (Math.abs(ox) + Math.abs(oz) < L * 1.5 + 8) M.push([ox, oz, (o.vx || 0) - c.vx, (o.vz || 0) - c.vz, (o.hw || 1) + c.hw + 0.7, o.hl || 2.4]); }
      const free = a => { const y = yaw + a, x = -Math.sin(y), z = -Math.cos(y); let far = L; for (let d = 3.5; d < L; d += 3.2) { const X = c.x + x * d, Z = c.z + z * d; if (w.height(X, Z) < -0.75) { far = d; break; } let hit = false; w.boxGrid.near(X, Z, 0.01, o => { if (o.top < c.y + 0.4) return; const px = X - o.x, pz = Z - o.z; if (Math.abs(px * o.c - pz * o.s) < o.hx + 1.35 && Math.abs(px * o.s + pz * o.c) < o.hz + 1.35) hit = true; }); if (!hit && this.props) this.props.hit.near(X, Z, 0.01, it => { if (it.c === 'hard' && Math.hypot(it.x - X, it.z - Z) < it.r * 0.78 + 1.3) hit = true; }); if (hit) { far = d; break; } }
        for (const [ox, oz, rvx, rvz, W, hl] of M) { const f = ox * x + oz * z; if (f < 1 || f > far) continue; const t = f / Math.max(6, c.speed), px = ox + (rvx + c.vx) * t * 0.8, pz = oz + (rvz + c.vz) * t * 0.8, b = Math.abs(-px * z + pz * x), slow = -(rvx * x + rvz * z); if (b < W && slow > 0.8) far = Math.min(far, Math.max(3, f - hl)); } return far; };
      const f0 = free(base); let a = 0; this.wall = 0; if (f0 < L) { let best = f0 / L * 2.4; for (const q of [0.16, 0.34, 0.56, 0.86]) for (const s of [1, -1]) { const f = free(base + q * s), k = f / L * 2.4 - q * 0.85 + (Math.sign(this.avoid) === s ? 0.12 : 0) + (Math.sign(err) === s ? 0.06 : 0); if (k > best) { best = k; a = q * s; this.wall = f < L ? f : 0; } } if (!a) this.wall = f0; }
      this.avoid += (a - this.avoid) * 0.65; }
    err += this.avoid; this.err = err; const v = c.speed, bend = Math.abs(err), goal = Math.min(vmax, this.wall ? Math.max(7, this.wall * 1.1) : 99) * (1 - 0.55 * smooth(0.35, 1.3, bend)); I.steer = clamp(-(err * 2.7) + c.rate * -0.0 + clamp(c.rate * 0.12, -0.35, 0.35) + clamp(slide, -0.6, 0.6) * 0.30, -1, 1); I.gas = v < goal ? 1 : 0; I.brake = v > goal + 3.5 ? clamp((v - goal) / 9, 0.3, 1) : 0; I.reverse = false; I.flick = 0;
    // wedged against something: back out with opposite steering
    if (v < 1.4 && I.gas) { this.stuck += dt; if (this.stuck > 0.9) { this.stuck = 0; this.back = 0.7 + Math.random() * 0.5; this.side = err > 0 ? 1 : -1; this.tries = (this.tries || 0) + 1; } } else { this.stuck = Math.max(0, this.stuck - dt); if (v > 7) this.tries = 0; }
  }
  // Speed that the road ahead allows
  roadSpeed(top) { let v = top; const p0 = this.ahead(4); for (const d of [12, 22, 34, 48]) { const p = this.ahead(d), a = Math.acos(clamp(p0.dx * p.dx + p0.dz * p.dz, -1, 1)); const S = this.car.spec, K = this.keen || 0, need = 38 * (1 - (0.86 - 0.16 * S.steer - 0.09 * K) * smooth(0.10 + 0.05 * K, 1.2, a)); v = Math.min(v, Math.sqrt(need * need + 2 * S.brake * (0.5 + 0.14 * K) * Math.max(0, d - 10))); } return v; }
}
