import { describe, expect, it } from 'vitest';
import { adminErrorKey } from '../../src/components/admin/adminErrorKey';
import en from '../../shared/i18n/locales/en/admin';

describe('adminErrorKey', () => {
  it('returns the key whose English text is the known message', () => {
    for (const message of [
      'Authentication required.',
      'Forbidden: platform admin access required.',
      'Forbidden: only platform admins can approve studios (or studio not found).',
      'Forbidden: only platform admins can reject studios (or studio not found).',
      'Forbidden: only platform admins can update studio verification status',
    ]) {
      const key = adminErrorKey(message, 'error.loadFailed');
      const name = key.replace('error.', '') as keyof typeof en.error;
      expect(en.error[name]).toBe(message);
    }
  });

  it('knows a failed connection', () => {
    expect(
      adminErrorKey('TypeError: Failed to fetch', 'error.approveFailed'),
    ).toBe('error.network');
  });

  it.each([null, 'duplicate key value violates unique constraint'])(
    'gives the general message for %s',
    (message) => {
      expect(adminErrorKey(message, 'error.rejectFailed')).toBe(
        'error.rejectFailed',
      );
    },
  );
});
