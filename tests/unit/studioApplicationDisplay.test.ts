import { describe, expect, it } from 'vitest';
import { formatStudioTimestamp } from '../../shared/utils/format';
import {
  countApplicationsByStatus,
  filterAdminQueueApplications,
  getStatusBadgeConfig,
} from '../../src/utils/studioApplicationDisplay';

describe('formatStudioTimestamp', () => {
  it.each([null, undefined, '', 'not a date'])(
    'returns a dash for %s',
    (value) => {
      expect(formatStudioTimestamp(value, 'en')).toBe('—');
    },
  );

  it('formats a valid ISO date in Bangkok time', () => {
    expect(formatStudioTimestamp('2026-03-05T10:30:00Z', 'en')).toBe(
      'Thu 5 Mar 2026, 17:30',
    );
  });
});

describe('getStatusBadgeConfig', () => {
  it('labels each status', () => {
    expect(getStatusBadgeConfig('approved').label).toBe('Approved');
    expect(getStatusBadgeConfig('rejected').label).toBe('Rejected');
    expect(getStatusBadgeConfig('unverified').label).toBe('Unverified');
    expect(getStatusBadgeConfig('pending').label).toBe('Pending');
  });

  it('uses a different style for each status', () => {
    const classes = new Set(
      (['approved', 'rejected', 'unverified', 'pending'] as const).map(
        (status) => getStatusBadgeConfig(status).className,
      ),
    );
    expect(classes.size).toBe(4);
  });
});

describe('countApplicationsByStatus', () => {
  it('returns zero counts for an empty list', () => {
    expect(countApplicationsByStatus([])).toEqual({
      unverified: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
    });
  });

  it('counts each status', () => {
    const counts = countApplicationsByStatus([
      { verification_status: 'unverified' },
      { verification_status: 'pending' },
      { verification_status: 'approved' },
      { verification_status: 'pending' },
      { verification_status: 'rejected' },
    ]);
    expect(counts).toEqual({
      unverified: 1,
      pending: 2,
      approved: 1,
      rejected: 1,
    });
  });
});

describe('filterAdminQueueApplications', () => {
  it('excludes unverified studios and keeps pending, approved, and rejected', () => {
    const filtered = filterAdminQueueApplications([
      { id: '1', verification_status: 'unverified' },
      { id: '2', verification_status: 'pending' },
      { id: '3', verification_status: 'approved' },
      { id: '4', verification_status: 'rejected' },
    ]);
    expect(filtered.map((item) => item.id)).toEqual(['2', '3', '4']);
  });
});
