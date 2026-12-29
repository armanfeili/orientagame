// Picture pipeline of v0.15.
// 1. For every level, phones included: a film curve with colour grading, and soft cloud shadows that drift over ground, plants and houses. Both live inside the ordinary shaders and cost no extra pass.
// 2. For High and Ultra: the scene is drawn into a high-range picture first, then contact shading (ambient occlusion from depth, half size), glow of bright surfaces, light sharpening and the grade are added.
import * as THREE from 'three';
import { SHADE } from './carshade.js';
const C = THREE.ShaderChunk, cloud = { x: 0, y: 0, z: 1 };
const put = (k, a, b) => { if (!C[k].includes(a)) throw new Error('shader part changed: ' + k); C[k] = C[k].replace(a, b); };
// film curve (ACES fit), then: cool shadows, warm lights, a little more colour in the middle tones
export const GRADE = `vec3 CustomToneMapping(vec3 c){ c*=toneMappingExposure/.6; c=ACESInputMat*c; c=RRTAndODTFit(c); c=clamp(ACESOutputMat*c,0.,1.); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.02+.08*(1.-abs(l*2.-1.))); c*=mix(vec3(.965,1.0,1.055),vec3(1.028,1.004,.960),smoothstep(.04,.55,l)); c=c*c*(3.-2.*c)*.12+c*.88; return clamp(c,0.,1.); }`;
export function installShading() {
  // chrome seen at a flat angle could give a light below zero, which the glow turned into a blue spot (also in v0.15)
  put('opaque_fragment', '#ifdef OPAQUE', 'outgoingLight=max(outgoingLight,vec3(0.));\n#ifdef OPAQUE');
  put('tonemapping_pars_fragment', 'vec3 CustomToneMapping( vec3 color ) { return color; }', `const mat3 ACESInputMat=mat3(vec3(.59719,.07600,.02840),vec3(.35458,.90834,.13383),vec3(.04823,.01566,.83777)),ACESOutputMat=mat3(vec3(1.60475,-.10208,-.00327),vec3(-.53108,1.10813,-.07276),vec3(-.07367,-.00605,1.07602));${GRADE}`);
  // slow, broad cloud shadows: the sum of four waves is enough at this height and needs no texture
  put('lights_pars_begin', 'uniform vec3 ambientLightColor;', 'uniform vec3 ambientLightColor;\nuniform vec3 uCl;\nuniform highp sampler2DShadow ogCar[1];uniform mat4 ogCarM;uniform vec2 ogCarP;\nfloat ogCarShade(vec3 w){ if(ogCarP.x<.5)return 1.; vec3 q=(ogCarM*vec4(w,1.)).xyz; vec2 e=abs(q.xy-.5); if(max(e.x,e.y)>.495||q.z>1.)return 1.; q.z-=.0004; float s=texture(ogCar[0],q); vec2 o=ogCarP.y*vec2(1.3,.5); s+=texture(ogCar[0],vec3(q.xy+o,q.z))+texture(ogCar[0],vec3(q.xy-o,q.z))+texture(ogCar[0],vec3(q.xy+vec2(-o.y,o.x),q.z))+texture(ogCar[0],vec3(q.xy-vec2(-o.y,o.x),q.z)); return mix(s*.2,1.,smoothstep(.44,.495,max(e.x,e.y))); }\nfloat ogCloud(vec2 p){ p+=uCl.xy; float s=sin(p.x*.0113+p.y*.0051)+sin(p.x*-.0067+p.y*.0139+1.7)+.6*sin(p.x*.0231-p.y*.0177+.6)+.45*sin(p.x*.031+p.y*.037+2.9); return 1.-uCl.z*smoothstep(.55,1.75,s); }');
  put('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\t{ vec3 ogW = cameraPosition + geometryPosition * mat3( viewMatrix ); directLight.color *= ogCloud( ogW.xz );\n#ifdef USE_SHADOWMAP\n if ( receiveShadow ) directLight.color *= ogCarShade( ogW + geometryNormal * mat3( viewMatrix ) * .05 );\n#endif\n }');
  for (const k of ['lambert', 'standard', 'physical', 'phong', 'toon']) if (THREE.ShaderLib[k]) Object.assign(THREE.ShaderLib[k].uniforms, { uCl: { value: cloud }, ogCar: { value: SHADE.map }, ogCarM: { value: SHADE.mat }, ogCarP: { value: SHADE.par } });
}
export const clouds = (t, k) => { cloud.x = -t * 5.2; cloud.y = -t * 2.1; cloud.z = k; };
const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(renderer) {
    this.r = renderer; this.on = false; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.size = new THREE.Vector2(); this.w = this.h = 0;
    const mk = (fs, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 u;' + fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, toneMapped: false, ...o });
    const LIN = 'uniform sampler2D tD;uniform vec2 nf;float lz(vec2 p){ float d=textureLod(tD,p,0.).r*2.-1.; return 2.*nf.x*nf.y/(nf.y+nf.x-d*(nf.y-nf.x)); }';
    // contact shading: 11 samples on a turning spiral, two sizes at once (fine creases and the foot of walls and trees)
    this.ao = mk(`${LIN}uniform vec2 px,k;uniform float R,P;vec3 P3(vec2 p){ float z=lz(p); return vec3((p*2.-1.)*k*z,-z); }
      void main(){ vec3 c=P3(u); float z=-c.z; if(z>900.){ gl_FragColor=vec4(1.,1.,0.,1.); return; } vec3 l=P3(u-vec2(px.x,0.)),r=P3(u+vec2(px.x,0.)),b=P3(u-vec2(0.,px.y)),t=P3(u+vec2(0.,px.y)); vec3 dx=abs(l.z-c.z)<abs(r.z-c.z)?c-l:r-c,dy=abs(b.z-c.z)<abs(t.z-c.z)?c-b:t-c; vec3 n=normalize(cross(dx,dy));
        vec2 g=floor(mod(gl_FragCoord.xy,4.)); float a0=(g.x*4.+mod(g.y*7.+g.x*3.,16.))*.3927; float s=0.,w=0.; float rp=R*P/z; for(int i=0;i<11;i++){ float f=(float(i)+.6)/11.,a=a0+float(i)*2.39996; float m=mix(.10,1.,f*f); vec3 v=P3(u+vec2(cos(a),sin(a))*m*rp*vec2(px.x/px.y,1.))-c; float d2=dot(v,v),h=dot(v,n)-.045-.0009*z; float rr=R*R*mix(.5,3.4,f); s+=max(0.,h)*inversesqrt(d2+.02)*max(0.,1.-d2/rr); }
        gl_FragColor=vec4(clamp(1.-s*.205,0.,1.),z*.001,0.,1.); }`, { tD: null, nf: new THREE.Vector2(), px: new THREE.Vector2(), k: new THREE.Vector2(), R: 3.2, P: 1 });
    this.blur = mk('uniform sampler2D t;uniform vec2 px;void main(){ vec2 c=texture2D(t,u).rg; float s=0.,w=0.; for(int i=0;i<4;i++)for(int j=0;j<4;j++){ vec2 q=texture2D(t,u+(vec2(float(i),float(j))-1.5)*px).rg; float k=max(.001,1.-abs(q.g-c.g)/(c.g*.022+.0006)); s+=q.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.,1.); }', { t: null, px: new THREE.Vector2() });
    this.bright = mk('uniform sampler2D t;uniform vec2 px;void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.); c+=min(texture2D(t,u+o*px).rgb,vec3(14.)); } c*=.25; float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(.95,2.3,l),1.); }', { t: null, px: new THREE.Vector2() });
    this.down = mk('uniform sampler2D t;uniform vec2 px;void main(){ vec3 c=texture2D(t,u).rgb*.25; c+=(texture2D(t,u+px).rgb+texture2D(t,u-px).rgb+texture2D(t,u+vec2(px.x,-px.y)).rgb+texture2D(t,u+vec2(-px.x,px.y)).rgb)*.1875; gl_FragColor=vec4(c,1.); }', { t: null, px: new THREE.Vector2() });
    this.up = mk('uniform sampler2D t;uniform vec2 px;uniform float k;void main(){ vec3 c=texture2D(t,u).rgb*.25; c+=(texture2D(t,u+px).rgb+texture2D(t,u-px).rgb+texture2D(t,u+vec2(px.x,-px.y)).rgb+texture2D(t,u+vec2(-px.x,px.y)).rgb)*.1875; gl_FragColor=vec4(c*k,1.); }', { t: null, px: new THREE.Vector2(), k: 0.9 }, { blending: THREE.AdditiveBlending, transparent: true });
    this.out = mk(`uniform sampler2D t,tA,tB;uniform vec2 px;uniform float uAo,uBl,uSh,uSun,uGl;
      void main(){ vec3 c=texture2D(t,u).rgb; if(uGl>.01){ float b_=floor(u.y*46.),n_=fract(sin(b_*91.7+floor(uGl*21.)*13.)*4375.5),o_=(n_-.5)*.030*uGl*step(.55,n_); c=vec3(texture2D(t,u+vec2(o_+.0022*uGl,0.)).r,texture2D(t,u+vec2(o_,0.)).g,texture2D(t,u+vec2(o_-.0022*uGl,0.)).b); } if(uSh>0.){ vec3 a=texture2D(t,u+vec2(px.x,0.)).rgb,b=texture2D(t,u-vec2(px.x,0.)).rgb,d=texture2D(t,u+vec2(0.,px.y)).rgb,e=texture2D(t,u-vec2(0.,px.y)).rgb; vec3 lo=min(c,min(min(a,b),min(d,e))),hi=max(c,max(max(a,b),max(d,e))); c=clamp(c+(c*4.-a-b-d-e)*uSh,lo*.86,hi*1.10); }
        float o=mix(1.,texture2D(tA,u).r,uAo); c*=mix(vec3(o*.80+.20*o*o,o*.86+.14*o*o,o),vec3(1.),smoothstep(.0,1.,o)*o); c+=texture2D(tB,u).rgb*uBl;
        vec2 v=u-.5; c*=1.-.34*smoothstep(.30,.86,length(v*vec2(1.06,1.))); c+=vec3(1.,.80,.52)*uSun*pow(max(0.,1.-length(u-vec2(-.05,1.08))*.92),2.2);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.; }`, { t: null, tA: null, tB: null, px: new THREE.Vector2(), uAo: 1, uBl: 0.16, uSh: 0.10, uSun: 0.055, uGl: 0 }, { toneMapped: true });
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
  }
  // level: { ao: 0..1, bloom, msaa, sharp }
  level(o) { const was = this.o; this.o = o; this.on = !!o; if (!o || (was && was.msaa !== o.msaa)) this.free(); if (o) { const U = this.out.uniforms; U.uAo.value = o.ao; U.uBl.value = o.bloom; U.uSh.value = o.sharp; } }
  free() { for (const k of ['rt', 'a1', 'a2']) { this[k]?.depthTexture?.dispose(); this[k]?.dispose(); this[k] = null; } this.b?.forEach(t => t.dispose()); this.b = null; this.w = 0; }
  fit() {
    this.r.getDrawingBufferSize(this.size); const w = this.size.x, h = this.size.y; if (w === this.w && h === this.h) return; this.free(); this.w = w; this.h = h; const D = new THREE.DepthTexture(w, h, THREE.UnsignedIntType), o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, depthTexture: D, samples: this.o.msaa }); const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1); if (this.o.ao) { const q = { ...o, type: THREE.HalfFloatType, format: THREE.RGFormat }; this.a1 = new THREE.WebGLRenderTarget(W, H, { ...q, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.a2 = new THREE.WebGLRenderTarget(W, H, q); }
    this.b = [4, 8, 16, 32, 64].map(k => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)), o));
  }
  pass(m, to, t, src) { this.q.material = m; if (t) { (m.uniforms.t).value = t; m.uniforms.px.value.set(1 / src.width, 1 / src.height); } this.r.setRenderTarget(to); this.r.render(this.s, this.cam); }
  render(scene, cam) {
    const r = this.r, I = r.info; if (!this.on) { r.render(scene, cam); this.calls = I.render.calls; this.tris = I.render.triangles; return; } this.fit(); I.autoReset = false; I.reset(); r.setRenderTarget(this.rt); r.clear(); r.render(scene, cam); this.calls = I.render.calls; this.tris = I.render.triangles; const sh = r.shadowMap.enabled, ac = r.autoClear; r.shadowMap.enabled = false; r.autoClear = false; const { rt, a1, a2, b } = this;
    if (a1) { const U = this.ao.uniforms, k = Math.tan(cam.fov * Math.PI / 360); U.tD.value = rt.depthTexture; U.nf.value.set(cam.near, cam.far); U.px.value.set(1 / a1.width, 1 / a1.height); U.k.value.set(k * cam.aspect, k); U.P.value = 0.5 / k; this.pass(this.ao, a1); this.pass(this.blur, a2, a1.texture, a1); }
    this.pass(this.bright, b[0], rt.texture, rt); for (let i = 1; i < b.length; i++) this.pass(this.down, b[i], b[i - 1].texture, b[i - 1]); for (let i = b.length - 1; i > 0; i--) this.pass(this.up, b[i - 1], b[i].texture, b[i]);
    const U = this.out.uniforms; U.tA.value = a2 ? a2.texture : this.white; U.tB.value = b[0].texture; this.pass(this.out, null, rt.texture, rt); r.shadowMap.enabled = sh; r.autoClear = ac; I.autoReset = true;
  }
}
