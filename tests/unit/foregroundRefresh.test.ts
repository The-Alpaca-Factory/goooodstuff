import { describe, expect, it, vi } from 'vitest';
import {
  FOREGROUND_REFRESH_MIN_INTERVAL_MS,
  createForegroundRefresh,
} from '../../src/utils/foregroundRefresh';

describe('createForegroundRefresh', () => {
  it('does not refresh when the app returns within 30 seconds', () => {
    let time = 1_000;
    const refresh = vi.fn();
    const onForeground = createForegroundRefresh(
      refresh,
      FOREGROUND_REFRESH_MIN_INTERVAL_MS,
      () => time,
    );
    time += 29_999;
    expect(onForeground()).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes after 30 seconds and then waits another 30 seconds', () => {
    let time = 1_000;
    const refresh = vi.fn();
    const onForeground = createForegroundRefresh(
      refresh,
      FOREGROUND_REFRESH_MIN_INTERVAL_MS,
      () => time,
    );
    time += 30_000;
    expect(onForeground()).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
    time += 10_000;
    expect(onForeground()).toBe(false);
    time += 20_000;
    expect(onForeground()).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('uses 30 seconds by default', () => {
    expect(FOREGROUND_REFRESH_MIN_INTERVAL_MS).toBe(30_000);
  });
});
