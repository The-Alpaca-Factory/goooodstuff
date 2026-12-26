// @vitest-environment jsdom
import { act, createElement, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ auth: {} as Record<string, unknown> }));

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
    signOut: vi.fn(),
    completeSignUpOnboarding: vi.fn(),
  });
  return { useAppStore: store, useAppActions: store };
});
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));
vi.mock('../../src/store/useAuthActions', () => ({
  useAuthActions: () => ({}),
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
  Object.assign(mocks.auth, { user: null, dbProfile: null, dbStudio: null });
};

const signIn = (id: string, displayName = '') => {
  Object.assign(mocks.auth, {
    user: { id, email: `${id}@example.com` },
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

  it('waits for the saved session before it reads that history state', async () => {
    mocks.auth.authLoading = true;
    await render(Page, draftOfA);
    expect(container.innerHTML).not.toContain('Name of A');
    signIn('b');
    mocks.auth.authLoading = false;
    await render(Page, draftOfA);
    expect(container.innerHTML).not.toContain('Name of A');
  });
});

describe('history state of the same User', () => {
  it('is used after the saved session is back', async () => {
    mocks.auth.authLoading = true;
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
    expect(container.innerHTML).not.toContain('a@example.com');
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
