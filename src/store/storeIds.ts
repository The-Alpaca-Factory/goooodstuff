import type { Listing } from '../types';

export function generateTicketCode(): string {
  const num = Math.floor(10000 + Math.random() * 90000);
  return `GS-${num}`;
}

export function generateBookingId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `bk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'workshop';
}

export function generateUniqueSlug(
  title: string,
  existingListings: Listing[],
  publicListings: Listing[] = [],
): string {
  const base = slugifyTitle(title);
  const taken = new Set<string>([
    ...publicListings.map((a) => a.slug),
    ...existingListings.map((w) => w.slug),
  ]);
  if (!taken.has(base)) return base;

  for (let i = 2; i < 100; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36).slice(-4)}`;
}
