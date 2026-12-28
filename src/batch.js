/* ---------- Batches: many pieces of the world in one draw command ---------- */
/* Pieces that share a material live side by side in big buffers on the graphics chip. For each picture the pieces in view are
   picked here and sent as one list, so the processor has a few commands to prepare in place of hundreds. */
const bfr = new T3.Frustum(), bm4 = new T3.Matrix4(), bsp = new T3.Sphere(), bKey = new Float64Array(4096), bIt = new Array(4096);
const GLT = a => a instanceof Float32Array ? 5126 : a instanceof Uint8Array ? 5121 : a instanceof Int8Array ? 5120 : a instanceof Uint16Array ? 5123 : 5122;
/* shaders of batched materials must not look for three.js's own per-piece matrices */
function flat(m) { const f = m.onBeforeCompile, k = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { f.call(m, s, r); s.vertexShader = '#undef USE_BATCHING\n' + s.vertexShader; }; m.customProgramCacheKey = () => k + '|batch'; return m; }
const batchDepth = () => { const m = new T3.MeshDepthMaterial({ depthPacking: T3.RGBADepthPacking }); return flat(hook(m, 'bdepth')); };
const cut = (L, n) => { for (let k = 0; k < L.length; k++) if (L[k][1] >= n) { const o = L[k][0]; L[k][0] += n; L[k][1] -= n; if (!L[k][1]) L.splice(k, 1); return o; } return -1; };
const give = (L, o, n) => { let k = 0; while (k < L.length && L[k][0] < o) k++; L.splice(k, 0, [o, n]); if (k + 1 < L.length && L[k][0] + L[k][1] === L[k + 1][0]) { L[k][1] += L[k + 1][1]; L.splice(k + 1, 1); } if (k && L[k - 1][0] + L[k - 1][1] === L[k][0]) { L[k - 1][1] += L[k][1]; L.splice(k, 1); } };
class Batch {
  /* o: mat, at { name: [size, Array type, normalised] }, V and I = room per page, lim = widest spread of a page in metres, grid = fixed slots with one shared index */
  constructor(o) { Object.assign(this, { I: 0, lim: 3000, order: 0, cast: false, recv: true, mirror: false, sort: false, lines: false, home: true }, o); this.g = new T3.Group(); this.g.matrixWorldAutoUpdate = false; this.pages = []; Batch.all.push(this); if (this.cast) this.dm = batchDepth(); }
  buf(bytes, type, size, n, norm, data, index) { const gl = R3.getContext(), b = gl.createBuffer(); if (index) { /* a buffer keeps the kind of its first binding */ const v = gl.getParameter(gl.VERTEX_ARRAY_BINDING); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); gl.bindVertexArray(v); } gl.bindBuffer(gl.COPY_WRITE_BUFFER, b); gl.bufferData(gl.COPY_WRITE_BUFFER, data || bytes, data ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); const T = new type(1), a = new T3.GLBufferAttribute(b, GLT(T), size, T.BYTES_PER_ELEMENT, n); a.normalized = !!norm; return a; }
  put(a, off, arr) { const gl = R3.getContext(); gl.bindBuffer(gl.COPY_WRITE_BUFFER, a.buffer); gl.bufferSubData(gl.COPY_WRITE_BUFFER, off * arr.BYTES_PER_ELEMENT, arr); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); }
  page() {
    const g = new T3.BufferGeometry(), G = this.grid, V = this.V; for (const n in this.at) { const [s, T, k] = this.at[n]; g.setAttribute(n, this.buf(V * s * T.BYTES_PER_ELEMENT, T, s, V, k)); }
    if (G) { if (!this.gi) { const A = G.a.length, B = G.b.length, d = new Uint16Array((A + B) * G.slots); for (let s = 0; s < G.slots; s++) { for (let i = 0; i < A; i++) d[s * A + i] = G.a[i] + s * G.nv; for (let i = 0; i < B; i++) d[G.slots * A + s * B + i] = G.b[i] + s * G.nv; } this.gi = this.buf(0, Uint16Array, 1, d.length, false, d, 1); } g.setIndex(this.gi); } else if (this.I) g.setIndex(this.buf(this.I * 2, Uint16Array, 1, this.I, false, null, 1));
    g.boundingSphere = new T3.Sphere(new V3(), 1e6); const m = this.lines ? new T3.LineSegments(g, this.mat) : new T3.Mesh(g, this.mat), p = { m, items: [], fv: [[0, V]], fi: this.I ? [[0, this.I]] : null, x: 0, z: 0 };
    Object.assign(m, { isBatchedMesh: true, _multiDrawStarts: new Int32Array(64), _multiDrawCounts: new Int32Array(64), _multiDrawCount: 0, frustumCulled: false, matrixAutoUpdate: false, matrixWorldAutoUpdate: false, castShadow: this.cast, receiveShadow: this.recv, renderOrder: this.order, visible: false }); if (this.dm) m.customDepthMaterial = this.dm; if (this.mirror) m.layers.enable(1);
    if (this.cast) { m.onBeforeRender = (r, s, c) => this.pick(p, c, 0); m.onBeforeShadow = (r, o, c, sc) => this.pick(p, sc, 2); } this.g.add(m); this.pages.push(p); return p;
  }
  /* a: arrays by name, positions measured from (ox, 0, oz); returns a handle for remove() */
  add(a, ix, ox, oz, x, y, z, r, far) {
    const G = this.grid, nv = G ? G.nv : a.position ? a.position.length / 3 : a.iA.length / 4, ni = ix ? ix.length : 0; if (nv > this.V || ni > this.I && !G) { console.warn('piece too big for its batch', nv, ni); return null; }
    let p = null, v = -1, i = 0; for (const q of this.pages) { if (q.items.length && this.home && Math.max(Math.abs(q.x - x), Math.abs(q.z - z)) > this.lim) continue; v = cut(q.fv, nv); if (v < 0) continue; if (ni && !G) { i = cut(q.fi, ni); if (i < 0) { give(q.fv, v, nv); v = -1; continue; } } p = q; break; } if (!p) { p = this.page(); v = cut(p.fv, nv); if (ni && !G) i = cut(p.fi, ni); }
    if (!p.items.length && this.home) { p.x = Math.round(x); p.z = Math.round(z); p.m.position.set(p.x, 0, p.z); p.m.updateMatrix(); p.m.matrixWorld.copy(p.m.matrix); }
    if (this.home && a.position) { const P = a.position, dx = ox - p.x, dz = oz - p.z; for (let k = 0; k < P.length; k += 3) { P[k] += dx; P[k + 2] += dz; } }
    const A = p.m.geometry.attributes; for (const n in a) this.put(A[n], v * this.at[n][0], a[n]); const it = { b: this, p, v, nv, i, ni, s: 0, n: 0, s2: 0, n2: 0, x, y, z, r, far: far || 1e9, on: true };
    if (G) { const s = v / G.nv; it.s = s * G.a.length * 2; it.n = G.a.length; it.s2 = (G.slots * G.a.length + s * G.b.length) * 2; it.n2 = G.b.length; } else if (ni) { const d = Uint16Array.from(ix); if (v) for (let k = 0; k < ni; k++) d[k] += v; this.put(p.m.geometry.index, i, d); it.s = it.s2 = i * 2; it.n = it.n2 = ni; } else { it.s = it.s2 = v; it.n = it.n2 = nv; }
    p.items.push(it); p.m.visible = true; return it;
  }
  remove(it) { const p = it.p, k = p.items.indexOf(it); if (k < 0) return; p.items.splice(k, 1); give(p.fv, it.v, it.nv); if (it.ni && !this.grid) give(p.fi, it.i, it.ni); p.m.visible = p.items.length > 0; }
  /* called before each pass: pages with nothing in view are left out altogether */
  static see(c, mode) { for (const b of Batch.all) if (!b.cast && (b.mirror || !mode)) for (const p of b.pages) p.m.visible = p.items.length > 0 && b.pick(p, c, mode) > 0; }
  /* which pieces does this camera see? near ones first, so hidden ground is skipped early */
  pick(p, c, mode) {
    const m = p.m, L = p.items; bfr.setFromProjectionMatrix(bm4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); let n = 0; const S = this.sort && !mode, cx = cam.position.x, cz = cam.position.z;
    for (let k = 0; k < L.length; k++) { const q = L[k]; if (!q.on) continue; if (q.far < 1e8 && Math.hypot(q.x - cx, q.z - cz) > q.far * this.farK + q.r) continue; bsp.center.set(q.x, q.y, q.z); bsp.radius = q.r; if (!bfr.intersectsSphere(bsp)) continue; if (S) { const d = (q.x - cx) ** 2 + (q.z - cz) ** 2 - q.r * q.r; let j = n++; while (j && bKey[j - 1] > d) { bKey[j] = bKey[j - 1]; bIt[j] = bIt[j - 1]; j--; } bKey[j] = d; bIt[j] = q; } else bIt[n++] = q; }
    if (n > m._multiDrawStarts.length) { const z = Math.max(n, m._multiDrawStarts.length * 2); m._multiDrawStarts = new Int32Array(z); m._multiDrawCounts = new Int32Array(z); } const s = m._multiDrawStarts, t = m._multiDrawCounts; for (let k = 0; k < n; k++) { const q = bIt[k]; s[k] = mode === 1 ? q.s2 : q.s; t[k] = mode === 1 ? q.n2 : q.n; bIt[k] = null; } return m._multiDrawCount = n;
  }
  free() { Batch.all = Batch.all.filter(b => b !== this); for (const p of this.pages) { this.g.remove(p.m); p.m.geometry.dispose(); } this.pages = []; this.gi = null; }
}
Batch.prototype.farK = 1; Batch.all = [];
