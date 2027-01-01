// Wheels, wind, the slide and the knocks are made here; the FROSTLINE theme
// track plays over them, with the small procedural band kept only as a fallback.
import { clamp, sst } from './graphics-utils.js?v=20270101.15';
let A = null, out, N = {}, music, on = true, musicVol = 1;
const THEME_GAIN = .74; // Kabir asked slightly louder: +3.1 dB over the old .52, still peak-safe
let themeDuck = 1, duckTimer = null; // whale moments dip the theme so the call is clearly heard
let trackStateName = 'idle', trackSource = null, trackGain = null, trackAnalyser = null, trackBytes = null;
let whaleBytes = null, whaleBuf = null, whaleStateName = 'idle';
// fetch the theme bytes while the home screen idles, so ride start never waits on the network
export function preloadTrack() {
  if (!trackBytes) trackBytes = fetch(new URL('../assets/audio/frostline-theme.mp3?v=20270101.30', import.meta.url)).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).catch(() => null);
  if (!whaleBytes) whaleBytes = fetch(new URL('../assets/audio/whale-call.mp3?v=20270101.30', import.meta.url)).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).catch(() => null);
}
// Kabir-uploaded whale song MP3: decoded once after wake, idle-fetched on home; synth only on decode failure
async function loadWhale() {
  if (whaleBuf || whaleStateName === 'loading') return whaleBuf;
  whaleStateName = 'loading';
  try {
    preloadTrack();
    const buf = await whaleBytes; if (!buf) throw new Error('whale fetch failed');
    whaleBuf = await new Promise((resolve, reject) => { const p = A.decodeAudioData(buf, resolve, reject); if (p && p.then) p.then(resolve, reject); });
    whaleStateName = 'ready';
  } catch (e) { whaleStateName = 'fallback'; }
  return whaleBuf;
}
export const whaleState = () => whaleStateName;
function playWhaleMp3(gain = .5, rate = 1) {
  if (!A) return false;
  if (!whaleBuf) { loadWhale(); return false; }
  const src = A.createBufferSource(); src.buffer = whaleBuf; src.playbackRate.value = rate;
  const g = A.createGain(); g.gain.value = gain;
  src.connect(g); g.connect(out); src.start();
  return true;
}
function applyThemeGain(tc = .18) {
  if (A && trackGain) trackGain.gain.setTargetAtTime(THEME_GAIN * musicVol * themeDuck, A.currentTime, tc);
}
function duckTheme(seconds) {
  if (!A) return;
  themeDuck = .58; // theme dips 42% while the whale speaks
  applyThemeGain(.16);
  clearTimeout(duckTimer);
  duckTimer = setTimeout(() => { themeDuck = 1; applyThemeGain(.45); }, seconds * 1000);
}
const noise = (a, s = 2) => { const b = a.createBuffer(1, a.sampleRate * s, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
export function wake() {
  if (A) { A.resume?.(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; try { A = new C(); } catch (e) { return; }
  out = A.createGain(); out.gain.value = on ? .8 : 0; const comp = A.createDynamicsCompressor(); out.connect(comp); comp.connect(A.destination); N.buf = noise(A);
  const loop = (type, f, q) => { const s = A.createBufferSource(), b = A.createBiquadFilter(), g = A.createGain(); s.buffer = N.buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(0, Math.random() * 2); return { b, g }; };
  N.wind = loop('bandpass', 500, .6); N.roll = loop('lowpass', 210, .8); N.grit = loop('bandpass', 1500, 1.1); N.wet = loop('highpass', 4200, .4); N.slide = loop('bandpass', 2300, 3.2); N.edge = loop('bandpass', 320, 4);
  loadWhale(); music = A.createGain(); music.gain.value = .30; const lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; music.connect(lp); lp.connect(out); const dl = A.createDelay(1), fb = A.createGain(), wet = A.createGain(); dl.delayTime.value = .417; fb.gain.value = .34; wet.gain.value = .32; music.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(out); startTrack();
}
// The theme is the primary music. It runs straight into `out` (so the mute
// toggle, pause/visibility suspend and the compressor all apply) and bypasses
// the procedural band's delay echo. Gain .74 puts the -18.8 LUFS instrumental
// about 2.6 dB down before the .8 master, clear but under whale/SFX peaks.
// The procedural band only starts if the track cannot be fetched or decoded,
// so the game is never left silent and the two musics never compete.
async function startTrack() {
  if (trackStateName !== 'idle') return; trackStateName = 'loading';
  try {
    preloadTrack();
    const buf = await trackBytes;
    if (!buf) throw new Error('theme fetch failed');
    const audio = await new Promise((resolve, reject) => { const p = A.decodeAudioData(buf, resolve, reject); if (p && p.then) p.then(resolve, reject); });
    trackSource = A.createBufferSource(); trackSource.buffer = audio; trackSource.loop = true;
    trackGain = A.createGain(); trackGain.gain.setValueAtTime(0, A.currentTime);
    trackGain.gain.linearRampToValueAtTime(THEME_GAIN * musicVol * themeDuck, A.currentTime + 1.2);
    trackAnalyser = A.createAnalyser(); trackAnalyser.fftSize = 2048;
    trackSource.connect(trackGain); trackGain.connect(out); trackGain.connect(trackAnalyser);
    trackSource.start(); trackStateName = 'playing';
  } catch (e) { trackStateName = 'fallback'; band(); }
}
export const trackState = () => {
  let level = 0;
  if (trackAnalyser) { const d = new Float32Array(trackAnalyser.fftSize); trackAnalyser.getFloatTimeDomainData(d); level = Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length); }
  return { state: trackStateName, context: A ? A.state : 'none', muted: !on, gain: trackGain ? trackGain.gain.value : 0, level };
};
export const mute = v => { on = !v; if (out) out.gain.setTargetAtTime(on ? .8 : 0, A.currentTime, .05); };
export const setMusic = v => { musicVol = clamp(v, 0, 1); if (!A) return; if (trackGain) trackGain.gain.setTargetAtTime(THEME_GAIN * musicVol * themeDuck, A.currentTime, .08); if (music) music.gain.value = .30 * musicVol; };
export const quiet = q => { if (A) q ? A.suspend() : A.resume(); };
const set = (n, g, f) => { const t = A.currentTime; N[n].g.gain.setTargetAtTime(g, t, .06); if (f) N[n].b.frequency.setTargetAtTime(f, t, .08); };
export function ride(b, wet, dead) {
  if (!A) return; const v = b.v, k = clamp(v / 30), g = dead ? 0 : b.air ? 0 : 1; set('wind', dead ? .02 : .02 + .30 * k * k * (b.air ? 1.25 : 1), 380 + 1000 * k); set('roll', g * (.18 + .42 * k), 130 + 230 * k); set('grit', g * (.012 + .055 * k), 900 + 1500 * k); set('wet', g * wet * (.01 + .075 * k)); set('slide', g * b.slide * .26 * sst(6, 16, v), 1500 + 900 * k + 200 * Math.sin(b.time * 23)); set('edge', dead ? 0 : (b.edgeNoise || 0) * .8);
}
const env = (g, t, a, p, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(p, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
const hit = (type, f0, f1, p, d, to = out, t = A.currentTime) => { const o = A.createOscillator(), g = A.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, t, .004, p, d); o.connect(g); g.connect(to); o.start(t); o.stop(t + d + .05); };
const puff = (f, q, p, d, to = out, t = A.currentTime, type = 'bandpass') => { const s = A.createBufferSource(), b = A.createBiquadFilter(), g = A.createGain(); s.buffer = N.buf; b.type = type; b.frequency.value = f; b.Q.value = q; env(g, t, .003, p, d); s.connect(b); b.connect(g); g.connect(to); s.start(t, Math.random()); s.stop(t + d + .05); };
export function play(n, x = 0) {
  if (!A) return; const t = A.currentTime;
  if (n === 'pop') { puff(1700, 1.2, .55, .07); hit('triangle', 320, 90, .4, .09); puff(700, .7, .12, .5, out, t + .06); }
  else if (n === 'land') { hit('sine', 150, 52, .8, .16); puff(950, .9, .5, .10); puff(5200, .5, .18, .32); }
  else if (n === 'points') [0, 4, 7, 12].slice(0, 2 + x).forEach((s, i) => hit('triangle', 659 * 2 ** (s / 12), 659 * 2 ** (s / 12), .13, .26, out, t + i * .055));
  else if (n === 'crash') { hit('sine', 120, 34, 1, .34); puff(500, .6, .9, .28); puff(2400, 1.4, .4, .18, out, t + .09); }
  else if (n === 'knock') { hit('sine', 130, 48, .5 * x + .1, .14); puff(700, .7, .5 * x, .12); }
  else if (n === 'cones') { for (let i = 0; i < 4; i++) hit('triangle', 420 + 140 * i, 190, .28, .10, out, t + i * .045); }
  else if (n === 'bump') { hit('sine', 170, 70, .5, .12); puff(1200, 1, .25, .08); }
  else if (n === 'finish') [0, 4, 7, 11, 14, 19].forEach((s, i) => hit('triangle', 523 * 2 ** (s / 12), 523 * 2 ** (s / 12), .18, .9, out, t + i * .09));
  else if (n === 'horn') { for (const f of [392, 494]) hit('square', f, f * .97, .05, .42); }
  else if (n === 'tick') hit('triangle', 880, 880, .10, .08);
  // the Frostline: a rising breath when it wakes, a bright chime when the board catches it, a chord when it lifts
  else if (n === 'whaleCall') whaleCall();
  else if (n === 'whaleBreach') whaleBreach(x);
  else if (n === 'lineWake') { [0, 7, 12, 19, 24].forEach((s, i) => hit('sine', 294 * 2 ** (s / 12), 294 * 2 ** (s / 12), .075, 1.5, out, t + i * .10)); puff(4200, .5, .10, 1.4, out, t + .1, 'highpass'); }
  else if (n === 'lineLink') { const f = x ? 784 : 659; hit('triangle', f, f, .11, .22); hit('sine', f * 1.5, f * 1.5, .055, .34, out, t + .02); puff(6200, .7, .05, .2, out, t, 'highpass'); }
  else if (n === 'lineBreak') { hit('triangle', 440, 330, .10, .22); }
  else if (n === 'lineHeld') { [0, 4, 7, 12].forEach((s, i) => hit('triangle', 523 * 2 ** (s / 12), 523 * 2 ** (s / 12), .16, .55, out, t + i * .065)); hit('sine', 110, 70, .6, .4); }
  else if (n === 'linePerfect') { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => hit('triangle', 659 * 2 ** (s / 12), 659 * 2 ** (s / 12), .16, .8, out, t + i * .06)); hit('sine', 98, 60, .8, .55); puff(3600, .5, .16, 1.3, out, t, 'highpass'); }
}

// ---------- the snow whale: original synthesized song, rumble and breach ----------
// Mixed under the MP3 theme: call is soft and deep, rumble is felt more than heard,
// breach whoosh peaks below the music. Kabir can replace with a real recording later.
let whaleRumbleNodes = null;
export function whaleRumble(on) {
  if (!A) return; const t = A.currentTime;
  if (on && !whaleRumbleNodes) {
    const s = A.createBufferSource(); s.buffer = N.buf; s.loop = true;
    const b = A.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 110; b.Q.value = .6;
    const g = A.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .8);
    const o = A.createOscillator(); o.type = 'sine'; o.frequency.value = 39;
    const og = A.createGain(); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(.055, t + .8);
    s.connect(b); b.connect(g); g.connect(out); o.connect(og); og.connect(out);
    s.start(0, Math.random() * 2); o.start();
    whaleRumbleNodes = { s, o, g, og };
  } else if (!on && whaleRumbleNodes) {
    const w = whaleRumbleNodes; whaleRumbleNodes = null;
    w.g.gain.setTargetAtTime(0, t, .25); w.og.gain.setTargetAtTime(0, t, .25);
    setTimeout(() => { try { w.s.stop(); w.o.stop(); } catch (e) { } }, 1400);
  }
}
function whaleCall() {
  duckTheme(3.8);
  if (playWhaleMp3(.85, 1)) { puff(300, .5, .05, 2.0, out, A.currentTime, 'lowpass'); return; }
  const t = A.currentTime;
  const lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 720; lp.connect(out);
  const voice = (f0, f1, f2, peak, dur, delay, type = 'sine') => {
    const o = A.createOscillator(), g = A.createGain(), vib = A.createOscillator(), vg = A.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t + delay);
    o.frequency.exponentialRampToValueAtTime(f1, t + delay + dur * .55);
    o.frequency.exponentialRampToValueAtTime(f2, t + delay + dur);
    vib.frequency.value = 5.2; vg.gain.value = f0 * .028;
    vib.connect(vg); vg.connect(o.frequency);
    g.gain.setValueAtTime(.0001, t + delay);
    g.gain.exponentialRampToValueAtTime(peak, t + delay + dur * .38);
    g.gain.exponentialRampToValueAtTime(.0001, t + delay + dur);
    o.connect(g); g.connect(lp);
    o.start(t + delay); o.stop(t + delay + dur + .1);
    vib.start(t + delay); vib.stop(t + delay + dur + .1);
  };
  voice(196, 118, 147, .17, 2.3, 0);            // the long falling-rising call
  voice(392, 236, 294, .05, 2.3, 0);            // its octave ghost
  voice(147, 98, 123, .105, 1.7, 1.15);           // a softer answer, deeper
  puff(300, .5, .05, 2.0, lp, t, 'lowpass');     // snow shifting far below
}
function whaleBreach(perfect) {
  const t = A.currentTime;
  duckTheme(4.2);
  playWhaleMp3(.72, .92);
  // whoosh: filtered noise sweeping up then down as the body arcs over
  const s = A.createBufferSource(); s.buffer = N.buf; s.loop = true;
  const b = A.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = .9;
  b.frequency.setValueAtTime(260, t);
  b.frequency.exponentialRampToValueAtTime(1650, t + .85);
  b.frequency.exponentialRampToValueAtTime(380, t + 1.9);
  const g = A.createGain();
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(.30, t + .8);
  g.gain.exponentialRampToValueAtTime(.0001, t + 2.0);
  s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + 2.1);
  hit('sine', 74, 36, .55, 1.15, out, t + .1);                    // deep body boom
  puff(5200, .45, .20, .9, out, t + .55, 'highpass');             // snow burst at the crest
  puff(900, .6, .26, .7, out, t + 1.35);                          // landing spray
  const base = perfect ? 784 : 659;                               // launch chime
  [0, 4, 7, 12].forEach((n, i) => hit('triangle', base * 2 ** (n / 12), base * 2 ** (n / 12), .10, .8, out, t + .95 + i * .07));
  whaleCallSoft(t);
}
function whaleCallSoft(t) {
  const o = A.createOscillator(), g = A.createGain(), lp = A.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 640; lp.connect(out);
  o.type = 'sine';
  o.frequency.setValueAtTime(165, t + 1.5);
  o.frequency.exponentialRampToValueAtTime(110, t + 2.6);
  g.gain.setValueAtTime(.0001, t + 1.5);
  g.gain.exponentialRampToValueAtTime(.09, t + 2.0);
  g.gain.exponentialRampToValueAtTime(.0001, t + 2.9);
  o.connect(g); g.connect(lp); o.start(t + 1.5); o.stop(t + 3.0);
}

// IV V iii vi: the turn of chords half of all opening songs are built on
const CH = [[53, 57, 60, 64], [55, 59, 62, 64], [52, 55, 59, 62], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [48, 55, 59, 64], [48, 55, 60, 64]], BASS = [41, 43, 40, 45, 41, 43, 36, 48], TUNE = [[76, 0, 79, 0, 81, 79, 0, 76], [74, 0, 0, 79, 0, 74, 72, 0], [71, 0, 74, 0, 79, 0, 76, 74], [72, 0, 0, 76, 0, 72, 69, 0], [76, 0, 79, 0, 84, 83, 0, 79], [81, 0, 79, 0, 74, 0, 79, 0], [76, 0, 0, 72, 0, 0, 67, 0], [0, 0, 0, 0, 79, 81, 83, 0]];
function band() {
  const f = m => 440 * 2 ** ((m - 69) / 12), step = 60 / 104 / 2; let i = 0, next = A.currentTime + .15;
  const tone = (m, t, d, p, type, cut = 2400) => { const o = A.createOscillator(), o2 = A.createOscillator(), g = A.createGain(), b = A.createBiquadFilter(); o.type = o2.type = type; o.frequency.value = f(m); o2.frequency.value = f(m); o2.detune.value = 9; b.type = 'lowpass'; b.frequency.setValueAtTime(cut, t); b.frequency.exponentialRampToValueAtTime(cut * .35, t + d); env(g, t, .012, p, d); o.connect(b); o2.connect(b); b.connect(g); g.connect(music); o.start(t); o2.start(t); o.stop(t + d + .1); o2.stop(t + d + .1); };
  setInterval(() => { if (A.state !== 'running') { next = Math.max(next, A.currentTime + .1); return; } while (next < A.currentTime + .25) { const bar = (i >> 3) % 8, e = i % 8, loud = (i >> 6) % 4 > 0, t = next + (e % 2 ? step * .12 : 0); if (e === 0 || e === 3 || e === 6 && bar % 2) for (const m of CH[bar]) tone(m, t, .55, .085, 'triangle', 2600); if (e === 0 || e === 3 || e === 5) tone(BASS[bar], t, .42, .30, 'triangle', 700); const m = TUNE[bar][e]; if (m && loud) tone(m, t, .5, .11, 'sine', 5000); if (!loud && e % 2 === 0) tone(CH[bar][(i >> 1) % 4] + 12, t, .4, .07, 'sine', 4000);
    if (e === 0 || e === 5) hit('sine', 135, 44, .75, .17, music, t); if (e === 2 || e === 6) puff(1900, .7, .32, .13, music, t); puff(8200, .8, e % 2 ? .10 : .055, .035, music, t, 'highpass'); i++; next += step; } }, 60);
}
// the tools above, for whoever makes sounds of their own
export const kit = () => A && { A, out, hit, puff, env, N };
