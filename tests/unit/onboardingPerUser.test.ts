// @vitest-environment jsdom
import { act, createElement, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  auth: {} as Record<string, unknown>,
  signOut: vi.fn(),
  deleteEmptyUser: vi.fn(),
  savedUserId: null as string | null,
  sendEmailOtp: vi.fn(),
}));

vi.mock('../../src/lib/storedAuthUser', () => ({
  readStoredAuthUserId: () => mocks.savedUserId,
}));

vi.mock('../../src/services/deleteEmptyUserService', () => ({
  deleteEmptyUser: mocks.deleteEmptyUser,
}));

vi.mock('../../src/services/savedListingsService', () => ({
  fetchSavedSlugs: async () => ({ slugs: [], error: null }),
}));
vi.mock('../../src/hooks/useSignInProviders', () => ({
  useSignInProviders: () => ['google'],
}));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/studioService', () => ({
  submitHostApplication: vi.fn(),
}));
vi.mock('../../src/store/appStore', () => {
  const store = () => ({
    showToast: vi.fn(),
    clearToast: vi.fn(),
    signOut: mocks.signOut,
    completeSignUpOnboarding: vi.fn(),
  });
  return { useAppStore: store, useAppActions: store };
});
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));
vi.mock('../../src/store/useAuthActions', () => ({
  useAuthActions: () => ({ sendEmailOtp: mocks.sendEmailOtp }),
}));

import GuestOnboardingPage from '../../src/pages/GuestOnboardingPage';
import HostOnboardingPage from '../../src/pages/HostOnboardingPage';
import OnboardingPage from '../../src/pages/OnboardingPage';

let container: HTMLDivElement;
let root: Root;

async function render(Page: ComponentType, state?: unknown) {
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [{ pathname: '/', state }] },
        createElement(Page),
      ),
    ),
  );
}

const nobody = () => {
  mocks.savedUserId = null;
  Object.assign(mocks.auth, {
    user: null,
    offlineUserId: null,
    dbProfile: null,
    dbStudio: null,
  });
};

const signIn = (id: string, displayName = '') => {
  mocks.savedUserId = id;
  Object.assign(mocks.auth, {
    user: { id, email: `${id}@example.com` },
    offlineUserId: null,
    dbProfile: { display_name: displayName },
    dbStudio: null,
  });
};

const input = (selector: string) =>
  container.querySelector<HTMLInputElement>(selector);

async function typeInto(selector: string, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input(selector), value);
    input(selector)!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  for (const key of Object.keys(mocks.auth)) delete mocks.auth[key];
  Object.assign(mocks.auth, { authLoading: false, getUserId: () => null });
  nobody();
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const draftOfA = {
  step: 'name',
  name: 'Name of A',
  email: 'a@example.com',
  userId: 'a',
};

// The first page asks a visitor for an email; the other two for a name or a Studio name
const pages = [
  {
    title: 'first onboarding page',
    Page: OnboardingPage,
    field: '#onboarding-name',
  },
  {
    title: 'Guest sign-up page',
    Page: GuestOnboardingPage,
    field: '#onboarding-name',
  },
  {
    title: 'Host sign-up page',
    Page: HostOnboardingPage,
    field: '#host-onboarding-studio-name',
  },
];

describe.each(pages)('$title', ({ Page, field }) => {
  // The Host page shows its Studio name field only to a User who has a name
  const nameOfA = Page === HostOnboardingPage ? 'Person A' : '';

  async function typeAsA() {
    signIn('a', nameOfA);
    await render(Page);
    await typeInto(field, 'Typed by A');
  }

  it('starts again for another User', async () => {
    await typeAsA();
    signIn('b', nameOfA);
    await render(Page);
    expect(input(field)!.value).toBe('');
  });

  it('starts again when the User signs out and another signs in', async () => {
    await typeAsA();
    nobody();
    await render(Page);
    expect(container.innerHTML).not.toContain('Typed by A');
    signIn('b', nameOfA);
    await render(Page);
    expect(container.innerHTML).not.toContain('Typed by A');
  });

  it('keeps the text on a token refresh and a profile reload', async () => {
    await typeAsA();
    signIn('a', nameOfA);
    mocks.auth.authLoading = true;
    await render(Page);
    mocks.auth.authLoading = false;
    await render(Page);
    expect(input(field)!.value).toBe('Typed by A');
  });

  it('does not use the history state of another User', async () => {
    signIn('b');
    await render(Page, draftOfA);
    expect(container.innerHTML).not.toContain('Name of A');
    expect(container.innerHTML).not.toContain('a@example.com');
  });

  it('does not use it before the saved session of another User is read', async () => {
    mocks.auth.authLoading = true;
    mocks.savedUserId = 'b';
    await render(Page, draftOfA);
    expect(container.innerHTML).not.toContain('Name of A');
    signIn('b');
    mocks.auth.authLoading = false;
    await render(Page, draftOfA);
    expect(container.innerHTML).not.toContain('Name of A');
  });
});

describe('history state of the same User', () => {
  it('is used before and after the saved session is read', async () => {
    mocks.auth.authLoading = true;
    mocks.savedUserId = 'a';
    await render(OnboardingPage, draftOfA);
    signIn('a');
    mocks.auth.authLoading = false;
    await render(OnboardingPage, draftOfA);
    expect(input('#onboarding-name')!.value).toBe('Name of A');
  });

  it('is dropped when that User signs out', async () => {
    signIn('a');
    await render(OnboardingPage, draftOfA);
    nobody();
    await render(OnboardingPage, draftOfA);
    expect(input('#onboarding-name')?.value).not.toBe('Name of A');
  });
});

describe('a saved session that cannot refresh yet', () => {
  const offline = (id: string | null) => {
    nobody();
    mocks.savedUserId = id;
    Object.assign(mocks.auth, { authLoading: false, offlineUserId: id });
  };

  async function reloadAsA() {
    mocks.auth.authLoading = true;
    mocks.savedUserId = 'a';
    await render(OnboardingPage, draftOfA);
    offline('a');
    await render(OnboardingPage, draftOfA);
  }

  it('keeps the history state of that User after a reload', async () => {
    await reloadAsA();
    expect(input('#onboarding-name')!.value).toBe('Name of A');
    signIn('a');
    await render(OnboardingPage, draftOfA);
    expect(input('#onboarding-name')!.value).toBe('Name of A');
  });

  it('keeps the typed text when the session goes offline', async () => {
    signIn('a');
    await render(OnboardingPage);
    await typeInto('#onboarding-name', 'Typed by A');
    offline('a');
    await render(OnboardingPage);
    expect(input('#onboarding-name')!.value).toBe('Typed by A');
  });

  it('drops the text on a real sign-out', async () => {
    await reloadAsA();
    offline(null);
    await render(OnboardingPage, draftOfA);
    expect(input('#onboarding-name')?.value).not.toBe('Name of A');
  });

  it('keeps the text when the refresh fails for good', async () => {
    await reloadAsA();
    Object.assign(mocks.auth, { offlineUserId: null });
    await render(OnboardingPage, draftOfA);
    expect(input('#onboarding-name')!.value).toBe('Name of A');
  });

  it('drops the history state of another User', async () => {
    mocks.auth.authLoading = true;
    mocks.savedUserId = 'b';
    await render(OnboardingPage, draftOfA);
    offline('b');
    await render(OnboardingPage, draftOfA);
    expect(input('#onboarding-name')?.value).not.toBe('Name of A');
  });

  it('gives a way back while the session is not read yet', async () => {
    mocks.auth.authLoading = true;
    mocks.savedUserId = 'a';
    await render(OnboardingPage, draftOfA);
    expect(container.querySelector('button[aria-label]')).not.toBeNull();
  });
});

describe('“I already have an account”', () => {
  const button = (text: string) =>
    [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(text),
    );

  let endSignOut: (error?: Error) => void;

  beforeEach(() => {
    mocks.deleteEmptyUser.mockReset().mockResolvedValue({ error: null });
    // As auth-js does: the local session ends before the call returns
    mocks.signOut.mockReset().mockImplementation(() => {
      nobody();
      return new Promise<void>((resolve, reject) => {
        endSignOut = (error) => (error ? reject(error) : resolve());
      });
    });
  });

  async function start() {
    signIn('a');
    Object.assign(mocks.auth.user as object, {
      app_metadata: { providers: ['facebook'] },
    });
    Object.assign(mocks.auth.dbProfile as object, {
      onboarding_completed: false,
    });
    await render(OnboardingPage);
    await typeInto('#onboarding-name', 'Typed by A');
    await act(async () => button('I already have an account')!.click());
    await render(OnboardingPage);
  }

  it('keeps the waiting state while the sign-out runs', async () => {
    await start();
    expect(button('Please wait')).toBeDefined();
    expect(container.querySelector('input[type="email"]')).toBeNull();
    await act(async () => endSignOut());
    expect(button('Please wait')).toBeDefined();
  });

  it('does not keep the text when another User signs in', async () => {
    await start();
    signIn('b');
    await render(OnboardingPage);
    expect(input('#onboarding-name')!.value).toBe('');
  });

  it('starts again when the sign-out fails', async () => {
    await start();
    await act(async () => endSignOut(new Error('no connection')));
    await render(OnboardingPage);
    expect(button('Please wait')).toBeUndefined();
    expect(container.querySelector('input[type="email"]')).not.toBeNull();
  });

  it('starts again on a sign-out after the delete failed', async () => {
    mocks.deleteEmptyUser.mockResolvedValue({ error: 'failed' });
    await start();
    nobody();
    await render(OnboardingPage);
    expect(container.querySelector('input[type="email"]')).not.toBeNull();
  });
});

describe('a visitor who signs in inside the flow', () => {
  it.each(pages)('keeps the same form on the $title', async ({ Page }) => {
    mocks.auth.authLoading = true;
    await render(Page);
    mocks.auth.authLoading = false;
    await render(Page);
    const form = container.firstElementChild;
    signIn('a');
    await render(Page);
    expect(container.firstElementChild).toBe(form);
  });

  it('keeps a typed name', async () => {
    await render(GuestOnboardingPage);
    await typeInto('#onboarding-name', 'Typed Name');
    signIn('a', 'Saved Name');
    await render(GuestOnboardingPage);
    expect(input('#onboarding-name')!.value).toBe('Typed Name');
  });

  it('keeps the text of the history state', async () => {
    const visitor = { name: 'Typed Name', email: 'typed@example.com' };
    await render(HostOnboardingPage, visitor);
    signIn('a');
    await render(HostOnboardingPage, visitor);
    expect(input('#onboarding-name')!.value).toBe('Typed Name');
  });
});

// The app gives no User while the saved session in storage is dead
describe('a saved session that never gave a User', () => {
  async function loadWithSavedA(Page: ComponentType) {
    mocks.savedUserId = 'a';
    await render(Page);
  }
  const storageCleared = async (Page: ComponentType) => {
    nobody();
    await render(Page);
  };

  it('keeps the typed email when storage is cleared', async () => {
    await loadWithSavedA(OnboardingPage);
    await typeInto('input[type="email"]', 'typed@example.com');
    await storageCleared(OnboardingPage);
    expect(input('input[type="email"]')!.value).toBe('typed@example.com');
  });

  it('keeps the typed name when storage is cleared', async () => {
    await loadWithSavedA(GuestOnboardingPage);
    await typeInto('#onboarding-name', 'Typed Name');
    await storageCleared(GuestOnboardingPage);
    expect(input('#onboarding-name')!.value).toBe('Typed Name');
  });

  it('stays on the code step when storage is cleared', async () => {
    mocks.sendEmailOtp.mockResolvedValue({ error: null });
    await loadWithSavedA(OnboardingPage);
    await typeInto('input[type="email"]', 'typed@example.com');
    await act(async () => {
      input('input[type="email"]')!
        .closest('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
    });
    expect(input('input[type="email"]')).toBeNull();
    await storageCleared(OnboardingPage);
    expect(input('input[type="email"]')).toBeNull();
    expect(container.textContent).toContain('typed@example.com');
  });

  it('starts again when another User signs in directly', async () => {
    await loadWithSavedA(GuestOnboardingPage);
    await typeInto('#onboarding-name', 'Typed Name');
    signIn('b');
    await render(GuestOnboardingPage);
    expect(input('#onboarding-name')!.value).toBe('');
  });

  it('keeps the text for a User who signs in after storage is cleared', async () => {
    await loadWithSavedA(GuestOnboardingPage);
    await typeInto('#onboarding-name', 'Typed Name');
    await storageCleared(GuestOnboardingPage);
    signIn('b', 'Saved Name');
    await render(GuestOnboardingPage);
    expect(input('#onboarding-name')!.value).toBe('Typed Name');
  });

  it('starts again on a sign-out after that User is seen', async () => {
    await loadWithSavedA(GuestOnboardingPage);
    signIn('a');
    await render(GuestOnboardingPage);
    await typeInto('#onboarding-name', 'Typed by A');
    await storageCleared(GuestOnboardingPage);
    expect(input('#onboarding-name')!.value).toBe('');
  });

  // The Guest page's back button writes the history state
  const unconfirmed = {
    step: 'name',
    name: 'Typed Name',
    email: '',
    userId: 'a',
    unconfirmed: true,
  };

  it('keeps its history state for a visitor', async () => {
    await render(OnboardingPage, unconfirmed);
    expect(input('#onboarding-name')!.value).toBe('Typed Name');
  });

  it('does not give its history state to another User', async () => {
    signIn('b');
    await render(OnboardingPage, unconfirmed);
    expect(input('#onboarding-name')?.value).not.toBe('Typed Name');
  });

  async function stateAfterBack() {
    let state: unknown;
    const Probe = () => {
      state = useLocation().state;
      return null;
    };
    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          null,
          createElement(GuestOnboardingPage),
          createElement(Probe),
        ),
      ),
    );
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label]')!.click(),
    );
    return state;
  }

  it('marks the history state that it writes', async () => {
    mocks.savedUserId = 'a';
    expect(await stateAfterBack()).toMatchObject({
      userId: 'a',
      unconfirmed: true,
    });
  });

  it('does not mark it after that User is seen', async () => {
    signIn('a');
    const state = await stateAfterBack();
    expect(state).toMatchObject({ userId: 'a' });
    expect(state).not.toHaveProperty('unconfirmed', true);
  });
});
