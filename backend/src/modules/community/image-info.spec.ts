import { pngImage, webpImage } from '../../../test/helpers/images';
import { IMAGE_MAX_BYTES, readImageInfo } from './image-info';

const webpKinds = ['VP8 ', 'VP8L', 'VP8X'] as const;

describe('readImageInfo', () => {
  it('reads PNG and all three WebP kinds', () => {
    expect(readImageInfo(pngImage(1600, 900))).toEqual({ mime: 'image/png', width: 1600, height: 900 });
    for (const kind of webpKinds) expect(readImageInfo(webpImage(kind, 1599, 901))).toEqual({ mime: 'image/webp', width: 1599, height: 901 });
  });

  it('accepts 200–2000 × 150–1400 only', () => {
    for (const make of [pngImage, ...webpKinds.map((k) => (w: number, h: number) => webpImage(k, w, h))]) {
      for (const [w, h] of [[200, 150], [2000, 1400]]) expect(readImageInfo(make(w, h))).toMatchObject({ width: w, height: h });
      for (const [w, h] of [[199, 150], [2001, 1400], [200, 149], [2000, 1401]]) expect(readImageInfo(make(w, h))).toBeNull();
    }
  });

  it('refuses everything that is not one of them, whatever it is called', () => {
    const text = 'x'.repeat(100);
    for (const raw of ['', text, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">${text}</svg>`, `GIF89a${text}`, `<html>${text}`]) expect(readImageInfo(Buffer.from(raw))).toBeNull();
    expect(readImageInfo(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]))).toBeNull(); // JPEG
  });

  it('refuses truncated and altered files', () => {
    const png = pngImage(800, 600);
    for (const length of [4, 8, 20, 24, 44, png.length - 1]) expect(readImageInfo(png.subarray(0, length))).toBeNull();
    expect(readImageInfo(Buffer.concat([png, Buffer.from('<script>')]))).toBeNull(); // something after IEND
    const wrongFirstChunk = Buffer.from(png);
    wrongFirstChunk.write('iTXt', 12, 'latin1');
    expect(readImageInfo(wrongFirstChunk)).toBeNull();
    for (const kind of webpKinds) {
      const webp = webpImage(kind, 800, 600);
      for (const length of [11, 12, 29, webp.length - 1]) expect(readImageInfo(webp.subarray(0, length))).toBeNull();
      expect(readImageInfo(Buffer.concat([webp, Buffer.from('tail')]))).toBeNull();
    }
    for (const [kind, at] of [['VP8 ', 23], ['VP8L', 20]] as const) {
      const webp = webpImage(kind, 800, 600);
      webp[at] = 0;
      expect(readImageInfo(webp)).toBeNull();
    }
    const unknown = webpImage('VP8X', 800, 600);
    unknown.write('ICCP', 12, 'latin1');
    expect(readImageInfo(unknown)).toBeNull();
  });

  it('refuses more than 1 MB', () => {
    const big = Buffer.concat([pngImage(800, 600).subarray(0, -12), Buffer.alloc(IMAGE_MAX_BYTES), pngImage(800, 600).subarray(-12)]);
    expect(readImageInfo(big)).toBeNull();
  });
});
