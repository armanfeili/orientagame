// The chase: the villain that spreads the virus, normal and infected police, pursuit levels, helicopter.
import { Car, SPEC, touch } from './car.js';
import { Driver } from './driver.js';
import { clamp, wrap, smooth, rng } from './util.js';
import { trail } from './effects.js';
import { lamps } from './lamps.js';
import { Evader } from './evader.js';
import { Wear, HEAVY } from './damage.js';
export const RULES = { sight: 78, lose: 11, search: 23, arrest: 2.8, infectR: 26, pulse: 5, waveR: 85, spawnMin: 88, spawnMax: 150 };
export const LAG = { PoliceCar: 0.17, PoliceInterceptor: 0.15, PoliceSUV: 0.28, PoliceVan: 0.42 };
const PLAN = { 0: [], 1: ['PoliceCar'], 2: ['PoliceCar', 'PoliceCar'], 3: ['PoliceCar', 'PoliceCar', 'PoliceInterceptor'], 4: ['PoliceCar', 'PoliceInterceptor', 'PoliceCar', 'PoliceSUV'], 5: ['PoliceCar', 'PoliceInterceptor', 'PoliceInterceptor', 'PoliceSUV', 'PoliceVan', 'PoliceCar'] };
export const TOUGH = 3.0; // the violet car takes this many times the wear of the agent's car (1.85 in v0.16)

export class Villain {
  constructor(g) { this.g = g; this.car = new Car(g.world, g.props, g.fx, SPEC.villain); this.d = new Driver(this.car, g.world, g.graph); this.d.keen = 1; this.ai = new Evader(g, this.car, this.d); this.on = false; this.hp = 1; this.car.onHit = v => { if (this.on && this.mode === 'flee' && v > 11) this.damage(v * 0.7); }; }
  appear(e, s) { const p = this.g.graph.lane(e, s); this.car.place(p.x, p.z, p.yaw); this.on = true; this.mode = 'wait'; this.trace = 0; this.hits = 0; this.stun = 0; this.hp = 1; this.down = 0; this.hurtT = 0; this.wave = null; this.stopPulses(); this.ai.reset(); this.apply(); }
  flee(goal) { this.mode = 'flee'; this.ai.goal = goal; this.ai.skill = clamp(((this.pace || 1) - 0.88) / 0.12, 0, 1); this.ai.route(true); }
  // the virus wave: every five seconds of simulated time, counted in whole steps, so the picture rate cannot change it
  startPulses() { this.pulsing = true; this.clock = 0; this.pulses = 0; }
  stopPulses() { this.pulsing = false; }
  emitPulse() { const c = this.car, g = this.g; this.pulses++; this.wave = { x: c.x, z: c.z, r: 1, hit: new Set() }; g.police.pulse(c.x, c.z, RULES.waveR); g.police.addStar(); g.emit('pulse', this.pulses); }
  // separate from the trace of the signal: hits wear the car down, at zero it stands still for four seconds and starts again with half of its strength
  apply() { const c = this.car; c.wearK = 1 - 0.13 * smooth(0.75, 0, this.hp); c.dent = (1 - this.hp) * 0.8; }
  damage(v) { if (this.down > 0 || this.hurtT > 0 || v < 5) return 0; this.hurtT = 0.45; const l = clamp(0.048 + (v - HEAVY) * 0.0009, 0.048, 0.066) / TOUGH * (v < HEAVY ? 0.45 : 1); this.hp = Math.max(0, this.hp - l); if (this.hp < 1e-3) { this.hp = 0.5; this.down = 4; this.downs = (this.downs || 0) + 1; this.g.emit('villainDown'); } this.apply(); return l; }
  step(dt, sub) {
    if (!this.on) return; const c = this.car, g = this.g, P = g.car, D = this.dist = Math.hypot(P.x - c.x, P.z - c.z); c.near = D < 130; this.hurtT = Math.max(0, this.hurtT - dt); const I = c.in; I.flick = 0;
    if (this.pulsing) { this.clock += dt; if (this.clock >= RULES.pulse * (this.pulses + 1) - 1e-6) this.emitPulse(); }
    if (this.mode === 'wait') { I.gas = I.brake = I.steer = 0; } else if (this.down > 0) { this.down -= dt; I.gas = 0; I.brake = 0.7; I.reverse = false; I.steer = 0; } else if (this.stun > 0) { this.stun -= dt; I.gas = 0.6; I.brake = 0; I.reverse = false; I.steer = clamp(c.slip * 0.12, -0.6, 0.6); }
    else {
      const O = this.others ||= []; O.length = 0; O.push(P); for (const v of g.traffic.V) if (Math.abs(v.x - c.x) + Math.abs(v.z - c.z) < 90) O.push(v); for (const u of g.police.units) O.push(u.car); this.ai.step(dt, O);
      // the last resort, only far away and out of the picture: back onto the nearest road
      if ((this.d.tries || 0) > 4 && D > 70 && !g.inView(c.x, c.z, 1.25)) { const q = g.graph.near(c.x, c.z, 60); if (q) { const p = g.graph.lane(q.e, q.s); c.place(p.x, p.z, p.yaw); this.d.tries = 0; this.ai.free = null; this.ai.route(true); } }
    }
    const w = this.wave; if (w) { w.r += dt * 62; for (const u of g.police.units) if (!w.hit.has(u) && Math.hypot(u.car.x - w.x, u.car.z - w.z) < w.r) { w.hit.add(u); u.zap = 0.9; } if (w.r > RULES.waveR + 12) this.wave = null; }
    for (let i = 0; i < sub; i++) if (c.step(dt / sub)) { const q = g.graph.near(c.x, c.z, 80); if (q) { const p = g.graph.lane(q.e, q.s); c.place(p.x, p.z, p.yaw); this.ai.free = null; this.ai.route(true); } }
    const hit = touch(P, c); if (hit > 0.02) { g.bump(P, c, hit); if (this.mode === 'flee') this.damage(hit); if (hit > 5 && this.mode === 'flee' && !(this.cool > 0)) { this.cool = 1.6; this.hits++; this.stun = 0.16; g.emit('villainHit', hit); } } this.cool = Math.max(0, (this.cool || 0) - dt);
    if (this.hp < 0.62 || this.down > 0) { this.smoke = (this.smoke || 0) + dt * (this.down > 0 ? 22 : 5 + 22 * (0.62 - this.hp)) * g.fx.dustK; while (this.smoke > 1) { this.smoke--; const d = 1.6; g.fx.puff(c.x - Math.sin(c.yaw) * d + (Math.random() - 0.5), c.y + 1, c.z - Math.cos(c.yaw) * d + (Math.random() - 0.5), c.vx * 0.3, 2.2 + Math.random(), c.vz * 0.3, 0.6, 2.6, 1.5, this.hp < 0.35 ? 0.7 : 0.45, this.hp < 0.35 ? 4 : 3); } }
  }
  draw(fleet, dt, night) { if (!this.on) return; const c = this.car, g = this.g, y = c.by - (c.sink || 0); trail(g.fx, g.world, g.U, c, dt, { tracks: g.fx.tracks2, k: 0.6, virus: this.mode !== 'wait' || this.dist < 90, keep: true }); fleet.add('Villain', c.x, y, c.z, c.yaw + Math.PI, -c.pitch, -c.roll, null, c.in.brake ? 1 : 0, 0, -(c.dent || 0), 1); fleet.shadow(c.x, c.z, c.yaw, 1.02, 2.4, c.y - g.world.height(c.x, c.z)); lamps(fleet, 'Villain', c, { y, night, brake: c.in.brake ? 1 : 0, near: Math.hypot(c.x - fleet.look.x, c.z - fleet.look.z), t: g.t }); const p = this.down > 0 ? (Math.random() < 0.3 ? 1 : 0.15) : 0.6 + 0.3 * Math.sin(g.t * 7), n = this.pulsing ? smooth(4.3, 5, this.clock % RULES.pulse) : 0; fleet.decal(c.x, c.z, c.yaw, 3.4 + n, 4.6 + n, (0.26 + 0.7 * n) * p, 0.02, (0.52 + 1.2 * n) * p, 0); }
}

export class Unit { // one police car in a chase
  constructor(g, model, x, z, yaw, inf) { this.g = g; this.model = model; this.car = new Car(g.world, g.props, g.fx, SPEC[model]); this.car.place(x, z, yaw); this.d = new Driver(this.car, g.world, g.graph); this.d.keen = model === 'PoliceInterceptor' ? 0.9 : 0.5; this.rush = 3 + Math.random() * 3; this.inf = inf; this.state = inf ? 'Alert' : 'Patrol'; this.t = 0; this.think = Math.random() * 0.3; this.aim = null; this.slot = 0; this.role = 'chase'; this.mark = null; this.zap = 0; this.dist = Math.hypot(g.car.x - x, g.car.z - z); }
  sees(P) { const c = this.car, D = Math.hypot(P.x - c.x, P.z - c.z); return D < RULES.sight * (this.g.night ? 0.85 : 1) && this.g.world.clear(c.x, c.z, P.x, P.z, false); }
  // tools of the player: a pulse switches the unit off and clears the virus for a moment; the disruptor takes its tyre grip
  disable(t) { this.off = t; this.keep = this.inf; }
  goto(x, z) { const G = this.g.graph, K = this.g.police, busy = K.busy; if (K.planned === this.g.ticks) { this.think = Math.min(this.think, 0.03 + this.slot * 0.017); return; } K.planned = this.g.ticks; /* one unit plans per step, so the work never piles up */ const cost = e => (busy.get(e) || 0) * 90 + (busy.get(e.rev) || 0) * 30; // streets that another unit already uses cost more, so the pack arrives from several sides
    if (this.d.path) for (const e of this.d.path) if (busy.get(e)) busy.set(e, busy.get(e) - 1); const G_ = this.go_(x, z, cost); if (this.d.path) for (const e of this.d.path) busy.set(e, (busy.get(e) || 0) + 1); return G_; }
  go_(x, z, cost) { const G = this.g.graph, c = this.car, a = G.near(c.x, c.z, 50, c.yaw), b = G.near(x, z, 60); if (a && b) { a.e.s0 = a.s; const o = b.e.at(b.s); this.d.follow(G.route(a.e, b, cost)); this.to = { x: o.x, z: o.z }; } }
  step(dt, sub) {
    const g = this.g, P = g.car, c = this.car, d = this.d, K = g.police, D = this.dist = Math.hypot(P.x - c.x, P.z - c.z); this.t += dt; this.think -= dt; this.zap = Math.max(0, this.zap - dt); c.near = D < 90; const others = this.others ||= [];
    if (this.off > 0) { this.off -= dt; this.inf = Math.max(0, this.inf - dt / 0.5); c.in.gas = 0; c.in.brake = 1; c.in.reverse = false; c.in.steer = 0; if (this.off <= 0) { this.inf = 0.01; this.set('Infected'); } return this.move(dt, sub, D); }
    if (this.state === 'Block') { c.in.gas = 0; c.in.brake = 1; c.in.reverse = false; c.in.steer = 0; return this.move(dt, sub, D); }
    if (this.state === 'Infected') { this.inf = Math.min(1, this.inf + dt / 1.6); c.in.gas = 0; c.in.brake = 0.6; c.in.steer = Math.sin(this.t * 14) * 0.4; if (this.inf >= 1) this.set('Alert'); }
    if (this.state === 'Recovery') { this.inf = Math.max(0, this.inf - dt / 1.4); }
    if (this.think < 0) { this.think = 0.28; others.length = 0; for (const v of g.traffic.V) if (Math.abs(v.x - c.x) + Math.abs(v.z - c.z) < 60) others.push(v); for (const u of K.units) if (u !== this) others.push(u.car); others.push(P); this.see = this.sees(P) || (K.heli.on && K.heli.sees && D < 130); this.radio = Math.max(0, (this.radio || 0) - 0.28); if (this.see) { K.last = { x: P.x, z: P.z, vx: P.vx, vz: P.vz }; K.unseen = 0; }
      const S = this.state; if (S === 'Alert' && this.t > 0.7) this.set('Pursuit'); if (S === 'Pursuit' && !this.see && K.unseen > RULES.lose && !this.radio) this.set('Searching'); if (S === 'Searching') { if (this.see) this.set('Pursuit'); else if (K.unseen > RULES.search) this.set('Lost Target'); } if (S === 'Lost Target') { if (this.see) this.set('Pursuit'); else if (this.t > 5) this.set('Recovery'); }
      if (this.radio > 0 || K.unseen < RULES.lose) K.last = { x: P.x, z: P.z, vx: P.vx, vz: P.vz }; const T = K.last || P; if ((this.state === 'Pursuit' && !(D < 60 && this.see)) || this.state === 'Searching') { if (!d.path || this.t - (this.rt || -9) > 1.4 || d.offPath > 25 || d.remaining() < 12) { const k = this.state === 'Searching' ? (this.slot * 2.1 + Math.floor(this.t / 5)) : 0, r = this.state === 'Searching' ? 45 : 0; if (this.state === 'Pursuit' && this.mark) this.goto(this.mark.x, this.mark.z); else this.goto(T.x + (T.vx || 0) * 0.8 + Math.cos(k) * r, T.z + (T.vz || 0) * 0.8 + Math.sin(k) * r); this.rt = this.t; } }
      if ((this.state === 'Recovery' || this.state === 'Lost Target' || this.state === 'Patrol') && (!d.path || d.remaining() < 25 || d.offPath > 25)) { const e = g.graph.edges[Math.floor(Math.random() * g.graph.edges.length)]; this.goto(e.b.x, e.b.z); }
    }
    if (this.state !== 'Infected') {
      const Q = K.past(LAG[this.model] || 0.4), lag = K.now - Q.t; // reaction time: a driver knows where the player was heading a moment ago, so sudden turns make him overshoot
      let tx, tz, v; const direct = this.state === 'Pursuit' && this.see && (D < 60 || (D < 105 && !g.world.road(P.x, P.z))); if (direct) { // each unit takes its own place: behind, left, right, in front
        const s = P.speed, qs = Math.hypot(Q.vx, Q.vz), fx = qs > 3 ? Q.vx / qs : -Math.sin(P.yaw), fz = qs > 3 ? Q.vz / qs : -Math.cos(P.yaw), side = (c.x - P.x) * -fz + (c.z - P.z) * fx, along = (c.x - P.x) * fx + (c.z - P.z) * fz, pit = K.level >= 2 && s > 13 && Math.abs(side) > 1.6 && Math.abs(side) < 4.2 && along < 0.8 && along > -4.6 && Math.floor(this.t / 2.5 + this.slot) % 3 !== 0, back = P.vf < -1, k = back ? [[5, 0], [4, 3.6], [4, -3.6], [-6, 0], [-6, 3], [8, 2]][this.slot % 6] : pit ? [-1.5, 0] : [[-3, 0], [1, 4.2], [1, -4.2], [9, 2.5], [9, -2.5], [-6, 3]][this.slot % 6], lead = clamp(D / 26, 0.1, 1.0) * Math.min(1, K.level / 3 + 0.5); tx = Q.x + Q.vx * (lag + lead) + fx * k[0] - fz * k[1]; tz = Q.z + Q.vz * (lag + lead) + fz * k[0] + fx * k[1]; v = D < 12 ? Math.max(9, s + 5) : D < 26 ? s + 10 : 60; /* a short rush from behind, from the second star on: full engine and a little more top speed for 1.5 s, then a pause */ this.rush -= dt; if (this.rush < 0 && K.level >= 2 && along < -5 && along > -48 && Math.abs(side) < 9 && s > 12 && !(K.ease > 0) && K.rushing !== this) { this.rush = 9 - K.level * 0.7 + Math.random() * 2; c.burst = 1.5; } d.path = null; if (K.ease > 0) v = Math.min(v, 7);
      } else if (d.path) { d.advance(); const a = d.ahead(8 + c.speed * 0.5); tx = a.x; tz = a.z; d.lane = this.state === 'Pursuit' ? 1 : 3; const wait = this.role === 'cut' && this.mark && Math.hypot(this.mark.x - c.x, this.mark.z - c.z) < 22 && D > 70; v = wait ? 6 : d.roadSpeed(this.state === 'Pursuit' ? (K.ease > 0 ? 9 : 60) : this.state === 'Searching' ? 17 : 10.5); } else { tx = c.x - Math.sin(c.yaw) * 10; tz = c.z - Math.cos(c.yaw) * 10; v = 5; }
      d.steer(dt, tx, tz, v, others, direct ? P : null);
    }
    if (this.slip > 0) { this.slip -= dt; c.in.steer = clamp(c.in.steer + Math.sin(this.t * 7 + this.slot) * 0.9, -1, 1); } this.move(dt, sub, D);
  }
  move(dt, sub, D) {
    const g = this.g, c = this.car, P = g.car, K = g.police; c.flat = this.slip > 0; c.burst = Math.max(0, (c.burst || 0) - dt); c.topK = K.pace * (c.burst > 0 ? 1.09 : 1); const n = D > 115 ? 1 : sub; for (let i = 0; i < n; i++) if (c.step(dt / n)) { c.recover(); } const hit = touch(P, c); if (hit > 0.02) g.bump(P, c, hit);
  }
  set(s) { this.state = s; this.t = 0; this.rt = -9; if (s === 'Infected') this.g.emit('infected', this); }
  draw(fleet, dt, night) { const c = this.car, g = this.g; if (Math.abs(c.x - fleet.look.x) + Math.abs(c.z - fleet.look.z) > 190) return; trail(g.fx, g.world, g.U, c, dt, { k: 0.45 }); const chase = this.state !== 'Patrol' && !(this.state === 'Recovery' && this.inf < 0.5) && !(this.off > 0); const rev = c.vf < -0.4, y = c.by - (c.sink || 0), br = c.in.brake && !rev ? 1 : 0, bc = chase || this.state === 'Patrol' ? 1 : 0.6; fleet.add(this.model, c.x, y, c.z, c.yaw + Math.PI, -c.pitch, -c.roll, null, rev ? 2 : br, bc, this.inf, 0.6 + night); if (this.zap > 0) { const z = this.zap; fleet.decal(c.x, c.z, c.yaw, 3.0, 4.2, 0.9 * z, 0.04, 1.6 * z, 0); for (let i = 0; i < 3; i++) if (Math.random() < z) fleet.flare(c.x + (Math.random() - 0.5) * 2, y + 0.5 + Math.random() * 1.2, c.z + (Math.random() - 0.5) * 4, 1.1, 0.9, 0.15, 1.6); } lamps(fleet, this.model, c, { y, night, brake: br, rev, beacon: bc, inf: this.inf, near: Math.hypot(c.x - fleet.look.x, c.z - fleet.look.z), t: g.t }); fleet.shadow(c.x, c.z, c.yaw, c.hw, c.hl, c.y - g.world.height(c.x, c.z)); }
}

export class Heli {
  constructor(g) { this.g = g; this.on = false; this.a = 0; this.v = [0, 0]; }
  call(P) { if (this.on) { this.leave = false; return; } const a = Math.atan2(-P.vz, -P.vx) || 1; Object.assign(this, { on: true, leave: false, x: P.x + Math.cos(a) * 230, z: P.z + Math.sin(a) * 230, y: 60, yaw: 0, pitch: 0, roll: 0, sx: P.x, sz: P.z, inf: 1, sees: false }); this.v = [0, 0]; }
  step(dt) {
    if (!this.on) return; const g = this.g, P = g.car, K = g.police; let T = this.sees ? P : K.last || P, tx = T.x + (T.vx || 0) * 0.7 + 10, tz = T.z + (T.vz || 0) * 0.7 + 7; if (this.leave) { tx = this.x + (this.x - P.x) * 3 + 40; tz = this.z + (this.z - P.z) * 3 - 60; this.inf = Math.max(0, this.inf - dt / 1.4); if (Math.hypot(this.x - P.x, this.z - P.z) > 260) { this.on = false; return; } }
    const dx = tx - this.x, dz = tz - this.z, D = Math.hypot(dx, dz) || 1, want = Math.min(33, D * 0.9), k = Math.min(1, dt * 1.1); const ax = dx / D * want - this.v[0], az = dz / D * want - this.v[1]; this.v[0] += ax * k; this.v[1] += az * k; this.x += this.v[0] * dt; this.z += this.v[1] * dt; let h = 0; for (const [a, b] of [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]]) h = Math.max(h, g.world.height(this.x + a + this.v[0] * 0.8, this.z + b + this.v[1] * 0.8)); this.y += (Math.max(h, 0) + 19 + Math.sin(g.t * 0.9) * 0.6 - this.y) * Math.min(1, dt * 0.9);
    if (Math.hypot(...this.v) > 2) this.yaw += clamp(wrap(Math.atan2(-this.v[0], -this.v[1]) - this.yaw), -1, 1) * dt * 2.2; const s = Math.sin(this.yaw), c = Math.cos(this.yaw), f = -this.v[0] * s - this.v[1] * c, r = this.v[0] * c - this.v[1] * s; this.pitch += (-f * 0.012 - this.pitch) * dt * 2; this.roll += (-r * 0.016 - this.roll) * dt * 2; this.a += dt * 38;
    // searchlight sweeps to the player; hiding close to tall buildings or under thick trees breaks contact
    const L = Math.hypot(P.x - this.x, P.z - this.z); let hid = 0; g.world.boxGrid.near(P.x, P.z, 5, o => { if (o.top - P.y > 5 && Math.abs(o.x - P.x) < o.r + 3 && Math.abs(o.z - P.z) < o.r + 3) { const px = P.x - o.x, pz = P.z - o.z; if (Math.abs(px * o.c - pz * o.s) < o.hx + 3 && Math.abs(px * o.s + pz * o.c) < o.hz + 3) hid++; } }); this.sees = !this.leave && L < 48 && !(hid && P.speed < 6); if (this.sees) { K.last = { x: P.x, z: P.z, vx: P.vx, vz: P.vz }; K.unseen = 0; } const q = this.sees ? 3.2 : 1.1, sx = T.x + (this.sees ? 0 : Math.cos(g.t * 0.8) * 22), sz = T.z + (this.sees ? 0 : Math.sin(g.t * 1.1) * 22); this.sx += (sx - this.sx) * Math.min(1, dt * q); this.sz += (sz - this.sz) * Math.min(1, dt * q); const R = Math.hypot(this.sx - this.x, this.sz - this.z); if (R > 40) { this.sx = this.x + (this.sx - this.x) / R * 40; this.sz = this.z + (this.sz - this.z) / R * 40; }
    const gy = g.world.height(this.x, this.z); if (this.y - gy < 26 && g.fx.dustK > 0.2 && Math.random() < dt * 14) { const a = Math.random() * 6.283, sf = g.world.surface(this.x, this.z); g.fx.puff(this.x + Math.cos(a) * 5, gy + 0.3, this.z + Math.sin(a) * 5, Math.cos(a) * 9, 0.6, Math.sin(a) * 9, 0.6, 3, 1.1, 0.2, sf === 'water' ? 1 : sf === 'grass' ? 2 : 0); }
  }
  draw(fleet, night) { if (!this.on) return; const Y = this.yaw + Math.PI, s = Math.sin(Y), c = Math.cos(Y); fleet.add('Helicopter', this.x, this.y, this.z, Y, -this.pitch, -this.roll, null, 0, 1, this.inf, 2); { const f = Math.floor(this.g.t * (this.inf > 0.5 ? 5.2 : 4.2)) % 2, r = this.inf > 0.5 || f; fleet.flare(this.x + (f ? 0.7 : -0.7) * c, this.y + 0.2, this.z - (f ? 0.7 : -0.7) * s, 2.0, r ? 1.3 : 0.05, 0.05, r ? 0.04 : 1.2); } fleet.add('Rotor', this.x, this.y + 3.45, this.z, this.a, -this.pitch, -this.roll, null); fleet.add('TailRotor', this.x + 0.2 * c - 5.85 * s, this.y + 2.6, this.z - 0.2 * s - 5.85 * c, Y, 0, 0, null, 0, 0, 0, 0, this.a * 1.7); const gy = this.g.world.height(this.x, this.z); fleet.decal(this.x + 9, this.z - 6, this.a, 5.2, 0.8, 0, 0, 0, 0.35); fleet.decal(this.x + 9, this.z - 6, this.yaw, 1.6, 4.2, 0, 0, 0, 0.35); const k = night ? 1.1 : 0.42, h = this.g.world.height(this.sx, this.sz); fleet.decal(this.sx, this.sz, 0, 6.5, 6.5, k, k * 0.86, k * 0.80, 0); }
}

export class Police {
  constructor(g) { this.g = g; this.units = []; this.heli = new Heli(g); this.reset(); }
  past(d) { const H = this.hist; let i = H.length - 1; while (i > 0 && this.now - H[i].t < d) i--; return H[i] || { ...this.g.car, t: this.now }; }
  reset() { this.units.length = 0; this.busy = new Map(); this.stars = 0; this.ease = 0; this.plan_ = 0; this.hist = []; this.now = 0; this.level = 0; this.cap = 0; this.heat = 0; this.active = false; this.unseen = 0; this.last = null; this.jam = 0; this.pace = 1; this.spawnT = 0; this.heli.on = false; }
  start(cap, level = 1) { this.active = true; this.cap = cap; this.heat = Math.max(this.heat, level); this.spawnT = 1.5; this.unseen = 0; this.last = { x: this.g.car.x, z: this.g.car.z }; }
  // a pursuit of the violet car: one star in the moment it is seen, one more with every wave, never more than five. Chapter limits do not count here
  startPulse() { this.stars = 1; this.start(5, 1); this.level = 1; this.spawnT = 0; }
  addStar() { if (this.stars) this.stars = Math.min(5, this.stars + 1); }
  // the signal is cut: no more stars from waves; what is left cools down like any pursuit
  endPulse(cap) { if (!this.stars) return; this.heat = Math.min(this.stars, cap) + 0.2; this.cap = cap; this.stars = 0; }
  // where the player will be in t seconds: along his road if he is on one, straight on if not
  path() {
    const g = this.g, P = this.last && this.unseen > 1.5 ? this.last : g.car, v = Math.hypot(P.vx || 0, P.vz || 0), out = []; let q = v > 5 ? g.graph.near(P.x, P.z, 14, Math.atan2(-P.vx, -P.vz)) : null; if (q && q.d > 12) q = null;
    if (!q) { for (let t = 1; t <= 10; t++) { const k = Math.min(t, 1 + t * 0.6); out.push([P.x + (P.vx || 0) * k, P.z + (P.vz || 0) * k]); } return out; }
    let e = q.e, s = q.s; const sp = clamp(v, 14, 38); for (let t = 1; t <= 10; t++) { s += sp; let n = 0; while (s > e.len && n++ < 6) { s -= e.len; const p = e.at(e.len); let b = null; for (const o of e.b.out) { if (o === e.rev && e.b.out.length > 1) continue; const r = o.at(4), k = r.dx * p.dx + r.dz * p.dz + (o.r === e.r ? 0.15 : 0); if (!b || k > b.k) b = { k, o }; } if (!b) break; e = b.o; } const p = e.at(Math.min(s, e.len)); out.push([p.x, p.z]); } return out;
  }
  // roles: the nearest unit hangs on, the others take places on the road ahead that they can reach before the player does
  roles() {
    const U = this.units.filter(u => u.state === 'Pursuit' || u.state === 'Alert').sort((a, b) => a.dist - b.dist), W = this.path(), taken = []; U.forEach((u, i) => { u.slot = i; const stay = i === 0 || (i === 1 && this.level < 3); if (stay || this.level < 2) { u.role = 'chase'; const k = Math.min(3, Math.floor(u.dist / 45)); u.mark = { x: W[k][0], z: W[k][1] }; return; }
      let b = null; for (let t = 1; t < W.length; t++) { const [x, z] = W[t], d = Math.hypot(x - u.car.x, z - u.car.z) * 1.25, need = d / 36; if (need > t + 2.5 || taken.some(q => Math.hypot(q[0] - x, q[1] - z) < 32)) continue; const s = Math.abs(t - 4.5) + Math.max(0, need - t) * 2; if (!b || s < b.s) b = { s, x, z }; } u.role = b ? 'cut' : 'flank'; if (b) taken.push([b.x, b.z]); u.mark = b || { x: W[2][0], z: W[2][1] }; });
  }
  // End of a chase: the virus is gone, blue light returns, units drive away and leave out of view
  cleanse() { this.active = false; this.stars = 0; this.heat = 0; this.level = 0; this.jam = 0; for (const u of this.units) u.set('Recovery'); this.heli.leave = true; this.g.emit('cleansed'); }
  // Normal patrols near the villain catch the virus
  pulse(x, z, r) { const V = this.g.traffic.V; for (let i = V.length - 1; i >= 0; i--) { const v = V[i]; if (!v.police || v.loose || Math.hypot(v.x - x, v.z - z) > r) continue; if (this.convert(v)) V.splice(i, 1); } for (const u of this.units) if (u.inf < 1 && u.state === 'Recovery' && Math.hypot(u.car.x - x, u.car.z - z) < r) u.set('Infected'); }
  convert(v) { if (this.units.filter(u => u.state !== 'Block').length >= (this.maxUnits || 5)) return null; const u = new Unit(this.g, 'PoliceCar', v.x, v.z, v.yaw, 0); u.car.vx = v.vx; u.car.vz = v.vz; u.slot = this.units.length; u.conv = true; u.set('Infected'); this.units.push(u); return u; }
  step(dt, sub) {
    const g = this.g, P = g.car; this.now += dt; if (!this.hist.length || this.now - this.hist.at(-1).t > 0.08) { this.hist.push({ t: this.now, x: P.x, z: P.z, vx: P.vx, vz: P.vz }); if (this.hist.length > 14) this.hist.shift(); } if (this.active) {
      this.unseen += dt; const seen = this.unseen < 1; this.heat = clamp(this.heat + dt * (seen ? 0.030 : this.unseen > RULES.lose ? -0.05 : 0), 0.5, 5.4); if (this.stars) { this.level = this.stars; this.heat = this.stars; } else this.level = Math.min(this.cap, clamp(Math.floor(this.heat), 1, 5)); this.ease = Math.max(0, this.ease - dt); if ((this.plan_ -= dt) < 0) { this.plan_ = 0.4; this.roles(); } const plan = PLAN[this.level], have = this.units.filter(u => u.state !== 'Recovery' && u.state !== 'Block'); this.spawnT -= dt;
      if (this.spawnT < 0 && have.length < Math.min(plan.length, this.maxUnits || 5)) { this.spawnT = this.level > 3 ? 1.0 : 1.5; const need = [...plan]; for (const u of have) { const i = need.indexOf(u.model); if (i >= 0) need.splice(i, 1); } this.spawn(need[0] || 'PoliceCar'); }
      if (this.level >= 5 && !this.heli.on) this.heli.call(P); if (this.heli.on && !this.heli.leave && (this.level < 5 || (!this.stars && this.unseen > RULES.search))) this.heli.leave = true;
      // boxed in: two or more cars around a standing player
      const close = have.filter(u => u.dist < 7.5).length; this.jam = close >= (this.level > 1 ? 2 : 1) && P.speed < 2.2 ? this.jam + dt : Math.max(0, this.jam - dt * 1.5); if (this.jam > RULES.arrest) { this.jam = 0; g.emit('blocked'); }
    }
    this.heli.step(dt); const touchd = this.units; for (let i = 0; i < touchd.length; i++) for (let j = i + 1; j < touchd.length; j++) touch(touchd[i].car, touchd[j].car);
    for (let i = this.units.length - 1; i >= 0; i--) { const u = this.units[i]; u.step(dt, sub); const out = !g.inView(u.car.x, u.car.z, 1.25); if (out && ((u.state === 'Recovery' && u.dist > 70) || u.dist > 270 || ((u.d.tries || 0) > 4 && u.dist > 60))) { if (u.d.path) for (const e of u.d.path) this.busy.set(e, Math.max(0, (this.busy.get(e) || 1) - 1)); this.units.splice(i, 1); } }
  }
  // Reinforcements join on a road outside the picture, never in front of the player
  spawn(model) { const g = this.g, P = g.car, dx = P.speed > 4 ? P.vx / P.speed : -Math.sin(P.yaw), dz = P.speed > 4 ? P.vz / P.speed : -Math.cos(P.yaw); for (let k = 0; k < 24; k++) { const a = Math.random() * 6.283, D = RULES.spawnMin + Math.random() * (RULES.spawnMax - RULES.spawnMin), q = g.graph.near(P.x + Math.cos(a) * D, P.z + Math.sin(a) * D, 35); if (!q) continue; const p = g.graph.lane(q.e, q.s), ex = p.x - P.x, ez = p.z - P.z, L = Math.hypot(ex, ez); const f = (ex * dx + ez * dz) / L; if (L < RULES.spawnMin || f > 0.86 || (k < 12 && f < 0.1) || g.inView(p.x, p.z, 1.3)) continue; if (g.traffic.V.some(v => Math.hypot(v.x - p.x, v.z - p.z) < 14)) continue; const u = new Unit(g, model, p.x, p.z, p.yaw, 1); u.set('Alert'); u.radio = 9; this.units.push(u); g.emit('unit', u); return u; } return null; }
  chasing() { return this.units.some(u => u.state === 'Pursuit' || u.state === 'Alert' || u.state === 'Infected'); }
  draw(fleet, dt, night) { for (const u of this.units) u.draw(fleet, dt, night); this.heli.draw(fleet, night); }
  lights(out, t) { for (const u of this.units) { const c = u.car, f = (t * 5.2) % 1, k = 1; const col = u.inf > 0.5 ? [2.3 * (1 - f * 0.75), 0.02, 0.02] : Math.floor(t * 4.2) % 2 ? [1.6, 0.03, 0.03] : [0.05, 0.25, 2.2]; out.push({ x: c.x, y: c.y + 2.2, z: c.z, r: 13, c: col.map(q => q * k), d: u.dist }); } if (this.heli.on) out.push({ x: this.heli.sx, y: this.g.world.height(this.heli.sx, this.heli.sz) + 5, z: this.heli.sz, r: 12, c: this.heli.inf > 0.5 ? [1.3, 0.95, 0.9] : [1.2, 1.2, 1.1], d: 5 }); }
}
