/* Hand tracking worker. Gets video frames, returns 21 points per hand.
   Running here keeps the drawing and sound on the main thread smooth. */
self.exports = {};
self.module = { exports: self.exports };
importScripts('vendor/vision_bundle.js');
const { HandLandmarker } = self.module.exports.HandLandmarker ? self.module.exports : self.exports;
let hands = null, last = 0;

async function make(wasm, model, delegate) {
  self.Module = { wasmBinary: wasm.slice(0) };          // hand the bytes over, so nothing is fetched twice
  const files = { wasmLoaderPath: new URL('vendor/vision_wasm_internal.js', self.location.href).href, wasmBinaryPath: 'vision_wasm_internal.wasm' };
  return HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: new Uint8Array(model.slice(0)), delegate },
    canvas: new OffscreenCanvas(1, 1),
    runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: .55, minHandPresenceConfidence: .5, minTrackingConfidence: .5
  });
}

onmessage = async ({ data }) => {
  if (data.type === 'init') {
    let delegate = data.delegate || 'GPU';
    try { hands = await make(data.wasm, data.model, delegate); }
    catch (e) {
      try { delegate = 'CPU'; hands = await make(data.wasm, data.model, delegate); }
      catch (e2) { postMessage({ type: 'error', message: String(e2 && e2.message || e2) }); return; }
    }
    postMessage({ type: 'ready', delegate });
  } else if (data.type === 'frame') {
    const out = [];
    try {
      last = Math.max(last + 1, data.t);                // the tracker needs rising timestamps
      const r = hands.detectForVideo(data.bitmap, last);
      for (const h of r.landmarks) {
        const a = new Float32Array(42);
        h.forEach((p, i) => { a[i * 2] = p.x; a[i * 2 + 1] = p.y; });
        out.push(a);
      }
      postMessage({ type: 'hands', hands: out, t: data.t });
    } catch (e) { postMessage({ type: 'hands', hands: [], t: data.t, problem: String(e && e.message || e) }); }
    finally { data.bitmap.close(); }
  }
};
