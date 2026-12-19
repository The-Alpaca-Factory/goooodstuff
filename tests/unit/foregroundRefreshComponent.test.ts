// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ForegroundRefresh } from '../../src/components/ForegroundRefresh';
import { queryKeys } from '../../src/lib/queryKeys';
import { AuthFake } from './fakes/authFake';
import type { AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const auth = {
  authLoading: false,
  session: null,
  user: { id: 'u1' },
  dbProfile: null,
  dbStudio: null,
} as unknown as AuthFakeValue;

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
}

async function mountAndReturn(standalone: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: standalone && query.includes('standalone'),
      }) as MediaQueryList,
  );
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          AuthFake,
          { value: auth },
          createElement(ForegroundRefresh),
        ),
      ),
    );
  });
  vi.setSystemTime(Date.now() + 31_000);
  setVisibility('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  await act(async () => {
    root.unmount();
  });
  return invalidate;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ForegroundRefresh', () => {
  it('invalidates Bookings and the Guest List when the standalone app returns', async () => {
    vi.useFakeTimers();
    const invalidate = await mountAndReturn(true);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: queryKeys.userBookings('u1'),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: queryKeys.hostGuestScope('u1'),
    });
  });

  it('does nothing in a normal browser tab', async () => {
    vi.useFakeTimers();
    const invalidate = await mountAndReturn(false);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
