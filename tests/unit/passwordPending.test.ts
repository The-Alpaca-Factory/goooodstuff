// @vitest-environment jsdom
import '../../src/i18n/i18n';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  auth: {} as Record<string, unknown>,
  account: {} as Record<string, unknown>,
  // The saved session, which auth-js changes itself; React only learns of it from an auth event or applySignedInSession
  saved: null as unknown,
  signInWithOtp: vi.fn(async () => ({ error: null })),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
  reauthenticate: vi.fn(async () => ({ error: null })),
}));
vi.mock('../../src/hooks/useSignInProviders', () => ({
  useSignInProviders: () => ['google'],
}));
vi.mock('../../src/hooks/useExistingAccount', () => ({
  useExistingAccount: () => ({ pending: false, error: null, start: () => {} }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.account,
}));
vi.mock('../../src/lib/supabase', () => ({
  getSupabase: async () => undefined,
  supabase: {
    auth: {
      signInWithOtp: mocks.signInWithOtp,
      verifyOtp: mocks.verifyOtp,
      updateUser: mocks.updateUser,
      reauthenticate: mocks.reauthenticate,
      getSession: async () => ({ data: { session: mocks.saved } }),
    },
  },
}));

import OnboardingPage from '../../src/pages/OnboardingPage';
import {
  SignInSessionProvider,
  useAuthActions,
  type AuthActions,
} from '../../src/store/useAuthActions';

const emailUser = (pending: boolean, providers = ['email']) => ({
  id: 'u1',
  email: 'nok@goooodstuff.test',
  user_metadata: { password_pending: pending },
  app_metadata: { providers },
});

let container: HTMLDivElement;
let root: Root;
let actions: AuthActions;
let pathname: string;

function Probe() {
  actions = useAuthActions();
  pathname = useLocation().pathname;
  return null;
}

async function applySignedInSession(session: { user: unknown }) {
  mocks.auth = { authLoading: false, user: session.user };
}

// auth-js saves the changed User; here no auth event reaches React
function savePassword() {
  mocks.saved = { user: emailUser(false) };
  return { data: {}, error: null };
}

// history state from before the reload: Login sends an unfinished User to the name step
async function render(state: unknown = { step: 'name' }) {
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [{ pathname: '/onboarding', state }] },
        createElement(SignInSessionProvider, {
          applySignedInSession: applySignedInSession as never,
          children: [
            createElement(Probe, { key: 'probe' }),
            createElement(OnboardingPage, { key: 'page' }),
          ],
        }),
      ),
    ),
  );
}

const onPasswordStep = () =>
  container.querySelector('#create-password-new') !== null;

function signedIn(user: unknown, onboardingCompleted = false) {
  mocks.auth = { authLoading: false, user };
  mocks.saved = { user };
  mocks.account = {
    dbProfile: {
      display_name: 'Nok',
      onboarding_completed: onboardingCompleted,
    },
  };
}

function type(selector: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(selector)!;
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!;
  setValue.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  mocks.auth = { authLoading: true, user: null };
  mocks.account = { dbProfile: null };
  mocks.saved = null;
  mocks.signInWithOtp.mockClear();
  mocks.reauthenticate.mockClear();
  mocks.updateUser.mockReset().mockImplementation(async () => savePassword());
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('a password that a sign-up still has to set (#702)', () => {
  it('is marked by the email code request and cleared by a new password', async () => {
    await render();
    mocks.saved = { user: emailUser(true) };
    await act(async () => {
      await actions.sendEmailOtp(' Nok@Goooodstuff.test ');
      await actions.updatePassword('u1', 'Abcdefg1');
    });
    expect(mocks.signInWithOtp).toHaveBeenCalledWith({
      email: 'nok@goooodstuff.test',
      options: expect.objectContaining({ data: { password_pending: true } }),
    });
    expect(mocks.updateUser).toHaveBeenCalledWith({
      password: 'Abcdefg1',
      data: { password_pending: false },
    });
  });

  it.each([undefined, { step: 'name' }, { step: 'role', name: 'Nok' }])(
    'brings back the password step when the saved session loads after a reload (%o)',
    async (state) => {
      await render(state);
      signedIn(emailUser(true));
      await render(state);
      expect(onPasswordStep()).toBe(true);
    },
  );

  it.each([
    ['a Google sign-up', emailUser(true, ['email', 'google']), false],
    ['a Facebook sign-up', emailUser(true, ['email', 'facebook']), false],
    ['a LINE sign-up', emailUser(true, ['custom:line']), false],
    ['a User with a password', emailUser(false), false],
    ['a finished onboarding', emailUser(true), true],
  ])('shows no password step to %s', async (_name, user, completed) => {
    signedIn(user, completed);
    await render();
    expect(onPasswordStep()).toBe(false);
    expect(container.querySelector('input')).not.toBeNull();
  });

  const submit = () =>
    act(async () => {
      container.querySelector('form')!.requestSubmit();
    });

  const fillPassword = () =>
    act(async () => {
      type('#create-password-new', 'Abcdefg1');
      type('#create-password-confirm', 'Abcdefg1');
    });

  it('goes on to the name step although no auth event reports the change', async () => {
    signedIn(emailUser(true));
    await render();
    await fillPassword();
    await submit();
    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(onPasswordStep()).toBe(false);
  });

  it('asks for an emailed code when the sign-in is too old to set a password', async () => {
    signedIn(emailUser(true));
    await render();
    await fillPassword();
    mocks.updateUser.mockImplementationOnce(async () => ({
      data: {},
      error: { code: 'reauthentication_needed', message: 'reauth' },
    }));
    await submit();
    expect(mocks.reauthenticate).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('nok@goooodstuff.test');

    await act(async () => type('#create-password-code', ' 123456'));
    await submit();
    expect(mocks.updateUser).toHaveBeenLastCalledWith({
      password: 'Abcdefg1',
      data: { password_pending: false },
      nonce: '123456',
    });
    expect(onPasswordStep()).toBe(false);
  });

  it('disables Resend while a new code is sending (#721)', async () => {
    signedIn(emailUser(true));
    await render();
    await fillPassword();
    mocks.updateUser.mockImplementationOnce(async () => ({
      data: {},
      error: { code: 'reauthentication_needed', message: 'reauth' },
    }));
    await submit();
    let sent: () => void = () => {};
    mocks.reauthenticate.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          sent = () => resolve({ error: null });
        }),
    );
    const resend = () =>
      [...container.querySelectorAll('button')].find(
        (b) => b.textContent === 'Resend',
      )!;
    await act(async () => resend().click());
    expect(resend().disabled).toBe(true);
    await act(async () => resend().click());
    expect(mocks.reauthenticate).toHaveBeenCalledTimes(2);

    await act(async () => sent());
    expect(resend().disabled).toBe(false);
  });

  it('leaves onboarding on Back right after the email code, not to the code step', async () => {
    mocks.auth = { authLoading: false, user: null };
    mocks.verifyOtp.mockImplementationOnce(async () => ({
      data: { session: { user: emailUser(true) } },
      error: null,
    }));
    await render(null);
    await act(async () => type('input[type=email]', 'nok@goooodstuff.test'));
    await submit();
    await act(async () => type('input', '123456'));
    await submit();
    expect(onPasswordStep()).toBe(true);

    await act(async () => container.querySelector('button')!.click());
    expect(pathname).toBe('/discover');
  });
});
