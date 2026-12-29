// The sea around the peninsula: light geometric swell near the player, sets of waves that run up the beach, soft foam, depth colours, sky reflection and sun glitter.
// v0.12: the open sea lies on every side where the map edge is below sea level; the shader needs 6 noise lookups instead of 16 (4 on Low).
import * as THREE from 'three';
import { NOISE_GLSL, clamp } from './util.js';
const WAVE = `float swell(vec2 p,float t){ return sin(p.x*.052+p.y*.031+t*.55)*.10+sin(p.x*-.037+p.y*.071-t*.72)*.08+sin(p.x*.13+p.y*.17+t*1.3)*.035+sin(p.x*-.21+p.y*.11+t*1.7)*.022; }`;
export class Water {
  constructor(w, scene, U, shore) {
    this.w = w; this.U = U; const H = new Uint16Array(w.nx * w.nz); for (let i = 0; i < H.length; i++) H[i] = THREE.DataUtils.toHalfFloat(clamp(w.h[i], -9, 20)); const bed = new THREE.DataTexture(H, w.nx, w.nz, THREE.RedFormat, THREE.HalfFloatType); bed.magFilter = bed.minFilter = THREE.LinearFilter; bed.needsUpdate = true;
    this.far = { value: 0 }; this.detail = { value: 1 }; this.center = { value: new THREE.Vector2() }; const uni = { t: U.time, lev: U.sea, bed: { value: bed }, shore, far: this.far, box: { value: new THREE.Vector4(w.x0, w.z0, w.W, w.H) }, sunDir: U.sunDir, sunCol: U.sunCol, skyLo: U.skyLo, skyHi: U.skyHi, night: U.night, hi: this.detail, ctr: this.center, fogC: U.fogC, fogR: U.fogR, uNz: U.nz };
    const mat = this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni,
      vertexShader: `varying vec3 w;uniform float lev,t,far;uniform vec2 ctr;uniform sampler2D bed;uniform vec4 box;${WAVE}void main(){ w=position; w.xz+=ctr; vec2 uv=(w.xz-box.xy)/box.zw; float dep=lev-texture2D(bed,uv).r; float r=max(abs(position.x),abs(position.z)); float k=(1.-far)*smoothstep(275.,150.,r); w.y=lev+swell(w.xz,t)*clamp(dep*.6,0.,1.)*k; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `precision highp float;varying vec3 w;uniform float t,lev,far,night,hi;uniform vec4 box;uniform sampler2D bed,shore;uniform vec3 sunDir,sunCol,skyLo,skyHi,fogC;uniform vec2 fogR;${NOISE_GLSL}
      void main(){ vec2 p=w.xz,uv=(p-box.xy)/box.zw,q=clamp(uv,0.,1.); float dep=lev-texture2D(bed,q).r,sh=32.-texture2D(shore,q).r*64.;
        // past the map edge: land edge stays land, sea edge falls away to the open sea. No side of the map is special
        vec2 o=abs(uv-q)*box.zw; float out_=max(o.x,o.y); if(dep<-.02)discard; if(out_>0.){ dep+=out_*.12; sh=min(32.,sh+out_); }
        float D=distance(cameraPosition,w); vec3 V=(cameraPosition-w)/D; float near=1.-smoothstep(140.,420.,D);
        vec4 a=texture2D(uNz,p*.0043+vec2(t*.0011,-t*.0007)),b=texture2D(uNz,mat2(.8,.6,-.6,.8)*p*.0171+vec2(-t*.0032,t*.0041)); float big=a.b,mid=b.b,tear=b.r;
        // ripples: two drifting layers of the soft-cloud channel plus the analytic slope of the swell
        vec2 g=(vec2(a.b,b.b)-.5)*.25; if(hi>.5){ vec2 m=mat2(.86,.5,-.5,.86)*p*.037+vec2(t*.011,-t*.008); vec4 r1=texture2D(uNz,m),r2=texture2D(uNz,m.yx*2.7+vec2(-t*.017,t*.013)); g+=(vec2(r1.b,r2.b)-.5)*.75+(vec2(r2.g,r1.g)-.5)*.10; }
        g+=.5*vec2(cos(p.x*.052+p.y*.031+t*.55)*.052,cos(p.x*-.037+p.y*.071-t*.72)*.071); vec3 N=normalize(vec3(-g.x*mix(.20,.62,near)*(1.-far*.6),1.,-g.y*mix(.20,.62,near)*(1.-far*.6)));
        // colour by depth: clear turquoise, then teal, then deep blue
        float d=dep+(mid-.5)*.5; vec3 c=mix(vec3(.11,.47,.42),vec3(.014,.29,.34),smoothstep(.05,1.4,d)); c=mix(c,vec3(.008,.155,.235),smoothstep(1.2,4.2,d)); c=mix(c,vec3(.006,.070,.128),smoothstep(3.4,8.6,dep+big*1.6)); c*=(.86+.30*big)*mix(1.,.16,night);
        // sets of waves roll towards the beach; the breaker is a soft band whose edge is torn by noise, never a clean line
        float beach=smoothstep(3.4,1.1,dep),ph=sh*.40+t*.92+big*7.+mid*1.6,wv=sin(ph),set=.5+.5*sin(t*.17+big*9.),brk=beach*smoothstep(27.,14.,sh)*smoothstep(1.,5.,sh)*set; N=normalize(N+vec3(0.,0.,-cos(ph)*.30*beach*smoothstep(30.,14.,sh))); c+=vec3(.02,.09,.075)*smoothstep(0.,.9,wv)*beach*.6;
        float u=fract((ph-1.75)/6.2832),front=smoothstep(0.,.09,u)*smoothstep(.30,.08,u+.12*(tear-.5)),veil=smoothstep(.95,.10,u); float cov=brk*(front*(.45+.55*tear)+veil*(.08+.34*tear*tear));
        cov=max(cov,smoothstep(.24,.02,dep)*.5*step(0.,dep)*(.5+tear*.7)); float steep=smoothstep(1.,2.4,dep)*smoothstep(5.5,.5,sh); cov=max(cov,steep*(.20+.40*(.5+.5*sin(t*1.15+mid*11.)))*(.35+.9*tear)); cov=max(cov,(1.-far)*.30*smoothstep(.66,.90,big*.5+mid*.55)*smoothstep(3.,6.,dep));
        float foam=0.; if(cov>.03&&far<.5){ vec2 fp=p+vec2(sin(p.y*.31+t*.2),cos(p.x*.27))*.7; float n1=texture2D(uNz,fp*.061).g*.6+texture2D(uNz,fp.yx*.171-vec2(t*.006,0.)).g*.4; foam=smoothstep(1.06-cov,1.44-cov,n1)*(.45+.55*cov); }
        float F=.02+.98*pow(1.-max(dot(N,V),0.),5.); vec3 R=reflect(-V,N); c=mix(c,mix(skyLo,skyHi,smoothstep(0.,.65,R.y)),clamp(F,0.,.5)); float sp=max(dot(N,normalize(V+sunDir)),0.); c+=sunCol*pow(sp,mix(210.,80.,far))*mix(1.1,.3,far);
        c=mix(c,vec3(.86,.93,.92)*mix(1.,.3,night),clamp(foam,0.,1.)*.80); c=mix(c,fogC,smoothstep(fogR.x,fogR.y,D)); gl_FragColor=vec4(c,clamp(smoothstep(0.,.35,dep)*.58+smoothstep(.3,1.9,dep)*.40+foam*.6,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    const near = this.near = new THREE.Mesh(new THREE.PlaneGeometry(560, 560, 80, 80).rotateX(-Math.PI / 2), mat), fm = this.farMat = mat.clone(); fm.uniforms = { ...uni, ctr: { value: new THREE.Vector2() } };
    // the far sheet surrounds the whole peninsula and leaves out the square covered by the moving near patch
    fm.uniforms.hole = this.center; fm.uniforms.cut = this.cut = { value: 1 }; fm.fragmentShader = fm.fragmentShader.replace('void main(){', 'uniform vec2 hole;uniform float cut;void main(){ if(cut>.5&&max(abs(w.x-hole.x),abs(w.z-hole.y))<279.9)discard;'); const farM = this.farMesh = new THREE.Mesh(new THREE.PlaneGeometry(7200, 5600).rotateX(-Math.PI / 2), fm);
    for (const m of [near, farM]) { m.renderOrder = 1; m.frustumCulled = false; scene.add(m); }
  }
  update(look, far) { const w = this.w, s = 7, x = Math.round(look.x / s) * s, z = Math.round(look.z / s) * s, sea = !far && w.shoreAt(clamp(x, w.x0 + 10, w.x0 + w.W - 10), clamp(z, w.z0 + 10, w.z0 + w.H - 10)) < 170; this.center.value.set(x, z); this.near.visible = sea; this.cut.value = sea ? 1 : 0; this.far.value = far ? 1 : 0; this.farMesh.visible = true; }
  // Same swell as the shader, so boats sit in the water you see
  static swell(x, z, t) { return Math.sin(x * 0.052 + z * 0.031 + t * 0.55) * 0.10 + Math.sin(x * -0.037 + z * 0.071 - t * 0.72) * 0.08 + Math.sin(x * 0.13 + z * 0.17 + t * 1.3) * 0.035; }
}
