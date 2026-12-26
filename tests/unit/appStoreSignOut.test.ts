// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppStoreProvider } from './helpers/appStoreProvider';
import { savedDevice } from '../../src/store/savedDevice';
import { useAppActions, useProfileSlice } from '../../src/store/appStore';
import { STORAGE_KEY } from '../../src/store/persistedState';
import { ToastProvider } from '../../src/store/ToastContext';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
let profile: ReturnType<typeof useProfileSlice>['profile'];

function Reader() {
  profile = useProfileSlice().profile;
  useAppActions();
  return null;
}

const studioA = {
  id: 'sa',
  name: 'Studio A',
  bio: 'Bio A',
  verification_status: 'approved',
};

function authFor(
  userId: string | null,
  dbProfile: unknown,
  dbStudio: unknown,
  authLoading = false,
) {
  return {
    authLoading,
    session: null,
    user: userId ? { id: userId, email: `${userId}@x.test` } : null,
    dbProfile,
    dbStudio,
  } as unknown as AuthFakeValue;
}

function mount(value: AuthFakeValue) {
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value },
        createElement(
          ToastProvider,
          null,
          createElement(AppStoreProvider, null, createElement(Reader)),
        ),
      ),
    );
  });
}

const profileA = {
  id: 'A',
  display_name: 'Nok',
  contact_phone_or_line: '0812345678',
  interests: ['Food'],
  favorite_neighborhoods: ['Ari'],
};

const stored = () =>
  JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');

beforeEach(() => {
  window.localStorage.clear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('account fields in the app store', () => {
  it('clears every account field on sign-out, hides the Saved Listings and keeps consent', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        savedSlugs: ['pottery-ari'],
        profile: { name: 'Nok', role: 'host' },
        analyticsConsent: {
          choice: 'accepted',
          at: '2026-01-01T00:00:00.000Z',
          version: 1,
        },
      }),
    );
    mount(authFor('A', profileA, studioA));
    expect(profile.name).toBe('Nok');
    expect(profile.studioName).toBe('Studio A');

    mount(authFor(null, null, null));
    expect(profile.id).toBeUndefined();
    expect(profile.name).not.toBe('Nok');
    expect(profile.contact).toBeUndefined();
    expect(profile.studioName).toBeUndefined();
    expect(profile.hostBio).toBeUndefined();
    expect(profile.savedAreas).not.toEqual(['Ari']);
    expect(profile.interests).not.toEqual(['Food']);
    const persisted = stored();
    expect(JSON.stringify(persisted.profile)).not.toMatch(/Nok|Studio A|Bio A/);
    // Not yet in the account (the write fails here): kept for User A only
    expect(persisted.savedSlugs).toEqual([]);
    expect(savedDevice.read().claimed).toEqual({ A: ['pottery-ari'] });
    expect(persisted.analyticsConsent).toBeTruthy();
  });

  it('drops the earlier User account when B signs in and B has no profile yet', () => {
    mount(authFor('A', profileA, studioA));
    mount(authFor('B', null, null, true));
    expect(profile.studioName).toBeUndefined();
    expect(profile.name).not.toBe('Nok');
    mount(authFor('B', null, null));
    expect(profile.studioName).toBeUndefined();
    expect(profile.hostBio).toBeUndefined();
  });

  it('keeps the loaded account when the same User gets another render', () => {
    mount(authFor('A', profileA, studioA));
    mount(authFor('A', profileA, studioA));
    expect(profile.name).toBe('Nok');
    expect(profile.studioName).toBe('Studio A');
  });
});
