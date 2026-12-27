// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { createQueryClient } from '../../src/lib/queryClient';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioRow } from '../../src/lib/supabase';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchMyStudio: vi.fn(),
  fetchMyListingBySlug: vi.fn(),
  auth: {} as Record<string, unknown>,
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: mocks.fetchMyStudio,
  submitStudioVerification: vi.fn(),
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyListingBySlug: mocks.fetchMyListingBySlug,
  createListingWithSessions: vi.fn(),
  updateListingWithSessions: vi.fn(),
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: {
      name: 'Host',
      teachingCategories: [],
      customCategoriesText: '',
    },
    showToast: vi.fn(),
    updateStudioProfile: vi.fn(),
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));

import { HostVerifyPage } from '../../src/pages/host/HostVerifyPage';
import HostStudioProfilePage from '../../src/pages/host/HostStudioProfilePage';
import HostListingFormPage from '../../src/pages/host/HostListingFormPage';

const studio = {
  id: 's1',
  owner_id: 'u1',
  name: 'Fetched Studio',
  bio: null,
  primary_neighborhood: 'Ari',
  verification_status: 'unverified',
  teaching_categories: [],
} as unknown as StudioRow;

const cachedStudio = { ...studio, name: 'Cached Studio' } as StudioRow;

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

// Query hands results to React through zero-delay timers
async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(page: () => ReturnType<typeof createElement>) {
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(MemoryRouter, null, page()),
      ),
    );
  });
  await settle();
}

function setAuth(patch: Record<string, unknown>) {
  mocks.auth = {
    authLoading: false,
    user: { id: 'u1' },
    dbProfile: null,
    dbStudio: null,
    refreshProfileAndStudio: vi.fn(),
    ...patch,
  };
}

const pages = {
  verify: () => createElement(HostVerifyPage),
  profile: () => createElement(HostStudioProfilePage),
  listingForm: () => createElement(HostListingFormPage),
};

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  mocks.fetchMyStudio.mockReset();
  mocks.fetchMyListingBySlug.mockReset();
  setAuth({});
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Host pages load the Studio the same way', () => {
  it('shows the loading state while auth resolves and does not fetch', async () => {
    setAuth({ authLoading: true });
    for (const page of [pages.verify, pages.profile, pages.listingForm]) {
      mocks.fetchMyStudio.mockClear();
      await mount(page);
      expect(mocks.fetchMyStudio).not.toHaveBeenCalled();
      expect(container.textContent).toMatch(/Loading/);
    }
  });

  it('shows the loading state until the fetch resolves', async () => {
    mocks.fetchMyStudio.mockReturnValue(new Promise(() => {}));
    await mount(pages.verify);
    expect(container.textContent).toContain('Loading your Studio...');
    await mount(pages.profile);
    expect(container.textContent).toContain('Loading your Host Studio...');
    await mount(pages.listingForm);
    expect(container.textContent).toContain('Loading workshop...');
    // The three screens share one read of the Studio
    expect(mocks.fetchMyStudio).toHaveBeenCalledTimes(1);
  });

  it('shows the sign-in prompt and does not fetch without a user', async () => {
    setAuth({ user: null });
    await mount(pages.verify);
    expect(container.textContent).toContain('Sign in to verify your Studio');
    await mount(pages.profile);
    expect(container.textContent).toContain('Sign in');
    expect(mocks.fetchMyStudio).not.toHaveBeenCalled();
    await mount(pages.listingForm);
    expect(container.textContent).not.toContain('Loading workshop...');
    expect(mocks.fetchMyStudio).not.toHaveBeenCalled();
  });

  it('shows the onboarding prompt when the Host has no Studio', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: null });
    await mount(pages.verify);
    expect(container.textContent).toContain('Set up your Studio first');
    await mount(pages.profile);
    expect(container.textContent).toContain('Set up your Studio');
  });

  it('shows the full-page error when the fetch fails and no Studio is cached', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount(pages.verify);
    expect(container.textContent).toContain('Could not load your Studio');
    expect(container.textContent).toContain(
      'Something went wrong. Please try again.',
    );
    await mount(pages.profile);
    expect(container.textContent).toContain(
      'Could not load your Studio Profile',
    );
    expect(container.textContent).toContain(
      'Something went wrong. Please try again.',
    );
  });

  it('keeps the cached Studio and shows an inline error when the fetch fails', async () => {
    setAuth({ dbStudio: cachedStudio });
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount(pages.verify);
    expect(container.textContent).toContain(
      'Something went wrong. Please try again.',
    );
    expect(container.textContent).toContain('Cached Studio');
    expect(container.textContent).not.toContain('Could not load your Studio');
    await mount(pages.profile);
    expect(container.textContent).toContain(
      'Something went wrong. Please try again.',
    );
    expect(container.querySelector('form')).not.toBeNull();
  });

  it('shows the fetched Studio on Verify and Studio Profile', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio, error: null });
    await mount(pages.verify);
    expect(container.textContent).toContain('Fetched Studio');
    await mount(pages.profile);
    const name = container.querySelector(
      '#studio-profile-name',
    ) as HTMLInputElement;
    expect(name.value).toBe('Fetched Studio');
  });

  it('leaves the loading state on the new listing form once fetched', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio, error: null });
    await mount(pages.listingForm);
    expect(container.textContent).not.toContain('Loading workshop...');
    expect(mocks.fetchMyStudio).toHaveBeenCalledTimes(1);
  });

  it('keeps the form usable when the fetch fails on the new listing form', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount(pages.listingForm);
    expect(container.textContent).not.toContain('Loading workshop...');
    expect(container.textContent).not.toContain(
      'Something went wrong. Please try again.',
    );
  });

  it('fetches once per signed-in user', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio, error: null });
    await mount(pages.verify);
    expect(mocks.fetchMyStudio).toHaveBeenCalledTimes(1);
  });
});

describe('the new listing form keeps the fetched Studio the same way', () => {
  const blocked =
    'Your Studio is not verified yet — ticket price is locked at Free (฿0). Verify once to charge for workshops.';
  const approved = {
    ...studio,
    verification_status: 'approved',
  } as unknown as StudioRow;

  async function setPaidPrice() {
    const input = container.querySelector<HTMLInputElement>('#host-price')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(input, '500');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
  }

  it('blocks paid publishing for an unverified Studio', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio, error: null });
    await mount(pages.listingForm);
    await setPaidPrice();
    expect(container.textContent).toContain(blocked);
  });

  it('uses the fetched Studio even when the fetch also reports an error', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: 'boom' });
    await mount(pages.listingForm);
    await setPaidPrice();
    expect(container.textContent).not.toContain(blocked);
  });

  it('falls back to the new cached Studio when a refetch fails', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount(pages.listingForm);
    await setPaidPrice();
    expect(container.textContent).not.toContain(blocked);

    setAuth({ dbStudio: { ...studio } });
    mocks.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await act(async () => void client.invalidateQueries());
    await settle();
    expect(mocks.fetchMyStudio).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain(blocked);
  });

  it('drops the fetched Studio of the signed-out User', async () => {
    mocks.fetchMyStudio.mockResolvedValue({ studio: approved, error: null });
    await mount(pages.listingForm);
    setAuth({ user: null });
    await mount(pages.listingForm);
    await setPaidPrice();
    expect(container.textContent).toContain(blocked);
  });
});
