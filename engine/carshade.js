// Shadows of the vehicles (v0.16.2). The big shadow map of town and trees is drawn again only every second or third picture, because it is expensive: a fast car had already left its shadow behind.
// So all vehicles have a small map of their own, drawn in every picture from the same instances (three to eight small draw calls). Every lit surface asks both maps, see installShading in gfx.js.
import * as THREE from 'three';
const PX = 1024, depth = new THREE.DepthTexture(PX, PX, THREE.UnsignedIntType); depth.compareFunction = THREE.LessEqualCompare; depth.magFilter = depth.minFilter = THREE.LinearFilter; depth.clone = () => depth; // every material must read this very picture, not a copy
// shared by all materials: these kinds of values are handed on by reference, a single texture or matrix would be copied for every material
export const SHADE = { map: [depth], mat: new Float32Array(16), par: { x: 0, y: 1 / PX } };
export class CarShade {
  constructor(renderer, mats) { Object.assign(this, { r: renderer, mats, R: 46, twins: new Map() }); this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.cam = new THREE.OrthographicCamera(-46, 46, 46, -46, 5, 260); this.px = PX; this.rt = new THREE.WebGLRenderTarget(PX, PX, { depthTexture: depth, generateMipmaps: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }); renderer.setRenderTarget(this.rt); renderer.clear(); renderer.setRenderTarget(null); /* the picture exists before the first material asks for it */ }
  // the same instances once more, seen from the sun
  twin(key, im) { let t = this.twins.get(key); if (!t) { t = new THREE.InstancedMesh(im.geometry, this.mats.depth, 1); t.instanceMatrix = im.instanceMatrix; t.frustumCulled = false; t.matrixAutoUpdate = false; this.twins.set(key, t); this.scene.add(t); } return t; }
  draw(fleet, look, dir) {
    if (!SHADE.par.x) return; for (const k in fleet.B) { const b = fleet.B[k]; if (/SignalLamp|otor/.test(k)) continue; const t = this.twin(k, b.im); t.count = b.n; t.visible = b.n > 0; }
    const c = this.cam, s = 2 * this.R / this.px, y = look.y; c.position.set(0, 0, 0); c.up.set(0, 1, 0); c.lookAt(-dir.x, -dir.y, -dir.z); c.updateMatrixWorld(); const inv = this.q ||= new THREE.Quaternion(), p = this.p ||= new THREE.Vector3(); inv.copy(c.quaternion).invert(); p.set(look.x, y, look.z).applyQuaternion(inv); p.x = Math.round(p.x / s) * s; p.y = Math.round(p.y / s) * s; p.applyQuaternion(c.quaternion); c.position.copy(p).addScaledVector(dir, 130); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    (this.m ||= new THREE.Matrix4()).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse).toArray(SHADE.mat);
    const r = this.r, was = r.getRenderTarget(), sh = r.shadowMap.enabled, au = r.info.autoReset; r.shadowMap.enabled = false; r.info.autoReset = false; r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, c); r.setRenderTarget(was); r.shadowMap.enabled = sh; r.info.autoReset = au;
  }
}
