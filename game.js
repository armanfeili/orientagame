// OrientaGame: starts the engine, loads a map and runs the loop. Engine files know nothing about Gaeta; everything local is in maps/gaeta.
import * as THREE from 'three';
import { CarShade, SHADE } from './engine/carshade.js';
import { World } from './engine/world.js';
import { loadTextures, Materials } from './engine/materials.js';
import { loadAssets } from './engine/assets.js';
import { Terrain } from './engine/terrain.js';
import { Water } from './engine/water.js';
import { Props, PAINTS } from './engine/props.js';
import { Fx } from './engine/fx.js';
import { installShading, Post, clouds } from './engine/gfx.js'; import { Lighting } from './engine/lighting.js';
import { Fleet } from './engine/fleet.js';
import { ChaseCam } from './engine/camera.js';
import { Car, touch } from './engine/car.js';
import { Input } from './engine/input.js';
import { trail, drawAgent } from './engine/effects.js';
import { RoadGraph, Signals } from './engine/graph.js';
import { Traffic } from './engine/traffic.js';
import { Villain, Police } from './engine/chase.js';
import { Missions } from './engine/missions.js';
import { Sound } from './engine/audio.js';
import { Life } from './engine/life.js';
import { UI } from './engine/ui.js';
import { Wear } from './engine/damage.js';
import { Hazards } from './engine/hazards.js';
import { Gadgets } from './engine/gadgets.js';
import { Wave } from './engine/wave.js'; import { Living } from './engine/living.js'; import { Nature } from './engine/nature.js';
import { smooth, clamp, wrap } from './engine/util.js';
const MAPS = { gaeta: () => Promise.all([import('./maps/gaeta/map.js'), import('./maps/gaeta/assets.js'), import('./maps/gaeta/story.js')]) }; // one line per new map
const qs = new URLSearchParams(location.search), store = { get(k) { try { return localStorage.getItem('og2_' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('og2_' + k, v); } catch { /* private mode */ } } }, num = (k, d) => store.get(k) === null ? d : store.get(k) / 100;
const phone = matchMedia('(pointer:coarse)').matches, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const Q = { ultra: { rut: 2048, pr: 2, min: 0.55, shadow: 4096, every: 1, sr: 96, grass: 1, veg: 1, wide: 1, dust: 1, lodA: 95, lodB: 250, rGrass: 96, rWheat: 110, rFlower: 160, shrubR: 170, trail: 1024, bump: true, cars: 22, units: 6, water: 1, post: { ao: 1, bloom: 0.17, msaa: 4, sharp: 0.10 } }, high: { rut: 1536, pr: 1.5, min: 0.62, shadow: 2048, every: 2, sr: 85, grass: 1, veg: 1, wide: 1, dust: 1, lodA: 60, lodB: 180, rGrass: 78, rWheat: 92, rFlower: 125, shrubR: 130, trail: 1024, bump: true, cars: 22, units: 6, water: 1, post: { ao: 1, bloom: 0.16, msaa: 2, sharp: 0.09 } }, mid: { rut: 1024, pr: 1.2, min: 0.6, shadow: 1024, every: 2, sr: 62, grass: 0.6, veg: 1, wide: 1.3, dust: 0.7, lodA: 42, lodB: 135, rGrass: 52, rWheat: 65, rFlower: 85, shrubR: 85, trail: 512, bump: true, cars: 16, units: 5, water: 1 }, low: { rut: 768, pr: 0.85, min: 0.5, shadow: 512, every: 3, sr: 42, grass: 0.3, veg: 0.6, wide: 1.8, dust: 0.4, lodA: 28, lodB: 95, rGrass: 32, rWheat: 40, rFlower: 55, shrubR: 55, trail: 256, bump: false, cars: 10, units: 4, water: 0 } };
// Four settings can leave the level: water, shadows, vegetation and resolution. "auto" follows the level
const OV = { water: { low: { water: 0 }, high: { water: 1 } }, shadows: { off: { shadow: 0 }, low: { shadow: 512, sr: 42, every: 3 }, high: { shadow: 2048, sr: 85, every: 2 } }, plants: { low: { grass: 0.15, veg: 0.5 }, mid: { grass: 0.55, veg: 0.85, wide: 1.3 }, high: { grass: 1, veg: 1, wide: 1 } }, res: { r50: { pr: 0.5, min: 1 }, r75: { pr: 0.75, min: 1 }, r100: { pr: 1, min: 1 } } };
const view = document.getElementById('view'), U = { time: { value: 0 }, wide: { value: 1 }, sea: { value: 0.12 } }, frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), v3 = new THREE.Vector3();
const g = { t: 0, hold: false, playing: false, paused: false, vol: { music: num('v_music', 0.55), sfx: num('v_sfx', 0.8), amb: num('v_amb', 0.7) }, calm, sub: Object.fromEntries(Object.keys(OV).map(k => [k, OV[k][store.get('o_' + k)] ? store.get('o_' + k) : 'auto'])), qChoice: Q[store.get('q')] ? store.get('q') : 'auto', testLevel: 0, U, U_: U, store };
g.emit = (n, a) => { const u = g.ui; if (n === 'roadblock') { u.toast('block'); g.sound.jingle('alert'); } else if (n === 'infected') { g.sound.jingle('infect'); u.toast('infected'); } else if (n === 'cleansed') { g.sound.jingle('clean'); u.toast('cleansed'); } else if (n === 'blocked') g.missions.blocked(); else if (n === 'villainHit') g.missions.hit(a); else if (n === 'villainDown') { u.toast('vdown'); g.sound.jingle('good'); } else if (n === 'pulse') { g.wave.start(); g.sound.wave?.(smooth(150, 15, g.villain.dist)); u.star(); } };
g.inView = (x, z, p) => g.fx.inView(x, z, p); g.bump = (a, b, v) => { g.lastTouch = g.t; if (v > 1.5) { const D = Math.hypot(a.x - b.x, a.z - b.z) || 1; g.wear.hit(b === g.villain.car ? Math.min(v, 7) : v, (a.x - b.x) / D, (a.z - b.z) / D, 'metal'); a.thump?.(Math.min(0.5, v / 22)); if (v > 4) g.fx.burst((a.x + b.x) / 2, a.y + 0.7, (a.z + b.z) / 2, 0, 0, 5, 4, 1.4); } };
/* ---------- quality ---------- */
g.quality = n => { g.qChoice = n; store.set('q', n); setLevel(n === 'auto' ? (phone || weak() ? 'mid' : 'high') : n); };
// Integrated graphics have little fill rate: Auto starts them on Medium and dynamic resolution does the rest
const weak = () => /Intel.*(U?HD|Iris)|Mali|Adreno[^0-9]*[2-6]\d\d|PowerVR|SwiftShader|llvmpipe/i.test(gpuName());
g.option = (k, v) => { g.sub[k] = v; store.set('o_' + k, v); setLevel(g.level); };
function setLevel(n) { g.level = n; const q = g.q = { ...Q[n] }; for (const k in OV) Object.assign(q, OV[k][g.sub[k]] || {}); g.pr = Math.min(devicePixelRatio, q.pr); g.props.shadowR = q.sr; renderer.setPixelRatio(g.pr); resize(); const sh = q.shadow > 0; if (light.sun.castShadow !== sh) light.sun.castShadow = sh; if (sh) light.setShadow(q.shadow); SHADE.par.x = sh ? 1 : 0; g.props.vegK = q.veg; g.fx.flora.level(q); g.living.level(q); g.props.shrubR = q.shrubR; U.wide.value = q.wide; g.fx.dustK = q.dust; g.fx.ruts.resize(q.rut); g.props.lodA = q.lodA; g.props.lodB = q.lodB; g.fleet.lodA = Math.max(30, q.lodA); g.mats.setBump(q.bump); g.traffic.max = q.cars; g.police.maxUnits = q.units; g.water.detail.value = q.water; post.level(q.post || null); stale = true; slow = good = warm = 0; }
g.setTime = n => { light.setTime(n); store.set('time', n); stale = true; };
/* ---------- scene ---------- */
let renderer, post; const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 8, 7000); let light, cam, stale = true, last = 0, manual = false, frames = 0, fpsT = 0, slow = 0, good = 0, warm = 0, healT = 0; const seen = { x: 1e9, z: 0, y: 0, far: null }, stat = { cpu: 0, n: 0 };
g.ui = new UI(g, store);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); stale = true; g.paused = phone && innerHeight > innerWidth; g.ui.turn(g.paused); if (g.paused) g.input?.clear(); g.ui.layout?.(); }
g.goFull = async () => { try { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); } catch { /* not on every phone */ } };
g.play = mode => { g.playing = true; g.sound.start(); g.ui.begin(); if (phone) g.goFull(); mode === 'story' ? g.missions.begin(g.missions.saved) : g.missions.free(); };
function snap() { cam.snap(g.car); stale = true; } function rescue() { const go = () => { g.car.recover(); snap(); g.busy = false; }; if (g.busy) return; g.busy = true; manual ? go() : g.ui.veil(go); } g.rescue = rescue;
g.travel = q => { if (g.missions.chasing || g.missions.step === 'meet') return; const b = g.M.buildings.find(o => o.id === q.site), a = b ? Math.atan2(q.x - b.x, q.z - b.z) : 0; g.ui.map(false); g.ui.veil(() => { const x = q.x + Math.sin(a) * 15, z = q.z + Math.cos(a) * 15; g.car.place(x, z, a); g.car.safe = null; g.traffic.reset(); snap(); cam.fly = 0; }); };
// Free drive only: tries a pursuit level without the story
g.test = n => { g.testLevel = n; g.police.reset(); if (n) { g.police.start(n, n + 0.2); g.sound.jingle('infect'); } else g.ui.toast('stopped'); g.ui.mission(); };
/* ---------- one step of the game ---------- */
let stuck = 0, back = 0, backSide = 1, tries = 0;
function drive(dt) {
  const c = g.car, I = c.in; c.topK = 1; c.assist = g.input.touch; if (g.hold) { I.gas = 0; I.brake = 1; I.steer = 0; I.reverse = false; } else g.input.read(I, c);
  if (g.input.touch && g.input.mode === 'halves' && !g.hold && I.gas) { // the phone has no reverse button: when wedged, the car frees itself
    if (back > 0) { back -= dt; I.gas = 0; I.brake = 1; I.reverse = true; I.steer = backSide; if (back <= 0) stuck = -0.5; } else { if (c.speed > 6) tries = 0; stuck = c.speed < 1.5 ? stuck + dt : Math.min(0, stuck + dt); if (stuck > 1.1) { stuck = 0; if (++tries > 3) { tries = 0; rescue(); } else { back = 0.95; backSide = I.steer ? -I.steer : (backSide > 0 ? -1 : 1); } } } } else { back = 0; stuck = 0; }
}
// The simulation always runs in steps of 1/60 s, however many pictures the device draws. A slow device shows fewer pictures, never a slower or different game;
// between two steps every vehicle is drawn at its interpolated place, so fast screens stay smooth
const H = 1 / 60, MAXT = 15; let acc = 0; const KEYS = ['x', 'z', 'y', 'by', 'pitch', 'roll']; g.ticks = 0;
const movers = () => [g.car, ...(g.villain.on ? [g.villain.car] : []), ...g.police.units.map(u => u.car), ...g.traffic.V];
const remember = () => { for (const o of movers()) { const p = o.p0 ||= {}; for (const k of KEYS) p[k] = o[k]; p.yaw = o.yaw; } };
function blend(a) { const L = movers(); for (const o of L) { const p = o.p0; o.p1 = null; if (!p || Math.abs(p.x - o.x) + Math.abs(p.z - o.z) > 6) continue; const q = o.p1 = {}; for (const k of KEYS) { q[k] = o[k]; if (o[k] !== undefined) o[k] = p[k] + (o[k] - p[k]) * a; } q.yaw = o.yaw; o.yaw = p.yaw + wrap(o.yaw - p.yaw) * a; } return () => { for (const o of L) if (o.p1) { for (const k of KEYS) o[k] = o.p1[k]; o.yaw = o.p1.yaw; } }; }
function tick(dt) {
  g.t += dt; g.ticks++; const c = g.car, others = []; if (g.playing && cam.fly < 0.35) {
    drive(dt); g.wear.step(dt); let r = false; for (let i = 0; i < 2; i++) r = c.step(dt / 2) || r; if (r) { g.sound.hit('splash', 20); rescue(); }
    if (g.villain.on) others.push(g.villain.car); for (const u of g.police.units) others.push(u.car); g.signals.step(dt); g.traffic.step(dt, c, others, g.inView); if (!g.hold || g.missions.step === 'reach') g.villain.step(dt, 2); g.police.step(dt, 2); g.hazards.step(dt); g.gadgets.step(dt); if (!g.hold) g.missions.update(dt);
  }
  g.props.step(dt);
}
function advance(dt) {
  if (g.paused || g.ui.open && g.playing && !g.hold) { acc = 0; return; } if (g.wear.stop > 0) g.wear.stop -= dt; else acc += dt; let n = 0; while (acc >= H - 1e-7 && n++ < MAXT) { remember(); tick(H); acc = Math.max(0, acc - H); } if (n >= MAXT) acc = 0;
  U.time.value = g.t + acc; U.sea.value = g.world.sea + Math.sin(g.t * 0.7) * 0.05; const c = g.car, back = blend(clamp(acc / H, 0, 1));
  g.fx.stepDust(dt); g.props.rock(g.t, cam.look, Water.swell); g.living.step(dt, c, cam.far); g.life.step(dt, g.t, cam.look); g.renderer_h = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); let q = 0; for (const m of g.M.missions) q = Math.max(q, 1 - smooth(16, 50, Math.hypot(m.x - c.x, m.z - c.z))); cam.level = g.police.active ? g.police.level : 0; cam.step(dt, c, g.playing, g.t, g.police.active ? 0 : q); g.nature.step(dt, c, cam.look, camera, cam.far, g.level); g.wave.step(dt, cam.far); post.out.uniforms.uGl.value = g.glitch || 0; see(dt); for (const v of g.traffic.V) if (v.speed > 1 && Math.abs(v.x - c.x) < 62 && Math.abs(v.z - c.z) < 62 && !g.world.road(v.x, v.z)) g.fx.sweep(v, v.x, v.z); /* cars pushed off the road also leave a trail */ { const A = g.fx.flora.cars.value, N = [c, ...(g.villain.on ? [g.villain.car] : []), ...g.police.units.map(u => u.car)].filter(o => o === c || Math.hypot(o.x - c.x, o.z - c.z) < 70); for (let i = 0; i < 3; i++) { const o = N[i]; o && o.y - g.world.height(o.x, o.z) < 0.9 ? A[i].set(o.x, o.z, o.yaw, Math.max(0.5, o.speed)) : A[i].set(0, 0, 0, 0); } } g.fx.recover(c, cam.look); healT += dt; if (healT > 0.5) { healT = 0; g.props.heal(g.inView, cam.look); }
  // moving vehicles
  const F = g.fleet, night = U.night.value; F.begin(cam.target); if (!cam.far) { trail(g.fx, g.world, U, c, dt, { tracks: g.fx.tracks, wake: g.fx.wake, player: true }); drawAgent(F, c, dt, night, g.t); g.traffic.draw(F, g.t, night); g.villain.draw(F, dt, night); g.police.draw(F, dt, night); g.hazards.draw(F); g.gadgets.draw(F); g.wear.draw(F); g.signals.draw(F, g.world, cam.look); g.life.rings(F, g.missions, g.t); } g.life.draw(F, cam.look, cam.far); F.end();
  const L = []; g.police.lights(L, g.t); g.hazards.lights(L); for (const v of g.traffic.V) if (v.beacon || (v.police && night > 0.5)) L.push({ x: v.x, y: v.y + 2.4, z: v.z, r: 11, c: Math.floor(g.t * 4.2) % 2 ? [0.05, 0.25, 1.8] : [v.police ? 1.4 : 0.05, 0.03, v.police ? 0.03 : 0.6], d: Math.hypot(v.x - c.x, v.z - c.z) }); if (night > 0.3) L.push({ x: c.x - Math.sin(c.yaw) * 9, y: c.y + 2, z: c.z - Math.cos(c.yaw) * 9, r: 13, c: [1.1 * night, 0.98 * night, 0.75 * night], d: 0 }); if (g.villain.on) L.push({ x: g.villain.car.x, y: g.villain.car.y + 1.5, z: g.villain.car.z, r: 9, c: [0.7, 0.05, 1.5], d: g.villain.dist || 50 }); L.sort((a, b) => a.d - b.d); light.lights(L);
  if (g.playing) { const Hc = g.police.heli, w = g.world, hb = g.M.districts.find(d => d.id === 'harbour'), od = g.M.districts.find(d => d.id === 'old'), G = g.M.gorge; let alley = 0; if (od && Math.hypot(od.x - c.x, od.z - c.z) < od.r) { let n = 0; w.boxGrid.near(c.x, c.z, 14, o => { if (Math.abs(o.x - c.x) < o.r + 9 && Math.abs(o.z - c.z) < o.r + 9 && o.top - c.y > 5) n++; }); alley = Math.min(1, n / 5); } if (G) alley = Math.max(alley, smooth(G[2] + 40, G[2] - 20, Math.hypot(G[0] - c.x, G[1] - c.z))); g.sound.update(dt, { car: c, shore: w.shoreAt(c.x, c.z), height: c.y, trees: w.weight('forest', c.x, c.z) + 0.25, police: g.police, traffic: g.traffic.V, heli: Hc, stars: g.police.active ? Math.max(1, g.police.level) : g.missions.step === 'chase' ? 1 : 0, ear: { x: camera.matrixWorld.elements[0], z: camera.matrixWorld.elements[2] }, chase: g.police.active || g.missions.step === 'chase', harbour: hb ? smooth(260, 60, Math.hypot(hb.x - c.x, hb.z - c.z)) : 0, echo: alley, hour: night, quiet: g.hold }); { const Z = g.living.D; let nd = 0; for (const q of Z.doors) if (Math.abs(q[0] - c.x) < 45 && Math.abs(q[1] - c.z) < 45) nd++; const near = k => { let m = 0; for (const h of g.living.homes) if (k.test(h.s)) m = Math.max(m, smooth(170, 40, Math.hypot(h.x - c.x, h.z - c.z))); return m; }; if ((g.zoneT = (g.zoneT || 0) - dt) <= 0) { g.zoneT = 0.5; g.zone = { shops: Math.min(1, nd / 8), farm: near(/cow|sheep$|horse|chicken/), olive: near(/hoopoe/) }; } g.sound.zone(dt, { ...g.zone, chase: g.police.active, quiet: g.hold }); } if (Hc.on && !g.hw) { g.hw = true; g.ui.toast('heli'); } if (!Hc.on) g.hw = false; }
  back();
}
let shN = 0;
function see(dt) {
  if (++shN % g.q.every === 0 && !cam.far) light.sun.shadow.needsUpdate = true;
  const far = cam.far, v = cam.target, T = g.terrain; T.lift.value = far ? 2.4 : 0; T.far.value = far ? 1 : 0; clouds(g.t, far || light.time === 'evening' ? 0.12 : 0.42); light.follow(v, far ? clamp(camera.position.distanceTo(v) * 0.62, 90, 1050) : clamp(Math.round(cam.dist * 1.05 / 6) * 6, 42, 96), far); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm); T.update(frustum, v, far, stale); g.water.update(v, far);
  const p = camera.position, moved = Math.abs(p.x - seen.x) + Math.abs(p.z - seen.z) + Math.abs(p.y - seen.y); if (stale || moved > (far ? 60 : 5) || seen.far !== far) { Object.assign(seen, { x: p.x, y: p.y, z: p.z, far }); const fov = camera.fov; if (!far) camera.fov = fov * 1.22; camera.updateProjectionMatrix(); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm); camera.fov = fov; camera.updateProjectionMatrix(); g.props.gather(frustum, v, p, far); light.sun.shadow.needsUpdate = true; if (stale || far) g.fx.fillGrass(frustum, v, far, cam.dist); else seen.grass = true; stale = false; }
  else if (seen.grass) { /* the plants follow one picture later: two small pieces of work instead of one big one */ seen.grass = false; const fov = camera.fov; camera.fov = fov * 1.22; camera.updateProjectionMatrix(); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm); camera.fov = fov; camera.updateProjectionMatrix(); g.fx.fillGrass(frustum, v, far, cam.dist); }
  if (!far && g.fleet) g.shade.draw(g.fleet, v, light.dir);
  if (!far && g.fx.flora) g.fx.flora.warm(v.x, v.z, g.car.vx, g.car.vz);
}
const project = (x, z) => { v3.set(x, g.world.height(x, z) + 1.5, z).project(camera); return { x: v3.x, y: v3.y, on: v3.z < 1 }; };
function frame(t) {
  if (manual) return; requestAnimationFrame(frame); const raw = (t - last) / 1000, dt = clamp(raw, 0.001, 0.25); last = t; const a = performance.now(); advance(dt); if (!g.paused) post.render(scene, camera); if (g.playing) g.ui.frame(dt, project); stat.cpu += performance.now() - a; stat.n++; if (document.hidden || raw > 1) { frames = fpsT = 0; return; }
  ema += (raw * 1000 - ema) * 0.08; g.benchStep?.(raw); frames++; fpsT += raw; if (fpsT >= 0.5) { const f = frames / fpsT; stat.fps = f; g.ui.fps(f); frames = fpsT = 0; if (g.playing && cam.fly === 0 && !g.lockPr && !g.ui.open) adapt(); }
}
// Dynamic resolution in every level: the picture gets a little smaller when frames take too long and grows back when there is time. "Auto" may also change the level
let ema = 16;
function adapt() {
  warm += 0.5; if (warm < 1.5) return; const q = g.q, full = Math.min(devicePixelRatio, q.pr), pr = v => { g.pr = v; renderer.setPixelRatio(v); renderer.setSize(innerWidth, innerHeight, false); warm = 0.5; slow = good = 0; }; const goal = g.goal || 1000 / 58; slow = ema > goal * 1.22 ? slow + 1 : 0; good = ema < goal * 1.04 ? good + 1 : 0;
  if (slow >= 2) { if (g.pr > full * q.min * 1.02) pr(Math.max(full * q.min, g.pr * clamp(goal / ema, 0.8, 0.94))); else if (g.qChoice === 'auto' && ema > 26 && g.level !== 'low' && slow >= 6) setLevel(g.level === 'ultra' ? 'high' : g.level === 'high' ? 'mid' : 'low'); } else if (good >= 8 && g.pr < full * 0.99) pr(Math.min(full, g.pr * 1.08));
}
/* ---------- benchmark: the same 30 seconds on every device ---------- */
g.bench = () => {
const E = r => g.graph.edges.filter(q => q.r.id === r).sort((x, y) => y.len - x.len)[0], P = [['Town', 'R04', 0.5], ['Serapo', 'R03', 0.5], ['Sea', 'R02', 0.5], ['Country', 'R05', 0.35], ['Mount', 'R10', 0.5]], T = [], out = []; let k = -1, t0 = 0; g.missions.free(); g.police.reset(); g.hazards.clear(); g.test(0); const keep = g.qChoice; g.lockPr = true; g.ui.menu(false);
  const next = () => { if (k >= 0) { const a = T.splice(0).slice(5).sort((x, y) => x - y); if (a.length) out.push([P[k][0], a[a.length >> 1], a[Math.floor(a.length * 0.95)]]); } if (++k >= P.length) { g.lockPr = false; g.benchStep = null; g.police.reset(); g.quality(keep); g.ui.benchResult(out, { level: g.level, size: [renderer.domElement.width, renderer.domElement.height], gpu: gpuName() }); return; } const e = E(P[k][1]), l = g.graph.lane(e, e.len * P[k][2]); g.car.place(l.x, l.z, l.yaw); snap(); t0 = performance.now(); if (k === 3) { g.police.start(5, 5.2); } };
  g.benchStep = raw => { T.push(raw * 1000); if (performance.now() - t0 > 6000) next(); }; next();
};
const gpuName = () => { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); };
/* ---------- start ---------- */
try {
  const T0 = performance.now(), mark = {}, lap = n => { mark[n] = Math.round(performance.now() - T0); }; renderer = new THREE.WebGLRenderer({ canvas: view, antialias: g.qChoice !== 'low', powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; light = null; renderer.toneMapping = THREE.CustomToneMapping; installShading(); post = g.post = new Post(renderer); light = new Lighting(scene, renderer, U); g.light = light; light.sun.shadow.autoUpdate = false;
  const [m, pack, story] = await MAPS[MAPS[qs.get('map')] ? qs.get('map') : 'gaeta'](), M = g.M = m.default; const [c1, c2] = await Promise.all([import('./textures/color.js'), import('./textures/detail.js')]); lap('files'); const low = g.qChoice === 'low' || (phone && (navigator.deviceMemory || 4) < 4); const tex = await loadTextures(c1.default, c2.default, low || phone, renderer.getContext()); lap('textures'); g.mats = new Materials(U, tex); g.shade = new CarShade(renderer, g.mats); g.tex = tex; light.shiny = g.mats.shiny; light.setTime(light.time); const lib = g.lib = await loadAssets(pack.default); g.world = await World.load(M); lap('map');
  g.fx = new Fx(g.world, scene, U, camera); g.terrain = new Terrain(g.world, scene, U, g.mats, g.fx.flora.trail, g.fx.ruts); g.terrain.setShore(g.world.shoreField()); g.water = new Water(g.world, scene, U, g.terrain.shoreU); lap('ground'); g.props = await Props.load(g.world, scene, U, lib, g.mats, g.fx); lap('objects'); g.terrain.skirtsDone(g.props.items);
  await g.fx.flora.flowers(lib.FlowerCluster.lods[0], M, tex, M.flora.cells); g.fleet = new Fleet(scene, lib, g.mats, g.world); cam = g.cam = new ChaseCam(g.world, camera, calm, g.props); g.graph = new RoadGraph(g.world, M.signals); g.signals = new Signals(M.signals); g.traffic = new Traffic(g.world, g.graph, g.signals, g.fx, g.props); g.car = new Car(g.world, g.props, g.fx); g.sound = new Sound(g.vol); g.car.sound = (n, v) => g.sound.hit(n, v); g.wear = new Wear(g); g.car.onHit = (v, nx, nz, m) => { g.lastTouch = g.t; g.wear.hit(v, nx, nz, m); }; g.villain = new Villain(g); g.police = new Police(g); g.hazards = new Hazards(g); g.gadgets = new Gadgets(g); g.life = new Life(g, scene); g.living = new Living(g, scene); g.nature = new Nature(g, scene); g.wave = new Wave(g, scene); g.missions = new Missions(g, story.STORY, story.CAREERS);
  g.input = new Input(view, { active: () => g.playing && !g.ui.open && !g.paused, map: () => { if (!g.ui.openCard) g.ui.map(true); }, mini: e => { const r = document.getElementById('mini').getBoundingClientRect(); return Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) < r.width / 2 + 4; }, key: e => { if (!g.playing) return false; if (e.code === 'Escape') { document.getElementById('map').hidden ? !g.ui.openCard && g.ui.menu(document.getElementById('menu').hidden) : g.ui.map(false); return true; } if (e.code === 'Space' && !g.ui.open) { if (!e.repeat) g.gadgets.use(); return true; } if (e.code === 'KeyC' && !g.ui.open) { if (!e.repeat) g.gadgets.next(); return true; } if (e.code === 'KeyM' && !g.ui.openCard) { g.ui.map(document.getElementById('map').hidden); return true; } return false; } });
  g.input.mode = store.get('touchMode') === 'buttons' ? 'buttons' : 'halves'; g.input.lefty = store.get('lefty') === '1'; g.ui.draw(); g.ui.gadget(); const S = M.spawn; g.car.place(S.x, S.z, S.yaw); if (store.get('time')) light.setTime(store.get('time')); g.quality(g.qChoice); addEventListener('resize', resize); document.addEventListener('visibilitychange', () => { g.sound.pause(document.hidden); }); cam.snap(g.car); advance(0.016); renderer.compile(scene, camera); lap('ready'); stat.load = mark; g.ui.loaded(); requestAnimationFrame(t => { last = t; frame(t); });
} catch (e) { console.error(e); g.ui.fail(); }
// Test hook: runs the game step by step without real time
window.og = Object.assign(g, { stat, camera, scene, get info() { return renderer.info; }, renderer, setLevel, stop() { manual = true; }, resume() { if (manual) { manual = false; requestAnimationFrame(t => { last = t; frame(t); }); } }, land() { cam.fly = 0; }, draw() { post.render(scene, camera); }, run(sec, draw = true, hz = 60) { for (let i = 0; i < sec * hz; i++) advance(1 / hz); if (draw) { g.ui.radar(); g.ui.tick = 5; g.ui.frame(1 / hz, project); post.render(scene, camera); } }, place(x, z, yaw) { g.car.place(x, z, yaw); snap(); } });
