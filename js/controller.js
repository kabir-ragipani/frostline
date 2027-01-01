// FROSTLINE phone controller: PS5-style 360° analog stick + face buttons.
// This page is tiny on purpose: it never downloads the game, models or course assets.
import { PadClient } from './controller-transport.js?v=20270101.15';
const $ = id => document.getElementById(id);
const code = (location.hash.match(/s=([A-Z0-9]+)/i)?.[1] || new URLSearchParams(location.search).get('s') || '').toUpperCase();
const state = { steer: 0, stickY: 0, tuck: false, slide: false, jump: false, surge: false, jumpEdges: 0, surgeEdges: 0, flags: 0 };
const held = { tuck: new Set(), slide: new Set(), jump: new Set(), surge: new Set() };
let stick = { x: 0, y: 0, id: null }, sens = 1, dead = .08, tiltOn = false, tiltCentre = null, tiltSteer = 0;
const buzz = ms => { try { navigator.vibrate?.(ms); } catch {} };
let wake = null;
async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }
keepAwake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) { keepAwake(); client?.reconnect(); } });
addEventListener('online', () => client?.reconnect());
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('gesturestart', e => e.preventDefault());
addEventListener('dblclick', e => e.preventDefault());

// ---- fullscreen: button toggle + one auto-enter on first touch ----
// Browsers only allow fullscreen from a user gesture, so it cannot start on
// page load. The first pointer interaction anywhere (stick, buttons, panel,
// rotate screen) requests it once; if the player later exits manually we
// never auto re-enter — only the Fullscreen button does. On iPhone Safari
// there is no element fullscreen API, so every call fails silently and the
// controller simply keeps working in the browser chrome.
const fsBtn = $('fsBtn');
const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
let autoFsTried = false;
async function enterFullscreen() {
  const el = document.documentElement;
  try {
    if (el.requestFullscreen) {
      const p = el.requestFullscreen({ navigationUI: 'hide' });
      if (p?.catch) await p.catch(() => el.requestFullscreen());
    }
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    else return false;
  } catch { return false; }
  try { await screen.orientation?.lock?.('landscape'); } catch {}
  keepAwake();
  return true;
}
function exitFullscreen() {
  try { (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); } catch {}
}
function syncFsBtn() {
  const on = isFullscreen();
  fsBtn.setAttribute('aria-pressed', String(on));
  fsBtn.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Fullscreen');
  $('fsLabel').textContent = on ? 'Exit' : 'Fullscreen';
  $('fsIcon').setAttribute('href', on ? '#i-compress' : '#i-expand');
}
function toggleFullscreen() {
  autoFsTried = true; // explicit choice wins over the one-time auto-enter
  if (isFullscreen()) exitFullscreen(); else enterFullscreen();
  buzz(10);
}
document.addEventListener('fullscreenchange', syncFsBtn);
document.addEventListener('webkitfullscreenchange', syncFsBtn);
syncFsBtn();
// pointerdown (not click) so it works while other fingers hold controls and
// never sends game input; keyboard activation arrives as a detail-0 click.
fsBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); toggleFullscreen(); });
fsBtn.addEventListener('click', e => { e.preventDefault(); if (e.detail === 0) toggleFullscreen(); });
document.addEventListener('pointerdown', e => {
  if (autoFsTried || isFullscreen() || e.target.closest?.('#fsBtn')) return;
  autoFsTried = true;
  enterFullscreen();
}, { capture: true });

function setStatus(s, transport, rtt) {
  // transport is visible in the pill itself so a slow path is diagnosable
  // at a glance: "Connected · Direct · 12 ms" vs "Connected · Relay · 330 ms"
  const path = transport === 'webrtc' ? 'Direct' : transport === 'relay' ? 'Relay' : transport === 'local-relay' ? 'Direct' : '';
  const label = s === 'connected' ? 'Connected' + (path ? ' · ' + path : '') : s === 'reconnecting' ? 'Reconnecting' : 'Connecting';
  $('statusText').textContent = label; $('rotateStatus').textContent = label;
  $('status').dataset.state = s;
  $('status').classList.toggle('ok', s === 'connected');
  $('rotateStatus').classList.toggle('ok', s === 'connected');
  $('latency').textContent = s === 'connected' && rtt != null ? '· ' + Math.round(rtt) + ' ms' : '';
  $('status').title = transport === 'webrtc' ? 'Direct connection' : transport === 'relay' ? 'Relay connection — direct still trying' : '';
}
const client = code ? new PadClient(code, {
  status: setStatus,
  event: (name, m) => {
    if (name === '__connected') buzz(25);
  }
}) : null;
if (!code) { $('status').dataset.state = 'none'; $('statusText').textContent = 'Scan the laptop QR'; $('rotateStatus').textContent = 'Scan the laptop QR'; }

function compute() {
  const rawX = stick.id !== null ? stick.x : (tiltOn ? tiltSteer : 0);
  const ax = Math.abs(rawX);
  state.steer = ax <= dead ? 0 : Math.sign(rawX) * Math.min(1, Math.pow(Math.min(1, (ax - dead) / (1 - dead) * 1.08), 1.12) * sens);
  state.stickY = stick.y;
  state.tuck = held.tuck.size > 0 || (stick.id !== null && stick.y < -0.6);
  state.slide = held.slide.size > 0;
  state.jump = held.jump.size > 0;
  state.surge = held.surge.size > 0;
}
function send() { compute(); client?.sendInput(state); }
setInterval(() => { // up to ~60 Hz while active, gentle heartbeat when idle
  const active = stick.id !== null || held.tuck.size || held.slide.size || held.jump.size || held.surge.size || Math.abs(state.steer) > 0;
  if (active || (performance.now() - (send.last || 0)) > 240) { send.last = performance.now(); send(); }
}, 16);

// ---- 360° analog stick ----
const base = $('stickBase'), cap = $('stickCap');
function stickMove(e) {
  const r = base.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
  const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
  stick.x = dx; stick.y = dy;
  const travel = r.width * 0.30;
  cap.style.transform = `translate(calc(-50% + ${dx * travel}px), calc(-50% + ${dy * travel}px))`;
  base.style.setProperty('--ang', (Math.atan2(dy, dx) * 180 / Math.PI + 90) + 'deg');
  base.style.setProperty('--x', dx.toFixed(3));
  base.style.setProperty('--y', dy.toFixed(3));
  base.classList.toggle('live', len > dead);
  base.classList.toggle('up', dy < -0.6);
  send();
}
function stickEnd(e) {
  if (stick.id !== e.pointerId) return;
  stick = { x: 0, y: 0, id: null };
  cap.style.transition = 'transform .14s cubic-bezier(.2,1.6,.4,1)';
  cap.style.transform = 'translate(-50%,-50%)';
  setTimeout(() => cap.style.transition = '', 160);
  base.classList.remove('live', 'up');
  base.style.setProperty('--x', '0');
  base.style.setProperty('--y', '0');
  send(); // exactly 0
}
base.addEventListener('pointerdown', e => { e.preventDefault(); if (stick.id !== null) return; stick.id = e.pointerId; cap.style.transition = ''; try { base.setPointerCapture(e.pointerId); } catch {} stickMove(e); });
base.addEventListener('pointermove', e => { if (stick.id === e.pointerId) { e.preventDefault(); stickMove(e); } });
base.addEventListener('pointerup', stickEnd); base.addEventListener('pointercancel', stickEnd);

// ---- face buttons + triggers (pointer-ID tracked, multi-touch safe) ----
function bind(el, action, onDown) {
  const down = e => { e.preventDefault(); if (held[action].has(e.pointerId)) return; held[action].add(e.pointerId); el.classList.add('on');
    try { el.setPointerCapture(e.pointerId); } catch {} onDown?.(); send(); };
  const up = e => { if (!held[action].delete(e.pointerId)) return; if (!held[action].size) el.classList.remove('on'); send(); };
  el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
bind($('btnTuck'), 'tuck'); bind($('r2'), 'tuck');
bind($('btnSlide'), 'slide', () => buzz(12)); bind($('l2'), 'slide', () => buzz(12));
bind($('btnJump'), 'jump', () => { state.jumpEdges = (state.jumpEdges + 1) & 255; buzz(18); });

// ---- Controls panel ----
const panel = $('panel');
$('controlsBtn').onclick = () => { panel.classList.remove('off'); $('controlsBtn').setAttribute('aria-expanded', 'true'); };
$('panelClose').onclick = closePanel;
panel.addEventListener('pointerdown', e => { if (e.target === panel) closePanel(); });
function closePanel() { panel.classList.add('off'); $('controlsBtn').setAttribute('aria-expanded', 'false'); }
const ev = name => () => { client?.sendEvent({ t: name }); buzz(10); };
$('cPause').onclick = () => { ev('pause')(); closePanel(); };
$('cRestart').onclick = () => { ev('restart')(); closePanel(); };
$('cMenu').onclick = () => { ev('menu')(); closePanel(); };
$('cSound').onclick = ev('sound');
$('cSens').onchange = e => { sens = parseFloat(e.target.value); send(); };
$('cDead').onchange = e => { dead = parseFloat(e.target.value); send(); };
$('cReconnect').onclick = () => { client?.reconnect(); closePanel(); };
$('cDisconnect').onclick = () => { buzz(30); client?.close(true); setStatus('reconnecting', 'none', null); $('statusText').textContent = 'Disconnected'; closePanel(); };
$('cCalibrate').onclick = () => { tiltCentre = null; buzz(15); };
$('cTilt').onchange = async e => {
  tiltOn = e.target.checked; tiltCentre = null;
  if (tiltOn && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
    try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') { tiltOn = false; e.target.checked = false; } } catch { tiltOn = false; e.target.checked = false; }
  }
  send();
};
addEventListener('deviceorientation', e => {
  if (!tiltOn || e.gamma == null) return;
  if (tiltCentre === null) tiltCentre = e.gamma;
  const d = e.gamma - tiltCentre;
  tiltSteer = Math.max(-1, Math.min(1, d / 28));
  if (stick.id === null) send();
});
addEventListener('pagehide', () => { /* keep session resumable; host zeroes inputs and auto-pauses */ });
window.__skatePad = { state, client, stick: () => stick, stats: () => client?.stats(), code: !!code, fullscreen: isFullscreen, toggleFullscreen };
send();
