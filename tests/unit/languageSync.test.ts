// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageSync } from '../../src/components/LanguageSync';
import { LanguageSection } from '../../src/components/profile/LanguageSection';
import { changeAppLanguage } from '../../src/i18n/i18n';
import { LANGUAGE_STORAGE_KEY } from '../../src/i18n/languageStorage';
import { ToastActionsContext } from '../../src/store/toast';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const flag = vi.hoisted(() => ({
  answer: undefined as boolean | undefined,
}));
vi.mock('../../src/hooks/useFeatureFlag', () => ({
  useFeatureFlagAnswer: () => flag.answer,
}));

const saveProfileToDb = vi.fn();
const showToast = vi.fn();
let root: Root;
let container: HTMLDivElement;

async function render(profileLanguage?: string | null) {
  const signedIn = profileLanguage !== undefined;
  const auth = {
    user: signedIn ? { id: 'u1' } : null,
    dbProfile: signedIn ? { id: 'u1', language: profileLanguage } : null,
    saveProfileToDb,
  } as unknown as AuthFakeValue;
  await act(async () => {
    root.render(
      createElement(
        AuthFake,
        { value: auth },
        createElement(
          ToastActionsContext.Provider,
          { value: { showToast, clearToast: vi.fn() } },
          createElement(LanguageSync),
          createElement(LanguageSection),
        ),
      ),
    );
  });
  // The Thai messages load on demand
  await act(() => vi.dynamicImportSettled());
}

const tap = async (label: string) => {
  const button = [...container.querySelectorAll('button')].find(
    (b) => b.textContent === label,
  )!;
  await act(async () => button.click());
  await act(() => vi.dynamicImportSettled());
};

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  flag.answer = true;
  saveProfileToDb.mockReset().mockResolvedValue({ error: null });
  showToast.mockReset();
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['th-TH']);
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  document.cookie = 'goooodstuff_lang=; Path=/; Max-Age=0';
  window.localStorage.clear();
  vi.restoreAllMocks();
  await changeAppLanguage('en');
});

describe('language setting (#660)', () => {
  it('shows a Thai device Thai, and saves no choice for it', async () => {
    await render();
    expect(document.documentElement.lang).toBe('th');
    expect(document.cookie).toBe('');
  });

  it('stays English with no switch and saves nothing while the flag is off', async () => {
    flag.answer = false;
    await render('th');
    expect(document.documentElement.lang).toBe('en');
    expect(container.textContent).toBe('');
    expect(document.cookie).toBe('');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
    expect(saveProfileToDb).not.toHaveBeenCalled();
  });

  it('switches with one tap and keeps the choice in the cookie', async () => {
    await render();
    await tap('English');
    expect(document.documentElement.lang).toBe('en');
    expect(document.cookie).toBe('goooodstuff_lang=en');
    expect(saveProfileToDb).not.toHaveBeenCalled();
  });

  it('takes the language saved on the profile at sign-in', async () => {
    document.cookie = 'goooodstuff_lang=en; Path=/';
    await render('th');
    expect(document.documentElement.lang).toBe('th');
    expect(document.cookie).toBe('goooodstuff_lang=th');
    expect(saveProfileToDb).not.toHaveBeenCalled();
  });

  it('saves the language in use on a profile without one', async () => {
    await render(null);
    expect(saveProfileToDb).toHaveBeenCalledWith({ language: 'th' });
  });

  it('keeps a choice the database missed, and saves it at the next start', async () => {
    await render('th');
    saveProfileToDb.mockResolvedValue({ error: 'offline' });
    await tap('English');
    expect(document.documentElement.lang).toBe('en');
    expect(showToast).toHaveBeenCalledOnce();

    act(() => root.unmount());
    root = createRoot(container);
    saveProfileToDb.mockClear().mockResolvedValue({ error: null });
    await render('th');
    expect(document.documentElement.lang).toBe('en');
    expect(saveProfileToDb).toHaveBeenCalledWith({ language: 'en' });
  });
});
