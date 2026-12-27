import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchFeatureFlags = vi.fn();
vi.mock('../../src/lib/supabase', () => ({ supabase: null }));
vi.mock('../../src/utils/slipQr', () => ({
  decodeSlipQrText: vi.fn(),
  parseSlipQr: vi.fn(),
}));
vi.mock('../../src/services/featureFlagsService', () => ({
  fetchFeatureFlags: (...args: unknown[]) => fetchFeatureFlags(...args),
}));

const { isSlipCheckEnabled } =
  await import('../../src/services/slipCheckService');

beforeEach(() => {
  fetchFeatureFlags.mockReset();
});

describe('isSlipCheckEnabled (browser)', () => {
  it('is true when /api/flags has slip-check on', async () => {
    fetchFeatureFlags.mockResolvedValue({
      'ai-schedule-import': false,
      'slip-check': true,
    });
    expect(await isSlipCheckEnabled()).toBe(true);
  });

  it('is false when slip-check is off', async () => {
    fetchFeatureFlags.mockResolvedValue({
      'ai-schedule-import': true,
      'slip-check': false,
    });
    expect(await isSlipCheckEnabled()).toBe(false);
  });

  it('is false when the flags request fails', async () => {
    fetchFeatureFlags.mockRejectedValue(
      new Error('Feature flags failed (500)'),
    );
    expect(await isSlipCheckEnabled()).toBe(false);
  });

  it('asks again on each call, so a sign-in change is picked up', async () => {
    fetchFeatureFlags
      .mockResolvedValueOnce({
        'ai-schedule-import': false,
        'slip-check': false,
      })
      .mockResolvedValueOnce({
        'ai-schedule-import': false,
        'slip-check': true,
      });
    expect(await isSlipCheckEnabled()).toBe(false);
    expect(await isSlipCheckEnabled()).toBe(true);
    expect(fetchFeatureFlags).toHaveBeenCalledTimes(2);
  });
});
