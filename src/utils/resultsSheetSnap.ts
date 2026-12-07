export type SheetSnap = 'expanded' | 'mid' | 'collapsed';

export const SNAP_ORDER: readonly SheetSnap[] = ['expanded', 'mid', 'collapsed'];

export const SNAP_TOP_PERCENT: Record<SheetSnap, number> = {
  collapsed: 82,
  mid: 48,
  expanded: 0,
};

export const MIN_DRAG_PX = 28;
export const LONG_DRAG_PX = 180;

// Positive deltaY drags down (towards collapsed); a long drag skips one snap.
export function nextSnapFromDrag(current: SheetSnap, deltaY: number): SheetSnap {
  if (Math.abs(deltaY) < MIN_DRAG_PX) return current;
  const index = SNAP_ORDER.indexOf(current);
  const steps = Math.abs(deltaY) > LONG_DRAG_PX ? 2 : 1;
  const next = deltaY > 0 ? index + steps : index - steps;
  return SNAP_ORDER[Math.min(Math.max(next, 0), SNAP_ORDER.length - 1)];
}

export function nextSnapFromKey(current: SheetSnap, key: string): SheetSnap {
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return current;
  return nextSnapFromDrag(current, key === 'ArrowDown' ? MIN_DRAG_PX : -MIN_DRAG_PX);
}
