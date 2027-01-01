// FROSTLINE phone-controller transport.
// Laptop = console screen, phone = controller only.
// Primary path: direct WebRTC data channels (unordered binary input + reliable events).
// Public PeerJS signalling only helps the two browsers find each other; a same-origin
// BroadcastChannel carries signalling for local/lab use. If direct WebRTC cannot be
// established, input falls back to a sealed public MQTT relay while direct keeps retrying.
// No accounts, no analytics, no telemetry. Session code lives only in the QR link.
const POST = 'wss://0.peerjs.com/peerjs?key=peerjs&version=1.5.5';
// ICE: same-Wi-Fi host candidates win by priority; STUN next; free OpenRelay
// TURN last for AP-isolation / mDNS-blocked / NAT-hairpin networks where
// direct LAN candidates cannot connect (proven FROSTLINE config; without TURN
// those networks fall back to the slow MQTT relay — Kabir's 366 ms report).
// TURN only forwards DTLS ciphertext; input is tiny.
const ICE = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:80?transport=tcp', 'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp'],
    username: 'openrelayproject', credential: 'openrelayproject' },
];
const RTC = { iceServers: ICE, iceCandidatePoolSize: 4, iceTransportPolicy: 'all', bundlePolicy: 'max-bundle', rtcpMuxPolicy: 'require' };
const RELAYS = [['wss://broker.emqx.io:8084/mqtt'], ['wss://broker.hivemq.com:8884/mqtt'], ['wss://mqtt.eclipseprojects.io:443/mqtt'], ['wss://test.mosquitto.org:8081/mqtt']];
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = (n = 20) => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => LETTERS[x % LETTERS.length]).join('');
const rand = (n = 10) => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => LETTERS[x % LETTERS.length]).join('').toLowerCase();
const now = () => performance.now();
const enc = s => new TextEncoder().encode(s), dec = b => new TextDecoder().decode(b);

// ---- compact binary input packet (14 bytes) ----
// [0]=1 [1..2]=seq [3..6]=t(ms) [7]=steer i8 [8]=stickY i8 [9]=buttons
// [10]=jump edge count [11]=surge edge count [12]=flags [13]=xor checksum
export const BTN = { tuck: 1, slide: 2, jump: 4, surge: 8 };
export function encodeInput(seq, s) {
  const b = new Uint8Array(14), v = new DataView(b.buffer);
  b[0] = 1; v.setUint16(1, seq & 65535); v.setUint32(3, now() >>> 0);
  v.setInt8(7, Math.round(Math.max(-1, Math.min(1, s.steer || 0)) * 127));
  v.setInt8(8, Math.round(Math.max(-1, Math.min(1, s.stickY || 0)) * 127));
  b[9] = (s.tuck ? BTN.tuck : 0) | (s.slide ? BTN.slide : 0) | (s.jump ? BTN.jump : 0) | (s.surge ? BTN.surge : 0);
  b[10] = s.jumpEdges & 255; b[11] = s.surgeEdges & 255; b[12] = s.flags || 0;
  let x = 0; for (let i = 0; i < 13; i++) x ^= b[i]; b[13] = x;
  return b;
}
export function decodeInput(b) {
  if (!b || b.length !== 14 || b[0] !== 1) return null;
  let x = 0; for (let i = 0; i < 13; i++) x ^= b[i]; if (x !== b[13]) return null;
  const v = new DataView(b.buffer, b.byteOffset, 14);
  return { seq: v.getUint16(1), t: v.getUint32(3), steer: v.getInt8(7) / 127, stickY: v.getInt8(8) / 127,
    tuck: !!(b[9] & BTN.tuck), slide: !!(b[9] & BTN.slide), jump: !!(b[9] & BTN.jump), surge: !!(b[9] & BTN.surge),
    jumpEdges: b[10], surgeEdges: b[11], flags: b[12] };
}
export const pingPacket = (type, seq, t) => { const b = new Uint8Array(10), v = new DataView(b.buffer); b[0] = type; v.setUint16(1, seq & 65535); v.setFloat64(2, t); return b; };

// ---- small hash / sealing for the relay (AES-GCM where available, keyed XOR otherwise) ----
const hash53 = (s, seed = 0) => { let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0'); };
async function sealKey(code) { if (!crypto.subtle) return null; const d = await crypto.subtle.digest('SHA-256', enc('frostline-pad ' + code)); return crypto.subtle.importKey('raw', d, 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function seal(key, code, data) {
  if (key) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data)), o = new Uint8Array(13 + c.length); o[0] = 1; o.set(iv, 1); o.set(c, 13); return o; }
  const o = new Uint8Array(1 + data.length); o[0] = 0; let h = parseInt(hash53(code).slice(0, 8), 16); for (let i = 0; i < data.length; i++) { h = Math.imul(h ^ (h >>> 13), 2654435761); o[1 + i] = data[i] ^ (h >>> 24); } return o;
}
async function unseal(key, code, d) {
  if (d[0] === 1) { if (!key) throw Error('sealed'); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(1, 13) }, key, d.slice(13))); }
  return unsealSync(code, d);
}
// Synchronous keyed-XOR seal for the hot path (input + ping/pong at up to
// 60 Hz): async AES-GCM per packet queues up in WebCrypto and adds real
// latency. Payload is stick/button state on a hashed topic; events and
// hello (which carry the session code) still use AES-GCM above.
function sealSync(code, data) {
  const o = new Uint8Array(1 + data.length); o[0] = 0; let h = parseInt(hash53(code).slice(0, 8), 16);
  for (let i = 0; i < data.length; i++) { h = Math.imul(h ^ (h >>> 13), 2654435761); o[1 + i] = data[i] ^ (h >>> 24); } return o;
}
function unsealSync(code, d) {
  const o = new Uint8Array(d.length - 1); let h = parseInt(hash53(code).slice(0, 8), 16);
  for (let i = 0; i < o.length; i++) { h = Math.imul(h ^ (h >>> 13), 2654435761); o[i] = d[1 + i] ^ (h >>> 24); } return o;
}

// ---- minimal MQTT 3.1.1 line over secure WebSocket (relay standby only) ----
const mstr = s => { const b = enc(s); return [b.length >> 8, b.length & 255, ...b]; };
const mpacket = (h, b) => { const L = []; let n = b.length; do { let c = n % 128; n = n / 128 | 0; L.push(n ? c | 128 : c); } while (n); const o = new Uint8Array(1 + L.length + b.length); o[0] = h; o.set(L, 1); o.set(b, 1 + L.length); return o; };
class MqttLine {
  constructor([url, user], topic, onMail, onOk) { Object.assign(this, { url, user, topic, onMail, onOk, live: true, ok: false, tries: 0 }); this.open(); this.keep = setInterval(() => { if (this.w?.readyState === 1) this.w.send(new Uint8Array([0xc0, 0])); }, 20000); }
  open() {
    let w; try { w = this.w = new WebSocket(this.url, 'mqtt'); } catch { return; } w.binaryType = 'arraybuffer'; let rest = new Uint8Array(0);
    w.onopen = () => w.send(mpacket(0x10, [...mstr('MQTT'), 4, this.user ? 0x82 : 2, 0, 60, ...mstr('sg' + rand(14)), ...(this.user ? mstr(this.user) : [])]));
    w.onmessage = e => { if (!(e.data instanceof ArrayBuffer)) return; const b = new Uint8Array(rest.length + e.data.byteLength); b.set(rest); b.set(new Uint8Array(e.data), rest.length); let p = 0;
      while (p + 2 <= b.length) { let n = 0, k = 1, q = p + 1, c; do { c = b[q++]; n += (c & 127) * k; k *= 128; } while (c & 128 && q < b.length); if (c & 128 || q + n > b.length) break; this.got(b[p] >> 4, b.slice(q, q + n)); p = q + n; }
      rest = b.slice(p); if (rest.length > 70000) w.close(); };
    w.onclose = () => { this.ok = false; if (this.live && ++this.tries < 6) setTimeout(() => this.live && this.open(), 1500 * this.tries); };
  }
  got(k, b) { if (k === 2 && b[1] === 0) this.w.send(mpacket(0x82, [0, 1, ...mstr(this.topic), 0])); else if (k === 9) { this.ok = true; this.okAt = now(); this.tries = 0; this.onOk?.(); } else if (k === 3) { const d = b.slice(2 + (b[0] << 8 | b[1])); if (d.length > 4) this.onMail(d); } }
  send(topic, d) { if (this.w?.readyState !== 1) return; const t = mstr(topic), b = new Uint8Array(t.length + d.length); b.set(t); b.set(d, t.length); this.w.send(mpacket(0x30, b)); }
  close() { this.live = false; clearInterval(this.keep); try { this.w.close(); } catch {} }
}

// Relay: side 0 = laptop, side 1 = phone. Payload first byte: 0=input 1=event 2=ping/pong 3=hello-ack
class Relay {
  constructor(code, side, on) { this.code = code; this.side = side; this.on = on; this.lines = []; this.key = null; this.agreed = -1; this.pending = []; sealKey(code).then(k => this.key = k).catch(() => {});
    const box = 'FROSTLINE/pad/' + hash53('topic ' + code) + '/'; this.mine = box + side;
    this.lines = RELAYS.map(r => new MqttLine(r, box + (1 - side), d => this.got(d), () => this.flush())); }
  flush() { const q = this.pending.splice(0); for (const [kind, data, all] of q) this.send(kind, data, all); }
  agree(i) { if (Number.isInteger(i) && i >= 0 && i < this.lines.length) this.agreed = i; }
  bestIndex() { const b = this.best(); return b ? this.lines.indexOf(b) : -1; }
  got(d) { // hot path stays synchronous so pong/input never wait on WebCrypto
    if (d[0] === 0) { const x = unsealSync(this.code, d); this.on(x[0], x.slice(1)); return; }
    unseal(this.key, this.code, d).then(x => this.on(x[0], x.slice(1))).catch(() => {}); }
  best() { // ONE agreed broker for the hot path: the broker named in the
    // peer's hello if we have it up, else first live broker in the shared
    // preference order — both sides run the same order, so they converge
    // on the same broker instead of ping-ponging via two different ones
    // (that doubled relay RTT: Kabir's steady ~330 ms). Hot-path packets
    // still go to one broker only; signalling (kind 4) goes to all.
    if (this.agreed >= 0 && this.lines[this.agreed]?.ok) return this.lines[this.agreed];
    for (const l of this.lines) if (l.ok) return l; return null; }
  send(kind, data, all = false) { const line = this.best(); if (!line) { if (all && this.pending.length < 80) this.pending.push([kind, data, all]); return; }
    const x = new Uint8Array(1 + data.length); x[0] = kind; x.set(data, 1);
    if (kind === 0 || kind === 2) { line.send(this.mine, sealSync(this.code, x)); return; }
    if (all && this.lines.some(l => !l.ok) && this.pending.length < 80) this.pending.push([kind, data, all]);
    seal(this.key, this.code, x).then(s => { if (all) { for (const l of this.lines) if (l.ok) l.send(this.mine, s); } else { const l = this.best(); if (l) l.send(this.mine, s); } }).catch(() => {}); }
  get up() { return this.lines.some(l => l.ok); }
  close() { for (const l of this.lines) l.close(); }
}

// Signalling: PeerJS public post office + same-origin BroadcastChannel (lab/local).
class Signalling {
  constructor(id, code, onMail) {
    this.id = id; this.onMail = onMail; this.live = true; this.tries = 0; this.seen = new Set(); this.queue = []; this.opened = false; this.onSend = null;
    try { this.bc = new BroadcastChannel('frostline-pad-' + code); this.bc.onmessage = e => this.mail(e.data); } catch {}
    this.open();
    this.heart = setInterval(() => { if (this.ws?.readyState === 1) this.ws.send('{"type":"HEARTBEAT"}'); else if (this.live && (!this.ws || this.ws.readyState > 1)) this.open(); }, 8000);
  }
  open() {
    let w; try { w = this.ws = new WebSocket(`${POST}&id=${this.id}&token=${rand(12)}`); } catch { return; } this.opened = false;
    w.onmessage = e => { if (w !== this.ws) return; let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'OPEN') { this.tries = 0; this.opened = true; this.flush(); }
      else if (m.type === 'ID-TAKEN') { // stale socket still holds our id: retry same id shortly; MQTT signalling carries offers meanwhile
        this.idTaken = true; try { w.close(); } catch {} if (this.live) setTimeout(() => this.live && this.open(), 1500); }
      else if (m.type !== 'ERROR' && m.type !== 'HEARTBEAT') this.mail(m); };
    w.onclose = () => { if (w === this.ws) this.opened = false; if (this.idTaken) { this.idTaken = false; return; } if (w === this.ws && this.live && ++this.tries < 8) setTimeout(() => this.live && this.open(), 700 * this.tries); };
  }
  flush() { if (!this.opened || this.ws?.readyState !== 1) return; const q = this.queue.splice(0); for (const t of q) this.ws.send(t); }
  mail(m) { if (!this.live || !m || m.dst !== this.id || typeof m.src !== 'string') return; const n = m.payload?.n; if (n) { if (this.seen.has(n)) return; this.seen.add(n); if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value); } this.onMail(m.src, m.type, m.payload || {}); }
  send(dst, type, payload) { const m = { type, dst, src: this.id, payload: { ...payload, n: this.id.slice(-6) + '-' + (++this.n || (this.n = 1)) } };
    const t = JSON.stringify(m);
    // Never drop signalling: queue until PeerJS registration (OPEN), and
    // always also carry it over the MQTT relay (all brokers, receiver
    // dedupes by payload.n) so PeerJS is not a single point of failure —
    // a lost first OFFER/candidate was a prime suspect in relay lock-in.
    if (this.opened && this.ws?.readyState === 1) this.ws.send(t); else if (this.queue.length < 120) this.queue.push(t);
    try { this.onSend?.(m); } catch {}
    try { this.bc?.postMessage(m); } catch {} }
  close() { this.live = false; clearInterval(this.heart); try { this.ws?.close(); } catch {} try { this.bc?.close(); } catch {} }
}

const hostIdOf = code => 'frostline-h-' + code.toLowerCase();

// ---------------- laptop side ----------------
// on: { input(state, meta), event(name, data), status(state, transport) }
export class PadHost {
  constructor(on) { this.on = on; this.state = { steer: 0, stickY: 0, tuck: false, slide: false, jump: false, surge: false, jumpEdges: 0, surgeEdges: 0 };
    this.connected = false; this.transport = 'none'; this.lastSeq = -1; this.lastSeen = 0; this.activeId = null; this.pc = null; this.fast = null; this.ctl = null; this.heldIce = [];
    this.watch = setInterval(() => this.tickWatch(), 200); }
  start(code) { this.stopNet(); this.code = code; this.id = hostIdOf(code); this.connected = false; this.transport = 'none'; this.activeId = null; this.lastSeq = -1;
    this.sig = new Signalling(this.id, code, (src, type, p) => this.mail(src, type, p));
    this.relay = new Relay(code, 0, (kind, data) => this.relayGot(kind, data));
    this.sig.onSend = m => this.relay.send(4, enc(JSON.stringify(m)), true);
    try { this.bc?.close(); this.bc = new BroadcastChannel('frostline-pad-' + code + '-data');
      this.bc.onmessage = e => { const m = e.data; if (!m || m.from !== 'phone') return;
        if (m.kind === 'input') { if (!(this.transport === 'webrtc' && this.connected)) this.acceptInput(new Uint8Array(m.data), 'local-relay'); }
        else if (m.kind === 'event') this.event(m.data);
        else if (m.kind === 'ping') { this.lastSeen = now(); this.bc.postMessage({ from: 'host', kind: 'pong', data: m.data }); }
        else if (m.kind === 'hello' && m.data?.code === this.code) { if (this.connected && this.activeId && m.data.id !== this.activeId && now() - this.lastSeen < 10000) return; this.activeId = m.data.id || this.activeId; this.lastSeen = now();
          if (!this.connected) { this.connected = true; this.transport = 'local-relay'; this.on.status('connected', 'local-relay'); }
          this.bc.postMessage({ from: 'host', kind: 'hello-ack' }); } }; } catch {}
    this.born = now(); this.on.status('waiting', 'none'); }
  rotate() { const c = newCode(); this.start(c); return c; }
  stopNet() { this.sig?.close(); this.relay?.close(); try { this.bc?.close(); } catch {} try { this.pc?.close(); } catch {} this.pc = this.fast = this.ctl = null; }
  close() { clearInterval(this.watch); this.stopNet(); }
  tickWatch() {
    if (!this.code) return;
    if (!this.connected && now() - this.born > 600000) { this.on.status('expired', 'none'); return; } // 10 min QR expiry, host UI rotates
    if (this.connected && now() - this.lastSeen > 500 && (this.state.steer || this.state.tuck || this.state.slide || this.state.jump || this.state.surge)) this.zero();
    if (this.connected && now() - this.lastSeen > 2500) { this.connected = false; this.transport = 'none'; this.activeId = null; this.born = now(); this.zero(); this.on.status('reconnecting', 'none'); }
  }
  zero() { this.state = { ...this.state, steer: 0, stickY: 0, tuck: false, slide: false, jump: false, surge: false }; this.on.input(this.state, { zeroed: true }); }
  acceptInput(b, via) {
    const s = decodeInput(b); if (!s) return;
    if (this.lastSeq >= 0 && ((s.seq - this.lastSeq) & 65535) > 32768) return; // stale / out of order
    this.lastSeq = s.seq; this.lastSeen = now();
    const jumpEdge = ((s.jumpEdges - this.state.jumpEdges) & 255) > 0 && ((s.jumpEdges - this.state.jumpEdges) & 255) < 128;
    const surgeEdge = ((s.surgeEdges - this.state.surgeEdges) & 255) > 0 && ((s.surgeEdges - this.state.surgeEdges) & 255) < 128;
    this.state = s;
    if (!this.connected) { this.connected = true; this.transport = via; this.on.status('connected', via); }
    else if (via === 'webrtc' && this.transport !== 'webrtc') { this.transport = 'webrtc'; this.on.status('connected', 'webrtc'); }
    this.on.input(s, { via, jumpEdge, surgeEdge });
  }
  relayGot(kind, data) {
    if (kind === 0) { if (this.transport === 'webrtc' && this.connected && now() - this.lastSeen < 1500) return; this.acceptInput(data, 'relay'); }
    else if (kind === 1) { try { const m = JSON.parse(dec(data)); this.event(m); } catch {} }
    else if (kind === 2 && data[0] === 2) { this.lastSeen = now(); this.relay.send(2, pingPacket(3, new DataView(data.buffer, data.byteOffset).getUint16(1), new DataView(data.buffer, data.byteOffset).getFloat64(2))); }
    else if (kind === 4) { try { this.sig.mail(JSON.parse(dec(data))); } catch {} }
    else if (kind === 3) { try { const m = JSON.parse(dec(data)); if (m.code === this.code) { this.relay.agree(m.b); this.activeId = m.id || this.activeId; this.lastSeen = now(); if (!this.connected) { this.connected = true; this.transport = 'relay'; this.on.status('connected', 'relay'); } this.relay.send(3, enc(JSON.stringify({ t: 'hello-ack', b: this.relay.bestIndex() }))); } } catch {} }
  }
  event(m) { if (!m || typeof m.t !== 'string') return; this.lastSeen = now();
    if (m.t === 'hello') { if (m.code !== this.code) return; this.relay?.agree(m.b); this.activeId = m.id || this.activeId; this.sendEvent({ t: 'hello-ack', b: this.relay?.bestIndex() }); return; }
    if (m.t === 'disconnect') { this.connected = false; this.transport = 'none'; this.activeId = null; this.zero(); this.on.event('disconnect', m); this.on.status('waiting', 'none'); return; }
    this.on.event(m.t, m); }
  sendEvent(m) { const t = JSON.stringify(m); if (this.ctl?.readyState === 'open') this.ctl.send(t); else this.relay?.send(1, enc(t)); try { this.bc?.postMessage({ from: 'host', kind: 'event', data: m }); } catch {} }
  async mail(src, type, p) {
    if (type === 'OFFER') {
      if (this.connected && this.activeId && src !== this.activeId && now() - this.lastSeen < 10000) return; // one controller only
      if (p.code && p.code !== this.code) return;
      if (src === this.activeId && this.pc && this.transport === 'webrtc' && this.connected) return; // already direct
      if (src === this.activeId && this.pc && p.att === this.pcAtt && now() - (this.pcBorn || 0) < 12000) return; // same attempt still negotiating
      this.activeId = src; this.pcBorn = now(); this.pcAtt = p.att;
      try { this.pc?.close(); } catch {}
      const pc = this.pc = new RTCPeerConnection(RTC); this.heldIce = this.heldIce || [];
      pc.onicecandidate = e => e.candidate && this.sig.send(src, 'CANDIDATE', { candidate: e.candidate.toJSON(), connectionId: p.connectionId, att: p.att });
      pc.ondatachannel = e => { const ch = e.channel; ch.binaryType = 'arraybuffer';
        if (ch.label === 'pad-fast') { this.fast = ch; ch.onmessage = ev => { const b = new Uint8Array(ev.data); if (b[0] === 1) this.acceptInput(b, 'webrtc'); else if (b[0] === 2) { this.lastSeen = now(); if (ch.readyState === 'open') ch.send(pingPacket(3, new DataView(ev.data).getUint16(1), new DataView(ev.data).getFloat64(2))); } }; }
        else if (ch.label === 'pad-ctl') { this.ctl = ch; ch.onmessage = ev => { try { this.event(JSON.parse(ev.data)); } catch {} }; } };
      pc.onconnectionstatechange = () => { if (pc !== this.pc) return; if (pc.connectionState === 'connected') { this.lastSeen = now(); } if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { if (this.transport === 'webrtc') this.transport = this.connected ? 'relay' : 'none'; } };
      try { await pc.setRemoteDescription({ type: 'offer', sdp: p.sdp?.sdp || p.sdp }); for (const c of this.heldIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        await pc.setLocalDescription(await pc.createAnswer());
        this.sig.send(src, 'ANSWER', { sdp: { type: 'answer', sdp: pc.localDescription.sdp }, connectionId: p.connectionId, att: p.att }); } catch {}
    } else if (type === 'CANDIDATE') {
      if (src === this.activeId && this.pc && this.pc.remoteDescription) this.pc.addIceCandidate(p.candidate).catch(() => {});
      else if (this.heldIce.length < 60) this.heldIce.push(p.candidate); // trickle can beat the offer over MQTT
    }
  }
}

// ---------------- phone side ----------------
// on: { status(state, transport, rttMedian), event(name, data) }
export class PadClient {
  constructor(code, on) { this.code = code; this.on = on; this.id = 'frostline-p-' + rand(12); this.hostId = hostIdOf(code);
    this.connected = false; this.transport = 'none'; this.seq = 0; this.pingSeq = 0; this.rtts = []; this.sent = 0; this.dead = false;
    this.sig = new Signalling(this.id, code, (src, type, p) => this.mail(src, type, p));
    this.relay = new Relay(code, 1, (kind, data) => this.relayGot(kind, data));
    this.sig.onSend = m => this.relay.send(4, enc(JSON.stringify(m)), true);
    try { this.bc = new BroadcastChannel('frostline-pad-' + code + '-data');
      this.bc.onmessage = e => { const m = e.data; if (!m || m.from !== 'host') return;
        if (m.kind === 'hello-ack') { if (this.transport !== 'webrtc') this.setConnected('local-relay'); }
        else if (m.kind === 'pong') this.pong(m.data);
        else if (m.kind === 'event') { if (m.data.t === 'hello-ack') { this.relay.agree(m.data.b); if (this.transport !== 'webrtc') this.setConnected('local-relay'); } else this.on.event(m.data.t, m.data); } }; } catch {}
    this.offer(); this.retry = setInterval(() => { if (!this.dead && this.transport !== 'webrtc' && now() - (this.lastOffer || 0) > 6000) this.offer(); }, 2000); // keep upgrading to direct even while relay carries input
    this.relayTimer = setTimeout(() => this.tryRelay(), 1200); // relay hello early; direct WebRTC still upgrades over it
    this.pinger = setInterval(() => this.ping(), 500); }
  async offer() {
    if (this.dead || this.offering) return; this.offering = true; this.lastOffer = now(); this.att = (this.att || 0) + 1;
    try { this.pc?.close(); } catch {}
    const pc = this.pc = new RTCPeerConnection(RTC); this.heldIce = [];
    this.fast = pc.createDataChannel('pad-fast', { ordered: false, maxRetransmits: 0 }); this.fast.binaryType = 'arraybuffer';
    this.ctl = pc.createDataChannel('pad-ctl', { ordered: true });
    this.fast.onopen = () => { this.setConnected('webrtc'); this.hello(); };
    this.fast.onmessage = ev => { const b = new Uint8Array(ev.data); if (b[0] === 3) this.pong(new DataView(ev.data).getFloat64(2)); };
    this.ctl.onopen = () => this.hello();
    this.ctl.onmessage = ev => { try { const m = JSON.parse(ev.data); if (m.t === 'hello-ack') this.setConnected('webrtc'); else this.on.event(m.t, m); } catch {} };
    const att = this.att; pc.onicecandidate = e => e.candidate && this.sig.send(this.hostId, 'CANDIDATE', { candidate: e.candidate.toJSON(), connectionId: this.id, att });
    pc.onconnectionstatechange = () => { if (pc !== this.pc) return; if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { if (this.transport === 'webrtc') { this.transport = 'none'; this.connected = false; this.on.status('reconnecting', 'none', this.median()); this.tryRelay(); setTimeout(() => this.offer(), 400); } } };
    try { await pc.setLocalDescription(await pc.createOffer());
      this.sig.send(this.hostId, 'OFFER', { sdp: { type: 'offer', sdp: pc.localDescription.sdp }, type: 'data', connectionId: this.id, label: this.id, reliable: true, code: this.code, att: this.att }); } catch {}
    this.offering = false;
  }
  async mail(src, type, p) { if (src !== this.hostId || !this.pc) return; if (p.att && p.att !== this.att) return; // stale attempt
    try { if (type === 'ANSWER') { await this.pc.setRemoteDescription({ type: 'answer', sdp: p.sdp?.sdp || p.sdp }); for (const c of this.heldIce.splice(0)) await this.pc.addIceCandidate(c).catch(() => {}); }
      else if (type === 'CANDIDATE') { if (this.pc.remoteDescription) await this.pc.addIceCandidate(p.candidate).catch(() => {}); else this.heldIce.push(p.candidate); } } catch {} }
  hello() { this.sendEvent({ t: 'hello', code: this.code, id: this.id, b: this.relay.bestIndex() }); if (this.transport !== 'webrtc') this.relay.send(3, enc(JSON.stringify({ code: this.code, id: this.id, b: this.relay.bestIndex() }))); try { this.bc?.postMessage({ from: 'phone', kind: 'hello', data: { code: this.code, id: this.id } }); } catch {} }
  tryRelay() { if (this.dead || this.transport === 'webrtc') return; this.hello(); }
  relayGot(kind, data) {
    if (kind === 4) { try { this.sig.mail(JSON.parse(dec(data))); } catch {} }
    else if (kind === 3) { try { this.relay.agree(JSON.parse(dec(data)).b); } catch {} if (this.transport !== 'webrtc') this.setConnected('relay'); }
    else if (kind === 1) { try { const m = JSON.parse(dec(data)); if (m.t === 'hello-ack') { this.relay.agree(m.b); if (this.transport !== 'webrtc') this.setConnected('relay'); } else this.on.event(m.t, m); } catch {} }
    else if (kind === 2 && data[0] === 3) this.pong(new DataView(data.buffer, data.byteOffset).getFloat64(2));
  }
  setConnected(via) { const was = this.connected; this.connected = true; const next = (via === 'webrtc' || this.transport !== 'webrtc') ? via : this.transport; if (next !== this.transport) { this.transport = next; this.rtts = []; this.lastPongT = 0; } this.on.status('connected', this.transport, this.median()); if (!was) this.on.event('__connected', { via }); }
  median() { if (!this.rtts.length) return null; const a = [...this.rtts].sort((x, y) => x - y); return a[a.length >> 1]; }
  stats() { const a = [...this.rtts].sort((x, y) => x - y); const q = p => a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null;
    return { transport: this.transport, connected: this.connected, sent: this.sent, rttSamples: a.length, p50: q(.5), p95: q(.95), min: a[0] ?? null, max: a[a.length - 1] ?? null }; }
  pong(t) { if (t === this.lastPongT) return; this.lastPongT = t; const r = now() - t; if (r >= 0 && r < 5000) { this.rtts.push(r); if (this.rtts.length > 12) this.rtts.shift(); this.on.status(this.connected ? 'connected' : 'connecting', this.transport, this.median()); } }
  ping() { if (this.dead || !this.connected) return; const p = pingPacket(2, ++this.pingSeq, now());
    if (this.fast?.readyState === 'open') this.fast.send(p);
    else if (this.transport === 'local-relay') { try { this.bc?.postMessage({ from: 'phone', kind: 'ping', data: new DataView(p.buffer).getFloat64(2) }); } catch {} }
    else this.relay.send(2, p); }
  sendInput(state) { if (this.dead) return; const b = encodeInput(++this.seq, state); this.sent++;
    if (this.fast?.readyState === 'open') { if (this.fast.bufferedAmount < 8000) this.fast.send(b); return; }
    if (this.transport === 'local-relay') { try { this.bc?.postMessage({ from: 'phone', kind: 'input', data: [...b] }); } catch {} return; }
    this.relay.send(0, b); }
  sendEvent(m) { const t = JSON.stringify(m); if (this.ctl?.readyState === 'open') this.ctl.send(t); if (this.transport !== 'webrtc') { this.relay.send(1, enc(t)); try { this.bc?.postMessage({ from: 'phone', kind: 'event', data: m }); } catch {} } }
  reconnect() { this.connected = false; this.transport = 'none'; this.on.status('reconnecting', 'none', null); this.offer(); setTimeout(() => this.tryRelay(), 1200); }
  close(sendBye = true) { this.dead = true; if (sendBye) this.sendEvent({ t: 'disconnect' }); clearInterval(this.retry); clearInterval(this.pinger); clearTimeout(this.relayTimer);
    setTimeout(() => { this.sig.close(); this.relay.close(); try { this.bc?.close(); } catch {} try { this.pc?.close(); } catch {} }, sendBye ? 250 : 0); }
}

// exported for QA unit tests (signalling queue / broker agreement)
export { Signalling, Relay };
