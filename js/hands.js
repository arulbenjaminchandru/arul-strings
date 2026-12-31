/* Camera, tracking worker, and turning 21 points per hand into gestures. */
export const TIPS = [4, 8, 12, 16, 20];
const PIP = { 4: 2, 8: 6, 12: 10, 16: 14, 20: 18 };
const dist = (p, a, b) => Math.hypot(p[a * 2] - p[b * 2], p[a * 2 + 1] - p[b * 2 + 1]);

/* One-euro style smoothing: steady when still, quick when moving. */
function smooth(slot, i, x, y, dt) {
  const f = slot.f[i];
  if (!f) { slot.f[i] = { x, y, v: 0 }; return; }
  const v = Math.hypot(x - f.x, y - f.y) / dt; f.v += (v - f.v) * .5;
  const cut = 3.5 + 14 * f.v, a = 1 - Math.exp(-2 * Math.PI * cut * dt);
  f.x += (x - f.x) * a; f.y += (y - f.y) * a;
}

/* Feed with points in stage units; calls back with pinch and finger moves.
   Knows nothing about the camera, so it can be tested with made-up hands. */
export class Gestures {
  constructor(on) { this.on = on; this.slots = [0, 1].map(id => ({ id, live: false, f: {}, pinch: false, open: 0, seen: 0, free: 0 })); }
  update(list, t) {
    const free = new Set(this.slots), pairs = [];
    list.forEach((p, k) => this.slots.forEach(s => { if (s.live) pairs.push([Math.hypot(p[0] - s.wx, p[1] - s.wy), k, s]); }));
    const used = new Map();
    for (const [d, k, s] of pairs.sort((a, b) => a[0] - b[0])) if (d < .5 && !used.has(k) && free.has(s)) { used.set(k, s); free.delete(s); }
    list.forEach((p, k) => {
      let s = used.get(k);
      if (!s) { s = [...free].find(x => !x.live) || [...free][0]; if (!s) return; free.delete(s); if (s.live) this.drop(s); }
      this.hand(s, p, t);
    });
    for (const s of free) if (s.live && t - s.seen > 280) this.drop(s);     // a short tracking gap keeps the string held
  }
  drop(s) { if (s.pinch) this.on.release(s.id); Object.assign(s, { live: false, f: {}, pinch: false, open: 0, pts: null }); this.on.lost && this.on.lost(s.id); }
  hand(s, p, t) {
    const fresh = !s.live, dt = Math.min(.2, Math.max(.008, (t - s.seen) / 1000));
    const before = {}; for (const i of TIPS) before[i] = s.f[i] && { x: s.f[i].x, y: s.f[i].y };
    s.live = true; s.wx = p[0]; s.wy = p[1]; s.seen = t; s.pts = p;
    for (const i of TIPS) smooth(s, i, p[i * 2], p[i * 2 + 1], fresh ? 1 : dt);
    const size = Math.max(dist(p, 0, 9), dist(p, 5, 17) * 1.15, .02);
    const ti = dist(p, 4, 8) / size, tm = dist(p, 4, 12) / size;
    /* A pinch needs all three fingers to start, but any two keep it, so one tracking slip doesn't drop the string. */
    const reach = dist(p, 8, 0) > dist(p, 5, 0) * .8;
    if (!s.pinch) { if (ti < .4 && tm < .48 && reach) { s.pinch = true; s.open = 0; const c = this.centre(s); s.px = c.x; s.py = c.y; this.on.pinch(s.id, c.x, c.y); } }
    else {
      const far = Math.min(ti, tm) > .52; s.open = far ? s.open + dt : 0;
      if (!far) { const c = this.centre(s); s.px = c.x; s.py = c.y; this.on.drag(s.id, c.x, c.y); }
      if (s.open > .07 && far) { s.pinch = false; s.free = t + 220; this.on.release(s.id); }
    }
    s.near = !s.pinch && ti < .8 && tm < .9;
    if (!s.pinch && t > s.free && !fresh) for (const i of TIPS) {
      if (dist(p, i, 0) < dist(p, PIP[i], 0) * 1.02 && i !== 4) continue;   // folded fingers don't pluck
      const a = before[i], b = s.f[i];
      if (a) this.on.finger(s.id + ':' + i, a.x, a.y, b.x, b.y, dt);
    }
  }
  centre(s) { const f = s.f; return { x: (f[4].x + f[8].x + f[12].x) / 3, y: (f[4].y + f[8].y + f[12].y) / 3 }; }
}

/* ---- camera and worker ---- */
const SIZES = { 'vendor/vision_wasm_internal.wasm': 9574032, 'vendor/hand_landmarker.task': 7819105 };
let worker = null, stream = null, busy = false, running = false;
export const stats = { fps: 0, delegate: '', ms: 0 };

async function bytes(url, tick) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  if (!r.body) { const b = await r.arrayBuffer(); tick(b.byteLength); return b; }
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; tick(value.length); }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return all.buffer;
}
async function load(progress, delegate) {
  if (worker) return;
  let got = 0; const total = Object.values(SIZES).reduce((a, b) => a + b);
  const tick = n => progress(Math.min(.99, (got += n) / total));
  const [wasm, model] = await Promise.all(Object.keys(SIZES).map(u => bytes(u, tick)));
  const w = new Worker('tracker.js');
  await new Promise((ok, no) => {
    w.onmessage = ({ data }) => { if (data.type === 'ready') { stats.delegate = data.delegate; ok(); } else if (data.type === 'error') no(new Error(data.message)); };
    w.onerror = e => no(new Error(e.message || 'The tracker could not start'));
    w.postMessage({ type: 'init', wasm, model, delegate }, [wasm, model]);
  });
  worker = w;
}
export async function open(video, onHands, progress, delegate) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no camera'), { name: 'NotAllowedError' });
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false });
  try {
    video.srcObject = stream; await video.play();
    await load(progress, delegate);
  } catch (e) { close(video); throw e; }
  if (!stream) return;                                  // stopped while loading
  running = true; busy = false; let n = 0, mark = performance.now(), sent = 0;
  worker.onmessage = ({ data }) => {
    if (data.type !== 'hands') return;
    busy = false; if (!running) return;
    const now = performance.now(); stats.ms = now - sent; n++;
    if (now - mark > 1000) { stats.fps = Math.round(n * 1000 / (now - mark)); n = 0; mark = now; }
    onHands(data.hands, data.t);
  };
  const step = async () => {
    if (!running) return;
    video.requestVideoFrameCallback ? video.requestVideoFrameCallback(step) : setTimeout(step, 33);
    if (busy || video.readyState < 2 || document.hidden) return;             // drop frames rather than fall behind
    busy = true; sent = performance.now();
    try {
      const w = Math.min(640, video.videoWidth), h = Math.round(w * video.videoHeight / video.videoWidth);
      const bitmap = await createImageBitmap(video, { resizeWidth: w, resizeHeight: h }).catch(() => createImageBitmap(video));
      worker.postMessage({ type: 'frame', bitmap, t: sent }, [bitmap]);
    } catch { busy = false; }
  };
  step();
}
export function close(video) { running = false; stats.fps = 0; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }
