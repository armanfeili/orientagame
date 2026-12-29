// Vehicle light: lamp glow, headlight beams on the ground, brake and reverse light, and the red and black light of corrupted vehicles.
// Emissive lamps are in the models; here are only cheap additive sprites and ground decals, so real dynamic lights stay at four.
import { smooth } from './util.js';
// half width of the head and tail lamps, their height, distance from the centre to nose and tail, height of the beacon bar and its place along the car
const G = { Agent: [0.54, 0.58, 0.60, 0.77, 2.58, 2.56], Villain: [0.72, 0.62, 0.70, 0.80, 2.3, 2.3], PoliceCar: [0.66, 0.68, 0.66, 0.85, 2.28, 2.28, 1.58, 0.15], PoliceInterceptor: [0.62, 0.60, 0.55, 0.84, 2.34, 2.34, 1.36, 0.30], PoliceSUV: [0.72, 0.92, 0.75, 1.05, 2.5, 2.5, 2.08, -0.35], PoliceVan: [0.85, 0.95, 0.95, 1.15, 3.05, 3.05, 2.88, -1.45], Ambulance: [0.8, 0.9, 0.9, 1.1, 2.95, 2.95, 2.82, -1.35], FireTruck: [0.9, 1.0, 1.0, 1.0, 3.9, 3.9, 2.98, -2.6], Bus: [0.95, 0.8, 1.05, 0.95, 4.7, 4.7], Truck: [0.85, 0.95, 0.95, 0.85, 3.3, 3.3], VanWhite: [0.75, 0.8, 0.88, 1.0, 2.6, 2.6], VanService: [0.75, 0.8, 0.86, 1.0, 2.5, 2.5], CityCar: [0.58, 0.62, 0.60, 0.8, 1.78, 1.78], Family: [0.68, 0.70, 0.7, 0.88, 2.38, 2.38] }, STD = [0.64, 0.64, 0.66, 0.84, 2.2, 2.2];
// o: {y, night, brake 0..1, rev, beacon, inf, near: distance to the camera target}
export function lamps(F, model, c, o) {
  const [hx, hy, tx, ty, hz, tz, by, bz] = G[model] || STD, sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), y0 = o.y, pit = Math.tan(c.pitch || 0), N = o.night, at = (x, y, z) => [c.x + x * cs + z * sn, y0 + y - z * pit, c.z - x * sn + z * cs]; if (o.near > 120) return;
  const inf = o.inf || 0, warm = inf > 0.5 ? [1, 0.16, 0.10] : [1, 0.90, 0.72];
  if (N > 0.2 || o.boost) { const k = Math.max(N, o.boost || 0); for (const s of [-1, 1]) { const [x, y, z] = at(s * hx, hy, -hz - 0.1); F.flare(x, y, z, 0.75, warm[0] * 0.8 * k, warm[1] * 0.8 * k, warm[2] * 0.8 * k); } if (N > 0.2 && o.near < 95) { const L = 9.5, [x, , z] = at(0, 0, -hz - L + 0.2); F.beam(x, z, c.yaw, 4.6, L, 0.46 * N * warm[0], 0.40 * N * warm[1], 0.30 * N * warm[2]); } }
  const b = Math.max(o.brake || 0, N * 0.28); if (b > 0.05) { for (const s of [-1, 1]) { const [x, y, z] = at(s * tx, ty, tz + 0.06); F.flare(x, y, z, 0.42 + 0.35 * (o.brake || 0), 0.9 * b, 0.03 * b, 0.02 * b); } if (o.brake) { const [x, , z] = at(0, 0, tz + 1.3); F.decal(x, z, c.yaw, 1.7, 1.6, 0.16 + 0.16 * N, 0.008, 0.004, 0); } }
  if (o.rev) { for (const s of [-1, 1]) { const [x, y, z] = at(s * 0.3, ty, tz + 0.06); F.flare(x, y, z, 0.45, 0.6, 0.58, 0.52); } const [x, , z] = at(0, 0, tz + 1.8); F.decal(x, z, c.yaw, 1.5, 2.2, 0.14, 0.13, 0.12, 0); }
  if (by && o.beacon > 0) {
    if (inf > 0.5) { // two banks of red take turns; while one side burns, the other side is a small patch of darkness that travels with the car
      const f = Math.floor(o.t * 5.2) % 2, a = (o.t * 5.2) % 1, p = 1 - a * 0.55, s = f ? 1 : -1, [x, y, z] = at(s * 0.32, by, bz); F.flare(x, y, z, 1.8, 1.6 * p, 0.04, 0.03); F.flare(x, y, z, 3.4, 0.20 * p, 0.0, 0.0);
      const [rx, , rz] = at(s * 2.3, 0, bz + 0.3), [dx, , dz] = at(-s * 1.7, 0, bz + 0.3); F.decal(dx, dz, c.yaw, 3.6, c.hl + 1.8, 0, 0, 0, 0.58 * p); F.decal(rx, rz, c.yaw, 3.6, c.hl + 1.9, 0.62 * p, 0.014, 0.020, 0);
    } else { const f = Math.floor(o.t * 4.2) % 2, [x, y, z] = at(f ? 0.32 : -0.32, by, bz), col = o.blue ? [0.05, 0.25, 1.1] : f ? [0.05, 0.25, 1.1] : [1.1, 0.05, 0.04]; F.flare(x, y, z, 1.3, ...col); const [rx, , rz] = at(f ? 1.8 : -1.8, 0, bz); F.decal(rx, rz, c.yaw, 2.8, 3.4, col[0] * 0.18, col[1] * 0.18, col[2] * 0.2, 0); }
  }
}
