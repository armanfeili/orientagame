// Touch and keyboard. Two touch modes, chosen in the menu and kept in this browser:
//  halves:  see touchdrive.js: no finger drives on, one half steers, both halves brake and go back until every finger is up
//  buttons: left and right buttons on one side (slide between them), gas and brake pedals on the other side; can be mirrored for left-handed players
// Keyboard: four arrow keys (or WASD), Space for the tool, C to change the tool.
import { TouchDrive } from './touchdrive.js';
export class Input {
  constructor(view, on) {
    Object.assign(this, { keys: new Set(), touches: new Map(), touch: matchMedia('(pointer:coarse)').matches, on, mode: 'halves', lefty: false, zones: null, halves: new TouchDrive() }); const K = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', KeyA: 'l', KeyD: 'r', KeyW: 'u', KeyS: 'd' };
    addEventListener('keydown', e => { if (on.key?.(e)) { e.preventDefault(); return; } const k = K[e.code]; if (!k || !on.active()) return; e.preventDefault(); this.touch = false; this.keys.add(k); on.first?.(); }); addEventListener('keyup', e => this.keys.delete(K[e.code])); addEventListener('blur', () => this.clear()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
    const set = e => this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY }), H = this.halves, side = e => e.clientX < innerWidth / 2 ? 'l' : 'r', near = (e, s) => Math.abs(e.clientX - innerWidth / 2) < 14 ? H.F.get(e.pointerId)?.side || s : s; // 14 px of play at the middle line
    view.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || !on.active()) return; e.preventDefault(); this.touch = true; set(e); H.down(e.pointerId, side(e), e.timeStamp); this.mini = on.mini?.(e) ? { id: e.pointerId, t: e.timeStamp, x: e.clientX, y: e.clientY } : null; on.first?.(); }); addEventListener('pointermove', e => { if (this.touches.has(e.pointerId)) { set(e); H.move(e.pointerId, near(e, side(e)), e.timeStamp); } }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(n, e => { const M = this.mini; if (!this.touches.delete(e.pointerId)) return; H.up(e.pointerId, e.timeStamp, n !== 'pointerup'); if (M && M.id === e.pointerId) { this.mini = null; if (n === 'pointerup' && e.timeStamp - M.t < 400 && Math.hypot(e.clientX - M.x, e.clientY - M.y) < 14 && !this.touches.size) on.map(); } }); view.addEventListener('click', e => { if (e.pointerType === 'mouse' && on.active() && on.mini?.(e)) on.map(); }); /* a short touch on the small map opens the big one; a finger that stays there steers as everywhere else */
    // The list of real fingers from touch events removes any finger whose "up" got lost
    const sync = e => { if (e.touches.length === 0) for (const id of [...this.touches.keys()]) { this.touches.delete(id); H.up(id, e.timeStamp, true); } }; for (const n of ['touchend', 'touchcancel']) addEventListener(n, sync, { passive: true }); for (const n of ['touchstart', 'touchmove']) view.addEventListener(n, e => e.preventDefault(), { passive: false }); for (const n of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart']) addEventListener(n, e => e.preventDefault());
  }
  clear() { this.keys.clear(); this.touches.clear(); this.halves.reset(); }
  // buttons mode: which control is under a finger. A wide margin around each pair keeps the thumb "on" while it slides
  pick(p) { const Z = this.zones; if (!Z) return null; const m = 34; for (const [k, r] of Object.entries(Z)) if (p.x > r.left - m && p.x < r.right + m && p.y > r.top - m && p.y < r.bottom + m) return k === 'steer' ? (p.x < (r.left + r.right) / 2 ? 'l' : 'r') : (p.x < (r.left + r.right) / 2) !== this.lefty ? 'b' : 'g'; return null; }
  read(I, c) {
    I.flick = 0; I.tap = 0;
    if (!this.touch) { const k = this.keys; I.steer = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0); I.brake = k.has('d') ? 1 : 0; I.gas = k.has('u') && !I.brake ? 1 : 0; I.reverse = true; return; }
    const H = this.held = new Set(); if (this.mode === 'buttons') { for (const p of this.touches.values()) { const k = this.pick(p); if (k) H.add(k); } I.steer = (H.has('r') ? 1 : 0) - (H.has('l') ? 1 : 0); I.brake = H.has('b') ? 1 : 0; I.gas = H.has('g') && !I.brake ? 1 : 0; I.reverse = true; return; }
    if (this.mode === 'halves') this.halves.read(I, c?.vf ?? 0);
  }
}
