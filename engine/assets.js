// Unpacks assets.js: json header, then quantised positions, UVs, indices, normals, ambient occlusion and material ids
import * as THREE from 'three';
import { inflate } from './util.js';
const srgbLess = c => Math.min(255, Math.round(c * 127.5)); // colours up to 2.0 fit in one byte
export async function loadAssets(b64) {
  const raw = await inflate(b64), n = new DataView(raw.buffer).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))); let o = 4 + n; const B = raw.buffer, V = H.nv, take = (T, k) => { const a = new T(B.slice(o, o + k * T.BYTES_PER_ELEMENT)); o += k * T.BYTES_PER_ELEMENT; return a; };
  const P = take(Int16Array, V * 3), U = take(Int16Array, V * 2), X = take(Uint16Array, H.ni), N = take(Int8Array, V * 3), A = take(Uint8Array, V), I = take(Uint8Array, V), lib = {};
  for (const [name, a] of Object.entries(H.assets)) lib[name] = { group: a.g, lods: a.l.map(([v0, nv, i0, ni, sp, su]) => {
    const p = new Float32Array(nv * 3), nn = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), c = new Uint8Array(nv * 4), m = new Uint8Array(nv * 4);
    for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { p[i * 3 + k] = P[v0 + i + V * k] * sp; nn[i * 4 + k] = N[v0 + i + V * k]; } uv[i * 2] = U[v0 + i] * su; uv[i * 2 + 1] = 1 - U[v0 + i + V] * su; const q = H.materials[I[v0 + i]]; c[i * 4] = srgbLess(q[1]); c[i * 4 + 1] = srgbLess(q[2]); c[i * 4 + 2] = srgbLess(q[3]); c[i * 4 + 3] = A[v0 + i]; m[i * 4] = q[0]; m[i * 4 + 1] = q[4] * 255; m[i * 4 + 2] = q[5] * 255; m[i * 4 + 3] = q[6]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 4, true)); g.setAttribute('uv0', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aC', new THREE.BufferAttribute(c, 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(m, 4, true)); g.setIndex(new THREE.BufferAttribute(X.slice(i0, i0 + ni), 1)); return g;
  }) };
  return lib;
}
