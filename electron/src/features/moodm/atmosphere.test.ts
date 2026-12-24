import { describe, it, expect } from 'vitest';
import { paletteFromPixels } from './atmosphere';
describe('artwork palette', () => {
  it('selects visible colors by frequency and ignores transparent and extreme pixels', () => {
    const pixels = new Uint8ClampedArray([170,60,40,255, 172,61,41,255, 168,59,39,255, 40,80,125,255, 255,255,255,255, 0,0,0,255, 0,255,0,0]);
    expect(paletteFromPixels(pixels)).toEqual({primary:[170,60,40],secondary:[40,80,125]});
  });
  it('has a neutral fallback for a black or transparent cover', () => {
    expect(paletteFromPixels(new Uint8ClampedArray([0,0,0,255]))).toEqual({primary:[86,96,88],secondary:[87,73,63]});
  });
});
