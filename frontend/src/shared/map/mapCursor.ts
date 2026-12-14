interface CursorState {
  isSelecting: boolean;
  isBoxSelecting: boolean;
  isDragging: boolean;
  isMeasuring: boolean;
  overMarker: boolean;
  zoomed: boolean;
  loading: boolean;
}

// Box and screenshot drags draw rectangles. A drag with the ruler still pans.
export function mapCursor(state: CursorState) {
  if (state.isSelecting || state.isBoxSelecting) return 'crosshair';
  if (state.isDragging) return 'grabbing';
  if (state.isMeasuring) return 'crosshair';
  if (state.overMarker) return 'pointer';
  if (state.loading) return 'wait';
  return state.zoomed ? 'grab' : 'default';
}
