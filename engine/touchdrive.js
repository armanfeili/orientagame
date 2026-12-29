// The two-halves touch control (v0.16.2). No DOM here, so tests can drive it with their own clock.
//   FORWARD    no finger: straight on. One finger: on and to its side. Always the normal case
//   BACK       both thumbs held on purpose: brake, and at once after the stop backwards. While the car goes back, one thumb left on the glass steers it: left thumb = back and to the left, right thumb = back and to the right
//   In the moment the last finger leaves the glass everything is as at the start: straight on. The next finger steers forwards again
// Thumbs that overlap for a moment while changing sides are not a wish to go back: the side touched last steers.
// Drift: a short tap on one side and then at once the other side held. The tap is passed on to the car (`tap`), which swings its weight and lets the rear go (see car.js)
export const DRIVE = { FORWARD: 'FORWARD', BACK: 'BACK' };
export const HOLD = { both: 0.20, together: 0.07 }; // seconds; two thumbs put down almost together brake at once
export const TAP = { min: 25, max: 300, gap: 320 }; // milliseconds: length of the tap, pause until the other side
const other = s => s === 'l' ? 'r' : 'l';
export class TouchDrive {
  constructor() { this.F = new Map(); this.reset(); }
  reset() { this.F.clear(); this.state = DRIVE.FORWARD; this.bothT = 0; this.v = 0; this.gap = 1e9; this.tap = null; this.swing = 0; this.wait = null; }
  sides() { let l = null, r = null; for (const f of this.F.values()) if (f.side === 'l') { if (!l || f.t0 > l.t0) l = f; } else if (!r || f.t0 > r.t0) r = f; return { l, r }; }
  down(id, side, t) {
    this.F.set(id, { side, t0: t }); const { l, r } = this.sides(); if (l && r) { this.gap = Math.abs(l.t0 - r.t0); this.bothT = 0; } if (this.state === DRIVE.BACK) return;
    const T = this.tap, o = side === 'l' ? r : l; if (T && T.side === other(side) && t - T.t <= TAP.gap) this.swing = side === 'r' ? 1 : -1; else if (o && t - o.t0 > 60 && t - o.t0 <= TAP.max) this.wait = { side, f: o }; /* the first thumb is still down: it counts as a tap if it leaves soon */ this.tap = null;
  }
  move(id, side, t) { const f = this.F.get(id); if (!f || f.side === side) return; f.side = side; f.t0 = t ?? f.t0 + 1; f.moved = true; this.bothT = 0; this.gap = 1e9; }
  up(id, t, cancelled) {
    const f = this.F.get(id); if (!f) return; this.F.delete(id); if (!this.F.size) { const back = this.state === DRIVE.BACK; this.state = DRIVE.FORWARD; this.bothT = 0; this.tap = !back && !cancelled && !f.moved && t - f.t0 >= TAP.min && t - f.t0 <= TAP.max ? { side: f.side, t } : null; }
    else if (this.wait && this.wait.f === f && this.state === DRIVE.FORWARD && !cancelled && t - f.t0 <= TAP.max + 120) this.swing = this.wait.side === 'r' ? 1 : -1; this.wait = null;
  }
  // called once per simulation step: writes steering, gas and brake for the car
  read(I, vf, dt = 1 / 60) {
    this.v = vf; const { l, r } = this.sides(), s = (r ? 1 : 0) - (l ? 1 : 0); I.flick = 0; I.tap = 0; I.reverse = false; I.gas = 1; I.brake = 0;
    if (this.state === DRIVE.FORWARD && l && r) { this.bothT += dt; if (this.bothT >= (this.gap < 70 ? HOLD.together : HOLD.both)) { this.state = DRIVE.BACK; this.swing = 0; this.wait = null; } else { I.steer = this.gap < 70 ? 0 : r.t0 >= l.t0 ? 1 : -1; return; } }
    if (this.state === DRIVE.BACK) { I.gas = 0; I.brake = 1; I.reverse = true; I.steer = vf > 4 ? s * 0.4 : s; return; }
    this.bothT = 0; I.steer = s; if (this.swing) { if (s === this.swing) I.tap = this.swing; this.swing = 0; }
  }
}
