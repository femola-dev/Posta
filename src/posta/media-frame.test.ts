import { describe, expect, it } from 'vitest';
import { initialMediaFrame, readMediaItems } from './media-frame';
import { readSelectionOnSlide, readSlideLayout } from './layout';

describe('media frames', () => {
  it('fits portrait and landscape uploads inside the slide with their original aspect ratio', () => {
    for (const source of [{ width: 1920, height: 1080 }, { width: 600, height: 1200 }]) {
      const item = initialMediaFrame({ width: 1080, height: 1350 }, source);
      expect(item.width).toBeLessThanOrEqual(756);
      expect(item.height).toBeLessThanOrEqual(945);
      expect(item.width / item.height).toBeCloseTo(source.width / source.height, 2);
      expect(item.x * 2 + item.width).toBeCloseTo(1080, -1);
    }
  });
  it('rejects corrupt frames and duplicate ids while keeping distinct items', () => {
    const base = { id: 'a', assetId: 'photo', x: 20, y: 40, width: 500, height: 400 };
    const items = readMediaItems([null, {}, base, base, { ...base, id: 'b', zoom: 900 }, { ...base, id: 'c', width: Infinity }]);
    expect(items).toHaveLength(2);
    expect(items[1]?.zoom).toBe(300);
    const layout = readSlideLayout({ s: { mediaFrames: items } }, 's');
    expect(readSelectionOnSlide({ element: 'media', id: 'b', slideId: 's' }, 's', layout)).toMatchObject({ id: 'b' });
    expect(readSelectionOnSlide({ element: 'media', id: 'missing', slideId: 's' }, 's', layout)).toBeNull();
  });
});
