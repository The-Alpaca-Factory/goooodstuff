// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioRow } from '../../src/lib/supabase';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const service = vi.hoisted(() => ({ fetchMyStudio: vi.fn() }));
vi.mock('../../src/services/studioService', () => service);

import {
  useMyStudio,
  type UseMyStudioOptions,
  type UseMyStudioResult,
} from '../../src/store/useMyStudio';

const studio = { id: 's1', name: 'Fetched' } as unknown as StudioRow;
const cached = { id: 's1', name: 'Cached' } as unknown as StudioRow;

function makeAuth(patch: Partial<AuthFakeValue> = {}): AuthFakeValue {
  return {
    authLoading: false,
    user: { id: 'u1' },
    dbStudio: null,
    ...patch,
  } as unknown as AuthFakeValue;
}

let root: Root;
let container: HTMLDivElement;
let result: UseMyStudioResult;

function Probe({ options }: { options?: UseMyStudioOptions }) {
  result = useMyStudio(options);
  return null;
}

async function mount(auth: AuthFakeValue, options?: UseMyStudioOptions) {
  await act(async () => {
    root.render(
      createElement(
        AuthFake,
        { value: auth },
        createElement(Probe, { options }),
      ),
    );
  });
}

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
  service.fetchMyStudio.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
});

describe('useMyStudio', () => {
  it('waits for auth before fetching', async () => {
    await mount(makeAuth({ authLoading: true }));
    expect(service.fetchMyStudio).not.toHaveBeenCalled();
    expect(result.loading).toBe(true);
  });

  it('starts from the cached Studio and loads the fetched one', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio, error: null });
    await mount(makeAuth({ dbStudio: cached }));
    expect(result.studio).toBe(studio);
    expect(result.loading).toBe(false);
    expect(result.error).toBeNull();
  });

  it('clears the Studio without fetching when signed out', async () => {
    await mount(makeAuth({ user: null, dbStudio: cached }));
    expect(service.fetchMyStudio).not.toHaveBeenCalled();
    expect(result.studio).toBeNull();
    expect(result.loading).toBe(false);
  });

  it('keeps the cached Studio and reports the error on failure', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount(makeAuth({ dbStudio: cached }));
    expect(result.studio).toBe(cached);
    expect(result.error).toBe('boom');
    expect(result.loading).toBe(false);
  });

  it('reports a missing Studio as null with no error', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio: null, error: null });
    await mount(makeAuth());
    expect(result.studio).toBeNull();
    expect(result.error).toBeNull();
  });

  it('fetches again on reload and clears the previous error', async () => {
    service.fetchMyStudio.mockResolvedValueOnce({
      studio: null,
      error: 'boom',
    });
    const auth = makeAuth();
    await mount(auth);
    service.fetchMyStudio.mockResolvedValueOnce({ studio, error: null });
    await act(async () => result.reload());
    expect(service.fetchMyStudio).toHaveBeenCalledTimes(2);
    expect(result.error).toBeNull();
    expect(result.studio).toBe(studio);
  });

  it('does not fetch when disabled', async () => {
    await mount(makeAuth(), { enabled: false });
    expect(service.fetchMyStudio).not.toHaveBeenCalled();
  });

  it('calls onLoaded only for a successful fetch', async () => {
    const onLoaded = vi.fn();
    service.fetchMyStudio.mockResolvedValueOnce({
      studio: null,
      error: 'boom',
    });
    await mount(makeAuth(), { onLoaded });
    expect(onLoaded).not.toHaveBeenCalled();
    service.fetchMyStudio.mockResolvedValueOnce({ studio, error: null });
    await act(async () => result.reload());
    expect(onLoaded).toHaveBeenCalledWith(studio);
  });

  it('ignores a fetch that resolves after unmount-triggered cancel', async () => {
    let resolve!: (v: unknown) => void;
    service.fetchMyStudio.mockReturnValue(new Promise((r) => (resolve = r)));
    const auth = makeAuth();
    await mount(auth);
    await mount(makeAuth({ user: null }));
    await act(async () => resolve({ studio, error: null }));
    expect(result.studio).toBeNull();
  });

  it('refetches when refetchKey changes', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio, error: null });
    const auth = makeAuth();
    await mount(auth, { refetchKey: 1 });
    await mount(auth, { refetchKey: 2 });
    expect(service.fetchMyStudio).toHaveBeenCalledTimes(2);
  });
});
