import { describe, expect, it } from 'vitest';
import { mapCursor } from '../../src/shared/map/mapCursor';

describe('map cursor', () => {
  const idle = { isSelecting: false, isBoxSelecting: false, isMeasuring: false,
    isDragging: false, overMarker: false };

  it.each([
    [{}, 'grab'],
    [{ overMarker: true }, 'default'],
    [{ isDragging: true, overMarker: true }, 'grabbing'],
    [{ isMeasuring: true, isDragging: true }, 'grabbing'],
    [{ isMeasuring: true, overMarker: true }, 'crosshair'],
    [{ isBoxSelecting: true, isDragging: true }, 'crosshair'],
    [{ isSelecting: true }, 'crosshair'],
  ])('resolves %o and resets on exit', (state, expected) => {
    expect(mapCursor({ ...idle, ...state })).toBe(expected);
    expect(mapCursor(idle)).toBe('grab');
  });
});
