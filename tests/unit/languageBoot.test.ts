// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

let release: () => void;
const gate = new Promise<void>((resolve) => (release = resolve));
vi.mock('../../shared/i18n/locales/thai-messages', async (original) => {
  await gate;
  return original();
});

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe('the first render (#660)', () => {
  it('stops waiting for the Thai messages after 1.5 s, then switches', async () => {
    vi.useFakeTimers();
    document.cookie = 'goooodstuff_lang=th; Path=/';
    window.localStorage.setItem('goooodstuff_language', '{"on":true}');
    const { prepareLanguage } = await import('../../src/i18n/boot');
    const { default: i18n } = await import('../../src/i18n/i18n');

    let ready = false;
    void prepareLanguage()!.then(() => (ready = true));
    await vi.advanceTimersByTimeAsync(1_499);
    expect(ready).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(ready).toBe(true);
    expect(i18n.language).toBe('en');
    expect(document.documentElement.lang).toBe('en');

    // A lazy page asks next: the wait is used up, so it does not add a second one
    const { loadRouteMessages } = await import('../../src/i18n/lazyPage');
    let routeReady = false;
    void loadRouteMessages().then(() => (routeReady = true));
    await vi.advanceTimersByTimeAsync(1);
    expect(routeReady).toBe(true);

    vi.useRealTimers();
    release();
    await vi.waitFor(() => expect(i18n.language).toBe('th'));
    expect(document.documentElement.lang).toBe('th');
  });
});
