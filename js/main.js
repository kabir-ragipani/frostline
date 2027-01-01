// Puts it together: loads a road, draws each picture, listens to the keys.
import { THREE, U, COMMON_F, WETNESS, mat, floor, clamp, mix, sst, sin, cos, abs, max, min, exp, hypot, rng, hex, D2R, ease, wob } from './graphics-utils.js?v=20270101.15';
import { COURSES } from './course-data.js?v=20270101.22';
import { RHW, START, GATE, SPAN } from './course-path.js?v=20270101.15';
import { skyMesh, full, CAM } from './sky-renderer.js?v=20270101.15';
import { CLEAR } from './roadside-plants.js?v=20270101.15';
import { Path, Endless, World, Game, Things, bakeSky, bakePlants, prepare, stage } from './world-builder.js?v=20270101.15';
import { Rider, people } from './skater-model.js?v=20270101.15';
import { autopilot } from './skate-game.js?v=20270101.15';
import { Specks, vehicles } from './road-effects.js?v=20270101.15';
import * as snd from './sound-engine.js?v=20270101.31';
import { NAMES, WHO, LOOKS, sane, dice } from './wardrobe-data.js?v=20270101.15';
import { quick } from './cloth-dynamics.js?v=20270101.15';
import { Locker } from './wardrobe-ui.js?v=20270101.15';
import { relight, SunMap } from './lighting.js?v=20270101.15';
import { Lens } from './camera-lens.js?v=20270101.15';
import { fence, aside, clearly } from './roadside-hazards.js?v=20270101.15';
import { bakeGround, pictures } from './terrain-renderer.js?v=20270101.15';
import { Glow } from './skateboard-wheels.js?v=20270101.15';
import { lamps } from './night-lighting.js?v=20270101.15';
import { Flakes } from './snow-effects.js?v=20270101.15';
import { Friends, isCode } from './friend-racing.js?v=20270101.15';
import { Phone } from './mobile-controls.js?v=20270101.23';
import * as keys from './keyboard-controls.js?v=20270101.15';
import { initPhoneController } from './phone-controller-host.js?v=20270101.31';
import { icon } from './ui-icons.js?v=20270101.15';
import { Frostline, today as flToday, loadProfile as flLoad, record as flRecord, rankOf as flRank } from './frostline-event.js?v=20270101.31';
const $ = id => document.getElementById(id), kept = {}, store = { get(k) { try { return kept[k] ?? JSON.parse(localStorage.getItem('FROSTLINE-' + k)) ?? null; } catch (e) { return kept[k] ?? null; } }, set(k, v) { kept[k] = v; try { localStorage.setItem('FROSTLINE-' + k, JSON.stringify(v)); } catch (e) { } } };
const coarse = matchMedia('(pointer:coarse)').matches, calm = matchMedia('(prefers-reduced-motion:reduce)').matches, lite = coarse, FAR = lite ? 300 : 430;
const R = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance', stencil: false }); R.outputColorSpace = THREE.LinearSRGBColorSpace; R.info.autoReset = false;
const C = new THREE.PerspectiveCamera(62, 1, .12, 1500), MC = new THREE.PerspectiveCamera(); MC.matrixAutoUpdate = false; MC.matrixWorldAutoUpdate = false;
const scene = new THREE.Scene(), sky = skyMesh(); scene.add(sky); scene.matrixWorldAutoUpdate = true;
const mirror = { value: null }, res = { value: new THREE.Vector2(1, 1) };
let scale = 1, main, mir, phone = null;   // phone: thumbs, tilting and how fine the picture is, on phones and tablets only
let qualityMul = 1, steerK = 1, musicVol = 1;   // settings: picture sharpness, keyboard lean, theme volume
const lens = new Lens(R, lite, calm), VEIL = new THREE.Color();
function size() {
  const w = innerWidth, h = innerHeight, d = phone ? phone.dots(w, h) : min(devicePixelRatio || 1, 1.75) * scale * qualityMul; const out = min(devicePixelRatio || 1, phone ? max(d, min(2, phone.q.d * 1.35)) : 2); R.setPixelRatio(1); R.setSize(Math.round(w * out), Math.round(h * out), false); const W = max(2, Math.round(w * d)), H = max(2, Math.round(h * d)); for (const t of [main, mir]) { t?.depthTexture?.dispose(); t?.dispose(); }
  main = lens.target(W, H, phone ? phone.q.ms : 4); lens.size(W, H, w / h); mir = new THREE.WebGLRenderTarget(W * (phone ? phone.q.mir : .66) | 0, H * (phone ? phone.q.mir : .66) | 0, { samples: coarse ? 0 : 4 }); mirror.value = mir.texture; res.value.set(W, H); C.aspect = w / h; C.updateProjectionMatrix(); frameOffset(); if (game && me && !busy) draw();
}
// who rides (me), who is raced (foe), and what both of them wear
// Kabir is the main character: the Gen Z rider (alex slot), default first character.
if (!store.get('main-kabir-genz')) { store.set('who', 'alex'); store.set('look2-alex', LOOKS.alex[0].o); store.set('main-kabir-genz', 1); }
if (!store.get('mikasa-pink-black')) { store.set('look2-hero', LOOKS.hero[0].o); store.set('mikasa-pink-black', 1); }
if (!store.get('sara-white-jacket')) { store.set('look2-girl', LOOKS.girl[0].o); store.set('sara-white-jacket', 1); }
if (!store.get('krish-green-jacket')) { store.set('look2-krish', LOOKS.krish[0].o); store.set('krish-green-jacket', 1); }
if (!store.get('kabir-face-blue')) { store.set('who', 'alex'); store.set('look2-alex', LOOKS.alex[0].o); store.set('kabir-face-blue', 1); }
let who = WHO.includes(store.get('who')) ? store.get('who') : 'alex'; const crew = {}, other = () => who === 'alex' ? 'girl' : 'alex', wearing = Object.fromEntries(WHO.map(w => [w, sane(w, store.get('look2-' + w))]));
let shop = null, mode = 'load', play = store.get('mode') === 'endless' ? 'endless' : 'race', course = COURSES.find(c => c.id === store.get('course')) || COURSES[0], path, world, game, me, foe, things, specks = new Specks(), skyT, sheetT, busy = false, flash = 0, veil = 0, paused = false, race = null, wild = null;
const glow = new Glow(), flakes = new Flakes(lite); scene.add(specks.mesh, glow.mesh, flakes.mesh);
// the Snow Surprise: the Frostline wakes in the snow, and what is made of it on this ride
const frost = new Frostline(store); scene.add(frost.group); let runCov = 0, runFlow = 0, runBest = null, runHeld = 0, runReached = false;
// on the opening and closing pictures she stands beside the words, not behind them
const shift = { x: 0, y: 0 }, frameOffset = (dt = 0) => { const w = innerWidth, h = innerHeight, wide = w > h * 1.1, t = shop || net?.lobby && mode === 'title' ? wide ? [(min(452, w * (h > 520 ? .46 : .54)) + 20) / 2 / w, 0] : [0, (min(h * .56, 620) + 10) / 2 / h] : mode === 'title' ? wide ? [-.13, 0] : [0, .05] : mode === 'crash' && (game.endless || h < 520) ? wide ? [-.2, 0] : [0, .24] : mode === 'done' ? wide ? [-.17, .02] : [0, .20] : [0, 0], k = dt ? 1 - exp(-2.4 * dt) : 1; shift.x += (t[0] - shift.x) * k; shift.y += (t[1] - shift.y) * k; if (abs(shift.x) + abs(shift.y) > .001) C.setViewOffset(w, h, w * shift.x, h * shift.y, w, h); else if (C.view?.enabled) C.clearViewOffset(); };
const tell = (t, f) => { $('loadt').textContent = t; $('bar').style.transform = `scaleX(${f})`; };
const fail = (t, s) => { $('load').classList.add('fail'); $('loadt').textContent = t; $('loadsub').textContent = s; };
const rest = () => new Promise(r => setTimeout(r, 16));
let slowT = 0, net = null;
// everybody else on the road: the rival, or friends
const solo = { get rider() { return foe; }, get b() { return game.r; } }, pack = () => net?.racing ? net.riders : net?.on ? net.pack.map(m => ({ rider: m.rider, b: game.b })) : foe ? [solo] : [];
let landT = null, sunMap = null;   // what the land is made of, and what stands in the sun's way
const WHITEN = new THREE.Color(1, 1, 1);
Object.assign(stage, { R, C, lite, calm, coarse, me: () => me, foe: () => foe, pack: () => pack(), game: () => game, things: () => things, world: () => world, mode: () => mode, paused: () => paused, shop: () => shop, pop: (...a) => pop(...a) });
async function load(c, first) {
  if (net?.on && !net.lobby) net.leave(true); busy = true; course = c; store.set('course', c.id); $('load').classList.remove('off'); tell('Warming up', .05); await rest(); await rest();
  if (first) { slowT = setTimeout(() => { if (mode === 'load') $('loadt').textContent = 'Still loading…'; }, 30000); let a = 0, b = 0; const on = () => tell('Riders incoming', .05 + (a * .7 + b * .3) * .4); quick(lite); await Promise.all([people(f => { a = f; on(); }, wearing, [who, other()]), vehicles(f => { b = f; on(); })]); }
  for (const st of [race, wild]) if (st) { scene.remove(st.world.group, st.things.group); st.world.dispose(); st.things.dispose(); st.wet?.drop(); } race = wild = null; skyT?.dispose(); sheetT?.dispose();
  const az = c.sunAz * D2R, el = c.sunEl * D2R; U.uSun.value.set(sin(az) * cos(el), sin(el), -cos(az) * cos(el)); U.uHaze.value.set(c.haze); U.uHazeK.value = c.hazeK; U.uShade.value.set(c.shade); U.uLight.value.set(c.light); U.uWet.value = c.wet; U.uDark.value = U.uAurora.value = c.dark || 0; U.uLampN.value = c.lamps ? 8 : 0; U.uSnow.value = c.snow || 0;
  await prepare(c); U.uUmbra.value.set(...(c.umbra || [.089, .104, .176]));   // the colour of the shadows
  tell('Painting the sky', .5); await rest(); skyT = bakeSky(R, c, min(R.capabilities.maxTextureSize, phone ? phone.level < 2 ? 6144 : 4096 : 8192)); sky.material.uniforms.uSky.value = U.uSkyT.value = skyT.texture;
  await pictures(); landT?.dispose(); landT = bakeGround(R, lite); sunMap?.dispose(); sunMap = relight(c) ? new SunMap(lite) : null;
  tell('Shaping the road', .7); await rest(); sheetT = bakePlants(R, c); const P = new Path(c), w = new World(R, P, c, sheetT.texture, mirror, res, lite, landT), wet = soak(P);
  tell('Finishing touches', .9); await rest(); const g = new Game(P, c); if (!me) { for (const w of [who, other()]) arrive(w, P); me = crew[who]; foe = crew[other()]; } use(race = { path: P, world: w, game: g, things: new Things(g, P), wetAt: wet }); drawMap(); busy = false; again(true); if (play === 'endless') ready(); tell('', 1); R.compile(scene, C);
}
// the race and the road without an end are two stages under one sky, and only one of them is in the picture
function use(st) { if (world) scene.remove(world.group, things.group); ({ path, world, game, things, wetAt } = st); scene.add(world.group, things.group); me.path = foe.path = path; frost.setup(path, course, flToday()); }
// the road without an end is built when it is first asked for, and then used again for every ride: each one gets a road of its own
function ready() {
  if (!race || wild?.set) return; if (!wild) { const P = new Endless(course), w = new World(R, P, course, sheetT.texture, mirror, res, lite, landT), g = new Game(P, course), wet = puddles(P); wild = { path: P, world: w, game: g, things: new Things(g, P), wetAt: wet.at, wet }; }
  const { path: P, world: w } = wild, first = !w.chunks.length; P.restart(window.__seed ?? (Math.random() * 2 ** 31 | 0)); w.restart(); w.grow(START, FAR); wild.game.reset(); wild.wet.clear(); if (first) for (const g of [w.group, wild.things.group]) R.compile(g, C, scene); wild.set = true;
}
function again(title) { game.fair = !title; game.reset(); if (title) for (const c of game.cars) c.off = true; things.reset(game); me.reset(); foe.reset(); specks.list.length = 0; runCov = runFlow = runHeld = 0; runBest = null; runReached = false; frost.reset({ endless: !!game.endless, finish: game.endless ? 0 : path.finish, enabled: !title && !(net && net.on) }); hintJ = hintS = false; for (const id of ['end', 'crash', 'hold']) $(id).classList.add('off'); paused = false; pop(''); held = null; veil = 0; shown = 0; best = record(course, 'p'); beaten = 0; flash = title ? 1 : .55; if (!title) { game.opening = false; mode = 'ride'; dress('ride'); phone?.begin(); if (!store.get('rode')) $('tip').classList.remove('off'); } }
let preloaded = false;
function idlePreload() {
  if (preloaded) return; preloaded = true;
  const go = async () => { if (mode !== 'title') { setTimeout(go, 3000); return; } snd.preloadTrack(); for (const w of WHO) { if (mode !== 'title') { setTimeout(go, 3000); return; } if (!crew[w]) await call(w); } };
  if (window.requestIdleCallback) requestIdleCallback(() => setTimeout(go, 400), { timeout: 4000 });
  else setTimeout(go, 1500);
}
function title() { mode = 'title'; idlePreload(); if (later) { use(race); choose(later); later = null; } use(race); again(true); game.opening = true; dress('title'); $('tip').classList.add('off'); frameOffset(); cards(); }
function start() { if (busy || shop || net.on) return; if (phone && !phone.first(start)) { snd.wake(); return; } begin(); }
// LIGHTNING flow: Ride = laptop fullscreen console + QR for the phone controller,
// with Play on laptop right there in the panel. Direct touch play stays direct.
let padPending = false;
const goFullscreen = () => { try { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); } catch {} };
function rideFlow() {
  if (busy || shop || net.on) return;
  snd.wake(); snd.play('tick');
  if (coarse) { start(); return; } // playing on the phone itself: touch controls, no QR
  goFullscreen();
  if (typeof pad !== 'undefined' && pad.connected) { pad.hide(); start(); return; }
  padPending = true; pad.wantFullscreen = true; pad.show();
}
function begin() { snd.wake(); snd.quiet(false); if (play === 'endless') { ready(); wild.set = false; use(wild); } else use(race); again(false); frameOffset(); }
const dress = n => { document.body.className = n + (n !== 'title' && game?.endless ? ' endless' : '') + (net?.on ? ' friends' : ''); };
// race or endless: chosen on the opening picture, remembered for the next visit
function setMode(m) { play = m === 'endless' ? 'endless' : 'race'; store.set('mode', play); cards(); if (play === 'endless' && !busy && mode === 'title') setTimeout(() => { if (play === 'endless' && mode === 'title' && !busy) ready(); }, 60); }

// ---------- skater & board: the ride goes on behind the screen, and the camera comes close to what is being chosen
// somebody steps in: the third skater is only fetched when she is asked for
function arrive(w, P = path) { crew[w] = new Rider(w, P, wearing[w]); scene.add(crew[w].group); }
async function call(w) { if (crew[w]) return true; try { await people(() => {}, wearing, [w]); } catch (e) { return false; } if (!crew[w]) { arrive(w); crew[w].group.visible = false; } return true; }
async function pick(w) { const ok = await Promise.all([call(w), call(w === 'alex' ? 'girl' : 'alex')]); if (!ok[0] || !ok[1]) return false; if (mode === 'title') choose(w); else later = w; return true; }
let later = null;   // she came while somebody was riding: she steps in when the menu is back
function choose(w) { for (const k in crew) crew[k].group.visible = false; who = w; store.set('who', w); me = crew[who]; foe = crew[other()]; me.path = foe.path = path; me.group.visible = true; me.thin(0); me.reset(); foe.reset(); if (mode === 'title') cards(); paintRider(); }
const locker = new Locker($('shop'), { who: () => who, look: w => wearing[w], tick: () => { snd.wake(); snd.play('tick'); }, pick, focus: t => { shop = t; eye.az = null; flipT = 1.6; }, done: () => leave(),
  save: async (w, o) => { const now = wearing[w] = sane(w, o); const ok = await crew[w].wear(now); if (ok) store.set('look2-' + w, now); else if (ok === false && wearing[w] === now) wearing[w] = { ...crew[w].outfit }; return ok; } });
function enter() { if (busy || mode !== 'title') return; snd.wake(); snd.play('tick'); eye.on = 0; dress('title shop'); locker.open(); }
function leave() { if (!shop) return; snd.play('tick'); shop = null; dress('title'); if (net.on) { net.show(); net.changed(); return; } cards(); $('ride').focus({ preventScroll: true }); }
// what each page of the screen looks at: degrees round from behind, degrees up, metres of height and width to show, metres above the board
const VIEWS = { look: [152, 4, .50, .44, 'head', -.03], hat: [146, 9, .56, .48, 'head', .02], top: [150, 6, 1.30, 1.15, 'pel', .22], leg: [140, 6, 1.20, .95, 'pel', -.36], feet: [128, 13, .62, .80, 'deck', .10], board: [104, 3, 1.15, 1.15, 'deck', .26] };
const eye = { az: null, el: 0, d: 3, spin: 0, on: 0, at: new THREE.Vector3(), grab: null }; let flipT = 0;
function fitting(dt) {
  const [az, el, H, W, at, up] = VIEWS[shop], w = innerWidth, h = innerHeight, wide = w > h * 1.1, tan = Math.tan(17 * D2R), fv = wide ? .90 : (h - min(h * .56, 620) - 10) / h * .92, fh = wide ? (w - min(452, w * (h > 520 ? .46 : .54)) - 20) / w * .9 : .94, d = max(H / (2 * tan * fv), W / (2 * tan * (w / h) * fh));
  if (eye.az === null) { eye.az = az; eye.el = el; eye.spin = 0; } if (!eye.on) { eye.d = d; eye.yaw = eye.az; eye.pitch = eye.el; } const first = !eye.on, k = first ? 1 : 1 - exp(-7 * dt); if (!eye.grab && !eye.spin && !calm && at === 'pel') eye.az += dt * 16;
  eye.d += (d - eye.d) * k; eye.yaw += (eye.az - eye.yaw) * k; eye.pitch += (eye.el - eye.pitch) * k; eye.on = 1;
  const b = game.b, q = path.place(b.s, b.u, 0), c = new THREE.Vector3(q.x, q.y + (b.y || 0) + up, q.z); if (at !== 'deck') { c.copy(at === 'head' ? me.headW : me.pelW); c.y += up; } c.x -= q.x; c.y -= q.y; c.z -= q.z; eye.at.lerp(c, first ? 1 : 1 - exp((at === 'pel' ? -10 : -20) * dt)); c.copy(eye.at).add(q);
  const a = path.at(b.s).h + eye.yaw * D2R, e = eye.pitch * D2R, x = c.x - sin(a) * cos(e) * eye.d, z = c.z + cos(a) * cos(e) * eye.d; C.position.set(x, max(c.y + sin(e) * eye.d, path.ground(x, z, b.s).y + .14), z); C.up.set(0, 1, 0); C.lookAt(c); C.fov = 34; C.updateProjectionMatrix(); C.updateMatrixWorld();
}
$('c').addEventListener('pointerdown', e => { if (!shop) return; eye.grab = { x: e.clientX, y: e.clientY, id: e.pointerId }; eye.spin = 1; try { $('c').setPointerCapture(e.pointerId); } catch (_) { } });
$('c').addEventListener('pointermove', e => { const g = eye.grab; if (!g || g.id !== e.pointerId) return; eye.az -= (e.clientX - g.x) * .45; eye.el = clamp(eye.el + (e.clientY - g.y) * .2, -4, 50); g.x = e.clientX; g.y = e.clientY; });
for (const n of ['pointerup', 'pointercancel']) $('c').addEventListener(n, () => { eye.grab = null; });

// ---------- keys and thumbs
const key = {}; let jumpQ = 0, hintJ = false, hintS = false;
keys.setup({ store, tick: () => { snd.wake(); snd.play('tick'); } });
let goQ = false; const go = () => { if (mode === 'title') start(); else if (mode === 'crash' && crashT > .3) goQ = true; else if (mode === 'done' && doneT > 1.2) start(); };
function pause(v = !paused) { if (net?.on) { if (mode === 'ride' || mode === 'crash') net.menu(!net.held2); return; } if (mode !== 'ride') return; paused = v; $('hold').classList.toggle('off', !v); document.body.classList.toggle('held', v); snd.quiet(v); if (!v) phone?.begin(); }
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (net?.on && !shop && (net.lobby || e.code === 'Enter' || ['a', 'q'].includes(keys.act(e.code)) || mode === 'done')) return; if (e.repeat && e.code === 'Enter') { e.preventDefault(); return; } if (shop) { if (e.code === 'Escape') { e.preventDefault(); leave(); } return; } const k = keys.act(e.code); if (e.metaKey || e.ctrlKey || e.altKey) return; const enter = e.code === 'Enter' || e.code === 'Space'; if (enter && (mode !== 'ride' || paused) && document.activeElement?.matches(':is(button,a):focus-visible:not(#pz)')) return; if (k || enter) e.preventDefault(); if (e.repeat) return;
  if (paused) { if (k === 'p' || enter && !['a', 'q', 'm'].includes(k)) { pause(false); return; } if (!['a', 'q', 'm'].includes(k)) return; }
  if (k) key[k] = true; if (mode === 'title' && ['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(e.code)) { snd.play('tick'); setMode(play === 'race' ? 'endless' : 'race'); return; } if (mode === 'title') { const i = COURSES.indexOf(course), w = { ArrowLeft: 'l', ArrowRight: 'r' }[e.code] || k; if ((w === 'l' || w === 'r') && !busy) { snd.play('tick'); load(COURSES[(i + (w === 'r' ? 1 : COURSES.length - 1)) % COURSES.length]).then(title); } } if (k === 'j' && mode === 'ride') jumpQ = .16; if (e.code === 'Space' && mode !== 'ride') { if (k) key[k] = false; go(); return; } if (e.code === 'Enter') go(); if (k === 'a' && mode !== 'title' && mode !== 'load') start(); if (k === 'q' && mode !== 'load' && mode !== 'title' && (mode !== 'ride' || paused)) { snd.quiet(false); title(); } if (k === 'p') pause(); if (k === 'm') sound(); });
addEventListener('keyup', e => { const k = keys.act(e.code); if (k) key[k] = false; if (e.key === 'Meta') for (const n in key) key[n] = false; }); addEventListener('blur', () => { for (const k in key) key[k] = false; if (mode === 'ride' && !window.__keep && !net?.on) pause(true); });
let muted = store.get('mute') || false;
const paintSound = () => { for (const b of [$('snd'), $('hs'), $('holdSound')]) if (b) { b.setAttribute('aria-pressed', String(!muted)); b.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on'); } const l = $('sndLabel'); if (l) l.textContent = muted ? 'Off' : 'On'; };
const sound = () => { muted = !muted; store.set('mute', muted); snd.mute(muted); paintSound(); syncSettings(); };
$('snd').onclick = sound; snd.mute(muted); paintSound();
addEventListener('click', e => { if (e.detail && document.activeElement?.tagName !== 'INPUT') document.activeElement?.blur?.(); }); $('ride').onclick = rideFlow; $('shopb').onclick = enter; $('again').onclick = start; $('retry').onclick = start; for (const b of document.querySelectorAll('.menu')) b.onclick = () => { snd.quiet(false); if (net.on) { net.menu(false); if (net.room?.host) net.home(); else net.leave(); return; } title(); }; $('go').onclick = () => { if (net.on) net.menu(false); else pause(false); }; $('over').onclick = start; $('holdRestart').onclick = () => { if (net.on) return; snd.play('tick'); start(); }; $('holdSound').onclick = sound; $('hs').onclick = sound; $('loadRetry').onclick = () => location.reload(); $('pz').onclick = () => pause(true); $('pz').onpointerdown = e => { if (e.pointerType !== 'mouse') { e.preventDefault(); pause(true); } };
document.addEventListener('visibilitychange', () => { if (window.__keep) return; if (document.hidden) { if (mode === 'ride' && !net?.on) pause(true); else snd.quiet(true); } else if (!paused) snd.quiet(false); });
$('crash').addEventListener('pointerdown', e => { if (coarse && !e.target.closest('button,a')) go(); });
for (const b of document.querySelectorAll('#modes button')) b.onclick = () => { snd.play('tick'); setMode(b.dataset.m); };
// the best time (t) or the best endless score (p) on a road. anything else that was stored there is ignored
const record = (c, f) => { const t = store.get((f === 't' ? 'best2-' : 'endless-') + c.id); return t && Number.isFinite(t[f]) ? t : null; };
const MOTIF = { yukiakari: 'snow', yozora: 'aurora' };
function cards() {
  $('mrace').textContent = 'Race vs. ' + NAMES[other()];
  for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-pressed', b.dataset.m === play);
  const el = $('roads');
  el.replaceChildren(...COURSES.map(c => {
    const b = document.createElement('button'), n = document.createElement('b'), j = document.createElement('i'), s = document.createElement('span'), art = document.createElement('span'), sel = document.createElement('span'), t = record(c, play === 'race' ? 't' : 'p');
    b.type = 'button'; b.dataset.id = c.id; b.setAttribute('aria-pressed', c === course);
    art.className = 'art'; art.innerHTML = icon(MOTIF[c.id] || 'flag', 'ic motif');
    sel.className = 'sel'; sel.innerHTML = icon('check');
    n.textContent = c.name; j.textContent = c.tagline; j.lang = 'en'; s.className = 'best';
    b.setAttribute('aria-label', c.tagline + ' — ' + c.name + (t ? (play === 'race' ? ', best ' + clock(t.t) : ', best ' + num(t.p)) : ''));
    if (t) s.innerHTML = icon('timer') + '<span>' + (play === 'race' ? clock(t.t) : num(t.p)) + '</span>';
    b.style.setProperty('--a', c.sky[1]); b.style.setProperty('--b', c.sky[3]); b.style.setProperty('--c', c.line);
    b.append(art, sel, j, n, s);
    b.onclick = () => { if (busy) return; if (c === course) return start(); snd.play('tick'); load(c).then(title); };
    return b;
  }));
  flCards();
}
const num = n => Math.round(n).toLocaleString(), far = m => m < 1000 ? floor(max(0, m)) + ' m' : (floor(m / 100) / 10).toFixed(1) + ' km', ridden = s => max(0, s - START * clamp((GATE - s) / (GATE - START)));   // ridden: metres from the start, so that the first gate reads 1.0 km
const clock = t => { t = Math.round(t * 10) / 10; const m = t / 60 | 0, s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };

// ---------- words and numbers
let popT = 0, held = null; const pop = (a, b = '', cls = '') => { const p = $('pop'); if (!a) { p.className = 'hud off'; popT = 0; return; } p.firstChild.textContent = a; p.lastChild.textContent = b; p.className = 'hud ' + cls; p.style.animation = 'none'; p.offsetWidth; p.style.animation = ''; popT = 1.5; };
let shown = 0, best = null, beaten = 0, doneT = 0, crashT = 0, mapF; const say = t => { $('say').textContent = t; };
function drawMap() { const P = [], n = 90, a = {}; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i <= n; i++) { path.at(START + (path.finish - START) * i / n, a); P.push([a.x, a.z]); x0 = min(x0, a.x); x1 = max(x1, a.x); z0 = min(z0, a.z); z1 = max(z1, a.z); } const k = min(104 / (x1 - x0), 172 / (z1 - z0)), ox = 60 - (x0 + x1) / 2 * k, oz = 94 - (z0 + z1) / 2 * k; mapF = (s, el) => { path.at(clamp(s, START, path.finish), a); el.setAttribute('cx', a.x * k + ox); el.setAttribute('cy', a.z * k + oz); }; const d = P.map(p => (p[0] * k + ox).toFixed(1) + ',' + (p[1] * k + oz).toFixed(1)).join(' '); for (const e of document.querySelectorAll('#map polyline')) e.setAttribute('points', d); mapF(path.finish, $('mf')); }
const WHY = { edge: ['Off course!', 'Cross the white line and wipe out.'], fast: ['Too fast for this turn!', coarse ? 'Ease off the right control or slide.' : 'Ease off {t} or slide through the turn.'], cut: ['Too tight!', 'Your wheels clipped the inside edge.'], landed: ['Missed the landing!', 'Land inside the white line.'], car: ['Crash!', 'Watch for traffic in both lanes'], barrier: ['Wipeout!', 'Jump the barrier or ride around it.'], rock: ['Wipeout!', 'Jump the rock or ride around it.'] };
function events() {
  for (const e of game.events) { const [n] = e; if (mode === 'title') { continue; }
    if (n === 'points') { let [, name, p, k, kind] = e; if (game.b.air) { held = { name, p: p + (held?.p || 0), kind }; snd.play('points', k); continue; } if (held && kind === 'trick') { name = held.name; p += held.p; } held = null; if (name === 'Passed rival') name = 'Passed ' + NAMES[other()]; pop(name, '+' + p.toLocaleString() + (k > 1 ? '  ×' + k : ''), kind); snd.play('points', k); } else if (n === 'edge') { if (popT < .4) pop('Watch the edge!', 'Stay inside the course markers.', 'warn'); }
    else if (n === 'gate') { pop('Checkpoint ' + e[1], '+' + num(e[2]), 'trick'); snd.play('finish'); }
    else if (n === 'crash') { const v = game.crash; me.tumble(v.vel, v.spin, v.s); snd.play('crash'); mode = 'crash'; dress('crash'); const w = WHY[e[1]] || WHY.edge; pop(''); $('cw').textContent = w[0]; $('cy').textContent = (course.snow ? w[1].replace('white line', 'orange line') : w[1]).replace('{t}', keys.name('t')); if (game.endless) tally(ridden(v.s)); else if (net.racing) { net.menu(false); $('cs').textContent = 'Back in the race shortly.'; } else $('cs').textContent = num(game.score) + ' points, ' + Math.round(clamp((v.s - START) / (path.finish - START)) * 100) + '% complete'; $('tip').classList.add('off'); burst(v); crashT = 0; goQ = false; flResult('cre'); say(w[0] + ' ' + (game.endless ? num(game.score) + ' points.' : $('cy').textContent)); }
    else if (n === 'finish' && net.racing) { mode = 'done'; doneT = 0; net.menu(false); dress('done'); snd.play('finish'); say(net.finish() + ' Final time: ' + clock(game.done.t)); }
    else if (n === 'finish') { mode = 'done'; doneT = 0; dress('done'); snd.play('finish'); const d = game.done, b = record(course, 't'), rec = !b || d.t < b.t; if (rec) store.set('best2-' + course.id, { t: d.t, p: Math.round(game.score) }); $('ew').textContent = d.won ? `You beat ${NAMES[other()]}!` : NAMES[other()] + ' wins!'; $('et').textContent = clock(d.t); $('etn').textContent = rec ? 'New best time' : 'Best time: ' + clock(b.t); $('ep').textContent = Math.round(game.score).toLocaleString(); $('epn').textContent = d.bonus ? 'pts +' + d.bonus.toLocaleString() + ' speed bonus' : 'points'; $('en').textContent = game.jumps; $('enn').textContent = game.jumps === 1 ? 'trick landed' : 'tricks landed'; say($('ew').textContent + ' Final time: ' + clock(d.t)); store.set('rode', 1); flResult('end'); }
    else snd.play(n, 1); if (n === 'land') splash(1); if (n === 'pop') { splash(.5); hintJ = true; if ($('pop').className.includes('warn')) pop(''); } }
  game.events.length = 0;
}
// ---------- the Frostline: what the line says, what it pays, and what the screen shows
function recordLine(d) {
  flRecord(store, { score: d.score, cov: d.cov, held: d.held });
  const p = flLoad(store), r = flRank(p.total), t = flToday();
  if ($('jamStreak')) { $('jamStreak').textContent = p.streak > 0 ? p.streak + '-day streak' : 'New streak today'; $('jamStreak').classList.toggle('on', p.streak > 0); }
  if ($('jamBest')) $('jamBest').textContent = num(p.day.best);
  if ($('jamRank')) { $('jamRank').textContent = r.name; $('jamRankBar').style.transform = 'scaleX(' + r.frac.toFixed(3) + ')'; $('jamRankNext').textContent = r.next ? r.next : 'the summit'; }
  $('jamName').textContent = t.name;
}
function lineEvents() {
  for (const e of frost.events) {
    if (e[0] !== 'line') continue; const n = e[1], d = e[2] || {};
    if (n === 'wake') { runReached = true; pop('SOMETHING WAKES IN THE SNOW', 'Ride the light — wake it', 'frost-wake'); snd.play('lineWake'); }
    else if (n === 'link') snd.play('lineLink', 1);
    else if (n === 'relink') snd.play('lineLink', 0);
    else if (n === 'break') snd.play('lineBreak');
    else if (n === 'whaleCall') snd.play('whaleCall');
    else if (n === 'whaleRumble') snd.whaleRumble(!!d.on);
    else if (n === 'whaleBreach') snd.play('whaleBreach', d.perfect ? 1 : 0);
    else if (n === 'done') {
      runCov = max(runCov, d.cov); runFlow += d.score; if (!d.missed && d.held) runHeld++;
      if (d.perfect) { pop(d.breach ? 'PERFECT LINE — THE WHALE BREACHES!' : 'PERFECT LINE', '+' + num(d.score) + ' flow', 'frost-perfect'); flash = max(flash, .42); snd.play('linePerfect'); }
      else if (d.held) { pop(d.breach ? 'THE SNOW WHALE BREACHES!' : 'HELD THE LINE', '+' + num(d.score) + ' flow', 'frost-held'); flash = max(flash, .2); snd.play('lineHeld'); }
      else if (!d.missed && d.breach) { pop('THE SNOW WHALE BREACHES!', '+' + num(d.score) + ' flow', 'frost-held'); flash = max(flash, .2); }
      else if (!d.missed) { pop('THE LINE SLIPPED', 'Catch it again', 'warn'); snd.play('lineBreak'); }
      if (!runBest || d.cov > runBest.cov) runBest = d; if (!d.missed) recordLine(d);
    }
  }
}
let flEls = null, flWas = {};
function flHud() {
  const h = frost.hud;
  if (!flEls) { const el = $('flHud'); if (!el) return;
    flEls = { el, name: $('flName'), fill: $('flFill'), pct: $('flPct'), hint: $('flHint') }; }
  const { el, name, fill, pct, hint } = flEls, was = flWas;
  const on = h.on && mode === 'ride';
  if (was.on !== on) { was.on = on; el.classList.toggle('off', !on); if (!on) return; }
  if (!on) return;
  if (was.lit !== h.lit) { was.lit = h.lit; el.classList.toggle('lit', h.lit); }
  if (was.phase !== h.phase) { was.phase = h.phase;
    el.classList.toggle('wake', h.phase === 'wake'); el.classList.toggle('lift', h.phase === 'lift');
    if (h.phase !== 'lift') $('tip').classList.add('off'); }
  const nm = h.phase === 'wake' ? 'Something wakes in the snow' : h.phase === 'lift' && frost.whale.breach ? 'The snow whale!' : h.name;
  if (was.name !== nm) { was.name = nm; name.textContent = nm; }
  const pc = Math.round((h.pct || 0) * 100);
  if (was.pc !== pc) { was.pc = pc; fill.style.transform = 'scaleX(' + (h.pct || 0).toFixed(3) + ')'; pct.textContent = pc + '%'; }
  const ht = h.hint || '';
  if (was.hint !== ht) { was.hint = ht; hint.textContent = ht; }
  const dir = h.lit ? 'on' : h.dir ? String(h.dir) : '0';
  if (was.dir !== dir) { was.dir = dir; hint.dataset.dir = dir; }
}
function flResult(which) {
  const box = $(which + 'Frost'); if (!box) return;
  const p = flLoad(store), t = flToday(), r = flRank(p.total);
  // real partial coverage even if the crash ended the line mid-hold
  const liveCov = frost.span ? clamp(frost.covered / frost.span, 0, 1) : 0;
  const cov = runBest ? runBest.cov : liveCov, sc = runBest ? runBest.score : Math.round(frost.score || 0);
  const reached = runReached || !!runBest;
  box.classList.toggle('empty', !reached);
  $(which + 'Pct').textContent = reached ? Math.round(cov * 100) + '%' : '—';
  $(which + 'Score').textContent = num(reached ? sc : 0);
  $(which + 'Tag').textContent = !reached ? 'Line not reached yet' : runBest && runBest.perfect ? 'Perfect line · ' + t.name : runBest && runBest.held ? 'Held the line · ' + t.name : cov > 0 ? 'Partly held · ' + t.name : 'The line slipped away';
  $(which + 'Streak').textContent = p.streak > 0 ? p.streak + '-day streak · ' + r.name : 'Rank · ' + r.name;
}
function flCards() {
  const p = flLoad(store), t = flToday(), r = flRank(p.total);
  if (!$('jamName')) return;
  $('jamName').textContent = t.name; $('jamBest').textContent = num(p.day.best);
  $('jamStreak').textContent = p.streak > 0 ? p.streak + '-day streak' : 'New streak today'; $('jamStreak').classList.toggle('on', p.streak > 0);
  $('jamRank').textContent = r.name; $('jamRankBar').style.transform = 'scaleX(' + r.frac.toFixed(3) + ')'; $('jamRankNext').textContent = r.next || 'the summit';
}
function shareResult() {
  const p = flLoad(store), t = flToday(), cov = runBest ? Math.round(runBest.cov * 100) : 0, sc = runBest ? num(runBest.score) : 0;
  const text = 'FROSTLINE · Snow Surprise — I held ' + cov + '% of today’s Frostline “' + t.name + '” for ' + sc + ' flow' + (p.streak > 1 ? ' and a ' + p.streak + '-day streak' : '') + '. Can you ride the line?';
  const done = () => { pop('COPIED', 'Paste your line anywhere', 'frost-held'); };
  if (navigator.share) navigator.share({ title: 'FROSTLINE', text }).catch(() => { navigator.clipboard?.writeText(text).then(done, () => { }); });
  else navigator.clipboard?.writeText(text).then(done, () => { });
}
for (const id of ['shareEnd', 'shareCrash']) { const b = $(id); if (b) b.onclick = () => { snd.play('tick'); shareResult(); }; }

// the end of a ride without an end: what she made of it, and what there is to beat
function tally(d) {
  const p = Math.round(game.score), old = record(course, 'p'), rec = !old || p > old.p; if (rec) store.set('endless-' + course.id, { p, d: Math.round(d) }); if (d > 600) store.set('rode', 1);
  $('rp').textContent = num(p); $('rpn').textContent = rec ? 'New record!' : 'points'; $('rpn').className = rec ? 'new' : ''; $('rd').textContent = far(d); $('rt').textContent = game.jumps; $('rtn').textContent = game.jumps === 1 ? 'trick landed' : 'tricks landed';   $('rb').textContent = old ? num(old.p) : ''; $('rbn').textContent = rec ? 'Previous best' : 'Best score'; $('rb').parentNode.hidden = !old;
  flResult('cre');
}
// ---------- water, dust and petals
// where the road is wet: asked of the graphics chip once per road, metre by metre, so that spray flies exactly where the puddles are drawn
let wetAt = () => 0; const LANES = 19;
const soaker = w => { const P = new Float32Array(w * LANES * 4), T = new THREE.DataTexture(P, w, LANES, THREE.RGBAFormat, THREE.FloatType), rt = new THREE.WebGLRenderTarget(w, LANES, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), s = new THREE.Scene(), g = new THREE.PlaneGeometry(2, 2), M = mat({ depthTest: false, depthWrite: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: COMMON_F + WETNESS + 'uniform highp sampler2D uP;void main(){gl_FragColor=vec4(wetness(texelFetch(uP,ivec2(gl_FragCoord.xy),0).xy));}', uniforms: { uP: { value: T } } }), q = new THREE.Mesh(g, M), o = {}; q.frustumCulled = false; s.add(q);
  return { rt, draw(path, s0) { for (let i = 0; i < w; i++) for (let k = 0; k < LANES; k++) { path.place(s0 + i, (k - 9) * .5, 0, o); P[(k * w + i) * 4] = o.x; P[(k * w + i) * 4 + 1] = o.z; } T.needsUpdate = true; R.setRenderTarget(rt); R.render(s, C); }, drop() { for (const x of [T, rt, g, M]) x.dispose(); } }; };
const lane = u => clamp(Math.round(u * 2) + 9, 0, LANES - 1);
function soak(path) {
  const n = Math.ceil(path.finish) + 320, px = new Uint8Array(n * LANES * 4), S = soaker(n); S.draw(path, 0); R.readRenderTargetPixels(S.rt, 0, 0, n, LANES, px); R.setRenderTarget(null); S.drop();
  const wet = new Uint8Array(n * LANES); for (let i = 0; i < wet.length; i++) wet[i] = px[i * 4]; return (s, u) => wet[lane(u) * n + clamp(Math.round(s), 0, n - 1)] / 255;
}
// on the road without an end the same question is asked a hundred metres at a time, a little ahead of her, and nobody waits for the answer: it is picked up a few pictures later
function puddles(path) {
  const N = 100, gl = R.getContext(), known = new Map(); let S = null, asked = [];
  return { at: (s, u) => { s = Math.round(s); const w = known.get(floor(s / N)); return w ? w[lane(u) * N + s - floor(s / N) * N] / 255 : 0; }, clear() { known.clear(); for (const a of asked) { gl.deleteSync(a.sync); gl.deleteBuffer(a.b); } asked = []; }, drop() { this.clear(); S?.drop(); S = null; },
    step(s) {
      const i = floor(s / N); if (known.has(i - 2)) known.delete(i - 2);
      if (asked.length) { const a = asked[0], q = gl.clientWaitSync(a.sync, 0, 0); if (q === gl.TIMEOUT_EXPIRED) return; if (q !== gl.WAIT_FAILED) { const px = new Uint8Array(N * LANES * 4), w = new Uint8Array(N * LANES); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, a.b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); for (let k = 0; k < w.length; k++) w[k] = px[k * 4]; known.set(a.i, w); } gl.deleteSync(a.sync); gl.deleteBuffer(a.b); asked.shift(); return; }
      for (const k of [i, i + 1, i - 1]) if (k >= 0 && !known.has(k)) { S = S || soaker(N); path.from(path.frame(k * N), () => S.draw(path, k * N)); const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, N * LANES * 4, gl.STREAM_READ); gl.readPixels(0, 0, N, LANES, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); asked.push({ i: k, b, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }); gl.flush(); R.setRenderTarget(null); return; }
    } };
}
const WHITE = hex('#f4fbff'), DROP = [hex('#dff4ff'), hex('#a9dcf6'), WHITE], DUST = [hex('#d9cfc4'), hex('#c4bcc0')]; let wetNow = 0, acc = 0, petal = 0, wakeT = 0, wakeN = 0, ringT = 0, mistT = 0, carT = 0; const rnd = (a = 1) => (Math.random() - .5) * 2 * a;
const drop = (p, f, r, v, k, up) => { const big = Math.random() ** 4; specks.add({ x: p.x + r.x * rnd(.10), y: p.y + .04, z: p.z + r.z * rnd(.10), vx: f.x * v * k + r.x * rnd(1.5), vy: up * (.35 + Math.random() * .9), vz: f.z * v * k + r.z * rnd(1.5), size: .0020 + Math.random() * .0032 + big * .0065, stretch: .010, life: .30 + Math.random() * .34, c: DROP[Math.random() * 3 | 0], a: .92, floor: p.y - .02 }); };
// how the road leans under a place: metres up per metre along x and z, so that rings lie flat on the water and spray keeps to the hill
const lean = (s, u) => { const a = path.place(s + .6, u, 0), b = path.place(s - .6, u, 0), c = path.place(s, u + .3, 0), d = path.place(s, u - .3, 0), k = (a.y - b.y) / ((a.x - b.x) ** 2 + (a.z - b.z) ** 2), q = (c.y - d.y) / ((c.x - d.x) ** 2 + (c.z - d.z) ** 2); return { x: (a.x - b.x) * k + (c.x - d.x) * q, z: (a.z - b.z) * k + (c.z - d.z) * q }; };
const ring = (q, l, size, grow, life, a) => specks.add({ x: q.x, y: q.y, z: q.z, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, k: 5, nx: l.x, nz: l.z, size, grow, life, a, rot: Math.random() * 6, c: WHITE });
const mist = (q, l, vx, vz, size, a, life = .75) => specks.add({ x: q.x + rnd(.12), y: q.y + size * .5, z: q.z + rnd(.12), vx: vx + rnd(.4), vy: l.x * vx + l.z * vz + .25, vz: vz + rnd(.4), g: 0, drag: 1.3, k: 6, cell: 24 + (Math.random() * 8 | 0), size, grow: 2.2, life, a, rot: rnd(3), c: WHITE });
// a sheet of water: leaves the wheel at q, points along o, is carried along with vx, vz
const sheet = (q, l, vx, vz, o, size, life, a = 1) => specks.add({ x: q.x, y: q.y + .015, z: q.z, vx, vy: l.x * vx + l.z * vz, vz, g: 1.2, drag: .8, k: 3, cell: 16 + (Math.random() * 8 | 0), size, grow: .75, life, a, rot: rnd(.12), o, c: WHITE });
function splash(k) { const b = game.b, q = path.place(b.s, b.u), f = me.fw, r = { x: cos(q.h), z: sin(q.h) }; if (!f) return; if (wetNow > .3) { const l = lean(b.s, b.u), v = b.v * .74, vx = f.x * v, vz = f.z * v, vy = l.x * vx + l.z * vz;
    specks.add({ x: q.x, y: q.y - .02, z: q.z, vx, vy, vz, g: 0, drag: .5, k: 4, size: .26 + .30 * k, life: .46 + .14 * k, a: .45 + .45 * k, rot: Math.random() < .5 ? 1 : -1, c: WHITE });
    for (const e of [-1, 1]) for (let i = 0; i < (k > .8 ? 3 : 1); i++) sheet({ x: q.x + r.x * e * .1 - f.x * i * .18, y: q.y, z: q.z + r.z * e * .1 - f.z * i * .18 }, l, vx, vz, { x: r.x * e - f.x * (.1 + .5 * i), y: .42 + .25 * Math.random(), z: r.z * e - f.z * (.1 + .5 * i) }, .26 + .34 * k * (.7 + .5 * Math.random()), .34 + .16 * Math.random());
    for (let i = 0; i < 70 * k; i++) { const a = Math.random() * 6.28, w = .8 + Math.random() * 2.4; drop(q, { x: 0, z: 0 }, r, 0, 0, 1.4 + 2.6 * k); const p = specks.list.at(-1); p.vx = vx + cos(a) * w; p.vz = vz + sin(a) * w; p.vy += vy; p.life = .55 + Math.random() * .3; }
    ring(q, l, .16, 5 * k + 1.5, .9, .8); ring(q, l, .07, 6 * k + 1.5, 1.2, .6); for (let i = 0; i < 4 * k; i++) mist(q, l, vx * .9, vz * .9, .20 + .16 * k, .34);
  } else for (let i = 0; i < (course.snow ? 26 : 9) * k; i++) puffAt(q, f, .62, course.snow ? .06 : .045, course.snow ? WHITE : null); }
const puffAt = (q, f, k, s, c) => specks.add({ x: q.x + rnd(.2), y: q.y + .06 + s * .9, z: q.z + rnd(.2), vx: f.x * game.b.v * k + rnd(.8), vy: .35 + Math.random() * .6, vz: f.z * game.b.v * k + rnd(.8), g: -.2, drag: 2.4, size: s * (1.8 + Math.random() * 1.8), grow: 2.6, life: .5 + Math.random() * .5, k: 6, cell: 24 + (Math.random() * 8 | 0), rot: rnd(3), a: s > .04 ? .50 : .24, stretch: 0, c: c || DUST[Math.random() * 2 | 0] });
const LEAF = () => (course.snow ? [WHITE, WHITE, WHITE] : course.grass.slice(1).map(hex)); function burst(v) { const q = path.place(v.s, v.u), f = me.fw; const wet = wetNow > .3, off = abs(v.u) > 3.6; for (let i = 0; i < 26; i++) { if (wet) for (let j = 0; j < 3; j++) drop(q, f, { x: cos(q.h), z: sin(q.h) }, game.b.v, .3 + Math.random() * .6, 3.4); else if (i < 16) puffAt(q, f, .2 + Math.random() * .6, .085); if (!off) continue; const c = LEAF()[Math.random() * 3 | 0]; specks.add({ x: q.x + rnd(.4), y: q.y + .2, z: q.z + rnd(.4), vx: f.x * v.vel.length() * .5 + rnd(3), vy: 1.5 + Math.random() * 3.5, vz: f.z * v.vel.length() * .5 + rnd(3), g: 5, drag: 1.4, size: .03 + Math.random() * .04, life: 1.6, k: 2, a: 1, stretch: 0, c }); } }
function fly(dt) {
  const b = game.b, q = path.place(b.s, b.u, 0), f = me.fw; if (!f) return; const r = { x: cos(q.h), z: sin(q.h) }; wetNow = wetAt(b.s, b.u); world.roadMat.uniforms.uRide.value.set(q.x, q.z, b.air || game.crash ? 0 : 1, 0);
  if (!game.crash && !b.air && b.v > 4) { const wet = wetNow > .3, s = b.slide, n = b.v; if (!wet) { const sn = course.snow || 0; acc += dt * (s * 34 + sn * (n * .9 + s * 90)); while (acc > 1) { acc--; if (sn) { const e = rnd(.12 + .2 * s) - b.side * s * .25; puffAt({ x: q.x + r.x * e - f.x * .3, y: q.y - .03, z: q.z + r.z * e - f.z * .3 }, f, .62, .026 + .040 * s, WHITE); if (s > .35) { const d = specks.list.at(-1), w = b.side * (1 + Math.random() * 3.5); d.vx -= r.x * w; d.vz -= r.z * w; d.vy += 1.1 * s; d.g = 2.5; } } else puffAt(q, f, .70, .030, WHITE); } } else { const l = lean(b.s, b.u), wheel = (e, a) => ({ x: q.x + f.x * a + r.x * e, y: q.y + (l.x * (f.x * a + r.x * e) + l.z * (f.z * a + r.z * e)), z: q.z + f.z * a + r.z * e });
      acc += dt * (60 + n * 6 + s * 260); while (acc > 1) { acc--; const p = wheel(rnd(.10 + .2 * s), -.28 + .1 * s); drop(p, f, r, n, .62 + .3 * Math.random(), 1.3 + s * 2.2); if (s > .4) { const d = specks.list.at(-1), w = b.side * (1 + Math.random() * 3); d.vx -= r.x * w; d.vz -= r.z * w; } }
      // the wheels lift the water in sheets: two low fans behind her, and one tall wall on the outside of a slide
      wakeT += dt * (9 + n * .55 + s * 16); while (wakeT > 1) { wakeT--; const e = (wakeN++ & 1) ? 1 : -1, k = clamp(n / 24, .25, 1), out = s > .35 ? -b.side : e, big = s * k; sheet(wheel(out * (.08 + .22 * s), s > .35 ? rnd(.25) : -.26), l, f.x * n * (.90 - .12 * s), f.z * n * (.90 - .12 * s), { x: r.x * out * (.55 + s) - f.x * (.95 - .75 * s), y: .20 + .16 * Math.random() + .28 * s, z: r.z * out * (.55 + s) - f.z * (.95 - .75 * s) }, .14 + .19 * k + .42 * big * (.7 + .5 * Math.random()), .20 + .10 * Math.random() + .12 * s, .85); }
      ringT += dt * (5 + n * .28); while (ringT > 1) { ringT--; ring(wheel(rnd(.08), -.2), l, .05 + .03 * Math.random(), 4.2, .8, .36); }
      mistT += dt * max(0, n - 9) * (.55 + s * 1.6); while (mistT > 1) { mistT--; mist(wheel(-b.side * s * .3 + rnd(.1), -.5), l, f.x * n * .62 - r.x * b.side * s * 1.5, f.z * n * .62 - r.z * b.side * s * 1.5, .13 + .14 * s, .16 + .14 * s); } } }
  // what drives through a puddle throws water too
  carT += dt; if (carT > .07) { carT = 0; for (const c of game.cars) { const v = c.now ?? c.v; if (!c.on || c.off || !(v > 4) || abs(c.s - b.s) > 45) continue; const s0 = c.s - c.dir * c.half * .62, p = path.place(s0, c.u, 0); if (wetAt(s0, c.u) < .3) continue; const l = lean(s0, c.u), h = path.at(c.s).h, F = { x: sin(h) * c.dir, z: -cos(h) * c.dir }, R = { x: cos(h), z: sin(h) }; for (const e of [-1, 1]) { const w = { x: p.x + R.x * e * .72, y: p.y, z: p.z + R.z * e * .72 }; w.y += (l.x * R.x + l.z * R.z) * e * .72; sheet(w, l, F.x * v * .9, F.z * v * .9, { x: R.x * e * .5 - F.x, y: .28, z: R.z * e * .5 - F.z }, .28 + .012 * v, .26, .8); if (Math.random() < .6) mist(w, l, F.x * v * .5, F.z * v * .5, .26, .20, .9); } } }
  const rag = game.crash && me.rag; if (rag) { if (rag.jolt > .25) { snd.play('knock', rag.jolt); game.shake = max(game.shake, rag.jolt); } if (rag.v > 3 && Math.random() < dt * 40) { const p = rag.W.pel.x, soft = abs(rag.u) > 4.3; specks.add({ x: p.x + rnd(.3), y: p.y - .05, z: p.z + rnd(.3), vx: rag.W.pel.v.x * .5 + rnd(1.4), vy: 1 + Math.random() * 1.8, vz: rag.W.pel.v.z * .5 + rnd(1.4), g: soft ? 4 : -.2, drag: 1.6, size: soft ? .045 : wetNow > .3 ? .008 : .13 + Math.random() * .12, grow: soft || wetNow > .3 ? 0 : 2.4, life: soft ? 1 : .8, k: soft ? 2 : wetNow > .3 ? 0 : 6, cell: 24 + (Math.random() * 8 | 0), rot: rnd(3), a: soft ? 1 : wetNow > .3 ? .8 : .42, stretch: 0, c: soft ? LEAF()[Math.random() * 3 | 0] : wetNow > .3 ? DROP[0] : DUST[0] }); } }
  // petals over the city, seeds and leaves elsewhere
  petal += dt * (course.snow ? 0 : course.dark ? 2 : course.props.sakura ? 34 : 7) * (lite ? .5 : 1); const cols = course.props.sakura ? ['#ffc9dc', '#ffe3ea', '#f7a3c4'] : ['#f6f9e2', course.grass[3], '#ffffff']; while (petal > 1) { petal--; const d = 5 + Math.random() * 30, p = path.place(b.s + d, rnd(9), .4 + Math.random() * 5); specks.add({ x: p.x, y: p.y, z: p.z, vx: rnd(1.2) + 1.2, vy: -.3 - Math.random() * .5, vz: rnd(1.2), g: 0, drag: .1, size: course.props.sakura ? .035 + Math.random() * .025 : .016 + Math.random() * .018, life: 4, k: 2, a: 1, stretch: 0, c: hex(cols[Math.random() * 3 | 0]) }); }
}

// ---------- one picture
const Rf = new THREE.Matrix4(), VP = new THREE.Matrix4(), tmp = new THREE.Vector4(), cp = new THREE.Vector3();
let shot = 0;
function reflect() {
  if (phone && shot++ % phone.q.nth) return;
  if (world.dry) return;   // nothing up there mirrors anything
  const p = path.at(game.crash ? me.rag?.s ?? game.b.s : game.b.s + 2), f = new THREE.Vector3(sin(p.h), -p.g, -cos(p.h)).normalize(), r = new THREE.Vector3(cos(p.h), 0, sin(p.h)), n = new THREE.Vector3().crossVectors(r, f).normalize(), d = -(n.x * p.x + n.y * p.y + n.z * p.z), a = n.x, b = n.y, c = n.z;
  Rf.set(1 - 2 * a * a, -2 * a * b, -2 * a * c, -2 * a * d, -2 * a * b, 1 - 2 * b * b, -2 * b * c, -2 * b * d, -2 * a * c, -2 * b * c, 1 - 2 * c * c, -2 * c * d, 0, 0, 0, 1);
  MC.projectionMatrix.copy(C.projectionMatrix); MC.projectionMatrixInverse.copy(C.projectionMatrixInverse); MC.matrixWorldInverse.multiplyMatrices(C.matrixWorldInverse, Rf); MC.matrixWorld.copy(MC.matrixWorldInverse).invert(); U.uClip.value.set(a, b, c, d + .015); skyInv(MC);
  const all = [world, me, ...pack().map(q => q.rider), things]; for (const o of all) o.mirror(true); specks.mesh.visible = false; const fl_ = flakes.mesh.visible; flakes.mesh.visible = false; R.setRenderTarget(mir); R.render(scene, MC); for (const o of all) o.mirror(false); specks.mesh.visible = true; flakes.mesh.visible = fl_; U.uClip.value.set(0, 1, 0, 1e6); skyInv(C);
}
const skyInv = c => sky.material.uniforms.uInv.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).invert();
let rush = 0;
// how much the rival stands in the way: close to the lens, or on the line from the lens to her
const bw = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() };
function between(foe) { const { a, b, c } = bw, B = foe.B[foe.at.mid].elements, G = me.B[me.at.mid].elements, K = foe.K.mid, H = me.K.mid; const put = (v, m, k) => v.set(m[0] * k.x + m[4] * k.y + m[8] * k.z + m[12], m[1] * k.x + m[5] * k.y + m[9] * k.z + m[13], m[2] * k.x + m[6] * k.y + m[10] * k.z + m[14]); put(a, B, K); put(b, G, H); const d = a.distanceTo(C.position); c.copy(b).sub(C.position); const L = c.length(), t = a.clone().sub(C.position).dot(c) / (L * L), off = a.distanceTo(C.position.clone().addScaledVector(c, clamp(t))); return max(sst(2.0, 1.25, d), t > .02 && t < .92 ? sst(.95, .50, off) * .92 : 0); }
function draw() {
  if (mode === 'crash' && me.rag) { const t = U.uTime.value, h = draw.held ||= { t: -1, p: C.position.clone(), q: C.quaternion.clone(), o: C.position.clone() }; if (h.t === t && h.o.equals(C.position)) { C.position.copy(h.p); C.quaternion.copy(h.q); } else { h.t = t; h.p.copy(C.position); h.q.copy(C.quaternion); } aside(world, C, me.rag, U.uTime.value); clearly(world, C, me.rag, U.uTime.value); h.o.copy(C.position); }
  if (course.lamps) { const g = game.crash && me.rag; lamps(path, g ? g.s : game.b.s, g ? g.W.pel.x : me.pelW); }
  sunMap?.draw(R, scene, C);
  { const p = mode === 'crash' && me.rag?.W.pel.x; if (p) U.uGap.value.set(p.x, p.y, p.z, CLEAR.value); else U.uGap.value.w = 0; }
  R.info.reset(); skyInv(C); world.update(game.crash ? me.rag?.s ?? game.b.s : game.b.s, FAR); if (net.on) { if (foe) foe.group.visible = false; const L = pack(); for (const q of L) { if (q.rider.group.visible) q.rider.thin(max(between(q.rider), q.ghost ? .45 : 0)); q.rider.shine(R); } me.thin(net.racing && net.ghost > 0 ? .4 * (.5 + .5 * sin(U.uTime.value * 22)) : 0); } else if (foe) foe.group.visible = mode !== 'title' && !game.endless && game.r.s - game.b.s < 150 && game.r.s - game.b.s > (mode === 'done' ? -40 : -5); if (!net.on && foe?.group.visible) foe.thin(between(foe)); me?.shine(R); if (!net.on) foe?.shine(R); U.uDot.value = 2 * Math.tan(C.fov * D2R / 2) / 900; U.uCut.value = coarse ? .5 : .02; reflect(); U.uCut.value = .02; R.setRenderTarget(main); R.render(scene, C);
  if (world.finish) { if (calm) WHITEN.copy(U.uHaze.value).lerp(WHITE, .35); world.finish(R, main, { rush: calm ? 0 : rush, flash: max(veil, calm ? 0 : flash), veil: WHITEN }); return; }
  lens.draw(main, C, { me, foe: net.on ? (net.close || net.pack[0])?.rider : foe, course, rush: calm ? 0 : rush, flash: max(veil, calm ? 0 : flash), veil: calm ? VEIL.copy(U.uHaze.value).lerp(WHITE, .35) : VEIL.set(1, 1, 1) });
}
let hudT = 0;
function hud(dt) {
  // numbers and the map refresh at 12Hz — identical to read, far less DOM work per frame.
  // popups and the Frostline meter stay per-frame (flHud itself writes only on change).
  hudT += dt;
  if (hudT >= 1 / 12) { const hdt = hudT; hudT = 0; hudText(hdt); }
  if (popT > 0 && (popT -= dt) <= 0) $('pop').className = 'hud off';
  flHud();
}
function hudText(dt) {
  const b = game.b; $('kmh').textContent = Math.round(b.v * 3.6); shown = game.score < shown ? game.score : shown + (game.score - shown) * (1 - exp(-9 * dt)); $('pts').textContent = Math.round(shown).toLocaleString(); $('mult').textContent = game.chain > 1 ? '×' + game.chain : ''; if (game.endless) { $('sc').textContent = $('pts').textContent; $('sm').textContent = $('mult').textContent; $('sd').textContent = far(ridden(b.s)); const t = beaten ? 'New record!' : best ? 'Best ' + num(best.p) : ''; if ($('sb').textContent !== t) { $('sb').textContent = t; $('sb').className = beaten ? 'new' : ''; } if (best && !beaten && mode === 'ride' && game.score > best.p) beaten = 1; if (beaten === 1 && popT < .6 && mode === 'ride') { beaten = 2; pop('New record!', num(game.score), 'near'); snd.play('points', 2); } }
  else { $('time').textContent = clock(game.time); const gap = game.r.s - b.s, a = $('gap'); a.textContent = net.racing ? net.hud() : abs(gap) < 1.5 ? 'side by side' : NAMES[other()] + ' ' + Math.round(abs(gap)) + ' m ' + (gap > 0 ? 'ahead' : 'behind'); mapF(b.s, $('me')); if (net.racing) { const L = net.riders; ['mr', 'mr2'].forEach((id, i) => { const m = L[i], e = $(id); e.style.display = m ? '' : 'none'; if (m) { mapF(m.s, e); e.style.fill = ['#ffc531', '#ff6b4a', '#3fd8ff'][m.seat]; } }); } else mapF(game.r.s, $('mr')); }
   $('el').style.opacity = mode === 'ride' && b.u < 0 ? game.edge : 0; $('er').style.opacity = mode === 'ride' && b.u > 0 ? game.edge : 0;
  if (mode === 'ride' && !store.get('rode')) { if (game.time > 7) $('tip').classList.add('off'); const t = game.things.find(t => !t.gone && t.s > b.s && t.s - b.s < b.v * 1.15 && abs(b.u - t.u) < t.w + .5); if (!hintJ && t) { hintJ = true; pop(coarse ? 'Swipe up!' : 'Press ' + keys.name('j'), 'to jump the obstacle', 'warn'); } const k = abs(path.curve(b.s + b.v * 1.2)); if (!hintS && !b.air && k * b.v * b.v > 7.5 && popT < .5) { hintS = true; pop(coarse ? 'Slide!' : 'Hold ' + keys.name('s'), coarse ? 'Hold left to slide.' : 'to slide through the turn.', 'warn'); } }
}
// the road without an end is kept going: land ahead, puddles ahead, and at every fourth gate the world is measured from a new point. everything in it moves at once, so nothing moves in the picture.
// only the puddles and the colours of the grass, which are painted by place, are other ones from there on: that is what the light under the gate is for
function onward(dt) {
  const s = game.b.s, d = path.turn(s); if (d) {
    world.shift(d); for (const p of specks.list) { p.x += d.x; p.y += d.y; p.z += d.z; if (p.floor !== undefined) p.floor += d.y; } for (const it of things.items) if (it.fly) it.m.position.add(d);
    const S = me.fl; if (S) for (const p of [S.head, S.pel, ...(S.s || []).map(q => q.x)]) p?.add?.(d); else me.fresh = true; C.position.add(d); game.cam.l?.add(d); }
  world.grow(s, FAR); wild.wet.step(s); const g = Math.round(s / GATE) * GATE, x = g - s, big = g % SPAN === 0; if (g && x > -1.5) veil = max(veil, big && !game.b.leap ? .94 * sst(calm ? 22 : 13, 0, x) : calm ? 0 : .30 * sst(8, 0, x));
}
export function tick(dt, drawIt = true) {
  if (busy || !game) return; const b = game.b, inp = mode === 'title' ? { ...autopilot(b, game), tuck: false } : { steer: ((key.r ? 1 : 0) - (key.l ? 1 : 0)) * steerK, slide: !!key.s, tuck: !!key.t, jump: jumpQ > 0 }; if (phone && mode === 'ride') { inp.steer = clamp(inp.steer + phone.step(dt), -1, 1); inp.hold = phone.hold; } if (pad?.connected && mode === 'ride') { inp.steer = clamp(inp.steer + pad.state.steer, -1, 1); inp.tuck = inp.tuck || pad.state.tuck; inp.slide = inp.slide || pad.state.slide; inp.hold = inp.hold || pad.state.jump; if (pad.edges.jump) { inp.jump = true; jumpQ = .16; } if (pad.edges.surge) inp.power = true; pad.edges.jump = pad.edges.surge = false; } if (window.__bot && mode === 'ride') Object.assign(inp, autopilot(b, game), window.__bot === true ? {} : window.__bot); jumpQ = max(0, jumpQ - dt); if (shop === 'board' && !calm) { flipT += dt; if (flipT > 2.6 && !b.air && b.slide < .1) { flipT = 0; inp.jump = true; } }
  if (mode === 'title' && (b.s > path.finish - 80 || game.crash)) again(true); if (mode === 'done') { const was = doneT; doneT += dt; if (was < 1.3 && doneT >= 1.3) $(net.racing ? 'place' : 'end').classList.remove('off'); if (doneT > 22 && net.racing) { const e = net.tick(net.dt || dt); net.traffic(e); net.tell(e, inp); net.ride(dt, 0); return; } if (doneT > 25 && !net.racing) { snd.ride(b, wetNow, true); return; } }
  if (mode === 'crash') { const was = crashT; crashT += dt; if (was < .65 && crashT >= .65) $('crash').classList.remove('off'); if (net.racing && crashT > 1.9) { net.rise(); goQ = false; $('crash').classList.add('off'); mode = 'ride'; dress('ride'); flash = .5; } else if (goQ && crashT > .75) { goQ = false; start(); return; } }
  // time thickens a little at the top of a jump, and in the first moment of a fall
  const held_ = net.racing && net.held2; if (held_) { inp.steer = 0; inp.slide = inp.tuck = inp.jump = false; } const want = net.racing ? 1 : b.air && !game.crash ? mix(1, shop === 'board' ? .34 : .62, sst(.10, .34, b.air.t) * (1 - sst(.58, .86, b.air.t))) : game.crash ? mix(.34, 1, sst(.15, 1.0, game.crash.t)) : 1; game.slow = ease(game.slow, want, 11, dt); let d = dt * game.slow; U.uTime.value += d; if (net.racing) { const e = net.tick(net.dt || dt); if (net.waiting) inp.jump = false; d = e; if (!game.done) game.time = max(0, net.clock - d); }
  frost.tick(d, { game, b, mode, inp }); lineEvents();
  const still_ = net.racing && net.waiting, dv = net.racing ? min(dt, .05) : d; let left = d; while (left > 1e-5) { const h = min(left, 1 / 90); if (b.air && b.air.t < .82) jumpQ = 0; game.step(h, inp); left -= h; events(); if (mode === 'title') game.shake = 0; } b.edgeNoise = game.edge; if (game.endless && mode === 'ride') onward(dt);
  if (game.crash && me.rag) { fence(world, me.rag); world.hold?.(me.rag); }
  const sh = max(b.strain, game.edge); if (game.crash && me.rag) me.sprawl(dv); else me.ride(mode === 'title' ? { ...b.pose(sh), wind: 13 } : still_ ? { ...b.pose(0), v: 0, push: 0 } : b.pose(sh), dv); if (net.on) { net.ride(d, dv); if (net.racing) net.tell(dt, inp); } else if (!game.endless) foe.ride(game.r.pose(), d); things.ground.value.copy(me.ground.value); world.ground.value.copy(me.ground.value); things.update(dv); glow.step(dt, me, pack().map(q => q.rider), course.kind === 'sky'); if (!still_) fly(dv); if (mode !== 'ride') frameOffset(dt); CLEAR.value = mode === 'crash' ? min(1, CLEAR.value + dt * 2) : 0; specks.step(dv); game.camera(dt, C, me, calm, innerHeight > innerWidth); if (shop) fitting(dt); flakes.step(dt, C, !!course.snow); snd.ride(b, wetNow, mode === 'crash' || mode === 'title'); rush = ease(rush, sst(21, 31, b.v) * (mode === 'ride' ? 1 : 0), 3, dt); flash = max(0, flash - dt * 1.7); veil = max(0, veil - dt * (calm ? 1.1 : 1.8)); hud(dt); if (drawIt) draw(); if (net.on) net.tags(C, (mode === 'ride' || mode === 'title' || mode === 'crash') && !shop);
}
let settled = false, fWas = 0, last = 0, frames = 0, sum = 0;
function loop(t) { requestAnimationFrame(loop); if (phone && !phone.pass(t)) return; const dt = phone ? phone.even(min(.05, (t - last) / 1000 || .016)) : min(.05, (t - last) / 1000 || .016), ms = t - last; if (net) net.dt = min(.25, (t - last) / 1000 || .016); last = t; if (paused || lost || window.__hold) return; tick(dt); if (phone) { if (!busy && document.visibilityState === 'visible') phone.watch(ms); } else if (!busy && document.visibilityState === 'visible') { sum += dt; if (++frames >= 90) { const f = sum / frames; if (f <= .0235) fWas = 0; else if (scale > .5 && !settled) { if (fWas && f > fWas * .93) { scale /= .84; settled = true; } else { fWas = f; scale *= .84; } size(); } sum = frames = 0; } } }
if (coarse) { phone = new Phone({ store, key, jump: () => { if (mode === 'ride' && !paused) jumpQ = .16; }, size: () => size(), mode: () => paused || busy ? '' : mode, pop: (...a) => pop(...a) }); stage.q = () => phone.q; }
addEventListener('resize', size); size();
// a graphics card that was taken away: wait, then paint everything anew
let lost = false; $('c').addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; if (mode === 'ride') pause(true); }); $('c').addEventListener('webglcontextrestored', async () => { while (busy) await rest(); size(); await load(course); snd.quiet(false); title(); if (shop) dress('title shop'); lost = false; });
net = new Friends({ scene, snd, store, path: () => path, game: () => game, world: () => world, me: () => me, course: () => course, busy: () => busy, mode: () => mode, who: () => who, look: () => wearing[who], shopping: () => !!shop, shut: () => { shop = null; }, wardrobe: () => enter(), pop: (...a) => pop(...a), load: i => load(COURSES[i]).then(() => { title(); if (shop) dress('title shop'); }), ride: () => { snd.wake(); snd.quiet(false); game.net = null; use(race); again(false); $('tip').classList.add('off'); frameOffset(); }, menu: () => { $('mr').style.fill = ''; $('mr').style.display = ''; $('mr2').style.display = 'none'; me.thin(0); shop = null; title(); } });
$('mates').onclick = () => { if (busy) return; snd.wake(); if (phone && !phone.first(() => $('mates').onclick())) return; snd.play('tick'); net.host(); };
const invited = () => { const c = location.hash.match(/^#join=([A-Z0-9]+)$/)?.[1]; if (c && isCode(c) && net.room?.code !== c) { if (busy) return setTimeout(invited, 300); if (mode !== 'title') title(); if (shop) { shop = null; dress('title'); } net.join(c); phone?.meet(); } }; addEventListener('hashchange', invited); addEventListener('pagehide', () => net.room?.close());
// ---------- the home screen: who rides, today's Frostline, how it works
function paintRider() { const n = $('riderName'); if (n) n.textContent = NAMES[who]; }
let riderBusy = false;
async function cycleRider(d) {
  if (riderBusy || busy || mode !== 'title' || shop) return;
  const i = WHO.indexOf(who), w = WHO[(i + d + WHO.length) % WHO.length];
  riderBusy = true; snd.wake(); snd.play('tick');
  const ok = await pick(w); riderBusy = false;
  if (ok) { paintRider(); snd.play('tick'); }
}
$('riderPrev').onclick = () => cycleRider(-1);
$('riderNext').onclick = () => cycleRider(1);
const openHow = () => { snd.wake(); snd.play('tick'); $('jamHow').classList.remove('off'); $('jamHowClose').focus({ preventScroll: true }); };
const closeHow = () => { $('jamHow').classList.add('off'); };
$('jamCard').onclick = openHow;
$('jamHowClose').onclick = closeHow;
$('jamHowOk').onclick = closeHow;
$('jamHowRide').onclick = () => { closeHow(); if (!busy && !shop) rideFlow(); };
$('jamHow').addEventListener('pointerdown', e => { if (e.target === $('jamHow')) closeHow(); });
addEventListener('keydown', e => { if (e.code === 'Escape' && !$('jamHow').classList.contains('off')) closeHow(); }, true);

// ---------- settings: sound, music, picture, steering, keys, reset
const QUAL = { fast: .78, auto: 1, sharp: 1.12 };
function syncSettings() {
  if (!$('set')) return;
  $('setSound').setAttribute('aria-checked', String(!muted)); $('setSoundTxt').textContent = muted ? 'Off' : 'On';
  const mark = (id, v) => { for (const b of $(id).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === v)); };
  mark('setMusic', String(musicVol)); mark('setQual', store.get('quality') || 'auto'); mark('setSteer', String(steerK));
}
const openSet = () => { if (busy || shop) return; snd.wake(); snd.play('tick'); syncSettings(); $('setNote').textContent = ''; $('set').classList.remove('off'); $('setDone').focus({ preventScroll: true }); };
const closeSet = () => { $('set').classList.add('off'); const b = $('setReset'); b.classList.remove('armed'); b.querySelector('span').textContent = 'Reset progress'; };
$('setb').onclick = openSet;
$('setClose').onclick = () => { snd.play('tick'); closeSet(); };
$('setDone').onclick = () => { snd.play('tick'); closeSet(); };
$('set').addEventListener('pointerdown', e => { if (e.target === $('set')) closeSet(); });
$('setSound').onclick = () => { snd.play('tick'); sound(); };
for (const b of $('setMusic').querySelectorAll('button')) b.onclick = () => { musicVol = +b.dataset.v; store.set('musicVol', musicVol); snd.setMusic(musicVol); snd.play('tick'); syncSettings(); };
for (const b of $('setQual').querySelectorAll('button')) b.onclick = () => { qualityMul = QUAL[b.dataset.v] ?? 1; store.set('quality', b.dataset.v); scale = 1; size(); snd.play('tick'); syncSettings(); $('setNote').textContent = 'Picture set to ' + b.textContent + '.'; };
for (const b of $('setSteer').querySelectorAll('button')) b.onclick = () => { steerK = +b.dataset.v; store.set('steerK', steerK); snd.play('tick'); syncSettings(); $('setNote').textContent = 'Steering set to ' + b.textContent + '.'; };
let resetArmed = 0;
$('setReset').onclick = () => {
  const btn = $('setReset');
  if (Date.now() - resetArmed > 4000) { resetArmed = Date.now(); btn.classList.add('armed'); btn.querySelector('span').textContent = 'Tap again to erase everything'; $('setNote').textContent = 'This clears best times, wardrobe, streaks and settings on this device.'; return; }
  try { for (const k of Object.keys(localStorage)) if (k.indexOf('FROSTLINE-') === 0) localStorage.removeItem(k); } catch (e) { }
  $('setNote').textContent = 'Progress cleared. Reloading…';
  setTimeout(() => location.reload(), 450);
};
{ const q = store.get('quality'); qualityMul = QUAL[q] ?? 1; const s = Number(store.get('steerK')); steerK = Number.isFinite(s) && s > 0 ? clamp(s, .6, 1.4) : 1; const m = Number(store.get('musicVol')); musicVol = store.get('musicVol') !== null && Number.isFinite(m) ? clamp(m, 0, 1) : 1; snd.setMusic(musicVol); syncSettings(); }

window.FROSTLINE = { get net() { return net; },  tick, pick, enter, leave, get shop() { return shop; }, get who() { return who; }, get crew() { return crew; }, get foe() { return foe; }, scene, THREE, draw, sane, dice, LOOKS, wearing, setMode, get play() { return play; }, get world() { return world; }, get things() { return things; }, get wild() { return wild; }, get veil() { return veil; },  get game() { return game; }, get mode() { return mode; }, get girl() { return me; }, C, R, start, title, load: i => load(COURSES[i]).then(title), get path() { return path; }, specks, get wet() { return wetNow; }, get frost() { return frost; } };
let padAutoPaused = false;
const pad = initPhoneController({
  onKeyboard: () => { padPending = false; goFullscreen(); start(); },
  onClose: () => { padPending = false; },
  getState: () => ({ mode, paused, sound: !muted }),
  onEvent: name => {
    if (name === 'pause') pause();
    else if (name === 'restart') { if (mode !== 'title' && mode !== 'load') start(); }
    else if (name === 'menu') { if (mode !== 'load') { snd.quiet(false); title(); } }
    else if (name === 'sound') sound();
    else if (name === 'disconnect') { padPending = false; if (mode === 'ride' && !paused && !net?.on) { padAutoPaused = true; pause(true); } }
  },
  onStatus: s => {
    if (s === 'reconnecting' && mode === 'ride' && !paused && !net?.on) { padAutoPaused = true; pause(true); }
    else if (s === 'connected' && padAutoPaused) { padAutoPaused = false; if (paused && mode === 'ride') pause(false); }
    else if (s === 'connected' && padPending && mode === 'title') { padPending = false; setTimeout(() => { if (mode === 'title' && !busy && !shop) start(); }, 550); }
  }
});
if (coarse && !new URLSearchParams(location.search).has('pad')) pad.hide();
$('padb').onclick = () => { if (busy || shop) return; snd.wake(); goFullscreen(); pad.wantFullscreen = true; if (!pad.connected && mode === 'title') padPending = true; pad.show(); };
Object.assign(window.FROSTLINE, { lens, U, get phone() { return phone; }, get pad() { return pad; } });
// harmless test snapshot (no UI): lets QA assert controller input really moves the game
window.__skate = () => ({ mode, play, course: course?.id, paused, padPending, padConnected: pad.connected, transport: pad.transport,
  padState: { ...pad.state }, lastInputAt: pad.lastInputAt, inputCount: pad.inputCount,
  s: game?.b?.s, u: game?.b?.u, v: game?.b?.v, score: game?.score, track: snd.trackState(), fullscreen: !!document.fullscreenElement });
(async () => { try { document.fonts?.load?.('700 40px "Barlow Condensed"').catch(() => { }); await load(course, true); title(); $('load').classList.add('off'); requestAnimationFrame(loop); invited(); } catch (e) { clearTimeout(slowT); console.error(e); const io = /picture|fetch|network|load|\b\d{3}$/i.test(e.message); fail(io ? 'Couldn\u2019t load the game' : 'WebGL 2 needed', io ? 'Check your connection and try again.' : 'Open FROSTLINE in a newer browser.'); } })();
setInterval(() => { if (!busy) $("load").classList.add("off"); }, 200);
