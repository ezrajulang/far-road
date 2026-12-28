/* ---------- Graphics base: shared uniforms, sky, clouds, fog, post ---------- */
const T3 = THREE, V3 = T3.Vector3, clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const HF = T3.HalfFloatType;

const U = {
  uTime: { value: 0 }, uSun: { value: new V3(0, 1, 0) }, uSunCol: { value: new V3(1, 1, 1) }, uMoon: { value: new V3(0, -1, 0) }, uNight: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 },
  uOver: { value: 0 }, uCov: { value: .5 }, uFog: { value: new T3.Vector4(1e-4, .0025, 0, 0) }, uCS: { value: new T3.Vector4(0, 0, .5, 1) },
  tAtmo: { value: null }, tCA: { value: null }, tCB: { value: null }, uCMix: { value: 0 }, tNoise: { value: null }, tN3: { value: null }, uBike: { value: new V3() }, uGrassR: { value: 60 }, uNearR: { value: 110 }, uTreeR: { value: 1500 }, tBSh: { value: null }, uBSh: { value: new T3.Matrix4() }, uBSK: { value: 0 }, uExp: { value: 1 }
};

/* ground textures (tex/*.webp): one array texture, two layers per material: colour + height, normal */
const TEXN = ['grass', 'meadow', 'forest', 'dirt', 'rock', 'sand', 'asphalt'];
U.tTex = { value: null };
const Tex = {
  leaves: null, blades: null, done: 0,
  async bmp(n) { const r = await fetch('tex/' + n + '.webp'); if (!r.ok) throw new Error(n); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); this.done++; return b; },
  async load(S, tick) {
    const D = new Uint8Array(S * S * 4 * TEXN.length * 2), c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }), fb = [[108, 128, 62], [106, 124, 60], [104, 82, 46], [128, 110, 84], [132, 126, 114], [184, 162, 126], [80, 79, 78]];
    const pix = b => { x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, S, S); return x.getImageData(0, 0, S, S).data; }, n4 = S * S * 4, step = () => tick(this.done / (TEXN.length * 2 + 2));
    await Promise.all(TEXN.map(async (n, i) => { try { const [a, b] = await Promise.all([this.bmp(n + '_c'), this.bmp(n + '_n')]); step(); const p = pix(a).slice(), q = pix(b), o = i * 2 * n4; for (let k = 0; k < n4; k += 4) { D[o + k] = p[k]; D[o + k + 1] = p[k + 1]; D[o + k + 2] = p[k + 2]; D[o + k + 3] = q[k + 2]; D[o + n4 + k] = q[k]; D[o + n4 + k + 1] = q[k + 1]; D[o + n4 + k + 2] = q[k + 2]; D[o + n4 + k + 3] = 255; } } catch (e) { const z = U.tNoise.value.image.data, o = i * 2 * n4; for (let k = 0; k < n4; k += 4) { const j = ((k >> 2) % S & 511) + (((k >> 2) / S | 0) & 511) * 512, v = .55 + z[j * 4 + 1] / 255 * .5 + z[j * 4 + 3] / 255 * .4; for (let m = 0; m < 3; m++) D[o + k + m] = Math.min(255, fb[i][m] * v); D[o + k + 3] = z[j * 4 + 1]; D[o + n4 + k] = D[o + n4 + k + 1] = 128; D[o + n4 + k + 2] = z[j * 4 + 1]; D[o + n4 + k + 3] = 255; } } }));
    const t = new T3.DataArrayTexture(D, S, S, TEXN.length * 2); t.format = T3.RGBAFormat; t.type = T3.UnsignedByteType; t.wrapS = t.wrapT = T3.RepeatWrapping; t.magFilter = T3.LinearFilter; t.minFilter = T3.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; U.tTex.value = t;
    const cut = async n => { try { const b = await this.bmp(n); const q = new T3.Texture(b); q.flipY = false; q.premultiplyAlpha = false; q.generateMipmaps = true; q.minFilter = T3.LinearMipmapLinearFilter; q.anisotropy = 4; q.needsUpdate = true; step(); return q; } catch (e) { return null; } }; [this.leaves, this.blades] = await Promise.all([cut('leaves'), cut('blades')]);
  }
};
const TEXLIB = `
uniform highp sampler2DArray tTex;
vec3 lin2(vec4 c){ return c.rgb*c.rgb*(.30*c.rgb+.70); }
`;
/* noise textures */
function makeNoise() {
  const S = 512, d = new Uint8Array(S * S * 4), r = WC.rng(5);
  const per = (f) => { const g = new Float32Array(f * f); for (let i = 0; i < g.length; i++) g[i] = r(); return (x, y) => { x *= f; y *= f; const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a0 = a % f, a1 = (a + 1) % f, b0 = (b % f) * f, b1 = ((b + 1) % f) * f; return lerp(lerp(g[b0 + a0], g[b0 + a1], u), lerp(g[b1 + a0], g[b1 + a1], u), v); }; };
  const oct = (f0, n) => { const L = []; for (let i = 0; i < n; i++) L.push(per(f0 << i)); return (x, y) => { let s = 0, a = .5, t = 0; for (const q of L) { s += a * q(x, y); t += a; a *= .56; } return s / t; }; };
  const A = oct(4, 6), B = oct(16, 5), D = oct(96, 2); const cells = [], F = 28; for (let i = 0; i < F * F; i++) cells.push(r(), r());
  const wor = (x, y) => { x *= F; y *= F; const a = Math.floor(x), b = Math.floor(y); let m = 9; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const k = (((b + j + F) % F) * F + (a + i + F) % F) * 2; const dx = a + i + cells[k] - x, dy = b + j + cells[k + 1] - y; m = Math.min(m, dx * dx + dy * dy); } return Math.sqrt(m); };
  const con = v => clamp((v - .5) * 1.9 + .5, 0, 1);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = i / S, y = j / S, k = (j * S + i) * 4; d[k] = con(A(x, y)) * 255; d[k + 1] = con(B(x, y)) * 255; d[k + 2] = clamp(1 - wor(x, y), 0, 1) * 255; d[k + 3] = D(x, y) * 255; }
  const t = new T3.DataTexture(d, S, S); t.wrapS = t.wrapT = T3.RepeatWrapping; t.magFilter = T3.LinearFilter; t.minFilter = T3.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; U.tNoise.value = t;
  const n = 256, v = new Uint8Array(n * n), e = new Uint8Array(n * n * 4); for (let i = 0; i < v.length; i++) v[i] = r() * 256; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 4; e[k] = v[j * n + i]; e[k + 1] = v[((j + 239) & 255) * n + ((i + 37) & 255)]; e[k + 2] = r() * 256; e[k + 3] = 255; }
  const t2 = new T3.DataTexture(e, n, n); t2.wrapS = t2.wrapT = T3.RepeatWrapping; t2.magFilter = t2.minFilter = T3.LinearFilter; t2.needsUpdate = true; U.tN3.value = t2;
}

const SKYLIB = `
uniform sampler2D tAtmo, tCA, tCB, tNoise; uniform float uCMix, uTime, uOver, uNight, uWet; uniform vec3 uSun, uSunCol; uniform vec4 uFog, uCS;
vec2 skyUV(vec3 d){ float e = asin(clamp(d.y,-1.,1.))/1.5707963; return vec2(atan(d.z,d.x)*.15915494+.5, sqrt(clamp((e+.04)/1.04,0.,1.))); }
vec3 atmo(vec3 d){ return textureLod(tAtmo, skyUV(d), 0.).rgb; }
vec3 skyFull(vec3 d){ vec2 u = skyUV(d); vec4 c = mix(textureLod(tCA,u,0.), textureLod(tCB,u,0.), uCMix); return textureLod(tAtmo,u,0.).rgb*c.a + c.rgb; }
float cloudShade(vec3 w){ vec2 p = (w.xz + uSun.xz/max(uSun.y,.18)*(600.-w.y))*.00021 + uCS.xy; float n = texture2D(tNoise,p).r*.75 + texture2D(tNoise,p*3.1+.4).r*.25; return mix(1., smoothstep(uCS.z-.13, uCS.z+.13, n)*.86+.14, uCS.w); }
uniform highp sampler2D tBSh; uniform mat4 uBSh; uniform float uBSK;
/* own small shadow map for the bike and rider: sharp at the tyres, softer away from them */
float bsD(vec2 u){ vec4 t=textureLod(tBSh,u,0.); return dot(t,vec4(5.9371814e-8,1.5199185e-5,3.8909912e-3,.99609375)); }
float bikeShade(vec3 w){ if(uBSK<.01) return 1.; vec3 p=(uBSh*vec4(w,1.)).xyz; if(p.x<.02||p.x>.98||p.y<.02||p.y>.98||p.z>.999) return 1.; float m=uBSK, z=p.z-.014/480.; float a=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float bl=0.,bn=0.; for(int i=0;i<5;i++){ float f=float(i); float r=sqrt((f+.5)/5.)*.075/m, t=f*2.3999632+a; float d=bsD(p.xy+vec2(cos(t),sin(t))*r); if(d<z){ bl+=d; bn+=1.; } } if(bn<.5) return 1.; float pr=clamp((p.z-bl/bn)*480.*.035+.006,.006,.16)/m; float s=0.; for(int i=0;i<9;i++){ float f=float(i); float r=sqrt((f+.5)/9.)*pr, t=f*2.3999632+a; s+=step(z,bsD(p.xy+vec2(cos(t),sin(t))*r)); } return s/9.; }
vec3 applyFog(vec3 c, vec3 wp){ vec3 v = wp-cameraPosition; float D = length(v); vec3 d = v/max(D,.001); float b = uFog.y, by = b*v.y; float I = abs(by)<.001 ? 1. : (1.-exp(-by))/by; float k = uFog.x*exp(-b*max(cameraPosition.y,0.))*I*D + D*uFog.z; vec3 ext = exp(-k*mix(vec3(.72,1.,1.42),vec3(1.),uFog.w)); vec3 L = atmo(normalize(vec3(d.x,max(d.y,0.)+.035,d.z))); return c*ext + L*(1.-ext); }
`;
/* replace three's fog with aerial perspective and add drifting cloud shadows */
T3.ShaderChunk.fog_pars_vertex = `\n#ifdef USE_FOG\n varying vec3 vWPos;\n#endif\n`;
T3.ShaderChunk.fog_vertex = `\n#ifdef USE_FOG\n #ifdef CUSTOM_WPOS\n vWPos = cwp;\n #else\n vec4 fwp = vec4(transformed,1.);\n #ifdef USE_INSTANCING\n fwp = instanceMatrix*fwp;\n #endif\n vWPos = (modelMatrix*fwp).xyz;\n #endif\n#endif\n`;
T3.ShaderChunk.fog_pars_fragment = `\n#ifdef USE_FOG\n varying vec3 vWPos;\n ${SKYLIB}\n#endif\n`;
T3.ShaderChunk.fog_fragment = `\n#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWPos);\n#endif\n`;
T3.ShaderChunk.lights_fragment_begin = T3.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n#ifdef USE_FOG\n directLight.color *= cloudShade(vWPos)*bikeShade(vWPos);\n#endif\n');

function hook(m, key, fn) { m.onBeforeCompile = s => { Object.assign(s.uniforms, U); if (fn) fn(s); }; m.customProgramCacheKey = () => key; return m; }
const rep = (s, a, b) => { if (!s.includes(a)) console.warn('shader hook missing', a); return s.replace(a, b); };

/* the headlight stays in the light list all day (adding a light at dusk would rebuild every shader), and costs nothing while it is off */
{ const c = T3.ShaderChunk.lights_fragment_begin, a = 'getSpotLightInfo( spotLight, geometryPosition, directLight );', b = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );', i = c.indexOf(a), j = c.indexOf(b, i); if (i > 0 && j > 0) T3.ShaderChunk.lights_fragment_begin = c.slice(0, i) + 'if(spotLight.color.r>0.){ ' + c.slice(i, j + b.length) + ' }' + c.slice(j + b.length); else console.warn('spot light chunk not found'); }

/* full screen helper */
const fsCam = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsGeo = new T3.BufferGeometry(); fsGeo.setAttribute('position', new T3.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); fsGeo.setAttribute('uv', new T3.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const fsMesh = new T3.Mesh(fsGeo); fsMesh.frustumCulled = false; const fsScene = new T3.Scene(); fsScene.add(fsMesh);
const fsMat = (frag, un, o) => new T3.ShaderMaterial(Object.assign({ uniforms: un, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vUv;\n' + frag, depthTest: false, depthWrite: false }, o));
function blit(mat, rt) { fsMesh.material = mat; R3.setRenderTarget(rt); R3.render(fsScene, fsCam); }
const RT = (w, h, o) => new T3.WebGLRenderTarget(w, h, Object.assign({ type: HF, depthBuffer: false, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, generateMipmaps: false }, o));

/* atmosphere: single scattering, same numbers in GLSL and JS */
const ATM = `
const float Re=6371e3, Ra=6471e3; const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6), bO=vec3(.65e-6,1.881e-6,.085e-6)*.7; const float bM=7e-6;
vec2 rsi(vec3 o, vec3 d, float r){ float b=dot(o,d), c=dot(o,o)-r*r, h=b*b-c; if(h<0.) return vec2(1e9,-1e9); h=sqrt(h); return vec2(-b-h,-b+h); }
vec3 od(vec3 p){ float h=length(p)-Re; return vec3(exp(-h/8000.), exp(-h/1200.), max(0.,1.-abs(h-25000.)/15000.)); }
vec3 tau(vec3 o){ return o.x*bR + o.y*bM*1.1 + o.z*bO; }
vec3 sunT(vec3 p, vec3 s){ if(rsi(p,s,Re-2000.).x>0. && rsi(p,s,Re-2000.).x<1e8) return vec3(0.); float L=rsi(p,s,Ra).y/8.; vec3 a=vec3(0.); for(int i=0;i<8;i++) a+=od(p+s*L*(float(i)+.5)); return exp(-tau(a*L)); }
vec3 scatter(vec3 d, vec3 s){ vec3 o=vec3(0.,Re+300.,0.); float L=rsi(o,d,Ra).y; vec2 g=rsi(o,d,Re-3000.); if(g.x>0.) L=min(L,g.x); vec3 a=vec3(0.),R=vec3(0.),M=vec3(0.); float mu=dot(d,s), pR=.0596831*(1.+mu*mu), gg=.77, pM=.1193662*((1.-gg*gg)*(1.+mu*mu))/((2.+gg*gg)*pow(1.+gg*gg-2.*gg*mu,1.5)); float t0=0.;
 for(int i=0;i<20;i++){ float x=(float(i)+1.)/20.; float t1=L*x*x; float dt=t1-t0; vec3 p=o+d*(t0+dt*.5); t0=t1; vec3 h=od(p); a+=h*dt; vec3 T=exp(-tau(a))*sunT(p,s); R+=T*h.x*dt; M+=T*h.y*dt; }
 vec3 c = 22.*(R*bR*(pR+.028) + M*bM*(pM+.01)); return c; }
`;
const JR = [5.8e-6, 13.5e-6, 33.1e-6], JO = [.65e-6 * .7, 1.881e-6 * .7, .085e-6 * .7], jRe = 6371e3, jRa = 6471e3;
function jrsi(o, d, r) { const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], c = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - r * r, h = b * b - c; if (h < 0) return [1e9, -1e9]; const q = Math.sqrt(h); return [-b - q, -b + q]; }
function jod(p) { const h = Math.hypot(...p) - jRe; return [Math.exp(-h / 8000), Math.exp(-h / 1200), Math.max(0, 1 - Math.abs(h - 25000) / 15000)]; }
function jtau(a) { return [0, 1, 2].map(k => a[0] * JR[k] + a[1] * 7.7e-6 + a[2] * JO[k]); }
function jsunT(p, s) { const g = jrsi(p, s, jRe - 2000); if (g[0] > 0 && g[0] < 1e8) return [0, 0, 0]; const L = jrsi(p, s, jRa)[1] / 8, a = [0, 0, 0]; for (let i = 0; i < 8; i++) { const t = L * (i + .5), o = jod([p[0] + s[0] * t, p[1] + s[1] * t, p[2] + s[2] * t]); for (let k = 0; k < 3; k++) a[k] += o[k] * L; } return jtau(a).map(v => Math.exp(-v)); }
function jscatter(d, s) {
  const o = [0, jRe + 300, 0]; let L = jrsi(o, d, jRa)[1]; const g = jrsi(o, d, jRe - 3000); if (g[0] > 0) L = Math.min(L, g[0]); const a = [0, 0, 0], R = [0, 0, 0], M = [0, 0, 0], mu = d[0] * s[0] + d[1] * s[1] + d[2] * s[2], pR = .0596831 * (1 + mu * mu), G = .77, pM = .1193662 * ((1 - G * G) * (1 + mu * mu)) / ((2 + G * G) * Math.pow(1 + G * G - 2 * G * mu, 1.5)); let t0 = 0;
  for (let i = 0; i < 12; i++) { const x = (i + 1) / 12, t1 = L * x * x, dt = t1 - t0, m = t0 + dt / 2; t0 = t1; const p = [o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m], h = jod(p); for (let k = 0; k < 3; k++) a[k] += h[k] * dt; const T = jtau(a).map(v => Math.exp(-v)), S = jsunT(p, s); for (let k = 0; k < 3; k++) { R[k] += T[k] * S[k] * h[0] * dt; M[k] += T[k] * S[k] * h[1] * dt; } }
  return [0, 1, 2].map(k => 22 * (R[k] * JR[k] * (pR + .028) + M[k] * 7e-6 * (pM + .01)));
}

const NIGHTSKY = `vec3 nightSky(vec3 d){ return vec3(.0032,.0062,.0135)*(1.+1.6*exp(-max(d.y,0.)*5.)); }`;
const Sky = {
  init(q) {
    this.atmo = RT(256, 128, { wrapS: T3.RepeatWrapping }); U.tAtmo.value = this.atmo.texture;
    this.pano(q);
    const inv = `vec3 dirOf(vec2 u){ float e=(u.y*u.y*1.04-.04)*1.5707963, a=(u.x-.5)*6.2831853; return vec3(cos(e)*cos(a), sin(e), cos(e)*sin(a)); }`;
    this.mA = fsMat(ATM + inv + NIGHTSKY + `uniform vec3 uSun; uniform float uOver,uNight; void main(){ vec3 d=dirOf(vUv); vec3 c=scatter(d,uSun)*1.45+nightSky(d)*uNight; float l=dot(c,vec3(.25,.6,.15)); float flat_=mix(l,dot(scatter(normalize(vec3(uSun.x*.2,.5,uSun.z*.2)),uSun),vec3(.25,.6,.15))*1.5+.004*uNight,.75); c=mix(c,vec3(.86,.95,1.06)*flat_*(.75+.35*(1.-max(d.y,0.))),uOver); gl_FragColor=vec4(c,1.); }`, { uSun: U.uSun, uOver: U.uOver, uNight: U.uNight });
    this.mC = fsMat(ATM + inv + `uniform vec3 uSun,uSunCol; uniform sampler2D tN3,tAtmo; uniform float uCov,uTime,uOver,uNight; uniform vec3 uMoonC;
      const float H0=1500.,H1=4100.;
      float n3(vec3 x){ vec3 p=floor(x),f=fract(x); f=f*f*(3.-2.*f); vec2 uv=p.xy+vec2(37.,239.)*p.z+f.xy; vec2 g=textureLod(tN3,(uv+.5)/256.,0.).rg; return mix(g.x,g.y,f.z); }
      float den(vec3 p, bool hi){ float h=(length(p)-Re-H0)/(H1-H0); if(h<0.||h>1.) return 0.; vec3 q=vec3(p.x,p.y-Re,p.z)*.00042+vec3(uTime*.0022,0.,uTime*.0009); float big=n3(q*vec3(.16,.0,.16)+7.); float b=n3(q)*.52+n3(q*2.1+3.)*.27+n3(q*4.3)*.13; if(hi) b+=n3(q*9.1)*.065+n3(q*19.)*.032; else b+=.048; float c=mix(uCov+.34*(big-.5),1.,uOver*.75); float prof=smoothstep(0.,.07,h)*(1.-smoothstep(.25,1.,h)*.55); float thr=1.-c+h*.30*(1.-uOver); return clamp((b*prof-thr*.72)*5.5,0.,1.); }
      float hg(float m,float g){ return .0795775*(1.-g*g)/pow(1.+g*g-2.*g*m,1.5); }
      void main(){ vec3 d=dirOf(vUv); vec3 o=vec3(0.,Re+100.,0.); vec3 acc=vec3(0.); float T=1.; vec3 S=uSun; float nightK=step(uSun.y,-.09); if(nightK>.5) S=uMoonC; float mu=dot(d,S);
        vec3 sc=nightK>.5?vec3(.10,.13,.19):22.*sunT(vec3(0.,Re+2500.,0.),uSun)*(1.-.72*uOver);
        vec3 amb=textureLod(tAtmo,vec2(.25,.8),0.).rgb*.55+textureLod(tAtmo,vec2(.75,.55),0.).rgb*.45; vec3 hz=textureLod(tAtmo,vec2(vUv.x,.27),0.).rgb;
        if(d.y>-.012){ float a=rsi(o,d,Re+H0).y, b=rsi(o,d,Re+H1).y; b=min(b,a+15000.); if(a<75000.){ const int N=54; float st=(b-a)/float(N); float j=textureLod(tN3,gl_FragCoord.xy/256.,0.).b; float dist=0.,wt=0.; float ph=mix(hg(mu,.72),hg(mu,-.12),.42)+.35*hg(mu,.95);
          for(int i=0;i<N;i++){ vec3 p=o+d*(a+st*(float(i)+j)); float k=den(p,true); if(k>.005){ float l=0.,sl=95.; for(int q=0;q<5;q++){ l+=den(p+S*sl*(float(q)+.7),q<2)*sl; sl*=1.65; } float h=(length(p)-Re-H0)/(H1-H0); float od_=l*.0068; float be=exp(-od_)+.22*exp(-od_*.22)*.9; float pw=1.-exp(-k*3.2); vec3 Lc=sc*be*(ph*6.2)*mix(.6,1.,pw)*.62+amb*(.55+.85*h); float dT=exp(-k*st*.0085); acc+=T*(1.-dT)*Lc; wt+=T*(1.-dT); dist+=T*(1.-dT)*(a+st*float(i)); T*=dT; if(T<.02) break; } }
          if(wt>.001){ dist/=wt; float ae=exp(-dist/42000.); acc=mix(hz*wt,acc,ae); }
          } 
          float ci=rsi(o,d,Re+9000.).y; vec3 p=o+d*ci; vec2 q=p.xz*.00006+uTime*.0002; float w=n3(vec3(q*vec2(1.,3.2),1.))*.5+n3(vec3(q*vec2(2.3,8.),4.))*.28+n3(vec3(q*vec2(5.,21.),9.))*.16+n3(vec3(q*vec2(11.,47.),2.))*.08; float cz=smoothstep(.50,.86,w)*.42*(1.-uOver)*smoothstep(.0,.16,d.y); vec3 cc=sc*(.05+.30*hg(mu,.68))*1.2+amb*.75; acc+=T*cz*cc*exp(-ci/220000.); T*=1.-cz; }
        { vec2 g=d.xz/(max(d.y,0.)+.16)*.55+uTime*.004; float w=n3(vec3(g,1.))*.5+n3(vec3(g*2.3,3.))*.3+n3(vec3(g*5.1,6.))*.2; acc*=mix(1.,.50+w*1.05,uOver); } float hzf=smoothstep(-.012,.02,d.y); gl_FragColor=vec4(acc*hzf,mix(1.,T,hzf)); }`, { uSun: U.uSun, uSunCol: U.uSunCol, tN3: U.tN3, tAtmo: U.tAtmo, uCov: U.uCov, uTime: U.uTime, uOver: U.uOver, uNight: U.uNight, uMoonC: U.uMoon });
    /* dome */
    this.dome = new T3.Mesh(fsGeo, new T3.ShaderMaterial({ uniforms: Object.assign({ iP: { value: new T3.Matrix4() }, iV: { value: new T3.Matrix4() }, uMoon: U.uMoon, uDisc: { value: 1 } }, U), depthWrite: false, depthFunc: T3.LessEqualDepth,
      vertexShader: 'uniform mat4 iP,iV; varying vec3 vD; void main(){ vec4 p=iP*vec4(position.xy,1.,1.); vD=(iV*vec4(p.xyz/p.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }',
      fragmentShader: SKYLIB + `uniform vec3 uMoon; uniform float uDisc; varying vec3 vD; uniform sampler2D tN3;
        float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
        void main(){ vec3 d=normalize(vD); vec2 u=skyUV(d); vec2 tx=.85/vec2(textureSize(tCA,0)); vec4 c=vec4(0.); for(int i=0;i<5;i++){ vec2 q=u+tx*(i==0?vec2(0.):i==1?vec2(1.,.4):i==2?vec2(-.4,1.):i==3?vec2(-1.,-.4):vec2(.4,-1.)); c+=mix(textureLod(tCA,q,0.),textureLod(tCB,q,0.),uCMix)*.2; } vec3 s=textureLod(tAtmo,u,0.).rgb;
          float mu=dot(d,uSun); s+=uSunCol*uDisc*(smoothstep(.99988,.99994,mu)*60.+pow(max(mu,0.),900.)*.22)*(1.-uOver);
          if(uNight>.01){ vec3 q=d*190.; vec3 id=floor(q); float r=h31(id); vec3 f=fract(q)-.5; float st=step(.9925,r)*smoothstep(.42,.05,length(f))*(.35+.65*fract(r*913.))*(.75+.25*sin(uTime*3.+r*900.)); s+=vec3(.75,.85,1.)*st*.12*uNight*smoothstep(0.,.25,d.y)*(1.-uOver); float mm=dot(d,uMoon); float md=smoothstep(.99965,.99975,mm); vec3 t1=normalize(cross(uMoon,vec3(0.,1.,0.))); vec2 mp=vec2(dot(d,t1),dot(d,cross(t1,uMoon)))*38.; float cr=texture2D(tNoise,mp*.3+.2).r; s+=vec3(.9,.95,1.)*(md*(.35+.6*cr)*.55+pow(max(mm,0.),700.)*.012)*uNight*(1.-uOver); }
          gl_FragColor=vec4(s*c.a+c.rgb,1.); }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 5; this.dome.onBeforeRender = (r, s, cam) => { const m = this.dome.material.uniforms; m.iP.value.copy(cam.projectionMatrixInverse); m.iV.value.copy(cam.matrixWorld); };
  },
  pano(q) { if (this.c) this.c.forEach(r => r.dispose()); this.w = q.cloudW; this.h = this.w >> 2; this.c = [0, 1].map(() => RT(this.w, this.h, { wrapS: T3.RepeatWrapping })); U.tCA.value = this.c[0].texture; U.tCB.value = this.c[1].texture; this.front = 0; this.col = -1; this.cols = 128; this.age = 99; this.mixT = 1; },
  drawAtmo() { blit(this.mA, this.atmo); },
  /* clouds are ray marched into a panorama a few columns per frame, then cross-faded */
  step(n, dt) {
    if (this.col < 0) { this.age += dt; if (this.age > 3) { this.col = 0; this.age = 0; } }
    if (this.col >= 0) { const b = this.c[1 - this.front], cw = this.w / this.cols; for (; n > 0 && this.col < this.cols; n--, this.col++) { b.scissorTest = true; b.scissor.set(this.col * cw, 0, cw, this.h); b.viewport.set(0, 0, this.w, this.h); blit(this.mC, b); } if (this.col >= this.cols && this.mixT >= 1) { this.front = 1 - this.front; this.col = -1; this.mixT = 0; } }
    if (this.mixT < 1) this.mixT = Math.min(1, this.mixT + dt / 4.5); const e = this.mixT; U.uCMix.value = this.front ? e : 1 - e;
  },
  full() { this.col = 0; this.mixT = 1; this.step(999, 0); this.mixT = 1; U.uCMix.value = this.front; }
};

/* post: bloom, sun shafts, tone map, grade */
const Post = {
  init(q) {
    this.q = q; const t = { value: null };
    this.down = fsMat(`uniform sampler2D t; uniform vec2 px; uniform float th; void main(){ vec3 c=vec3(0.); float w=0.; for(int i=-1;i<2;i++) for(int j=-1;j<2;j++){ vec3 s=min(texture2D(t,vUv+vec2(i,j)*px).rgb,vec3(60.)); float k=1./(1.+max(s.r,max(s.g,s.b))*.12); c+=s*k; w+=k; } c/=w; float l=max(c.r,max(c.g,c.b)); c*=th>0.?smoothstep(th*.55,th*2.2,l):1.; gl_FragColor=vec4(c,1.); }`, { t: { value: null }, px: { value: new T3.Vector2() }, th: { value: 0 } });
    this.up = fsMat(`uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(t,vUv).rgb*.25; c+=(texture2D(t,vUv+vec2(px.x,0.)).rgb+texture2D(t,vUv-vec2(px.x,0.)).rgb+texture2D(t,vUv+vec2(0.,px.y)).rgb+texture2D(t,vUv-vec2(0.,px.y)).rgb)*.125; c+=(texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+vec2(px.x,-px.y)).rgb+texture2D(t,vUv+vec2(-px.x,px.y)).rgb)*.0625; gl_FragColor=vec4(c*k,1.); }`, { t: { value: null }, px: { value: new T3.Vector2() }, k: { value: 1 } }, { blending: T3.CustomBlending, blendSrc: T3.OneFactor, blendDst: T3.OneFactor, blendEquation: T3.AddEquation });
    this.rays = fsMat(`uniform sampler2D t; uniform vec2 s; uniform float k; void main(){ vec2 d=(s-vUv)/22.*.85; vec2 u=vUv; vec3 c=vec3(0.); float w=1.; for(int i=0;i<22;i++){ u+=d; c+=min(texture2D(t,u).rgb,vec3(9.))*w; w*=.94; } gl_FragColor=vec4(c/22.*k,1.); }`, { t: { value: null }, s: { value: new T3.Vector2() }, k: { value: 0 } });
    this.comp = fsMat(`uniform sampler2D t,b,r; uniform vec2 px; uniform float uExp,uSpd,uTime,uSharp,uFade,uB; uniform vec3 uTint;
      vec3 aces(vec3 c){ const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=a*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(b*c,0.,1.); }
      void main(){ vec2 c0=vUv-.5; float r2=dot(c0,c0); vec3 c;
      #ifdef BLUR
        float bl=uSpd*smoothstep(.05,.42,r2); if(bl>.002){ c=vec3(0.); for(int i=0;i<7;i++) c+=texture2D(t,vUv-c0*bl*(float(i)/7.)).rgb; c/=7.; } else c=texture2D(t,vUv).rgb;
      #else
        c=texture2D(t,vUv).rgb;
      #endif
        c=min(c,vec3(200.)); if(uSharp>0.){ vec3 n=texture2D(t,vUv+vec2(px.x,0.)).rgb+texture2D(t,vUv-vec2(px.x,0.)).rgb+texture2D(t,vUv+vec2(0.,px.y)).rgb+texture2D(t,vUv-vec2(0.,px.y)).rgb; vec3 h=c-min(n*.25,vec3(200.)); c=max(c+clamp(h*uSharp,-c*.35,c*.35),0.); }
        c+=texture2D(b,vUv).rgb*uB+texture2D(r,vUv).rgb; c*=uExp*uTint; c*=1.-r2*.55; c=aces(c*1.18);
        c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,.99); c=pow(c,vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.08); c+=vec3(.012,.004,-.010)*smoothstep(.35,.9,c.g)+vec3(-.004,.002,.010)*(1.-smoothstep(0.,.35,c.g));
        float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453); c+=(g-.5)*.014; gl_FragColor=vec4(c*uFade,1.); }`,
      { t: { value: null }, b: { value: null }, r: { value: null }, px: { value: new T3.Vector2() }, uExp: U.uExp, uSpd: { value: 0 }, uTime: U.uTime, uSharp: { value: q.sharp }, uFade: { value: 1 }, uB: { value: .1 }, uTint: { value: new V3(1, 1, 1) } }, { defines: q.blur ? { BLUR: 1 } : {} });
    this.black = new T3.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
  },
  tune(q) { this.q = q; this.comp.uniforms.uSharp.value = q.sharp; this.comp.defines = q.blur ? { BLUR: 1 } : {}; this.comp.needsUpdate = true; },
  size(w, h) { this.w = w; this.h = h; const q = this.q; [this.rt, this.rr, ...(this.m || [])].forEach(r => r && r.dispose()); this.rt = RT(w, h, { depthBuffer: true, samples: q.msaa }); this.m = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < q.bloom; i++) { this.m.push(RT(Math.max(2, a), Math.max(2, b))); a >>= 1; b >>= 1; } this.rr = RT(Math.max(2, w >> 2), Math.max(2, h >> 2)); },
  draw(sunNdc, spd) {
    const m = this.m, d = this.down.uniforms, u = this.up.uniforms, c = this.comp.uniforms; let src = this.rt;
    for (let i = 0; i < m.length; i++) { d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.th.value = i ? 0 : 1.5 / U.uExp.value; blit(this.down, m[i]); src = m[i]; }
    let rays = null; if (this.q.rays && sunNdc && m.length > 1) { this.rays.uniforms.t.value = m[1].texture; this.rays.uniforms.s.value.set(sunNdc.x * .5 + .5, sunNdc.y * .5 + .5); this.rays.uniforms.k.value = sunNdc.k; if (sunNdc.k > .002) { blit(this.rays, this.rr); rays = this.rr.texture; } }
    R3.autoClear = false; for (let i = m.length - 1; i > 0; i--) { u.t.value = m[i].texture; u.px.value.set(1 / m[i].width, 1 / m[i].height); u.k.value = 1; blit(this.up, m[i - 1]); } R3.autoClear = true;
    c.t.value = this.rt.texture; c.b.value = m.length ? m[0].texture : this.black; c.uB.value = .055; c.r.value = rays || this.black; c.px.value.set(1 / this.w, 1 / this.h); c.uSpd.value = spd; blit(this.comp, null);
  }
};
