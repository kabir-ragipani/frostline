// The game on a phone: thumbs, tilting, and how fine a picture the phone can draw. Nothing here runs on a computer with a mouse.
//  - right half of the screen: held down she speeds up, a swipe up is a jump (kept down on the sky road: a sky leap)
//  - Hold the left-side button to slide through corners.
//  - left and right: the phone is tilted. where there is no tilt to be had there are two arrows
import { clamp, abs, sign, min, max, sin, cos, exp, D2R } from './graphics-utils.js?v=20270101.15';
const $ = id => document.getElementById(id), make = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const DEAD = 1.2, FULL = 16, SWIPE = 34;   // degrees that count as straight, degrees for all the way over, points a thumb must travel for a jump

// ---------- how fine the picture is, from the best to the plainest. d: dots per point of the screen. ms: smoothing of edges. mir: size of the reflections. nth: a new reflection every so many pictures. fine: how carefully hair and cloth are reckoned. grass: how much of it
// CLARITY FLOOR (Kabir, hard rule): d never drops below 1.75, the desktop render cap.
// Adaptive steps only trim reflections/grass/cloth care, never picture sharpness.
export const LEVELS = [
  { d: 2, ms: 4, mir: .50, nth: 1, fine: .8, grass: 1 }, { d: 1.95, ms: 4, mir: .45, nth: 1, fine: .8, grass: .9 }, { d: 1.9, ms: 4, mir: .42, nth: 1, fine: .7, grass: .75 },
  { d: 1.85, ms: 4, mir: .38, nth: 1, fine: .4, grass: .6 }, { d: 1.8, ms: 4, mir: .38, nth: 2, fine: .4, grass: .45 }, { d: 1.75, ms: 4, mir: .36, nth: 2, fine: .4, grass: .3 }];
const MOST = 2.3e6;                        // dots in one picture, however big the screen (a tablet)

export class Phone {
  // o: store, key (what is held down), jump(), size() (draw at another size), mode(), pop(), paused()
  constructor(o) {
    this.o = o; this.at = null; this.zero = null; this.samples = []; this.calSince = 0; this.angle = null; this.steer = 0; this.hold = false; this.seen = 0; this.asked = false; this.sensorSeen = false; this.fallback = false; this.dragSteer = 0; this.dragId = null; this.dragX0 = 0; this.ways = 'tilt'; this.arrow = 0;   // Kabir: phone steering is tilt only, no arrow buttons
    this.fingers = new Map();
    const was = o.store.get('fine34'); this.level = Number.isInteger(was) ? clamp(was, 0, LEVELS.length - 1) : 0;   // full clarity first; old 'fine' levels (down to 1.1x) are ignored this.fresh();
    this.build(); this.listen(); this.show();
  }
  // ---------- the screen
  build() {
    const zone = this.zone = make('div', ''), box = this.box = make('div', ''); zone.id = 'touch'; box.id = 'thumbs';
    box.innerHTML = '<div class="l"><button id="Gamox" type="button" aria-label="Slide, hold"><svg class="ic" aria-hidden="true"><use href="#i-slide"></use></svg><span>Slide</span></button></div><div id="gas" aria-hidden="true"><svg class="ic" aria-hidden="true"><use href="#i-tuck"></use></svg><b>Speed</b><span>Hold</span><i></i></div>';
    $('c').after(zone); document.body.append(box); this.Gamox = $('Gamox'); this.gas = $('gas');
    // how it is ridden: shown once, before the first ride
    const how = this.how = make('section', 'off', '<div><h2>How to ride</h2><ul><li class="tilt"><i></i><b>Tilt</b><span>Turn to steer</span></li><li class="push"><i></i><b>Hold right</b><span>Speed up</span></li><li class="up"><i></i><b>Swipe up</b><span>Jump</span></li><li class="slide"><i></i><b>Hold left</b><span>Slide</span></li></ul><button class="main" type="button"><svg class="ic" aria-hidden="true"><use href="#i-play"></use></svg><span>Let’s ride</span></button></div>'); how.id = 'how'; how.setAttribute('aria-label', 'How to ride'); document.body.append(how);
    this.knobs = [document.querySelector('#title .row'), document.querySelector('#hold .row')].filter(Boolean).map(row => { const b = make('button', 'plain steerb'); b.type = 'button'; b.onclick = async () => { await this.ask(true); this.level0(); const ok = await this.probe(1400); if (ok) { this.fallback = false; this.o.pop('Hold phone straight', 'Tilt left or right to steer.', 'near'); } else { this.fallback = true; this.o.pop('Tilt blocked here', 'Drag your thumb left or right anywhere to steer.', 'warn'); } }; row.append(b); return b; });
  }
  turn() { this.ways = 'tilt'; this.arrow = 0; this.level0(); this.show(); }
  // arrows are there when they are wanted, and when the phone does not say how it is held
  get arrows() { return false; }   // tilt only: never show arrow steering
  show() { document.body.dataset.steer = this.arrows ? 'arrows' : 'tilt'; for (const b of this.knobs) { b.textContent = 'Tilt'; b.setAttribute('aria-label', 'Steering: tilt. Tap to recalibrate.'); } }
  // before the first ride: how it is done, and then the question whether the phone may tell how it is held. true: go on at once
  first(go, must) {
    if (this.asked) return true;
    const next = async () => {
      this.how.classList.add('off'); await this.ask();
      // Sensors are checked BEFORE the ride starts. Inside some hosts (RUN catalog iframe)
      // deviceorientation/devicemotion never arrive: Permissions-Policy only delegates
      // accelerometer/gyroscope to a cross-origin frame when the parent allows it.
      if (await this.probe(1300)) { this.fallback = false; go(); return; }
      this.fallback = true;
      const h = this.how; h.querySelector('h2').textContent = 'Tilt is blocked here';
      h.querySelector('ul').innerHTML = '<li class="tilt"><i></i><b>Drag thumb</b><span>Left or right, anywhere, to steer</span></li><li class="push"><i></i><b>Hold right</b><span>Speed up</span></li><li class="up"><i></i><b>Swipe up</b><span>Jump</span></li><li class="slide"><i></i><b>Hold left</b><span>Slide</span></li>';
      h.querySelector('button span').textContent = 'Drag to steer — let’s ride';
      h.classList.remove('off'); h.querySelector('button').onclick = () => { h.classList.add('off'); go(); };
    };
    if (this.o.store.get('how') && !must) { next(); return false; }
    this.how.classList.remove('off'); this.how.querySelector('button').onclick = () => { this.o.store.set('how', 1); next(); }; return false;
  }
  // true when a real (non-null) orientation/motion reading arrives within ms
  probe(ms) {
    if (this.sensorSeen && performance.now() - this.seen < 4000) return Promise.resolve(true);
    return new Promise(res => { const t0 = performance.now(), iv = setInterval(() => { if (this.sensorSeen && this.seen >= t0 - 4000) { clearInterval(iv); res(true); } else if (performance.now() - t0 > ms) { clearInterval(iv); res(false); } }, 60); });
  }
  // somebody who came by a link is in the lobby without having tapped anything
  meet() { this.first(() => { }, !!window.DeviceOrientationEvent?.requestPermission); }
  // Safari only tells after a question that has to follow a tap
  async ask(again) {
    if (this.asked && !again) return; this.asked = true; const D = window.DeviceOrientationEvent; let ok = !!D; try { if (D?.requestPermission) ok = await D.requestPermission() === 'granted'; } catch (e) { ok = false; }
    if (!ok) { this.dumb = true; this.show(); } else { this.dumb = false; this.show(); this.since = performance.now(); } this.wide();
  }
  // Android: the whole screen, and it does not turn round while it is tilted
  wide() { if (!/Android/.test(navigator.userAgent) || document.fullscreenElement) return; const e = document.documentElement; try { (e.requestFullscreen?.({ navigationUI: 'hide' }) || Promise.reject()).then(() => screen.orientation?.lock?.(screen.orientation.type)).catch(() => { }); } catch (_) { } }
  // ---------- tilting
  listen() {
    const ori = e => { if (e.beta === null || e.gamma === null || e.beta === undefined || e.gamma === undefined) return; const b = e.beta * D2R, g = e.gamma * D2R; this.held(-cos(b) * sin(g), sin(b)); }; addEventListener('deviceorientation', ori); addEventListener('deviceorientationabsolute', ori);
    // phones without a gyroscope only know which way is down
    addEventListener('devicemotion', e => { const a = e.accelerationIncludingGravity; if (this.gyro || !a || a.x === null || a.y === null) return; const l = Math.hypot(a.x, a.y, a.z) || 1; this.held(a.x / l, a.y / l, true); });
    const re = () => this.level0(); addEventListener('orientationchange', re); screen.orientation?.addEventListener?.('change', re);
    const z = this.zone, down = (e, side) => { if (e.pointerType === 'mouse' && e.button) return; e.preventDefault(); this.fingers.set(e.pointerId, { side, y: e.clientY, up: false, been: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] }); if (this.fallback && this.dragId === null) { this.dragId = e.pointerId; this.dragX0 = e.clientX; } this.press(); };
    const move = e => {
      const f = this.fingers.get(e.pointerId); if (!f) return; for (const q of e.getCoalescedEvents?.() || []) this.swipe(f, q); this.swipe(f, e);
      if (this.fallback && e.pointerId === this.dragId) { const dx = e.clientX - this.dragX0; this.dragSteer = clamp((Math.abs(dx) - 8) / 85) * sign(dx); }
    }, up = e => { const f = this.fingers.get(e.pointerId); if (!f) return; if (e.type === 'pointerup') this.swipe(f, e); this.fingers.delete(e.pointerId); if (e.pointerId === this.dragId) { this.dragId = null; this.dragSteer = 0; } this.press(); };
    z.addEventListener('pointerdown', e => down(e, e.clientX > innerWidth / 2 ? 'r' : 'l')); this.Gamox.addEventListener('pointerdown', e => down(e, 'l'));
    for (const t of [z, this.Gamox]) t.addEventListener('contextmenu', e => e.preventDefault()); addEventListener('pointermove', move); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, up);
    // the page itself never moves, and two fingers never make it bigger
    document.addEventListener('touchmove', e => { if (document.body.classList.contains('ride')) e.preventDefault(); }, { passive: false }); for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, e => e.preventDefault());
    addEventListener('blur', () => this.loose()); document.addEventListener('visibilitychange', () => this.loose());
  }
  // x, y: how much of 'up' lies along the short and the long side of the phone
  held(x, y, plain) {
    this.sensorSeen = true; if (this.fallback) { this.fallback = false; this.dragSteer = 0; }   // tilt arrived late: it takes over, drag switches off
    if (!plain) this.gyro = true; const turn = screen.orientation?.angle ?? window.orientation ?? 0, a = turn * D2R, side = x * cos(a) - y * sin(a), deg = -Math.asin(clamp(side, -1, 1)) / D2R, now = performance.now(), dt = min(.1, (now - this.seen) / 1000); this.seen = now;
    if (this.angle !== null && turn !== this.angle) this.level0(); this.angle = turn;
    this.at = this.at === null ? deg : this.at + (deg - this.at) * (1 - exp(-(plain ? 14 : 34) * dt));
    if (this.zero === null) {
      if (!this.calSince) this.calSince = now;
      const s = this.samples; s.push({ deg, t: now }); while (s.length && s[0].t < now - 600) s.shift();
      const still = s.length >= 5 && now - s[0].t >= 280 && max(...s.map(p => p.deg)) - min(...s.map(p => p.deg)) <= 2.5;
      if (still || (now - this.calSince > 1600 && s.length >= 5)) { const sorted = s.map(p => p.deg).sort((p, q) => p - q); this.zero = sorted[sorted.length >> 1]; this.at = this.zero; this.samples = []; this.calSince = 0; }
    }
    if (this.dumb && this.ways === 'tilt') { this.dumb = false; this.show(); }
  }
  // straight on is learned from a short run of steady readings, never from one stale reading taken while the phone is still turning
  level0() { this.zero = null; this.samples = []; this.calSince = 0; this.steer = 0; }
  // ---------- thumbs
  swipe(f, e) {
    // where the thumb has been in the last moment. it rests without a word, so a place counts until the next one is told: a flick may be told in a single step
    const h = f.been, y = e.clientY, t = e.timeStamp; h.push({ x: e.clientX, y, t }); while (h.length > 2 && h[1].t < t - 400) h.shift();
    if (f.up) { if (y > f.y + 10) { f.up = false; h.splice(0, h.length - 1); } else { f.y = min(f.y, y); return; } }
    let low = h[0]; for (const p of h) if (p.y >= low.y) low = p; const d = low.y - y; if (d > SWIPE && d > abs(e.clientX - low.x) * .8) { f.up = true; f.y = y; if (f.side === 'l') f.side = 'j'; this.o.jump(); this.press(); }
  }
  press() {
    const { key } = this.o; let l = false, r = false, h = false; for (const f of this.fingers.values()) { if (f.side === 'l') l = true; if (f.side === 'r') r = true; if (f.up) h = true; } key.s = l; key.t = r; this.hold = h; this.Gamox.classList.toggle('on', l); this.gas.classList.toggle('on', r); this.gas.classList.toggle('up', h);
  }
  loose() { this.fingers.clear(); this.arrow = 0; this.dragId = null; this.dragSteer = 0; this.press(); }
  // a ride begins, or goes on after a pause
  begin() { if (this.good >= 10 && this.level > (this.top || 0) && !this.calm) { this.good = 0; this.set(max(0, this.level - (this.level > 2 && !this.top ? 2 : 1))); }   // steady so far: a finer picture for this ride
    this.loose(); this.level0(); this.since = performance.now(); this.steer = 0; this.dumb = false; if (this.o.mode() === 'ride') this.o.pop(this.fallback ? 'Drag to steer' : 'Hold phone straight', this.fallback ? 'Drag your thumb left or right anywhere.' : 'Tilt left or right to steer.', 'near'); }
  // before each picture
  step(dt) {
    if (!this.fallback && this.asked && this.o.mode() === 'ride' && performance.now() - max(this.seen, this.since || 0) > 2500) { this.fallback = true; this.dumb = true; this.o.pop('Tilt blocked here', 'Drag your thumb left or right anywhere to steer.', 'warn'); }
    if (this.fallback) { this.steer = this.dragSteer; return this.steer; }
    let want = 0; { if (this.zero === null || this.at === null) want = 0; else { const d = this.at - this.zero, x = clamp((abs(d) - DEAD) / (FULL - DEAD)); want = sign(d) * Math.pow(x, 1.15); } } this.steer = want; if (abs(this.steer) < .004) this.steer = 0; return this.steer;
  }
  // ---------- the picture: as fine as it can be while it still runs smoothly
  get q() { return LEVELS[this.level]; }
  dots(w, h) { return min(this.q.d, max(window.devicePixelRatio || 1, 1), Math.sqrt(MOST / (w * h))); }
  fresh() { this.last50 = []; this.slow = 0; this.skip = 12; }
  set(l) { this.level = clamp(l, 0, LEVELS.length - 1); this.fresh(); this.o.size(); }
  // ms: how long after the last picture this one came
  watch(ms) {
    if (this.calm || ms > 250) { return; } if (this.skip > 0) { this.skip--; return; } (this.last50 ||= []).push(ms); if (this.last50.length < 50) return;
    // without its five worst pictures: a short stumble (something new being drawn, a message coming in) says nothing about the phone
    const L = this.last50.sort((a, b) => a - b), f = L.slice(0, 45).reduce((a, b) => a + b, 0) / 45, T = this.test; this.last50 = [];
    if (T) {   // it was made plainer: did that help? a phone that saves its battery draws thirty pictures a second, whatever they look like
      if (f < T.f * .93) { this.test = null; if (f <= 19) { this.keep(); return; } } else if (++T.n > 1) { this.test = null; this.calm = true; this.level = T.from; this.keep(); this.set(this.level); return; } }
    if (f <= 19) { this.good = f <= 17.4 ? (this.good || 0) + 1 : 0; this.slow = 0; this.keep(); return; } this.good = 0; if (f <= 30 && ++this.slow < 2) return; this.slow = 0;   // twice in a row, unless it is plain to see
    this.top = min(this.level + 1, LEVELS.length - 1); if (this.level >= LEVELS.length - 1) { this.keep(); return; }
    if (!this.test) this.test = { f, from: this.level, n: 0 }; this.set(this.level + (f > 30 ? 2 : 1));
  }
  keep() { if (this.kept !== this.level) this.o.store.set('fine34', this.kept = this.level); }
  // a screen that shows 120 pictures a second gets every second one: half the heat, and an even pace
  pass(t) { if (t - (this.drawn || 0) < 10.2) return false; this.drawn = t; return true; }
  // the time between two pictures, without the little stumbles of the clock
  even(dt) { this.owe = (this.owe || 0) + dt; const e = this.last_ = this.last_ ? this.last_ + (dt - this.last_) * .3 : dt; const go = clamp(e + (this.owe - e) * .15, 0, .05); this.owe = clamp(this.owe - go, -.02, .03); return go; }
}
