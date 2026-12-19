// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isUnzoomed,
  startStandaloneKeyboard,
} from '../../src/utils/standaloneKeyboard';

function fakeViewport(height: number, scale: number) {
  const listeners = new Set<() => void>();
  return {
    height,
    scale,
    addEventListener: (_: 'resize', l: () => void) => listeners.add(l),
    removeEventListener: (_: 'resize', l: () => void) => listeners.delete(l),
    fire: () => listeners.forEach((l) => l()),
  };
}

const height = () =>
  document.documentElement.style.getPropertyValue('--app-height');

afterEach(() => {
  document.documentElement.style.removeProperty('--app-height');
  vi.useRealTimers();
});

describe('isUnzoomed', () => {
  it('is true at scale 1 and false when zoomed', () => {
    expect(isUnzoomed(1)).toBe(true);
    expect(isUnzoomed(2)).toBe(false);
  });
});

describe('startStandaloneKeyboard', () => {
  it('sets the app height at scale 1 and ignores a zoomed viewport', () => {
    const viewport = fakeViewport(500, 1);
    const stop = startStandaloneKeyboard(
      viewport,
      document.documentElement,
      document,
    );
    expect(height()).toBe('500px');
    viewport.height = 422;
    viewport.scale = 2;
    viewport.fire();
    expect(height()).toBe('500px');
    viewport.height = 844;
    viewport.scale = 1;
    viewport.fire();
    expect(height()).toBe('844px');
    stop();
    expect(height()).toBe('');
  });

  it('scrolls only the last focused field, and not after cleanup', () => {
    vi.useFakeTimers();
    const first = document.createElement('input');
    const second = document.createElement('input');
    document.body.append(first, second);
    first.scrollIntoView = vi.fn();
    second.scrollIntoView = vi.fn();
    const stop = startStandaloneKeyboard(
      null,
      document.documentElement,
      document,
    );
    first.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    second.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    vi.advanceTimersByTime(300);
    expect(first.scrollIntoView).not.toHaveBeenCalled();
    expect(second.scrollIntoView).toHaveBeenCalledTimes(1);
    first.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    stop();
    vi.advanceTimersByTime(300);
    expect(first.scrollIntoView).not.toHaveBeenCalled();
  });
});
