import { screen } from 'electron';
import { placeCompact, type Anchor, type Bounds, type Size } from '../core/placement';

export function compactBounds(source: Bounds, size: Size, anchor: Anchor): Bounds {
  const bounds = placeCompact(screen.getDisplayMatching(source).workArea, size, anchor);
  if (!bounds) throw new Error('Compact window does not fit this work area');
  return bounds;
}

export function reachableBounds(saved: Bounds): Bounds {
  const area = screen.getDisplayMatching(saved).workArea;
  const width = Math.min(saved.width, area.width);
  const height = Math.min(saved.height, area.height);
  return {
    width, height,
    x: Math.max(area.x, Math.min(saved.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(saved.y, area.y + area.height - height)),
  };
}
