/* Arul Strings: the instrument itself. Strings, touch, drawing, controls, recording. */
import { SCALES, NOTES, clamp, lenToMidi, midiToLen, snap, climb, label, colour } from './music.js';
import * as audio from './audio.js';
import * as hands from './hands.js';

const $ = id => document.getElementById(id);
const canvas = $('stage'), g = canvas.getContext('2d', { alpha: false }), video = $('cam');
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const KEY = 'arul-strings';

/* ---- state, remembered on this device ---- */
const S = { voice: 'veena', scale: 'mohanam', key: 0, layout: 'harp', octave: 0, volume: .8, sens: 1, dim: .45, names: 'swara', frame: 'fit', points: true, drone: false, own: null };
try { const old = JSON.parse(localStorage.getItem(KEY)); if (old) for (const k in S) if (typeof old[k] === typeof S[k] || k === 'own') S[k] = old[k] ?? S[k]; } catch {}
if (!SCALES[S.scale]) S.scale = 'mohanam';
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({ ...S, own: S.layout === 'custom' ? strings.map(({ ax, ay, bx, by, off }) => ({ ax, ay, bx, by, off })) : null })); } catch {} }, 250); };

let W = 800, H = 500, U = 632, dpr = 1;                  // stage size in css px; U is the unit for lengths and speeds
let strings = [], past = [], nextId = 1, mode = 'play', camOn = false, plucked = 0, drawn = 0;
const sparks = [], grabs = new Map(), arm = new Map(), dots = [];

/* ---- strings: ends are stored as fractions of the stage ---- */
const ends = s => [s.ax * W, s.ay * H, s.bx * W, s.by * H];
const len = s => { const [a, b, c, d] = ends(s); return Math.hypot(c - a, d - b) / U; };
const pitch = s => lenToMidi(len(s)) + s.off;            // before snapping
function make(ax, ay, bx, by, off = 12 * S.octave, id = nextId++) { const s = { id, ax: ax / W, ay: ay / H, bx: bx / W, by: by / H, off, midi: 60, v: 0, t: -9, at: .5, voice: null, hit: 0 }; s.midi = snap(pitch(s), S.scale, S.key); return s; }
const resnap = () => strings.forEach(s => { s.midi = snap(pitch(s), S.scale, S.key); });
const remember = () => { past.push({ layout: S.layout, list: strings.map(s => ({ ...s, voice: null })) }); if (past.length > 40) past.shift(); $('undo').disabled = false; };
const own = () => { S.layout = 'custom'; $('layout').value = 'custom'; };
const hush = s => { if (s.voice) s.voice.damp(.12); };

function setLayout(name) {
  strings.forEach(hush); strings = [];
  const from = 60 + 12 * S.octave - (S.key > 6 ? 12 : 0), off = 12 * S.octave;
  const put = (note, room, place) => { const L = Math.min(midiToLen(note - off) * U, room); const s = make(...place(L)); s.off = note - lenToMidi(len(s)); s.midi = snap(note, S.scale, S.key); strings.push(s); };
  if (name === 'harp') {
    const n = 10, x0 = Math.max(W * .1, W / 2 - U * .52), step = (W - 2 * x0) / (n - 1);
    climb(S.scale, S.key, from, n).forEach((m, i) => put(m, H * .66, L => { const x = x0 + i * step, base = H * (.86 - .012 * i); return [x, base - L, x, base]; }));
  } else if (name === 'hands') {
    const tall = H > W * 1.1, list = climb(S.scale, S.key, from, 10), gap = tall ? 0 : Math.min(W * .12, U * .16);
    list.forEach((m, i) => {
      const right = i < 5, r = i % 5, y = tall ? H * (.86 - r * .08 - (right ? 0 : .38)) : H * (.8 - r * .135);
      put(m, tall ? W * .8 : W / 2 - gap - W * .05, L => tall ? [W / 2 - L / 2, y, W / 2 + L / 2, y] : right ? [W / 2 + gap, y, W / 2 + gap + L, y] : [W / 2 - gap - L, y, W / 2 - gap, y]);
    });
  }
  S.layout = name; $('layout').value = name; save();
}
function restore() {
  if (S.layout === 'custom' && Array.isArray(S.own)) { strings = S.own.filter(o => [o.ax, o.ay, o.bx, o.by, o.off].every(Number.isFinite)).slice(0, 60).map(o => make(o.ax * W, o.ay * H, o.bx * W, o.by * H, o.off)); }
  else setLayout(S.layout === 'custom' ? 'harp' : S.layout);
}

/* ---- playing ---- */
function sound() { audio.start(S.volume); if (S.drone && !droneOn) setDrone(true); }
let droneOn = false;
function setDrone(on) { droneOn = on; const sc = SCALES[S.scale].s; audio.drone(on, S.key, !sc || sc.includes(7) ? 7 : 5); }

function pluck(s, at, v, delay = 0) {
  const now = performance.now() / 1000; if (now - s.hit < .11) return; s.hit = now;
  v = clamp(v, .14, 1);
  if (s.voice) s.voice.damp(.03);
  s.voice = audio.note(S.voice, s.midi, v, delay, ((s.ax + s.bx) / 2 - .5) * 1.1);
  s.v = v; s.t = now + delay; s.at = clamp(at, .08, .92); s.live = s.midi;
  const [a, b, c, d] = ends(s), x = a + (c - a) * at, y = b + (d - b) * at, col = colour(s.midi);
  if (!calm.matches) for (let i = 0, n = 5 + v * 16 | 0; i < n && sparks.length < 260; i++) { const r = Math.random() * 6.28, q = (.05 + Math.random() * .5) * U * v; sparks.push({ x, y, vx: Math.cos(r) * q, vy: Math.sin(r) * q - U * .12, t: now + delay, life: .35 + Math.random() * .6, col, r: 1 + Math.random() * 2 }); }
  plucked++; coach();
}

/* A fingertip went from one place to another in dt seconds. Pluck whatever it crossed, in order. */
function sweep(who, x0, y0, x1, y1, dt, skip) {
  const rx = x1 - x0, ry = y1 - y0, far = Math.hypot(rx, ry), hits = [];
  for (const s of strings) {
    if (s === skip) continue;
    const [ax, ay, bx, by] = ends(s), sx = bx - ax, sy = by - ay, L = Math.hypot(sx, sy) || 1, k = who + '|' + s.id;
    const cross = rx * sy - ry * sx;
    if (far > .01 && Math.abs(cross) > 1e-6) {
      const u = ((ax - x0) * sy - (ay - y0) * sx) / cross, t = ((ax - x0) * ry - (ay - y0) * rx) / cross;
      const speed = Math.abs(cross) / L / dt / U;           // how fast it went across, not along
      if (u >= 0 && u <= 1 && t >= 0 && t <= 1 && arm.get(k) !== false && speed > .22) { hits.push([u, s, t, speed]); arm.set(k, false); }
    }
    if (Math.abs((x1 - ax) * sy - (y1 - ay) * sx) / L > .012 * U) arm.delete(k);   // must leave the string before it can pluck again
  }
  hits.sort((a, b) => a[0] - b[0]).forEach(([u, s, t, speed]) => pluck(s, t, (.16 + .84 * clamp((speed - .2) / 3.6, 0, 1) ** .6) * S.sens, Math.min(u * dt, .05)));
}

/* ---- pinch or drag: make, stretch, carry, remove ---- */
function toLine(s, x, y) { const [a, b, c, d] = ends(s), q = (c - a) ** 2 + (d - b) ** 2 || 1, t = clamp(((x - a) * (c - a) + (y - b) * (d - b)) / q, 0, 1); return [Math.hypot(x - a - t * (c - a), y - b - t * (d - b)), t]; }
function target(x, y, reach) {
  let best = null, gap = reach;
  for (const s of strings) { const [a, b, c, d] = ends(s); for (const [e, px, py] of [['a', a, b], ['b', c, d]]) { const q = Math.hypot(x - px, y - py); if (q < gap && ![...grabs.values()].some(h => h.s === s && h.end === e)) { gap = q; best = { s, end: e }; } } }
  if (best) return best;
  gap = reach * .55;
  for (const s of strings) { const [q, t] = toLine(s, x, y); if (q < gap && t > .15 && t < .85) { gap = q; best = { s, end: 'all' }; } }
  return best;
}
function grab(who, x, y, reach) {
  const h = target(x, y, reach * U); remember();
  if (h) grabs.set(who, { ...h, x, y, old: h.s.midi }); else grabs.set(who, { s: null, x, y, x0: x, y0: y });
}
function drag(who, x, y) {
  const h = grabs.get(who); if (!h) return;
  x = clamp(x, 0, W); y = clamp(y, 0, H);
  if (!h.s) {
    if (Math.hypot(x - h.x0, y - h.y0) < .05 * U) return;
    h.s = make(h.x0, h.y0, x, y); h.end = 'b'; h.fresh = true; strings.push(h.s); own();
  } else if (h.end === 'all') { const dx = clamp((x - h.x) / W, -Math.min(h.s.ax, h.s.bx), 1 - Math.max(h.s.ax, h.s.bx)), dy = clamp((y - h.y) / H, -Math.min(h.s.ay, h.s.by), 1 - Math.max(h.s.ay, h.s.by)); h.s.ax += dx; h.s.bx += dx; h.s.ay += dy; h.s.by += dy; own(); }
  else { h.s[h.end + 'x'] = x / W; h.s[h.end + 'y'] = y / H; own(); }
  h.x = x; h.y = y;
  if (h.end !== 'all') { h.s.live = clamp(pitch(h.s), 24, 108); h.s.midi = snap(pitch(h.s), S.scale, S.key); h.s.tiny = len(h.s) < .06; if (h.s.voice) h.s.voice.bend(h.s.live, .02); }
}
function release(who) {
  const h = grabs.get(who); if (!h) return; grabs.delete(who);
  if (!h.s) { past.pop(); $('undo').disabled = !past.length; return; }
  const s = h.s, held = [...grabs.values()].some(o => o.s === s);
  if (s.tiny && !held) { hush(s); strings = strings.filter(o => o !== s); }
  else if (h.end !== 'all' && !held) { if (s.voice && !s.voice.ended && performance.now() / 1000 - s.t < 2.5) s.voice.bend(s.midi, .05); else { s.hit = 0; pluck(s, .5, .3); } }   // settle on the note, or let it speak once
  s.tiny = false; if (h.fresh) { drawn++; coach(); }
  save();
}

/* ---- touch and mouse ---- */
const touch = new Map();
const spot = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', e => {
  sound(); stopTune(); canvas.setPointerCapture(e.pointerId); const [x, y] = spot(e), draw = mode === 'draw' || e.shiftKey;
  touch.set(e.pointerId, { x, y, t: e.timeStamp, draw });
  if (draw) return grab('p' + e.pointerId, x, y, e.pointerType === 'mouse' ? .035 : .06);
  let best = null, gap = e.pointerType === 'mouse' ? 9 : 16; for (const s of strings) { const [q, t] = toLine(s, x, y); if (q < gap) { gap = q; best = [s, t]; } }
  if (best) { pluck(best[0], best[1], .55 * S.sens); arm.set('p' + e.pointerId + '|' + best[0].id, false); }
});
canvas.addEventListener('pointermove', e => {
  const p = touch.get(e.pointerId); if (!p) return; const [x, y] = spot(e);
  if (p.draw) drag('p' + e.pointerId, x, y); else sweep('p' + e.pointerId, p.x, p.y, x, y, Math.max(.004, (e.timeStamp - p.t) / 1000));
  p.x = x; p.y = y; p.t = e.timeStamp;
});
for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, e => { const p = touch.get(e.pointerId); touch.delete(e.pointerId); if (p && p.draw) release('p' + e.pointerId); for (const a of arm.keys()) if (a.startsWith('p' + e.pointerId + '|')) arm.delete(a); });

/* ---- hands ---- */
const gestures = new hands.Gestures({
  pinch: (id, x, y) => { stopTune(); grab('h' + id, x * U, y * U, .06); },
  drag: (id, x, y) => drag('h' + id, x * U, y * U),
  release: id => release('h' + id),
  finger: (who, x0, y0, x1, y1, dt) => sweep('h' + who, x0 * U, y0 * U, x1 * U, y1 * U, dt),
  lost: () => {}
});
function cover() { const vw = video.videoWidth || 16, vh = video.videoHeight || 9, k = Math.max(W / vw, H / vh); return [vw * k, vh * k, (W - vw * k) / 2, (H - vh * k) / 2]; }
function onHands(list, t) {
  const [cw, ch, cx, cy] = cover();
  gestures.update(list.map(p => { const q = new Float32Array(42); for (let i = 0; i < 21; i++) { q[i * 2] = (W - (cx + p[i * 2] * cw)) / U; q[i * 2 + 1] = (cy + p[i * 2 + 1] * ch) / U; } return q; }), t);   // mirrored, like a looking glass
  if (list.length && !sawHands) { sawHands = true; coach(); }
}
let sawHands = false, starting = false, hold = 0;
async function camera() {
  if (camOn || starting) { hands.close(video); camOn = starting = false; gestures.update([], performance.now() + 1e4); $('load').hidden = true; cameraLook(); coach(); return; }
  stopTune(); hold = 0; sound(); starting = true; say('Allow the camera when your browser asks', 0); cameraLook();
  try {
    await hands.open(video, onHands, p => { $('load').hidden = false; $('load').firstElementChild.style.width = p * 100 + '%'; if (starting) say(p < .99 ? `Loading the hand tracker: ${Math.round(p * 100)}%` : 'Starting the hand tracker', 0); });
    if (!starting) { hands.close(video); return; }
    camOn = true; starting = false; sawHands = false; drawn = plucked = 0; coach();
  } catch (e) {
    const n = e && e.name; console.warn('camera', e); hold = performance.now() + 9000;
    say(n === 'NotFoundError' ? 'No camera found. You can still play by touch or mouse.'
      : n === 'NotReadableError' ? 'Another app is using the camera. Close it, then press Start camera again.'
      : n === 'NotAllowedError' || n === 'SecurityError' ? 'The camera is blocked here. In the Claude phone app, open this page in Chrome or on a computer. Touch still works.'
      : 'The hand tracker could not load here. Reload and try again. Touch still works.', 12000);
  }
  starting = false; $('load').hidden = true; cameraLook();
}
function cameraLook() { const b = $('camera'); b.textContent = camOn ? 'Stop camera' : starting ? 'Cancel' : 'Start camera'; b.setAttribute('aria-pressed', camOn); }

/* ---- one line of guidance at a time ---- */
let sayT; function say(text, ms = 3500) { const c = $('coach'); clearTimeout(sayT); c.textContent = text; c.classList.toggle('off', !text); if (ms && text) sayT = setTimeout(() => c.classList.add('off'), ms); }
function coach() {
  if (starting || tune || performance.now() < hold) return;      // leave a camera problem on screen long enough to read
  if (camOn) say(!sawHands ? 'Hold up both hands' : !strings.length ? 'Pinch thumb, index and middle finger, and pull to draw a string' : !drawn && !plucked ? 'Flick a finger across a string, or pinch the air and pull to draw one' : !plucked ? 'Now flick a finger across it' : !drawn && plucked > 6 ? 'Pinch three fingers together and pull to draw a string' : '', !sawHands || !plucked ? 0 : 5000);
  else say(plucked ? '' : mode === 'draw' ? 'Drag to draw a string. Longer is lower.' : strings.length ? 'Swipe across the strings' : 'Choose Draw, then drag to make a string', 0);
}

/* ---- hear the raga: up, then down ---- */
let tune = null; function stopTune() { if (tune) { clearTimeout(tune.id); tune = null; say('', 0); } }
function hear() {
  if (tune) { stopTune(); coach(); return; }
  sound(); if (S.voice !== 'piano') audio.warm(S.voice);
  const n = (SCALES[S.scale].s || SCALES.shankara.s).length + 1, base = 60 + 12 * S.octave - (S.key > 6 ? 12 : 0);
  let up = S.scale === 'chromatic' || S.scale === 'free' ? Array.from({ length: 13 }, (_, i) => base + S.key + i) : climb(S.scale, S.key, base, n);
  const seq = [...up, ...up.slice(0, -1).reverse()]; let i = 0; tune = {}; const shown = [];
  const step = () => {
    if (!tune) return; if (i >= seq.length) { tune.id = setTimeout(() => { tune = null; coach(); }, 1200); return; }
    const m = seq[i++], s = strings.find(o => Math.round(o.midi) === m);
    if (i === up.length + 1) shown.length = 0; shown.push(label(m, S.key, S.names === 'note' ? 'note' : 'swara')); say(shown.join('  '), 0);
    if (s) { s.hit = 0; const p = plucked; pluck(s, .35, .6); plucked = p; } else audio.note(S.voice, m, .6);
    tune.id = setTimeout(step, i === up.length ? 620 : 340);
  }; setTimeout(step, 60);
}

/* ---- recording: picture from the canvas, sound straight from the mixer ---- */
let rec = null, take = null;
function record() {
  if (rec) { rec.stop(); return; }
  sound(); const tr = audio.recordTrack(), pic = canvas.captureStream(30);
  const type = ['video/mp4;codecs=avc1.4D0028,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  const parts = [], began = performance.now();
  try { rec = new MediaRecorder(new MediaStream([...pic.getVideoTracks(), ...tr.stream.getAudioTracks()]), { mimeType: type, videoBitsPerSecond: 8e6, audioBitsPerSecond: 192000 }); }
  catch { tr.stop(); say('This browser cannot record video.', 5000); return; }
  rec.ondataavailable = e => e.data.size && parts.push(e.data);
  rec.onstop = () => {
    clearInterval(tick); tr.stop(); pic.getTracks().forEach(t => t.stop()); $('rec-dot').hidden = true; $('record').textContent = 'Record'; $('record').setAttribute('aria-pressed', false); rec = null;
    if (!parts.length) { say('Nothing was recorded. Try again for a few seconds longer.', 5000); return; }
    const kind = (type || 'video/webm').split(';')[0]; take = { blob: new Blob(parts, { type: kind }), ext: kind.endsWith('mp4') ? 'mp4' : 'webm' };
    $('take-v').src = take.url = URL.createObjectURL(take.blob); $('take-note').hidden = true; $('take-save').hidden = false; $('take').showModal();
  };
  const show = () => { const t = (performance.now() - began) / 1000 | 0; $('rec-dot').textContent = (t / 60 | 0) + ':' + String(t % 60).padStart(2, '0'); if (t >= 300) rec && rec.stop(); };
  const tick = setInterval(show, 500); show(); $('rec-dot').hidden = false; $('record').textContent = 'Stop recording'; $('record').setAttribute('aria-pressed', true); rec.start(1000);
}
let saver = null; const hosted = !!(window.claude && window.claude.use);
if (hosted) window.claude.use('downloads').then(d => saver = d).catch(() => {});
async function saveTake() {
  const d = new Date(), p = n => String(n).padStart(2, '0'), filename = `arul-strings-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${take.ext}`;
  const tell = t => { $('take-note').textContent = t; $('take-note').hidden = false; };
  if (!hosted) { const a = document.createElement('a'); a.href = take.url; a.download = filename; a.click(); tell('Saved to your downloads.'); return; }
  if (!saver) { tell('Saving is not available in this view. Open the page in your browser on claude.ai to save videos.'); return; }
  try { await saver.save({ filename, data: take.blob }); tell('Saved.'); }
  catch (e) { tell(e.code === 'declined' ? 'Not saved. Press Save video to try again.' : e.code === 'rate_limited' ? 'Wait a moment, then press Save video again.' : 'This app cannot save the video. Open the page in your browser and record there.'); }
}
$('take').addEventListener('close', () => { $('take-v').pause(); $('take-v').removeAttribute('src'); if (take) URL.revokeObjectURL(take.url); take = null; });

/* ---- the silk behind the strings, drawn once per size ---- */
let silk = null, border = null;
function weave() {
  const R = canvas.width, C = canvas.height, bh = Math.round(Math.max(18, H * .052) * dpr);
  silk = Object.assign(document.createElement('canvas'), { width: R, height: C }); let c = silk.getContext('2d');
  const sh = c.createLinearGradient(0, 0, R, C); sh.addColorStop(0, '#8d1239'); sh.addColorStop(.5, '#7a0f33'); sh.addColorStop(1, '#5c0a27'); c.fillStyle = sh; c.fillRect(0, 0, R, C);
  c.fillStyle = 'rgba(255,190,120,.035)'; for (let x = 0; x < R; x += 4 * dpr) c.fillRect(x, 0, dpr, C);
  c.fillStyle = 'rgba(246,181,30,.17)'; const q = Math.max(54, U * .085) * dpr;             // small woven buttas
  for (let j = 0, y = bh * 2 + q * .6; y < C - bh * 2; y += q, j++) for (let x = (j % 2 ? q : q / 2); x < R; x += q) { const r = q * .06; for (let k = 0; k < 4; k++) { c.save(); c.translate(x, y); c.rotate(k * Math.PI / 2); c.beginPath(); c.moveTo(0, -r * .3); c.quadraticCurveTo(r * .9, -r * 1.1, 0, -r * 2); c.quadraticCurveTo(-r * .9, -r * 1.1, 0, -r * .3); c.fill(); c.restore(); } }
  border = Object.assign(document.createElement('canvas'), { width: R, height: bh * 1.5 | 0 }); c = border.getContext('2d');      // temple border
  c.fillStyle = '#0a4f55'; c.fillRect(0, 0, R, bh * .8); c.fillStyle = '#f6b51e'; c.fillRect(0, bh * .12, R, bh * .07); c.fillRect(0, bh * .62, R, bh * .1);
  const w = bh * .62, n = Math.round(R / w), tw = R / n; for (let i = 0; i < n; i++) { const x = i * tw; c.fillStyle = '#0a4f55'; c.beginPath(); c.moveTo(x, bh * .79); c.lineTo(x + tw / 2, bh * 1.42); c.lineTo(x + tw, bh * .79); c.fill(); c.fillStyle = '#f6b51e'; c.beginPath(); c.moveTo(x + tw * .28, bh * .79); c.lineTo(x + tw / 2, bh * 1.13); c.lineTo(x + tw * .72, bh * .79); c.fill(); c.beginPath(); c.arc(x + tw / 2, bh * .41, bh * .1, 0, 7); c.fill(); }
}
function size() {
  const b = $('box').getBoundingClientRect(), r = { fit: 0, reel: 9 / 16, square: 1, wide: 16 / 9 }[S.frame];
  let w = b.width, h = b.height; if (r) { if (w / h > r) w = h * r; else h = w / r; }
  w = Math.max(200, Math.ceil(w)); h = Math.max(160, Math.ceil(h));
  if (w === W && h === H && silk) return; const first = !silk, had = strings.map(s => pitch(s));
  W = w; H = h; U = Math.sqrt(W * H);
  dpr = Math.min(devicePixelRatio || 1, 2, 1920 / Math.max(W, H)); if (S.frame === 'reel') dpr = Math.max(dpr, Math.min(1080 / W, 2.5));
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; canvas.width = Math.round(W * dpr / 2) * 2; canvas.height = Math.round(H * dpr / 2) * 2;
  weave(); if (first) return; if (S.layout !== 'custom') setLayout(S.layout); else strings.forEach((s, i) => { s.off += had[i] - pitch(s); });      // same notes at any size
}

/* ---- drawing, once per screen refresh ---- */
function drawString(s, now) {
  const [ax, ay, bx, by] = ends(s), L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L, ny = (bx - ax) / L;
  const held = [...grabs.values()].some(h => h.s === s), age = now - s.t, ring = age > 0 ? s.v * Math.exp(-age / 1.1) : 0;
  const m = held && s.live ? s.live : s.midi, col = s.tiny ? [255, 255, 255] : colour(m), rgb = col.join();
  const w = 2 * Math.PI * (8 + (m - 36) * .14) * age, A = Math.min(ring * U * .02, L * .11), p = s.at * Math.PI, N = ring > .01 ? 30 : 1;
  g.beginPath(); g.moveTo(ax, ay);
  for (let i = 1; i <= N; i++) { const t = i / N, y = N === 1 ? 0 : A * (Math.sin(p) * Math.sin(Math.PI * t) * Math.cos(w) + .45 * Math.sin(2 * p) * Math.sin(2 * Math.PI * t) * Math.cos(2 * w) + .3 * Math.sin(3 * p) * Math.sin(3 * Math.PI * t) * Math.cos(3 * w)) * 1.2; g.lineTo(ax + (bx - ax) * t + nx * y, ay + (by - ay) * t + ny * y); }
  const lit = .55 + ring * .9 + (held ? .3 : 0), k = clamp(U / 700, .75, 1.5);
  g.globalAlpha = s.tiny ? .4 : 1; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [wd, al] of [[20, .07], [11, .14], [5.5, .34]]) { g.lineWidth = wd * k * (1 + ring * .5); g.strokeStyle = `rgba(${rgb},${al * lit * 1.3})`; g.stroke(); }
  g.lineWidth = 2.1 * k; g.strokeStyle = `rgb(${col.map(c => Math.round(c + (255 - c) * (.35 + ring * .6))).join()})`; g.stroke();
  for (const [x, y] of [[ax, ay], [bx, by]]) { g.fillStyle = `rgba(${rgb},.28)`; g.beginPath(); g.arc(x, y, 9 * k, 0, 7); g.fill(); g.fillStyle = '#ffd670'; g.beginPath(); g.arc(x, y, 4.2 * k, 0, 7); g.fill(); }
  g.globalAlpha = 1;
}
function names(s) {
  if (S.names === 'none') return; const held = [...grabs.values()].some(h => h.s === s), [ax, ay, bx, by] = ends(s);
  const text = s.tiny ? 'Let go to remove' : label(s.midi, S.key, S.names), up = Math.abs(by - ay) > Math.abs(bx - ax);
  const [x, y] = up ? (ay < by ? [ax, ay] : [bx, by]) : (ax < bx ? [ax, ay] : [bx, by]), f = Math.round(clamp(U * .026, 14, 24) * (held ? 1.5 : 1));
  g.font = `600 ${f}px "Hind Madurai",system-ui,sans-serif`; g.textAlign = up ? 'center' : 'left'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = 'rgba(43,4,18,.75)'; g.fillStyle = '#fff1dc';
  const X = up ? x : x + 4, Y = y - 14; g.strokeText(text, X, Y); g.fillText(text, X, Y);
}
let prev = 0;
function frame(ms) {
  requestAnimationFrame(frame); const now = ms / 1000, dt = Math.min(.05, now - prev); prev = now;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  if (camOn && video.readyState > 1) { const [cw, ch, cx, cy] = cover(); g.save(); g.translate(W, 0); g.scale(-1, 1); g.drawImage(video, cx, cy, cw, ch); g.restore(); g.fillStyle = `rgba(43,4,18,${.86 * (1 - S.dim)})`; g.fillRect(0, 0, W, H); }
  else g.drawImage(silk, 0, 0, W, H);
  const bh = border.height / dpr; g.drawImage(border, 0, 0, W, bh); g.save(); g.translate(0, H); g.scale(1, -1); g.drawImage(border, 0, 0, W, bh); g.restore();
  g.globalCompositeOperation = 'lighter';
  for (const s of strings) drawString(s, now);
  for (let i = sparks.length; i--;) { const p = sparks[i], a = now - p.t; if (a > p.life) { sparks.splice(i, 1); continue; } if (a < 0) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += U * .9 * dt; p.vx *= .985; g.fillStyle = `rgba(${p.col.join()},${1 - a / p.life})`; g.beginPath(); g.arc(p.x, p.y, p.r * 1.3, 0, 7); g.fill(); }
  if (camOn) for (const s of gestures.slots) {
    if (!s.live) { dots[s.id] = null; continue; } const d = dots[s.id] ||= {}, k = 1 - Math.exp(-dt * 28);
    for (const i of hands.TIPS) { const f = s.f[i]; if (!f) continue; const q = d[i] ||= { x: f.x * U, y: f.y * U }; q.x += (f.x * U - q.x) * k; q.y += (f.y * U - q.y) * k; if (!S.points || s.pinch && i < 13) continue; g.fillStyle = 'rgba(255,214,112,.25)'; g.beginPath(); g.arc(q.x, q.y, 10, 0, 7); g.fill(); g.fillStyle = '#fff1dc'; g.beginPath(); g.arc(q.x, q.y, 3.5, 0, 7); g.fill(); }
    if (s.pinch) { g.fillStyle = 'rgba(246,181,30,.35)'; g.beginPath(); g.arc(s.px * U, s.py * U, 17, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(s.px * U, s.py * U, 6, 0, 7); g.fill(); }
    else if (s.near) { const c = gestures.centre(s), h = target(c.x * U, c.y * U, .06 * U); if (h && h.end !== 'all') { g.strokeStyle = '#ffd670'; g.lineWidth = 2; g.beginPath(); g.arc(h.s[h.end + 'x'] * W, h.s[h.end + 'y'] * H, 18, 0, 7); g.stroke(); } }
  }
  g.globalCompositeOperation = 'source-over';
  for (const s of strings) names(s);
  if (rec) { g.font = `400 ${Math.round(clamp(U * .04, 18, 34))}px "Rozha One",Georgia,serif`; g.textAlign = 'right'; g.fillStyle = '#fff1dc'; g.fillText('Arul Strings', W - 18, H - bh - 10); }
}
setInterval(() => { const t = camOn ? (hands.stats.fps ? `Tracking hands ${hands.stats.fps} times a second` : 'Camera on') : ''; if ($('status').textContent !== t) $('status').textContent = t; }, 1000);

/* ---- controls ---- */
$('scale').innerHTML = Object.entries(SCALES).map(([k, v]) => `<option value="${k}">${v.name}${v.west ? ' (' + v.west + ')' : ''}</option>`).join('');
$('key').innerHTML = NOTES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
const pick = (id, after, num) => { const e = $(id), box = e.type === 'checkbox'; box ? e.checked = S[id] : e.value = S[id]; e.addEventListener(e.type === 'range' ? 'input' : 'change', () => { S[id] = box ? e.checked : num ? +e.value : e.value; after && after(); save(); }); };
const retune = () => { stopTune(); S.layout === 'custom' ? resnap() : setLayout(S.layout); if (droneOn) setDrone(true); };
pick('voice', () => { sound(); audio.warm(S.voice); }); pick('scale', retune); pick('key', retune, 1); pick('volume', () => audio.setVolume(S.volume), 1); pick('sens', 0, 1); pick('dim', 0, 1); pick('names'); pick('points'); pick('frame', size);
let was = S.octave; pick('octave', () => { if (S.layout === 'custom') { strings.forEach(s => s.off += 12 * (S.octave - was)); resnap(); } else setLayout(S.layout); was = S.octave; }, 1);
$('layout').addEventListener('change', e => { const v = e.target.value; remember(); setLayout(v); if (v === 'empty' && !camOn) setMode('draw'); if (v !== 'empty') setMode('play'); coach(); });
function setMode(m) { mode = m; for (const k of ['play', 'draw']) $('mode-' + k).setAttribute('aria-pressed', k === m); if (!plucked || m === 'draw') { const p = plucked; plucked = m === 'draw' && !camOn ? 0 : p; coach(); plucked = p; } else coach(); }
$('mode-play').onclick = () => setMode('play'); $('mode-draw').onclick = () => setMode('draw');
$('camera').onclick = camera; $('hear').onclick = hear; $('record').onclick = record; $('take-save').onclick = saveTake; $('take-close').onclick = () => $('take').close();
if (!window.MediaRecorder || !canvas.captureStream) $('record').hidden = true;
function undo() { const p = past.pop(); if (!p) return; grabs.clear(); strings.forEach(hush); strings = p.list; S.layout = p.layout; $('layout').value = p.layout; resnap(); $('undo').disabled = !past.length; save(); }
$('undo').onclick = undo; $('undo').disabled = true;
$('clear').onclick = () => { if (!strings.length) return; remember(); grabs.clear(); setLayout('empty'); coach(); };
$('drone').onclick = () => { sound(); S.drone = !droneOn; setDrone(S.drone); $('drone').setAttribute('aria-pressed', S.drone); save(); };
$('drone').setAttribute('aria-pressed', S.drone);
$('more-open').onclick = () => { const o = $('more').hidden; $('more').hidden = !o; $('more-open').setAttribute('aria-expanded', o); };
$('help-open').onclick = () => $('help').showModal(); $('help-close').onclick = () => $('help').close();
if (document.fullscreenEnabled) { $('full').hidden = false; $('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { $('full').hidden = true; }); document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; }); }
addEventListener('keydown', e => {
  if (e.target.closest('select,input,dialog')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const i = '1234567890'.indexOf(e.key); if (i >= 0 && strings[i]) { sound(); strings[i].hit = 0; pluck(strings[i], .4, .6 * S.sens); }
});
$('box').addEventListener('pointerdown', () => { if (!$('more').hidden) $('more-open').click(); }, true);
addEventListener('pagehide', () => hands.close(video));

new ResizeObserver(size).observe($('box')); size(); restore(); retune(); cameraLook(); coach();
document.fonts && document.fonts.load('400 20px "Rozha One"').catch(() => {});
requestAnimationFrame(frame);
if (!hosted && 'serviceWorker' in navigator && location.protocol === 'https:') { document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: 'manifest.webmanifest' })); navigator.serviceWorker.register('sw.js').catch(() => {}); }
window.__arul = { get strings() { return strings; }, S, gestures, stats: hands.stats, get plucked() { return plucked; }, onHands };   // for tests and tinkering
