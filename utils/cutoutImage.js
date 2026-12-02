// Players' cut-out photos for the signing images (utils/signingImage.js), prepared in the admin's browser before
// they are uploaded: a PNG that already has a transparent background is kept, anything else (a JPG, a photo with
// its background) goes through a background-removal model. Then the picture is cropped to the player and scaled
// down, so every upload is a light PNG/WEBP with transparency.

// transformers.js and the model load from their CDNs only when an admin needs them: nothing of this reaches the
// site's bundle. MODNet is a portrait matting model (Apache-2.0), documented for this pipeline.
const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const MODEL = 'Xenova/modnet';
export const CUTOUT_MAX_HEIGHT = 1400;
const ALPHA_SEEN = 8;

/**
 * Whether the picture's border already has transparent pixels: a cut-out PNG. Reads the outermost rows and columns
 * of RGBA data.
 * @param {{ data: Uint8ClampedArray, width: number, height: number }} image
 */
export function hasTransparentBorder({ data, width, height }) {
  let transparent = 0;
  let total = 0;
  const check = (x, y) => {
    total += 1;
    if (data[(y * width + x) * 4 + 3] < 250) transparent += 1;
  };
  for (let x = 0; x < width; x += 1) { check(x, 0); check(x, height - 1); }
  for (let y = 1; y < height - 1; y += 1) { check(0, y); check(width - 1, y); }
  // A few soft pixels are antialiasing; a cut-out has a good part of its border see-through.
  return total > 0 && transparent / total > 0.2;
}

/**
 * The box around the visible pixels, or null when the picture is fully transparent.
 * @returns {{ x: number, y: number, width: number, height: number } | null}
 */
export function alphaBounds({ data, width, height }) {
  let minX = width; let minY = height; let maxX = -1; let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] <= ALPHA_SEEN) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/** Final size of the cropped cut-out: never enlarged, at most CUTOUT_MAX_HEIGHT tall. */
export function cutoutSize(width, height, maxHeight = CUTOUT_MAX_HEIGHT) {
  const scale = Math.min(1, maxHeight / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

let segmenterPromise = null;

/** The background-removal pipeline, downloaded once per page (the browser caches the model afterwards). */
function loadSegmenter(onProgress) {
  if (!segmenterPromise) {
    segmenterPromise = import(/* @vite-ignore */ TRANSFORMERS_URL)
      .then(({ pipeline }) => pipeline('background-removal', MODEL, {
        progress_callback: (event) => {
          if (event?.status === 'progress' && Number.isFinite(event.progress)) onProgress?.({ step: 'model', progress: event.progress });
        },
      }))
      .catch((error) => { segmenterPromise = null; throw error; });
  }
  return segmenterPromise;
}

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function toBlob(canvas) {
  // WEBP keeps the transparency and weighs less; Safari can't encode it and gives back a PNG.
  const webp = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.9));
  if (webp?.type === 'image/webp') return webp;
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

/**
 * Turns the admin's file into the cut-out to upload.
 * @param {File} file a PNG, JPG or WEBP
 * @param {{ onProgress?: (p: { step: 'model'|'cutting', progress?: number }) => void }} [options]
 * @returns {Promise<{ blob: Blob, removedBackground: boolean, width: number, height: number }>}
 */
export async function prepareCutout(file, { onProgress } = {}) {
  const bitmap = await createImageBitmap(file);
  const source = canvasOf(bitmap.width, bitmap.height);
  const sctx = source.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  let pixels = sctx.getImageData(0, 0, source.width, source.height);

  const removedBackground = !hasTransparentBorder(pixels);
  if (removedBackground) {
    const segmenter = await loadSegmenter(onProgress);
    onProgress?.({ step: 'cutting' });
    const url = URL.createObjectURL(file);
    try {
      const result = await segmenter(url);
      const cut = result.toCanvas();
      sctx.clearRect(0, 0, source.width, source.height);
      sctx.drawImage(cut, 0, 0, source.width, source.height);
      pixels = sctx.getImageData(0, 0, source.width, source.height);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const box = alphaBounds(pixels);
  if (!box) throw new Error('No quedó nada del jugador en la foto. Probá con otra.');
  const size = cutoutSize(box.width, box.height);
  const out = canvasOf(size.width, size.height);
  const octx = out.getContext('2d');
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, size.width, size.height);
  const blob = await toBlob(out);
  if (!blob) throw new Error('El navegador no pudo preparar la imagen.');
  return { blob, removedBackground, ...size };
}
