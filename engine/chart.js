// The big map: opens with a touch on the small one (or M), can be moved with one finger, enlarged with two, and shows where everybody is: the player, the violet car, the police and the helicopter.
// It only reads the game. The game stands still while the map is open
import { clamp } from './util.js';
const $ = i => document.getElementById(i), MAX = 9;
export const MARK = { me: '#ffffff', violet: '#c05cff', police: '#4aa3ff', bad: '#ff3b45', heli: '#ff8a3a', repair: '#35d07f' };
export class Chart {
  constructor(ui) {
    this.ui = ui; this.z = 1; this.x = 0.5; this.y = 0.5; this.P = new Map(); const B = this.board = $('board'); this.paper = B.querySelector('canvas'); this.top = $('marks'); this.ctx = this.top.getContext('2d'); let moved = 0, tap = 0;
    const at = e => { const r = B.getBoundingClientRect(); return { x: (e.clientX - r.x) / r.width, y: (e.clientY - r.y) / r.height }; }, mid = () => { const L = [...this.P.values()]; return { x: L.reduce((s, p) => s + p.x, 0) / L.length, y: L.reduce((s, p) => s + p.y, 0) / L.length, d: L.length > 1 ? Math.hypot((L[0].x - L[1].x) * 1.45, L[0].y - L[1].y) : 0 }; };
    B.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; e.preventDefault(); if (!this.P.size) moved = 0; this.P.set(e.pointerId, at(e)); B.setPointerCapture?.(e.pointerId); });
    B.addEventListener('pointermove', e => { if (!this.P.has(e.pointerId)) return; const a = mid(); this.P.set(e.pointerId, at(e)); const b = mid(); moved += Math.abs(b.x - a.x) + Math.abs(b.y - a.y); this.x -= (b.x - a.x) / this.z; this.y -= (b.y - a.y) / this.z; if (a.d > 0.02 && b.d > 0.02) this.zoom(b.d / a.d, b); else this.place(); });
    for (const n of ['pointerup', 'pointercancel']) B.addEventListener(n, e => { if (!this.P.delete(e.pointerId) || this.P.size || moved > 0.02 || n !== 'pointerup') return; if (e.timeStamp - tap < 320) { this.zoom(this.z < 3 ? 2.2 : 1 / MAX, at(e)); tap = 0; } else tap = e.timeStamp; });
    B.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0016), at(e)); }, { passive: false }); $('zin').onclick = () => this.zoom(1.7); $('zout').onclick = () => this.zoom(1 / 1.7); $('zme').onclick = () => { const p = this.where(); this.z = Math.max(this.z, 3.5); [this.x, this.y] = [p.x, p.y]; this.place(); };
  }
  norm(x, z) { const w = this.ui.g.world; return { x: (x - w.x0) / w.W, y: (z - w.z0) / w.H }; }
  where() { const c = this.ui.g.car; return this.norm(c.x, c.z); }
  // the point under the fingers stays where it is
  zoom(k, p = { x: 0.5, y: 0.5 }) { const z = clamp(this.z * k, 1, MAX), wx = this.x + (p.x - 0.5) / this.z, wy = this.y + (p.y - 0.5) / this.z; this.z = z; this.x = wx - (p.x - 0.5) / z; this.y = wy - (p.y - 0.5) / z; this.place(); }
  // everybody who matters, nearest things last so that they lie on top
  list() {
    const g = this.ui.g, L = [], add = (k, x, z, yaw) => L.push({ k, ...this.norm(x, z), yaw }); for (const q of g.hazards.repair) add('repair', q.x, q.z); for (const v of g.traffic.V) if (v.police) add('police', v.x, v.z, v.yaw); for (const u of g.police.units) add(u.inf > 0.5 ? 'bad' : 'police', u.car.x, u.car.z, u.car.yaw); if (g.police.heli.on) add('heli', g.police.heli.x, g.police.heli.z); if (g.villain.on) add('violet', g.villain.car.x, g.villain.car.z, g.villain.car.yaw); add('me', g.car.x, g.car.z, g.car.yaw); return L;
  }
  // when it opens, the map shows the player and everybody who is after him or whom he is after, as large as they fit
  open() {
    const L = this.list().filter(q => q.k !== 'repair' && !(q.k === 'police' && !this.ui.g.police.active)), me = L[L.length - 1]; this.P.clear(); if (L.length < 2) { this.z = 2.2; this.x = me.x; this.y = me.y; } else { const near = L.filter(q => q.k === 'violet' || q.k === 'me' || Math.hypot(q.x - me.x, (q.y - me.y) * 0.69) < 0.16), X = near.map(q => q.x), Y = near.map(q => q.y), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y); this.x = (a + b) / 2; this.y = (c + d) / 2; this.z = clamp(0.72 / Math.max(b - a, d - c, 0.01), 1, 5); }
    const t = this.ui.t, K = $('legend'); K.replaceChildren(...['me', 'violet', 'bad', 'police', 'heli', 'repair'].map(k => { const l = document.createElement('li'), i = document.createElement('i'); i.style.background = MARK[k]; i.className = k; l.append(i, t.marks[k]); return l; })); $('zme').setAttribute('aria-label', t.marks.me); this.place();
  }
  place() {
    const h = 0.5 / this.z; this.x = clamp(this.x, h, 1 - h); this.y = clamp(this.y, h, 1 - h); this.paper.style.transform = `translate(${(0.5 - this.x * this.z) * 100}%,${(0.5 - this.y * this.z) * 100}%) scale(${this.z})`; this.ui.tidy(); this.draw();
  }
  screen(q) { return { x: (q.x - this.x) * this.z + 0.5, y: (q.y - this.y) * this.z + 0.5 }; }
  draw() {
    const r = this.board.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1), W = Math.round(r.width * k), H = Math.round(r.height * k), c = this.top, x = this.ctx; if (!W) return; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, r.width, r.height); const t = performance.now() / 1000, u = this.ui.calmMap ? 1 : 1 + 0.5 * (t * 0.9 % 1), seen = this.shown = {};
    for (const q of this.list()) {
      const p = this.screen(q), X = p.x * r.width, Y = p.y * r.height, big = q.k === 'me' || q.k === 'violet', R = q.k === 'me' ? 12 : q.k === 'violet' ? 10 : q.k === 'heli' ? 9 : q.k === 'repair' ? 5 : 7.5; if (X < -R || Y < -R || X > r.width + R || Y > r.height + R) { if (!big) continue; } const E = 13, ex = clamp(X, E, r.width - E), ey = clamp(Y, E, r.height - E); (seen[q.k] ||= []).push([Math.round(ex), Math.round(ey)]); x.save(); x.translate(ex, ey);
      if (big) { x.beginPath(); x.arc(0, 0, R * (u + 0.35), 0, 7); x.strokeStyle = MARK[q.k]; x.globalAlpha = 1.5 - u; x.lineWidth = 3; x.stroke(); x.globalAlpha = 1; } x.fillStyle = MARK[q.k]; x.strokeStyle = '#17130f'; x.lineWidth = 2.5; x.lineJoin = 'round'; x.beginPath();
      if (q.k === 'me') { x.rotate(-q.yaw); x.moveTo(0, -R); x.lineTo(R * 0.72, R * 0.8); x.lineTo(0, R * 0.38); x.lineTo(-R * 0.72, R * 0.8); x.closePath(); } else if (q.k === 'violet') { x.rotate(Math.PI / 4); x.rect(-R * 0.72, -R * 0.72, R * 1.44, R * 1.44); } else x.arc(0, 0, R, 0, 7); x.fill(); x.stroke(); if (q.k === 'heli') { x.beginPath(); x.moveTo(-5, -5); x.lineTo(5, 5); x.moveTo(5, -5); x.lineTo(-5, 5); x.lineWidth = 2; x.stroke(); } x.restore();
    }
  }
}
