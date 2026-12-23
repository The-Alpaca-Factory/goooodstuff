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

// A stand-in for the profiles table: a save lands only when the test lets it.
function fakeProfiles() {
  const saved: Record<string, string> = {};
  const pending: (() => void)[] = [];
  return {
    saved,
    pending,
    save: (userId: string, fails = false) =>
      vi.fn(
        (patch: { language?: string }) =>
          new Promise<{ error: string | null }>((resolve) => {
            pending.push(() => {
              if (!fails) saved[userId] = patch.language!;
              resolve({ error: fails ? 'offline' : null });
            });
          }),
      ),
    // The newest request lands first, the order that loses a choice
    async landNewestFirst() {
      while (pending.length > 0) {
        const land = pending.pop()!;
        await act(async () => land());
      }
    },
  };
}

let view: Awaited<ReturnType<typeof mountLanguage>>;
const cookie = () => document.cookie;
const lang = () => document.documentElement.lang;

beforeEach(() => {
  flag.answer = true;
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['th-TH']);
});

afterEach(async () => {
  view.unmount();
  document.cookie = 'goooodstuff_lang=; Path=/; Max-Age=0';
  window.localStorage.clear();
  vi.restoreAllMocks();
  const { changeAppLanguage } = await import('../../src/i18n/i18n');
  await changeAppLanguage('en');
});

describe('the last choice wins (#660)', () => {
  it('in the profile when the saves finish out of order', async () => {
    const db = fakeProfiles();
    view = await mountLanguage(db.save('a'));
    await view.render({ userId: 'a', profileLanguage: 'th' });
    await settle();

    await view.tap('English');
    await view.tap('ไทย');
    await settle();
    await db.landNewestFirst();

    expect(lang()).toBe('th');
    expect(cookie()).toBe('goooodstuff_lang=th');
    expect(db.saved.a).toBe('th');
  });
});

describe('a choice the database missed (#660)', () => {
  async function failToSaveEnglish() {
    const db = fakeProfiles();
    view = await mountLanguage(db.save('a', true));
    await view.render({ userId: 'a', profileLanguage: 'th' });
    await settle();
    await view.tap('English');
    await settle();
    await db.landNewestFirst();
    view.unmount();
  }

  async function visit(userId: string, profileLanguage: string | null) {
    const db = fakeProfiles();
    const save = db.save(userId);
    view = await mountLanguage(save);
    await view.render({ userId, profileLanguage });
    await settle();
    await db.landNewestFirst();
    return { save, db };
  }

  async function expectSavedForA() {
    view.unmount();
    const { db } = await visit('a', 'th');
    expect(db.saved.a).toBe('en');
    expect(lang()).toBe('en');
    expect(cookie()).toBe('goooodstuff_lang=en');
  }

  it('survives another User signing in with a saved language', async () => {
    await failToSaveEnglish();
    const b = await visit('b', 'th');
    expect(b.save).not.toHaveBeenCalled();
    expect(lang()).toBe('th');
    await expectSavedForA();
  });

  it('survives another User with no language, who saves their own', async () => {
    await failToSaveEnglish();
    // B's device cookie differs from A's choice by then
    document.cookie = 'goooodstuff_lang=th; Path=/';
    const b = await visit('b', null);
    expect(b.db.saved.b).toBe('th');
    await expectSavedForA();
  });

  it('survives the flag answering off once', async () => {
    await failToSaveEnglish();
    flag.answer = false;
    await visit('a', 'th');
    view.unmount();
    flag.answer = true;
    // Another device cookie must not stand in for the stored choice
    document.cookie = 'goooodstuff_lang=th; Path=/';
    await expectSavedForA();
  });

  it('is kept for the User of an offline start and saved once signed in', async () => {
    const db = fakeProfiles();
    const save = db.save('a');
    view = await mountLanguage(save);
    await view.render({ offlineUserId: 'a' });
    await settle();
    await view.tap('English');
    await settle();
    expect(save).not.toHaveBeenCalled();

    await view.render({ userId: 'a', profileLanguage: 'th' });
    await settle();
    await db.landNewestFirst();
    expect(db.saved.a).toBe('en');
    expect(lang()).toBe('en');
  });
});
