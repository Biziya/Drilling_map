import { describe, expect, it } from 'vitest';
import { mapCursor } from '../../src/shared/map/mapCursor';

describe('map cursor', () => {
  const idle = { isSelecting: false, isBoxSelecting: false, isMeasuring: false,
    isDragging: false, overMarker: false, zoomed: false, loading: false };

  it.each([
    [{}, 'default'],
    [{ loading: true }, 'wait'],
    [{ zoomed: true }, 'grab'],
    [{ zoomed: true, overMarker: true }, 'pointer'],
    [{ isDragging: true, overMarker: true }, 'grabbing'],
    [{ isMeasuring: true, isDragging: true }, 'grabbing'],
    [{ isMeasuring: true, overMarker: true }, 'crosshair'],
    [{ isBoxSelecting: true, isDragging: true }, 'crosshair'],
    [{ isSelecting: true, loading: true }, 'crosshair'],
  ])('resolves %o and resets on exit', (state, expected) => {
    expect(mapCursor({ ...idle, ...state })).toBe(expected);
    expect(mapCursor(idle)).toBe('default');
  });
});
