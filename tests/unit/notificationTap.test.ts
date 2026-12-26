// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';
import type { NotificationItem } from '../../src/utils/notificationText';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  fetchMyNotifications: vi.fn(),
  fetchUnreadNotificationCount: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ showToast: mocks.showToast }),
  useProfileSlice: () => ({ analyticsConsent: null }),
}));
vi.mock('../../src/store/auth', () => {
  const value = { authLoading: false, user: { id: 'u1' } };
  return { useAuthSession: () => value };
});
vi.mock('../../src/services/notificationsService', () => ({
  fetchMyNotifications: mocks.fetchMyNotifications,
  fetchUnreadNotificationCount: mocks.fetchUnreadNotificationCount,
  markNotificationRead: mocks.markNotificationRead,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
}));

import { NOT_OWNER_ERROR } from '../../src/services/serviceHelpers';
import NotificationsPage from '../../src/pages/NotificationsPage';

const item = (over: Partial<NotificationItem>): NotificationItem => ({
  id: 'n1',
  event: 'booking_approved',
  createdAt: '2026-12-19T10:00:00Z',
  readAt: null,
  listingTitle: 'Pottery',
  sessionStartsAt: null,
  studioName: null,
  hasBookingLink: true,
  hasStudioLink: false,
  bookingId: 'b1',
  studioId: null,
  listingSlug: 'pottery',
  sessionId: 's1',
  ...over,
});

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function settle() {
  for (let i = 0; i < 4; i++) {
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  }
}

async function mount(items: NotificationItem[]) {
  mocks.fetchMyNotifications.mockResolvedValue({
    notifications: items,
    error: null,
  });
  mocks.fetchUnreadNotificationCount.mockResolvedValue({
    count: items.filter((i) => i.readAt === null).length,
    error: null,
  });
  client = createQueryClient();
  // The bell owns the count query on other screens; seed it as it would be there
  client.setQueryData(
    queryKeys.userUnreadNotificationCount('u1'),
    items.filter((i) => i.readAt === null).length,
  );
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          MemoryRouter,
          { initialEntries: ['/notifications'] },
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: '/notifications',
              element: createElement(NotificationsPage),
            }),
            createElement(Route, {
              path: '/booking/:id/ticket',
              element: createElement('p', null, 'TICKET SCREEN'),
            }),
          ),
        ),
      ),
    );
  });
  await settle();
}

const unreadRows = () => container.querySelectorAll('[data-unread="true"]');

async function click(el: Element) {
  await act(async () => {
    (el as HTMLElement).click();
  });
  await settle();
}

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('Notification tap', () => {
  it('marks read at once and restores the item, count and a toast when the RPC fails', async () => {
    mocks.markNotificationRead.mockResolvedValue({ error: 'boom' });
    // The refetch after a failure must still report the item as unread
    // No link, so the page stays on the list and shows the restored item
    await mount([item({ bookingId: null })]);
    expect(unreadRows()).toHaveLength(1);

    await click(container.querySelector('[data-unread] button')!);

    expect(mocks.markNotificationRead).toHaveBeenCalledWith('u1', 'n1');
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Could not mark the notification as read. Please try again.',
    );
    expect(unreadRows()).toHaveLength(1);
    expect(
      client.getQueryData(queryKeys.userUnreadNotificationCount('u1')),
    ).toBe(1);
  });

  it('drops the unread state and count before the RPC answers', async () => {
    let resolve: (v: { error: null }) => void = () => {};
    mocks.markNotificationRead.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    await mount([item({})]);
    await click(container.querySelector('[data-unread] button')!);

    expect(unreadRows()).toHaveLength(0);
    expect(
      client.getQueryData(queryKeys.userUnreadNotificationCount('u1')),
    ).toBe(0);
    await act(async () => resolve({ error: null }));
  });

  it('says nothing when the read is refused for another User', async () => {
    mocks.markNotificationRead.mockResolvedValue({ error: NOT_OWNER_ERROR });
    await mount([item({ bookingId: null })]);

    await click(container.querySelector('[data-unread] button')!);

    expect(mocks.showToast).not.toHaveBeenCalledWith(
      'Could not mark the notification as read. Please try again.',
    );
  });

  it('marks read and shows the unavailable message when the link is gone', async () => {
    mocks.markNotificationRead.mockResolvedValue({ error: null });
    await mount([item({ bookingId: null, hasBookingLink: false })]);

    await click(container.querySelector('[data-unread] button')!);

    expect(mocks.markNotificationRead).toHaveBeenCalledWith('u1', 'n1');
    expect(mocks.showToast).toHaveBeenCalledWith(
      'This item is no longer available.',
    );
    expect(container.textContent).not.toContain('TICKET SCREEN');
  });

  it('opens the Ticket when the Booking exists', async () => {
    mocks.markNotificationRead.mockResolvedValue({ error: null });
    await mount([item({})]);
    await click(container.querySelector('[data-unread] button')!);
    expect(container.textContent).toContain('TICKET SCREEN');
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it('restores everything when Mark all as read fails', async () => {
    mocks.markAllNotificationsRead.mockResolvedValue({ error: 'boom' });
    await mount([item({}), item({ id: 'n2' })]);
    const markAll = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark all as read'),
    )!;
    await click(markAll);
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Could not mark all notifications as read. Please try again.',
    );
    expect(unreadRows()).toHaveLength(2);
  });

  it('sets the count to 0 at once, even when more than the listed rows are unread', async () => {
    let resolve: (v: { error: null }) => void = () => {};
    mocks.markAllNotificationsRead.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    await mount([item({}), item({ id: 'n2' })]);
    client.setQueryData(queryKeys.userUnreadNotificationCount('u1'), 60);
    const markAll = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark all as read'),
    )!;
    await click(markAll);
    expect(
      client.getQueryData(queryKeys.userUnreadNotificationCount('u1')),
    ).toBe(0);
    await act(async () => resolve({ error: null }));
  });
});
