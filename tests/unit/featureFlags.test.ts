// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFeatureFlags } from '../../shared/lib/featureFlags';
import { queryKeys } from '../../src/lib/queryKeys';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

const fetchFeatureFlags = vi.fn();
vi.mock('../../src/services/featureFlagsService', () => ({
  fetchFeatureFlags: () => fetchFeatureFlags(),
}));

const { useFeatureFlag } = await import('../../src/hooks/useFeatureFlag');

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function authAs(userId: string | null): AuthFakeValue {
  return {
    authLoading: false,
    session: null,
    user: userId ? { id: userId } : null,
    dbProfile: null,
    dbStudio: null,
  } as unknown as AuthFakeValue;
}

function Probe({ seen }: { seen: boolean[] }) {
  seen.push(useFeatureFlag('ai-schedule-import'));
  return null;
}

async function mount(
  client: QueryClient,
  auth: AuthFakeValue,
  seen: boolean[],
) {
  const container = document.createElement('div');
  const root = createRoot(container);
  const render = async (value: AuthFakeValue) =>
    act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(AuthFake, { value }, createElement(Probe, { seen })),
        ),
      );
    });
  await render(auth);
  return { render, unmount: () => act(async () => root.unmount()) };
}

// TanStack Query settles over several zero-delay timers, so let a few run inside act
const flush = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });

afterEach(() => {
  fetchFeatureFlags.mockReset();
});

describe('readFeatureFlags', () => {
  it('keeps only registered keys and treats anything but true as off', () => {
    expect(
      readFeatureFlags({ 'ai-schedule-import': 'true', 'internal-only': true }),
    ).toEqual({
      'ai-schedule-import': false,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
    expect(readFeatureFlags({ 'ai-schedule-import': true })).toEqual({
      'ai-schedule-import': true,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
    expect(readFeatureFlags(null)).toEqual({
      'ai-schedule-import': false,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
  });
});

describe('queryKeys.featureFlags', () => {
  it('scopes a signed-in user under the user prefix and shares one anonymous key', () => {
    expect(queryKeys.featureFlags('u1')).toEqual([
      'user',
      'u1',
      'featureFlags',
    ]);
    expect(queryKeys.featureFlags(null)).toEqual(['featureFlags', 'anonymous']);
  });
});

describe('useFeatureFlag', () => {
  it('is off while loading, then follows the Worker', async () => {
    let resolve: (value: unknown) => void = () => {};
    fetchFeatureFlags.mockReturnValue(new Promise((r) => (resolve = r)));
    const seen: boolean[] = [];
    const client = new QueryClient();
    const view = await mount(client, authAs(null), seen);
    expect(seen.at(-1)).toBe(false);
    resolve({ 'ai-schedule-import': true });
    await flush();
    expect(seen.at(-1)).toBe(true);
    await view.unmount();
  });

  it('is off when the request fails', async () => {
    fetchFeatureFlags.mockRejectedValue(new Error('offline'));
    const seen: boolean[] = [];
    const view = await mount(new QueryClient(), authAs('u1'), seen);
    await flush();
    expect(seen.at(-1)).toBe(false);
    await view.unmount();
  });

  it('switches to the signed-in user and back to the anonymous answer on sign-out', async () => {
    fetchFeatureFlags.mockResolvedValue({ 'ai-schedule-import': false });
    const seen: boolean[] = [];
    const view = await mount(new QueryClient(), authAs(null), seen);
    await flush();
    expect(fetchFeatureFlags).toHaveBeenCalledTimes(1);

    fetchFeatureFlags.mockResolvedValue({ 'ai-schedule-import': true });
    await view.render(authAs('u1'));
    await flush();
    expect(fetchFeatureFlags).toHaveBeenCalledTimes(2);
    expect(seen.at(-1)).toBe(true);

    await view.render(authAs(null));
    await flush();
    expect(seen.at(-1)).toBe(false);
    await view.unmount();
  });

  it('does not fetch while auth is still loading', async () => {
    fetchFeatureFlags.mockResolvedValue({ 'ai-schedule-import': true });
    const seen: boolean[] = [];
    const loading = { ...authAs(null), authLoading: true } as AuthFakeValue;
    const view = await mount(new QueryClient(), loading, seen);
    expect(fetchFeatureFlags).not.toHaveBeenCalled();
    expect(seen.at(-1)).toBe(false);
    await view.unmount();
  });
});
