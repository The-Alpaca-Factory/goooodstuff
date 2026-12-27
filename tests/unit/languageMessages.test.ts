// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

describe('messages load with the route that uses them (#660)', () => {
  it('starts with the shell only, and adds a route namespace in the current language', async () => {
    vi.resetModules();
    const { default: i18n, changeAppLanguage } =
      await import('../../src/i18n/i18n');
    i18n.removeResourceBundle('en', 'profile');
    i18n.removeResourceBundle('th', 'profile');
    expect(i18n.hasResourceBundle('en', 'common')).toBe(true);
    expect(i18n.hasResourceBundle('en', 'profile')).toBe(false);
    // Store toasts run on any route, so their text is in the shell
    expect(i18n.t('common:syncFailed')).not.toBe('syncFailed');

    await changeAppLanguage('th');
    const { loadRouteMessages } = await import('../../src/i18n/lazyPage');
    await import('../../src/i18n/useProfileTranslation');
    await loadRouteMessages();
    expect(i18n.getResource('th', 'profile', 'language.title')).toBe('ภาษา');
    await changeAppLanguage('en');
  });

  it('loads Thai for a namespace that is already in use before the switch', async () => {
    vi.resetModules();
    const { default: i18n, changeAppLanguage } =
      await import('../../src/i18n/i18n');
    i18n.removeResourceBundle('th', 'profile');
    await import('../../src/i18n/useProfileTranslation');

    await changeAppLanguage('th');
    expect(i18n.t('profile:language.title')).toBe('ภาษา');
    await changeAppLanguage('en');
  });
});

describe('the Thai download (#660)', () => {
  it('asks for the shell and the route text at the same time', async () => {
    vi.resetModules();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const asked: string[] = [];
    vi.doMock('../../shared/i18n/locales/thai-messages', async (original) => {
      asked.push('shell');
      await gate;
      return original();
    });
    vi.doMock('../../shared/i18n/locales/th/profile', async (original) => {
      asked.push('profile');
      return original();
    });
    const { default: i18n, changeAppLanguage } =
      await import('../../src/i18n/i18n');
    i18n.removeResourceBundle('th', 'common');
    i18n.removeResourceBundle('th', 'profile');
    await import('../../src/i18n/useProfileTranslation');

    const switched = changeAppLanguage('th');
    await vi.waitFor(() => expect(asked.sort()).toEqual(['profile', 'shell']));
    release();
    await switched;
    vi.doUnmock('../../shared/i18n/locales/thai-messages');
    vi.doUnmock('../../shared/i18n/locales/th/profile');
    await changeAppLanguage('en');
  });
});
