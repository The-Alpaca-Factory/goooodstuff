// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountLanguage, settle } from './helpers/languageHarness';

const flag = vi.hoisted(() => ({
  answer: undefined as boolean | undefined,
}));
vi.mock('../../src/hooks/useFeatureFlag', () => ({
  useFeatureFlagAnswer: () => flag.answer,
}));

let view: Awaited<ReturnType<typeof mountLanguage>>;
let release: () => void;
const save = vi.fn(async () => ({ error: null }));

beforeEach(async () => {
  vi.resetModules();
  const gate = new Promise<void>((resolve) => (release = resolve));
  // Holds the Thai download open, as a slow phone would
  vi.doMock('../../shared/i18n/locales/thai-messages', async (original) => {
    await gate;
    return original();
  });
  const { default: i18n } = await import('../../src/i18n/i18n');
  i18n.removeResourceBundle('th', 'common');
  await i18n.changeLanguage('en');
  save.mockClear();
  // An English phone: the switch is shown, and Thai is not loaded yet
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US']);
});

afterEach(() => {
  view.unmount();
  document.cookie = 'goooodstuff_lang=; Path=/; Max-Age=0';
  window.localStorage.clear();
  vi.restoreAllMocks();
});

const released = async () => {
  await act(async () => release());
  await settle();
};

describe('a choice made while Thai is loading (#660)', () => {
  it('is replaced by a later one everywhere', async () => {
    flag.answer = true;
    view = await mountLanguage(save);
    await view.render({ userId: 'a', profileLanguage: 'en' });

    await view.tap('ไทย');
    await view.tap('English');
    await released();

    expect(document.documentElement.lang).toBe('en');
    expect(document.cookie).toBe('goooodstuff_lang=en');
    expect(save.mock.calls).toEqual([[{ language: 'en' }]]);
  });

  it('is not undone by the flag answer that arrives meanwhile', async () => {
    window.localStorage.setItem('goooodstuff_language', '{"on":true}');
    flag.answer = undefined;
    view = await mountLanguage(save);
    await view.render({ userId: 'a', profileLanguage: 'en' });

    await view.tap('ไทย');
    flag.answer = true;
    await view.render({ userId: 'a', profileLanguage: 'en' });
    await released();

    expect(document.documentElement.lang).toBe('th');
    expect(document.cookie).toBe('goooodstuff_lang=th');
    expect(save).toHaveBeenLastCalledWith({ language: 'th' });
  });
});
