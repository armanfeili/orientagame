// Deformed ground (v0.16): a height map of what wheels have done to soft ground, 8 cm per point, around the car.
// Wheels press a channel, push the sand up at both sides and, in a slide, plough it to the outside. The ground shader reads this map: slopes, shade inside the channel, packed and loose sand.
// What leaves the window is kept in small pieces and comes back when the car returns, up to a fixed amount of memory (the oldest pieces go first). Nothing disappears behind the car.
import * as THREE from 'three';
import { clamp } from './util.js';
export const SPAN = 128, HMAX = 0.18; const C = 32; // metres of the window, largest height in metres, points per piece
export const RUT_GLSL = `uniform sampler2D uRut;uniform vec3 uRc;vec4 rutT(vec2 p){ return textureLod(uRut,p/${SPAN.toFixed(1)},0.); } float rutH(vec2 p){ return (rutT(p).r-.50196)*${(2 * HMAX).toFixed(3)}; }`;
const h2 = (a, b) => { let n = Math.imul(a, 374761393) + Math.imul(b, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
export class RutField {
  constructor(n) { this.U = { uRut: { value: null }, uRc: { value: new THREE.Vector3(1e6, 1e6, 0.1) } }; this.store = new Map(); this.max = 2400; this.stamps = 0; this.resize(n); }
  resize(n) {
    if (this.n === n) return; if (this.n) { this.store.clear(); this.tex.dispose(); } this.n = n; this.c = SPAN / n; this.m = n / C; this.px = new Uint8Array(n * n * 4); for (let i = 0; i < n * n * 4; i += 4) this.px[i] = 128; this.slot = new Array(this.m * this.m).fill(undefined); this.o = null;
    const t = this.tex = new THREE.DataTexture(this.px, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; this.fresh = true; t.onUpdate = () => { this.fresh = false; t.clearUpdateRanges(); }; this.U.uRut.value = t; this.U.uRc.value.z = this.c;
  }
  mark(row, i0, i1) { this.dirty = true; if (this.fresh) return; const T = this.tex; if (T.updateRanges.length > 700) { T.clearUpdateRanges(); this.fresh = true; } else T.addUpdateRange((row * this.n + i0) * 4, (i1 - i0 + 1) * 4); }
  // the window moves in whole pieces; only pieces that hold something are written
  follow(x, z) {
    const m = this.m, L = C * this.c, ox = Math.round(x / L) - m / 2, oz = Math.round(z / L) - m / 2; this.U.uRc.value.set((ox + m / 2) * L, (oz + m / 2) * L, this.c);
    if (!this.o || this.o[0] !== ox || this.o[1] !== oz) { this.o = [ox, oz]; for (let j = oz; j < oz + m; j++) for (let i = ox; i < ox + m; i++) { const s = ((j % m) + m) % m * m + ((i % m) + m) % m, k = i * 65536 + j, was = this.slot[s]; if (was === k) continue; const P = this.store.get(k); if (P || was !== undefined && this.store.has(was) || this.used?.has(s)) this.show(s, P); this.slot[s] = k; } }
    if (this.dirty) { this.tex.needsUpdate = true; this.dirty = false; }
  }
  show(s, P) { const n = this.n, x0 = s % this.m * C, y0 = Math.floor(s / this.m) * C, U = this.used ||= new Set(); for (let j = 0; j < C; j++) { const o = ((y0 + j) * n + x0) * 4; if (P) this.px.set(P.d.subarray(j * C * 4, (j + 1) * C * 4), o); else for (let i = 0; i < C * 4; i += 4) { this.px[o + i] = 128; this.px[o + i + 1] = this.px[o + i + 2] = this.px[o + i + 3] = 0; } this.mark(y0 + j, x0, x0 + C - 1); } P ? U.add(s) : U.delete(s); }
  piece(i, j) { const k = i * 65536 + j; let P = this.store.get(k); if (!P) { P = { d: new Uint8Array(C * C * 4) }; for (let q = 0; q < P.d.length; q += 4) P.d[q] = 128; if (this.store.size >= this.max) for (const [q, v] of this.store) { if (v.t < this.stamps - 4000) { this.store.delete(q); break; } } this.store.set(k, P); } else if (P.t < this.stamps - 500) { this.store.delete(k); this.store.set(k, P); } P.t = this.stamps; return P; }
  // one wheel from a to b. w: half width, d: depth in metres, s: signed slide (right positive), dirX, dirZ: way, run: metres rolled (tread), wet: 0..1
  stamp(ax, az, bx, bz, w, d, s, run, wet) {
    if (!this.o) return; const c = this.c, L = Math.hypot(bx - ax, bz - az); if (L < 1e-3) return; const ux = (bx - ax) / L, uz = (bz - az) / L, as = Math.min(1, Math.abs(s)), bank = 0.27 + 0.18 * as, R = w + bank * 1.9 + c, n = this.n, m = this.m; this.stamps++;
    const i0 = Math.floor((Math.min(ax, bx) - R) / c), i1 = Math.floor((Math.max(ax, bx) + R) / c), j0 = Math.floor((Math.min(az, bz) - R) / c), j1 = Math.floor((Math.max(az, bz) + R) / c), I0 = this.o[0] * C, J0 = this.o[1] * C; let P = null, pi = NaN, pj = NaN;
    for (let j = j0; j <= j1; j++) { if (j < J0 || j >= J0 + n) continue; const rj = ((j % n) + n) % n; let lo = 1e9, hi = -1;
      for (let i = i0; i <= i1; i++) {
        if (i < I0 || i >= I0 + n) continue; const x = (i + 0.5) * c - ax, z = (j + 0.5) * c - az, t = x * ux + z * uz; if (t < -c * 0.6 || t > L + c * 0.6) continue; const l = -x * uz + z * ux, r = Math.abs(l), out = r - w; if (out > bank * 1.9) continue; const gr = h2(i, j);
        const ci = Math.floor(i / C), cj = Math.floor(j / C); if (ci !== pi || cj !== pj) { P = this.piece(ci, cj); pi = ci; pj = cj; (this.used ||= new Set()).add(((cj % m) + m) % m * m + ((ci % m) + m) % m); } const q = ((j - cj * C) * C + (i - ci * C)) * 4, D = P.d, h0 = (D[q] - 128) / 127 * HMAX; let h, k = D[q + 1], loose = D[q + 2];
        if (out <= 0) { const u = r / w, tread = 0.13 * Math.sin((run + t) * 22 + (l > 0 ? 1 : -1) * u * 2.4) * (1 - as) * wet, floor = -d * ((1 - u * u) * 0.80 + 0.12 + tread + (gr - 0.5) * (0.34 + 0.40 * as)); /* dry sand slides back: a soft trough with a crumbled floor; only wet sand keeps the tread */ h = Math.min(h0 * 0.55, floor); if (h0 < -d * 0.7) h = Math.max(-HMAX, Math.min(h, h0 - d * 0.10)); k = Math.max(k, 150 + 90 * (1 - as) + gr * 14); loose = loose * 0.3 + 160 * as; }
        else { const u = out / bank, side = s * l > 0 ? 1 + 1.25 * as : 1 - 0.55 * as, hill = d * 0.62 * side * (u < 0.55 ? Math.sin(Math.min(1, u / 0.5) * 1.5708) : Math.max(0, 1 - (u - 0.55) / (1.30 * (0.6 + 0.4 * side)))) * (0.70 + 0.60 * gr); if (hill < 0.004) continue; h = h0 < -0.03 ? h0 * 0.62 + hill * 0.5 : Math.max(h0, hill); k = k * (1 - 0.6 * Math.min(1, hill * 18)); loose = Math.max(loose, Math.min(255, 90 + hill * 2200)); }
        D[q] = clamp(Math.round(128 + h / HMAX * 127), 0, 255); D[q + 1] = k; D[q + 2] = loose; D[q + 3] = Math.max(D[q + 3] * 0.6, wet * 255); const ri = ((i % n) + n) % n, o = (rj * n + ri) * 4; this.px[o] = D[q]; this.px[o + 1] = D[q + 1]; this.px[o + 2] = D[q + 2]; this.px[o + 3] = D[q + 3]; if (ri < lo) lo = ri; if (ri > hi) hi = ri;
      } if (hi >= 0) hi - lo > n / 2 ? this.mark(rj, 0, n - 1) : this.mark(rj, lo, hi); }
  }
  // depth in metres at a place, for tests and for wheels that cross old ruts
  height(x, z) { const i = Math.floor(x / this.c), j = Math.floor(z / this.c), ci = Math.floor(i / C), cj = Math.floor(j / C), P = this.store.get(ci * 65536 + cj); return P ? (P.d[((j - cj * C) * C + (i - ci * C)) * 4] - 128) / 127 * HMAX : 0; }
  clear() { this.store.clear(); this.used = new Set(); this.slot.fill(undefined); for (let i = 0; i < this.px.length; i += 4) { this.px[i] = 128; this.px[i + 1] = this.px[i + 2] = this.px[i + 3] = 0; } this.tex.clearUpdateRanges(); this.fresh = this.dirty = true; }
}
