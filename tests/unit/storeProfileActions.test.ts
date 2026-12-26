// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import {
  useAppStore,
  type AppStoreContextValue,
} from '../../src/store/appStore';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { ToastProvider } from '../../src/store/ToastContext';
import { useToast } from '../../src/store/toast';

const updateStudioProfileService = vi.fn();
vi.mock('../../src/services/studioService', () => ({
  updateStudioProfile: (...args: unknown[]) =>
    updateStudioProfileService(...args),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const saveProfileToDb = vi.fn();
const signOutAuth = vi.fn();
const refreshProfileAndStudio = vi.fn();

function makeAuth(
  user: { id: string } | null,
  dbProfile: unknown = null,
): AuthFakeValue {
  return {
    authLoading: false,
    forcedSignOutCount: 0,
    offlineUserId: null,
    session: null,
    user,
    dbProfile,
    dbStudio: null,
    saveProfileToDb,
    signOutAuth,
    refreshProfileAndStudio,
  } as unknown as AuthFakeValue;
}

let root: Root;
let store: AppStoreContextValue;
let toast: string | null;

function Reader() {
  store = useAppStore();
  toast = useToast().toast;
  return null;
}

function mount(user: { id: string } | null, dbProfile: unknown = null) {
  root = createRoot(document.createElement('div'));
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value: makeAuth(user, dbProfile) },
        createElement(
          ToastProvider,
          null,
          createElement(AppStoreProvider, null, createElement(Reader)),
        ),
      ),
    );
  });
}

const STUDIO_INPUT = {
  name: ' Ari Clay ',
  bio: ' Wheel throwing ',
  primaryNeighborhood: ' ',
  defaultMeetingPoint: ' Ari Soi 4 ',
  defaultGoogleMapsUrl: '',
  defaultMeetingNote: '',
  hostContact: null,
  teachingCategories: ['Craft', 'Craft'],
  customCategories: [],
} as never;

beforeEach(() => {
  window.localStorage.clear();
  saveProfileToDb.mockReset().mockResolvedValue({ error: null });
  signOutAuth.mockReset().mockResolvedValue(undefined);
  refreshProfileAndStudio.mockReset().mockResolvedValue(undefined);
  updateStudioProfileService.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
});

describe('updateProfile', () => {
  it('syncs the changed fields to the database when signed in', () => {
    mount({ id: 'u1' });
    act(() =>
      store.updateProfile({
        name: ' Mint ',
        contact: ' 081-234-5678 ',
        savedAreas: ['Ari'],
      }),
    );
    expect(store.profile.name).toBe(' Mint ');
    expect(saveProfileToDb).toHaveBeenCalledWith({
      display_name: 'Mint',
      contact_phone_or_line: '081-234-5678',
      favorite_neighborhoods: ['Ari'],
    });
  });

  it('sends null for an empty contact and clears it locally', () => {
    mount({ id: 'u1' });
    act(() => store.updateProfile({ contact: '   ' }));
    expect(saveProfileToDb).toHaveBeenCalledWith({
      contact_phone_or_line: null,
    });
    act(() => store.updateProfile({ contact: undefined, phone: undefined }));
    expect(saveProfileToDb).toHaveBeenLastCalledWith({
      contact_phone_or_line: null,
    });
    expect(store.profile.contact).toBeUndefined();
    expect(store.profile.phone).toBeUndefined();
  });

  it('leaves the contact empty after a load when none is saved', () => {
    mount(
      { id: 'u1' },
      {
        id: 'u1',
        display_name: 'Nok',
        email: 'nok@example.com',
        contact_phone_or_line: null,
        interests: [],
        custom_categories: [],
        favorite_neighborhoods: [],
      },
    );
    expect(store.profile.contact).toBeUndefined();
  });

  it('shows a toast when the sync fails', async () => {
    saveProfileToDb.mockResolvedValue({ error: 'boom' });
    mount({ id: 'u1' });
    await act(async () => store.updateProfile({ name: 'Mint' }));
    expect(toast).toBe('Could not sync profile changes — please retry');
  });

  it('does not call the database when signed out', () => {
    mount(null);
    act(() => store.updateProfile({ name: 'Mint' }));
    expect(saveProfileToDb).not.toHaveBeenCalled();
  });
});

describe('completeSignUpOnboarding', () => {
  const input = {
    name: ' Mint Rattana ',
    email: 'mint@example.com',
    contact: ' 081-234-5678 ',
    role: 'guest',
    interests: ['Craft', 'Craft'],
    savedAreas: [' Ari ', ''],
  } as never;

  it('saves the profile to the database and marks the user authenticated', () => {
    mount({ id: 'u1' });
    act(() => store.completeSignUpOnboarding(input));
    expect(store.profile).toMatchObject({
      name: 'Mint Rattana',
      role: 'guest',
      interests: ['Craft'],
      savedAreas: ['Ari'],
      isAuthenticated: true,
      onboardingCompleted: true,
    });
    expect(saveProfileToDb).toHaveBeenCalledWith({
      display_name: 'Mint Rattana',
      interests: ['Craft'],
      custom_categories: [],
      favorite_neighborhoods: ['Ari'],
      onboarding_completed: true,
      contact_phone_or_line: '081-234-5678',
    });
    expect(toast).toBe('Welcome to GOOOODSTUFF, Mint!');
  });

  it('keeps isAuthenticated false and skips the database when signed out', () => {
    mount(null);
    act(() => store.completeSignUpOnboarding(input));
    expect(store.profile.isAuthenticated).toBe(false);
    expect(saveProfileToDb).not.toHaveBeenCalled();
  });
});

describe('updateStudioProfile', () => {
  it('asks the user to sign in when signed out', async () => {
    mount(null);
    let result: unknown;
    await act(async () => {
      result = await store.updateStudioProfile(STUDIO_INPUT);
    });
    expect(result).toEqual({
      studio: null,
      error: 'Please sign in to update your Studio profile.',
    });
    expect(updateStudioProfileService).not.toHaveBeenCalled();
  });

  it('rejects an empty name before calling the service', async () => {
    mount({ id: 'u1' });
    let result: unknown;
    await act(async () => {
      result = await store.updateStudioProfile({
        ...(STUDIO_INPUT as object),
        name: '  ',
      } as never);
    });
    expect(result).toEqual({
      studio: null,
      error: 'Studio name is required.',
    });
  });

  it('returns the service error and leaves the profile alone', async () => {
    updateStudioProfileService.mockResolvedValue({
      studio: null,
      error: 'nope',
    });
    mount({ id: 'u1' });
    let result: unknown;
    await act(async () => {
      result = await store.updateStudioProfile(STUDIO_INPUT);
    });
    expect(result).toEqual({ studio: null, error: 'nope' });
    expect(refreshProfileAndStudio).not.toHaveBeenCalled();
    expect(store.profile.studioName).toBeUndefined();
  });

  it('saves, refreshes the studio and shows a toast on success', async () => {
    const studio = { id: 's1' };
    updateStudioProfileService.mockResolvedValue({ studio, error: null });
    mount({ id: 'u1' });
    let result: unknown;
    await act(async () => {
      result = await store.updateStudioProfile(STUDIO_INPUT);
    });
    expect(result).toEqual({ studio, error: null });
    expect(updateStudioProfileService).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        name: 'Ari Clay',
        bio: 'Wheel throwing',
        primaryNeighborhood: 'Ari',
        defaultMeetingPoint: 'Ari Soi 4',
        teachingCategories: ['Craft'],
      }),
    );
    expect(refreshProfileAndStudio).toHaveBeenCalled();
    expect(store.profile.studioName).toBe('Ari Clay');
    expect(toast).toBe('Studio profile saved');
  });
});

function rerender(user: { id: string } | null) {
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value: makeAuth(user) },
        createElement(
          ToastProvider,
          null,
          createElement(AppStoreProvider, null, createElement(Reader)),
        ),
      ),
    );
  });
}

describe('a save that ends after sign-out', () => {
  it('does not write the Studio fields into the signed-out profile', async () => {
    mount({ id: 'u1' });
    let finishRefresh = () => {};
    updateStudioProfileService.mockResolvedValue({
      studio: { id: 's1' },
      error: null,
    });
    refreshProfileAndStudio.mockReturnValue(
      new Promise<void>((resolve) => (finishRefresh = resolve)),
    );
    let pending: Promise<unknown> = Promise.resolve();
    act(() => {
      pending = store.updateStudioProfile(STUDIO_INPUT);
    });
    await act(async () => void (await Promise.resolve()));
    rerender(null);
    await act(async () => {
      finishRefresh();
      await pending;
    });
    expect(store.profile.studioName).toBeUndefined();
    expect(window.localStorage.getItem('goooodstuff_poc_v1')).not.toMatch(
      /Ari Clay/,
    );
  });

  it('ignores updateProfile from a screen that User A opened', () => {
    mount({ id: 'u1' });
    const stale = store.updateProfile;
    rerender(null);
    act(() => stale({ name: 'Nok', contact: '0812345678' }));
    expect(store.profile.name).not.toBe('Nok');
    expect(saveProfileToDb).not.toHaveBeenCalled();
  });
});

describe('signOut', () => {
  it('signs out of Supabase and clears the signed-in profile fields', async () => {
    mount({ id: 'u1' });
    act(() => store.updateProfile({ hostContact: 'line', isAdmin: true }));
    await act(async () => store.signOut());
    expect(signOutAuth).toHaveBeenCalled();
    expect(store.profile.id).toBeUndefined();
    expect(store.profile.isAdmin).toBeFalsy();
    expect(store.profile.hostContact).toBeUndefined();
    expect(store.profile.isAuthenticated).toBe(false);
    expect(store.profile.onboardingCompleted).toBe(false);
    expect(toast).toBe('Signed out');
  });

  it('does not call Supabase sign-out when there is no user', async () => {
    mount(null);
    await act(async () => store.signOut());
    expect(signOutAuth).not.toHaveBeenCalled();
    expect(toast).toBe('Signed out');
  });
});
