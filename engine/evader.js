// The driver of the violet car (v0.16). It has the same car, the same physics and the same four inputs as the player: steering, throttle, brake and the drift swing.
// It wins ground only by thinking: it looks ahead, brakes before a bend, slides through it, leaves the road where the ground is open, uses jumps and changes its plan when the player comes close.
import { clamp, wrap, smooth, rng } from './util.js';
export const STATE = ['Navigate', 'AssessPlayer', 'Evade', 'DriftCorner', 'TakeShortcut', 'OffRoadEscape', 'Jump', 'BrakeAndTurn', 'ReverseRecovery', 'ObstacleAvoidance', 'ReplanRoute', 'SideSwipe'];
const SOFT = { sand: 1, wheat_field: 1.25, tall_grass: 1.1, grass: 0.9, headland_verge: 0.8, wet_sand: 0.9, plowed_soil: 0.55, forest_floor: 0.25, gravel_aia: 0.8 };
export class Evader {
  constructor(g, car, driver) { Object.assign(this, { g, car, d: driver, R: rng(41) }); this.reset(); }
  reset() { Object.assign(this, { state: 'Navigate', goal: null, press: 0, look: 0, closing: 0, D0: null, free: null, turn: null, flickT: 0, offT: 8, cutT: 3, turnT: 6, jumpT: 0, replan: 0, seenT: 0, log: {}, t: 0, side: 1 }); this.d.path = null; this.d.back = 0; this.d.tries = 0; }
  set(s) { if (s !== this.state) { this.state = s; this.log[s] = (this.log[s] || 0) + 1; } }
  // can a car cross here in a straight line? No wall, no hard object, no deep water, no cliff. Returns the average quality of the ground, 0 if blocked
  open(ax, az, bx, bz, wide = 2.2) {
    const w = this.g.world, L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 4), ux = (bx - ax) / L, uz = (bz - az) / L; let q = 0, h0 = w.height(ax, az);
    for (let i = 1; i <= n; i++) { const x = ax + ux * L * i / n, z = az + uz * L * i / n, h = w.height(x, z); if (h < w.sea - 0.35 || Math.abs(h - h0) > 2.1) return 0; h0 = h; if (Math.abs(x) > w.W / 2 - 60 || Math.abs(z) > w.H / 2 - 60) return 0; if (this.solid(x, z, wide)) return 0; const f = w.weight('forest', x, z); if (f > 0.6) return 0; q += w.road(x, z) === 1 ? 0.8 : (SOFT[w.ground(x, z)] ?? 0.5) * (1 - f); }
    return q / n;
  }
  solid(x, z, m) { let hit = false; this.g.world.boxGrid.near(x, z, 0.01, o => { const px = x - o.x, pz = z - o.z; if (Math.abs(px * o.c - pz * o.s) < o.hx + m && Math.abs(px * o.s + pz * o.c) < o.hz + m) hit = true; }); if (!hit) this.g.props.hit.near(x, z, 0.01, it => { if (it.c === 'hard' && Math.hypot(it.x - x, it.z - z) < it.r * 0.8 + m) hit = true; }); return hit; }
  // where the player will be in a moment
  ahead(t) { const P = this.g.car; return [P.x + P.vx * t, P.z + P.vz * t]; }
  // choose streets: long way from the player, not through him, not into police or traffic, never into a dead end
  route(first) {
    const g = this.g, c = this.car, G = g.graph, q = G.near(c.x, c.z, 40, c.yaw); if (!q) return; const [px, pz] = this.ahead(1.6), from = q.e; from.s0 = q.s;
    const cost = e => { let k = this.R() * 45; for (const f of [0.25, 0.6, 1]) { const m = e.at(e.len * f), a = Math.hypot(m.x - px, m.z - pz), b = Math.hypot(m.x - c.x, m.z - c.z); if (a < 80 && a < b) k += 130 * (1 - a / 80); } for (const u of g.police.units) if (Math.hypot(u.car.x - e.at(e.len / 2).x, u.car.z - e.at(e.len / 2).z) < 40) k += 40; for (const v of g.traffic.V) if (v.e === e || v.e === e.rev) k += 14; if (e.b.out.length === 1) k += 2000; return k; };
    // six plans are thought through to the end: for every junction on the way it compares its own arrival with that of the player and of the police. The plan with the widest safety wins;
    // bends early on break the line of sight, open junctions keep a choice for later
    let t = this.goal, plan = null; if (!t) { let best = null; const v0 = Math.max(14, c.speed); for (let i = 0, n = 0; i < 40 && n < 6; i++) { const e = G.edges[Math.floor(this.R() * G.edges.length)], b = Math.hypot(e.b.x - c.x, e.b.z - c.z); if (e.b.out.length < 2 || e.r.kind === 'pier' || b < 240 || b > 900) continue; n++; const L = G.route(from, { e, s: e.len }, cost); if (!L?.length) continue;
        let s = 0, T = 0, m = 9, turn = 0, open = 0, h = -c.yaw; for (let k = 0; k < L.length && T < 26; k++) { const E = L[k], v = (E.r.kind === 'mountain' ? 19 : E.r.kind === 'lane' ? 14 : 27), l = k ? E.len : Math.max(0, E.len - q.s); T += l / Math.min(v, v0 + 6 * T + 6); const P = Math.hypot(E.b.x - px, E.b.z - pz) / 33; m = Math.min(m, P - T + (T < 3 ? 1.5 : 0)); for (const u of g.police.units) m = Math.min(m, Math.hypot(u.car.x - E.b.x, u.car.z - E.b.z) / 34 - T + 2.5); const a = E.at(2), z = E.at(E.len - 2); if (k && T < 12) { const w = Math.abs(wrap(Math.atan2(a.dx, a.dz) - h)); if (w > 0.5 && w < 1.9) turn++; } h = Math.atan2(z.dx, z.dz); if (T < 18) open += Math.min(3, E.b.out.length - 1); }
        s = clamp(m, -8, 6) * 3 + Math.min(turn, 3) * 1.6 + open * 0.35 + this.R() * 2; if (!best || s > best.s) best = { s, L }; } if (!best) return; plan = best.L; }
    this.d.follow(plan || G.route(from, t, cost)); this.replan = 10 + this.R() * 6; if (!first) this.set('ReplanRoute');
  }
  // a chord across a bend of the own route
  shortcut() { const c = this.car, d = this.d; if (!d.path || d.remaining() < 90) return null; let best = null; for (const L of [70, 100, 140, 190]) { if (d.remaining() < L + 15) break; const p = d.ahead(L), D = Math.hypot(p.x - c.x, p.z - c.z), turn = Math.abs(wrap(Math.atan2(-(p.x - c.x), -(p.z - c.z)) - c.yaw)); if (D > L * 0.80 || turn > 0.9) continue; const q = this.open(c.x, c.z, p.x, p.z); if (q > 0.45 && (!best || L - D > best.k)) best = { k: L - D, x: p.x, z: p.z, kind: 'TakeShortcut', d: L }; } return best; }
  // open ground beside the road: beach, wheat, meadow. The way back to a road must exist at the other end
  field() {
    const g = this.g, c = this.car, P = g.car, away = Math.atan2(-(c.x - P.x), -(c.z - P.z)); let best = null; for (let i = 0; i < 15; i++) { const a = c.yaw + (i % 2 ? 1 : -1) * (0.25 + (i >> 1) * 0.17), L = 90 + this.R() * 110, x = c.x - Math.sin(a) * L, z = c.z - Math.cos(a) * L, q = this.open(c.x, c.z, x, z); if (!q) continue; const n = g.graph.near(x, z, 70); if (!n || n.d > 85) continue; let off = 0; for (let k = 1; k < 5; k++) if (!g.world.road(c.x + (x - c.x) * k / 5, c.z + (z - c.z) * k / 5)) off++; if (off < 3) continue; const s = q * 1.6 - Math.abs(wrap(a - away)) * 0.45 - Math.abs(wrap(a - c.yaw)) * 0.35 + this.R() * 0.3; if (!best || s > best.s) best = { s, x, z, kind: 'OffRoadEscape' }; } return best;
  }
  ramp() { const c = this.car; for (const j of this.g.M.jumps || []) { const D = Math.hypot(j.a[0] - c.x, j.a[1] - c.z); if (D > 75 || D < 16) continue; const h = Math.atan2(-(j.a[0] - c.x), -(j.a[1] - c.z)), y = Math.atan2(-(j.b[0] - j.a[0]), -(j.b[1] - j.a[1])); if (Math.abs(wrap(h - c.yaw)) > 0.45 || Math.abs(wrap(y - h)) > 0.5) continue; const l = Math.hypot(j.b[0] - j.a[0], j.b[1] - j.a[1]), k = 1 + 25 / l; if (!this.open(c.x, c.z, j.a[0], j.a[1])) continue; return { x: j.a[0], z: j.a[1], next: { x: j.a[0] + (j.b[0] - j.a[0]) * k, z: j.a[1] + (j.b[1] - j.a[1]) * k, kind: 'Jump' }, kind: 'Jump' }; } return null; }
  step(dt, others) {
    const g = this.g, c = this.car, P = g.car, d = this.d, I = c.in; this.t += dt; const D = Math.hypot(P.x - c.x, P.z - c.z); for (const k of ['flickT', 'offT', 'cutT', 'turnT', 'jumpT', 'replan']) this[k] -= dt;
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), al = (P.x - c.x) * fx + (P.z - c.z) * fz, lat = -(P.x - c.x) * fz + (P.z - c.z) * fx; this.closing += ((this.D0 === null ? 0 : (this.D0 - D) / dt) - this.closing) * Math.min(1, dt * 3); this.D0 = D;
    // how close is the danger, and for how long already
    const danger = smooth(46, 14, D) + smooth(2, 9, this.closing) * smooth(80, 30, D) * 0.6; this.press = clamp(this.press + (danger > 0.45 ? dt * danger : -dt * 0.7), 0, 6);
    if (this.turn) return this.spin(dt, others);
    if ((this.look -= dt) < 0 && c.speed > 5 && !c.air) {
      this.look = 0.30; let pick = null; if (!this.free) {
        if (this.jumpT < 0 && (pick = this.ramp())) this.jumpT = 20; if (!pick && this.cutT < 0) { this.cutT = 0.9; if (pick = this.shortcut()) this.cutT = 5; }
        // under pressure the open field is worth more than the road; without pressure it goes there only now and then
        if (!pick && this.offT < 0 && (this.press > 1.6 || (D < 120 && this.R() < 0.025))) { this.offT = 2.2; if (pick = this.field()) { this.offT = 15 + this.R() * 9; this.press *= 0.4; } }
        if (!pick && this.turnT < 0 && this.press > 2.6 && D < 15 && al < -3 && Math.abs(lat) < 5 && c.speed > 17) { const a = this.room(1), b = this.room(-1); if (Math.max(a, b) > 11) { this.turn = { side: a > b ? 1 : -1, y0: c.yaw, t: 0 }; this.turnT = 16; this.press = 0; this.set('BrakeAndTurn'); return this.spin(dt, others); } }
      } if (pick) { this.free = { ...pick, t: 0, D0: Math.hypot(pick.x - c.x, pick.z - c.z) }; this.set(pick.kind); }
      if (this.press > 2.2 && this.replan < 7.5) this.route(); // the player reads this way too well: another one
    }
    let tx, tz, v = 99; const F = this.free; if (F) {
      F.t += dt; const E = Math.hypot(F.x - c.x, F.z - c.z), done = E < (F.next ? 7 : 13) || ((F.x - c.x) * fx + (F.z - c.z) * fz < 0 && E < 24); if (done && F.next) { this.free = { ...F.next, t: 0, D0: 40 }; } else if (done || F.t > 3 + F.D0 / 9 || (d.tries || 0) > 1) { this.free = null; this.route(); }
      tx = F.x; tz = F.z; if (F.kind === 'OffRoadEscape' && D < 26 && al < 0) { const k = 5 * Math.sin(this.t * 1.7); tx += -fz * k; tz += fx * k; } d.path = null;
      const bend = Math.abs(wrap(Math.atan2(-(tx - c.x), -(tz - c.z)) - c.yaw)); v = bend > 0.5 ? 20 : 99;
    } else {
      if (!d.path || this.replan < 0 || d.remaining() < 35) this.route(!d.path); if (!d.path) { I.gas = 1; return; } d.advance(); if (d.offPath > 26 && this.replan < 7.5) { this.route(); if (d.path) d.advance(); } if (!d.path) return;
      // the line through a bend: wide in, tight at the inside, wide out. With the player at the bumper it covers the side he comes from
      const L = 9 + c.speed * 0.50, a = d.ahead(L), b = d.ahead(L + 22), turn = wrap(Math.atan2(-b.dx, -b.dz) - Math.atan2(-a.dx, -a.dz)), room = Math.max(1.5, (d.path[d.i]?.r.width || 12) / 2 - 2.6);
      const want = Math.abs(turn) > 0.25 ? clamp(turn * 6, -room, room) : D < 20 && al < 0 ? clamp(lat * 0.7, -room, room) : 1.4; d.lane += (want - d.lane) * dt * 1.8; const e = d.ahead(L); tx = e.x; tz = e.z; v = d.roadSpeed(99) * (0.95 + 0.05 * (this.skill ?? 1));
      const n0 = d.ahead(3), n1 = d.ahead(10 + c.speed * 0.62), bend = wrap(Math.atan2(-n1.dx, -n1.dz) - Math.atan2(-n0.dx, -n0.dz)); this.bend = bend;
      if (Math.abs(bend) > 0.44 && c.speed > 12 && this.flickT < 0 && !c.air && !d.wall) { I.flick = bend > 0 ? -1 : 1; this.flickT = 1.6; this.flicks = (this.flicks || 0) + 1; this.set('DriftCorner'); }
      else if (d.back > 0) this.set('ReverseRecovery'); else if (d.wall || Math.abs(d.avoid) > 0.22) this.set('ObstacleAvoidance'); else if (Math.abs(bend) > 0.4 && c.speed > 10) this.set('DriftCorner'); else if (danger > 0.45) this.set('Evade'); else if (D < 75 && this.R() < 0.02) this.set('AssessPlayer'); else if (this.state !== 'AssessPlayer' || this.R() < 0.05) this.set('Navigate');
    }
    // nobody races flat out with nobody behind him: far away and out of sight it drives fast, not at the limit
    this.seenT = D < 110 ? 0 : this.seenT + dt; if (this.seenT > 2.5) v = Math.min(v, D > 210 ? 22 : D > 150 ? 27 : 99); const flick = I.flick; d.steer(dt, tx, tz, v, others); I.flick = flick;
    // the player tries to push from the side: it leans against him for a moment, if there is room on its other side
    this.swipeT = (this.swipeT || 0) - dt; if (this.swipeT < -5 && D < 5.2 && Math.abs(lat) > 1.7 && Math.abs(al) < 3.4 && c.speed > 13 && !d.wall && !c.air) this.swipeT = 0.38; if (this.swipeT > 0) { I.steer = clamp(I.steer + Math.sign(lat) * 0.75, -1, 1); this.set('SideSwipe'); }
    if (d.back > 0) this.set('ReverseRecovery');
  }
  room(s) { const c = this.car; for (let L = 3; L < 17; L += 2) { const x = c.x + Math.cos(c.yaw) * L * s - Math.sin(c.yaw) * 7, z = c.z - Math.sin(c.yaw) * L * s - Math.cos(c.yaw) * 7; if (this.solid(x, z, 1.6) || this.g.world.height(x, z) < -0.3) return L; } return 17; }
  // hard braking, half turn on the spot, away in the other direction: the pursuer shoots past
  spin(dt, others) { const T = this.turn, c = this.car, I = c.in; T.t += dt; const y = Math.abs(wrap(c.yaw - T.y0)); if (T.t < 0.40) { I.gas = 0; I.brake = 1; I.reverse = false; I.steer = T.t > 0.12 ? T.side : 0; } else { if (!T.f) { T.f = 1; I.flick = T.side; } I.brake = c.speed > 11 ? 0.5 : 0; I.gas = 1; I.steer = T.side; } if (y > 2.35 || T.t > 2.3) { this.turn = null; this.free = null; this.route(); } }
}
