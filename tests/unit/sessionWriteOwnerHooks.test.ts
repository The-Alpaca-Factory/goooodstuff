// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  user: { id: 'u1' },
  fetchUnreadNotificationCount: vi.fn(),
  markNotificationRead: vi.fn(async () => ({ error: null })),
  markAllNotificationsRead: vi.fn(async () => ({ error: null })),
  deleteEmptyUser: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({ authLoading: false, user: mocks.user }),
}));
vi.mock('../../src/store/appStore', () => ({
  useAppActions: () => ({ signOut: mocks.signOut }),
}));
vi.mock('../../src/checkout/checkout', () => ({ holdCheckout: vi.fn() }));
vi.mock('../../src/services/notificationsService', () => ({
  fetchUnreadNotificationCount: mocks.fetchUnreadNotificationCount,
  markNotificationRead: mocks.markNotificationRead,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
}));
vi.mock('../../src/services/deleteEmptyUserService', () => ({
  deleteEmptyUser: mocks.deleteEmptyUser,
}));

const { useMarkNotificationsRead, useUnreadNotificationCount } =
  await import('../../src/hooks/useNotifications');
const { useExistingAccount } =
  await import('../../src/hooks/useExistingAccount');

async function renderHook<T>(hook: () => T) {
  const current = {} as { value: T; render: () => void };
  const Probe = () => {
    current.value = hook();
    return null;
  };
  const root = createRoot(document.createElement('div'));
  const client = createQueryClient();
  const tree = () =>
    createElement(
      QueryClientProvider,
      { client },
      createElement(MemoryRouter, null, createElement(Probe)),
    );
  current.render = () => root.render(tree());
  await act(async () => current.render());
  return current;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('the User who pressed the button (#788)', () => {
  it.each([
    [
      'one notification',
      (h: ReturnType<typeof useMarkNotificationsRead>) =>
        h.markOne.mutate('n1'),
      mocks.markNotificationRead,
      ['u1', 'n1'],
    ],
    [
      'all notifications',
      (h: ReturnType<typeof useMarkNotificationsRead>) => h.markAll.mutate(),
      mocks.markAllNotificationsRead,
      ['u1'],
    ],
  ])(
    'owns the read of %s when the User changes before the request',
    async (_name, press, write, args) => {
      mocks.user = { id: 'u1' };
      const hook = await renderHook(() => useMarkNotificationsRead(vi.fn()));
      await act(async () => {
        press(hook.value);
        mocks.user = { id: 'u2' };
        hook.render();
        await flush();
      });
      expect(write).toHaveBeenCalledWith(...args);
    },
  );

  it('stores nothing from a read with another User’s session', async () => {
    mocks.user = { id: 'u1' };
    mocks.fetchUnreadNotificationCount.mockResolvedValueOnce({
      count: 2,
      error: null,
    });
    const hook = await renderHook(() => useUnreadNotificationCount());
    await act(flush);
    expect(hook.value.data).toBe(2);

    mocks.fetchUnreadNotificationCount.mockResolvedValue({
      count: 9,
      error: null,
      notOwner: true,
    });
    await act(async () => {
      await hook.value.refetch();
      await flush();
    });
    expect(mocks.fetchUnreadNotificationCount).toHaveBeenLastCalledWith('u1');
    expect(hook.value.data).toBe(2);
    expect(hook.value.isError).toBe(false);
    expect(hook.value.fetchStatus).toBe('idle');
  });

  it('removes no User and shows no error when the session is another User’s', async () => {
    mocks.user = { id: 'u1' };
    mocks.deleteEmptyUser.mockResolvedValue({ error: 'not_owner' });
    const hold = vi.fn();
    const hook = await renderHook(() => useExistingAccount(null, hold));
    await act(async () => {
      hook.value.start();
      await flush();
    });
    expect(mocks.deleteEmptyUser).toHaveBeenCalledWith('u1');
    expect(hook.value).toMatchObject({ pending: false, error: null });
    expect(hold).toHaveBeenLastCalledWith(false);
    expect(mocks.signOut).not.toHaveBeenCalled();
  });
});
