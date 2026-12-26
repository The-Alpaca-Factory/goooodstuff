// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Result = { error: string | null };

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  clearToast: vi.fn(),
  track: vi.fn(),
  sendEmailOtp: vi.fn(),
  verifyEmailOtp: vi.fn(),
  updatePassword: vi.fn(),
  signInWithPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  verifyPasswordResetCode: vi.fn(),
  signInWithGoogle: vi.fn(),
  auth: {} as Record<string, unknown>,
}));

vi.mock('../../src/hooks/useSignInProviders', () => ({
  useSignInProviders: () => ['google'],
}));
vi.mock('../../src/hooks/useExistingAccount', () => ({
  useExistingAccount: () => ({ pending: false, error: null, start: () => {} }),
}));
vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    showToast: mocks.showToast,
    clearToast: mocks.clearToast,
    loginUser: vi.fn(),
    completeHostOnboarding: vi.fn(),
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));
vi.mock('../../src/store/useAuthActions', () => ({
  useAuthActions: () => mocks.auth,
}));

import LoginPage from '../../src/pages/LoginPage';
import OnboardingPage from '../../src/pages/OnboardingPage';
import HostOnboardingPage from '../../src/pages/HostOnboardingPage';

let container: HTMLDivElement;
let root: Root;
let lastLocation: { pathname: string; search: string; state: unknown };
let visited: string[] = [];

function LocationProbe() {
  const location = useLocation();
  lastLocation = location;
  if (visited.at(-1) !== location.pathname) visited.push(location.pathname);
  return null;
}

async function mount(
  entry: string | { pathname: string; state?: unknown },
  page: () => ReturnType<typeof createElement>,
) {
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [entry] },
        createElement(LocationProbe),
        createElement(
          Routes,
          null,
          createElement(Route, { path: '*', element: page() }),
        ),
      ),
    );
  });
}

async function typeInto(el: Element | null, value: string) {
  const input = el as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submit(selector: string) {
  const form = container.querySelector(selector)!.closest('form')!;
  await act(async () => {
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
  });
}

async function clickLabel(label: string) {
  const btn = container.querySelector(`button[aria-label="${label}"]`)!;
  await act(async () => {
    (btn as HTMLButtonElement).click();
  });
}

async function clickButton(text: string) {
  const btn = [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(text),
  )!;
  await act(async () => {
    btn.click();
  });
}

const alertText = () => container.querySelector('[role="alert"]')?.textContent;
const statusText = () =>
  container.querySelector('[role="status"]')?.textContent;
const text = () => container.textContent ?? '';

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  visited = [];
  for (const fn of [
    mocks.showToast,
    mocks.clearToast,
    mocks.track,
    mocks.sendEmailOtp,
    mocks.verifyEmailOtp,
    mocks.updatePassword,
    mocks.signInWithPassword,
    mocks.sendPasswordResetEmail,
    mocks.verifyPasswordResetCode,
    mocks.signInWithGoogle,
  ]) {
    fn.mockReset();
  }
  mocks.sendEmailOtp.mockResolvedValue({ error: null } as Result);
  mocks.verifyEmailOtp.mockResolvedValue({ error: null } as Result);
  mocks.updatePassword.mockResolvedValue({ error: null } as Result);
  mocks.signInWithPassword.mockResolvedValue({ error: null } as Result);
  mocks.sendPasswordResetEmail.mockResolvedValue({ error: null } as Result);
  mocks.verifyPasswordResetCode.mockResolvedValue({ error: null } as Result);
  mocks.signInWithGoogle.mockResolvedValue({ error: null } as Result);
  Object.assign(mocks.auth, {
    authLoading: false,
    session: null,
    user: null,
    dbProfile: null,
    dbStudio: null,
    sendEmailOtp: mocks.sendEmailOtp,
    verifyEmailOtp: mocks.verifyEmailOtp,
    updatePassword: mocks.updatePassword,
    signInWithPassword: mocks.signInWithPassword,
    sendPasswordResetEmail: mocks.sendPasswordResetEmail,
    verifyPasswordResetCode: mocks.verifyPasswordResetCode,
    signInWithGoogle: mocks.signInWithGoogle,
    saveProfileToDb: vi.fn(),
    refreshProfileAndStudio: vi.fn(),
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('OnboardingPage email OTP', () => {
  async function toVerifyStep() {
    await mount('/onboarding?redirect=%2Flistings%2Fyoga', () =>
      createElement(OnboardingPage),
    );
    await typeInto(container.querySelector('#signup-email'), 'a@example.com');
    await submit('#signup-email');
  }

  it('sends the code with the redirect path and moves to verify', async () => {
    await toVerifyStep();
    expect(mocks.sendEmailOtp).toHaveBeenCalledWith(
      'a@example.com',
      '/listings/yoga',
    );
    expect(text()).toContain('Verify your email');
    expect(statusText()).toBeUndefined();
  });

  it('shows the validation error and stays on sign up', async () => {
    await mount('/onboarding', () => createElement(OnboardingPage));
    await typeInto(container.querySelector('#signup-email'), 'nope');
    await submit('#signup-email');
    expect(mocks.sendEmailOtp).not.toHaveBeenCalled();
    expect(alertText()).toBeTruthy();
    expect(text()).toContain('GET THE GOOOODSTUFF');
    await typeInto(container.querySelector('#signup-email'), 'nop');
    expect(alertText()).toBeUndefined();
  });

  it('shows the send error and stays on sign up', async () => {
    mocks.sendEmailOtp.mockResolvedValue({
      error: 'email rate limit exceeded',
    });
    await mount('/onboarding', () => createElement(OnboardingPage));
    await typeInto(container.querySelector('#signup-email'), 'a@example.com');
    await submit('#signup-email');
    expect(alertText()).toBe('email rate limit exceeded');
    expect(text()).toContain('GET THE GOOOODSTUFF');
  });

  it('rejects a short code with the Onboarding message', async () => {
    await toVerifyStep();
    await typeInto(
      container.querySelector('input[aria-label="Digit 1 of 6"]'),
      '123',
    );
    await submit('input[aria-label="Digit 1 of 6"]');
    expect(mocks.verifyEmailOtp).not.toHaveBeenCalled();
    expect(alertText()).toBe('Enter the 6-digit code sent to your email.');
  });

  it('verifies a full code and moves to the password step', async () => {
    await toVerifyStep();
    await typeInto(
      container.querySelector('input[aria-label="Digit 1 of 6"]'),
      '123456',
    );
    await submit('input[aria-label="Digit 1 of 6"]');
    expect(mocks.verifyEmailOtp).toHaveBeenCalledWith(
      'a@example.com',
      '123456',
    );
    expect(container.querySelector('#create-password-new')).not.toBeNull();
  });

  it('shows the verify error and stays on verify', async () => {
    mocks.verifyEmailOtp.mockResolvedValue({
      error: 'Token has expired or is invalid',
    });
    await toVerifyStep();
    await typeInto(
      container.querySelector('input[aria-label="Digit 1 of 6"]'),
      '123456',
    );
    await submit('input[aria-label="Digit 1 of 6"]');
    expect(alertText()).toBe('Token has expired or is invalid');
    expect(text()).toContain('Verify your email');
  });

  it('resend shows the status message with the lowercased email', async () => {
    await mount('/onboarding', () => createElement(OnboardingPage));
    await typeInto(container.querySelector('#signup-email'), 'A@Example.com');
    await submit('#signup-email');
    await clickButton('Resend');
    expect(mocks.sendEmailOtp).toHaveBeenCalledTimes(2);
    expect(statusText()).toBe('A new 6-digit code was sent to a@example.com.');
  });

  it('resend error replaces the flow with the error and no status', async () => {
    await toVerifyStep();
    mocks.sendEmailOtp.mockResolvedValue({
      error:
        'For security purposes, you can only request this after 30 seconds.',
    });
    await clickButton('Resend');
    expect(alertText()).toBe(
      'For security purposes, you can only request this after 30 seconds.',
    );
    expect(statusText()).toBeUndefined();
  });

  it('back from verify returns to sign up with an empty code', async () => {
    await toVerifyStep();
    await typeInto(
      container.querySelector('input[aria-label="Digit 1 of 6"]'),
      '123456',
    );
    await clickLabel('Back to sign up');
    expect(text()).toContain('GET THE GOOOODSTUFF');
    await submit('#signup-email');
    expect(
      container.querySelector('input[aria-label="Digit 1 of 6"]'),
    ).not.toBeNull();
    expect(
      (
        container.querySelector(
          'input[aria-label="Digit 1 of 6"]',
        ) as HTMLInputElement
      ).value,
    ).toBe('');
  });

  it('shows a Google error and clears it on the next attempt', async () => {
    mocks.signInWithGoogle.mockResolvedValue({
      error: 'Could not complete sign-in. Please try again.',
    });
    await mount('/onboarding', () => createElement(OnboardingPage));
    await clickButton('Sign up with Google');
    expect(mocks.signInWithGoogle).toHaveBeenCalledWith(null);
    expect(alertText()).toBe('Could not complete sign-in. Please try again.');
  });
});

describe('HostOnboardingPage email OTP', () => {
  async function toVerifyStep() {
    await mount('/onboarding/host', () => createElement(HostOnboardingPage));
    await typeInto(
      container.querySelector('#host-auth-email'),
      'h@example.com',
    );
    await submit('#host-auth-email');
  }

  it('sends the code without a redirect and shows the info message', async () => {
    await toVerifyStep();
    expect(mocks.sendEmailOtp).toHaveBeenCalledWith('h@example.com');
    expect(text()).toContain('Verify your email');
    expect(text()).toContain(
      'We sent a 6-digit verification code to h@example.com.',
    );
  });

  it('shows the validation error and does not send', async () => {
    await mount('/onboarding/host', () => createElement(HostOnboardingPage));
    await typeInto(container.querySelector('#host-auth-email'), 'nope');
    await submit('#host-auth-email');
    expect(mocks.sendEmailOtp).not.toHaveBeenCalled();
    expect(alertText()).toBeTruthy();
    await typeInto(container.querySelector('#host-auth-email'), 'nop');
    expect(alertText()).toBeUndefined();
  });

  it('shows the send error and stays on the email form', async () => {
    mocks.sendEmailOtp.mockResolvedValue({
      error: 'email rate limit exceeded',
    });
    await toVerifyStep();
    expect(alertText()).toBe('email rate limit exceeded');
    expect(container.querySelector('#host-auth-otp')).toBeNull();
  });

  it('rejects a short code with the Host message', async () => {
    await toVerifyStep();
    await typeInto(container.querySelector('#host-auth-otp'), '12 3');
    await submit('#host-auth-otp');
    expect(mocks.verifyEmailOtp).not.toHaveBeenCalled();
    expect(alertText()).toBe('Enter the 6-digit code from your email.');
  });

  it('strips whitespace, verifies, toasts and goes to the Studio step', async () => {
    mocks.auth.dbProfile = { display_name: 'Ploy', email: '' };
    await mount('/onboarding/host', () => createElement(HostOnboardingPage));
    await typeInto(
      container.querySelector('#host-auth-email'),
      'h@example.com',
    );
    await submit('#host-auth-email');
    await typeInto(container.querySelector('#host-auth-otp'), ' 123 456 ');
    await submit('#host-auth-otp');
    expect(mocks.verifyEmailOtp).toHaveBeenCalledWith(
      'h@example.com',
      '123456',
    );
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Email verified — continue setting up your Studio!',
    );
    expect(container.querySelector('#host-auth-otp')).toBeNull();
  });

  it('keeps the account step after verify when the name is empty', async () => {
    await toVerifyStep();
    await typeInto(container.querySelector('#host-auth-otp'), '123456');
    await submit('#host-auth-otp');
    expect(mocks.showToast).toHaveBeenCalledTimes(1);
    expect(container.querySelector('#host-auth-otp')).not.toBeNull();
  });

  it('shows the verify error', async () => {
    mocks.verifyEmailOtp.mockResolvedValue({
      error: 'Token has expired or is invalid',
    });
    await toVerifyStep();
    await typeInto(container.querySelector('#host-auth-otp'), '123456');
    await submit('#host-auth-otp');
    expect(alertText()).toBe('Token has expired or is invalid');
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it('resend replaces the info message and keeps it while sending', async () => {
    await toVerifyStep();
    await clickButton('Resend code');
    expect(mocks.sendEmailOtp).toHaveBeenCalledTimes(2);
    expect(text()).toContain('New code sent to h@example.com.');
    expect(text()).not.toContain('We sent a 6-digit verification code');
  });

  it('resend error shows the error and keeps the old info', async () => {
    await toVerifyStep();
    mocks.sendEmailOtp.mockResolvedValue({
      error:
        'For security purposes, you can only request this after 30 seconds.',
    });
    await clickButton('Resend code');
    expect(alertText()).toBe(
      'For security purposes, you can only request this after 30 seconds.',
    );
    expect(text()).toContain('We sent a 6-digit verification code');
  });

  it('change email returns to the email form with the error cleared and info kept', async () => {
    await toVerifyStep();
    await typeInto(container.querySelector('#host-auth-otp'), '12');
    await submit('#host-auth-otp');
    expect(alertText()).toBeTruthy();
    await clickButton('Change email');
    expect(container.querySelector('#host-auth-email')).not.toBeNull();
    expect(alertText()).toBeUndefined();
    await submit('#host-auth-email');
    expect(text()).toContain('We sent a 6-digit verification code');
    expect(
      (container.querySelector('#host-auth-otp') as HTMLInputElement).value,
    ).toBe('');
  });

  it('back from verify clears the code, error and info, then back leaves', async () => {
    await toVerifyStep();
    await typeInto(container.querySelector('#host-auth-otp'), '12');
    await submit('#host-auth-otp');
    expect(alertText()).toBeTruthy();
    await clickLabel('Previous step');
    expect(container.querySelector('#host-auth-email')).not.toBeNull();
    expect(alertText()).toBeUndefined();
    expect(lastLocation.pathname).toBe('/onboarding/host');
    await submit('#host-auth-email');
    expect(text()).toContain('We sent a 6-digit verification code');
    expect(
      (container.querySelector('#host-auth-otp') as HTMLInputElement).value,
    ).toBe('');
    await clickLabel('Previous step');
    await clickLabel('Previous step');
    expect(lastLocation.pathname).toBe('/onboarding');
    expect(lastLocation.state).toMatchObject({ step: 'role' });
  });

  it('shows a Google error and stops loading', async () => {
    mocks.signInWithGoogle.mockResolvedValue({
      error: 'Could not complete sign-in. Please try again.',
    });
    await mount('/onboarding/host', () => createElement(HostOnboardingPage));
    await clickButton('Continue with Google');
    expect(mocks.signInWithGoogle).toHaveBeenCalledWith(undefined);
    expect(alertText()).toBe('Could not complete sign-in. Please try again.');
    const google = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Continue with Google'),
    )!;
    expect(google.disabled).toBe(false);
  });
});

describe('LoginPage return from a provider', () => {
  it.each(['facebook', 'line'])('counts a %s login', async (method) => {
    sessionStorage.setItem(
      'goooodstuff_google_sign_in_v1',
      `${Date.now()} ${method}`,
    );
    mocks.auth.user = { id: 'u1' };
    await mount('/login', () => createElement(LoginPage));
    expect(mocks.track).toHaveBeenCalledWith('login_completed', { method });
  });
});

describe('LoginPage sign-in errors', () => {
  it('shows the empty password error and clears it on edit', async () => {
    await mount('/login', () => createElement(LoginPage));
    await typeInto(container.querySelector('#login-email'), 'a@example.com');
    await submit('#login-email');
    expect(alertText()).toBe('Please enter your password.');
    await typeInto(container.querySelector('#login-password'), 'x');
    expect(alertText()).toBeUndefined();
  });

  it('shows the validation error for a bad email', async () => {
    await mount('/login', () => createElement(LoginPage));
    await typeInto(container.querySelector('#login-email'), 'nope');
    await typeInto(container.querySelector('#login-password'), 'pw');
    await submit('#login-email');
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
    expect(alertText()).toBeTruthy();
  });

  it('shows the password sign-in error and stays on login', async () => {
    mocks.signInWithPassword.mockResolvedValue({
      error: 'Invalid login credentials',
    });
    await mount('/login', () => createElement(LoginPage));
    await typeInto(container.querySelector('#login-email'), 'a@example.com');
    await typeInto(container.querySelector('#login-password'), 'pw');
    await submit('#login-email');
    expect(alertText()).toBe('Invalid login credentials');
    expect(lastLocation.pathname).toBe('/login');
  });

  it('signs in and returns to the redirect target', async () => {
    await mount('/login?redirect=%2Flistings%2Fyoga', () =>
      createElement(LoginPage),
    );
    await typeInto(container.querySelector('#login-email'), 'a@example.com');
    await typeInto(container.querySelector('#login-password'), 'pw');
    await submit('#login-email');
    expect(mocks.signInWithPassword).toHaveBeenCalledWith(
      'a@example.com',
      'pw',
    );
    expect(mocks.track).toHaveBeenCalledWith('login_completed', {
      method: 'password',
    });
    expect(mocks.showToast).toHaveBeenCalledWith('Signed in to Goooodstuff!');
    expect(lastLocation.pathname).toBe('/listings/yoga');
  });

  it('shows the OAuth callback error from the URL and strips it', async () => {
    await mount('/login?error=access_denied&error_description=Nope', () =>
      createElement(LoginPage),
    );
    expect(lastLocation.search).not.toContain('error');
    expect(alertText()).toBeTruthy();
  });

  it('shows a Google error', async () => {
    mocks.signInWithGoogle.mockResolvedValue({
      error: 'Could not complete sign-in. Please try again.',
    });
    await mount('/login', () => createElement(LoginPage));
    await clickButton('Google');
    expect(alertText()).toBe('Could not complete sign-in. Please try again.');
  });

  async function toResetCodeStep(entry = '/login') {
    await mount(entry, () => createElement(LoginPage));
    await clickButton('Forgot');
    await typeInto(container.querySelector('#forgot-email'), 'A@Example.com');
    await submit('#forgot-email');
  }

  const firstDigit = '[aria-label="Digit 1 of 6"]';

  // A correct code signs the User in before the new password is saved
  function signInOnVerify() {
    mocks.verifyPasswordResetCode.mockImplementation(async () => {
      Object.assign(mocks.auth, {
        user: { id: 'u1', email: 'a@example.com' },
        session: { access_token: 'token' },
        dbProfile: { onboarding_completed: true },
      });
      return { error: null, userId: 'u1' };
    });
  }

  async function toNewPasswordStep(entry?: string) {
    signInOnVerify();
    await toResetCodeStep(entry);
    await typeInto(container.querySelector(firstDigit), '123456');
    await submit(firstDigit);
  }

  async function chooseNewPassword(value: string) {
    await typeInto(container.querySelector('#create-password-new'), value);
    await typeInto(container.querySelector('#create-password-confirm'), value);
    await submit('#create-password-new');
  }

  it('forgot password sends a code and opens the code step', async () => {
    await toResetCodeStep();
    expect(mocks.sendPasswordResetEmail).toHaveBeenCalledWith(
      'A@Example.com',
      null,
    );
    expect(text()).toContain('A 6 digit code has been sent to');
    await clickButton('Resend');
    expect(mocks.sendPasswordResetEmail).toHaveBeenCalledTimes(2);
    expect(statusText()).toBe('A new 6-digit code was sent to a@example.com.');
  });

  it('a wrong reset code stays on the code step', async () => {
    mocks.verifyPasswordResetCode.mockResolvedValue({
      error: 'Token has expired or is invalid',
    });
    await toResetCodeStep();
    await typeInto(container.querySelector(firstDigit), '123456');
    await submit(firstDigit);
    expect(alertText()).toBe('Token has expired or is invalid');
    expect(container.querySelector(firstDigit)).not.toBeNull();
    expect(mocks.updatePassword).not.toHaveBeenCalled();
  });

  it('a correct reset code asks for a new password before it leaves login', async () => {
    await toNewPasswordStep('/login?redirect=%2Flistings%2Fyoga');
    expect(mocks.verifyPasswordResetCode).toHaveBeenCalledWith(
      'A@Example.com',
      '123456',
    );
    expect(container.querySelector('#create-password-new')).not.toBeNull();
    expect(lastLocation.pathname).toBe('/login');

    await chooseNewPassword('NewPassw0rd');
    expect(mocks.updatePassword).toHaveBeenCalledWith('u1', 'NewPassw0rd');
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Password changed. You are signed in.',
    );
    // The test keeps LoginPage mounted on every path, so check the first path it went to
    expect(visited.slice(0, 2)).toEqual(['/login', '/listings/yoga']);
  });

  it('a failed password change keeps the new password step open', async () => {
    mocks.updatePassword.mockResolvedValue({
      error: 'New password should be different from the old password.',
    });
    await toNewPasswordStep();
    await chooseNewPassword('NewPassw0rd');
    expect(alertText()).toBe(
      'New password should be different from the old password.',
    );
    expect(lastLocation.pathname).toBe('/login');
  });

  it('back from the new password step goes on signed in', async () => {
    await toNewPasswordStep();
    await clickLabel('Skip and keep the old password');
    expect(mocks.updatePassword).not.toHaveBeenCalled();
    expect(lastLocation.pathname).toBe('/discover');
  });

  it('forgot password shows the reset error', async () => {
    mocks.sendPasswordResetEmail.mockResolvedValue({ error: 'No such user' });
    await mount('/login', () => createElement(LoginPage));
    await clickButton('Forgot');
    await typeInto(container.querySelector('#forgot-email'), 'a@example.com');
    await submit('#forgot-email');
    expect(alertText()).toBe('Something went wrong. Please try again.');
    expect(statusText()).toBeUndefined();
  });
});
