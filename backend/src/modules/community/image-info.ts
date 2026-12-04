/** What a chart snapshot may be (decision 7e §3). */
export const IMAGE_MAX_BYTES = 1_048_576;
const WIDTH = [200, 2000] as const;
const HEIGHT = [150, 1400] as const;

export type ImageInfo = { mime: 'image/png' | 'image/webp'; width: number; height: number };

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_END = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
const ascii = (b: Buffer, from: number, to: number): string => b.toString('latin1', from, to);

/** Signature, IHDR as the first chunk, IEND at the end. */
function png(b: Buffer): ImageInfo | null {
  if (b.length < 45 || !b.subarray(0, 8).equals(PNG_SIGNATURE) || b.readUInt32BE(8) !== 13 || ascii(b, 12, 16) !== 'IHDR') return null;
  if (!b.subarray(b.length - PNG_END.length).equals(PNG_END)) return null;
  return { mime: 'image/png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** RIFF container whose size is the size of the file; the first chunk is `VP8 ` (lossy), `VP8L` (lossless) or `VP8X` (extended). */
function webp(b: Buffer): ImageInfo | null {
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 12) !== 'WEBP' || b.readUInt32LE(4) + 8 !== b.length) return null;
  const chunkSize = b.readUInt32LE(16);
  if (20 + chunkSize > b.length) return null;
  const size = (width: number, height: number): ImageInfo => ({ mime: 'image/webp', width, height });
  switch (ascii(b, 12, 16)) {
    case 'VP8 ':
      if (chunkSize < 10 || b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
      return size(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
    case 'VP8L': {
      if (chunkSize < 5 || b[20] !== 0x2f) return null;
      const bits = b.readUInt32LE(21);
      return size((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    case 'VP8X':
      return chunkSize < 10 ? null : size(b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1);
    default:
      return null;
  }
}

/** Reads the type and the dimensions from the bytes alone; the file name and the declared type are never looked at. `null` = not acceptable. */
export function readImageInfo(bytes: Buffer): ImageInfo | null {
  if (bytes.length > IMAGE_MAX_BYTES) return null;
  const info = png(bytes) ?? webp(bytes);
  const ok = info !== null && info.width >= WIDTH[0] && info.width <= WIDTH[1] && info.height >= HEIGHT[0] && info.height <= HEIGHT[1];
  return ok ? info : null;
}
