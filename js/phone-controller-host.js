// FROSTLINE laptop side: pairing panel + input bridge into the existing game input.
// Laptop stays the console screen; the phone only sends controller input.
import { PadHost, newCode } from './controller-transport.js?v=20270101.15';

const icon = name => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

export function initPhoneController({ onEvent, onStatus, getState, onKeyboard, onClose }) {
  const el = document.createElement('section');
  el.id = 'padPair'; el.setAttribute('aria-label', 'Phone controller pairing');
  const local = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
  el.innerHTML = `
    <div class="pad-head">
      <div class="logo wordmark" aria-label="FROSTLINE"><img class="mark logo-img" src="assets/logo.webp?v=20270101.30" alt="" width="512" height="359">FROST<span>LINE</span></div>
      <button id="padClose" type="button" aria-label="Close">${icon('close')}</button>
    </div>
    <h2>Scan to connect</h2>
    <p class="sub">Your phone becomes the controller. The game stays on this screen.</p>
    <div id="padQrWrap">
      <div id="padQr" aria-label="Pairing QR code"></div>
      <div class="pad-done" aria-hidden="true">${icon('check')}<span>Connected</span></div>
    </div>
    <div class="pad-state"><span id="padStatus"><i></i><span>Waiting for phone…</span></span></div>
    ${local ? `<p class="warn">${icon('warning')}<span>Phone can&rsquo;t reach <b>localhost</b>. Open the game on your laptop&rsquo;s Wi-Fi IP, e.g. <code>http://192.168.1.5:8766</code></span></p>` : ''}
    <p class="kbd-note">${icon('phone')}<span>Scan with your phone camera — it becomes your controller</span></p>
    <div class="btns">
      <button id="padKeyboard" class="main" type="button">${icon('keyboard')}<span>Play on laptop</span></button>
      <button id="padNewQr" type="button">${icon('refresh')}<span>New QR</span></button>
    </div>`;
  document.body.append(el);
  const pill = document.createElement('div');
  pill.id = 'padPill'; pill.innerHTML = '<i></i><span></span>';
  document.body.append(pill);

  const pad = {
    state: { steer: 0, stickY: 0, tuck: false, slide: false, jump: false, surge: false },
    edges: { jump: false, surge: false },
    connected: false, transport: 'none', code: '', url: '', dismissed: false, wantFullscreen: false, lastInputAt: 0, inputCount: 0,
    show() { pad.dismissed = false; if (!pad.started) { pad.started = true; host.start(pad.code); } el.classList.remove('off'); if (pad.connected) setTimeout(() => { if (pad.connected) el.classList.add('off'); }, 1600); },
    hide() { el.classList.add('off'); },
    newQr() { pad.code = pad.started ? host.rotate() : newCode(); drawQr(); setStatus('waiting', 'none'); }
  };
  const statusEl = el.querySelector('#padStatus'), statusText = statusEl.querySelector('span');
  function drawQr() {
    pad.url = new URL('controller.html', location.href).href + '?v=20270101.30#s=' + pad.code; // versioned so phones never load a cached old controller
    const box = el.querySelector('#padQr');
    try { const qr = window.qrcode(0, 'M'); qr.addData(pad.url); qr.make(); box.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 8 }); }
    catch { box.textContent = pad.url; }
  }
  function setStatus(s, transport) {
    pad.connected = s === 'connected'; pad.transport = transport || 'none';
    const label = s === 'connected' ? 'Phone connected' + (transport === 'webrtc' || transport === 'local-relay' ? ' · Direct' : transport === 'relay' ? ' · Relay' : '') : s === 'reconnecting' ? 'Reconnecting…' : 'Waiting for phone…';
    statusText.textContent = label; statusEl.classList.toggle('ok', pad.connected);
    el.classList.toggle('ok', pad.connected); el.dataset.state = s;
    pill.querySelector('span').textContent = label; pill.classList.toggle('ok', pad.connected);
    pill.classList.toggle('show', s === 'reconnecting' || (pad.connected && !el.classList.contains('off')));
    if (pad.connected) {
      setTimeout(() => { el.classList.add('off'); pill.classList.remove('show'); }, 1400);
      if (pad.wantFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    }
    if (s === 'reconnecting' && !pad.dismissed) el.classList.remove('off');
    if (s === 'expired') pad.newQr();
    onStatus?.(s, transport);
  }
  const host = new PadHost({
    input: (s, meta) => {
      pad.lastInputAt = performance.now(); pad.inputCount++;
      pad.state = { steer: s.steer, stickY: s.stickY, tuck: s.tuck, slide: s.slide, jump: s.jump, surge: s.surge };
      if (meta.jumpEdge) pad.edges.jump = true;
      if (meta.surgeEdge) pad.edges.surge = true;
    },
    event: (name, m) => { if (name === 'disconnect') { pad.state = { steer: 0, stickY: 0, tuck: false, slide: false, jump: false, surge: false }; pad.newQr(); } onEvent?.(name, m); },
    status: setStatus
  });
  pad.host = host;
  pad.code = newCode(); drawQr(); setStatus('waiting', 'none'); // network starts on first Ride/Controller tap, not on page visit
  el.querySelector('#padKeyboard').onclick = () => { pad.dismissed = true; pad.hide(); onKeyboard?.(); };
  el.querySelector('#padClose').onclick = () => { pad.dismissed = true; pad.hide(); onClose?.(); };
  addEventListener('keydown', e => { if (e.code === 'Escape' && !el.classList.contains('off')) { pad.dismissed = true; pad.hide(); onClose?.(); } });
  el.querySelector('#padNewQr').onclick = () => pad.newQr();
  if (new URLSearchParams(location.search).has('pad')) pad.show(); else el.classList.add('off');
  setInterval(() => { if (pad.connected) host.sendEvent({ t: 'state', ...(getState?.() || {}) }); }, 1000);
  return pad;
}
