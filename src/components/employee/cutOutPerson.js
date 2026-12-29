/**
 * Takes the background out of a photo, leaving only the person. It runs in the
 * browser: the photo is not sent to any outside service.
 */
import scriptUrl from '@mediapipe/selfie_segmentation/selfie_segmentation.js?url';
import graph from '@mediapipe/selfie_segmentation/selfie_segmentation.binarypb?url';
import model from '@mediapipe/selfie_segmentation/selfie_segmentation.tflite?url';
import simdJs from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_simd_wasm_bin.js?url';
import simdWasm from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_simd_wasm_bin.wasm?url';
import plainJs from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_wasm_bin.js?url';
import plainWasm from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_wasm_bin.wasm?url';
import { PHOTO_PX } from './idCardArt';

const FILES = {
  'selfie_segmentation.binarypb': graph, 'selfie_segmentation.tflite': model,
  'selfie_segmentation_solution_simd_wasm_bin.js': simdJs, 'selfie_segmentation_solution_simd_wasm_bin.wasm': simdWasm,
  'selfie_segmentation_solution_wasm_bin.js': plainJs, 'selfie_segmentation_solution_wasm_bin.wasm': plainWasm,
};
const MAX_SIDE = 1600, SMALL = 256;

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const pen = (c) => c.getContext('2d', { willReadFrequently: true });

let finder = null;
function loadFinder() {
  finder ||= (async () => {
    if (!window.SelfieSegmentation) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = scriptUrl; s.onload = resolve; s.onerror = () => { s.remove(); reject(new Error('Could not load the background remover')); };
        document.head.append(s);
      });
    }
    const f = new window.SelfieSegmentation({ locateFile: (name) => FILES[name] || name });
    f.setOptions({ modelSelection: 0 });
    return f;
  })().catch((e) => { finder = null; throw e; });
  return finder;
}

/** Keeps the largest connected shape, so a stray patch of background is dropped. */
export function largestShape(on, w, h) {
  const label = new Int32Array(w * h), stack = [];
  let best = 0, bestSize = 0, n = 0;
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || label[i]) continue;
    n++; let size = 0; label[i] = n; stack.push(i);
    while (stack.length) {
      const p = stack.pop(), x = p % w; size++;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < on.length && on[q] && !label[q]) { label[q] = n; stack.push(q); }
    }
    if (size > bestSize) { best = n; bestSize = size; }
  }
  return { keep: label.map((v) => (v && v === best ? 1 : 0)), size: bestSize };
}

/** The box around everything that is not see-through, or null. */
export function shapeBox(alpha, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const alphaOf = (c) => { const d = pen(c).getImageData(0, 0, c.width, c.height).data; const a = new Uint8Array(d.length / 4); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return a; };

/** `picture` is a loaded image. Returns { canvas, box }: the person alone. */
export async function cutOutPerson(picture) {
  const k = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const c = canvasOf(Math.max(1, Math.round(picture.width * k)), Math.max(1, Math.round(picture.height * k)));
  const g = pen(c);
  g.drawImage(picture, 0, 0, c.width, c.height);
  let alpha = alphaOf(c);
  // Already cut out by a designer: use it as it is.
  const clear = alpha.reduce((n, a) => n + (a < 10 ? 1 : 0), 0) > alpha.length * 0.02;
  if (!clear) {
    const f = await loadFinder();
    const mask = await new Promise((resolve, reject) => {
      f.onResults((r) => { const m = canvasOf(c.width, c.height); pen(m).drawImage(r.segmentationMask, 0, 0, c.width, c.height); resolve(m); });
      f.send({ image: c }).catch(reject);
    });
    const small = canvasOf(SMALL, SMALL); pen(small).drawImage(mask, 0, 0, SMALL, SMALL);
    const { keep, size } = largestShape(alphaOf(small).map((a) => (a > 90 ? 1 : 0)), SMALL, SMALL);
    if (size < SMALL * SMALL * 0.02) throw new Error('No person found in this photo. Try a clear front-facing photo.');
    const d = g.getImageData(0, 0, c.width, c.height), soft = alphaOf(mask);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const i = y * c.width + x;
      const near = keep[Math.floor((y / c.height) * SMALL) * SMALL + Math.floor((x / c.width) * SMALL)];
      // A firmer edge than the remover gives, so no pale halo prints round the hair.
      const t = Math.max(0, Math.min(1, (soft[i] / 255 - 0.45) / 0.45));
      d.data[i * 4 + 3] = near ? Math.round(255 * t * t * (3 - 2 * t)) : 0;
    }
    g.putImageData(d, 0, 0);
    alpha = alphaOf(c);
  }
  const box = shapeBox(alpha, c.width, c.height);
  if (!box) throw new Error('No person found in this photo. Try a clear front-facing photo.');
  return { canvas: c, box };
}

/** Where the person goes in the card's photo space, before anyone moves them. */
export function startScale(box, area = PHOTO_PX) {
  const wide = (area.w * 0.94) / box.w;
  const tall = (area.h * 1.01 - area.h * 0.03) / box.h; // reaches behind the green panel
  return Math.max(wide, tall);
}

/** `move` = { size: 1, x: 0, y: 0 }; x and y are shares of the space. */
export function placePerson({ canvas, box }, move) {
  const out = canvasOf(PHOTO_PX.w, PHOTO_PX.h), s = startScale(box) * move.size;
  const g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, box.x, box.y, box.w, box.h, (PHOTO_PX.w - box.w * s) / 2 + move.x * PHOTO_PX.w, PHOTO_PX.h * 0.03 + move.y * PHOTO_PX.h, box.w * s, box.h * s);
  return out;
}

export const photoFile = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(new File([b], 'id-card-photo.png', { type: 'image/png' })) : reject(new Error('Could not prepare the photo'))), 'image/png'));
