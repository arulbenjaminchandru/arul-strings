/* All sound: recorded piano, three synthesised voices, tambura drone, room reverb. */
import { clamp } from './music.js';
const PC = { C: 0, Ds: 3, Fs: 6, A: 9 };
const ROOTS = [];
for (let o = 2; o <= 6; o++) for (const n in PC) ROOTS.push([n + o, 12 * (o + 1) + PC[n]]);
ROOTS.push(['C7', 96]);

let ctx, master, wet, body, out, vol, piano = {}, made = {}, droneTimer = null, droneStep = 0, droneAt = 0, droneGain;
export let pianoReady = 0;                              // 0 to 1

export function start(volume = .8) {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return ctx; }
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .004; comp.release.value = .2;
  vol = ctx.createGain(); vol.gain.value = volume;
  master = ctx.createGain(); master.gain.value = 1;
  master.connect(comp); comp.connect(vol); vol.connect(ctx.destination);
  out = comp;
  const rev = ctx.createConvolver(); rev.buffer = room(2.4);
  wet = ctx.createGain(); wet.gain.value = .22; wet.connect(rev); rev.connect(master);
  body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 260; body.Q.value = 1.1; body.gain.value = 5;
  const b2 = ctx.createBiquadFilter(); b2.type = 'peaking'; b2.frequency.value = 720; b2.Q.value = 1.6; b2.gain.value = 3;
  body.connect(b2); b2.connect(master); b2.connect(wet);
  loadPiano();
  ctx.resume();
  return ctx;
}
export const setVolume = v => { if (vol) vol.gain.setTargetAtTime(v, ctx.currentTime, .03); };
export function recordTrack() { const d = ctx.createMediaStreamDestination(); out.connect(d); return { stream: d.stream, stop: () => out.disconnect(d) }; }

function room(sec) {
  const n = sec * ctx.sampleRate | 0, b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const e = (1 - i / n) ** 3.2; lp += ((Math.random() * 2 - 1) - lp) * (.25 + .5 * (1 - i / n)); d[i] = lp * e * .6; } }
  return b;
}

async function loadPiano() {
  let done = 0; const all = ROOTS.length * 2;
  const near = [...ROOTS].sort((a, b) => Math.abs(a[1] - 66) - Math.abs(b[1] - 66));   // middle of the range first
  const jobs = [8, 12].flatMap(v => near.map(([n, m]) => async () => {
    try {
      const r = await fetch(`audio/${n}-${v}.mp3`); if (!r.ok) throw 0;
      const buf = await new Promise((ok, no) => r.arrayBuffer().then(a => { const p = ctx.decodeAudioData(a, ok, no); p && p.catch && p.catch(() => {}); }, no));
      (piano[v] ||= {})[m] = buf;
    } catch { /* a missing sample falls back to its neighbour */ }
    pianoReady = ++done / all;
  }));
  await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (jobs.length) await jobs.shift()(); }));
}

/* ---- synthesised voices ---- */
function pluckedString(m, sec, bright, sustain, buzz) {
  const sr = ctx.sampleRate, f = 440 * 2 ** ((m - 69) / 12), n = sec * sr | 0, b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  const period = sr / f - .5, N = Math.floor(period), fr = period - N, line = new Float32Array(N + 2), L = line.length;
  let lp = 0; for (let i = 0; i < L; i++) { lp += ((Math.random() * 2 - 1) - lp) * bright; line[i] = lp; }
  const pick = Math.max(1, N * .13 | 0), src = line.slice(); for (let i = 0; i < L; i++) line[i] = src[i] - .85 * src[(i + pick) % L];
  const loss = .001 ** (1 / (f * sustain)); let p = 0, prev = 0, ap = 0, top = 0;
  for (let i = 0; i < n; i++) {
    const at = k => line[(p - k + 2 * L) % L];
    let x = at(N) * (1 - fr) + at(N + 1) * fr;
    const y = loss * .5 * (x + prev); prev = x;
    line[p] = y; p = (p + 1) % L;
    const o = buzz ? y + buzz * Math.max(0, y) ** 2 * 2.2 : y;          // the flat bridge that gives veena and tambura their shimmer
    ap += (o - ap) * .002; d[i] = o - ap; top = Math.max(top, Math.abs(d[i]));
  }
  for (let i = 0; i < n; i++) d[i] *= .7 / top * Math.min(1, i / 40) * Math.min(1, (n - i) / (sr * .4));
  return b;
}
function partials(m, sec, list, hit, attack) {
  const sr = ctx.sampleRate, f = 440 * 2 ** ((m - 69) / 12), n = sec * sr | 0, b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (const [ratio, amp, dec] of list) {
    const w = 2 * Math.PI * f * ratio / sr; if (w > 2.6) continue;
    const k = 2 * Math.cos(w), e = Math.exp(-1 / (dec * sr)); let s1 = 0, s2 = -Math.sin(w), g = amp;
    for (let i = 0; i < n; i++) { const s = k * s1 - s2; s2 = s1; s1 = s; d[i] += s * g; g *= e; }
  }
  let top = 0; for (let i = 0; i < n; i++) { d[i] = d[i] * Math.min(1, i / (attack * sr)) + (Math.random() * 2 - 1) * hit * Math.exp(-i / (sr * .004)); top = Math.max(top, Math.abs(d[i])); }
  for (let i = 0; i < n; i++) d[i] *= .7 / top * Math.min(1, (n - i) / (sr * .4));
  return b;
}
const VOICES = {
  veena:   m => pluckedString(m, 4, .55, 5.5, .35),
  tambura: m => pluckedString(m, 6, .8, 11, .8),
  santoor: m => partials(m, 3, [1, 2.002, 3.01, 4.03, 5.06, 6.11, 7.2].flatMap((r, i) => [[r, .8 / (i + 1), 1.1 / (1 + i * .55)], [r * 1.0018, .6 / (i + 1), .9 / (1 + i * .5)]]), .5, .0008),
  glass:   m => partials(m, 4.5, [[1, 1, 1.7], [1.001, .6, 1.5], [2.76, .22, .7], [5.4, .09, .3]], .02, .008)
};
function synth(kind, m) {
  const root = Math.round(m / 4) * 4, id = kind + root;
  return [made[id] ||= VOICES[kind](root), root];
}
export function warm(kind) {                            // build the common notes ahead of the first pluck
  if (!ctx || !VOICES[kind]) return;
  const list = [60, 64, 68, 72, 76, 56, 52, 80, 84, 48]; const next = () => { const m = list.shift(); if (m) { synth(kind, m); setTimeout(next, 8); } }; next();
}
function recorded(m, v) {
  let best = null, gap = 99;
  for (const layer of v > .62 ? [12, 8] : [8, 12]) { for (const r in piano[layer] || {}) if (Math.abs(r - m) < gap) { gap = Math.abs(r - m); best = [piano[layer][r], +r]; } if (gap <= 2) break; }
  return best;
}

/* Play one note. Returns a handle that can be bent or damped. */
export function note(kind, m, v, delay = 0, pan = 0) {
  if (!ctx) return null;
  const at = ctx.currentTime + delay;
  const got = kind === 'piano' ? recorded(m, v) || synth('glass', m) : synth(kind, m);
  const src = ctx.createBufferSource(); src.buffer = got[0]; src.playbackRate.value = 2 ** ((m - got[1]) / 12);
  const g = ctx.createGain(), tone = ctx.createBiquadFilter(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  tone.type = 'lowpass'; tone.frequency.value = clamp(900 + 15000 * v ** 1.3, 900, 18000);     // softer is darker
  g.gain.value = ({ piano: 1.9, veena: 1.15, tambura: .75, santoor: .8, glass: .6 }[kind]) * (.12 + .88 * v ** 1.4);
  if (p.pan) p.pan.value = clamp(pan, -.7, .7);
  src.connect(tone); tone.connect(g); g.connect(p);
  if (kind === 'veena' || kind === 'tambura') p.connect(body); else { p.connect(master); p.connect(wet); }
  src.start(at);
  const h = {
    ended: false,
    bend(to, tau = .02) { if (!h.ended) src.playbackRate.setTargetAtTime(2 ** ((to - got[1]) / 12), ctx.currentTime, tau); },
    damp(t = .05) { if (h.ended) return; g.gain.setTargetAtTime(0, ctx.currentTime + delay, t); try { src.stop(ctx.currentTime + delay + t * 6); } catch {} }
  };
  src.onended = () => { h.ended = true; p.disconnect(); };
  return h;
}

/* Tambura: Pa (or Ma) – Sa – Sa – low Sa, over and over */
export function drone(on, key = 0, first = 7) {
  clearInterval(droneTimer); droneTimer = null;
  if (!on || !ctx) return;
  droneStep = 0; droneAt = ctx.currentTime + .05;
  const sa = 48 + (key > 6 ? key - 12 : key), seq = [sa - 12 + first, sa, sa, sa - 12];
  const tick = () => { if (ctx.state !== 'running') { droneAt = ctx.currentTime + .05; return; } while (droneAt < ctx.currentTime + .4) { note('tambura', seq[droneStep % 4], .34, Math.max(0, droneAt - ctx.currentTime)); droneAt += droneStep % 4 === 3 ? 1.35 : .95; droneStep++; } };
  tick(); droneTimer = setInterval(tick, 150);
}
export const sample = (kind, m) => VOICES[kind](m);     // raw waveform, for tuning checks
