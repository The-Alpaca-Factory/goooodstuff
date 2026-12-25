// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  connectProvider: vi.fn(),
  getUser: vi.fn(),
  providers: { current: [] as string[] | null },
}));
vi.mock('../../src/store/useAuthActions', () => ({
  useAuthActions: () => ({ connectProvider: mocks.connectProvider }),
}));
vi.mock('../../src/lib/supabase', () => ({
  supabase: { auth: { getUser: mocks.getUser } },
  onSupabaseLoaded: () => () => {},
}));
vi.mock('../../src/hooks/useSignInProviders', () => ({
  useSignInProviders: () => mocks.providers.current,
}));

import { SignInMethodsSection } from '../../src/components/profile/SignInMethodsSection';
import { changeAppLanguage } from '../../src/i18n/i18n';
import { createQueryClient } from '../../src/lib/queryClient';
import {
  markPendingConnect,
  readPendingConnect,
} from '../../src/utils/pendingConnect';

const showToast = vi.fn();
let root: Root;
let container: HTMLDivElement;
let search = '';

function Where() {
  const location = useLocation();
  search = location.search + location.hash;
  return null;
}

function answer(
  identities: string[],
  email: string | null,
  confirmed = Boolean(email),
  id = 'u1',
) {
  mocks.getUser.mockResolvedValue({
    data: {
      user: {
        id,
        email,
        email_confirmed_at: confirmed ? '2026-12-25T00:00:00Z' : null,
        identities: identities.map((provider) => ({ provider })),
      },
    },
    error: null,
  });
}

async function mount({
  url = '/profile',
  signedIn = true,
  email = 'nok@example.com',
} = {}) {
  const auth = {
    user: signedIn ? { id: 'u1', email } : null,
    dbProfile: signedIn ? { id: 'u1', email: email || null } : null,
  } as unknown as AuthFakeValue;
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(
          MemoryRouter,
          { initialEntries: [url] },
          createElement(
            AuthFake,
            { value: auth },
            createElement(SignInMethodsSection, { showToast }),
          ),
          createElement(Where),
        ),
      ),
    );
  });
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

const row = (id: string) =>
  container.querySelector(`[data-testid="sign-in-method-${id}"]`);
const rows = () =>
  [...container.querySelectorAll('li')].map((li) =>
    li.dataset.testid!.replace('sign-in-method-', ''),
  );
const connectButton = (id: string) => row(id)!.querySelector('button');
const alertText = () =>
  container.querySelector('[role="alert"]')?.textContent ?? '';

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  sessionStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  mocks.providers.current = ['line', 'google', 'facebook'];
  mocks.connectProvider.mockReset().mockResolvedValue({ error: null });
  mocks.getUser.mockReset();
  answer(['email'], 'nok@example.com');
  showToast.mockReset();
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await changeAppLanguage('en');
});

describe('SignInMethodsSection', () => {
  it('lists LINE, Google, Facebook and email with their state', async () => {
    answer(['email', 'google'], 'nok@example.com');
    await mount();
    expect(rows()).toEqual(['line', 'google', 'facebook', 'email']);
    expect(row('google')!.textContent).toContain('Connected');
    expect(row('email')!.textContent).toContain('Connected');
    expect(connectButton('line')!.textContent).toBe('Connect');
    expect(connectButton('facebook')!.textContent).toBe('Connect');
  });

  it('follows the LINE and Facebook flags', async () => {
    mocks.providers.current = ['line', 'google'];
    await mount();
    expect(rows()).toEqual(['line', 'google', 'email']);
  });

  it.each([
    ['both flags are off', ['google'], true],
    ['the flags are not known', null, true],
    ['nobody is signed in', ['line', 'google'], false],
  ])('is hidden when %s', async (_name, providers, signedIn) => {
    mocks.providers.current = providers;
    await mount({ signedIn });
    expect(container.textContent).toBe('');
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it('counts a confirmed address with no email identity', async () => {
    answer(['google'], 'nok@example.com');
    await mount();
    expect(row('email')!.textContent).toContain('Connected');
    expect(connectButton('email')).toBeNull();
  });

  it('does not count an unconfirmed address', async () => {
    answer(['google'], 'nok@example.com', false);
    await mount();
    expect(row('email')!.textContent).toContain('Not connected');
    expect(connectButton('email')).toBeNull();
  });

  it('offers to connect email to a User with no address', async () => {
    answer(['custom:line'], null);
    await mount({ email: '' });
    expect(connectButton('email')).not.toBeNull();
  });

  it('connects a provider and remembers the try', async () => {
    await mount();
    await act(async () => connectButton('google')!.click());
    expect(mocks.connectProvider).toHaveBeenCalledWith('google', 'u1');
    expect(readPendingConnect()).toEqual({ userId: 'u1', provider: 'google' });
    expect(connectButton('google')!.textContent).toBe('Connecting…');
    expect(connectButton('line')!.disabled).toBe(true);
  });

  it('is usable again after Back restores the page', async () => {
    await mount();
    await act(async () => connectButton('line')!.click());
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event('pageshow'), { persisted: true }),
      );
    });
    expect(connectButton('line')!.disabled).toBe(false);
  });

  it('shows a refusal and forgets the try', async () => {
    mocks.connectProvider.mockResolvedValue({ error: 'Reworded by Supabase' });
    await mount();
    await act(async () => connectButton('line')!.click());
    expect(alertText()).toBe('Could not connect. Please try again.');
    expect(readPendingConnect()).toBeNull();
    expect(connectButton('line')!.disabled).toBe(false);
  });

  it('says so once when the new identity is there', async () => {
    markPendingConnect({ userId: 'u1', provider: 'line' });
    answer(['email', 'custom:line'], 'nok@example.com');
    await mount();
    expect(showToast).toHaveBeenCalledExactlyOnceWith('LINE connected');
    expect(readPendingConnect()).toBeNull();
  });

  it.each([
    ['the identity is not there', 'u1'],
    ['another User started it', 'u2'],
  ])('stays quiet when %s', async (_name, userId) => {
    markPendingConnect({ userId, provider: 'line' });
    answer(
      userId === 'u1' ? ['email'] : ['email', 'custom:line'],
      'nok@example.com',
    );
    await mount();
    expect(showToast).not.toHaveBeenCalled();
    expect(readPendingConnect()).toBeNull();
  });

  it.each([
    ['error=access_denied', 'Connecting was cancelled. You can try again.'],
    [
      'error=server_error&error_code=identity_already_exists',
      'This login is already connected to an account. Sign in with it to use that account.',
    ],
  ])('shows %s and removes it from the URL', async (params, text) => {
    markPendingConnect({ userId: 'u1', provider: 'line' });
    await mount({ url: `/profile?tab=a&${params}#${params}` });
    expect(alertText()).toBe(text);
    expect(search).toBe('?tab=a');
    expect(showToast).not.toHaveBeenCalled();
    expect(readPendingConnect()).toBeNull();
  });

  it.each([
    ['no connect was started', null],
    ['another User started the connect', 'u2'],
  ])('removes an error from the URL unseen when %s', async (_name, userId) => {
    if (userId) markPendingConnect({ userId, provider: 'line' });
    await mount({
      url: '/profile?error=server_error&error_code=identity_already_exists',
    });
    expect(alertText()).toBe('');
    expect(search).toBe('');
  });

  it('never shows words from the URL', async () => {
    markPendingConnect({ userId: 'u1', provider: 'line' });
    const words = 'Please enter a valid email address (e.g. CALL 02-000).';
    await mount({
      url: `/profile?error=server_error&error_description=${encodeURIComponent(words)}`,
    });
    expect(alertText()).toBe('Could not connect. Please try again.');
  });

  it('does not keep the answer about another User', async () => {
    answer(['email', 'google'], 'other@example.com', true, 'u2');
    await mount();
    expect(rows()).toEqual([]);
    expect(container.textContent).not.toContain('other@example.com');
    expect(alertText()).toContain('Could not load your sign-in methods.');
  });

  it('is usable again after a connect that throws', async () => {
    mocks.connectProvider.mockRejectedValue(new Error('boom'));
    await mount();
    await act(async () => connectButton('line')!.click());
    expect(alertText()).toBe('Could not connect. Please try again.');
    expect(connectButton('google')!.disabled).toBe(false);
  });

  it('shows the Thai text for a login in use', async () => {
    markPendingConnect({ userId: 'u1', provider: 'line' });
    await act(async () => {
      await changeAppLanguage('th');
    });
    await mount({
      url: '/profile?error=server_error&error_code=identity_already_exists',
    });
    expect(alertText()).toBe(
      'ช่องทางเข้าสู่ระบบนี้เชื่อมต่อกับบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบด้วยช่องทางนี้เพื่อใช้บัญชีดังกล่าว',
    );
  });

  it('offers another try after a failed read', async () => {
    mocks.getUser.mockResolvedValueOnce({
      data: { user: null },
      error: new Error('boom'),
    });
    await mount();
    expect(alertText()).toContain('Could not load your sign-in methods.');
    await act(async () => container.querySelector('button')!.click());
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(rows()).toHaveLength(4);
  });
});
