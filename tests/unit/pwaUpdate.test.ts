import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_CHECK_MIN_GAP_MS,
  createUpdateChecker,
} from '../../src/pwa/updateChecks';
import { RELOAD_COOLDOWN_MS, reloadOnce } from '../../src/pwa/reload';
import {
  UPDATE_DISMISS_MS,
  UPDATE_DISMISSED_KEY,
  setUpdateUploading,
  dismissUpdate,
  getUpdateNotice,
  getUpdateState,
  isBusyPath,
  markReloadSuggested,
  markUpdateWaiting,
  noteForeground,
  resetUpdateState,
} from '../../src/pwa/updateState';

describe('update checker', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('does not repeat the start-up check, then checks every hour', () => {
    const check = vi.fn();
    const checker = createUpdateChecker({ check });
    checker.start();
    expect(check).not.toHaveBeenCalled();
    expect(checker.request()).toBe(false);
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    expect(check).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    expect(check).toHaveBeenCalledTimes(2);
    checker.stop();
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('skips a check that comes less than 5 minutes after the last one', () => {
    const check = vi.fn();
    const checker = createUpdateChecker({ check });
    expect(checker.request()).toBe(true);
    vi.advanceTimersByTime(UPDATE_CHECK_MIN_GAP_MS - 1);
    expect(checker.request()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(checker.request()).toBe(true);
    expect(check).toHaveBeenCalledTimes(2);
  });
});

describe('update notice', () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    data.clear();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        removeItem: (k: string) => void data.delete(k),
      },
    });
    resetUpdateState();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows when a worker waits, and hides while busy', () => {
    markUpdateWaiting();
    expect(getUpdateNotice(getUpdateState(), false)).toBe('update');
    expect(getUpdateNotice(getUpdateState(), true)).toBeNull();
  });

  it('stays hidden after Close until a foreground check 24 hours later', () => {
    markUpdateWaiting();
    dismissUpdate(1_000);
    expect(getUpdateNotice(getUpdateState(), false)).toBeNull();
    noteForeground(1_000 + UPDATE_DISMISS_MS - 1);
    expect(getUpdateNotice(getUpdateState(), false)).toBeNull();
    noteForeground(1_000 + UPDATE_DISMISS_MS);
    expect(getUpdateNotice(getUpdateState(), false)).toBe('update');
  });

  it('keeps the dismissal after a reload and clears it after 24 hours', () => {
    markUpdateWaiting();
    dismissUpdate(5_000);
    expect(data.get(UPDATE_DISMISSED_KEY)).toBe('5000');
    resetUpdateState();
    markUpdateWaiting();
    expect(getUpdateNotice(getUpdateState(), false)).toBeNull();
    noteForeground(5_000 + UPDATE_DISMISS_MS);
    expect(data.get(UPDATE_DISMISSED_KEY)).toBeUndefined();
    expect(getUpdateNotice(getUpdateState(), false)).toBe('update');
  });

  it('hides both messages while a Transfer Slip uploads', () => {
    markUpdateWaiting();
    markReloadSuggested();
    setUpdateUploading(true);
    expect(getUpdateNotice(getUpdateState(), false)).toBeNull();
    setUpdateUploading(false);
    expect(getUpdateNotice(getUpdateState(), false)).toBe('reload');
  });

  it('asks another tab to reload after an update', () => {
    markReloadSuggested();
    expect(getUpdateNotice(getUpdateState(), false)).toBe('reload');
  });

  it('marks checkout, upload and form routes as busy', () => {
    for (const p of [
      '/listings/a/book',
      '/listings/a/review',
      '/listings/a/pay',
      '/host/new',
      '/host/a/edit',
      '/host/studio',
    ]) {
      expect(isBusyPath(p)).toBe(true);
    }
    for (const p of ['/discover', '/listings/a', '/profile', '/bookings']) {
      expect(isBusyPath(p)).toBe(false);
    }
  });
});

describe('reloadOnce', () => {
  function setup() {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    let time = 1_000_000;
    const reload = vi.fn();
    const call = (opts?: { userInitiated?: boolean }) =>
      reloadOnce(opts, { storage, now: () => time, reload });
    return { call, reload, advance: (ms: number) => (time += ms) };
  }

  it('cannot loop: a second chunk error right after the first does not reload', () => {
    const { call, reload } = setup();
    expect(call()).toBe(true);
    expect(call()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('allows an automatic reload again after the cooldown', () => {
    const { call, reload, advance } = setup();
    call();
    advance(RELOAD_COOLDOWN_MS);
    expect(call()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('lets a Tap on Update reload, and then blocks a chunk error loop', () => {
    const { call, reload } = setup();
    call();
    expect(call({ userInitiated: true })).toBe(true);
    expect(call()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('does not reload by itself when storage fails', () => {
    const reload = vi.fn();
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(reloadOnce({}, { storage, reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
