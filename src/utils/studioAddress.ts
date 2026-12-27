import type { StudioAddress } from '../../shared/types';
import { FAVORITE_NEIGHBORHOODS } from './personalization';

export function derivePrimaryAreaFromAddress(address: StudioAddress): string {
  const combined = `${address.line1} ${address.line2 ?? ''} ${address.city}`
    .trim()
    .toLowerCase();

  if (combined) {
    for (const area of FAVORITE_NEIGHBORHOODS) {
      if (combined.includes(area.toLowerCase())) {
        return area;
      }
    }
  }

  return address.city.trim() || 'Bangkok';
}

export function formatStudioAddress(address: StudioAddress): string {
  return [
    address.line1.trim(),
    address.line2?.trim() ?? '',
    address.city.trim(),
    address.postalCode.trim(),
  ]
    .filter(Boolean)
    .join(', ');
}
