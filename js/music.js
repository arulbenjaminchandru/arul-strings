/* Notes, ragas and the string-length rule. Pure functions, no page access. */
export const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const SWARAS = ['S', 'R₁', 'R₂', 'G₂', 'G₃', 'M₁', 'M₂', 'P', 'D₁', 'D₂', 'N₂', 'N₃'];

export const SCALES = {
  mohanam:   { name: 'Mohanam', west: 'major pentatonic', s: [0, 2, 4, 7, 9] },
  hamsadhwani: { name: 'Hamsadhwani', west: '', s: [0, 2, 4, 7, 11] },
  hindolam:  { name: 'Hindolam', west: '', s: [0, 3, 5, 8, 10] },
  dhanyasi:  { name: 'Suddha Dhanyasi', west: 'minor pentatonic', s: [0, 3, 5, 7, 10] },
  saveri:    { name: 'Suddha Saveri', west: '', s: [0, 2, 5, 7, 9] },
  shankara:  { name: 'Shankarabharanam', west: 'major', s: [0, 2, 4, 5, 7, 9, 11] },
  kalyani:   { name: 'Kalyani', west: 'Lydian', s: [0, 2, 4, 6, 7, 9, 11] },
  kharahara: { name: 'Kharaharapriya', west: 'Dorian', s: [0, 2, 3, 5, 7, 9, 10] },
  mayamalava:{ name: 'Mayamalavagowla', west: 'double harmonic', s: [0, 1, 4, 5, 7, 8, 11] },
  natabhairavi: { name: 'Natabhairavi', west: 'natural minor', s: [0, 2, 3, 5, 7, 8, 10] },
  blues:     { name: 'Blues', west: '', s: [0, 3, 5, 6, 7, 10] },
  chromatic: { name: 'All 12 notes', west: 'chromatic', s: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  free:      { name: 'Free pitch', west: 'no snapping', s: null }
};

export const LO = 28, HI = 100;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* A real string: double the length, one octave lower. len is in stage units. */
export const lenToMidi = len => 84 - 12 * Math.log2(Math.max(len, .01) / .1);
export const midiToLen = m => .1 * 2 ** ((84 - m) / 12);

export function snap(m, scale, key) {
  m = clamp(m, LO, HI);
  const s = SCALES[scale].s;
  if (!s) return m;
  let best = m, gap = 99;
  for (let n = Math.floor(m) - 6; n <= m + 6; n++) {
    if (s.includes((((n - key) % 12) + 12) % 12) && Math.abs(n - m) < gap) { gap = Math.abs(n - m); best = n; }
  }
  return best;
}

/* n notes going up from Sa (the key note) nearest to `from` */
export function climb(scale, key, from, n) {
  const s = SCALES[scale].s && scale !== 'chromatic' ? SCALES[scale].s : SCALES.shankara.s;
  return Array.from({ length: n }, (_, i) => from + key + s[i % s.length] + 12 * Math.floor(i / s.length));
}

export function label(m, key, mode) {
  const r = Math.round(m), pc = ((r % 12) + 12) % 12, cents = Math.round((m - r) * 100);
  const off = Math.abs(cents) > 4 ? (cents > 0 ? '+' : '−') + Math.abs(cents) : '';
  if (mode === 'swara') return SWARAS[(((r - key) % 12) + 12) % 12] + off;
  return NOTES[pc] + (Math.floor(r / 12) - 1) + off;
}

/* Silk-thread colours, low to high: turmeric, vermilion, rose, cream, peacock */
const SILK = [[255, 176, 31], [255, 112, 52], [255, 92, 134], [255, 214, 170], [98, 232, 214], [150, 244, 255]];
export function colour(m) {
  const x = clamp((m - 54) / 32, 0, .999) * (SILK.length - 1), i = Math.floor(x), f = x - i;
  return SILK[i].map((c, k) => Math.round(c + (SILK[i + 1][k] - c) * f));
}
