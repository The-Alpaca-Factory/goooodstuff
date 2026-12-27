import type { ListingCategory } from '../../shared/types';

export type SummaryPill =
  | { kind: 'area'; label: string }
  | { kind: 'interest'; label: ListingCategory }
  | { kind: 'custom'; label: string };

const MAX_VISIBLE_PILLS = 5;

export function buildHostSummaryPills(
  primaryArea: string,
  teachingCategories: ListingCategory[],
  customCategories: string[],
): { visiblePills: SummaryPill[]; remainingCount: number } {
  const allPills: SummaryPill[] = [
    { kind: 'area', label: primaryArea },
    ...teachingCategories.map((label): SummaryPill => ({
      kind: 'interest',
      label,
    })),
    ...customCategories.map((label): SummaryPill => ({
      kind: 'custom',
      label,
    })),
  ];
  const visiblePills = allPills.slice(0, MAX_VISIBLE_PILLS);
  const remainingCount = Math.max(0, allPills.length - visiblePills.length);
  return { visiblePills, remainingCount };
}

export function getHostFirstName(name: string): string {
  return name.trim().split(/\s+/)[0] || 'Host';
}
