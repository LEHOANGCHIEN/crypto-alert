/** Same limits as the server (API.md §3.15): WebP or PNG, ≤ 1 MB, 200–2000 × 150–1400; the app itself sends at most 1600 px of width. */
const MAX_BYTES = 1_048_576;
const MAX_WIDTH = 1600;
const MAX_HEIGHT = 1400;
const MIN_WIDTH = 200;
const MIN_HEIGHT = 150;

/** Size of the picture that is sent: never larger than allowed, the proportions kept, a tiny chart enlarged. */
export function fitSize(width: number, height: number): { width: number; height: number } {
  const down = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
  const scale = Math.max(down, MIN_WIDTH / width, MIN_HEIGHT / height);
  return { width: Math.min(MAX_WIDTH, Math.round(width * scale)), height: Math.min(MAX_HEIGHT, Math.round(height * scale)) };
}

const encode = (canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> => new Promise((done) => canvas.toBlob(done, 'image/webp', quality));

/**
 * The chart as a file for the server: WebP at 0.9, again at 0.8 when that is over 1 MB. A browser that cannot write WebP answers with a
 * PNG. `'too-large'` when nothing fits, `null` when the browser gives no picture at all.
 */
export async function captureChart(source: HTMLCanvasElement): Promise<Blob | 'too-large' | null> {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, fitSize(source.width, source.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  let blob: Blob | null = null;
  for (const quality of [0.9, 0.8]) {
    blob = await encode(canvas, quality);
    if (!blob) return null;
    if (blob.size <= MAX_BYTES) return blob;
  }
  return 'too-large';
}
