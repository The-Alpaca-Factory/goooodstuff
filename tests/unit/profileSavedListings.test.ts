// @vitest-environment jsdom
// My Profile says that Saved Listings load or failed, and not that there are none (#625).
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { STORAGE_KEY } from '../../src/store/persistedState';
import { ToastProvider } from '../../src/store/ToastContext';
import { changeAppLanguage } from '../../src/i18n/i18n';
import ProfilePage from '../../src/pages/ProfilePage';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ fetchBySlugs: vi.fn() }));

vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchListingsBySlugs: mocks.fetchBySlugs,
}));

const visitor = {
  authLoading: false,
  forcedSignOutCount: 0,
  offlineUserId: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
  profileStatus: 'ready',
} as unknown as AuthFakeValue;

const clay = makeWorkshop();
const loaded = { listings: [clay], error: null };

let container: HTMLDivElement;
let root: Root;

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

async function mount(savedSlugs: string[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ savedSlugs }));
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthFake,
          { value: visitor },
          createElement(
            ToastProvider,
            null,
            createElement(
              QueryClientProvider,
              { client: createQueryClient() },
              createElement(AppStoreProvider, null, createElement(ProfilePage)),
            ),
          ),
        ),
      ),
    ),
  );
  await flush();
}

const section = () =>
  container.querySelector('section[aria-label="Saved Activities"]') ??
  container.querySelector('section[aria-label="กิจกรรมที่บันทึกไว้"]');
const text = () => section()?.textContent ?? '';
const savedCount = () =>
  [...container.querySelectorAll('p')].find((p) => p.textContent === 'Saved')
    ?.previousElementSibling?.textContent;
const EMPTY = 'No saved activities yet';

beforeEach(() => {
  window.localStorage.clear();
  mocks.fetchBySlugs.mockReset().mockResolvedValue(loaded);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await changeAppLanguage('en');
});

describe('Saved Listings on My Profile', () => {
  it('show a loading state, not the empty message, while they load', async () => {
    mocks.fetchBySlugs.mockReturnValue(new Promise(() => {}));
    await mount([clay.slug]);
    expect(section()?.querySelector('[role="status"]')).not.toBeNull();
    expect(text()).not.toContain(EMPTY);
    expect(savedCount()).toBe('–');
  });

  it.each([
    ['en', 'Could not load your saved activities.', 'Retry', EMPTY],
    ['th', 'โหลดกิจกรรมที่บันทึกไว้ไม่สำเร็จ', 'ลองอีกครั้ง', 'ยังไม่มีกิจกรรม'],
  ] as const)(
    'show an error with a retry after a failed load (%s)',
    async (language, message, retry, empty) => {
      await changeAppLanguage(language);
      mocks.fetchBySlugs.mockResolvedValueOnce({
        listings: [],
        error: 'down',
      });
      await mount([clay.slug]);
      expect(section()?.querySelector('[role="alert"]')?.textContent).toContain(
        message,
      );
      expect(text()).not.toContain(empty);
      const button = [...section()!.querySelectorAll('button')].find(
        (b) => b.textContent === retry,
      );
      await act(async () => button!.click());
      await flush();
      expect(text()).toContain(clay.title);
    },
  );

  it('show the empty message only when there are none', async () => {
    await mount([]);
    expect(text()).toContain(EMPTY);
    expect(savedCount()).toBe('0');
    expect(mocks.fetchBySlugs).not.toHaveBeenCalled();
  });

  it('show the loaded Listings', async () => {
    await mount([clay.slug]);
    expect(text()).toContain(clay.title);
    expect(text()).not.toContain(EMPTY);
    expect(savedCount()).toBe('1');
  });
});
