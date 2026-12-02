// Synthetic RGBA buffers: covers the pure checks of utils/cutoutImage.js; the model itself only runs in a browser.
import { alphaBounds, cutoutSize, hasTransparentBorder } from '../utils/cutoutImage.js';

function image(width, height, alphaAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data[(y * width + x) * 4 + 3] = alphaAt(x, y);
  return { data, width, height };
}

describe('hasTransparentBorder', () => {
  it('sees a cut-out PNG: player in the middle, clear around', () => {
    expect(hasTransparentBorder(image(20, 30, (x, y) => (x > 4 && x < 15 && y > 3 ? 255 : 0)))).toBe(true);
  });

  it('sees a photo with its background (all opaque)', () => {
    expect(hasTransparentBorder(image(20, 30, () => 255))).toBe(false);
  });

  it('ignores a few soft edge pixels', () => {
    expect(hasTransparentBorder(image(20, 30, (x, y) => (x === 0 && y < 3 ? 200 : 255)))).toBe(false);
  });
});

describe('alphaBounds', () => {
  it('boxes the visible pixels', () => {
    expect(alphaBounds(image(20, 30, (x, y) => (x >= 5 && x <= 9 && y >= 10 && y <= 29 ? 255 : 0))))
      .toEqual({ x: 5, y: 10, width: 5, height: 20 });
  });

  it('treats near-zero alpha as empty', () => {
    expect(alphaBounds(image(4, 4, () => 5))).toBeNull();
  });
});

describe('cutoutSize', () => {
  it('scales tall photos down to the cap, keeping the ratio', () => {
    expect(cutoutSize(1000, 2800, 1400)).toEqual({ width: 500, height: 1400 });
  });

  it('never enlarges a small one', () => {
    expect(cutoutSize(300, 400, 1400)).toEqual({ width: 300, height: 400 });
  });
});
