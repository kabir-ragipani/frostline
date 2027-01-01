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
const N = 64;                 // segments along the ribbon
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
    this.n = n; this.list = []; this.pool = [];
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
  add(p) { if (this.list.length >= this.n) return; const q = this.pool.pop() || {}; Object.assign(q, p); this.list.push(q); }
  step(dt) {
    const L = this.list; let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; p.t += dt; if (p.t >= p.ttl) { this.pool.push(p); continue; }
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


// ---------- THE SNOW WHALE ----------
// The line is its path under the snow. While the line is held, its back and dorsal fin
// break the surface beside the rider; hold the line to the end and it breaches over the
// road in a smooth arc, and the rider launches through its spray. Miss, and it stays under.
// Procedural smooth body (rings along a tapered profile), wing fins/fluke, custom shader:
// snow-ice body, pale grooved belly, cyan glow seams in the Silver Braid palette, fresnel rim.
const WH_V = /* glsl */`
attribute float aT;uniform float uTime;varying vec2 vUv;varying vec3 vN;varying vec3 vW;varying float vT;varying float vY;varying vec3 vL;
void main(){vUv=uv;vT=aT;vec3 p=position;
 // spine wave: gentle at the head, powerful through the tail stock
 float tail=pow(1.-aT,1.7);
 p.y+=sin(uTime*2.45-aT*6.4)*.95*tail;
 p.x+=cos(uTime*2.45-aT*6.4)*.28*tail*tail;
 // breathing roll of the whole body
 float br=sin(uTime*1.15)*.035*(.35+.65*aT);
 float c=cos(br),sn=sin(br);p.xy=mat2(c,-sn,sn,c)*p.xy;
 vY=position.y/2.85;vL=position;
 vec4 w=modelMatrix*vec4(p,1.);vW=w.xyz;
 vN=normalize(mat3(modelMatrix)*normal);
 gl_Position=projectionMatrix*viewMatrix*w;}`;
const WH_F = /* glsl */`
precision highp float;varying vec2 vUv;varying vec3 vN;varying vec3 vW;varying float vT;varying float vY;varying vec3 vL;
uniform float uTime,uNight,uGlowK;uniform vec3 uBody,uBelly,uGlow,uSun,uDeep;
float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){
 vec3 N=normalize(vN);vec3 V=normalize(cameraPosition-vW);
 float ang=vUv.y*6.28318;float sa=sin(ang);float ca=cos(ang);
 // countershading like the key art: deep blue back, ice flanks, white throat/belly
 float belly=clamp((-vY+.10)/.82,0.,1.);
 float back=clamp((vY-.08)/.85,0.,1.);
 vec3 base=mix(uBody,uBelly,pow(belly,1.25)*.94);
 base=mix(base,uDeep,back*.72);
 // mottled snow/ice patches, denser on the back
 float mot=noise(vL*1.35)*.55+noise(vL*4.2)*.45;
 base=mix(base,vec3(.96,.99,1.),clamp((mot-.58)*1.5,0.,1.)*(.25+.55*back));
 base*= .92+.13*mot;
 // ventral throat pleats: fine longitudinal grooves under head and chest
 float pleatZone=clamp((vT-.48)/.18,0.,1.)*clamp((-vY-.02)/.55,0.,1.);
 float pleat=pow(.5+.5*sin(ang*30.+sin(vT*9.)*.7),7.)*pleatZone;
 base*=1.-pleat*.26;
 // mouth line: long curve sweeping back from the blunt rostrum
 float mouthY=-.30-.22*clamp((.96-vT)/.30,0.,1.);
 float mouth=exp(-pow((sa-mouthY)*10.,2.))*clamp((vT-.66)/.10,0.,1.)*clamp(abs(ca)*2.4,0.,1.);
 base*=1.-mouth*.48;
 // eye patch shading so the eye sits in a believable socket
 float eyeD=length(vec2((vT-.875)*24.,(sa+.24)*3.2));
 base*=1.-exp(-eyeD*eyeD*1.4)*.30*clamp(abs(ca)*2.,0.,1.);
 // blowhole slit on top of the head
 float blow=exp(-pow((vT-.925)*34.,2.))*exp(-pow(ca*7.,2.))*clamp(sa,0.,1.);
 base*=1.-blow*.45;
 vec3 L=normalize(mix(vec3(-.45,.82,.35),vec3(.35,.65,-.4),uNight));
 float dif=clamp(dot(N,L)*.5+.5,0.,1.);
 vec3 col=base*(.30+.86*dif*dif)*uSun;
 col+=base*vec3(.16,.23,.33)*clamp(N.y,0.,1.)*(1.-uNight*.5);
 col+=base*vec3(.14,.19,.27)*clamp(-N.y,0.,1.);
 // wet-ice specular: tight sun glint + broad sheen
 vec3 H=normalize(L+V);
 col+=uSun*pow(clamp(dot(N,H),0.,1.),110.)*.85;
 col+=uGlow*pow(clamp(dot(N,H),0.,1.),18.)*.10*uGlowK;
 // elegant glow seams following the throat-pleat flow, not neon stripes
 float seam=exp(-pow((sa+.30+.16*sin(vT*7.))*13.,2.))*clamp(abs(ca)*2.,0.,1.)*clamp((vT-.18)/.25,0.,1.);
 float seam2=exp(-pow((sa-.48)*15.,2.))*clamp(abs(ca)*2.,0.,1.)*.30;
 float pulse=.72+.28*sin(vT*22.-uTime*3.6);
 col+=uGlow*(seam+seam2)*pulse*uGlowK*.85;
 // aurora fresnel rim
 float fr=pow(1.-clamp(dot(N,V),0.,1.),3.2);
 col+=uGlow*fr*(.30+.34*uNight)*uGlowK;
 col+=vec3(1.,.82,.55)*fr*.10*(1.-uNight);
 // snow sparkle on the back
 float sp=step(.99,hash(floor(vW*8.)))*clamp(N.y,0.,1.);
 col+=vec3(1.)*sp*.55;
 gl_FragColor=vec4(col,1.);}`;

function whaleBodyGeo() {
  const NR = 84, NS = 40, L = 27;
  // humpback profile: narrow tail stock, deep chest, blunt broad rostrum
  const prof = [[0,.10],[.05,.26],[.12,.42],[.22,.63],[.35,.84],[.50,.97],[.64,1],[.76,.99],[.86,.94],[.93,.84],[.975,.58],[1,.18]];
  const radius = t => {
    for (let i = 0; i < prof.length - 1; i++) {
      const [t0, r0] = prof[i], [t1, r1] = prof[i + 1];
      if (t <= t1) { const k = (t - t0) / (t1 - t0), s = k * k * (3 - 2 * k); return (r0 + (r1 - r0) * s) * 2.85; }
    }
    return .3;
  };
  const pos = [], nor = [], uv = [], at = [], idx = [];
  for (let i = 0; i <= NR; i++) {
    const t = i / NR, r = radius(t), z = (t - .47) * L;
    const wide = .82 + .38 * sst(.45, .92, t);          // head much wider than tail stock
    const arch = .65 * sin(t * Math.PI) - .55 * sst(.82, 1, t); // rostrum dips
    const jaw = .38 * sst(.62, .9, t);                  // throat pouch bulge
    for (let j = 0; j <= NS; j++) {
      const a = j / NS * TAU, ca = cos(a), sa = sin(a);
      let x = ca * r * wide, y = sa * r;
      if (y > 0) y *= .88;                              // flatter back
      else y = y * .82 - jaw * (-sa);                   // rounded belly + jaw
      // dorsal ridge toward the tail
      y += .22 * sst(.35, .05, t) * Math.pow(Math.max(0, sa), 6) * (1 - Math.abs(ca));
      pos.push(x, y + arch, z); uv.push(t, j / NS); at.push(t);
      const n = new THREE.Vector3(ca / wide, sa, (radius(Math.min(1,t+.01))-radius(Math.max(0,t-.01))) * -1.4).normalize();
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) {
    const k = i * (NS + 1) + j; idx.push(k, k + NS + 1, k + 1, k + 1, k + NS + 1, k + NS + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(at, 1));
  g.setIndex(idx);
  return g;
}
// long humpback pectoral fin / tail fluke half: scalloped leading edge, cambered, tapered tip
function whaleWingGeo(len, chord, sweep, droop, scallop = 0) {
  const NX = 18, NZ = 7, pos = [], nor = [], uv = [], at = [], idx = [];
  for (let i = 0; i <= NX; i++) {
    const k = i / NX, x = k * len;
    const c = chord * (1 - .78 * Math.pow(k, 1.7)) * (0.30 + 0.70 * sst(0, .16, k));
    const lead = scallop * .16 * Math.sin(k * 22) * (1 - k);
    for (let j = 0; j <= NZ; j++) {
      const m = j / NZ, z = (0.5 - m) * c - sweep * k * k + lead * (1 - m);
      const y = -droop * k * k + .20 * sin(m * Math.PI) * (1 - k) - .10 * m * m;
      pos.push(x, y, z); nor.push(0, 1, 0); uv.push(.60 + k * .12, .22 + m * .1); at.push(.60);
    }
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const q = i * (NZ + 1) + j; idx.push(q, q + NZ + 1, q + 1, q + 1, q + NZ + 1, q + NZ + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(at, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function whaleDorsalGeo() {
  const pos = [], nor = [], uv = [], at = [], idx = [], NX = 14;
  for (let i = 0; i <= NX; i++) {
    const k = i / NX, z = (0.5 - k) * 3.8, h = 1.45 * sin(Math.PI * Math.pow(k, .75)) * (1 - .3 * k);
    pos.push(0, 0, z, 0, h, z - .8 * k); nor.push(1, 0, 0, 1, 0, 0);
    uv.push(.34, .25, .34, .25); at.push(.34, .34);
  }
  for (let i = 0; i < NX; i++) { const q = i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(at, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export class SnowWhale {
  constructor() {
    this.uW = { uNight: { value: 0 }, uGlowK: { value: .62 },
      uBody: { value: hex('#a8cde8') }, uBelly: { value: hex('#f4fbff') }, uDeep: { value: hex('#4a7fab') },
      uGlow: { value: hex('#35c8ff') }, uSun: { value: hex('#fff1dd') } };
    const m = mat({ side: THREE.DoubleSide, vertexShader: WH_V, fragmentShader: WH_F, uniforms: this.uW });
    this.uW2 = { uNight: { value: 0 }, uGlowK: { value: .34 },
      uBody: { value: hex('#93bcd9') }, uBelly: { value: hex('#a9cbe4') }, uDeep: { value: hex('#406f99') },
      uGlow: { value: hex('#35c8ff') }, uSun: { value: hex('#fff1dd') } };
    const m2 = mat({ side: THREE.DoubleSide, vertexShader: WH_V, fragmentShader: WH_F, uniforms: this.uW2 });
    this.group = new THREE.Group(); this.group.scale.setScalar(1.16);
    const body = new THREE.Mesh(whaleBodyGeo(), m); body.frustumCulled = false; body.renderOrder = 60;
    this.group.add(body); this.body = body;
    this.fins = []; this.flukes = [];
    const finGeo = whaleWingGeo(7.4, 2.1, 3.4, 2.0, 1);
    const flukeGeo = whaleWingGeo(5.2, 2.7, 2.5, .7, 0);
    for (const side of [1, -1]) {
      const fin = new THREE.Mesh(finGeo, m2); fin.frustumCulled = false; fin.renderOrder = 60;
      fin.position.set(side * 2.55, -1.55, 5.2); fin.scale.x = side; fin.rotation.z = side * -.22; fin.rotation.y = side * -.12;
      fin.userData.side = side; this.group.add(fin); this.fins.push(fin);
      const fluke = new THREE.Mesh(flukeGeo, m2);
      fluke.frustumCulled = false; fluke.renderOrder = 60;
      fluke.position.set(side * .16, .25, -12.4); fluke.scale.x = side; fluke.rotation.y = side * .20; fluke.rotation.x = -.26;
      fluke.userData.side = side; this.group.add(fluke); this.flukes.push(fluke);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(.22, 18, 14),
        new THREE.MeshBasicMaterial({ color: 0x06141f }));
      eye.position.set(side * 3.02, -.72, 10.15); this.group.add(eye);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xd8f7ff }));
      glint.position.set(side * 3.24, -.52, 10.34); this.group.add(glint);
    }
    const dorsal = new THREE.Mesh(whaleDorsalGeo(), m2);
    dorsal.frustumCulled = false; dorsal.renderOrder = 60;
    dorsal.position.set(0, 2.15, -4.6); this.group.add(dorsal);
    // snow ridge mound that travels with it under the surface
    this.ridge = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12),
      new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: .34, depthWrite: false }));
    this.ridge.scale.set(4.6, .85, 13); this.ridge.position.y = -2.5; this.ridge.renderOrder = 58;
    this.group.add(this.ridge);
    this.group.visible = false;
    this.side = 1; this.depth = -4; this.breach = false; this.sprayed = 0; this.t = 0;
  }
  // fin flap + fluke pitch + ridge fade, driven from drawWhale
  animate(dt, breachP = -1) {
    this.t += dt; const t = this.t;
    for (const f of this.fins) f.rotation.z = f.userData.side * (-.22 + Math.sin(t * 2.45 - .7) * .20);
    for (const f of this.flukes) f.rotation.x = -.26 + Math.sin(t * 2.45 - 2.2) * .30;
    this.ridge.material.opacity = breachP >= 0 ? .34 * Math.max(0, 1 - breachP * 2.4) : .34;
  }
  setNight(night) {
    this.uW.uNight.value = night ? 1 : 0;
    this.uW.uBody.value.set(night ? '#5d84a8' : '#a8cde8');
    this.uW.uBelly.value.set(night ? '#a9cade' : '#f4fbff');
    this.uW.uDeep.value.set(night ? '#214a6e' : '#4a7fab');
    this.uW.uGlow.value.set(night ? '#2ff2cf' : '#35c8ff');
    this.uW.uSun.value.set(night ? '#b9c8ff' : '#fff1dd');
    this.uW.uGlowK.value = night ? .85 : .62;
    this.uW2.uNight.value = night ? 1 : 0;
    this.uW2.uBody.value.set(night ? '#527a9e' : '#93bcd9');
    this.uW2.uBelly.value.set(night ? '#7fa6c4' : '#a9cbe4');
    this.uW2.uDeep.value.set(night ? '#1c4262' : '#406f99');
    this.uW2.uGlow.value.set(night ? '#2ff2cf' : '#35c8ff');
    this.uW2.uSun.value.set(night ? '#b9c8ff' : '#fff1dd');
  }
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
    { const n = 64, g = new THREE.BufferGeometry(); this.posC = new Float32Array(n * 2 * 3); const st = new Float32Array(n * 2 * 2), idx = [];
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
    this.whale = new SnowWhale();
    this.group = new THREE.Group(); this.group.add(this.ribbon, this.curtain, this.pillar, this.ring, this.sparks.pts, this.whale.group);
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
    this.whale.setNight(night); this.night = night;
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
    this.whale.group.visible = false; this.whale.breach = false; this.whale.depth = -4;
    this.hud.on = false;
  }

  // where the line sits across the road at metre s
  lineU(s) {
    const a = clamp((s - this.s0) / this.len, 0, 1), ramp = 0.52 + 0.48 * a;
    return clamp(this.bias + this.amp * ramp * this.dir * sin((s - this.s0) / this.wave * TAU + this.ph), -3.35, 3.35);
  }

  // put the line down where it can be ridden: nothing stands in its way
  clear(game) {
    const a = this.s0 - 12, b = this.s1 + 42;
    for (const t of game.things || []) if (t.s > a && t.s < b && !t.gone) t.gone = 1;
    for (const c of game.cars || []) if (c.s > a - 24 && c.s < b + 24 && !c.off) { c.off = true; c.on = false; c.s = -1e6; }
  }

  wake(game) {
    this.s0 = this.nextS; this.len = 132 + (this.dice() * 30 | 0); this.s1 = this.s0 + this.len;
    this.span = this.len - 52; this.end = this.s1 - 52;
    this.reveal = 0; this.lift = 0; this.link = false; this.lost = 0; this.covered = 0; this.score = 0; this.cov = 0; this.open = 0; this.glowT = 0; this.linkT = 0;
    this.phase = 'wake'; this.ribK = undefined; this.curPhase = ''; this.group.visible = true; this.ribbon.visible = true; this.curtain.visible = true;
    this.wakeT = 0; this.ringT = 0; this.pillar.visible = true; this.ring.visible = true;
    this.clear(game);
    this.whale.side = this.lineU(this.s0 + 30) > 0 ? -1 : 1;
    this.whale.breach = false; this.whale.depth = -3.4; this.whale.sprayed = 0;
    this.events.push(['line', 'wake', { s: this.s0, name: this.day.name }]);
    this.events.push(['line', 'whaleCall', {}]);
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
      // wake by time, not fixed metres: the second line sits mid-map where speed is
      // far higher, so a fixed 86 m gave half the warning of the first whale
      if (this.phase === 'off' && s > this.nextS - max(86, min(175, (b.v || 0) * 4.6))) this.wake(game);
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
        // hold tolerance grows a little with speed: same line, same look, but the
        // mid-map line at boost speed is not twice as hard to stay on as the first
        const u = this.lineU(s), du = b.u - u, half = HALF + clamp(((b.v || 0) - 18) * 0.014, 0, 0.24);
        const on = abs(du) < half && !game.crash && !game.done;
        if (on) {
          this.linkT = (this.linkT || 0) + dt;
          if (!this.link) { this.link = true; this.events.push(['line', this.open ? 'relink' : 'link', { u }]); this.events.push(['line', 'whaleRumble', { on: 1 }]); this.open = 1; }
          this.lost = 0; this.glowT = min(1, this.glowT + dt * 4.5);
          const ds = b.v * dt; this.covered += ds;
          const gain = 235 * dt * (1 + .55 * sst(15, 27, b.v)) + ds * 2.2;
          this.score += gain; game.score += gain;
          inp.boost = (inp.boost || 0) + 3.35;
          const rate = dt * (34 + b.v * 1.5);
          for (let i = 0; i < rate; i++) this.spark(s + (this.dice() - .5) * 1.6, 0.28 + this.dice() * 0.5, du);
        } else {
          if (this.link) { this.lost += dt; if (this.lost > 0.20) { this.link = false; this.lost = 0; this.events.push(['line', 'break', { dir: du > 0 ? -1 : 1 }]); this.events.push(['line', 'whaleRumble', { on: 0 }]); } }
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
    // a crash during the lift must not freeze the machine in 'lift' forever and
    // swallow the next line: keep the timer running so after() always re-arms
    if (mode === 'crash' && this.phase === 'lift') { this.lift += dt; if (this.lift > 2.5) this.after(); }
    // safety: however the rider got past a line (respawn, teleport), never stay
    // stuck in wake/live behind them — close it out so the next whale can arm
    if (mode === 'ride' && (this.phase === 'wake' || this.phase === 'live') && s > this.s1 + 90) { this.hold(mode); }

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
    // any real hold wakes the breach, every line: at mid-map speed coverage runs
    // lower through no fault of the rider, and 0.32 silently swallowed the whale.
    // A true miss (never really on the line) still leaves it under the snow.
    this.whale.breach = mode === 'ride' && (cov >= 0.15 || (this.linkT || 0) >= 1.0);
    this.whale.sprayed = 0; this.whale.breachFrom = null;
    this.events.push(['line', 'whaleRumble', { on: 0 }]);
    if (this.whale.breach) this.events.push(['line', 'whaleBreach', { perfect, held, cov }]);
    this.events.push(['line', 'done', { cov, score: Math.round(this.score), bonus, perfect, held, missed: mode === 'crash', breach: this.whale.breach }]);
    const s = this.s1;
    if (mode === 'ride' && (perfect || held)) for (let i = 0; i < (perfect ? 150 : 70); i++) this.spark(s - this.dice() * 26, 0.9 + this.dice() * (perfect ? 1.6 : .9), null, true);
  }

  after() {
    this.phase = 'off'; this.whale.group.visible = false; this.whale.breach = false; this.group.visible = false; this.ribbon.visible = this.curtain.visible = false; this.curtainAlpha = 0;
    if (this.endless) { this.nextS = this.s1 + 720 + this.dice() * 340; return; }
    this.n++;
    if (this.n < this.ends.length) this.nextS = this.ends[this.n]; else this.enabled = false;
  }

  hide() { this.phase = 'off'; this.whale.group.visible = false; this.whale.breach = false; this.group.visible = false; this.ribbon.visible = this.curtain.visible = false; this.pillar.visible = this.ring.visible = false; this.link = false; this.glowT = 0; this.hud.on = false; }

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
    const rk = (0.72 + 0.35 * this.glowT) * (1 - 0.58 * (this.flat || 0));
    if (this.phase === 'wake' || this.ribK === undefined || abs(rk - this.ribK) > 0.012) { this.ribK = rk; this.writeRibbon(); }
    let alpha = 0.84;
    if (this.phase === 'wake') alpha = 0.9;
    if (this.phase === 'lift') alpha = 1 - sst(0.15, 1.0, this.lift);
    this.uR.uAlpha.value = alpha;
    this.uR.uReveal.value = this.phase === 'wake' ? mix(-0.08, 1.06, sst(0, 1, this.reveal)) : 1.06;
    this.uR.uLit.value = clamp(this.glowT * 0.9 + (this.phase === 'wake' ? 0.45 * sst(0.2, 1, this.reveal) : 0.35 * (this.flat || 0)), 0, 1);
    this.uR.uLift.value = this.phase === 'lift' ? sst(0, 1.15, this.lift) : 0;
    // ---- the curtain: only while it lifts
    if (this.curtain.visible) {
      if (this.curPhase !== this.phase) { this.curPhase = this.phase; this.writeCurtain(); }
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
    this.drawWhale(dt, s, b ? b.v : 0);
    this.sparks.step(dt);

    // ---- what the screen reads
    const live = this.phase === 'live' && s >= this.s0 - 2 && s <= this.s1 + 2;
    const h = this.hud;
    h.on = this.phase === 'wake' || live || this.phase === 'lift';
    h.name = this.day.name; h.phase = this.phase;
    h.pct = live ? clamp(this.covered / max(1, this.span || this.len), 0, 1) : 0;
    h.lit = !!this.link;
    if (this.phase === 'wake') h.hint = 'Ride the light — wake it';
    else if (live) {
      const du = b.u - this.lineU(s);
      h.hint = this.link ? 'Hold the line — it swims with you' : abs(du) < 2.4 ? (du > 0 ? 'Carve left' : 'Carve right') : (du > 0 ? 'The line is to your left' : 'The line is to your right');
      h.dir = abs(du) < HALF ? 0 : du > 0 ? -1 : 1;
      h.near = abs(du);
    } else h.hint = '';
  }

  // snow/ice spray thrown off the whale, reusing the line's spark pool
  whaleSpray(s, u, n, power = 1) {
    const P = this.path; if (!P) return; const o = this.o;
    for (let i = 0; i < n; i++) {
      P.place(s + (this.dice() - .5) * 9, clamp(u + (this.dice() - .5) * 4.5, -6, 6), 0.1, o);
      const white = this.dice() < .72;
      this.sparks.add({ x: o.x, y: o.y, z: o.z,
        vx: (this.dice() - .5) * 5.5 * power, vy: (2.2 + this.dice() * 5.2) * power, vz: (this.dice() - .5) * 5.5 * power,
        t: 0, ttl: .9 + this.dice() * 1.3, s: .09 + this.dice() * .22,
        r: white ? 1.25 : .35, g: white ? 1.32 : 1.05, b: white ? 1.42 : 1.5,
        drag: .55, rise: -4.6, grow: 1.1 });
    }
  }
  // place the whale on the road at metre s, offset u, height up; aim it at (s2,u2,up2)
  placeWhale(s, u, up, s2, u2, up2, roll = 0) {
    const P = this.path, o = this.o, g = this.whale.group;
    P.place(s, u, up, o); g.position.set(o.x, o.y, o.z);
    P.place(s2, u2, up2, o);
    g.lookAt(o.x, o.y, o.z);
    if (roll) g.rotateZ(roll);
  }
  drawWhale(dt, riderS, riderV = 0) {
    const W = this.whale, g = W.group;
    if (this.phase === 'off') { g.visible = false; return; }
    g.visible = true;
    const side = W.side;
    if (this.phase === 'wake') {
      // something huge is moving under the snow ahead: back and dorsal fin breaking the surface
      W.animate(dt); W.depth = mix(W.depth, -1.9, 1 - exp(-1.6 * dt));
      const s = this.s0 + 30, u = this.lineU(s) + side * 3.1;
      this.placeWhale(s, u, W.depth, s + 16, this.lineU(s + 16) + side * 3.1, W.depth);
      if (this.dice() < dt * 22) this.whaleSpray(s + (this.dice() - .5) * 14, u, 1, .55);
    } else if (this.phase === 'live') {
      // linked: it rises and swims beside you. unlinked: it sinks away under the snow
      W.animate(dt); const target = this.link ? -.85 : -3.6;
      W.depth = mix(W.depth, target, 1 - exp(-(this.link ? 2.2 : 1.1) * dt));
      const s = riderS + 11, u = this.lineU(s) + side * 4.05;
      this.placeWhale(s, u, W.depth, s + 16, this.lineU(s + 16) + side * 4.05, W.depth, side * .06);
      if (this.link && this.dice() < dt * 70) this.whaleSpray(s + (this.dice() - .5) * 18, u - side * 1.6, 3, .95);
    } else if (this.phase === 'lift') {
      if (!W.breach) {
        // missed: it stays under and is gone
        W.depth = mix(W.depth, -4.2, 1 - exp(-1.8 * dt));
        const s = riderS + 16, u = this.lineU(s) + side * 3.4;
        this.placeWhale(s, u, W.depth, s + 16, u, W.depth);
        if (W.depth < -3.9) g.visible = false;
      } else {
        // THE BREACH: speed-proof arc anchored to the rider, not a fixed point on
        // the road. Lead shrinks as the arc plays, so at any speed (slow, normal,
        // boost, controller) the crest crosses over the road ahead in camera view
        // and the rider passes under near the exit. Fixed-space anchoring let fast
        // riders pass the whale before it crested.
        const p = clamp(this.lift / 2.45, 0, 1), e = p * p * (3 - 2 * p);
        W.animate(dt, p);
        const v = clamp(riderV || 0, 0, 45);
        const lead0 = clamp(18 + v * .8, 30, 54), lead1 = clamp(6 + v * .22, 9, 15);
        let s = riderS + lead0 + (lead1 - lead0) * e;
        let u = side * (10.5 - 21 * e);
        let up = -2.6 + sin(Math.PI * Math.pow(clamp(p, 0, 1), .92)) * 10.2;
        // blend out of the linked-swim position so there is no teleport at lift
        if (!W.breachFrom) W.breachFrom = { ds: 11, u: this.lineU(riderS + 11) + side * 4.05, up: W.depth };
        const bk = sst(0, .16, p);
        if (bk < 1) { s = mix(riderS + W.breachFrom.ds, s, bk); u = mix(W.breachFrom.u, u, bk); up = mix(W.breachFrom.up, up, bk); }
        const s2 = s + 10, u2 = side * (10.5 - 21 * clamp(e + .32, 0, 1));
        const up2 = -2.6 + sin(Math.PI * Math.pow(clamp(p + .18, 0, 1), .92)) * 10.2;
        this.placeWhale(s, u, up, s2, u2, up2, side * .30 * sin(Math.PI * p));
        const marks = [.06, .34, .58, .86];
        while (W.sprayed < marks.length && p >= marks[W.sprayed]) {
          this.whaleSpray(s, clamp(u, -5.5, 5.5), W.sprayed === 1 || W.sprayed === 2 ? 120 : 80, 1.45);
          W.sprayed++;
        }
        if (p > .04 && p < .96 && this.dice() < dt * 90) this.whaleSpray(s, clamp(u, -5.5, 5.5), 3, 1.15);
        if (p >= 1) g.visible = false;
      }
    }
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
