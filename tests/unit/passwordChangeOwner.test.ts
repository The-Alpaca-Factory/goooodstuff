// @vitest-environment jsdom
import '../../src/i18n/i18n';
import { act, createElement, type FunctionComponent } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  // What this tab has been told
  auth: {} as Record<string, unknown>,
  // The saved session, which another tab can change before this tab is told
  saved: null as { user: { id: string } } | null,
  sessionError: null as { message: string } | null,
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  signInWithPassword: vi.fn(),
  reauthenticate: vi.fn(),
  showToast: vi.fn(),
  // One object: a new one on every render would re-run the page effects for ever
  account: { dbProfile: { onboarding_completed: true } },
}));
vi.mock('../../src/hooks/useSignInProviders', () => ({
  useSignInProviders: () => ['google'],
}));
vi.mock('../../src/hooks/useExistingAccount', () => ({
  useExistingAccount: () => ({ pending: false, error: null, start: () => {} }),
}));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ showToast: mocks.showToast, clearToast: () => {} }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.account,
}));
vi.mock('../../src/lib/storedAuthUser', () => ({
  readStoredAuthUserId: () => mocks.saved?.user.id ?? null,
}));
vi.mock('../../src/lib/supabase', () => ({
  getSupabase: async () => undefined,
  supabase: {
    auth: {
      resetPasswordForEmail: async () => ({ error: null }),
      updateUser: mocks.updateUser,
      verifyOtp: mocks.verifyOtp,
      signInWithPassword: mocks.signInWithPassword,
      signInWithOtp: async () => ({ error: null }),
      reauthenticate: mocks.reauthenticate,
      getSession: async () => ({
        data: { session: mocks.sessionError ? null : mocks.saved },
        error: mocks.sessionError,
      }),
    },
  },
}));

import LoginPage from '../../src/pages/LoginPage';
import OnboardingPage from '../../src/pages/OnboardingPage';
import { LATE_SIGN_IN } from '../../src/lib/staleAuthAnswers';
import {
  SignInSessionProvider,
  useAuthActions,
  type AuthActions,
} from '../../src/store/useAuthActions';

const PASSWORD = 'Abcdefg1';
const userOf = (id: string) => ({
  id,
  email: `${id}@goooodstuff.test`,
  user_metadata: { password_pending: true },
  app_metadata: { providers: ['email'] },
});
const applySignedInSession = vi.fn(async (session: { user: unknown }) => {
  mocks.auth = { authLoading: false, user: session.user };
});

let container: HTMLDivElement;
let root: Root;
let actions: AuthActions;
let page: FunctionComponent;

function Probe() {
  actions = useAuthActions();
  return null;
}

// A new element each time, so the page reads the mocked session again
const render = () =>
  act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/login'] },
        createElement(SignInSessionProvider, {
          applySignedInSession: applySignedInSession as never,
          children: [
            createElement(Probe, { key: 'probe' }),
            createElement(page, { key: 'page' }),
          ],
        }),
      ),
    ),
  );

const signIn = (id: string) => {
  mocks.saved = { user: userOf(id) };
};
// The tab is told who is signed in
async function tell(user: unknown) {
  mocks.auth = { authLoading: false, user };
  await render();
}

const field = (selector: string) =>
  container.querySelector<HTMLInputElement>(selector);

async function type(selector: string, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(field(selector), value);
    field(selector)!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const submit = () =>
  act(async () => {
    container.querySelector('form')!.requestSubmit();
  });

async function typePassword() {
  await type('#create-password-new', PASSWORD);
  await type('#create-password-confirm', PASSWORD);
}

const alertShown = () => container.querySelector('[role="alert"]') !== null;

beforeEach(() => {
  signIn('a');
  mocks.sessionError = null;
  mocks.auth = { authLoading: false, user: null };
  mocks.updateUser.mockReset().mockResolvedValue({ error: null });
  mocks.reauthenticate.mockReset().mockResolvedValue({ error: null });
  mocks.verifyOtp.mockReset().mockImplementation(async () => {
    signIn('a');
    return { data: { session: mocks.saved }, error: null };
  });
  mocks.showToast.mockReset();
  mocks.account.dbProfile.onboarding_completed = true;
  applySignedInSession.mockClear();
  page = () => null;
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const CHANGES: [string, () => Promise<unknown>][] = [
  ['updatePassword', () => actions.updatePassword('a', PASSWORD)],
  ['sendPasswordCode', () => actions.sendPasswordCode('a')],
  ['startEmailChange', () => actions.startEmailChange('a', 'n@example.com')],
  [
    'verifyEmailChange',
    () => actions.verifyEmailChange('a', 'n@example.com', '123456'),
  ],
];

const requests = () =>
  mocks.updateUser.mock.calls.length +
  mocks.reauthenticate.mock.calls.length +
  mocks.verifyOtp.mock.calls.length;

describe.each(CHANGES)('%s (#786)', (_name, change) => {
  it.each(['b', null])('sends nothing when %s is signed in', async (id) => {
    await render();
    if (id) signIn(id);
    else mocks.saved = null;
    expect(await change()).toMatchObject({ ownerChanged: true });
    expect(requests()).toBe(0);
  });

  it('sends nothing, and reports no User change, after a failed refresh', async () => {
    await render();
    mocks.sessionError = { message: 'Failed to fetch' };
    expect(await change()).toEqual({ error: 'Failed to fetch' });
    expect(requests()).toBe(0);
  });

  it('sends the request for the User who started it', async () => {
    await render();
    await change();
    expect(requests()).toBe(1);
  });
});

describe('a User change while a password save runs (#786)', () => {
  it('does not apply the session of the next User', async () => {
    mocks.updateUser.mockImplementation(async () => {
      signIn('b');
      return { error: null };
    });
    await render();
    await actions.updatePassword('a', PASSWORD);
    expect(applySignedInSession).not.toHaveBeenCalled();
  });

  it('reports a dropped answer as a User change', async () => {
    mocks.updateUser.mockImplementation(async () => {
      signIn('b');
      return { error: { message: 'The Auth session changed' } };
    });
    await render();
    expect(await actions.updatePassword('a', PASSWORD)).toMatchObject({
      ownerChanged: true,
    });
  });
});

describe('the new password screen of a reset (#786)', () => {
  beforeEach(async () => {
    page = LoginPage;
    mocks.saved = null;
    await render();
    await act(async () => {
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent?.includes('Forgot'))!
        .click();
    });
    await type('#forgot-email', 'a@goooodstuff.test');
    await submit();
    await type('[aria-label="Digit 1 of 6"]', '123456');
    await submit();
    await typePassword();
  });

  const screenShown = () => field('#create-password-new') !== null;

  it('closes when another User signs in', async () => {
    signIn('b');
    await tell(userOf('b'));
    expect(screenShown()).toBe(false);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('closes with no typed text when the User signs out', async () => {
    mocks.saved = null;
    await tell(null);
    expect(screenShown()).toBe(false);
    expect(field('#login-email')!.value).toBe('');
    expect(field('#login-password')!.value).toBe('');
  });

  it('refuses a submit before the tab knows about the other User', async () => {
    signIn('b');
    await submit();
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(screenShown()).toBe(false);
    expect(alertShown()).toBe(false);
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it('shows nothing when the User signs out while the save runs', async () => {
    let answer!: (value: unknown) => void;
    mocks.updateUser.mockReturnValue(new Promise((r) => (answer = r)));
    await submit();
    mocks.saved = null;
    await tell(null);
    await act(async () => answer({ error: { message: 'Session changed' } }));
    expect(screenShown()).toBe(false);
    expect(alertShown()).toBe(false);
    expect(field('#login-password')!.value).toBe('');
  });

  it.each([
    ['a token refresh', userOf('a')],
    ['a session that cannot refresh yet', null],
  ])('keeps the typed text through %s', async (_name, user) => {
    await tell(user);
    expect(field('#create-password-new')!.value).toBe(PASSWORD);
  });

  it('saves the password of the User who entered the code', async () => {
    await submit();
    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(mocks.showToast).toHaveBeenCalledTimes(1);
  });
});

describe('the password step of a sign-up (#786)', () => {
  beforeEach(async () => {
    page = OnboardingPage;
    mocks.account.dbProfile.onboarding_completed = false;
    await tell(userOf('a'));
    await typePassword();
  });

  it('refuses a submit before the tab knows about the other User', async () => {
    signIn('b');
    await submit();
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(alertShown()).toBe(false);
  });
});

describe('a sign-in answer dropped for a newer User (#796)', () => {
  // The other User signs in while the answer is on its way
  const late = async () => {
    signIn('b');
    mocks.auth = { authLoading: false, user: userOf('b') };
    return { data: { session: null }, error: { message: LATE_SIGN_IN } };
  };

  beforeEach(() => {
    mocks.saved = null;
    mocks.verifyOtp.mockReset().mockImplementation(late);
    mocks.signInWithPassword.mockReset().mockImplementation(late);
  });

  it('clears the log in form and shows no error or toast', async () => {
    page = LoginPage;
    await render();
    await type('#login-email', 'a@goooodstuff.test');
    await type('#login-password', PASSWORD);
    await submit();
    await render();

    expect(alertShown()).toBe(false);
    expect(mocks.showToast).not.toHaveBeenCalled();
    expect(container.innerHTML).not.toContain('a@goooodstuff.test');
  });

  it('closes the reset code screen', async () => {
    page = LoginPage;
    await render();
    await act(async () => {
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent?.includes('Forgot'))!
        .click();
    });
    await type('#forgot-email', 'a@goooodstuff.test');
    await submit();
    await type('[aria-label="Digit 1 of 6"]', '123456');
    await submit();
    await render();

    expect(field('[aria-label="Digit 1 of 6"]')).toBeNull();
    expect(field('#create-password-new')).toBeNull();
    expect(alertShown()).toBe(false);
    expect(container.innerHTML).not.toContain('a@goooodstuff.test');
  });

  it('starts the sign-up form again', async () => {
    page = OnboardingPage;
    mocks.account.dbProfile.onboarding_completed = true;
    await render();
    await type('input[type="email"]', 'a@goooodstuff.test');
    await submit();
    await type('[aria-label="Digit 1 of 6"]', '123456');
    await submit();

    expect(field('[aria-label="Digit 1 of 6"]')).toBeNull();
    expect(field('#create-password-new')).toBeNull();
    expect(alertShown()).toBe(false);
    expect(container.innerHTML).not.toContain('a@goooodstuff.test');
  });
});
