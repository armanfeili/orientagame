// Sun, sky, fog, reflections and moving lights. Three times of day are ready; day is the default.
import * as THREE from 'three';
import { noisePixels } from './util.js';
export const TIMES = {
  day: { dir: [-0.56, 0.643, 0.525], sun: 0xfff1d2, k: 4.5, hemi: [0x7db8da, 0x9a8868, 1.75], env: 0.42, lo: [0.56, 0.74, 0.86], hi: [0.17, 0.42, 0.78], fog: 0xb4d0dd, night: 0, exp: 1.05 },
  golden: { dir: [-0.80, 0.38, 0.36], sun: 0xffc27a, k: 5.0, hemi: [0xc6cfe6, 0xb08a62, 1.9], env: 0.46, lo: [0.98, 0.72, 0.48], hi: [0.26, 0.42, 0.66], fog: 0xe2c6a6, night: 0.35, exp: 1.16 },
  evening: { dir: [-0.62, 0.50, 0.42], sun: 0x8fb0e6, k: 1.9, hemi: [0x6f8fc4, 0x46485e, 1.75], env: 0.40, lo: [0.30, 0.30, 0.46], hi: [0.04, 0.08, 0.20], fog: 0x39465e, night: 1, exp: 1.30 },
};
export class Lighting {
  constructor(scene, renderer, U) {
    Object.assign(this, { scene, renderer, U }); this.dir = new THREE.Vector3(); this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.08; this.sun.shadow.radius = 2.2; this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); this.amb = new THREE.AmbientLight(0xfff0dc, 0.46); scene.add(this.sun, this.sun.target, this.hemi, this.amb); scene.fog = new THREE.Fog(0xffffff, 150, 900);
    const nz = noisePixels(), nt = new THREE.DataTexture(nz.data, nz.size, nz.size); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.magFilter = THREE.LinearFilter; nt.minFilter = THREE.LinearMipmapLinearFilter; nt.generateMipmaps = true; nt.needsUpdate = true; U.nz = { value: nt };
    Object.assign(U, { sunDir: { value: this.dir }, sunCol: { value: new THREE.Color() }, skyLo: { value: new THREE.Color() }, skyHi: { value: new THREE.Color() }, night: { value: 0 }, fogC: { value: new THREE.Color() }, fogR: { value: new THREE.Vector2(150, 900) }, lp: { value: [0, 1, 2, 3, 4].map(i => new THREE.Vector4(0, -999, 0, i < 4 ? 1 : 0)) }, lc: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()) } }); this.setTime('day');
  }
  setTime(n) {
    const T = TIMES[n] || TIMES.day, U = this.U; this.time = n; this.dir.set(...T.dir).normalize(); this.sun.color.set(T.sun); this.sun.intensity = T.k; this.hemi.color.set(T.hemi[0]); this.hemi.groundColor.set(T.hemi[1]); this.hemi.intensity = T.hemi[2]; this.amb.intensity = 0.46 * (1 - T.night * 0.8); U.sunCol.value.set(T.sun).multiplyScalar(T.k / 3.5); U.skyLo.value.setRGB(...T.lo); U.skyHi.value.setRGB(...T.hi); U.night.value = T.night; U.fogC.value.set(T.fog); this.scene.fog.color.set(T.fog); this.scene.background = new THREE.Color(T.fog); this.renderer.toneMappingExposure = T.exp;
    // sky for reflections: gradient, soft clouds, sun disc and a ground colour
    const s = new THREE.Scene(), g = new THREE.SphereGeometry(10, 32, 24), m = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { lo: U.skyLo, hi: U.skyHi, d: { value: this.dir }, c: { value: this.sun.color }, k: { value: T.k }, n: { value: T.night } }, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;uniform vec3 lo,hi,d,c;uniform float k,n;void main(){vec3 q=normalize(p);vec3 s=mix(lo*1.35,hi,smoothstep(0.,.75,q.y));s+=vec3(.5)*smoothstep(.55,.95,sin(q.x*7.+q.z*3.)*sin(q.z*6.-q.x*2.))*smoothstep(.05,.3,q.y)*(1.-smoothstep(.5,.9,q.y))*(1.-n);s=mix(vec3(.40,.37,.31)*(1.-n*.75),s,smoothstep(-.06,.02,q.y));s+=c*(pow(max(dot(q,d),0.),700.)*22.+pow(max(dot(q,d),0.),30.)*.5)*k*.35;gl_FragColor=vec4(s,1.);}' });
    s.add(new THREE.Mesh(g, m)); const pm = new THREE.PMREMGenerator(this.renderer), t = pm.fromScene(s, 0.01); this.rt?.dispose(); this.rt = t; this.env = t.texture; this.envK = T.env; if (this.shiny) { this.shiny.envMap = this.env; this.shiny.envMapIntensity = T.env; } pm.dispose(); g.dispose(); m.dispose();
  }
  setShadow(px) { this.sun.shadow.mapSize.set(px, px); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.sun.shadow.needsUpdate = true; }
  // The shadow map follows the car in whole-pixel steps, so shadows do not shimmer
  follow(p, R, far) { const s = this.sun, c = s.shadow.camera; if (c.right !== R) { Object.assign(c, { left: -R, right: R, top: R, bottom: -R, near: 10, far: 420 + R * 2.4 }); c.updateProjectionMatrix(); } const t = 2 * R / s.shadow.mapSize.x * 4, x = Math.round(p.x / t) * t, z = Math.round((p.z - (far ? 0 : 6)) / t) * t, y = Math.round(p.y / 4) * 4; s.target.position.set(x, y, z); s.position.set(x, y, z).addScaledVector(this.dir, 200 + R); const f = this.scene.fog; f.near = far ? 2600 : 135; f.far = far ? 6500 : 620; this.U.fogR.value.set(f.near, f.far); }
  // list: [{x,y,z,r,c:[r,g,b]}], strongest first
  lights(list) { for (let i = 0; i < 4; i++) { const l = list[i]; if (l) { this.U.lp.value[i].set(l.x, l.y, l.z, l.r); this.U.lc.value[i].set(...l.c); } else { this.U.lp.value[i].set(0, -999, 0, 1); this.U.lc.value[i].set(0, 0, 0); } } }
}
