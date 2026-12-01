export const anchors = [
  'top-left', 'top-middle', 'top-right',
  'bottom-left', 'bottom-middle', 'bottom-right',
] as const;
export type Anchor = typeof anchors[number];
export type Size = { width: number; height: number };
export type Bounds = Size & { x: number; y: number };

export function isAnchor(value: unknown): value is Anchor {
  return anchors.some((anchor) => anchor === value);
}

export function placeCompact(area: Bounds, size: Size, anchor: Anchor): Bounds | undefined {
  if (![area.x, area.y, area.width, area.height, size.width, size.height].every(Number.isSafeInteger) ||
      size.width <= 0 || size.height <= 0 || !isAnchor(anchor)) return;

  const dx = area.width - size.width;
  const dy = area.height - size.height;
  if (dx < 0 || dy < 0) return;

  const marginX = Math.min(12, Math.floor(dx / 2));
  const marginY = Math.min(12, Math.floor(dy / 2));
  const [row, column] = anchor.split('-');
  let left = Math.floor(dx / 2);
  if (column === 'left') left = marginX;
  if (column === 'right') left = dx - marginX;
  return { ...size, x: area.x + left, y: area.y + (row === 'top' ? marginY : dy - marginY) };
}
