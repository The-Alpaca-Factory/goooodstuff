// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import i18n, { changeAppLanguage } from '../../src/i18n/i18n';
import type { StudioApplication } from '../../src/services/studioService';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  listStudioApplications: vi.fn(),
  approveStudio: vi.fn(),
  rejectStudio: vi.fn(),
  showToast: vi.fn(),
  auth: {} as Record<string, unknown>,
}));

vi.mock('../../src/services/studioService', () => ({
  listStudioApplications: mocks.listStudioApplications,
  approveStudio: mocks.approveStudio,
  rejectStudio: mocks.rejectStudio,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ showToast: mocks.showToast }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.auth,
}));

import AdminVerificationPage from '../../src/pages/AdminVerificationPage';

function app(id: string, status: string): StudioApplication {
  return {
    id,
    name: `Lotus ${id}`,
    verification_status: status,
    owner: {
      id: `o-${id}`,
      display_name: 'Owner',
      email: 'o@example.com',
      contact_phone_or_line: null,
    },
    draftListingCount: 0,
    bio: 'Bio',
    primary_neighborhood: 'Ari',
    created_at: '2026-12-01T00:00:00Z',
    verification_link: null,
    verification_note: null,
    rejection_note: null,
    verified_at: null,
    teaching_categories: [],
    custom_categories: [],
  } as unknown as StudioApplication;
}

const ok = (applications: StudioApplication[]) => ({
  applications,
  error: null,
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

let container: HTMLDivElement;
let root: Root;
let client: ReturnType<typeof createQueryClient>;

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

function render() {
  root.render(
    createElement(
      QueryClientProvider,
      { client },
      createElement(MemoryRouter, null, createElement(AdminVerificationPage)),
    ),
  );
}

async function mount() {
  await act(async () => render());
  await flush();
}

function setAuth(patch: Record<string, unknown> = {}) {
  mocks.auth = {
    authLoading: false,
    user: { id: 'u1' },
    getUserId: () => 'u1',
    dbProfile: { is_admin: true },
    ...patch,
  };
}

const text = () => container.textContent ?? '';
const refreshButton = () =>
  container.querySelector<HTMLButtonElement>(
    '[aria-label="Refresh applications"]',
  )!;
const spinning = () =>
  refreshButton()
    ?.querySelector('svg')
    ?.getAttribute('class')
    ?.includes('animate-spin');
const click = async (el: Element | null | undefined) => {
  await act(async () => {
    el?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await flush();
};
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
const tab = (label: string) =>
  [...container.querySelectorAll('[role="tab"]')].find((b) =>
    b.textContent?.startsWith(label),
  );
const tabCounts = () =>
  [...container.querySelectorAll('[role="tab"]')].map(
    (b) => b.lastElementChild?.textContent,
  );

beforeEach(() => {
  vi.clearAllMocks();
  client = createQueryClient();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  setAuth();
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  client.clear();
});

describe('Host Verification queue', () => {
  it('stores nothing with another User’s session and stays loading', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    localStorage.setItem('sb-x-auth-token', '{"user":{"id":"u2"}}');
    mocks.listStudioApplications.mockResolvedValue(ok([app('a', 'pending')]));
    await mount();
    expect(mocks.listStudioApplications).toHaveBeenCalled();
    expect(
      client.getQueryData(['user', 'u1', 'admin', 'studioQueue']),
    ).toBeUndefined();
    expect(text()).toContain('Loading Studio applications');
    localStorage.clear();
    vi.unstubAllEnvs();
  });

  it('sends no request and shows the restricted screen to a non-admin', async () => {
    setAuth({ dbProfile: { is_admin: false } });
    await mount();
    expect(mocks.listStudioApplications).not.toHaveBeenCalled();
    expect(text()).not.toContain('Loading Studio applications');
    expect(refreshButton()).toBeNull();
  });

  it('loads the queue for an admin and hides unverified Studios', async () => {
    mocks.listStudioApplications.mockResolvedValue(
      ok([app('a', 'pending'), app('b', 'unverified')]),
    );
    await mount();
    expect(text()).toContain('Lotus a');
    expect(text()).not.toContain('Lotus b');
  });

  it('clears the queue when the User stops being a Platform Admin', async () => {
    mocks.listStudioApplications.mockResolvedValue(ok([app('a', 'pending')]));
    await mount();
    expect(text()).toContain('Lotus a');
    setAuth({ dbProfile: { is_admin: false } });
    await act(async () => render());
    await flush();
    expect(text()).not.toContain('Lotus a');
    expect(
      client.getQueryData(['user', 'u1', 'admin', 'studioQueue']),
    ).toBeUndefined();
  });

  it('moves an approved Studio to the Approved tab without a reload', async () => {
    mocks.listStudioApplications.mockResolvedValue(ok([app('a', 'pending')]));
    mocks.approveStudio.mockResolvedValue({
      studio: app('a', 'approved'),
      error: null,
      notification: { sent: true, mode: 'worker' },
    });
    await mount();
    await click(button('Approve'));
    expect(mocks.listStudioApplications).toHaveBeenCalledTimes(1);
    expect(text()).toContain('No pending studios');
    await click(tab('Approved'));
    expect(text()).toContain('Lotus a');
  });

  it('warns the Admin when the Host email fails after an approval', async () => {
    mocks.listStudioApplications.mockResolvedValue(ok([app('a', 'pending')]));
    mocks.approveStudio.mockResolvedValue({
      studio: app('a', 'approved'),
      error: null,
      notification: { sent: false, mode: 'dry-run', error: '502' },
    });
    await mount();
    await click(button('Approve'));
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Saved, but the email to the Host was not sent.',
    );
  });

  it('moves a rejected Studio to the Rejected tab without a reload', async () => {
    mocks.listStudioApplications.mockResolvedValue(ok([app('a', 'pending')]));
    mocks.rejectStudio.mockResolvedValue({
      studio: app('a', 'rejected'),
      error: null,
      notification: { sent: true, mode: 'worker' },
    });
    await mount();
    await click(button('Reject'));
    const note = container.querySelector('textarea')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(note),
        'value',
      )!.set!;
      set.call(note, 'Fix the bio');
      note.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button('Confirm Reject'));
    expect(mocks.rejectStudio).toHaveBeenCalledWith('a', 'Fix the bio');
    expect(mocks.listStudioApplications).toHaveBeenCalledTimes(1);
    await click(tab('Rejected'));
    expect(text()).toContain('Lotus a');
  });

  it('keeps an approval and shows a new Studio from a read cancelled by it', async () => {
    const first = deferred<ReturnType<typeof ok>>();
    mocks.listStudioApplications
      .mockResolvedValueOnce(ok([app('a', 'pending')]))
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(ok([app('a', 'approved'), app('c', 'pending')]));
    mocks.approveStudio.mockResolvedValue({
      studio: app('a', 'approved'),
      error: null,
      notification: { sent: true, mode: 'worker' },
    });
    await mount();
    await click(refreshButton());
    await click(button('Approve'));
    first.resolve(ok([app('a', 'pending')]));
    await flush();
    expect(mocks.listStudioApplications).toHaveBeenCalledTimes(3);
    expect(text()).toContain('Lotus c');
    await click(tab('Approved'));
    expect(text()).toContain('Lotus a');
  });

  it('keeps a rejection and shows a new Studio from a read cancelled by it', async () => {
    const first = deferred<ReturnType<typeof ok>>();
    mocks.listStudioApplications
      .mockResolvedValueOnce(ok([app('a', 'pending')]))
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(ok([app('a', 'rejected'), app('c', 'pending')]));
    mocks.rejectStudio.mockResolvedValue({
      studio: app('a', 'rejected'),
      error: null,
      notification: { sent: true, mode: 'worker' },
    });
    await mount();
    await click(refreshButton());
    await click(button('Reject'));
    const note = container.querySelector('textarea')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(note),
        'value',
      )!.set!;
      set.call(note, 'Fix the bio');
      note.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button('Confirm Reject'));
    first.resolve(ok([app('a', 'pending')]));
    await flush();
    expect(mocks.listStudioApplications).toHaveBeenCalledTimes(3);
    expect(text()).toContain('Lotus c');
    await click(tab('Rejected'));
    expect(text()).toContain('Lotus a');
  });

  it('spins and disables Refresh while loading and keeps the list', async () => {
    const second = deferred<ReturnType<typeof ok>>();
    mocks.listStudioApplications
      .mockResolvedValueOnce(ok([app('a', 'pending')]))
      .mockReturnValueOnce(second.promise);
    await mount();
    expect(spinning()).toBe(false);
    await click(refreshButton());
    expect(spinning()).toBe(true);
    expect(refreshButton().disabled).toBe(true);
    expect(text()).toContain('Lotus a');
    second.resolve(ok([app('a', 'pending'), app('c', 'pending')]));
    await flush();
    expect(spinning()).toBe(false);
    expect(text()).toContain('Lotus c');
  });

  it('shows a failed refresh above the list and hides it during the next load', async () => {
    const third = deferred<ReturnType<typeof ok>>();
    mocks.listStudioApplications
      .mockResolvedValueOnce(ok([app('a', 'pending')]))
      .mockResolvedValueOnce({ applications: [], error: 'Network down' })
      .mockReturnValueOnce(third.promise);
    await mount();
    await click(refreshButton());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load Studio applications. Please try again.',
    );
    expect(text()).not.toContain('Network down');
    expect(text()).toContain('Lotus a');
    await click(refreshButton());
    expect(container.querySelector('[role="alert"]')).toBeNull();
    third.resolve(ok([app('a', 'pending')]));
    await flush();
  });

  it.each(['en', 'th'] as const)(
    'does not say the queue is empty when the first load failed (%s) (#681)',
    async (language) => {
      mocks.listStudioApplications
        .mockResolvedValueOnce({ applications: [], error: 'Network down' })
        .mockResolvedValueOnce(ok([]));
      await act(async () => void (await changeAppLanguage(language)));
      try {
        await mount();
        const t = i18n.getFixedT(language);
        const emptyTitle = t('admin:empty.pendingTitle');
        const alert = container.querySelector('[role="alert"]');
        expect(alert).not.toBeNull();
        expect(text()).not.toContain(emptyTitle);
        expect(tabCounts()).toEqual(['–', '–', '–']);
        await click(button(t('common:retry')));
        expect(mocks.listStudioApplications).toHaveBeenCalledTimes(2);
        expect(container.querySelector('[role="alert"]')).toBeNull();
        expect(text()).toContain(emptyTitle);
        expect(tabCounts()).toEqual(['0', '0', '0']);
      } finally {
        await act(async () => void (await changeAppLanguage('en')));
      }
    },
  );
});
