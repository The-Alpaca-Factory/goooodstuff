import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createToastTimer,
  TOAST_DURATION_MS,
} from '../../src/store/toastTimer';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createToastTimer', () => {
  it('shows a message and hides it after the duration', () => {
    const setToast = vi.fn();
    const timer = createToastTimer(setToast);

    timer.show('Saved');
    expect(setToast).toHaveBeenLastCalledWith('Saved');

    vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    expect(setToast).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(setToast).toHaveBeenLastCalledWith(null);
  });

  it('restarts the timer when a new message replaces the old one', () => {
    const setToast = vi.fn();
    const timer = createToastTimer(setToast);

    timer.show('First');
    vi.advanceTimersByTime(2000);
    timer.show('Second');
    vi.advanceTimersByTime(2000);
    expect(setToast).toHaveBeenLastCalledWith('Second');

    vi.advanceTimersByTime(TOAST_DURATION_MS - 2000);
    expect(setToast).toHaveBeenLastCalledWith(null);
  });

  it('clear hides the toast at once and cancels the pending hide', () => {
    const setToast = vi.fn();
    const timer = createToastTimer(setToast);

    timer.show('Saved');
    timer.clear();
    expect(setToast).toHaveBeenLastCalledWith(null);

    setToast.mockClear();
    vi.advanceTimersByTime(TOAST_DURATION_MS * 2);
    expect(setToast).not.toHaveBeenCalled();
  });
});
