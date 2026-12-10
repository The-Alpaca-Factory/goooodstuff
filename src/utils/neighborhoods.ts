export interface NeighborhoodPreset {
  name: string;
  mapPos: { x: number; y: number };
}
export const BANGKOK_NEIGHBORHOODS: NeighborhoodPreset[] = [
  { name: 'Ari', mapPos: { x: 40, y: 36 } },
  { name: 'Phrom Phong', mapPos: { x: 56, y: 51 } },
  { name: 'Thonglor', mapPos: { x: 64, y: 65 } },
  { name: 'Sathorn', mapPos: { x: 47, y: 76 } },
  { name: 'Talad Noi', mapPos: { x: 35, y: 85 } },
  { name: 'Bang Krachao', mapPos: { x: 60, y: 27 } },
  { name: 'Saphan Khwai', mapPos: { x: 68, y: 21 } },
  { name: 'Phra Nakhon', mapPos: { x: 18, y: 74 } },
];
export function isPresetNeighborhood(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return false;
  return BANGKOK_NEIGHBORHOODS.some(
    (preset) => preset.name.toLowerCase() === normalized,
  );
}
export function findPresetNeighborhood(
  name: string,
): NeighborhoodPreset | undefined {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return undefined;
  return BANGKOK_NEIGHBORHOODS.find(
    (preset) => preset.name.toLowerCase() === normalized,
  );
}
export function getNeighborhoodMapPos(
  name: string,
  fallback: { x: number; y: number } = { x: 50, y: 50 },
): { x: number; y: number } {
  const matched = findPresetNeighborhood(name);
  return matched ? { ...matched.mapPos } : { ...fallback };
}
