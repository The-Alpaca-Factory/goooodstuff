// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectivity, reportingFetch } from '../../src/lib/connectivity';

describe('connectivity store in jsdom unit tests', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    connectivity.stop();
  });

  it('stays online after an unfaked network call', async () => {
    const failuresBefore = connectivity.getFailureCount();
    await expect(reportingFetch('https://db.invalid/rest')).rejects.toThrow(
      'Unit tests must not make network calls',
    );
    expect(connectivity.getFailureCount()).toBe(failuresBefore + 1);
    // Let the health probe settle
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(connectivity.getSnapshot().online).toBe(true);
  });
});
