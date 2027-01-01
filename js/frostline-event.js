// THE FROSTLINE — the Snow Surprise.
//
// Something wakes in the snow ahead. A seam of light draws itself along the road in long S-curves
// and waits. Carve onto it and it stays lit: it pulls the board forward, fills the flow meter and
// scores every metre. Leave it and it goes dark. Hold it to the end and it lifts off the snow,
// unfurls into a curtain of aurora, and throws you forward.
//
// "The line" is the promise the game has always made — Ride the line, find your flow — made real.
import { THREE, U, mat, clamp, mix, sst, sin, cos, abs, min, max, floor, exp, hex, rng } from './graphics-utils.js?v=20270101.15';

const TAU = Math.PI * 2;
const N = 96;                 // segments along the ribbon
const COLS = 5;               // columns across it
const HALF = 0.74;            // metres from the centre line that still count as riding it
const RIB_OFF = [-2.7, -1.35, 0, 1.35, 2.7];    // metres across the road, edge to crest
const RIB_UP = [0.03, 0.4, 1.1, 0.4, 0.03];     // how high each column rides: a soft ridge of light

const NAMES = [
  'The Silver Braid', 'The Moon Stitch', 'The Glide', 'The Long Carve', 'The Sun Thread', 'The Quiet River',
  'The Winter Vein', 'The Drift', 'The Fox Line', 'The Snow Swan', 'The Low Star', 'The Ribbon',
  'The White Wake', 'The Spoken Snow', 'The Loose Thread', 'The Frost Feather', 'The Long Echo', 'The Tide Line',
  'The Lantern Path', 'The Sleeper', 'The Glass Root', 'The Soft Thunder', 'The Paper Moon', 'The Dawn Seam',
];

const RANKS = [[0, 'Drifter'], [3000, 'Line Seeker'], [9000, 'Line Rider'], [20000, 'Flow Walker'], [42000, 'Frostbound']];

const dayKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

// today's line: one seed a day, so the line is the same for everybody and new every morning
export function today() {
  const key = dayKey(new Date());
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  const seed = h >>> 0;
  return { key, seed, name: NAMES[seed % NAMES.length] };
}

const num = v => Number.isFinite(v) ? v : 0;
export function loadProfile(store) {
  const t = today(), raw = store.get('fl');
  const day = raw && raw.day && raw.day.key === t.key ? raw.day : { key: t.key, best: 0, cov: 0 };
  return { last: raw && typeof raw.last === 'string' ? raw.last : '', streak: num(raw && raw.streak), total: num(raw && raw.total), runs: num(raw && raw.runs), best: num(raw && raw.best), bestCov: num(raw && raw.bestCov), day: { key: t.key, best: num(day.best), cov: num(day.cov) } };
}
export function record(store, r) {
  const t = today(), p = loadProfile(store), y = new Date(); y.setDate(y.getDate() - 1);
  p.runs++;
  if (r.held) {
    if (p.last !== t.key) { p.streak = p.last === dayKey(y) ? p.streak + 1 : 1; p.last = t.key; }
    p.total += r.score; p.best = max(p.best, r.score);
  }
  p.day.best = max(p.day.best, r.score); p.day.cov = max(p.day.cov, r.cov); p.bestCov = max(p.bestCov, r.cov);
  store.set('fl', p);
  return p;
}
export function rankOf(total) {
  let i = 0; for (let k = 0; k < RANKS.length; k++) if (total >= RANKS[k][0]) i = k;
  const next = RANKS[min(i + 1, RANKS.length - 1)];
  const from = RANKS[i][0], to = next[0];
  return { name: RANKS[i][1], next: i + 1 < RANKS.length ? next[1] : '', frac: i + 1 < RANKS.length ? clamp((total - from) / max(1, to - from)) : 1 };
}

// the ribbon is a low ridge of light, not a paint stripe: a bright crest with a wide soft halo,
// so it reads from a hundred metres away even at a grazing angle across the snow
const RIB_V = /* glsl */`
attribute vec2 aSt;uniform float uLift;varying vec2 vSt;
void main(){vSt=aSt;vec3 p=position;p.y+=uLift*(0.6+9.0*aSt.x*aSt.x);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`;
// every ramp is written as a clamp rather than a reversed smoothstep: a smoothstep whose edges
// run backwards is undefined in GLSL and returns nothing on some drivers
const RIB_F = /* glsl */`
precision highp float;varying vec2 vSt;uniform float uTime,uAlpha,uReveal,uLit,uLift;uniform vec3 uC1,uC2,uC3;
void main(){
 float shown=clamp((uReveal-vSt.x)/.05+1.,0.,1.);
 float ac=clamp(abs(vSt.y),0.,1.);
 float core=exp(-ac*ac*22.),soft=exp(-ac*ac*2.6);
 float sp=mix(1.3,5.0,uLit);
 float p1=.5+.5*sin(vSt.x*46.-uTime*sp);
 float p2=.5+.5*sin(vSt.x*17.-uTime*sp*.45+1.7);
 float energy=mix(.40,1.,uLit)*(1.-.92*uLift);
 vec3 col=mix(uC1,uC2,p1*p1);
 col=mix(col,uC3,clamp((core-.12)/.6,0.,1.));
 float a=clamp(core*1.1+soft*.34,0.,1.)*clamp(.62+.38*p2,0.,1.)*energy*uAlpha*shown;
 if(a<.004)discard;
 gl_FragColor=vec4(col,a);}`;

const CUR_V = /* glsl */`
attribute vec2 aSt;uniform float uH;varying vec2 vSt;
void main(){vSt=aSt;vec3 p=position;p.y+=aSt.y*uH*(.72+.28*sin(aSt.x*38.+1.));p.x+=aSt.y*.35*sin(aSt.x*23.+2.);p.z+=aSt.y*.35*cos(aSt.x*19.);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`;
const CUR_F = /* glsl */`
precision highp float;varying vec2 vSt;uniform float uTime,uAlpha,uLo,uHi;uniform vec3 uC1,uC2,uC3;
void main(){
 float w=clamp((vSt.x-uLo)/.06,0.,1.)*clamp((uHi-vSt.x)/.06,0.,1.);
 if(w<=0.)discard;
 float s1=sin(vSt.x*42.+sin(vSt.x*13.+uTime*1.1)*1.8+uTime*.6);
 float s2=sin(vSt.x*96.-uTime*1.7+sin(vSt.x*27.+uTime*.4)*1.4);
 float strands=clamp(.45+.55*s1,0.,1.)*(.55+.45*s2);
 float sway=vSt.y-(.36+.16*sin(vSt.x*30.+uTime*1.3));
 float band=exp(-sway*sway*8.);
 float up=clamp(1.-vSt.y,0.,1.);
 float a=(band*.78+up*up*.42)*(.24+.92*strands)*w*uAlpha;
 vec3 col=mix(uC1,uC2,clamp(band*1.25-.2,0.,1.));
 col=mix(col,uC3,clamp(strands*strands*band*1.5-.3,0.,1.));
 gl_FragColor=vec4(col,a);}`;

// the beacon: a column of light standing on the seam where the line begins, seen from any side
// (two crossed sheets, additive, so it reads as a beam instead of a card)
const PIL_V = /* glsl */`
attribute vec2 aU;varying vec2 vU;
void main(){vU=aU;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const PIL_F = /* glsl */`
precision highp float;varying vec2 vU;uniform float uTime,uAlpha;uniform vec3 uC1,uC2,uC3;
 void main(){
 float ax=abs(vU.x)*(.52+.95*vU.y);
 float core=exp(-ax*ax*16.),halo=exp(-ax*ax*3.2);
 float up=clamp(1.-vU.y,0.,1.);
 float fade=clamp(vU.y*16.,0.,1.)*clamp(up*up*1.25,0.,1.);
 float sh=clamp(.58+.42*sin(vU.y*22.-uTime*6.5),0.,1.);
 float a=(core*.8+halo*.16)*fade*uAlpha*(.6+.4*sh);
 vec3 col=mix(uC1,uC2,core);col=mix(col,uC3,core*core);
 gl_FragColor=vec4(col*(.6+.9*core),a);}`;

// the ring that runs out along the snow when the seam opens
const RING_V = /* glsl */`
attribute vec2 aSt;varying vec2 vSt;
void main(){vSt=aSt;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const RING_F = /* glsl */`
precision highp float;varying vec2 vSt;uniform float uAlpha,uTime;uniform vec3 uC1,uC3;
void main(){
 float b=exp(-(vSt.y-.55)*(vSt.y-.55)*18.);
 float n=clamp(.62+.38*sin(vSt.x*80.+uTime*3.),0.,1.);
 gl_FragColor=vec4(mix(uC1,uC3,b),b*n*uAlpha);}`;

const SPK_V = /* glsl */`
attribute float aSize;attribute vec3 aCol;uniform float uPx;varying vec3 vC;
void main(){vC=aCol;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=aSize*uPx/max(.6,-mv.z);gl_Position=projectionMatrix*mv;}`;
const SPK_F = /* glsl */`
precision highp float;varying vec3 vC;
void main(){float d=length(gl_PointCoord-.5);float a=1.-smoothstep(.03,.5,d);gl_FragColor=vec4(vC*a,a);}`;

// a handful of drifting lights: the line sheds them when it wakes, and throws them when it lifts
class Sparks {
  constructor(n = 460) {
    this.n = n; this.list = [];
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.siz = new Float32Array(n);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.px = { value: 900 };
    this.pts = new THREE.Points(g, mat({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: SPK_V, fragmentShader: SPK_F, uniforms: { uPx: this.px } }));
    this.pts.frustumCulled = false; this.pts.renderOrder = 72;
  }
  add(p) { if (this.list.length < this.n) this.list.push(p); }
  step(dt) {
    const L = this.list; let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; p.t += dt; if (p.t >= p.ttl) continue;
      const e = exp(-p.drag * dt); p.vx *= e; p.vy = p.vy * e + p.rise * dt; p.vz *= e;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      L[n++] = p;
    }
    L.length = n;
    for (let i = 0; i < n; i++) {
      const p = L[i], f = p.t / p.ttl, k = i * 3;
      this.pos[k] = p.x; this.pos[k + 1] = p.y; this.pos[k + 2] = p.z;
      const fade = f < .12 ? f / .12 : (1 - f) * (1 - f), s = p.s * (0.35 + 0.65 * fade) * (p.grow ? 1 + f * p.grow : 1);
      this.col[k] = p.r * fade; this.col[k + 1] = p.g * fade; this.col[k + 2] = p.b * fade;
      this.siz[i] = s;
    }
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aCol.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true;
  }
  clear() { this.list.length = 0; this.step(0); }
}

export class Frostline {
  constructor(store, seedFn) {
    this.store = store; this.seedFn = seedFn || (() => Math.random() * 2 ** 31 | 0);
    this.phase = 'off'; this.events = []; this.path = null; this.course = null;
    this.reveal = 0; this.lift = 0; this.open = 0; this.glowT = 0; this.boostT = 0; this.link = false; this.lost = 0;
    this.covered = 0; this.len = 1; this.s0 = 0; this.s1 = 0; this.score = 0; this.cov = 0; this.ends = []; this.n = 0; this.woke = 0;
    this.hud = { on: false, name: '', pct: 0, lit: false, hint: '', phase: 'off' };

    const o = {};
    this.o = o;

    // ---- the ribbon on the snow
    { const g = new THREE.BufferGeometry(); this.posR = new Float32Array(N * COLS * 3); const st = new Float32Array(N * COLS * 2), idx = [];
      for (let i = 0; i < N; i++) for (let j = 0; j < COLS; j++) { const k = i * COLS + j; st[k * 2] = i / (N - 1); st[k * 2 + 1] = (j / (COLS - 1)) * 2 - 1; }
      for (let i = 0; i < N - 1; i++) for (let j = 0; j < COLS - 1; j++) { const k = i * COLS + j; idx.push(k, k + 1, k + COLS, k + 1, k + COLS + 1, k + COLS); }
      g.setAttribute('position', this.attR = new THREE.BufferAttribute(this.posR, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aSt', new THREE.BufferAttribute(st, 2)); g.setIndex(idx);
      this.uR = { uAlpha: { value: 0 }, uReveal: { value: 0 }, uLit: { value: 0 }, uLift: { value: 0 }, uC1: { value: hex('#7fd8ff') }, uC2: { value: hex('#eaf8ff') }, uC3: { value: hex('#fff3d0') } };
      this.ribbon = new THREE.Mesh(g, mat({ transparent: true, depthWrite: false, vertexShader: RIB_V, fragmentShader: RIB_F, uniforms: this.uR }));
      this.ribbon.frustumCulled = false; this.ribbon.renderOrder = 66; }

    // ---- the curtain it becomes
    { const n = 96, g = new THREE.BufferGeometry(); this.posC = new Float32Array(n * 2 * 3); const st = new Float32Array(n * 2 * 2), idx = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const k = i * 2 + j; st[k * 2] = i / (n - 1); st[k * 2 + 1] = j; }
      for (let i = 0; i < n - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      g.setAttribute('position', this.attC = new THREE.BufferAttribute(this.posC, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aSt', new THREE.BufferAttribute(st, 2)); g.setIndex(idx); this.nC = n;
      this.uC = { uAlpha: { value: 0 }, uH: { value: 8 }, uReveal: { value: 1.02 }, uLo: { value: 0 }, uHi: { value: 1.02 }, uC1: { value: hex('#7fd8ff') }, uC2: { value: hex('#eaf8ff') }, uC3: { value: hex('#fff3d0') } };
      this.curtain = new THREE.Mesh(g, mat({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: CUR_V, fragmentShader: CUR_F, uniforms: this.uC }));
      this.curtain.frustumCulled = false; this.curtain.renderOrder = 67; }

    // ---- the beacon at the seam, and the ring it throws across the snow
    { const g = new THREE.BufferGeometry();
      const p = [ -1,0,0, 1,0,0, 1,1,0, -1,1,0, 0,0,-1, 0,0,1, 0,1,1, 0,1,-1 ], u = [ -1,0, 1,0, 1,1, -1,1, -1,0, 1,0, 1,1, -1,1 ], idx = [0,1,2, 0,2,3, 4,5,6, 4,6,7];
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
      g.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(u), 2)); g.setIndex(idx);
      this.uP = { uAlpha: { value: 0 }, uC1: { value: hex('#7fd8ff') }, uC2: { value: hex('#eaf8ff') }, uC3: { value: hex('#fff3d0') } };
      this.pillar = new THREE.Mesh(g, mat({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: PIL_V, fragmentShader: PIL_F, uniforms: this.uP }));
      this.pillar.frustumCulled = false; this.pillar.renderOrder = 68; }
    { const n = 30, g = new THREE.BufferGeometry(); this.posG = new Float32Array(n * 2 * 3); const st = new Float32Array(n * 2 * 2), idx = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const k = i * 2 + j; st[k * 2] = i / (n - 1); st[k * 2 + 1] = j; }
      for (let i = 0; i < n - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      g.setAttribute('position', this.attG = new THREE.BufferAttribute(this.posG, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aSt', new THREE.BufferAttribute(st, 2)); g.setIndex(idx); this.nG = n;
      this.uG = { uAlpha: { value: 0 }, uC1: { value: hex('#7fd8ff') }, uC3: { value: hex('#fff3d0') } };
      this.ring = new THREE.Mesh(g, mat({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: RING_V, fragmentShader: RING_F, uniforms: this.uG }));
      this.ring.frustumCulled = false; this.ring.renderOrder = 65; }

    this.sparks = new Sparks();
    this.group = new THREE.Group(); this.group.add(this.ribbon, this.curtain, this.pillar, this.ring, this.sparks.pts);
    this.group.visible = false; this.ribbon.visible = false; this.curtain.visible = false;
    this.pillar.visible = false; this.ring.visible = false;
  }

  // ---------- one road
  setup(path, course, day = today()) {
    this.path = path; this.course = course; this.day = day;
    const night = !!course.dark;
    const c1 = night ? '#37e9cd' : '#1f9dff', c2 = night ? '#9a86ff' : '#9fe9ff', c3 = night ? '#e8ffff' : '#ffffff';
    this.rgb = { a: hex(c1), b: hex(c2), c: hex(c3) };
    for (const u of [this.uR, this.uC, this.uP]) { u.uC1.value.set(c1); u.uC2.value.set(c2); u.uC3.value.set(c3); }
    this.uG.uC1.value.set(c1); this.uG.uC3.value.set(c3);
    this.day = day;
  }

  // ---------- one ride: where the line lies today, and how it bends
  reset(o = {}) {
    const day = this.day || (this.day = today());
    this.endless = !!o.endless; this.finish = o.finish || 0; this.enabled = !!o.enabled;
    const r = rng((day.seed ^ 0x9e3779b9) >>> 0);
    this.amp = 1.35 + r() * 0.55; this.wave = 44 + r() * 15; this.ph = r() * TAU; this.dir = r() < .5 ? -1 : 1; this.bias = (r() - .5) * 0.9;
    const first = (this.endless ? 176 : 150) + r() * 26, second = this.finish ? this.finish * 0.60 + r() * 50 : 0;
    this.ends = this.endless ? [] : [first, second].filter(v => v > 40);
    this.dice = rng(this.seedFn());
    this.n = 0; this.phase = 'off'; this.nextS = this.ends.length ? this.ends[0] : first;
    this.link = false; this.lost = 0; this.glowT = 0; this.boostT = 0; this.reveal = 0; this.lift = 0; this.open = 0; this.flat = 0;
    this.events.length = 0; this.sparks.clear(); this.group.visible = false; this.ribbon.visible = this.curtain.visible = false;
    this.pillar.visible = this.ring.visible = false; this.wakeT = 0; this.ringT = 0;
    this.hud.on = false;
  }

  // where the line sits across the road at metre s
  lineU(s) {
    const a = clamp((s - this.s0) / this.len, 0, 1), ramp = 0.52 + 0.48 * a;
    return clamp(this.bias + this.amp * ramp * this.dir * sin((s - this.s0) / this.wave * TAU + this.ph), -3.35, 3.35);
  }

  // put the line down where it can be ridden: nothing stands in its way
  clear(game) {
    const a = this.s0 - 12, b = this.s1 + 16;
    for (const t of game.things || []) if (t.s > a && t.s < b && !t.gone) t.gone = 1;
    for (const c of game.cars || []) if (c.s > a - 24 && c.s < b + 24 && !c.off) { c.off = true; c.on = false; c.s = -1e6; }
  }

  wake(game) {
    this.s0 = this.nextS; this.len = 132 + (this.dice() * 30 | 0); this.s1 = this.s0 + this.len;
    this.span = this.len - 52; this.end = this.s1 - 52;
    this.reveal = 0; this.lift = 0; this.link = false; this.lost = 0; this.covered = 0; this.score = 0; this.cov = 0; this.open = 0; this.glowT = 0;
    this.phase = 'wake'; this.group.visible = true; this.ribbon.visible = true; this.curtain.visible = true;
    this.wakeT = 0; this.ringT = 0; this.pillar.visible = true; this.ring.visible = true;
    this.clear(game);
    this.events.push(['line', 'wake', { s: this.s0, name: this.day.name }]);
  }

  // ---------- before the physics of this picture: reads the board, answers with a push, keeps the score
  tick(dt, o) {
    this.events.length = 0;
    const { game, b, mode, inp } = o; this.game = game;
    if (!this.path || !this.course || !this.enabled || !game || !b) { if (this.group.visible) this.hide(); return; }
    if (mode !== 'ride' && mode !== 'crash') { if (this.group.visible && this.phase !== 'off') { this.glowT = 0; } if (this.phase !== 'off' && mode !== 'crash') this.hide(); }

    const s = b.s;
    if (this.boostT > 0) { this.boostT = max(0, this.boostT - dt); if (mode === 'ride') inp.boost = (inp.boost || 0) + 3.1; }

    if (mode === 'ride') {
      if (this.phase === 'off' && s > this.nextS - 86) this.wake(game);
      if (this.phase === 'wake') {
        this.reveal = min(1, this.reveal + dt / 1.3);
        const k = clamp(1 - (this.s0 - s) / 90, 0, 1); this.open = max(this.open, k);
        if (this.reveal > 0.04 && this.dice() < dt * 34) this.spark(this.s0 + (this.s1 - this.s0) * this.reveal * this.dice(), 0.35 + this.dice() * 0.6);
        if (s >= this.s0) {
          this.phase = 'live'; this.events.push(['line', 'live', { s: this.s0 }]);
          for (let i = 0; i < 26; i++) this.spark(s + this.dice() * 14, 0.7);
        }
      }
      if (this.phase === 'live') {
        const u = this.lineU(s), du = b.u - u, on = abs(du) < HALF && !game.crash && !game.done;
        if (on) {
          if (!this.link) { this.link = true; this.events.push(['line', this.open ? 'relink' : 'link', { u }]); this.open = 1; }
          this.lost = 0; this.glowT = min(1, this.glowT + dt * 4.5);
          const ds = b.v * dt; this.covered += ds;
          const gain = 235 * dt * (1 + .55 * sst(15, 27, b.v)) + ds * 2.2;
          this.score += gain; game.score += gain;
          inp.boost = (inp.boost || 0) + 3.35;
          const rate = dt * (34 + b.v * 1.5);
          for (let i = 0; i < rate; i++) this.spark(s + (this.dice() - .5) * 1.6, 0.28 + this.dice() * 0.5, du);
        } else {
          if (this.link) { this.lost += dt; if (this.lost > 0.20) { this.link = false; this.lost = 0; this.events.push(['line', 'break', { dir: du > 0 ? -1 : 1 }]); } }
          this.glowT = max(0, this.glowT - dt * 1.4);
          if (this.dice() < dt * 6) this.spark(s + 9 + this.dice() * 22, 0.35);
        }
        if (s >= this.end) this.hold(mode);
      }
      if (this.phase === 'lift') {
        this.lift += dt;
        if (this.lift > 2.5) this.after();
      }
    }
    if (mode === 'crash' && this.phase === 'live') { this.hold('crash'); }

    this.draw(dt, o);
  }

  // the line ends: how much of it was held
  hold(mode) {
    const cov = clamp(this.covered / max(1, this.span || this.len), 0, 1);
    const perfect = cov >= 0.86, held = cov >= 0.45;
    this.cov = cov;
    let bonus = 0;
    if (perfect) { bonus = 3000; this.boostT = 3.6; }
    else if (held) { bonus = 1200; this.boostT = 2.2; }
    if (bonus && mode === 'ride') { this.score += bonus; if (this.game) this.game.score += bonus; }
    this.phase = 'lift'; this.lift = 0; this.link = false; this.curtain.visible = true;
    this.events.push(['line', 'done', { cov, score: Math.round(this.score), bonus, perfect, held, missed: mode === 'crash' }]);
    const s = this.s1;
    if (mode === 'ride' && (perfect || held)) for (let i = 0; i < (perfect ? 150 : 70); i++) this.spark(s - this.dice() * 26, 0.9 + this.dice() * (perfect ? 1.6 : .9), null, true);
  }

  after() {
    this.phase = 'off'; this.group.visible = false; this.ribbon.visible = this.curtain.visible = false; this.curtainAlpha = 0;
    if (this.endless) { this.nextS = this.s1 + 720 + this.dice() * 340; return; }
    this.n++;
    if (this.n < this.ends.length) this.nextS = this.ends[this.n]; else this.enabled = false;
  }

  hide() { this.phase = 'off'; this.group.visible = false; this.ribbon.visible = this.curtain.visible = false; this.pillar.visible = this.ring.visible = false; this.link = false; this.glowT = 0; this.hud.on = false; }

  // one fleck of light off the line, around metre s
  spark(s, up = 0.4, du = 0, burst = false) {
    const P = this.path; if (!P) return; const c = this.rgb, pick = this.dice();
    const col = pick < .42 ? c.a : pick < .8 ? c.b : c.c;
    const u = clamp(this.lineU(s) + (du || 0) + (this.dice() - .5) * (burst ? 1.6 : .34), -4.2, 4.2);
    P.place(s, u, 0.05, this.o);
    const sp = burst ? 2.6 + this.dice() * 4.4 : 0.3 + this.dice() * 1.1;
    this.sparks.add({ x: this.o.x, y: this.o.y + 0.03, z: this.o.z, vx: (this.dice() - .5) * sp, vy: (burst ? 1.2 + this.dice() * 2.6 : 0.5 + this.dice() * 1.5) * up, vz: (this.dice() - .5) * sp, t: 0, ttl: burst ? 1.1 + this.dice() * 1.3 : 0.7 + this.dice() * 0.9, s: (burst ? 0.10 + this.dice() * 0.20 : 0.035 + this.dice() * 0.075), r: col.r * 1.5, g: col.g * 1.5, b: col.b * 1.5, drag: burst ? 1.1 : 0.8, rise: burst ? -0.6 : 0.35 + this.dice() * 0.5, grow: burst ? .6 : 0 });
  }

  draw(dt, o) {
    const P = this.path; if (!P || !this.group.visible) { this.hud.on = false; return; }
    const { b } = o, s = b ? b.s : this.s0;
    // ---- the ribbon: where it lies, and how bright
    this.flat = mix(this.flat || 0, this.link ? 1 : 0, 1 - exp(-7 * dt));
    this.writeRibbon();
    let alpha = 0.84;
    if (this.phase === 'wake') alpha = 0.9;
    if (this.phase === 'lift') alpha = 1 - sst(0.15, 1.0, this.lift);
    this.uR.uAlpha.value = alpha;
    this.uR.uReveal.value = this.phase === 'wake' ? mix(-0.08, 1.06, sst(0, 1, this.reveal)) : 1.06;
    this.uR.uLit.value = clamp(this.glowT * 0.9 + (this.phase === 'wake' ? 0.45 * sst(0.2, 1, this.reveal) : 0.35 * (this.flat || 0)), 0, 1);
    this.uR.uLift.value = this.phase === 'lift' ? sst(0, 1.15, this.lift) : 0;
    // ---- the curtain: only while it lifts
    if (this.curtain.visible) {
      this.writeCurtain();
      if (this.phase === 'lift') {
        // the last stretch of the seam stands up as a wall of aurora, right ahead of the rider
        this.uC.uAlpha.value = sst(0, 0.3, this.lift) * (1 - sst(1.7, 2.5, this.lift)) * 0.95;
        this.uC.uH.value = 3.6 + 8.4 * sst(0, 0.9, this.lift);
        this.uC.uLo.value = 0; this.uC.uHi.value = 1.02;
      } else {
        // a low ribbon of aurora that rides the seam; it stands tall once the line lifts
        this.uC.uH.value = 2.05 + 0.45 * (1 - (this.flat || 0));
        this.uC.uAlpha.value = 0.8 * (this.phase === 'wake' ? sst(0, 0.3, this.reveal) : 1);
        this.uC.uLo.value = 0; this.uC.uHi.value = this.phase === 'wake' ? this.reveal * 1.04 : 1.02;
      }
    }
    // ---- the beacon and the ring: the moment the seam opens
    if (this.pillar.visible || this.ring.visible) {
      const P = this.path, o2 = this.o, w = this.wakeT || 0, u0 = this.lineU(this.s0);
      if (this.phase === 'wake') this.wakeT = w + dt;
      if (this.pillar.visible) {
        P.place(this.s0, u0, 0.02, o2);
        this.pillar.position.set(o2.x, o2.y, o2.z);
        const grow = sst(0, 0.42, w), wide = 3.2 + 1.3 * sst(0, 0.5, w);
        this.pillar.scale.set(wide, 30 * grow, wide);
        const near = sst(3, 16, this.s0 - s), fade = 1 - sst(0.5, 2.6, w);
        this.uP.uAlpha.value = clamp(sst(0, 0.2, w) * (0.52 + 0.48 * fade) * near, 0, 1) * 0.5;
        if (this.phase !== 'wake' && (near < 0.01 || this.phase === 'lift')) this.pillar.visible = false;
      }
      if (this.ring.visible) {
        this.ringT = (this.ringT || 0) + dt;
        const f = this.ringT / 1.0;
        if (f >= 1 || this.phase !== 'wake') { this.ring.visible = false; this.uG.uAlpha.value = 0; }
        else {
          const R = 2 + 36 * (1 - (1 - f) * (1 - f)), pos = this.posG;
          for (let i = 0; i < this.nG; i++) {
            const a = (i / (this.nG - 1)) * TAU, ca = cos(a), sa = sin(a);
            for (let j = 0; j < 2; j++) {
              const rs = R * (j ? 1 : 0.84), ru = min(3.5, R * 0.8) * (j ? 1 : 0.84);
              P.place(this.s0 + ca * rs, clamp(u0 + sa * ru, -3.5, 3.5), 0.05, o2);
              const k = (i * 2 + j) * 3; pos[k] = o2.x; pos[k + 1] = o2.y; pos[k + 2] = o2.z;
            }
          }
          this.attG.needsUpdate = true;
          this.uG.uAlpha.value = (1 - f) * (1 - f) * 1.1;
        }
      }
    }
    this.sparks.step(dt);

    // ---- what the screen reads
    const live = this.phase === 'live' && s >= this.s0 - 2 && s <= this.s1 + 2;
    const h = this.hud;
    h.on = this.phase === 'wake' || live || this.phase === 'lift';
    h.name = this.day.name; h.phase = this.phase;
    h.pct = live ? clamp(this.covered / max(1, this.span || this.len), 0, 1) : 0;
    h.lit = !!this.link;
    if (this.phase === 'wake') h.hint = 'Ride the light';
    else if (live) {
      const du = b.u - this.lineU(s);
      h.hint = this.link ? 'Hold the line' : abs(du) < 2.4 ? (du > 0 ? 'Carve left' : 'Carve right') : (du > 0 ? 'The line is to your left' : 'The line is to your right');
      h.dir = abs(du) < HALF ? 0 : du > 0 ? -1 : 1;
      h.near = abs(du);
    } else h.hint = '';
  }

  writeRibbon() {
    const P = this.path, pos = this.posR, s0 = this.s0, s1 = this.s1, o = this.o;
    const k = (0.72 + 0.35 * this.glowT) * (1 - 0.58 * (this.flat || 0));
    for (let i = 0; i < N; i++) {
      const a = i / (N - 1), s = s0 + (s1 - s0) * a, u = this.lineU(s), h = k * (0.5 + 0.5 * sst(0, 0.06, a)) * (1 - 0.3 * sst(0.95, 1, a));
      for (let j = 0; j < COLS; j++) {
        P.place(s, u + RIB_OFF[j], RIB_UP[j] * h, o);
        const q = (i * COLS + j) * 3; pos[q] = o.x; pos[q + 1] = o.y; pos[q + 2] = o.z;
      }
    }
    this.attR.needsUpdate = true;
  }

  writeCurtain() {
    const P = this.path, pos = this.posC, n = this.nC, o = this.o;
    if (this.phase === 'lift') {
      // the finish: a wall of aurora standing across the road, right where the line ends
      const s = this.s1 - 4;
      for (let i = 0; i < n; i++) {
        P.place(s, -3.9 + 7.8 * (i / (n - 1)), 0.04, o);
        for (let j = 0; j < 2; j++) { const k = (i * 2 + j) * 3; pos[k] = o.x; pos[k + 1] = o.y; pos[k + 2] = o.z; }
      }
    } else {
      for (let i = 0; i < n; i++) {
        const a = i / (n - 1), s = this.s0 + (this.s1 - this.s0) * a;
        P.place(s, this.lineU(s), 0.05, o);
        for (let j = 0; j < 2; j++) { const k = (i * 2 + j) * 3; pos[k] = o.x; pos[k + 1] = o.y; pos[k + 2] = o.z; }
      }
    }
    this.attC.needsUpdate = true;
  }
}
