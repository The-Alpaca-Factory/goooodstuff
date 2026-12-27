import { describe, expect, it } from 'vitest';
import {
  buildHostSummaryPills,
  getHostFirstName,
} from '../../src/utils/hostOnboardingSummary';
import { ALL_CATEGORIES } from '../../shared/data/listings';

describe('buildHostSummaryPills', () => {
  it('puts the area first, then categories, then custom categories', () => {
    const [first, second] = ALL_CATEGORIES;
    const { visiblePills, remainingCount } = buildHostSummaryPills(
      'Ari',
      [first, second],
      ['Pottery'],
    );
    expect(visiblePills).toEqual([
      { kind: 'area', label: 'Ari' },
      { kind: 'interest', label: first },
      { kind: 'interest', label: second },
      { kind: 'custom', label: 'Pottery' },
    ]);
    expect(remainingCount).toBe(0);
  });

  it('shows at most 5 pills and counts the rest', () => {
    const { visiblePills, remainingCount } = buildHostSummaryPills(
      'Thonglor',
      [],
      ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    );
    expect(visiblePills).toHaveLength(5);
    expect(visiblePills[0]).toEqual({ kind: 'area', label: 'Thonglor' });
    expect(remainingCount).toBe(3);
  });
});

describe('getHostFirstName', () => {
  it('returns the first word of the name', () => {
    expect(getHostFirstName('  Ploy  Srisuk ')).toBe('Ploy');
  });

  it('falls back to Host for a blank name', () => {
    expect(getHostFirstName('   ')).toBe('Host');
  });
});
