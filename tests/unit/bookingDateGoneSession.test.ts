// @vitest-environment jsdom
// A date step link to a Session that is gone chooses no other one (#817).
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { queryClient } from '../../src/lib/queryClient';
import { changeAppLanguage } from '../../src/i18n/i18n';
import type { Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ fetchListing: vi.fn() }));

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ showToast: vi.fn() }),
}));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchPublishedListingBySlug: mocks.fetchListing,
}));

import BookingDatePage from '../../src/pages/BookingDatePage';

const MESSAGE = 'That session is no longer available. Pick another date.';

const session = (id: string, startTime: string): Session => ({
  id,
  listingId: 'l1',
  startsAt: `2099-01-01T${startTime}:00+07:00`,
  endsAt: '2099-01-01T23:00:00+07:00',
  dateIso: '2099-01-01',
  startTime,
  endTime: '23:00',
  capacity: 4,
  bookedSeats: 0,
  remainingSeats: 4,
  status: 'open',
});

const listing = (sessions: Session[]) =>
  makeWorkshop({
    slug: 'pottery',
    sessions,
    slots: sessions.length
      ? { '2099-01-01': sessions.map((s) => s.startTime) }
      : {},
    defaultDate: '2099-01-01',
    defaultTime: '10:00',
  });

let container: HTMLDivElement;
let root: Root;

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

async function open(query: string, userId: string | null = 'u1') {
  const auth = {
    authLoading: false,
    user: userId ? { id: userId } : null,
  } as unknown as AuthFakeValue;
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(
          AuthFake,
          { value: auth },
          createElement(
            MemoryRouter,
            { initialEntries: [`/listings/pottery/book${query}`] },
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/listings/:slug/book',
                element: createElement(BookingDatePage),
              }),
            ),
          ),
        ),
      ),
    ),
  );
  await flush();
}

const text = () => container.textContent ?? '';
const button = (label: string) =>
  [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(label),
  );
const tap = async (element: Element | null | undefined) => {
  await act(async () => (element as HTMLElement).click());
  await flush();
};
const pressedTimes = () =>
  [...container.querySelectorAll('button[aria-pressed="true"]')].map(
    (b) => b.textContent,
  );
const firstDay = () =>
  container.querySelector('button[aria-label*="available session"]');

beforeEach(() => {
  queryClient.clear();
  mocks.fetchListing.mockReset();
  mocks.fetchListing.mockResolvedValue({
    listing: listing([session('s1', '10:00'), session('s2', '14:00')]),
    error: null,
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await changeAppLanguage('en');
});

describe('A date step link to a Session that is gone', () => {
  it('reads the Session that the link names', async () => {
    await open('?sessionId=s2');
    expect(mocks.fetchListing.mock.calls[0][3]).toBe('s2');
    expect(text()).not.toContain(MESSAGE);
    expect(pressedTimes().join()).toContain('14:00');
  });

  it('says so and chooses nothing until the Guest taps a Session', async () => {
    await open('?sessionId=gone');
    expect(text()).toContain(MESSAGE);
    expect(pressedTimes()).toEqual([]);
    expect(button('CONTINUE')?.disabled).toBe(true);

    await tap(firstDay());
    expect(text()).toContain(MESSAGE);
    expect(text()).toContain('14:00');
    expect(button('CONTINUE')?.disabled).toBe(true);

    await tap(button('14:00'));
    expect(text()).not.toContain(MESSAGE);
    expect(button('CONTINUE')?.disabled).toBe(false);
  });

  it('does not let a signed-out Guest continue without a Session', async () => {
    await open('?sessionId=gone', null);
    expect(button('SIGN IN TO CONTINUE')).toBeUndefined();
    expect(button('CONTINUE')?.disabled).toBe(true);
  });

  it('shows with the no upcoming dates state', async () => {
    mocks.fetchListing.mockResolvedValue({
      listing: listing([]),
      error: null,
    });
    await open('?sessionId=gone');
    expect(text()).toContain(MESSAGE);
    expect(text()).toContain('No upcoming dates');
  });

  it('says it in Thai', async () => {
    await changeAppLanguage('th');
    await open('?sessionId=gone');
    expect(text()).toContain('รอบนี้จองไม่ได้แล้ว กรุณาเลือกวันอื่น');
  });

  it('shows the error state, not the message, after a failed read', async () => {
    mocks.fetchListing.mockResolvedValue({ listing: null, error: 'down' });
    await open('?sessionId=gone');
    expect(text()).not.toContain(MESSAGE);
    expect(button('Try again')).toBeDefined();
  });

  it('says nothing for a link with no Session ID', async () => {
    await open('');
    expect(text()).not.toContain(MESSAGE);
    expect(pressedTimes().join()).toContain('10:00');
  });
});
