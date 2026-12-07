// Keeps pins above the collapsed results panel (top 82%) with room for the 44 px pin radius.
export const PIN_TOP_PERCENT = 6;
export const PIN_BOTTOM_PERCENT = 76;

export function mapPinTopPercent(y: number): number {
  const clamped = Math.min(Math.max(y, 0), 100);
  return PIN_TOP_PERCENT + (clamped / 100) * (PIN_BOTTOM_PERCENT - PIN_TOP_PERCENT);
}
