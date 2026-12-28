/* ---------- World core: pure maths, used by the page and by the worker ---------- */
function WorldCore(seed) {
  'use strict';
  const CELL = 1500, HALF = 252, BLK = 84, STW = 14, STEP = 6;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
  function rng(s) { s = s >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function ihash(i, j, k) { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul((k | 0) + 11, 2147483647 ^ seed) ^ seed; h = Math.imul(h ^ h >>> 13, 1274126177); h ^= h >>> 16; h = Math.imul(h, 2246822519); return (h ^ h >>> 15) >>> 0; }
  const hash = (i, j, k) => ihash(i, j, k) / 4294967296;

  /* gradient noise */
  const P = new Uint8Array(512), GX = new Float64Array(256), GZ = new Float64Array(256);
  { const r = rng(seed * 7919 + 13), a = []; for (let i = 0; i < 256; i++) a.push(i);
    for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; }
    for (let i = 0; i < 512; i++) P[i] = a[i & 255];
    for (let i = 0; i < 256; i++) { const t = r() * Math.PI * 2; GX[i] = Math.cos(t) * 1.5; GZ[i] = Math.sin(t) * 1.5; } }
  function pn(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, X = xi & 255, Y = yi & 255;
    const u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10);
    const p = P[X] + Y, q = P[X + 1] + Y, g0 = P[p], g1 = P[q], g2 = P[p + 1], g3 = P[q + 1];
    const n0 = GX[g0] * a + GZ[g0] * b, n1 = GX[g1] * (a - 1) + GZ[g1] * b;
    const n2 = GX[g2] * a + GZ[g2] * (b - 1), n3 = GX[g3] * (a - 1) + GZ[g3] * (b - 1);
    const l = n0 + u * (n1 - n0), m = n2 + u * (n3 - n2); return l + v * (m - l);
  }
  function fbm(x, y, o) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * pn(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= .5; } return s; }
  function ridged(x, y, o) { let s = 0, a = .5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(pn(x, y)) * 1.35; n = n < 0 ? 0 : n * n; s += a * n * w; w = clamp(n * 1.5, 0, 1); x = x * 2.07 + 5.3; y = y * 2.07 + 31.9; a *= .5; } return s; }

  /* natural land: rivers and lakes at y = 0, plains, hills, mountains */
  const N = { m: 0, wet: 0 };
  function nat(x, z) {
    const wx = x + 230 * pn(x * .0011 + 3.1, z * .0011 + 7.7), wz = z + 230 * pn(x * .0011 - 9.2, z * .0011 + 1.4);
    const d = Math.abs(pn(wx * .00036 + .5, wz * .00036 + .5));
    const lake = sstep(.10, .5, pn(wx * .0005 + 40.3, wz * .0005 - 17.7));
    const w = .022 + .15 * lake;
    const m = sstep(-.12, .42, pn(wx * .00021 + 11.4, wz * .00021 + 5.2) + .25 * pn(wx * .0006, wz * .0006 + 60));
    const hl = fbm(wx * .0017, wz * .0017, 4) * .9 + .5;
    const bank = sstep(w * .62, w * 1.02 + .01, d), up = sstep(w * .95, w + .3, d);
    let h = lerp(-11, 3.4 + hl * 3.2, bank) + up * (hl * 44 + 10 * m);
    if (m > .001) { const r = ridged(wx * .00066 + 2, wz * .00066 - 4, 5); const u2 = sstep(w + .02, w + .34, d); h += m * u2 * (r * r * 560 + r * 60); }
    h += bank * (pn(x * .021, z * .021) * 1.1 + pn(x * .075, z * .075) * .22 * (1 + m));
    N.m = m; N.wet = 1 - sstep(w, w + .12, d);
    return h;
  }

  /* biomes: 0 meadow, 1 alpine, 2 autumn, 3 golden, 4 tropical */
  const BC = [[-.02, -.02], [-.42, -.05], [-.1, .42], [.38, -.3], [.42, .34]], BW = new Float64Array(5);
  function biome(x, z, h) {
    const t = pn(x * .00017 + 71.3, z * .00017 - 3.3) * 1.5 - Math.max(0, h - 60) / 420, m = pn(x * .00021 - 22.7, z * .00021 + 91.1) * 1.5;
    let s = 0; for (let i = 0; i < 5; i++) { const a = t - BC[i][0], b = m - BC[i][1]; const w = Math.exp(-(a * a + b * b) * 17); BW[i] = w; s += w; }
    for (let i = 0; i < 5; i++) BW[i] /= s; return BW;
  }
  const lin = h => [16, 8, 0].map(k => Math.pow(((h >> k) & 255) / 255, 2.2));
  const GRASS = [0x4f7a32, 0x4c723c, 0x5f7a38, 0x6b843f, 0x4a7c37].map(lin), GRASS2 = [0x688b40, 0x64824b, 0x7a8740, 0x849550, 0x628f43].map(lin);
  const FOREST = [0x33491f, 0x26391f, 0x8a4a1c, 0x55602f, 0x2c5522].map(lin);
  const FD = [.62, .95, .9, .32, .8];
  function forest(x, z, h, bw) {
    let f = 0; for (let i = 0; i < 5; i++) f += bw[i] * FD[i];
    const n = fbm(x * .0033 + 9, z * .0033 - 50, 3) * 1.3 + .12;
    return f * sstep(-.12, .32, n + (f - .7) * .4 + sstep(30, 140, h) * .25) * (1 - sstep(215, 290, h)) * sstep(1.2, 4.5, h);
  }

  /* road nodes */
  const nodes = new Map(), K = (i, j) => (i + 4096) * 8192 + (j + 4096);
  const PRE = 'Ash Elder Lind Harrow Mill Stone Bram Fern Hazel Kings Raven Silver Thorn Wester North Oak Marl Birch Cold Fair Glen Heather'.split(' ');
  const SUF = 'ford combe holt bury mouth field haven bridge ham wick dale water stead moor'.split(' ');
  function name(i, j, k) { return PRE[ihash(i, j, k) % PRE.length] + SUF[ihash(i, j, k + 1) % SUF.length]; }
  function node(i, j) {
    const k = K(i, j); let n = nodes.get(k); if (n) return n;
    const bx = (i + .5) * CELL, bz = (j + .5) * CELL; let best = 1e9, x = bx, z = bz;
    for (let c = 0; c < 14; c++) {
      const px = bx + (hash(i, j, 100 + c) - .5) * 600, pz = bz + (hash(i, j, 200 + c) - .5) * 600;
      let s = 0, lo = 1e9, hi = -1e9; for (let a = 0; a < 5; a++) { const h = nat(px + (a == 1 ? 190 : a == 2 ? -190 : 0), pz + (a == 3 ? 190 : a == 4 ? -190 : 0)); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      s = (hi - lo) + (lo < 1.5 ? 80 + (1.5 - lo) * 8 : 0) + Math.max(0, hi - 40) * .5 + hash(i, j, 300 + c) * 6; if (s < best) { best = s; x = px; z = pz; }
    }
    const rot = (hash(i, j, 1) - .5) * .9, c = Math.cos(rot), s = Math.sin(rot);
    n = { i, j, x, z, rot, c, s, y: 0, city: 0, hamlet: 0, name: name(i, j, 3) };
    if (hash(i, j, 2) < .34) {
      let lo = 1e9, hi = -1e9, av = 0, q = 0; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const h = nat(x + (a * c - b * s) * 135, z + (a * s + b * c) * 135); lo = Math.min(lo, h); hi = Math.max(hi, h); av += h; q++; }
      if (lo > .6 && hi - lo < 60) { n.city = hash(i, j, 4) < .55 ? 2 : 1; n.y = Math.max(4, av / q); }
    }
    if (!n.city) { n.y = Math.max(3.4, (nat(x, z) * 2 + nat(x + 25, z) + nat(x - 25, z) + nat(x, z + 25) + nat(x, z - 25)) / 6); n.hamlet = hash(i, j, 5) < .6 ? 1 : 0; }
    nodes.set(k, n); return n;
  }
  const near = new Map(); let lcK = -1, lcA = null;
  const C = { n: null, lx: 0, lz: 0, q: 1e9 };
  function cityAt(x, z) {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), k = K(ci, cj);
    if (k !== lcK) { lcK = k; lcA = near.get(k); if (!lcA) { lcA = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const n = node(ci + a, cj + b); if (n.city) lcA.push(n); } near.set(k, lcA); } }
    C.n = null; C.q = 1e9;
    for (let i = 0; i < lcA.length; i++) { const n = lcA[i], dx = x - n.x, dz = z - n.z; const lx = dx * n.c + dz * n.s, lz = -dx * n.s + dz * n.c; const q = Math.max(Math.abs(lx), Math.abs(lz)) - HALF; if (q < C.q) { C.q = q; C.n = n; C.lx = lx; C.lz = lz; } }
    return C;
  }
  function natCity(x, z) { let h = nat(x, z); const c = cityAt(x, z); if (c.q < 250) { const f = 1 - sstep(14, 250, c.q); h = lerp(h, c.n.y, f); } return h; }

  /* road edges, routed by dynamic programming so they follow shores and valleys */
  const edges = new Map(), buckets = new Map(), BK = 64, REACH = 62;
  const bkey = (a, b) => (a + 32768) * 65536 + (b + 32768);
  function edge(i, j, d) { const k = K(i, j) * 2 + d; let e = edges.get(k); if (e === undefined) { e = buildEdge(i, j, d); edges.set(k, e); if (e) index(e); } return e; }
  /* the worker plans a road and its ramp ahead of time (copy, so its own store stays intact); the game only files the answer */
  function planEdge(i, j, d) { const e = edge(i, j, d); if (!e) return { e: null, r: null }; const o = Object.assign({}, e, { A: null, B: null }); for (const k in o) if (ArrayBuffer.isView(o[k])) o[k] = o[k].slice(); return { e: o, r: rampOf(e) }; }
  function adopt(i, j, d, m) { const k = K(i, j) * 2 + d; const h = edges.get(k); if (h !== undefined) { if (h && !rmp.has(h.id)) rmp.set(h.id, m.r); return; } const e = m.e; edges.set(k, e); if (e) { e.A = node(i, j); e.B = d ? node(i, j + 1) : node(i + 1, j); rmp.set(e.id, m.r); index(e); } }
  const known = (i, j, d) => { const e = edges.get(K(i, j) * 2 + d); return e === null || !!e && rmp.has(e.id); };
  function buildEdge(i, j, d) {
    const A = node(i, j), B = d ? node(i, j + 1) : node(i + 1, j);
    if (hash(i, j, 10 + d) < .1 && !A.city && !B.city) return null;
    const type = hash(i, j, 20 + d) < .24 && !A.city && !B.city ? 1 : 0;
    const ax = d ? -A.s : A.c, az = d ? A.c : A.s, bx = d ? -B.s : B.c, bz = d ? B.c : B.s;
    const rA = A.city ? HALF + 40 : 36, rB = B.city ? HALF + 40 : 36;
    const p0x = A.x + ax * rA, p0z = A.z + az * rA, p3x = B.x - bx * rB, p3z = B.z - bz * rB;
    const D = Math.hypot(p3x - p0x, p3z - p0z), hl = D * .36;
    const p1x = p0x + ax * hl, p1z = p0z + az * hl, p2x = p3x - bx * hl, p2z = p3z - bz * hl;
    const M = Math.max(10, Math.round(D / 32)), KK = 21, off = Math.min(420, D * .36);
    const X = [], Z = [], NX = [], NZ = [];
    for (let a = 0; a <= M; a++) {
      const t = a / M, u = 1 - t; X.push(u * u * u * p0x + 3 * u * u * t * p1x + 3 * u * t * t * p2x + t * t * t * p3x); Z.push(u * u * u * p0z + 3 * u * u * t * p1z + 3 * u * t * t * p2z + t * t * t * p3z);
      let tx = 3 * u * u * (p1x - p0x) + 6 * u * t * (p2x - p1x) + 3 * t * t * (p3x - p2x), tz = 3 * u * u * (p1z - p0z) + 6 * u * t * (p2z - p1z) + 3 * t * t * (p3z - p2z); const l = Math.hypot(tx, tz) || 1; NX.push(-tz / l); NZ.push(tx / l);
    }
    const win = t => sstep(0, .3, t) * sstep(0, .3, 1 - t);
    const cost = [], from = [], H = [];
    for (let a = 0; a <= M; a++) {
      const w = win(a / M) * off; cost.push(new Float64Array(KK)); from.push(new Int8Array(KK)); H.push(new Float64Array(KK));
      for (let q = 0; q < KK; q++) { const o = (q / (KK - 1) * 2 - 1) * w; H[a][q] = natCity(X[a] + NX[a] * o, Z[a] + NZ[a] * o); }
      for (let q = 0; q < KK; q++) {
        const h = H[a][q], o = (q / (KK - 1) * 2 - 1); let c = h < 1.6 ? 95 + (1.6 - h) * 5 : Math.max(0, h - 7) * .32; c += o * o * 5;
        const l = H[a][Math.max(0, q - 1)], r = H[a][Math.min(KK - 1, q + 1)]; if (h >= 1.6 && Math.min(l, r) < 0) c -= 17;
        if (a === 0) { cost[a][q] = c; continue; }
        let b = 1e18, bi = 0; for (let p = Math.max(0, q - 2); p <= Math.min(KK - 1, q + 2); p++) { const v = cost[a - 1][p] + Math.abs(h - H[a - 1][p]) * 1.7 + (p - q) * (p - q) * 5; if (v < b) { b = v; bi = p; } }
        cost[a][q] = c + b; from[a][q] = bi;
      }
    }
    let q = 0; for (let a = 1; a < KK; a++) if (cost[M][a] < cost[M][q]) q = a;
    let O = new Float64Array(M + 1); for (let a = M; a >= 0; a--) { O[a] = (q / (KK - 1) * 2 - 1); q = from[a][q]; }
    for (let it = 0; it < 3; it++) { const T = O.slice(); for (let a = 0; a <= M; a++) O[a] = (T[Math.max(0, a - 1)] + 2 * T[a] + T[Math.min(M, a + 1)]) / 4; }
    const tw = hash(i, j, 30 + d) * 6.28, ta = 5 + hash(i, j, 32 + d) * 9;
    const px = [], pz = []; const push = (x, z) => { px.push(x); pz.push(z); };
    for (let s = 0; s < rA - 4; s += 12) push(A.x + ax * s, A.z + az * s);
    for (let a = 0; a <= M; a++) { const w = win(a / M), o = O[a] * off * w + w * ta * Math.sin(a * .95 + tw); push(X[a] + NX[a] * o, Z[a] + NZ[a] * o); }
    { const t = []; for (let s = 0; s < rB - 4; s += 12) t.push([B.x - bx * s, B.z - bz * s]); t.reverse().forEach(p => push(p[0], p[1])); }
    /* resample evenly */
    const dx = [], dz = []; const np = px.length;
    for (let a = 0; a < np - 1; a++) { const i0 = Math.max(0, a - 1), i3 = Math.min(np - 1, a + 2); const S = Math.max(1, Math.round(Math.hypot(px[a + 1] - px[a], pz[a + 1] - pz[a]) / 3)); for (let b = 0; b < S; b++) { const t = b / S, t2 = t * t, t3 = t2 * t; const f = (p0, p1, p2, p3) => .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3); dx.push(f(px[i0], px[a], px[a + 1], px[i3])); dz.push(f(pz[i0], pz[a], pz[a + 1], pz[i3])); } }
    dx.push(px[np - 1]); dz.push(pz[np - 1]);
    let L = 0; const cl = [0]; for (let a = 1; a < dx.length; a++) { L += Math.hypot(dx[a] - dx[a - 1], dz[a] - dz[a - 1]); cl.push(L); }
    const n = Math.round(L / STEP) + 1; let st = L / (n - 1); let x = new Float64Array(n), z = new Float64Array(n);
    for (let a = 0, b = 0; a < n; a++) { const s = a * st; while (b < cl.length - 2 && cl[b + 1] < s) b++; const t = clamp((s - cl[b]) / (cl[b + 1] - cl[b] || 1), 0, 1); x[a] = lerp(dx[b], dx[b + 1], t); z[a] = lerp(dz[b], dz[b + 1], t); }
    for (let it = 0; it < 38; it++) { const x2 = x.slice(), z2 = z.slice(); for (let a = 1; a < n - 1; a++) { x[a] = (x2[a - 1] + 2 * x2[a] + x2[a + 1]) / 4; z[a] = (z2[a - 1] + 2 * z2[a] + z2[a + 1]) / 4; } }
    const even = () => { const c = new Float64Array(n); for (let a = 1; a < n; a++) c[a] = c[a - 1] + Math.hypot(x[a] - x[a - 1], z[a] - z[a - 1]); L = c[n - 1]; st = L / (n - 1); const x2 = new Float64Array(n), z2 = new Float64Array(n); for (let a = 0, b = 0; a < n; a++) { const s = a * st; while (b < n - 2 && c[b + 1] < s) b++; const t = clamp((s - c[b]) / (c[b + 1] - c[b] || 1), 0, 1); x2[a] = lerp(x[b], x[b + 1], t); z2[a] = lerp(z[b], z[b + 1], t); } x = x2; z = z2; }; even();
    /* open up bends that are too tight to enjoy */
    for (let it = 0; it < 260; it++) { const w = new Uint8Array(n); let any = 0; for (let a = 2; a < n - 2; a++) { const ax2 = x[a] - x[a - 2], az2 = z[a] - z[a - 2], bx2 = x[a + 2] - x[a], bz2 = z[a + 2] - z[a], c = Math.abs(ax2 * bz2 - az2 * bx2) / (Math.hypot(ax2, az2) * Math.hypot(bx2, bz2) * 2 * st); if (c > .0225) { any = 1; for (let q = Math.max(1, a - 7); q <= Math.min(n - 2, a + 7); q++) w[q] = 1; } } if (!any) break; if (it % 25 === 24) even(); const x2 = x.slice(), z2 = z.slice(); for (let a = 1; a < n - 1; a++) if (w[a]) { x[a] = (x2[a - 1] + 2 * x2[a] + x2[a + 1]) / 4; z[a] = (z2[a - 1] + 2 * z2[a] + z2[a + 1]) / 4; } }
    even(); { const x2 = x.slice(), z2 = z.slice(); for (let a = 1; a < n - 1; a++) { x[a] = (x2[a - 1] + 2 * x2[a] + x2[a + 1]) / 4; z[a] = (z2[a - 1] + 2 * z2[a] + z2[a + 1]) / 4; } }
    /* height profile */
    const g = new Float64Array(n); let y = new Float64Array(n); for (let a = 0; a < n; a++) { g[a] = natCity(x[a], z[a]); y[a] = Math.max(g[a], 3.3); }
    const box = (v, r, it) => { for (let q = 0; q < it; q++) { const o = new Float64Array(n); let s = 0, c = 0; for (let a = 0; a < Math.min(n, r); a++) { s += v[a]; c++; } for (let a = 0; a < n; a++) { if (a + r < n) { s += v[a + r]; c++; } if (a - r - 1 >= 0) { s -= v[a - r - 1]; c--; } o[a] = s / c; } v = o; } return v; };
    y = box(y, 6, 2);
    { const gr = .08 * st, up = y.slice(), lo = y.slice(); for (let a = 1; a < n; a++) { up[a] = Math.max(up[a], up[a - 1] - gr); lo[a] = Math.min(lo[a], lo[a - 1] + gr); } for (let a = n - 2; a >= 0; a--) { up[a] = Math.max(up[a], up[a + 1] - gr); lo[a] = Math.min(lo[a], lo[a + 1] + gr); } for (let a = 0; a < n; a++) y[a] = (up[a] + lo[a]) / 2; }
    y = box(y, 4, 2);
    const eA = A.y - y[0], eB = B.y - y[n - 1]; for (let a = 0; a < n; a++) { const s = a * st; y[a] += eA * (1 - sstep(rA * .7, rA + 240, s)) + eB * (1 - sstep(rB * .7, rB + 240, L - s)); y[a] = Math.max(y[a], 2.9); if (s < rA * .8) y[a] = lerp(A.y, y[a], sstep(rA * .5, rA * .8, s)); if (L - s < rB * .8) y[a] = lerp(B.y, y[a], sstep(rB * .5, rB * .8, L - s)); }
    let b = new Float64Array(n); for (let a = 0; a < n; a++) { const s = a * st; b[a] = s < rA + 8 || L - s < rB + 8 ? 0 : Math.max(g[a] < .4 ? 1 : 0, y[a] - g[a] > 11 ? 1 : 0); }
    { const t = b.slice(); for (let a = 0; a < n; a++) { let m = 0; for (let q = -3; q <= 3; q++) m = Math.max(m, t[clamp(a + q, 0, n - 1)]); b[a] = m; } } b = box(b, 1, 2);
    const e = { id: K(i, j) * 2 + d, i, j, d, A, B, type, half: type ? 2.7 : 4.1, n, st, len: L, x: Float64Array.from(x), z: Float64Array.from(z), y: Float32Array.from(y), g: Float32Array.from(g), b: Float32Array.from(b), tx: new Float32Array(n), tz: new Float32Array(n), cur: new Float32Array(n), rA, rB };
    for (let a = 0; a < n; a++) { const p = Math.max(0, a - 1), q = Math.min(n - 1, a + 1); const tx = x[q] - x[p], tz = z[q] - z[p], l = Math.hypot(tx, tz) || 1; e.tx[a] = tx / l; e.tz[a] = tz / l; }
    for (let a = 1; a < n - 1; a++) e.cur[a] = (e.tx[a - 1] * e.tz[a + 1] - e.tz[a - 1] * e.tx[a + 1]) / (2 * st);
    return e;
  }
  function index(e) {
    for (let k = 0; k < e.n - 1; k++) {
      const x0 = e.x[k], z0 = e.z[k], x1 = e.x[k + 1], z1 = e.z[k + 1], s = { e, k, x0, z0, dx: x1 - x0, dz: z1 - z0, l2: (x1 - x0) ** 2 + (z1 - z0) ** 2 };
      const a0 = Math.floor((Math.min(x0, x1) - REACH) / BK), a1 = Math.floor((Math.max(x0, x1) + REACH) / BK), b0 = Math.floor((Math.min(z0, z1) - REACH) / BK), b1 = Math.floor((Math.max(z0, z1) + REACH) / BK);
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const q = bkey(a, b); let l = buckets.get(q); if (!l) buckets.set(q, l = []); l.push(s); }
    }
  }
  const ready = new Set(); let lrK = -1;
  function ensure(ci, cj) { const k = K(ci, cj); if (k === lrK) return; if (!ready.has(k)) { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { edge(ci + a, cj + b, 0); edge(ci + a, cj + b, 1); } ready.add(k); } lrK = k; }
  const R = { d: 1e9, y: 0, b: 0, e: null, s: 0, side: 0, k: 0, t: 0 };
  function roadNear(x, z) {
    ensure(Math.floor(x / CELL), Math.floor(z / CELL)); R.d = 1e9; R.e = null;
    const l = buckets.get(bkey(Math.floor(x / BK), Math.floor(z / BK))); if (!l) return R;
    let bd = 1e18, bs = null, bt = 0;
    for (let i = 0; i < l.length; i++) { const s = l[i], px = x - s.x0, pz = z - s.z0; let t = (px * s.dx + pz * s.dz) / s.l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = px - t * s.dx, qz = pz - t * s.dz, d = qx * qx + qz * qz; if (d < bd) { bd = d; bs = s; bt = t; } }
    if (!bs) return R; const e = bs.e, k = bs.k; R.d = Math.sqrt(bd); R.e = e; R.k = k; R.t = bt; R.s = (k + bt) * e.st; R.y = lerp(e.y[k], e.y[k + 1], bt); R.b = lerp(e.b[k], e.b[k + 1], bt); R.side = ((x - bs.x0) * -bs.dz + (z - bs.z0) * bs.dx) / Math.sqrt(bs.l2); return R;
  }
  const HI = { road: 1e9, city: 1e9 };
  function height(x, z, sp) {
    let h = nat(x, z); const c = cityAt(x, z); HI.city = c.q; HI.road = 1e9;
    if (c.q < 250) { h = lerp(h, c.n.y, 1 - sstep(14, 250, c.q)); if (c.q < 13) return c.n.y - .3 - sp * .05; }
    if (sp <= 16) {
      const r = roadNear(x, z);
      if (r.e && r.d < REACH) { HI.road = r.d - r.e.half; const ed = r.e.half + 1.5 + sp * .7, tg = r.y - .1 - (sp > 2.5 ? sp * .07 : 0), w = 5 + Math.min(REACH - 8 - ed, Math.abs(h - tg) * 1.6); const k = (1 - sstep(ed, ed + w, r.d)) * (1 - r.b); h = lerp(h, tg, k); }
    }
    return h;
  }
  /* what is under a wheel */
  function surface(x, z, o, yq) {
    o.ramp = null; { const r = rampAt(x, z, 0); if (r.r) { const y = rampY(r.r, r.s); if (yq === undefined || yq > y - .75) { o.y = y; o.type = 'ramp'; o.ramp = r.r; o.rs = r.s; o.bridge = 0; o.e = null; return o; } } }
    const c = cityAt(x, z);
    if (c.q < 13) { const a = Math.abs(((c.lx / BLK) % 1 + 1) % 1 - .5) * BLK, b = Math.abs(((c.lz / BLK) % 1 + 1) % 1 - .5) * BLK, e = BLK / 2 - STW / 2, blk = Math.max(a, b) < e && c.q < -STW / 2; o.y = c.n.y + (blk ? .14 : 0); o.type = blk ? 'pave' : 'road'; o.bridge = 0; o.e = null; return o; }
    const r = roadNear(x, z); o.e = r.e; o.d = r.d; o.side = r.side; o.bridge = 0;
    if (r.e && r.d < r.e.half + .8) { o.y = r.y + .02; o.type = r.e.type ? 'gravel' : 'road'; o.bridge = r.b; if (r.d > r.e.half) o.type = 'gravel'; return o; }
    if (r.e && r.b > .5 && r.d < r.e.half + 1.4) { o.y = r.y; o.type = 'road'; o.bridge = r.b; return o; }
    o.y = height(x, z, 2); o.type = o.y < 1.5 ? 'sand' : 'grass'; return o;
  }

  /* stunt ramps: wooden kickers on open ground beside a road, with a run-up track and a clear landing */
  const rmp = new Map(), rcell = new Map(); let rlK = -1, rlA = null;
  function rampOf(e) {
    let r = rmp.get(e.id); if (r !== undefined) return r; r = null; rmp.set(e.id, null);
    if (hash(e.i, e.j, 900 + e.d) < .86) { const q = rng(ihash(e.i, e.j, 902 + e.d)); let best = 1e9; for (let c = 0; c < 26; c++) {
      const k = 24 + Math.floor(q() * (e.n - 48)), sd = q() < .5 ? 1 : -1, dir = q() < .5 ? 1 : -1, off = e.half + 9 + q() * 13, L = 10 + q() * 4.5, H = 2.5 + q() * 2.5, a = Math.atan2(e.tx[k] * dir, e.tz[k] * dir) + (q() - .5) * .16; if (k < 10 || k > e.n - 11) continue; const x = e.x[k] - e.tz[k] * off * sd, z = e.z[k] + e.tx[k] * off * sd, fx = Math.sin(a), fz = Math.cos(a), h0 = height(x, z, 2); if (h0 < 2 || HI.city < 60) continue;
      let ok = true, s = 0, p = h0; for (let d = -10; d >= -66 && ok; d -= 8) { const h = height(x + fx * d, z + fz * d, 2); if (h < 1.6 || HI.city < 40 || HI.road < 2.6 || Math.abs(h - p) > 1.25) ok = false; s += Math.abs(h - p); p = h; } if (!ok) continue; const hE = height(x + fx * L, z + fz * L, 2); if (Math.abs(hE - h0) > 1.3 || HI.road < 3) continue; p = hE;
      for (let d = 24; d <= 170 && ok; d += 12) { const h = height(x + fx * d, z + fz * d, 2); if (HI.city < 30 || h > h0 + 7 || (h < 1 && d > 60)) ok = false; if (d > 50) s += Math.max(0, h - p) * 1.6; p = h; } if (!ok) continue;
      const hs = housesNear(x + fx * 60, z + fz * 60, 130); if (hs.some(o => { const dx = o.x - x, dz = o.z - z, al = dx * fx + dz * fz, ac = Math.abs(dx * -fz + dz * fx); return al > -72 && al < 190 && ac < 15; })) continue; if (s < best) { best = s; r = { x, z, a, fx, fz, L, H, w: 2.7, y0: h0 - .02, y1: hE - .02, id: e.id }; }
    } }
    rmp.set(e.id, r); return r;
  }
  function ramps(x, z) { const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), k = K(ci, cj); if (k === rlK) return rlA; let l = rcell.get(k); if (!l) { l = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = 0; d < 2; d++) { const e = edge(ci + a, cj + b, d); if (e) { const r = rampOf(e); if (r) l.push(r); } } rcell.set(k, l); } rlK = k; rlA = l; return l; }
  const rampY = (r, s) => { s = clamp(s / r.L, 0, 1); return lerp(r.y0, r.y1, s) + r.H * Math.pow(s, 1.75); };
  const RA = { r: null, s: 0, c: 0 };
  function rampAt(x, z, m) { const l = ramps(x, z); RA.r = null; for (let i = 0; i < l.length; i++) { const r = l[i], dx = x - r.x, dz = z - r.z, s = dx * r.fx + dz * r.fz; if (s < -m || s > r.L + m) continue; const c = dx * -r.fz + dz * r.fx; if (Math.abs(c) < r.w + m) { RA.r = r; RA.s = s; RA.c = c; return RA; } } return RA; }

  /* hamlets: houses strung along the roads near a node */
  const hams = new Map();
  function hamlet(i, j) {
    const k = K(i, j); let L = hams.get(k); if (L) return L; L = []; hams.set(k, L); const n = node(i, j); if (n.city) return L;
    const r = rng(ihash(i, j, 50)); const es = [[edge(i, j, 0), 1], [edge(i, j, 1), 1], [edge(i - 1, j, 0), -1], [edge(i, j - 1, 1), -1]];
    es.forEach(([e, dir]) => {
      if (!e) return; const cnt = n.hamlet ? 3 + (r() * 5 | 0) : (r() < .4 ? 1 : 0); let s = 46 + r() * 20;
      for (let a = 0; a < cnt; a++) {
        s += 22 + r() * 34; if (!n.hamlet) s += 200; const q = Math.round((dir > 0 ? s : e.len - s) / e.st); if (q < 3 || q > e.n - 4) break;
        const sd = r() < .5 ? 1 : -1, off = e.half + 9 + r() * 9, x = e.x[q] - e.tz[q] * off * sd, z = e.z[q] + e.tx[q] * off * sd; if (e.b[q] > .1) continue;
        const h = height(x, z, 2); if (h < 1.6 || Math.abs(h - e.y[q]) > 3.4) continue; if (L.some(o => Math.hypot(o.x - x, o.z - z) < 17)) continue;
        const rd = roadNear(x, z); if (rd.d < 11) continue;
        L.push({ x, z, y: h, rot: Math.atan2(e.tz[q], e.tx[q]), w: 8 + r() * 6, d: 6.5 + r() * 2.5, f: r() < .35 ? 1 : 2, st: r(), seed: r() });
      }
    });
    return L;
  }
  function housesNear(x, z, rad) { const out = []; const a0 = Math.floor((x - rad - 600) / CELL), a1 = Math.floor((x + rad + 600) / CELL), b0 = Math.floor((z - rad - 600) / CELL), b1 = Math.floor((z + rad + 600) / CELL); for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) hamlet(a, b).forEach(h => { if (Math.abs(h.x - x) < rad && Math.abs(h.z - z) < rad) out.push(h); }); return out; }

  /* ---- generators (normally run in the worker) ---- */
  function genChunk(ox, oz, size, RES) {
    const NV = RES + 3, sp = size / RES, pos = new Float32Array(NV * NV * 3), nor = new Float32Array(NV * NV * 3), col = new Uint8Array(NV * NV * 4), aux = new Uint8Array(NV * NV * 4);
    const H = new Float32Array(NV * NV), RD = new Float32Array(H.length); let lo = 1e9, hi = -1e9;
    for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) { const h = height(ox + (a - 1) * sp, oz + (b - 1) * sp, sp); H[b * NV + a] = h; RD[b * NV + a] = Math.min(HI.road, HI.city < 14 ? 0 : 99); if (h < lo) lo = h; if (h > hi) hi = h; }
    if (sp <= 4) { const rp = ramps(ox + size / 2, oz + size / 2); for (const q of rp) { if (Math.abs(q.x - ox - size / 2) > size / 2 + 80 || Math.abs(q.z - oz - size / 2) > size / 2 + 80) continue; for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) { const dx = ox + (a - 1) * sp - q.x, dz = oz + (b - 1) * sp - q.z, al = dx * q.fx + dz * q.fz; if (al < -74 || al > q.L) continue; const ac = Math.abs(dx * -q.fz + dz * q.fx); if (ac < 5) RD[b * NV + a] = Math.min(RD[b * NV + a], Math.max(0, ac - .2) + sstep(-52, -74, al) * 4); } } }
    const G = 8, bs = size / G, gc = []; for (let b = 0; b <= G; b++) for (let a = 0; a <= G; a++) { const x = ox + a * bs, z = oz + b * bs, h = nat(x, z), w = biome(x, z, h), c = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let q = 0; q < 5; q++) { for (let k = 0; k < 3; k++) { c[k] += w[q] * GRASS[q][k]; c[k + 3] += w[q] * GRASS2[q][k]; c[k + 6] += w[q] * FOREST[q][k]; } c[9] += w[q] * FD[q]; } gc.push(c); }
    const cc = new Float64Array(10);
    for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) {
      const i = b * NV + a, ca = clamp(a, 1, RES + 1), cb = clamp(b, 1, RES + 1), q = cb * NV + ca, edgeV = a !== ca || b !== cb; const lx = (ca - 1) * sp, lz = (cb - 1) * sp, h = H[q];
      pos[i * 3] = lx; pos[i * 3 + 1] = h - (edgeV ? 1 + sp * 1.2 : 0); pos[i * 3 + 2] = lz;
      const nx = H[q - 1] - H[q + 1], nz = H[q - NV] - H[q + NV], ny = 2 * sp, l = Math.hypot(nx, ny, nz); nor[i * 3] = nx / l; nor[i * 3 + 1] = ny / l; nor[i * 3 + 2] = nz / l;
      const fx = lx / bs, fz = lz / bs, gx = Math.min(G - 1, fx | 0), gz = Math.min(G - 1, fz | 0), tx = fx - gx, tz = fz - gz, c0 = gc[gz * (G + 1) + gx], c1 = gc[gz * (G + 1) + gx + 1], c2 = gc[(gz + 1) * (G + 1) + gx], c3 = gc[(gz + 1) * (G + 1) + gx + 1];
      for (let k = 0; k < 10; k++) cc[k] = lerp(lerp(c0[k], c1[k], tx), lerp(c2[k], c3[k], tx), tz);
      const wx = ox + lx, wz = oz + lz, v = clamp(pn(wx * .012, wz * .012) * .7 + pn(wx * .0034 + 4, wz * .0034) * .8 + .42, 0, 1);
      const n = fbm(wx * .0033 + 9, wz * .0033 - 50, 3) * 1.3 + .12, f = cc[9], fo = f * sstep(-.12, .32, n + (f - .7) * .4 + sstep(30, 140, h) * .25) * (1 - sstep(215, 290, h)) * sstep(1.2, 4.5, h) * sstep(4, 14, RD[q]);
      for (let k = 0; k < 3; k++) col[i * 4 + k] = Math.sqrt(lerp(cc[k], cc[k + 3], v)) * 255; col[i * 4 + 3] = fo * 255;
      for (let k = 0; k < 3; k++) aux[i * 4 + k] = Math.sqrt(cc[k + 6]) * 255; aux[i * 4 + 3] = (1 - sstep(.6, 3.2, RD[q])) * 255;
    }
    const out = { pos, nor, col, aux, lo, hi, water: null };
    if (lo < .3) {
      const W = RES / 2, wp = new Float32Array((W + 1) * (W + 1) * 3), ix = []; for (let b = 0; b <= W; b++) for (let a = 0; a <= W; a++) { const i = b * (W + 1) + a; wp[i * 3] = a * size / W; wp[i * 3 + 1] = -H[(b * 2 + 1) * NV + a * 2 + 1]; wp[i * 3 + 2] = b * size / W; }
      for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) { const i = b * (W + 1) + a; let ok = false; for (let q = 0; q < 3 && !ok; q++) for (let p = 0; p < 3; p++) if (H[(b * 2 + 1 + q) * NV + a * 2 + 1 + p] < .3) { ok = true; break; } if (ok) ix.push(i, i + W + 1, i + 1, i + 1, i + W + 1, i + W + 2); }
      if (ix.length) out.water = { pos: wp, idx: Uint16Array.from(ix) };
    }
    return out;
  }
  /* species: 0 spruce 1 pine 2 oak 3 birch 4 cypress 5 palm 6 bush 7 umbrella 8 rock */
  const LEAF = { green: [0x586f30, 0x667d38, 0x4c652e, 0x728443].map(lin), pine: [0x3c5a34, 0x35502f, 0x466338].map(lin), fall: [0xb06a34, 0xb98a40, 0x94512f, 0xbfa14c, 0x8a5c32, 0xb07a38].map(lin), olive: [0x66703a, 0x5b6a35, 0x7a7c45].map(lin), trop: [0x4a7034, 0x587f3a, 0x406636].map(lin), yell: [0xc2a040, 0xb18f3a, 0xa8a24a].map(lin), rock: [0x8b867c, 0x77736b, 0x9a9385].map(lin) };
  function genVeg(ox, oz, size, dens) {
    const A = [], B = [], r = rng(ihash(Math.round(ox / size), Math.round(oz / size), 60)), cell = 7.4 / Math.sqrt(dens), n = Math.floor(size / cell), rp = ramps(ox + size / 2, oz + size / 2), hs = housesNear(ox + size / 2, oz + size / 2, size / 2 + 14);
    const put = (x, h, z, s, sp, pal) => { const c = pal[r() * pal.length | 0], v = .8 + r() * .42; A.push(x, h, z, s); B.push(sp + .001, c[0] * v, c[1] * v, c[2] * v); };
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const x = ox + (a + r()) * cell, z = oz + (b + r()) * cell, q = r(), q2 = r(), q3 = r(); let h = nat(x, z); const h0 = h; if (h < 1) continue;
      const bw = biome(x, z, h0); let f = forest(x, z, h0, bw); if (q > f * .82 + .035) continue;
      h = height(x, z, 2); if (HI.city < 24 || HI.road < 3.6 || h < 1.1) continue; const sl = Math.abs(height(x + 2, z, 2) - h) + Math.abs(height(x, z + 2, 2) - h); height(x, z, 2); if (hs.some(o => Math.abs(o.x - x) < 11 && Math.abs(o.z - z) < 11)) continue; if (rp.some(r => { const dx = x - r.x, dz = z - r.z, al = dx * r.fx + dz * r.fz, ac = Math.abs(dx * -r.fz + dz * r.fx); return al > -76 && al < 195 && ac < 6 + Math.max(0, al) * .075; })) continue;
      let acc = 0, bi = 0; const t = q2; for (; bi < 4; bi++) { acc += bw[bi]; if (t < acc) break; }
      if (sl > 3.6) { if (q3 < .2) put(x, h - .3, z, .8 + q3 * 9, 8, LEAF.rock); continue; }
      const lone = q > f * .82; if (lone && q3 < .28) { put(x, h - .25, z, .5 + q3 * 4, 8, LEAF.rock); continue; } const und = q3 < .16;
      const sz = .78 + r() * .5;
      if (und) { put(x, h, z, .8 + r() * .9, 6, bi === 2 ? LEAF.fall : bi === 3 ? LEAF.olive : LEAF.green); continue; }
      if (bi === 0) { if (q3 < .72) put(x, h, z, sz * 1.05, 2, LEAF.green); else if (q3 < .9) put(x, h, z, sz, 3, LEAF.green); else put(x, h, z, sz, 0, LEAF.pine); }
      else if (bi === 1) { if (q3 < .78) put(x, h, z, sz * 1.1, 0, LEAF.pine); else if (q3 < .95) put(x, h, z, sz, 1, LEAF.pine); else put(x, h, z, sz, 3, LEAF.yell); }
      else if (bi === 2) { if (q3 < .66) put(x, h, z, sz, 2, LEAF.fall); else if (q3 < .86) put(x, h, z, sz, 3, LEAF.yell); else put(x, h, z, sz, 0, LEAF.pine); }
      else if (bi === 3) { if (q3 < .42) put(x, h, z, sz, 4, LEAF.pine); else if (q3 < .75) put(x, h, z, sz, 7, LEAF.olive); else put(x, h, z, sz * .7, 2, LEAF.olive); }
      else { if (q3 < .55) put(x, h, z, sz, 5, LEAF.trop); else put(x, h, z, sz * 1.1, 2, LEAF.trop); }
    }
    return { A: Float32Array.from(A), B: Float32Array.from(B) };
  }
  function genGrass(ox, oz, size, count) {
    const r = rng(ihash(Math.round(ox / size), Math.round(oz / size), 70)), A = new Float32Array(count * 4), B = new Float32Array(count * 4), s0 = r(), s1 = r(); let n = 0;
    const rp = ramps(ox + size / 2, oz + size / 2), hs = housesNear(ox + size / 2, oz + size / 2, size / 2 + 8), cx = ox + size / 2, cz = oz + size / 2, hc = nat(cx, cz), bw = Float64Array.from(biome(cx, cz, hc)); const g = [0, 0, 0], g2 = [0, 0, 0]; let fl = 0; for (let q = 0; q < 5; q++) { for (let k = 0; k < 3; k++) { g[k] += bw[q] * GRASS[q][k]; g2[k] += bw[q] * GRASS2[q][k]; } } fl = bw[0] * .9 + bw[1] * .8 + bw[4] * .4 + bw[3] * .25 + bw[2] * .15;
    if (hc < -6) return { A: A.subarray(0, 0), B: B.subarray(0, 0) };
    for (let i = 0; i < count; i++) {
      const x = ox + (i * .7548776662 + s0) % 1 * size, z = oz + (i * .5698402910 + s1) % 1 * size, q = r(), q2 = r(), q3 = r(); const h = height(x, z, 2); if (h < 1.7 || h > 250 || HI.city < 14 || HI.road < .75) continue; if (rp.length && rp.some(q => { const dx = x - q.x, dz = z - q.z, al = dx * q.fx + dz * q.fz, ac = Math.abs(dx * -q.fz + dz * q.fx); return al > -.6 && al < q.L + .6 && ac < q.w + .3 || al > -72 && al < 0 && ac < .8 + .5 * pn(x * .3, z * .3); })) continue; if (hs.length && hs.some(o => Math.hypot(o.x - x, o.z - z) < 7)) continue;
      const pt = pn(x * .045, z * .045), v = clamp(pn(x * .012, z * .012) * .7 + pn(x * .0034 + 4, z * .0034) * .8 + .42, 0, 1); if (pt < -.55 && q < .4) continue; const edgeR = HI.road < 3 ? .62 : 1;
      const patch = pn(x * .03 + 70, z * .03 - 20), tall = pn(x * .021 - 31, z * .021 + 55), ty = patch > .16 && q3 < fl * .32 ? 2 : tall > .30 && HI.road > 2.2 && q3 < .30 ? 1 : q3 > .90 ? 3 : 0, s = (.36 + q2 * q2 * .34 + Math.max(0, pt) * .40) * edgeR * (ty === 1 ? 1.25 : ty === 2 ? .95 : 1);
      A[n * 4] = x; A[n * 4 + 1] = h - .035; A[n * 4 + 2] = z; A[n * 4 + 3] = s; const w = .72 + q * .28; B[n * 4] = lerp(g[0], g2[0], v) * w; B[n * 4 + 1] = lerp(g[1], g2[1], v) * w; B[n * 4 + 2] = lerp(g[2], g2[2], v) * w; B[n * 4 + 3] = ty + q2 * .95; n++;
    }
    return { A: A.slice(0, n * 4), B: B.slice(0, n * 4) };
  }

  /* buildings */
  function Geo() { this.p = []; this.n = []; this.u = []; this.c = []; this.d = []; this.i = []; }
  Geo.prototype = {
    q(a, b, c, d, u0, v0, u1, v1, col, dat) { const s = this.p.length / 3, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l); this.p.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) { this.n.push(...n); this.c.push(...col); this.d.push(...dat); } this.u.push(u0, v0, u1, v0, u1, v1, u0, v1); this.i.push(s, s + 1, s + 2, s, s + 2, s + 3); },
    /* box around a plan frame: origin, unit axis (ax,az), half sizes */
    fr(cx, cz, ang) { const c = Math.cos(ang), s = Math.sin(ang); return (x, y, z) => [cx + x * c - z * s, y, cz + x * s + z * c]; },
    walls(T, hw, hd, y0, y1, col, sty, seed, vb) { const P = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], v0 = y0 - (vb === undefined ? y0 : vb); for (let k = 0; k < 4; k++) { const A = P[(k + 1) % 4], B = P[k], w = Math.hypot(A[0] - B[0], A[1] - B[1]); this.q(T(A[0], y0, A[1]), T(B[0], y0, B[1]), T(B[0], y1, B[1]), T(A[0], y1, A[1]), 0, v0, w, v0 + y1 - y0, col, [sty, seed, y1 - y0, w]); } },
    top(T, hw, hd, y, col, sty) { this.q(T(-hw, y, hd), T(hw, y, hd), T(hw, y, -hd), T(-hw, y, -hd), 0, 0, 2 * hw, 2 * hd, col, [sty, 0, 1, 1]); },
    box(T, hw, hd, y0, y1, col) { this.walls(T, hw, hd, y0, y1, col, 4, 0); this.top(T, hw, hd, y1, col, 4); },
    gable(T, hw, hd, y, rise, over, col, wcol) { const w = hw + over, d = hd + over, sl = Math.hypot(d, rise), e = -over * rise / d * .9; this.q(T(-w, y + e, d), T(w, y + e, d), T(w, y + rise, 0), T(-w, y + rise, 0), 0, 0, 2 * w, sl, col, [3, 0, 1, 1]); this.q(T(w, y + e, -d), T(-w, y + e, -d), T(-w, y + rise, 0), T(w, y + rise, 0), 0, 0, 2 * w, sl, col, [3, 0, 1, 1]); const g = rise * hd / d; this.q(T(-hw, y, -hd), T(-hw, y, hd), T(-hw, y + g, .01), T(-hw, y + g, -.01), 0, 0, 1, 1, wcol, [4, 0, 1, 1]); this.q(T(hw, y, hd), T(hw, y, -hd), T(hw, y + g, -.01), T(hw, y + g, .01), 0, 0, 1, 1, wcol, [4, 0, 1, 1]); const f = [col[0] * .5, col[1] * .5, col[2] * .5]; this.q(T(-w, y + e, -d), T(w, y + e, -d), T(w, y + rise, 0), T(-w, y + rise, 0), 0, 0, 1, 1, f, [4, 0, 1, 1]); this.q(T(w, y + e, d), T(-w, y + e, d), T(-w, y + rise, 0), T(w, y + rise, 0), 0, 0, 1, 1, f, [4, 0, 1, 1]); },
    out() { return { p: Float32Array.from(this.p), n: Float32Array.from(this.n), u: Float32Array.from(this.u), c: Float32Array.from(this.c), d: Float32Array.from(this.d), i: Uint32Array.from(this.i) }; }
  };
  const BRICK = [0x8f6352, 0x835848, 0xa98d6e, 0xa0805f, 0x755248, 0xb39c7c].map(lin), PLAS = [0xe8dfcc, 0xd9cdb4, 0xe6d2b8, 0xcfd3cc, 0xe9e4da, 0xd8b99a, 0xc7d0cf].map(lin), ROOF = [0x54504e, 0x6a5248, 0x8a4a38, 0x4a4f55].map(lin), TILE = [0xa5553a, 0xb0603f, 0x8e4a36, 0x5a5552].map(lin), WHITE = lin(0xe9e5da), DARK = lin(0x3a3a3c), CONC = lin(0x9a9790);
  function genHamlet(i, j) {
    const L = hamlet(i, j); if (!L.length) return null; const n = node(i, j), G = new Geo();
    L.forEach(h => {
      const T = G.fr(h.x - n.x, h.z - n.z, h.rot), r = rng(h.seed * 1e9), b = natTone(h), hh = h.f * 2.9 + .5, wall = h.st < .55 ? PLAS[r() * PLAS.length | 0] : BRICK[r() * BRICK.length | 0], roof = TILE[r() * TILE.length | 0], hw = h.w / 2, hd = h.d / 2, y = h.y - n.y;
      G.walls(T, hw + .15, hd + .15, y - 4, y + .35, CONC, 4, 0); G.walls(T, hw, hd, y + .3, y + hh, wall, h.st < .55 ? 1 : 0, h.seed, y + .3); G.gable(T, hw, hd, y + hh, hd * (.72 + b * .4), .55, roof, wall);
      const cx = hw * .55, C2 = (x, yy, z) => T(x + cx, yy, z); G.box(C2, .38, .38, y + hh, y + hh + hd * .8 + 1.1, BRICK[1]);
      if (r() < .5) { const s = r() < .5 ? 1 : -1, P2 = (x, yy, z) => T(x + s * (hw + 1.8), yy, z + .4); G.walls(P2, 1.8, hd * .7, y - 3, y + 2.5, wall, 4, 0); G.gable(P2, 1.8, hd * .7, y + 2.5, 1.5, .3, roof, wall); }
    });
    return { geo: G.out(), x: n.x, y: n.y, z: n.z };
  }
  function natTone(h) { return h.seed * 7 % 1; }
  function genCity(i, j) {
    const n = node(i, j), r = rng(ihash(i, j, 80)), groups = [], lamps = [], parked = [], trees = [], solids = [], big = n.city === 2;
    for (let gx = 0; gx < 3; gx++) for (let gz = 0; gz < 3; gz++) {
      const G = new Geo();
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        const bi = gx * 2 + a - 3, bj = gz * 2 + b - 3, cx = (bi + .5) * BLK, cz = (bj + .5) * BLK, e = (BLK - STW) / 2, dist = Math.max(Math.abs(bi + .5), Math.abs(bj + .5)), T0 = G.fr(cx, cz, 0);
        G.walls(T0, e, e, -.3, .14, CONC, 4, 0); G.top(T0, e, e, .14, CONC, 6);
        const park = r() < .1 && dist > 1, line = e - 3.6;
        for (let k = 0; k < 4; k++) { const ang = k * Math.PI / 2, F = G.fr(cx, cz, ang); for (let q = -1; q <= 1; q++) { const p = F(q * 26 + 4, 0, -e + .7); lamps.push(p[0], p[2], ang); if (q < 1 || park) { const t = F(q * 26 + 17, 0, -e + 1.1); if (dist < 3) trees.push(t[0], t[2]); } } for (let q = -2; q <= 2; q++) if (r() < .55) { const t = F(q * 11 + 2 * r(), 0, -e - 1.35); parked.push(t[0], t[2], ang + (r() < .5 ? Math.PI : 0)); } }
        if (park) { G.top(T0, line, line, .17, lin(0x6c8a3c), 7); for (let q = 0; q < 16; q++) trees.push(cx + (r() - .5) * 52, cz + (r() - .5) * 52); continue; }
        if (big && dist < 1.6 && r() < .72 || (big && r() < .16)) {
          const w = 13 + r() * 9, d = 13 + r() * 9, h = 34 + r() * r() * 88 * (dist < 1 ? 1.2 : .8), gl = [0x6f8fa3, 0x8197a0, 0x5d7486, 0x93a3a6].map(lin)[r() * 4 | 0], ph = 7.5, st = r() < .65 ? 2 : 1, sd = r();
          G.walls(T0, line - 2, line - 2, .1, ph, PLAS[r() * 5 | 0], 11, r()); G.top(T0, line - 2, line - 2, ph, CONC, 4); G.box(T0, line - 1.8, line - 1.8, ph - .5, ph + .5, WHITE);
          G.walls(T0, w, d, ph, h, st === 2 ? gl : PLAS[r() * 7 | 0], st, sd, .5); G.top(T0, w, d, h, DARK, 4); G.box(T0, w * .5, d * .5, h, h + 4, CONC); if (h > 70) { G.walls(T0, w * .72, d * .72, h, h + 14, gl, st, sd); G.top(T0, w * .72, d * .72, h + 14, DARK, 4); G.box(T0, .2, .2, h + 14, h + 30, DARK); }
          solids.push(cx, cz, line - 2, line - 2, 0); continue;
        }
        solids.push(cx, cz, line, line, 0);
        for (let k = 0; k < 4; k++) {
          const ang = k * Math.PI / 2, F = G.fr(cx, cz, ang); let x = -line; const row = r() < .6, rf = 3 + (r() * 3 | 0), rc = BRICK[r() * BRICK.length | 0], shop = dist < 2 || r() < .3;
          while (x < line - 13.5) {
            let w = row ? 6.6 : 8 + r() * 6; if (line - 13.5 - x - w < 6) w = line - 13.5 - x; const f = row ? rf : 2 + (r() * 4 | 0) + (big ? 1 : 0), d = 12, xm = x + w / 2, sd = r(), h = f * 3.3 + 1, brick = row ? true : r() < .5, col = row ? rc : brick ? BRICK[r() * BRICK.length | 0] : PLAS[r() * PLAS.length | 0];
            const q = F(xm, 0, -line + d / 2), T = G.fr(q[0], q[2], ang); const st = (brick ? 0 : 1) + (shop ? 10 : 0);
            G.walls(T, w / 2, d / 2, .1, h, col, st, sd, .1); G.box((a, b, c) => T(a, b, c - .1), w / 2 + .06, d / 2 + .06, h - .28, h + .12, WHITE); if (shop) { G.box((a, b, c) => T(a, b, c - .16), w / 2, d / 2, 3.42, 3.62, WHITE); }
            if (row || r() < .5) { const rc2 = ROOF[r() * ROOF.length | 0]; G.gable(T, w / 2, d / 2, h + .1, 3.2, .12, rc2, col); const T2 = (a, b, c) => T(a + w / 2 - .5, b, c - 1.4); G.box(T2, .42, 1.0, h, h + 4.3, BRICK[2]); for (let p = -1; p < 2; p++) G.box((a, b, c) => T2(a, b, c + p * .6), .13, .13, h + 4.3, h + 4.8, TILE[0]); }
            else { G.top(T, w / 2, d / 2, h, DARK, 4); G.walls(T, w / 2, d / 2, h, h + .9, col, 4, 0); G.box((a, b, c) => T(a, b, c + 1), 1.4, 1.2, h, h + 2.2, CONC); }
            x += w;
          }
        }
      }
      groups.push(G.out());
    }
    return { groups, lamps, parked, trees, solids };
  }
  return { CELL, HALF, BLK, STW, STEP, seed, pn, fbm, hash, ihash, rng, nat, natCity, forest, height, HI, surface, biome, node, edge, edges, planEdge, adopt, known, roadNear, cityAt, ramps, rampOf, rampAt, rampY, hamlet, housesNear, genChunk, genVeg, genGrass, genHamlet, genCity, name, sstep, lerp, clamp, LEAF, N };
}
