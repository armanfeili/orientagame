// Small shared helpers. Units are metres; x grows east, z grows south.
export function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
export function noise(x, y) { const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v; }
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// Noise comes from one small texture: R random lattice, G foam cells, B soft clouds, A fine grain. One lookup replaces four hash calls per octave
export const NOISE_GLSL = `uniform sampler2D uNz;float h21(vec2 p){p=fract(p*vec2(.1234,.3456));p+=dot(p,p+45.32);return fract(p.x*p.y*13.7);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(uNz,(i+f+.5)/256.,0.).r;}
float vf(vec2 p){return vn(mat2(.8,.6,-.6,.8)*p)*.55+vn(mat2(.28,.96,-.96,.28)*p*2.7)*.45;}`;
export function noisePixels() {
  const N = 256, R = rng(9), d = new Uint8Array(N * N * 4), C = 22, S = N / C, P = []; for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) P.push([(i + 0.1 + R() * 0.8) * S, (j + 0.1 + R() * 0.8) * S]);
  const per = (x, y, c, s) => { const g = (i, j) => hash(((i % c) + c) % c + s, ((j % c) + c) % c); const X = x / N * c, Y = y / N * c, i = Math.floor(X), j = Math.floor(Y); let u = X - i, v = Y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let a = 1e9, b = 1e9; const ci = Math.floor(x / S), cj = Math.floor(y / S); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const q = P[((cj + j + C) % C) * C + (ci + i + C) % C], dx = Math.abs(q[0] - x), dy = Math.abs(q[1] - y), D = Math.hypot(Math.min(dx, N - dx), Math.min(dy, N - dy)); if (D < a) { b = a; a = D; } else if (D < b) b = D; } const k = (y * N + x) * 4; d[k] = R() * 255; d[k + 1] = (1 - clamp((b - a) / (S * 0.55), 0, 1)) * 255; d[k + 2] = (per(x, y, 5, 0) * 0.5 + per(x, y, 11, 50) * 0.3 + per(x, y, 24, 90) * 0.2) * 255; d[k + 3] = (per(x, y, 64, 7) * 0.6 + R() * 0.4) * 255; }
  return { data: d, size: N };
}
export async function inflate(b64) {
  const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}
// Uniform grid for collision and visibility. Every object remembers its cells, so moving or removing it leaves no stale entries
export class Grid {
  constructor(cell, tag = '_g' + (Grid.n = (Grid.n || 0) + 1)) { this.c = cell; this.m = new Map(); this.tag = tag; }
  key(i, j) { return (i + 4096) * 8192 + j + 4096; }
  add(o, x, z, r = 0) { const c = this.c, K = o[this.tag] ||= []; for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const k = this.key(i, j); if (K.includes(k)) continue; let l = this.m.get(k); if (!l) this.m.set(k, l = []); l.push(o); K.push(k); } }
  remove(o) { for (const k of o[this.tag] || []) { const l = this.m.get(k), i = l ? l.indexOf(o) : -1; if (i >= 0) { l[i] = l[l.length - 1]; l.pop(); } } if (o[this.tag]) o[this.tag].length = 0; }
  move(o, x, z, r = 0) { this.remove(o); this.add(o, x, z, r); }
  count(o) { let n = 0; for (const l of this.m.values()) for (const q of l) if (q === o) n++; return n; }
  near(x, z, r, f) { const c = this.c; for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const l = this.m.get(this.key(i, j)); if (l) for (let q = l.length - 1; q >= 0; q--) f(l[q]); } }
}
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const lerp = (a, b, t) => a + (b - a) * t;
