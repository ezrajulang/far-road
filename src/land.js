/* ---------- Land: worker queue, terrain, water, trees, grass ---------- */
const Gen = {
  q: [], busy: 0, id: 0, cb: new Map(), w: [], max: 4,
  start(seed) {
    this.w.forEach(x => x.w && x.w.terminate()); this.w = []; this.q = []; this.done = []; this.cb.clear(); this.busy = 0;
    const n = clamp((navigator.hardwareConcurrency || 4) - 2, 1, 3);
    try {
      const src = `const W=(${WorldCore.toString()})(${seed});const T=(o,l)=>{if(!o||typeof o!=='object')return l;if(ArrayBuffer.isView(o)){if(!l.includes(o.buffer))l.push(o.buffer);return l}for(const k in o)T(o[k],l);return l};onmessage=e=>{const m=e.data;let r=null;try{r=W[m.f](...m.a)}catch(x){console.error(x)}postMessage({id:m.id,r},T(r,[]))};`;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      for (let i = 0; i < n; i++) { const w = new Worker(url), o = { w, n: 0 }; w.onmessage = e => { o.n--; const c = this.cb.get(e.data.id); this.cb.delete(e.data.id); if (c) this.done.push([c, e.data.r]); this.pump(); }; w.onerror = () => { o.dead = true; }; this.w.push(o); }
    } catch (e) { this.w = []; }
  },
  done: [],
  add(f, a, pri, cb) { const j = { f, a, pri, cb, dead: false }; this.q.push(j); return j; },
  pump() {
    this.q = this.q.filter(j => !j.dead);
    if (!this.w.length || this.w.every(w => w.dead)) { if (this.q.length) { const j = this.take(); this.done.push([r => { if (!j.dead) j.cb(r); }, W[j.f](...j.a)]); } return; }
    for (; ;) { const w = this.w.filter(x => !x.dead && x.n < 2).sort((a, b) => a.n - b.n)[0]; if (!w || !this.q.length) return; const j = this.take(), id = ++this.id; this.cb.set(id, r => { if (!j.dead && r) j.cb(r); }); w.n++; w.w.postMessage({ id, f: j.f, a: j.a }); }
  },
  take() { let b = 0; for (let i = 1; i < this.q.length; i++) if (this.q[i].pri < this.q[b].pri) b = i; return this.q.splice(b, 1)[0]; },
  apply(ms) { const t = performance.now(); while (this.done.length && performance.now() - t < ms) { const [c, r] = this.done.shift(); c(r); } },
  get pending() { return this.q.length + this.cb.size + this.done.length; }
};
const attr = (a, n, norm) => new T3.BufferAttribute(a, n, !!norm);

const terrainMat = flat(hook(new T3.MeshLambertMaterial(), 'terrain2', s => {
  s.vertexShader = rep(s.vertexShader, '#include <common>', '#include <common>\nattribute vec4 aCol, aAux; varying vec4 vCol, vAux; varying vec3 vN0;');
  s.vertexShader = rep(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvCol=aCol; vAux=aAux; vN0=normal;');
  s.fragmentShader = rep(s.fragmentShader, '#include <common>', '#include <common>\n#define TERR\nvarying vec4 vCol, vAux; varying vec3 vN0; uniform float uTreeR; vec3 gWN;' + TEXLIB + `
    /* two scales of the same material, blended by distance, hide the tiling */
    void lay(float l, vec2 u, vec2 dx, vec2 dy, float far, out vec4 c, out vec3 n){ vec4 a=textureGrad(tTex,vec3(u,l),dx,dy); vec2 u2=mat2(.8,.6,-.6,.8)*u*.21; vec4 b=textureGrad(tTex,vec3(u2,l),dx*.21,dy*.21); c=mix(a,b,far); c.rgb=lin2(c); n=mix(textureGrad(tTex,vec3(u,l+1.),dx,dy).xyz,vec3(.5,.5,b.a),far); n.xy=n.xy*2.-1.; }`);
  s.fragmentShader = rep(s.fragmentShader, '#include <map_fragment>', `
    vec3 wp=vWPos; float dist=length(vViewPosition); vec4 n2=texture2D(tNoise,wp.xz*.031+.3), n3=texture2D(tNoise,wp.xz*.0043+.7), n4=texture2D(tNoise,wp.xz*.0131+.1);
    vec3 N0=normalize(vN0); float slope=1.-N0.y; vec3 g=vCol.rgb*vCol.rgb, fc=vAux.rgb*vAux.rgb; float fo=vCol.a; vec2 dx=dFdx(wp.xz),dy=dFdy(wp.xz); float fs=smoothstep(7.,38.,dist)*.72;
    float far=smoothstep(uTreeR*.55,uTreeR*.95,dist);
    float rk=smoothstep(.17,.36,slope+(n2.g-.5)*.20+(n3.r-.5)*.10), sd=1.-smoothstep(1.2,2.5,wp.y+(n2.r-.5)*1.5), dr=vAux.a;
    float fw=smoothstep(.10,.55,fo+(n2.g-.5)*.35)*(1.-far);
    vec4 c; vec3 n; vec3 col; vec3 nn; float hh;
    { vec4 c1; vec3 q1; lay(0.,wp.xz*.46,dx*.46,dy*.46,fs,c,n); lay(2.,wp.xz*.40,dx*.40,dy*.40,fs,c1,q1); float m=smoothstep(.38,.62,n4.g*.6+n2.r*.4+(c1.a-c.a)*.35); c=mix(c,c1,m); n=mix(n,q1,m); 
      vec3 tint=g/vec3(.134,.192,.050); col=c.rgb*mix(vec3(1.),tint,.85)*(.74+.50*n2.r)*(.86+.28*n3.g); float nf=smoothstep(20.,140.,dist); col=mix(col,g*(.62+.62*n2.r)*(.80+.36*n4.g)*.92,nf*.55); col=mix(col,vec3(dot(col,vec3(.3,.6,.1))),.15); nn=n; hh=c.a; }
    if(fw>.01){ lay(4.,wp.xz*.42,dx*.42,dy*.42,fs,c,n); float m=smoothstep(.0,.35,fw*1.5-.5+(c.a-hh)*.5+.10); col=mix(col,c.rgb*(.55+.5*n2.r)*mix(vec3(1.),vec3(.75,.95,.7),n4.g*.7),m*.92); nn=mix(nn,n,m); hh=mix(hh,c.a,m); }
    if(dr>.01){ lay(6.,wp.xz*.52,dx*.52,dy*.52,fs,c,n); float m=smoothstep(.0,.30,dr*1.35-.55+(c.a-hh)*.55+(n2.g-.5)*.5+.12); col=mix(col,c.rgb*(.72+.4*n2.r),m); nn=mix(nn,n,m); }
    if(sd>.01){ lay(10.,wp.xz*.36,dx*.36,dy*.36,fs,c,n); float m=smoothstep(.1,.6,sd+(c.a-hh)*.3); col=mix(col,c.rgb*(.75+.35*n2.r),m); nn=mix(nn,n,m); }
    gWN=normalize(vec3(N0.x+nn.x*.75,N0.y,N0.z+nn.y*.75));
    if(rk>.01){ vec3 an=abs(N0); float bx=smoothstep(-.12,.12,an.x-an.z); vec2 ux=wp.zy*vec2(1.,-1.), uz=wp.xy*vec2(1.,-1.); vec2 u=bx>.5?ux:uz; vec3 dX=dFdx(wp),dY=dFdy(wp); vec2 gx=bx>.5?dX.zy:dX.xy, gy=bx>.5?dY.zy:dY.xy; float sc=.13; vec4 r1=textureGrad(tTex,vec3(u*sc,8.),gx*sc,gy*sc), r2=textureGrad(tTex,vec3(u*sc*.17+.3,8.),gx*sc*.17,gy*sc*.17); vec3 rn=textureGrad(tTex,vec3(u*sc,9.),gx*sc,gy*sc).xyz, rn2=textureGrad(tTex,vec3(u*sc*.17+.3,9.),gx*sc*.17,gy*sc*.17).xyz; vec3 rc=lin2(r1)*lin2(r2)*4.3; rc=mix(rc,lin2(r2)*1.02,smoothstep(120.,900.,dist)*.6)*(.74+.5*n3.r); float rf=smoothstep(350.,1500.,dist); if(rf>0.){ vec2 u3=mat2(.89,.45,-.45,.89)*u; vec3 av=lin2(textureLod(tTex,vec3(.5,.5,8.),12.)); float l3=textureGrad(tTex,vec3(u3*.0047,8.),gx*.0047,gy*.0047).g, l4=textureGrad(tTex,vec3(u*.0013+.4,8.),gx*.0013,gy*.0013).g; float la=textureLod(tTex,vec3(.5,.5,8.),12.).g; rc=mix(rc,av*1.02*clamp(1.+(l3-la)*2.6+(l4-la)*2.2,.35,1.8)*(.74+.5*n3.r),rf*.92); } vec2 q=(rn.xy*2.-1.)*(1.-smoothstep(60.,300.,dist))+(rn2.xy*2.-1.)*1.25*(1.-smoothstep(500.,1800.,dist)); vec3 tn=bx>.5?vec3(0.,-q.y,q.x):vec3(q.x,-q.y,0.); vec3 wr=normalize(N0+tn*.95);
      float moss=smoothstep(.55,.85,wr.y+(n2.g-.5)*.5)*smoothstep(260.,170.,wp.y); rc=mix(rc,g*(.5+.5*n2.r),moss*.55); float m=smoothstep(.15,.55,rk*1.25-.25+(r1.a-.5)*.7); col=mix(col,rc,m); gWN=normalize(mix(gWN,wr,m)); }
    vec3 can=fc*(.42+.95*n2.g*n2.b+.25*n3.r); col=mix(col,can,fo*far*.96);
    float sn=smoothstep(238.,285.,wp.y+(n3.r-.5)*110.+(n2.r-.5)*26.)*(1.-smoothstep(.34,.56,slope)); col=mix(col,vec3(.80,.84,.90)*(.9+.12*n2.r),sn); gWN=normalize(mix(gWN,N0,sn*.8));
    col*=mix(1.,.42,(1.-smoothstep(.05,.55,wp.y))); col*=1.-.34*uWet*(1.-sn); diffuseColor.rgb=col;`);
  s.fragmentShader = rep(s.fragmentShader, '#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gWN,0.)).xyz);');
}));

/* water */
function makeWaterNormals() { const S = 256, src = U.tNoise.value.image.data, d = new Uint8Array(S * S * 4), H = (x, y) => { const k = (((y * 2) & 511) * 512 + ((x * 2) & 511)) * 4; return src[k] * .8 + src[k + 1] * .45; }; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = (y * S + x) * 4; d[k] = clamp(128 + (H(x + 1, y) - H(x - 1, y)) * 1.8, 0, 255); d[k + 1] = clamp(128 + (H(x, y + 1) - H(x, y - 1)) * 1.8, 0, 255); d[k + 2] = 255; d[k + 3] = 255; } const t = new T3.DataTexture(d, S, S); t.wrapS = t.wrapT = T3.RepeatWrapping; t.magFilter = T3.LinearFilter; t.minFilter = T3.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; }
const waterU = { tWN: { value: null }, tRefl: { value: null }, uReflM: { value: new T3.Matrix4() }, uReflOn: { value: 0 }, uAmb: { value: new V3(1, 1, 1) }, uWC: { value: new V3(.018, .085, .08) } };
let waterMat;
function makeWater() {
  waterU.tWN.value = makeWaterNormals();
  waterMat = new T3.ShaderMaterial({ transparent: true, uniforms: Object.assign({}, U, waterU), vertexShader: 'varying vec3 vWPos; varying float vDep; varying vec4 vR; uniform mat4 uReflM; void main(){ vDep=position.y; vec4 w=modelMatrix*vec4(position.x,0.,position.z,1.); vWPos=w.xyz; vR=uReflM*w; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: SKYLIB + `uniform sampler2D tWN,tRefl; uniform float uReflOn,uRain; uniform vec3 uAmb,uWC; varying vec3 vWPos; varying float vDep; varying vec4 vR;
      vec2 wn(vec2 p){ float t=uTime; vec2 a=texture2D(tWN,p*.017+vec2(t*.006,t*.003)).xy+texture2D(tWN,p*.053+vec2(-t*.012,t*.009)).xy+texture2D(tWN,p*.17+vec2(t*.021,-t*.026)).xy*.8+texture2D(tWN,p*.49+vec2(-t*.05,-t*.04)).xy*(.45+uRain*1.5); return (a-vec2(.502*(3.25+uRain*1.5)))*2.; }
      void main(){ if(vDep<-.4) discard; vec3 V=cameraPosition-vWPos; float D=length(V); V/=D; vec2 w=wn(vWPos.xz); float am=mix(.085,.03,smoothstep(20.,900.,D)); vec3 n=normalize(vec3(-w.x*am*1.7,1.,-w.y*am*1.7)); 
        float nv=max(dot(n,V),0.); float F=.02+.98*pow(1.-nv,5.); vec3 r=reflect(-V,n); r.y=abs(r.y)+.01; vec3 R=skyFull(normalize(r));
        if(uReflOn>.5){ vec2 u=vR.xy/vR.w; vec2 o=w*am*vec2(.55,1.4); u+=o; R=mix(R,texture2D(tRefl,clamp(u,.002,.998)).rgb,step(0.,vR.w)); }
        float cs=cloudShade(vWPos); float dep=max(vDep,0.); vec3 L=uSunCol*max(uSun.y,0.)*.32*cs+uAmb; 
        vec3 ab=exp(-dep*vec3(1.1,.34,.30)); vec3 body=uWC*L*(1.-exp(-dep*.35))+vec3(.12,.16,.10)*L*ab*.55*(1.-exp(-dep*2.));
        vec3 h=normalize(V+uSun); vec3 n2=normalize(vec3(-w.x*.16,1.,-w.y*.16)); float sp=pow(max(dot(n2,h),0.),420.)*7.+pow(max(dot(n,h),0.),90.)*.35; vec3 col=mix(body,R,F)+uSunCol*sp*cs*.55*step(0.,uSun.y);
        float fn=texture2D(tNoise,vWPos.xz*.09+uTime*.01).g; float fw=smoothstep(.55,.0,dep)*smoothstep(.42,.75,fn+.32*sin(dep*9.-uTime*1.3+fn*7.)); col=mix(col,vec3(.75)*L*.8,fw*.6);
        float al=clamp(max(1.-exp(-dep*1.5),F)+fw*.5,0.,1.)*smoothstep(-.12,.12,vDep); gl_FragColor=vec4(applyFog(col,vWPos),al); }` });
}

/* terrain quadtree: every tile has the same grid, so tiles of one size group share buffers and go out in one command */
const Land = {
  root: 4096, min: 128, K: 1.45, cache: new Map(), grp: new T3.Group(), frame: 0, water: [], loaded: 0, shown: [], dirty: true, at: [1e9, 0, 0],
  init(k, res) {
    this.K = k; this.res = res; const n = res + 3, mk = st => { const C = [0], a = []; for (let i = 1; i <= res + 1; i += st) C.push(i); C.push(res + 2); for (let b = 0; b < C.length - 1; b++) for (let c = 0; c < C.length - 1; c++) { const p = C[b] * n + C[c], q = C[b] * n + C[c + 1], r = C[b + 1] * n + C[c], s = C[b + 1] * n + C[c + 1]; a.push(p, r, q, q, r, s); } return a; };
    if (this.B) for (const q of [...this.B, this.wb]) { q.free(); this.grp.remove(q.g); } const slots = Math.floor(65534 / (n * n)), grid = { slots, nv: n * n, a: mk(1), b: mk(2) }, F = Float32Array, C8 = Uint8Array, at = { position: [3, F], normal: [3, F], aCol: [4, C8, true], aAux: [4, C8, true] };
    /* near ground first, far ground last: what is hidden is then skipped. The mirror image in the water uses the coarser grid b */
    this.B = [[-.3, 1600], [-.2, 6000], [-.1, 60000]].map(([order, lim]) => new Batch({ mat: terrainMat, at, V: slots * n * n, grid, order, lim, mirror: true, sort: true })); const w = res / 2 + 1; this.wb = new Batch({ mat: waterMat, at: { position: [3, F] }, V: 40 * w * w, I: 64000, order: 10, lim: 60000, recv: false }); for (const q of [...this.B, this.wb]) this.grp.add(q.g);
  },
  reset() { for (const c of this.cache.values()) this.kill(c); this.cache.clear(); this.shown = []; this.water = []; this.dirty = true; },
  kill(c) { if (c.job) c.job.dead = true; if (c.mesh) c.mesh.b.remove(c.mesh); if (c.wat) c.wat.b.remove(c.wat); c.mesh = c.wat = null; },
  get(x, z, s, d) {
    const k = ((x / 128 + 262144) * 524288 + (z / 128 + 262144)) * 64 + (s >> 7); let c = this.cache.get(k);
    if (!c) { c = { k, x, z, s, mesh: null, wat: null, used: 0 }; this.cache.set(k, c); c.job = Gen.add('genChunk', [x, z, s, this.res], 0, r => this.make(c, r)); }
    c.used = this.frame; if (c.job && !c.mesh) c.job.pri = d / s + (s >= 2048 ? -3 : 0); return c;
  },
  make(c, r) {
    const h = c.s / 2; c.mesh = this.B[c.s <= 256 ? 0 : c.s <= 1024 ? 1 : 2].add({ position: r.pos, normal: r.nor, aCol: r.col, aAux: r.aux }, null, c.x, c.z, c.x + h, (r.lo + r.hi) / 2, c.z + h, Math.hypot(h, h, (r.hi - r.lo) / 2) + 2); c.mesh.on = false; c.job = null; this.loaded++; this.dirty = true;
    if (r.water) { c.wat = this.wb.add({ position: r.water.pos }, r.water.idx, c.x, c.z, c.x + h, 0, c.z + h, h * 1.42); c.wat.on = false; }
  },
  show(c) { c.mesh.on = true; this.shown.push(c.mesh); if (c.wat) { c.wat.on = true; this.water.push(c.wat); } },
  dist(x, z, s, px, pz) { const dx = Math.max(x - px, 0, px - x - s), dz = Math.max(z - pz, 0, pz - z - s); return Math.sqrt(dx * dx + dz * dz); },
  walk(x, z, s, px, pz) {
    const d = this.dist(x, z, s, px, pz), c = this.get(x, z, s, d);
    if (s > this.min && d < s * this.K) { const h = s / 2, D = this.dist, k0 = this.get(x, z, h, D(x, z, h, px, pz)), k1 = this.get(x + h, z, h, D(x + h, z, h, px, pz)), k2 = this.get(x, z + h, h, D(x, z + h, h, px, pz)), k3 = this.get(x + h, z + h, h, D(x + h, z + h, h, px, pz)); if (k0.mesh && k1.mesh && k2.mesh && k3.mesh) { this.walk(x, z, h, px, pz); this.walk(x + h, z, h, px, pz); this.walk(x, z + h, h, px, pz); this.walk(x + h, z + h, h, px, pz); return; } }
    if (c.mesh) this.show(c);
  },
  /* the choice of tiles only changes when the camera has moved or a tile has arrived */
  update(px, pz, rad) {
    if (!this.dirty && Math.hypot(px - this.at[0], pz - this.at[1]) < 3) return; this.at = [px, pz]; this.dirty = false;
    this.frame++; for (const m of this.shown) m.on = false; for (const m of this.water) m.on = false; this.water.length = 0; this.shown.length = 0;
    const R = this.root, a0 = Math.floor((px - rad) / R), a1 = Math.floor((px + rad) / R), b0 = Math.floor((pz - rad) / R), b1 = Math.floor((pz + rad) / R); for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) this.walk(a * R, b * R, R, px, pz);
    if (this.cache.size > 330) { let n = 0; for (const c of this.cache.values()) if (this.frame - c.used > 40) { this.kill(c); this.cache.delete(c.k); if (++n > 3) break; } }
  }
};

/* leaf atlas, drawn by hand: r = light, g = leaf mask, a = cut-out */
function leafAtlas() {
  const S = 1024, h = S / 2, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d', { willReadFrequently: true }), r = WC.rng(9), rr = (a, b) => a + r() * (b - a); const leaf = (l, g) => `rgb(${l | 0},${g},0)`;
  x.lineCap = 'round';
  /* broad leaves: sprays with gaps between them, so the holes survive at a distance */
  const leafAt = (px, py, a, l, w, b) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = leaf(b, 255); x.beginPath(); x.moveTo(-l, 0); x.quadraticCurveTo(-l * .2, -w * 1.3, l, 0); x.quadraticCurveTo(-l * .2, w * 1.3, -l, 0); x.fill(); x.fillStyle = leaf(b * .8, 255); x.beginPath(); x.moveTo(-l, 0); x.quadraticCurveTo(-l * .2, w * 1.3, l, 0); x.closePath(); x.fill(); x.restore(); };
  x.save(); x.beginPath(); x.rect(0, 0, h, h); x.clip(); x.translate(h / 2, h / 2); const SP = []; for (let i = 0; i < 17; i++) SP.push([i * 2.4 + rr(-.3, .3), 40 + 180 * Math.sqrt((i + .5) / 17)]);
  for (const [a, d] of SP) { x.strokeStyle = leaf(120, 90); x.lineWidth = 2.5; x.beginPath(); x.moveTo(Math.cos(a) * d * .45, Math.sin(a) * d * .45); x.lineTo(Math.cos(a) * d, Math.sin(a) * d); x.stroke(); }
  SP.forEach(([a, d], i) => { const cx = Math.cos(a) * d * .9, cy = Math.sin(a) * d * .9, n = 15, br = rr(.72, 1.12); for (let k = 0; k < n; k++) { const t = k / n, s = k & 1 ? 1 : -1, l = rr(15, 24), px = cx + Math.cos(a) * (t - .5) * 86 + Math.cos(a + 1.57) * s * rr(6, 24), py = cy + Math.sin(a) * (t - .5) * 86 + Math.sin(a + 1.57) * s * rr(6, 24); if (Math.hypot(px, py) > 236) continue; leafAt(px, py, a + s * rr(.3, 1.1), l, l * rr(.42, .58), clamp(rr(120, 215) * br, 60, 250)); } }); x.restore();
  /* needles */
  x.save(); x.beginPath(); x.rect(h, 0, h, h); x.clip(); x.translate(h * 1.5, h); const twig = (x0, y0, a, l, n, nl0) => { x.save(); x.translate(x0, y0); x.rotate(a); x.strokeStyle = leaf(80, 60); x.lineWidth = 4; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -l); x.stroke(); const br = rr(.75, 1.1); for (let i = 0; i < n; i++) { const t = i / n, s = i & 1 ? 1 : -1, nl = nl0 * rr(.8, 1.2) * (1 - t * .3); x.strokeStyle = leaf(clamp(rr(110, 230) * br, 50, 250), 255); x.lineWidth = rr(3, 4.6); x.beginPath(); x.moveTo(0, -t * l); x.lineTo(s * nl * .72, -t * l - nl * .8); x.stroke(); } x.restore(); };
  for (let i = 0; i < 9; i++) { const t = i / 9, y = -t * h * .84 - 12, l = (1 - t * .78) * h * .46; for (const s of [1, -1]) { const y2 = y - (s < 0 ? 22 : 0); twig(0, y2, s * rr(.92, 1.12), l, 30, 21); const m = l * .5; twig(s * Math.sin(1) * m, y2 - Math.cos(1) * m, s * 1.55, l * .36, 14, 16); } } twig(0, 0, 0, h * .95, 56, 22); x.restore();
  /* palm frond */
  x.save(); x.beginPath(); x.rect(0, h, h, h); x.clip(); x.translate(h / 2, S); for (let i = 0; i < 27; i++) { const t = i / 27, y = -t * h * .95, l = Math.sin(Math.min(1, t * 2.2 + .3) * 1.57) * (1 - t * t * .8) * h * .47; for (const s of [-1, 1]) { x.fillStyle = leaf(rr(130, 235), 255); x.beginPath(); x.moveTo(0, y); x.quadraticCurveTo(s * l * .55, y - l * .34, s * l, y - l * .30 + 14); x.quadraticCurveTo(s * l * .5, y - l * .26 + 10, 0, y + 11); x.fill(); } } x.strokeStyle = leaf(200, 140); x.lineWidth = 9; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -h * .95); x.stroke(); x.restore();
  /* bark */
  x.fillStyle = leaf(150, 0); x.fillRect(h, h, h, h); for (let i = 0; i < 700; i++) { x.fillStyle = leaf(rr(70, 235), 0); x.globalAlpha = .5; x.fillRect(h + r() * h, h + r() * h, rr(3, 11), rr(20, 100)); } x.globalAlpha = 1;
  const im = x.getImageData(0, 0, S, S).data, d = new Uint8Array(im.length); for (let i = 0; i < im.length; i += 4) { const a = im[i + 3]; d[i] = a ? im[i] : 150; d[i + 1] = a ? im[i + 1] : 255; d[i + 3] = a; }
  const t = new T3.DataTexture(d, S, S); t.magFilter = T3.LinearFilter; t.minFilter = T3.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const Q_LEAF = [.004, .004, .496, .496], Q_NEED = [.504, .004, .996, .496], Q_PALM = [.004, .504, .496, .996], Q_BARK = [.51, .51, .99, .99];
function TreeGeo() { this.p = []; this.n = []; this.u = []; this.a = []; this.i = []; }
TreeGeo.prototype = {
  quad(P, q, N, ao) { const s = this.p.length / 3; P.forEach((v, k) => { this.p.push(v.x, v.y, v.z); const m = Array.isArray(N) ? N[k] : N; this.n.push(m.x, m.y, m.z); this.a.push(ao); }); this.u.push(q[0], q[3], q[2], q[3], q[2], q[1], q[0], q[1]); this.i.push(s, s + 1, s + 2, s, s + 2, s + 3); },
  card(c, right, up, w, h, q, n, ao) { const r = right.clone().multiplyScalar(w / 2), u = up.clone().multiplyScalar(h / 2); this.quad([c.clone().sub(r).sub(u), c.clone().add(r).sub(u), c.clone().add(r).add(u), c.clone().sub(r).add(u)], q, n, ao); },
  tube(P, R, seg, ao) { const s = this.p.length / 3; P.forEach((p, k) => { for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), z = Math.sin(a); this.p.push(p.x + c * R[k], p.y, p.z + z * R[k]); this.n.push(c, .1, z); this.u.push(lerp(Q_BARK[0], Q_BARK[2], j / seg), lerp(Q_BARK[1], Q_BARK[3], (k / P.length * 2) % 1)); this.a.push(ao || .85); } }); const w = seg + 1; for (let k = 0; k < P.length - 1; k++) for (let j = 0; j < seg; j++) { const a = s + k * w + j; this.i.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } },
  clump(c, rx, ry, n, size, q, ctr, r, lo, hi) { for (let k = 0; k < n; k++) { const a = r() * 6.283, y = r() * 2 - 1, s = Math.sqrt(1 - y * y), rad = .55 + .45 * r(), d = new V3(Math.cos(a) * s, y, Math.sin(a) * s), p = new V3(c.x + d.x * rx * rad, c.y + y * ry * rad, c.z + d.z * rx * rad), t = r() * 3.14, up = new V3(rnd2(r) * .5, 1, rnd2(r) * .5).normalize(), rt = new V3(Math.cos(t), rnd2(r) * .3, Math.sin(t)).normalize(); up.addScaledVector(rt, -up.dot(rt)).normalize(); const m = p.clone().sub(ctr).normalize().multiplyScalar(.6).add(d.multiplyScalar(.55)).add(new V3(0, .28, 0)).normalize(); const z = size * (.8 + r() * .45); this.card(p, rt, up, z, z, q, m, lerp(.5, 1.06, clamp((p.y - lo) / (hi - lo), 0, 1)) * (.86 + r() * .22)); } },
  out() { const g = new T3.BufferGeometry(); g.setAttribute('position', attr(Float32Array.from(this.p), 3)); g.setAttribute('normal', attr(Float32Array.from(this.n), 3)); g.setAttribute('uv', attr(Float32Array.from(this.u), 2)); g.setAttribute('aAO', attr(Float32Array.from(this.a), 1)); g.setIndex(this.i); return g; }
};
const rnd2 = r => r() * 2 - 1;
const TRUNK = [0x4a3b30, 0x8a5a3c, 0x54473a, 0xcfcac0, 0x4f4336, 0x7a6a55, 0x4a3f33, 0x5a493a, 0x000000].map(h => new T3.Color(h));
const TS = [[7.4, 15.6], [8.4, 14.2], [10.8, 11.8], [5.2, 12.6], [3.4, 13.2], [8.8, 10.8], [3.6, 2.4], [10.2, 10.0], [2.6, 1.7]];
/* a bough: a needle spray bent over two pieces, drooping towards the tip, with smaller twigs hanging under it */
function bough(t, p, a, el, l, w, droop, ao, hang, r) {
  const c = Math.cos(a), s = Math.sin(a), rt = new V3(-s, rnd2(r) * .16, c).multiplyScalar(w / 2), d0 = new V3(c * Math.cos(el), Math.sin(el), s * Math.cos(el)), e2 = el - droop, d1 = new V3(c * Math.cos(e2), Math.sin(e2), s * Math.cos(e2)), m = p.clone().addScaledVector(d0, l * .5), q = m.clone().addScaledVector(d1, l * .5), n0 = new V3(c * .55, .85, s * .55).normalize(), n1 = new V3(c * .80, .60, s * .80).normalize(), vm = lerp(Q_NEED[3], Q_NEED[1], .5);
  t.quad([p.clone().sub(rt), p.clone().add(rt), m.clone().add(rt), m.clone().sub(rt)], [Q_NEED[0], vm, Q_NEED[2], Q_NEED[3]], [n0, n0, n1, n1], ao * .86); t.quad([m.clone().sub(rt), m.clone().add(rt), q.clone().add(rt), q.clone().sub(rt)], [Q_NEED[0], Q_NEED[1], Q_NEED[2], vm], n1, ao * 1.08);
  if (hang) { const g = p.clone().addScaledVector(d0, l * .16), h = q.clone().lerp(m, .12), dn = new V3(rnd2(r) * .12, -hang, rnd2(r) * .12); t.quad([g, h, h.clone().addScaledVector(dn, .72), g.clone().add(dn)], [Q_NEED[0] + .03, Q_NEED[1] + .12, Q_NEED[2] - .03, Q_NEED[3] - .02], n1, ao * .74); }
}
/* a puff of leaves: most sprays lie on the surface like roof tiles, some stick out, so the crown has a face and a rough edge */
function puff(t, c, rx, ry, n, size, ctr, cr, r, lo, hi, weep) {
  for (let k = 0; k < n; k++) {
    const y = 1 - (k + .5) / n * 1.86, a = k * 2.39996 + r() * .5, s = Math.sqrt(Math.max(0, 1 - y * y)), rad = .72 + .32 * r(), d = new V3(Math.cos(a) * s, y, Math.sin(a) * s), p = new V3(c.x + d.x * rx * rad, c.y + y * ry * rad, c.z + d.z * rx * rad);
    const f = d.clone().add(new V3(rnd2(r), rnd2(r) * .8, rnd2(r)).multiplyScalar(k % 3 === 2 ? 1.5 : .55)).normalize(), up = weep ? new V3(rnd2(r) * .3, 1, rnd2(r) * .3) : new V3(rnd2(r), rnd2(r), rnd2(r)); up.addScaledVector(f, -up.dot(f)).normalize(); const rt = up.clone().cross(f).normalize();
    const o = p.clone().sub(ctr), m = o.clone().normalize().multiplyScalar(.42).addScaledVector(d, .72).add(new V3(0, .26, 0)).normalize(), z = size * (.78 + r() * .5), out = clamp(o.length() / cr, 0, 1);
    t.card(p, rt, up, z, z, Q_LEAF, m, lerp(.58, 1.12, clamp((p.y - lo) / (hi - lo), 0, 1)) * lerp(.62, 1.06, out * out) * lerp(.78, 1.08, y * .5 + .5) * (.90 + r() * .2));
  }
}
/* near trees; the far ones are pictures of these same shapes */
function treeGeos(lk) {
  const hi = lk > .9, cn = n => Math.max(4, Math.round(n * lk)), cz = z => z / Math.sqrt(lk) * (lk < 1 ? .94 : 1), r = WC.rng(21), v = (x, y, z) => new V3(x, y, z), out = [];
  { /* spruce */ const t = new TreeGeo(), H = 15, W = hi ? 25 : 15; t.tube([v(0, -.4, 0), v(.04, H * .5, 0), v(0, H - .2, 0)], [.24, .13, .02], 6, .5);
    for (let k = 0; k < 4; k++) for (const a of [.4, 1.97]) { const y0 = .9 + k * 3.2, w = lerp(3.4, .9, k / 3.4); t.card(v(0, y0 + 1.9, 0), v(Math.cos(a), 0, Math.sin(a)), EY.clone(), w, 4.0, Q_NEED, v(0, 1, 0), .42); }
    for (let k = 0; k < W; k++) { const f = Math.pow(k / W, .92), y = .85 + f * (H - 1.35), R = 3.1 * Math.pow(1 - f, .86) + .34, n = f > .82 ? 4 : hi ? 6 : 5, a0 = k * 1.13 + r(); for (let i = 0; i < n; i++) { const l = R * (.78 + r() * .42), a = a0 + (i + r() * .45) / n * 6.283; bough(t, v(Math.cos(a) * .06, y + rnd2(r) * .16, Math.sin(a) * .06), a, lerp(-.12, .62, f * f) + rnd2(r) * .10, l, l * lerp(.92, 1.15, f), lerp(.52, .18, f), lerp(.62, 1.08, f) * (.86 + .28 * r()), f < .9 && (hi || i & 1) ? lerp(1.05, .5, f) : 0, r); } }
    t.card(v(0, H - .35, 0), v(1, 0, 0), EY.clone(), .5, 1.2, Q_NEED, v(0, 1, .4).normalize(), 1.05); t.card(v(0, H - .35, 0), v(0, 0, 1), EY.clone(), .5, 1.2, Q_NEED, v(.4, 1, 0).normalize(), 1.05); out.push(t.out()); }
  { /* Scots pine: bare trunk, flat tufted crown */ const t = new TreeGeo(); t.tube([v(0, -.4, 0), v(.18, 4.2, .1), v(-.12, 8.4, 0), v(.15, 11.8, 0)], [.27, .21, .14, .05], 7, 1); const L = [[.1, 12.2, 0, 1.45], [1.7, 11.0, .5, 1.5], [-1.5, 11.3, .9, 1.4], [.3, 10.9, -1.8, 1.45], [-1.0, 10.0, 1.9, 1.35], [2.4, 9.4, -1.0, 1.25], [-2.3, 9.2, -.9, 1.3], [.9, 9.3, 2.2, 1.2], [-.4, 8.2, -2.3, 1.05]];
    L.forEach((q, i) => { const c = v(q[0], q[1], q[2]), h = q[1] - 1.5; if (i) t.tube([v(0, Math.min(h, 10.4), 0), v(q[0] * .55, h + .55, q[2] * .55), c], [.085, .055, .02], 4, .75); const n = hi ? 22 : 13; for (let k = 0; k < n; k++) { const y = 1 - (k + .5) / n * 1.35, a = k * 2.4 + r() * .6, s = Math.sqrt(1 - y * y), d = v(Math.cos(a) * s, y * .75 + .12, Math.sin(a) * s).normalize(), f = v(rnd2(r), rnd2(r), rnd2(r)), l = q[3] * (.85 + r() * .4); const rt = f.addScaledVector(d, -f.dot(d)).normalize(); t.card(c.clone().addScaledVector(d, l * .52), rt, d.clone(), l * (hi ? .95 : 1.2), l * 1.05, Q_NEED, d.clone().multiplyScalar(.8).add(v(0, .45, 0)).normalize(), lerp(.55, 1.08, y * .5 + .5) * (.88 + .24 * r())); } }); out.push(t.out()); }
  { /* oak-like broadleaf */ const t = new TreeGeo(); t.tube([v(0, -.4, 0), v(.05, 1.4, 0), v(-.06, 3.2, .1), v(.1, 6.4, 0)], [.46, .30, .25, .10], hi ? 9 : 6, .85); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .4, R = 2.3 + (i & 1) * .5, h = 4.7 + (i % 3) * .55; t.tube([v(0, 2.5 + (i % 3) * .35, 0), v(Math.cos(a) * R * .5, 3.9 + (i % 3) * .3, Math.sin(a) * R * .5), v(Math.cos(a) * R, h, Math.sin(a) * R)], [.17, .10, .04], hi ? 6 : 4, .72); }
    const c = v(0, 5.7, 0), L = [[.2, 9.5, .1, 1.65]]; for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + .3 + r() * .3; L.push([Math.cos(a) * 1.95, 8.2 + r() * .7, Math.sin(a) * 1.95, 1.6 + r() * .3]); } for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + r() * .35, R = 3.0 + r() * .55; L.push([Math.cos(a) * R, 6.2 + r() * .9, Math.sin(a) * R, 1.5 + r() * .35]); } for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .5 + r() * .3, R = 2.7 + r() * .5; L.push([Math.cos(a) * R, 4.5 + r() * .5, Math.sin(a) * R, 1.15 + r() * .25]); }
    L.forEach(q => puff(t, v(q[0], q[1], q[2]), q[3], q[3] * .80, cn(hi ? 36 : 26), cz(hi ? 1.18 : 1.36), c, 4.6, r, 3.2, 10)); out.push(t.out()); }
  { /* birch: light crown, hanging twigs */ const t = new TreeGeo(); t.tube([v(0, -.4, 0), v(.12, 3, 0), v(-.08, 7, .05), v(.05, 11, 0)], [.17, .14, .085, .02], hi ? 7 : 5, 1.15); const c = v(0, 6.8, 0); for (let i = 0; i < 11; i++) { const f = i / 10, y = 3.4 + f * 7.4, R = 1.55 * Math.sin((f * .86 + .16) * 3.14), a = i * 2.4, p = v(Math.cos(a) * R * .62, y, Math.sin(a) * R * .62); if (i < 9) t.tube([v(0, y - 1.0, 0), p], [.045, .012], 4, 1); puff(t, p, R * .78 + .28, .92, cn(hi ? 24 : 17), cz(hi ? .92 : 1.08), c, 3.6, r, 2.4, 10.8, 1); } out.push(t.out()); }
  { /* cypress */ const t = new TreeGeo(); t.tube([v(0, -.4, 0), v(0, 2, 0), v(0, 11, 0)], [.2, .16, .02], 6, .6); const n = hi ? 104 : 66; for (let i = 0; i < n; i++) { const f = i / n, y = .8 + f * 10.9, R = 1.02 * Math.pow(Math.sin(Math.min(1, f * 1.9 + .22) * 1.57), .7) * Math.pow(1 - f, .42) + .06, a = i * 2.4, d = v(Math.cos(a), 0, Math.sin(a)); t.card(v(d.x * R * .60, y, d.z * R * .60), v(-d.z, rnd2(r) * .2, d.x).normalize(), v(d.x * .16, 1, d.z * .16).normalize(), hi ? 1.0 : 1.2, 1.7, i % 3 ? Q_NEED : Q_LEAF, v(d.x * .9, .4, d.z * .9).normalize(), (.62 + .46 * f) * (.82 + .3 * r())); } out.push(t.out()); }
  { const t = new TreeGeo(), top = v(1.1, 8.1, .2); t.tube([v(0, -.4, 0), v(.12, 2, 0), v(.45, 5, .1), top], [.27, .19, .15, .13], 7, 1); for (let i = 0; i < 20; i++) { const a = i * 2.4 + r() * .3, el = .95 - i / 20 * 1.35, l = 4.1 + r() * .7; let p = top.clone(), d = v(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)); const rt = v(-Math.sin(a), 0, Math.cos(a)), S = 4; for (let k = 0; k < S; k++) { const n = p.clone().addScaledVector(d, l / S), w = 1.7; const v0 = lerp(Q_PALM[3], Q_PALM[1], k / S), v1 = lerp(Q_PALM[3], Q_PALM[1], (k + 1) / S), nn = v(d.x * .35, .9, d.z * .35).normalize(); t.quad([p.clone().addScaledVector(rt, -w / 2), p.clone().addScaledVector(rt, w / 2), n.clone().addScaledVector(rt, w / 2), n.clone().addScaledVector(rt, -w / 2)], [Q_PALM[0], v1, Q_PALM[2], v0], nn, .78 + .26 * (1 - i / 20)); p = n; d.y -= .42; d.normalize(); } } out.push(t.out()); }
  { /* bush */ const t = new TreeGeo(), c = v(0, .1, 0); puff(t, v(0, .85, 0), .95, .72, cn(26), cz(.86), c, 1.5, r, -.2, 1.7); puff(t, v(.75, .55, .35), .62, .48, cn(13), cz(.74), c, 1.4, r, -.2, 1.5); puff(t, v(-.6, .5, -.45), .58, .45, cn(12), cz(.72), c, 1.4, r, -.2, 1.5); out.push(t.out()); }
  { /* olive, umbrella crown */ const t = new TreeGeo(); t.tube([v(0, -.4, 0), v(.2, 3, 0), v(-.1, 6.2, .1)], [.3, .22, .14], hi ? 8 : 6, .95); const c = v(0, 5.4, 0); for (let i = 0; i < 12; i++) { const a = i / 8 * 6.283 + r() * .2, R = i < 8 ? 2.85 : i < 11 ? 1.35 : 0, p = v(Math.cos(a) * R, 7.4 + r() * .4 + (i < 8 ? 0 : .75), Math.sin(a) * R); if (i < 8) t.tube([v(-.05, 4.6 + (i & 1) * .7, .05), v(p.x * .55, 6.5, p.z * .55), p], [.11, .07, .03], 4, .8); puff(t, p, 1.45, .62, cn(hi ? 25 : 18), cz(hi ? 1.05 : 1.2), c, 4.2, r, 6.2, 8.8); } out.push(t.out()); }
  { const g = new T3.IcosahedronGeometry(1, 2), p = g.attributes.position, n = p.count, u = new Float32Array(n * 2), a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .32 * W0.pn(x * 1.4 + 3, z * 1.4 + y * 1.1) + .2 * W0.pn(x * 3 + y * 2, z * 3); p.setXYZ(i, x * k * 1.25, y * k * .85 + .35, z * k); u[i * 2] = lerp(Q_BARK[0], Q_BARK[2], (x * .5 + .5)); u[i * 2 + 1] = lerp(Q_BARK[1], Q_BARK[3], z * .5 + .5); a[i] = .55 + .3 * (y + 1); } g.computeVertexNormals(); g.setAttribute('uv', attr(u, 2)); g.setAttribute('aAO', attr(a, 1)); g.setIndex([...Array(n).keys()]); out.push(g); }
  return out;
}

const INST = `attribute vec4 iA, iB; attribute float aAO; uniform float uTime, uNearR; varying vec3 vTint, vTrunk; varying float vAo, vFade;`;
const LEAFLIGHT = `reflectedLight.directDiffuse += directLight.color*diffuseColor.rgb*vec3(1.15,1.05,.5)*gMask*(.11+.55*pow(max(dot(-normalize(vViewPosition),directLight.direction),0.),3.))*.46;`;
const NOFLIP = `float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;`;
const DITH = `float dith(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }`;
const Veg = {
  tiles: new Map(), size: 256, near: [], grp: new T3.Group(), lx: 1e9, lz: 1e9, solids: [], extra: [],
  init(q) {
    this.q = q; this.tex = Tex.leaves || leafAtlas(); this.geos = treeGeos(q.leafK || 1); U.uNearR.value = q.nearTrees; U.uTreeR.value = q.treeR; this.dens = q.treeDens; const trunkU = { uTrunk: { value: TRUNK } }, sway = `float sw=iA.w*uSway; vec3 pl=position*iA.w; if(iB.x<7.5) pl*=vec3(1.,.86+.30*fract(iA.x*.731+iA.z*.377),1.); float an=fract(iB.x*917.3+iA.x*.137)*6.283; float ca=cos(an),sa=sin(an); mat3 rm=mat3(ca,0.,-sa,0.,1.,0.,sa,0.,ca); pl=rm*pl; float hh=max(position.y,0.); float ph=iA.x*.11+iA.z*.13; pl.xz+=vec2(sin(uTime*1.25+ph),cos(uTime*.97+ph*1.3))*hh*hh*.0011*uSway; pl+=normal*sin(uTime*3.1+position.x*2.7+position.z*3.1+ph)*.035*uSway*step(.5,uv.y<.5||uv.x<.5?1.:0.);`;
    const vtx = s => { s.vertexShader = rep(s.vertexShader, '#include <common>', '#include <common>\n#define CUSTOM_WPOS\n' + INST + ' uniform vec3 uTrunk[9]; uniform float uSway; vec3 cwp;'); if (s.vertexShader.includes('#include <beginnormal_vertex>')) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'float an0=fract(iB.x*917.3+iA.x*.137)*6.283; float c0=cos(an0),s0=sin(an0); vec3 objectNormal=mat3(c0,0.,-s0,0.,1.,0.,s0,0.,c0)*normal;'); s.vertexShader = rep(s.vertexShader, '#include <begin_vertex>', sway + ' vec3 transformed=pl+iA.xyz; cwp=transformed; vTint=iB.rgb; vTint=vec3(iB.y,iB.z,iB.w); vTrunk=uTrunk[int(iB.x)]; vAo=aAO; vFade=distance(cwp,cameraPosition);'); };
    const sU = { uSway: { value: 1 } };
    this.mat = hook(new T3.MeshLambertMaterial({ map: this.tex, side: T3.DoubleSide, alphaTest: .45 }), 'tree', s => {
      Object.assign(s.uniforms, trunkU, sU); vtx(s); s.fragmentShader = rep(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vTint,vTrunk; varying float vAo,vFade; uniform float uNearR; float gMask;' + DITH);
      s.fragmentShader = rep(s.fragmentShader, '#include <map_fragment>', 'vec4 t=texture2D(map,vMapUv); { vec2 tz=vec2(textureSize(map,0)); vec2 dx=dFdx(vMapUv*tz),dy=dFdy(vMapUv*tz); float lod=clamp(.5*log2(max(dot(dx,dx),dot(dy,dy))),0.,6.); t.a*=1.+lod*.17; } if(smoothstep(uNearR*.86,uNearR,vFade)>dith(gl_FragCoord.xy)) discard; gMask=t.g; float nz=texture2D(tNoise,vWPos.xz*.11+vWPos.y*.083).g; vec3 tc=vTint*mix(vec3(.80,.90,.92),vec3(1.22,1.08,.84),smoothstep(.25,.75,nz))*mix(.82,1.16,fract(t.r*7.3)); diffuseColor=vec4(mix(vTrunk,tc,t.g)*t.r*vAo*mix(1.5,2.05,t.g),t.a);'); s.fragmentShader = rep(s.fragmentShader, '#include <normal_fragment_begin>', NOFLIP); s.fragmentShader = rep(s.fragmentShader, '#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LEAFLIGHT);
    });
    this.rockMat = hook(new T3.MeshLambertMaterial({ map: this.tex }), 'rock', s => { Object.assign(s.uniforms, trunkU, { uSway: { value: 0 } }); vtx(s); s.fragmentShader = rep(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vTint; varying float vAo;'); s.fragmentShader = rep(s.fragmentShader, '#include <map_fragment>', 'vec4 q=texture2D(tNoise,vWPos.xz*.31+vWPos.y*.17); float ms=smoothstep(.25,.8,normalize(vNormal).y*0.+q.r)*.45; diffuseColor=vec4(mix(vTint*(.45+.8*q.g)*vAo*1.3,vec3(.07,.09,.03),ms*.6),1.);'); });
    this.depth = new T3.MeshDepthMaterial({ depthPacking: T3.RGBADepthPacking, map: this.tex, alphaTest: .35, side: T3.DoubleSide }); this.depth.onBeforeCompile = s => { Object.assign(s.uniforms, U, trunkU, sU); vtx(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>').replace('varying vec3 vTint, vTrunk;', 'vec3 vTint, vTrunk;').replace('varying float vAo, vFade;', 'float vAo, vFade;'); };
    this.nearMeshes = this.geos.map((g, k) => { const cap = 900, ig = new T3.InstancedBufferGeometry(); ig.index = g.index; for (const n in g.attributes) ig.setAttribute(n, g.attributes[n]); const a = new T3.InstancedBufferAttribute(new Float32Array(cap * 4), 4), b = new T3.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.usage = b.usage = T3.DynamicDrawUsage; ig.setAttribute('iA', a); ig.setAttribute('iB', b); ig.instanceCount = 0; const m = new T3.Mesh(ig, k === 8 ? this.rockMat : this.mat); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = this.depth; this.grp.add(m); return m; });
    this.bake(trunkU);
    const size = { uTS: { value: TS.map(a => new T3.Vector2(a[0], a[1])) }, tN: { value: this.bakeN.texture } };
    this.bmat = flat(hook(new T3.MeshLambertMaterial({ map: this.bakeA.texture, alphaTest: .4 }), 'bill', s => {
      Object.assign(s.uniforms, trunkU, size); s.vertexShader = rep(s.vertexShader, '#include <common>', '#include <common>\n#define CUSTOM_WPOS\n' + INST.replace('attribute float aAO;', '') + ' uniform vec3 uTrunk[9]; uniform vec2 uTS[9]; varying vec3 vRt,vTo; varying vec2 vB; vec3 cwp;');
      s.vertexShader = rep(s.vertexShader, '#include <begin_vertex>', 'int cn=gl_VertexID&3; vec2 cq=vec2(cn==1||cn==2?.5:-.5,cn>1?1.:0.); int sp=int(iB.x); vec2 sz=uTS[sp]*iA.w; if(sp<8) sz.y*=.86+.30*fract(iA.x*.731+iA.z*.377); vec3 to=cameraPosition-iA.xyz; vFade=length(to); vec3 tn=normalize(vec3(to.x,0.,to.z)); vec3 rt=vec3(tn.z,0.,-tn.x); float gone=step(vFade,uNearR*.8); vec3 transformed=iA.xyz+rt*cq.x*sz.x+vec3(0.,(cq.y*sz.y-.25*iA.w)*(1.-gone),0.); cwp=transformed; vRt=rt; vTo=tn; vTint=iB.yzw; vTrunk=uTrunk[sp]; vAo=1.; vB=vec2((float(sp)+(cq.x+.5)*.98+.01)/9.,cq.y);').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,0.,1.);').replace('#include <uv_vertex>', '');
      s.fragmentShader = rep(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vTint,vTrunk,vRt,vTo; varying float vFade; varying vec2 vB; uniform float uNearR,uTreeR; uniform sampler2D tN; float gMask;' + DITH);
      s.fragmentShader = rep(s.fragmentShader, '#include <map_fragment>', 'vec4 t=texture2D(map,vB); float dd=dith(gl_FragCoord.xy); if(smoothstep(uNearR*.86,uNearR,vFade)<=dd) discard; if(smoothstep(uTreeR*.8,uTreeR,vFade)>dd) discard; float lod=clamp(log2(vFade/180.),0.,3.); t.a*=1.+lod*.28; gMask=t.g; diffuseColor=vec4(mix(vTrunk,vTint,t.g)*t.r*mix(1.45,1.80,t.g),t.a);');
      s.fragmentShader = rep(s.fragmentShader, '#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 bn=texture2D(tN,vB).xyz*2.-1.; vec3 wn=normalize(vRt*bn.x+vec3(0.,1.,0.)*bn.y+vTo*bn.z*.8); vec3 normal=normalize((viewMatrix*vec4(wn,0.)).xyz); vec3 nonPerturbedNormal=normal;'); s.fragmentShader = rep(s.fragmentShader, '#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LEAFLIGHT);
    }));
    this.bb = new Batch({ mat: this.bmat, at: { iA: [4, Float32Array], iB: [4, Float32Array] }, V: 32768, I: 49152, mirror: true, recv: false, home: false }); this.grp.add(this.bb.g);
  },
  tune(q) { this.q = q; U.uNearR.value = q.nearTrees; U.uTreeR.value = q.treeR; this.dens = q.treeDens; this.reset(); },
  bake() {
    const w = 256, h = 512, o = { type: T3.UnsignedByteType, depthBuffer: true, generateMipmaps: true, minFilter: T3.LinearMipmapLinearFilter, anisotropy: 4 }; this.bakeA = RT(w * 9, h, o); this.bakeN = RT(w * 9, h, o);
    const mk = f => new T3.ShaderMaterial({ side: T3.DoubleSide, uniforms: { t: { value: this.tex }, k: { value: 0 } }, vertexShader: 'attribute float aAO; varying vec2 vU; varying float vA; varying vec3 vN; void main(){ vU=uv; vA=aAO; vN=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D t; uniform float k; varying vec2 vU; varying float vA; varying vec3 vN; void main(){ vec4 c=texture2D(t,vU); if(c.a<.35&&k<.5) discard; ' + f + ' }' });
    const mA = mk('gl_FragColor=vec4(c.r*vA,k>.5?1.:c.g,0.,1.);'), mN = mk('gl_FragColor=vec4(normalize(vN)*.5+.5,1.);'), sc = new T3.Scene(), m = new T3.Mesh(this.geos[0], mA); sc.add(m); const cc = R3.getClearColor(new T3.Color()), ca = R3.getClearAlpha(); R3.autoClear = false;
    [[this.bakeA, mA, 0x99ff00], [this.bakeN, mN, 0x80b0ff]].forEach(([rt, mat, col]) => { R3.setRenderTarget(rt); R3.setClearColor(new T3.Color().setHex(col, T3.LinearSRGBColorSpace), 0); rt.scissorTest = false; rt.viewport.set(0, 0, rt.width, rt.height); fsMesh.material = fsMat('uniform vec3 c; void main(){ gl_FragColor=vec4(c,0.); }', { c: { value: new T3.Color().setHex(col, T3.LinearSRGBColorSpace) } }, { blending: T3.NoBlending }); R3.clear(); R3.render(fsScene, fsCam); this.geos.forEach((g, k) => { m.geometry = g; m.material = mat; mat.uniforms.k.value = k === 8 ? 1 : 0; const s = TS[k], cam = new T3.OrthographicCamera(-s[0] / 2, s[0] / 2, s[1] - .25, -.25, .1, 60); cam.position.set(0, 0, 30); rt.viewport.set(k * w, 0, w, h); rt.scissor.set(k * w, 0, w, h); rt.scissorTest = true; R3.setRenderTarget(rt); R3.render(sc, cam); }); });
    R3.autoClear = true; R3.setClearColor(cc, ca); R3.setRenderTarget(null);
  },
  /* four corners per tree; the shader turns them to face the camera */
  bill(d, x, z, s, lo, hi) { const n = Math.min(8192, d.A.length / 4), A = new Float32Array(n * 16), B = new Float32Array(n * 16), I = new Uint16Array(n * 6); for (let i = 0; i < n; i++) { for (let c = 0; c < 4; c++) for (let q = 0; q < 4; q++) { A[i * 16 + c * 4 + q] = d.A[i * 4 + q]; B[i * 16 + c * 4 + q] = d.B[i * 4 + q]; } const k = i * 4; I.set([k, k + 1, k + 2, k, k + 2, k + 3], i * 6); } return this.bb.add({ iA: A, iB: B }, I, 0, 0, x + s / 2, (lo + hi) / 2 + 6, z + s / 2, Math.hypot(s * .72, (hi - lo) / 2 + 10)); },
  addSet(d, x, z, s) { let lo = 1e9, hi = -1e9; for (let i = 1; i < d.A.length; i += 4) { lo = Math.min(lo, d.A[i]); hi = Math.max(hi, d.A[i]); } if (!d.A.length) return { d, m: null, x, z, s }; const m = this.bill(d, x, z, s, lo, hi); return { d, m, x, z, s }; },
  drop(t) { if (t.job) t.job.dead = true; if (t.m) { this.bb.remove(t.m); t.m = null; } },
  reset() { for (const t of this.tiles.values()) this.drop(t); this.tiles.clear(); this.lx = 1e9; },
  update(px, pz) {
    const S = this.size, R = this.q.treeR, a0 = Math.floor((px - R) / S), a1 = Math.floor((px + R) / S), b0 = Math.floor((pz - R) / S), b1 = Math.floor((pz + R) / S);
    if (Math.hypot(px - this.lx, pz - this.lz) > 5 || this.dirty) {
      this.lx = px; this.lz = pz; this.dirty = false; for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const d = Math.hypot((a + .5) * S - px, (b + .5) * S - pz); if (d > R + S * .5) continue; const k = a + '_' + b; let t = this.tiles.get(k); if (!t) { t = { d: null, m: null, x: a * S, z: b * S, s: S }; this.tiles.set(k, t); t.job = Gen.add('genVeg', [a * S, b * S, S, this.dens], 0, r => { t.job = null; Object.assign(t, this.addSet(r, a * S, b * S, S)); this.dirty = true; }); } if (t.job) t.job.pri = 1 + d / 260; }
      for (const [k, t] of this.tiles) if (Math.hypot(t.x + S / 2 - px, t.z + S / 2 - pz) > R + S * 1.6) { this.drop(t); this.tiles.delete(k); }
      const nR = U.uNearR.value + 6, cnt = new Array(9).fill(0), cap = this.q.nearCap; this.solids.length = 0;
      const scan = t => { if (!t.d || px < t.x - nR || px > t.x + t.s + nR || pz < t.z - nR || pz > t.z + t.s + nR) return; const A = t.d.A, B = t.d.B; for (let i = 0; i < A.length; i += 4) { const dx = A[i] - px, dz = A[i + 2] - pz, q = dx * dx + dz * dz; if (q > nR * nR) continue; const sp = B[i] | 0, m = this.nearMeshes[sp].geometry, n = cnt[sp]; if (n < cap) { m.attributes.iA.array.set(A.subarray(i, i + 4), n * 4); m.attributes.iB.array.set(B.subarray(i, i + 4), n * 4); cnt[sp]++; } if (q < 900 && sp !== 6) this.solids.push(A[i], A[i + 2], sp === 8 ? 1.0 * A[i + 3] : .34 * A[i + 3], A[i + 1]); } };
      for (const t of this.tiles.values()) scan(t); this.extra.forEach(scan); this.nearMeshes.forEach((m, k) => { m.geometry.instanceCount = cnt[k]; m.visible = cnt[k] > 0; for (const n of ['iA', 'iB']) { const at = m.geometry.attributes[n]; at.updateRange = { offset: 0, count: cnt[k] * 4 }; at.needsUpdate = true; } });
    }
  }
};

/* grass: crossed cards that carry whole clumps of drawn blades, seed heads and flowers */
const Grass = {
  size: 16, tiles: new Map(), grp: new T3.Group(), lx: 1e9, lz: 1e9,
  shape(q) {
    this.q = q; U.uGrassR.value = q.grassR; const mk = (cards, seg) => { const p = [], u = [], ix = []; for (let i = 0; i < cards; i++) { const a = i / cards * Math.PI * 2 + .2, c = Math.cos(a) * .5, d = Math.sin(a) * .5; for (let k = 0; k <= seg; k++) { const h = k / seg, o = (.10 + Math.pow(h, 1.4) * .62) * (1 + .3 * (i % 2)), w = .86 + h * .24; p.push(-c * w + o * d, h, -d * w - o * c, c * w + o * d, h, d * w - o * c); u.push(0, 1 - h, 1, 1 - h); if (k) { const s = p.length / 3 - 4; ix.push(s, s + 1, s + 3, s, s + 3, s + 2); } } } return { p: attr(Float32Array.from(p), 3), u: attr(Float32Array.from(u), 2), i: attr(Uint16Array.from(ix), 1) }; }; this.hi = mk(q.cards, 3); this.lo = mk(2, 1);
  },
  init(q) {
    this.shape(q); this.tex = Tex.blades;
    this.mat = hook(new T3.MeshLambertMaterial({ side: T3.DoubleSide, map: this.tex || undefined, alphaTest: this.tex ? .42 : 0 }), 'grass2', s => {
      s.vertexShader = rep(s.vertexShader, '#include <common>', '#include <common>\n#define CUSTOM_WPOS\nattribute vec4 iA,iB; uniform float uTime,uGrassR; uniform vec3 uBike; uniform sampler2D tNoise; varying vec3 vC; varying vec3 vT; varying vec2 vG; varying float vFd; vec3 cwp;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);');
      s.vertexShader = rep(s.vertexShader, '#include <begin_vertex>', `float ty=floor(iB.w), rr=fract(iB.w); float an=iA.x*7.13+iA.z*3.7; float ca=cos(an),sa=sin(an); vec3 q=vec3(position.x*ca-position.z*sa,position.y,position.x*sa+position.z*ca); float D=distance(iA.xyz,cameraPosition); vFd=smoothstep(uGrassR*.66,uGrassR,D); float h=q.y*iA.w; float wd=max(iA.w*1.22,.60); q*=vec3(wd,iA.w,wd); q.y*=1.-vFd*.6;
        vec2 gu=textureLod(tNoise,iA.xz*.0061+vec2(uTime*.021,uTime*.013),0.).rg; float wv=(gu.x-.35)*.75+.07*sin(uTime*2.7+iA.x*.8+iA.z*.6)+.03*sin(uTime*6.1+iA.x*2.3); q.xz+=(vec2(.8,.6)*wv+(vec2(rr,fract(rr*7.3))-.45)*.35)*h*h*.95; vec2 bd=iA.xz-uBike.xz; float bl=length(bd); q.xz+=bd/max(bl,.1)*smoothstep(1.5,.2,bl)*h*.9; q.y*=1.-.6*smoothstep(1.1,.2,bl);
        vec3 transformed=q+iA.xyz; cwp=transformed; vT=vec3(position.y,ty,rr); vG=vec2((ty+.012+uv.x*.976)*.25,uv.y*.985+.005); vC=iB.rgb/vec3(.150,.225,.066)*(.74+.40*gu.x);`);
      s.fragmentShader = rep(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vC,vT; varying vec2 vG; varying float vFd;' + DITH); s.fragmentShader = rep(s.fragmentShader, '#include <map_fragment>', this.tex ? 'vec4 t=texture2D(map,vG); vec2 dx=dFdx(vG*vec2(2048.,512.)),dy=dFdy(vG*vec2(2048.,512.)); float lod=clamp(.5*log2(max(dot(dx,dx),dot(dy,dy))),0.,5.); t.a*=1.+max(0.,lod-1.2)*.17; if(vFd>dith(gl_FragCoord.xy)*.98+.01) discard; vec3 k=t.rgb*t.rgb*(.3*t.rgb+.7); float pet=smoothstep(.0,.12,max(k.r,k.b)-k.g*1.02)*step(1.5,vT.y)*step(vT.y,2.5); k*=mix(mix(vec3(1.),vC,.88),vec3(1.15),pet); k=mix(k,vec3(dot(k,vec3(.3,.6,.1))),.17*(1.-pet)); float ht=vT.x; k*=mix(.50,.96,smoothstep(0.,.6,ht)); if(vT.y>.5&&vT.y<1.5) k=mix(k,k*vec3(.78,.96,.70),smoothstep(.5,.9,ht)); diffuseColor=vec4(k*(1.-.3*uWet),t.a); float gMask=smoothstep(.05,.5,ht);' : 'diffuseColor.rgb=vC*.1; float gMask=1.;'); s.fragmentShader = rep(s.fragmentShader, '#include <normal_fragment_begin>', NOFLIP); s.fragmentShader = rep(s.fragmentShader, '#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LEAFLIGHT);
    });
  },
  drop(t) { if (t.job) t.job.dead = true; if (t.m) { this.grp.remove(t.m); t.m.geometry.dispose(); } },
  reset() { for (const t of this.tiles.values()) this.drop(t); this.tiles.clear(); this.lx = 1e9; },
  geo(t, near) { const r = t.r, n = r.A.length / 4, G = near ? this.hi : this.lo, g = new T3.InstancedBufferGeometry(); g.index = G.i; g.setAttribute('position', G.p); g.setAttribute('uv', G.u); g.setAttribute('normal', G.p); g.setAttribute('iA', t.ia); g.setAttribute('iB', t.ib); g.instanceCount = n; g.boundingSphere = t.bs; return g; },
  update(px, pz) {
    if (Math.hypot(px - this.lx, pz - this.lz) < 5) return; this.lx = px; this.lz = pz; const S = this.size, R = this.q.grassR, a0 = Math.floor((px - R) / S), a1 = Math.floor((px + R) / S), b0 = Math.floor((pz - R) / S), b1 = Math.floor((pz + R) / S);
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
      const d = Math.hypot((a + .5) * S - px, (b + .5) * S - pz); if (d > R + S * .5) continue; const k = a + '_' + b; let t = this.tiles.get(k);
      if (!t) { t = { x: a * S, z: b * S, m: null }; this.tiles.set(k, t); t.job = Gen.add('genGrass', [a * S, b * S, S, this.q.grassN], 0, r => { t.job = null; const n = r.A.length / 4; if (!n) return; t.r = r; t.ia = new T3.InstancedBufferAttribute(r.A, 4); t.ib = new T3.InstancedBufferAttribute(r.B, 4); let lo = 1e9, hi = -1e9; for (let i = 1; i < r.A.length; i += 4) { lo = Math.min(lo, r.A[i]); hi = Math.max(hi, r.A[i]); } t.bs = new T3.Sphere(new V3(t.x + S / 2, (lo + hi) / 2 + .4, t.z + S / 2), Math.hypot(S * .75, (hi - lo) / 2 + 1.2)); t.near = false; t.m = new T3.Mesh(this.geo(t, false), this.mat); t.m.matrixAutoUpdate = false; t.m.receiveShadow = true; this.grp.add(t.m); this.lx = 1e9; }); }
      if (t.job) t.job.pri = d / 60; if (t.m) { const nr = d < this.q.grassNear; if (nr !== t.near) { t.near = nr; t.m.geometry.dispose(); t.m.geometry = this.geo(t, nr); } t.m.geometry.instanceCount = Math.floor(t.ia.count * (d > R * .6 ? .6 : 1)); }
    }
    for (const [k, t] of this.tiles) if (Math.hypot(t.x + S / 2 - px, t.z + S / 2 - pz) > R + S * 1.6) { this.drop(t); this.tiles.delete(k); }
  }
};
