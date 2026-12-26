// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProfileRow } from '../../src/lib/supabase';
import type { ProfileStatus } from '../../src/store/auth';
import { createQueryClient } from '../../src/lib/queryClient';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { ToastProvider } from '../../src/store/ToastContext';
import {
  useAppStore,
  type AppStoreContextValue,
} from '../../src/store/appStore';
import ProfilePage from '../../src/pages/ProfilePage';
import { changeAppLanguage } from '../../src/i18n/i18n';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const saveProfileToDb = vi.fn();
const retryProfile = vi.fn();

const REAL_PROFILE = {
  id: 'u1',
  display_name: 'Real Name',
  email: 'real@example.com',
  contact_phone_or_line: null,
  interests: ['Outdoor', 'Social'],
  custom_categories: [],
  favorite_neighborhoods: ['Silom'],
  is_admin: false,
  onboarding_completed: true,
} as unknown as ProfileRow;

function makeAuth(
  status: ProfileStatus,
  dbProfile: ProfileRow | null,
  authLoading = false,
): AuthFakeValue {
  return {
    authLoading,
    forcedSignOutCount: 0,
    offlineUserId: null,
    session: null,
    user: { id: 'u1', email: 'real@example.com' },
    dbProfile,
    dbStudio: null,
    profileStatus: status,
    retryProfile,
    saveProfileToDb,
    signOutAuth: vi.fn(),
    refreshProfileAndStudio: vi.fn(),
  } as unknown as AuthFakeValue;
}

let root: Root;
let container: HTMLDivElement;

function mount(auth: AuthFakeValue) {
  root = createRoot(container);
  act(() => {
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthFake,
          { value: auth },
          createElement(
            ToastProvider,
            null,
            createElement(
              QueryClientProvider,
              { client: createQueryClient() },
              createElement(AppStoreProvider, null, createElement(ProfilePage)),
            ),
          ),
        ),
      ),
    );
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  saveProfileToDb.mockReset().mockResolvedValue({ error: null });
  retryProfile.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Profile page before the profile has loaded', () => {
  it('shows the loading screen and no form while the profile loads', () => {
    mount(makeAuth('loading', null));
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).not.toContain('Panisara');
    expect(container.textContent).not.toContain('Save contact details');
  });

  it('shows an error and Retry, and no form, when the load failed', async () => {
    mount(makeAuth('failed', null));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).not.toContain('Panisara');
    const retry = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Retry',
    );
    expect(retry).toBeDefined();
    await act(async () => retry!.click());
    expect(retryProfile).toHaveBeenCalledTimes(1);
  });

  it('shows no form while the store still holds the placeholder profile (account loading)', () => {
    mount(makeAuth('loading', REAL_PROFILE, true));
    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).not.toContain('Panisara');
  });

  it('shows no form when the store profile is not the signed-in User', () => {
    mount(makeAuth('ready', REAL_PROFILE, true));
    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).not.toContain('Panisara');
  });

  it('keeps the saved name and lists on a contact-only save after loading', async () => {
    mount(makeAuth('ready', REAL_PROFILE));
    const name = container.querySelector<HTMLInputElement>(
      '#profile-display-name',
    );
    expect(name?.value).toBe('Real Name');
    const contact = container.querySelector<HTMLInputElement>(
      '#profile-contact-phone-line',
    )!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!;
      setter.call(contact, '0812345678');
      contact.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
    });
    expect(saveProfileToDb).toHaveBeenCalledTimes(1);
    const patch = saveProfileToDb.mock.calls[0][0];
    expect(patch.display_name).toBe('Real Name');
    expect(patch).not.toHaveProperty('interests');
    expect(patch).not.toHaveProperty('favorite_neighborhoods');
    expect(patch.contact_phone_or_line).toBe('0812345678');
  });
});

const signOutButton = () =>
  [...container.querySelectorAll('button')].find(
    (b) => b.textContent === 'Sign out',
  );

describe('Sign out on My Profile', () => {
  it.each(['failed', 'loading'] as const)(
    'shows for a signed-in User while the profile is %s',
    (status) => {
      mount(makeAuth(status, null));
      expect(signOutButton()).toBeDefined();
    },
  );

  it.each([true, false])(
    'does not show for a signed-out person (authLoading %s)',
    (authLoading) => {
      mount({
        ...makeAuth('ready', null, authLoading),
        user: null,
      } as AuthFakeValue);
      expect(signOutButton()).toBeUndefined();
    },
  );
});

describe('Sign out on My Profile in Thai (#660)', () => {
  afterEach(async () => {
    await changeAppLanguage('en');
  });

  it.each(['failed', 'loading'] as const)(
    'has a translated button and no raw key while the profile is %s',
    async (status) => {
      await changeAppLanguage('th');
      mount(makeAuth(status, null));
      const labels = [...container.querySelectorAll('button')].map(
        (b) => b.textContent,
      );
      expect(labels).toContain('ออกจากระบบ');
      expect(container.textContent).not.toMatch(/signOutButton|loadFailed/);
    },
  );
});

describe('hydrating a signed-in User', () => {
  it('does not keep the placeholder phone or email of the default profile', () => {
    let store: AppStoreContextValue | undefined;
    function Reader() {
      store = useAppStore();
      return null;
    }
    root = createRoot(container);
    act(() => {
      root.render(
        createElement(
          AuthFake,
          {
            value: makeAuth('ready', { ...REAL_PROFILE, email: '' } as never),
          },
          createElement(
            ToastProvider,
            null,
            createElement(
              QueryClientProvider,
              { client: createQueryClient() },
              createElement(AppStoreProvider, null, createElement(Reader)),
            ),
          ),
        ),
      );
    });
    expect(store?.profile.phone).toBe('');
    expect(store?.profile.email).toBe('real@example.com');
    expect(store?.profile.email).not.toBe('panisara@example.com');
  });
});

describe('Profile page for a User who is offline with an expired token', () => {
  const offline = () =>
    ({
      ...makeAuth('ready', null),
      user: null,
      offlineUserId: 'u1',
      signOutAuth: vi.fn(async () => false),
    }) as unknown as AuthFakeValue;
  const button = () =>
    [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Sign out',
    );

  it('offers Sign out, not sign-in, and ends the session', async () => {
    const auth = offline();
    mount(auth);
    expect(button()).toBeDefined();
    expect(container.querySelector('a[href^="/login?redirect"]')).toBeNull();
    await act(async () => button()!.click());
    expect(auth.signOutAuth).toHaveBeenCalledTimes(1);
  });
});
