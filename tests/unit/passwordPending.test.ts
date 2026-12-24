// @vitest-environment jsdom
import '../../src/i18n/i18n';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  auth: {} as Record<string, unknown>,
  account: {} as Record<string, unknown>,
  signInWithOtp: vi.fn(async () => ({ error: null })),
  updateUser: vi.fn(async () => ({ error: null })),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.account,
}));
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithOtp: mocks.signInWithOtp,
      updateUser: mocks.updateUser,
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

function Probe() {
  actions = useAuthActions();
  return null;
}

// history state from before the reload: Login sends an unfinished User to the name step
async function render(state: unknown = { step: 'name' }) {
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [{ pathname: '/onboarding', state }] },
        createElement(SignInSessionProvider, {
          applySignedInSession: async () => {},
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
  mocks.signInWithOtp.mockClear();
  mocks.updateUser.mockClear();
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
    await act(async () => {
      await actions.sendEmailOtp(' Nok@Goooodstuff.test ');
      await actions.updatePassword('Abcdefg1');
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
    ['a User with a password', emailUser(false), false],
    ['a finished onboarding', emailUser(true), true],
  ])('shows no password step to %s', async (_name, user, completed) => {
    signedIn(user, completed);
    await render();
    expect(onPasswordStep()).toBe(false);
    expect(container.querySelector('input')).not.toBeNull();
  });

  it('goes on to the name step once the password is set', async () => {
    signedIn(emailUser(true));
    await render();
    await act(async () => {
      type('#create-password-new', 'Abcdefg1');
      type('#create-password-confirm', 'Abcdefg1');
    });
    mocks.updateUser.mockImplementationOnce(async () => {
      signedIn(emailUser(false));
      return { error: null };
    });
    await act(async () => {
      container.querySelector('form')!.requestSubmit();
    });
    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(onPasswordStep()).toBe(false);
  });
});
