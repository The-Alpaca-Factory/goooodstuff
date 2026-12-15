// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioRow } from '../../src/lib/supabase';
import { createQueryClient } from '../../src/lib/queryClient';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const service = vi.hoisted(() => ({ fetchMyStudio: vi.fn() }));
vi.mock('../../src/services/studioService', () => service);

import {
  useMyStudio,
  type UseMyStudioResult,
} from '../../src/store/useMyStudio';

const studio = { id: 's1', name: 'Fetched' } as unknown as StudioRow;
const cached = {
  id: 's1',
  owner_id: 'u1',
  name: 'Cached',
} as unknown as StudioRow;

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
let client: QueryClient;
let result: UseMyStudioResult;

function Probe() {
  result = useMyStudio();
  return null;
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(auth: AuthFakeValue) {
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(AuthFake, { value: auth }, createElement(Probe)),
      ),
    );
  });
  await settle();
}

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
  client = createQueryClient();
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
    expect(result.formStudio).toBe(studio);
    expect(result.loading).toBe(false);
    expect(result.error).toBeNull();
  });

  it('does not fetch when signed out, even with a Studio of the auth provider', async () => {
    await mount(makeAuth({ user: null, dbStudio: cached }));
    expect(service.fetchMyStudio).not.toHaveBeenCalled();
    expect(result.formStudio).toBeUndefined();
    expect(result.loading).toBe(false);
  });

  it('keeps the cached Studio and reports the error on failure', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount(makeAuth({ dbStudio: cached }));
    expect(result.studio).toBe(cached);
    expect(result.formStudio).toBe(cached);
    expect(result.error).toBe('boom');
    expect(result.loading).toBe(false);
  });

  it('ignores a Studio that comes back together with an error', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio, error: 'boom' });
    await mount(makeAuth({ dbStudio: cached }));
    expect(result.studio).toBe(cached);
    expect(result.error).toBe('boom');
  });

  it('reports a missing Studio as null with no error', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio: null, error: null });
    await mount(makeAuth());
    expect(result.studio).toBeNull();
    expect(result.formStudio).toBeNull();
    expect(result.error).toBeNull();
  });

  it('shows the cached read at once but is fresh only after a new read', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio, error: null });
    await mount(makeAuth());
    act(() => root.unmount());
    root = createRoot(container);
    let finish!: (v: unknown) => void;
    service.fetchMyStudio.mockReturnValue(new Promise((r) => (finish = r)));
    await mount(makeAuth());
    expect(result.studio).toBe(studio);
    expect(result.loading).toBe(true);
    expect(result.formStudio).toBeUndefined();
    await act(async () => finish({ studio: cached, error: null }));
    await settle();
    expect(result.loading).toBe(false);
    expect(result.formStudio).toEqual(cached);
  });

  it('ignores a read that resolves after the User signed out', async () => {
    let finish!: (v: unknown) => void;
    service.fetchMyStudio.mockReturnValue(new Promise((r) => (finish = r)));
    await mount(makeAuth());
    await mount(makeAuth({ user: null }));
    await act(async () => finish({ studio, error: null }));
    await settle();
    expect(result.studio).toBeNull();
  });

  it('shows loading, not "no Studio", while a read runs after a failed first read', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount(makeAuth());
    expect(result.loading).toBe(false);
    expect(result.error).toBe('boom');
    let finish!: (v: unknown) => void;
    service.fetchMyStudio.mockReturnValue(new Promise((r) => (finish = r)));
    await act(async () => void client.invalidateQueries());
    await settle();
    expect(result.loading).toBe(true);
    await act(async () => finish({ studio, error: null }));
    await settle();
    expect(result.loading).toBe(false);
    expect(result.formStudio).toEqual(studio);
  });

  it('clears an old error when a new read succeeds', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    await mount(makeAuth());
    expect(result.error).toBe('boom');
    service.fetchMyStudio.mockResolvedValue({ studio, error: null });
    await act(async () => void client.invalidateQueries());
    await settle();
    expect(result.error).toBeNull();
    expect(result.formStudio).toEqual(studio);
  });

  it('does not count a cache write as the first read', async () => {
    let finish!: (v: unknown) => void;
    service.fetchMyStudio.mockReturnValue(new Promise((r) => (finish = r)));
    await mount(makeAuth({ dbStudio: cached }));
    await act(async () => {
      client.setQueryData(['user', 'u1', 'host', 'studio'], { studio: cached });
    });
    await settle();
    expect(result.loading).toBe(true);
    expect(result.formStudio).toBeUndefined();
    await act(async () => finish({ studio, error: null }));
    await settle();
    expect(result.formStudio).toEqual(studio);
  });

  it('never uses the Studio of another User from the auth provider', async () => {
    service.fetchMyStudio.mockResolvedValue({ studio: null, error: 'boom' });
    const other = { ...cached, owner_id: 'u-other' } as StudioRow;
    await mount(makeAuth({ dbStudio: other }));
    expect(result.studio).toBeNull();
    expect(result.formStudio).toBeNull();
  });
});
