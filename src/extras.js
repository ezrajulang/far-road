/* ---------- Phone extras and photo mode ---------- */
/* steering by turning the phone; it only offers itself once real tilt data has arrived */
const Tilt = {
  on: 0, ok: false, live: false, v: 0, ref: null, last: 0, sm: 0, up: null, ask: typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function',
  init() {
    if (!touch || typeof DeviceOrientationEvent === 'undefined') return; this.fn = e => this.read(e); addEventListener('deviceorientation', this.fn); /* iPhones stay silent until asked */ this.ask = this.ask && (/iP(hone|ad|od)/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); if (this.ask) this.show();
    const turn = () => { this.ref = null; this.wait = 6; }; if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', turn); addEventListener('orientationchange', turn);
  },
  show() { document.body.classList.add('cantilt'); this.sync(); },
  /* which way is up, in the phone's own axes, then how far the right edge of the picture hangs below level */
  read(e) {
    if (e.beta === null || e.gamma === null || e.beta === undefined) return; const r = Math.PI / 180, b = e.beta * r, g = e.gamma * r, u = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)]; if (!this.ok) { if (!e.beta && !e.gamma) return; this.ok = true; this.show(); if (this.want) { this.want = 0; this.set(1); } }
    const o = screen.orientation && screen.orientation.angle !== undefined ? screen.orientation.angle : +window.orientation || 0, A = o * r, side = u[0] * Math.cos(A) - u[1] * Math.sin(A), upr = u[0] * Math.sin(A) + u[1] * Math.cos(A); let a = -Math.asin(clamp(side, -1, 1)); if (upr < -.35) a = -a;
    this.sm = this.last ? lerp(this.sm, a, .55) : a; this.last = performance.now(); if (this.ref === null) { if (this.wait > 0) { this.wait--; return; } this.ref = clamp(this.sm, -.5, .5); } const full = 25 * r / (Opt.tiltS || 1), d = (this.sm - this.ref) / full, q = Math.max(0, Math.abs(d) - .05) / .95; this.v = Math.sign(d) * Math.pow(Math.min(1, q), 1.2);
  },
  value() { this.live = this.on && this.ok && performance.now() - this.last < 700; if (!this.live) return 0; return Ride.auto && Math.abs(this.v) < .6 ? 0 : this.v; },
  centre() { this.ref = null; this.wait = 0; },
  set(on) { this.on = on ? 1 : 0; Opt.tilt = this.on; this.centre(); this.sync(); keep(); document.body.classList.toggle('tilt', !!this.on); },
  async toggle() {
    if (this.on) { this.set(0); return; }
    if (this.ask && !this.ok) { let r = ''; try { r = await DeviceOrientationEvent.requestPermission(); } catch (e) { } if (r !== 'granted') { UI.toast('The phone did not allow tilt steering', 1, 5000); return; } this.want = 1; setTimeout(() => { if (!this.ok) { this.want = 0; UI.toast('This phone sends no tilt data', 1, 5000); document.body.classList.remove('cantilt'); } }, 1500); return; }
    this.set(1); UI.toast('Turn the phone like handlebars to steer', 1, 4000);
  },
  sync() { for (const i of ['tilt0', 'tilt1']) { const b = $(i); b.setAttribute('aria-pressed', !!this.on); b.textContent = 'Tilt steering: ' + (this.on ? 'on' : 'off'); } $('tiltS').value = Opt.tiltS || 1; }
};

/* short buzzes; phones without a motor, or a browser without the function, stay quiet */
const Buzz = {
  can: touch && typeof navigator.vibrate === 'function', t: 0, next: 0,
  go(p, gap) { if (!this.can || !Opt.buzz || document.hidden) return; const n = performance.now(); if (n < this.t) return; this.t = n + (gap || 60); try { navigator.vibrate(p); } catch (e) { } },
  crash(hit) { this.t = 0; const k = clamp(hit / 22, .3, 1); this.go([Math.round(60 + 110 * k), 50, Math.round(40 + 60 * k), 70, 30], 500); },
  land(q) { if (q > .12) this.go(Math.round(16 + 60 * Math.min(1, q)), 140); },
  ride(dt) { if (!this.can || Crash.on || Ride.air > .05) return; const r = Ride.off ? clamp(.35 + Ride.rough, 0, 1) : clamp(Ride.rough - .25, 0, 1); this.next -= dt; if (r > .08 && Ride.v > 5 && this.next < 0) { this.next = lerp(.34, .13, clamp(Ride.v / 32, 0, 1)) * (.7 + Math.random() * .7); this.go(Math.round(6 + 9 * r), 40); } }
};

/* full screen, on every device that has it */
const Full = {
  el: () => document.fullscreenElement || document.webkitFullscreenElement, home: () => navigator.standalone === true || matchMedia('(display-mode: fullscreen)').matches && !Full.el() || matchMedia('(display-mode: standalone)').matches,
  init() { const f = () => this.sync(); document.addEventListener('fullscreenchange', f); document.addEventListener('webkitfullscreenchange', f); $('full').onclick = $('full0').onclick = () => this.toggle(); if (this.home()) document.body.classList.add('homeapp'); this.sync(); },
  toggle() {
    const e = document.documentElement, on = this.el(), f = on ? document.exitFullscreen || document.webkitExitFullscreen : e.requestFullscreen || e.webkitRequestFullscreen, no = () => UI.toast('Full screen is not available here', 1); if (!f) { UI.toast('For full screen here: tap Share, then Add to Home Screen, and open Far Road from there', 1, 8000); return; }
    try { const p = f.call(on ? document : e, on ? undefined : { navigationUI: 'hide' }); p && p.catch && p.catch(no); } catch (x) { no(); }
  },
  sync() { const on = !!this.el(); for (const i of ['full', 'full0']) { $(i).textContent = on ? 'Leave full screen' : 'Full screen'; $(i).setAttribute('aria-pressed', on); } }
};

/* photo mode: the world stands still, the camera is free */
const Photo = {
  on: false, yaw: 0, el: .1, d: 4, fov: 45, c: new V3(), k: {}, n: 0, url: null,
  init() {
    const p = $('photo'), P = new Map(); let pd = 0, pm = null; $('bPhoto').onclick = () => this.open(); $('phClose').onclick = () => this.close(); $('phTake').onclick = () => this.take(); $('phLens').oninput = e => { this.fov = 100 - +e.target.value; }; $('phTime').oninput = e => { Opt.time = +e.target.value; Env.dirty = true; Sky.age = 99; Env.envT = 0; UI.rush = 1; UI.sync(); }; $('shBack').onclick = () => this.sheet(false); $('shShare').onclick = () => this.share(); /* inside Claude a plain download link does nothing: ask the viewer to save instead */ const use = window.claude && window.claude.use; if (use) { this.host = 1; Promise.resolve(use.call(window.claude, 'downloads')).then(d => { this.dl = d; }, () => { }); } $('shSave').addEventListener('click', e => { if (!this.host) return; e.preventDefault(); const no = () => UI.toast(touch ? 'Hold your finger on the picture to save it' : 'Right-click the picture to save it', 1, 5000); if (!this.dl) { no(); return; } this.dl.save({ filename: this.name, data: this.blob }).then(() => UI.toast('Picture saved', 1), x => { if (!x || x.code !== 'declined') no(); }); });
    const mid = () => { const a = [...P.values()]; return a.length < 2 ? null : [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1])]; };
    p.addEventListener('pointerdown', e => { if (e.target !== p) return; e.preventDefault(); P.set(e.pointerId, [e.clientX, e.clientY, e.button === 2 || e.shiftKey]); try { p.setPointerCapture(e.pointerId); } catch (x) { } pm = mid(); $('phHint').classList.add('gone'); });
    p.addEventListener('pointermove', e => { const q = P.get(e.pointerId); if (!q) return; const dx = e.clientX - q[0], dy = e.clientY - q[1]; q[0] = e.clientX; q[1] = e.clientY; if (P.size > 1) { const m = mid(); if (m && pm) { this.pan(m[0] - pm[0], m[1] - pm[1]); if (pm[2] > 10 && m[2] > 10) this.d = clamp(this.d * pm[2] / m[2], 1.1, 70); } pm = m; } else if (q[2]) this.pan(dx, dy); else { const k = 3.4 / Math.min(innerWidth, 1000) * clamp(this.fov / 50, .35, 1.2); this.yaw -= dx * k; this.el = clamp(this.el + dy * k, -.55, 1.45); } });
    const up = e => { P.delete(e.pointerId); pm = mid(); }; p.addEventListener('pointerup', up); p.addEventListener('pointercancel', up); p.addEventListener('contextmenu', e => e.preventDefault()); p.addEventListener('wheel', e => { e.preventDefault(); this.d = clamp(this.d * Math.exp(e.deltaY * .0012), 1.1, 70); }, { passive: false });
  },
  pan(dx, dy) { const k = this.d * Math.tan(this.fov * Math.PI / 360) * 2 / innerHeight, c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.c.x -= c * dx * k; this.c.z += s * dx * k; this.c.y += dy * k; const f = this.focus(), o = tmpB.copy(this.c).sub(f); if (o.length() > 45) this.c.copy(f).add(o.setLength(45)); },
  focus() { return Crash.on ? Crash.focus(tmpA) : tmpA.set(Ride.x, Ride.y + .82, Ride.z); },
  open() {
    if (this.on || !playing) return; if (UI.open) UI.panel(false); this.on = true; this.fp = Bike.pose && Cam.mode === 2; if (this.fp) Bike.setFP(false); this.c.copy(this.focus()); const v = tmpB.copy(cam.position).sub(this.c); this.d = this.fp ? 3.6 : clamp(v.length(), 2.2, 14); this.yaw = this.fp ? Ride.th + 2.5 : Math.atan2(v.x, v.z); this.el = this.fp ? .12 : clamp(Math.asin(clamp(v.y / Math.max(v.length(), .1), -1, 1)), -.3, 1.2); this.fov = clamp(cam.fov, 25, 70); $('phLens').value = 100 - this.fov; $('phTime').value = Opt.time; for (const k in In.k) In.k[k] = 0; In.tThr = In.tBrk = In.tSt = 0; this.k = {};
    $('phHint').textContent = touch ? 'Drag to look round. Pinch to move closer. Two fingers move the camera.' : 'Drag to look round, scroll to move closer, right button to move the camera.'; $('phHint').classList.remove('gone'); $('toast').classList.remove('on'); $('photo').hidden = false; document.body.classList.add('shoot'); if (Sound.ctx) Sound.ctx.suspend(); Bike.root.updateMatrixWorld(true);
  },
  close() { if (!this.on) return; this.sheet(false); this.on = false; $('photo').hidden = true; document.body.classList.remove('shoot'); if (this.fp) Bike.setFP(true); Cam.first = 1; Tilt.centre(); if (Sound.ctx) Sound.ctx.resume(); $('c').focus(); },
  key(e, dn) { if (dn && !e.repeat) { if (e.code === 'Escape' || e.code === 'KeyO') { $('sheet').hidden ? this.close() : this.sheet(false); return; } if ((e.code === 'Enter' || e.code === 'Space') && !(e.target.closest && e.target.closest('button,a'))) { e.preventDefault(); if ($('sheet').hidden) this.take(); return; } } this.k[e.code] = dn ? 1 : 0; },
  tick(dt) {
    const k = this.k, m = dt * Math.max(2, this.d) * 60 * innerHeight / 900; if (k.KeyW || k.ArrowUp) this.d = clamp(this.d * Math.exp(-dt * 1.4), 1.1, 70); if (k.KeyS || k.ArrowDown) this.d = clamp(this.d * Math.exp(dt * 1.4), 1.1, 70); if (k.KeyA || k.ArrowLeft) this.pan(m, 0); if (k.KeyD || k.ArrowRight) this.pan(-m, 0); if (k.KeyE) this.pan(0, m); if (k.KeyQ) this.pan(0, -m);
    const c = Math.cos(this.el), p = cam.position.set(this.c.x + Math.sin(this.yaw) * c * this.d, this.c.y + Math.sin(this.el) * this.d, this.c.z + Math.cos(this.yaw) * c * this.d), g = W.surface(p.x, p.z, tmpS).y; if (p.y < g + .16) p.y = g + .16; cam.up.set(0, 1, 0); cam.lookAt(this.c); if (Math.abs(cam.fov - this.fov) > .01 || cam.near !== .12) { cam.fov = this.fov; cam.near = .12; cam.updateProjectionMatrix(); }
    stream(3); Env.apply(); Env.weather(0); Sky.step(UI.rush ? 24 : 1, 0); Env.envT -= dt; if (Env.envT < 0) { Env.envT = 6; Env.env(); } if (UI.rush && Sky.col < 0) UI.rush = 0; Traffic.draw(Ride.x, Ride.z); Fade.v = damp(Fade.v, Fade.t, 3, dt);
  },
  /* draw once at a larger size, keep it as a JPEG */
  take() {
    if (this.busy) return; this.busy = true; const w0 = innerWidth, h0 = innerHeight, long = q.pr > 1.4 ? 3840 : q.pr > 1 ? 2560 : 1920, k = clamp(long / Math.max(w0, h0), 1, Math.max(2, (devicePixelRatio || 1) * 1.5)), a = Math.round(w0 * k / 2) * 2, b = Math.round(h0 * k / 2) * 2; const done = blob => { this.busy = false; if (!blob) { UI.toast('The picture could not be made', 1); return; } if (this.url) URL.revokeObjectURL(this.url); this.url = URL.createObjectURL(blob); const d = new Date(), z = n => String(n).padStart(2, '0'); this.name = `far-road-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.jpg`; this.blob = blob; $('shImg').src = this.url; $('shSave').href = this.url; $('shSave').download = this.name; let can = false; try { can = !!(navigator.canShare && navigator.canShare({ files: [new File([blob], this.name, { type: 'image/jpeg' })] })); } catch (e) { } $('shShare').hidden = !can; this.sheet(true); };
    try { resize(a, b); Fade.v = 1; render(true); R3.domElement.toBlob(done, 'image/jpeg', .93); } catch (e) { this.busy = false; UI.toast('The picture could not be made', 1); } resize(); render(true);
  },
  sheet(on) { $('sheet').hidden = !on; if (on) $('shSave').focus(); },
  async share() { try { await navigator.share({ files: [new File([this.blob], this.name, { type: 'image/jpeg' })], title: 'Far Road' }); } catch (e) { if (e && e.name !== 'AbortError') UI.toast('Sharing did not work. Use Save picture', 1, 4000); } }
};
Object.assign(window.game, { Tilt, Buzz, Photo, Full });
