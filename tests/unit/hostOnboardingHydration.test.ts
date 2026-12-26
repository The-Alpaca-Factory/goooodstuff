// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCustomCategories } from '../../src/utils/personalization';
import {
  derivePrimaryAreaFromAddress,
  formatStudioAddress,
} from '../../src/utils/studioAddress';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  clearToast: vi.fn(),
  track: vi.fn(),
  submitHostApplication: vi.fn(),
  saveProfileToDb: vi.fn(),
  refreshProfileAndStudio: vi.fn(),
  auth: {} as Record<string, unknown>,
}));

vi.mock('../../src/hooks/useSignInProviders', () => ({
  useSignInProviders: () => ['google'],
}));
vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/services/studioService', () => ({
  submitHostApplication: mocks.submitHostApplication,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    showToast: mocks.showToast,
    clearToast: mocks.clearToast,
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

import HostOnboardingPage from '../../src/pages/HostOnboardingPage';

let container: HTMLDivElement;
let root: Root;
let lastPath = '';

function LocationProbe() {
  lastPath = useLocation().pathname;
  return null;
}

async function render() {
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/onboarding/host'] },
        createElement(LocationProbe),
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '*',
            element: createElement(HostOnboardingPage),
          }),
        ),
      ),
    );
  });
}

async function typeInto(selector: string, value: string) {
  const input = container.querySelector(selector) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function click(el: Element | undefined | null) {
  await act(async () => {
    (el as HTMLButtonElement).click();
  });
}

const button = (text: string) =>
  [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(text),
  );
const value = (selector: string) =>
  (container.querySelector(selector) as HTMLInputElement).value;
const pressed = (label: string) => button(label)?.getAttribute('aria-pressed');

const profile = { display_name: ' Ploy ', email: 'ploy@example.com' };
const studioRow = {
  name: ' Clay House ',
  primary_neighborhood: ' Ari ',
  teaching_categories: ['Craft', 'Bogus', 'Food'],
  custom_categories: ['Perfume', 'Film'],
  verification_status: 'pending',
  rejection_note: null,
};

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  lastPath = '';
  for (const fn of [
    mocks.showToast,
    mocks.clearToast,
    mocks.track,
    mocks.submitHostApplication,
    mocks.saveProfileToDb,
    mocks.refreshProfileAndStudio,
  ]) {
    fn.mockReset();
  }
  mocks.saveProfileToDb.mockResolvedValue({ error: null });
  mocks.refreshProfileAndStudio.mockResolvedValue(undefined);
  mocks.submitHostApplication.mockResolvedValue({
    studio: { id: 's1' },
    error: null,
  });
  for (const key of Object.keys(mocks.auth)) delete mocks.auth[key];
  Object.assign(mocks.auth, {
    authLoading: false,
    user: { id: 'u1', email: 'ploy@example.com' },
    getUserId: () => 'u1',
    dbProfile: profile,
    dbStudio: studioRow,
    sendEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    signInWithGoogle: vi.fn(),
    saveProfileToDb: mocks.saveProfileToDb,
    refreshProfileAndStudio: mocks.refreshProfileAndStudio,
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('HostOnboardingPage Studio hydration', () => {
  it('fills the Studio form from dbStudio', async () => {
    await render();
    expect(value('#host-onboarding-studio-name')).toBe('Clay House');
    await click(button('CONTINUE'));
    expect(pressed('Craft')).toBe('true');
    expect(pressed('Food')).toBe('true');
    expect(pressed('Culture')).toBe('false');
    expect(pressed('Other')).toBe('true');
    expect(value('#host-onboarding-custom-category')).toBe('Perfume, Film');
    await click(button('CONTINUE'));
    expect(value('#host-address-city')).toBe('Ari');
  });

  it('does not hydrate again when dbStudio changes later', async () => {
    await render();
    mocks.auth.dbStudio = { ...studioRow, name: 'Other Name' };
    await render();
    expect(value('#host-onboarding-studio-name')).toBe('Clay House');
  });

  it('hydrates once when dbStudio arrives after the first render', async () => {
    mocks.auth.dbStudio = null;
    await render();
    expect(value('#host-onboarding-studio-name')).toBe('');
    mocks.auth.dbStudio = studioRow;
    await render();
    expect(value('#host-onboarding-studio-name')).toBe('Clay House');
    mocks.auth.dbStudio = { ...studioRow, name: 'Other Name' };
    await render();
    expect(value('#host-onboarding-studio-name')).toBe('Clay House');
  });

  it('submits the hydrated form and offers both redirects', async () => {
    await render();
    await click(button('CONTINUE'));
    await click(button('CONTINUE'));
    await typeInto('#host-address-line1', ' 12 Soi 4 ');
    await typeInto('#host-address-postal', '10400');
    const address = {
      line1: '12 Soi 4',
      line2: '',
      city: 'Ari',
      postalCode: '10400',
    };
    await act(async () => {
      container
        .querySelector('#host-address-line1')!
        .closest('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
    });
    expect(mocks.submitHostApplication).toHaveBeenCalledWith('u1', {
      name: 'Clay House',
      primaryNeighborhood: derivePrimaryAreaFromAddress(address),
      defaultMeetingPoint: formatStudioAddress(address),
      teachingCategories: ['Craft', 'Food'],
      customCategories: parseCustomCategories('Perfume, Film'),
    });
    expect(mocks.track).toHaveBeenCalledWith('signup_completed', {
      role: 'host',
    });
    await click(button('CREATE MY WORKSHOP'));
    expect(lastPath).toBe('/host/new');
  });

  it('goes to the Host dashboard from the secondary action', async () => {
    await render();
    await click(button('CONTINUE'));
    await click(button('CONTINUE'));
    await typeInto('#host-address-line1', '12 Soi 4');
    await typeInto('#host-address-postal', '10400');
    await act(async () => {
      container
        .querySelector('#host-address-line1')!
        .closest('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
    });
    await click(button('Go to Host Studio'));
    expect(lastPath).toBe('/host');
  });
});

describe('HostOnboardingPage profile hydration', () => {
  beforeEach(() => {
    mocks.auth.dbProfile = null;
    mocks.auth.dbStudio = null;
  });

  it('fills the empty name once the profile arrives', async () => {
    await render();
    expect(value('#onboarding-name')).toBe('');
    mocks.auth.dbProfile = profile;
    await render();
    expect(value('#onboarding-name')).toBe('Ploy');
  });

  it('does not refill a cleared name', async () => {
    await render();
    mocks.auth.dbProfile = profile;
    await render();
    await typeInto('#onboarding-name', '');
    expect(value('#onboarding-name')).toBe('');
    await render();
    expect(value('#onboarding-name')).toBe('');
  });

  it('does not hydrate from a later profile change', async () => {
    await render();
    mocks.auth.dbProfile = profile;
    await render();
    await typeInto('#onboarding-name', '');
    mocks.auth.dbProfile = { ...profile, display_name: 'Mint' };
    await render();
    expect(value('#onboarding-name')).toBe('');
  });
});
