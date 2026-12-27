// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSessionFull } from '../../src/components/host/useSessionFull';
import type { Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  setSessionMarkedFull: vi.fn(),
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({ showToast: mocks.showToast }),
}));
vi.mock('../../src/services/hostListingsService', () => ({
  setSessionMarkedFull: mocks.setSessionMarkedFull,
}));

const session = (over: Partial<Session> = {}) =>
  ({ id: 's1', status: 'open', hostMarkedFull: false, ...over }) as Session;

const applySessionUpdate = vi.fn(async () => undefined);
const reload = vi.fn(async () => undefined);
let api: ReturnType<typeof useSessionFull>;

function Harness() {
  api = useSessionFull({ listingSlug: 'pottery', applySessionUpdate, reload });
  return null;
}

beforeEach(async () => {
  vi.clearAllMocks();
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Harness)));
});

describe('useSessionFull', () => {
  it.each([
    [
      'marks a Session',
      session(),
      session({ status: 'full', hostMarkedFull: true }),
      true,
      'Session marked Full',
    ],
    [
      'reopens a Session',
      session({ status: 'full', hostMarkedFull: true }),
      session(),
      false,
      'Session reopened',
    ],
    [
      'says a sold-out Session stays Full after Reopen',
      session({ status: 'full', hostMarkedFull: true }),
      session({ status: 'full' }),
      false,
      'Reopened · still Full until Seats are released',
    ],
  ])('%s', async (_name, before, after, markedFull, message) => {
    mocks.setSessionMarkedFull.mockResolvedValue({
      session: after,
      error: null,
    });
    await act(async () => api.toggle(before));
    expect(mocks.setSessionMarkedFull).toHaveBeenCalledWith('s1', markedFull);
    expect(applySessionUpdate).toHaveBeenCalledWith(after);
    expect(mocks.showToast).toHaveBeenCalledWith(message);
    expect(reload).toHaveBeenCalled();
  });

  it('shows the error, keeps the Session and reads again', async () => {
    mocks.setSessionMarkedFull.mockResolvedValue({
      session: null,
      error: 'A Cancelled Session cannot be marked Full or reopened',
    });
    await act(async () => api.toggle(session()));
    expect(mocks.showToast).toHaveBeenCalledWith(
      'A Cancelled Session cannot be marked Full or reopened',
    );
    expect(applySessionUpdate).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalled();
    expect(api.busyIds.size).toBe(0);
  });

  it('sends one request for a double tap, and is busy until it answers', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mocks.setSessionMarkedFull.mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    act(() => {
      void api.toggle(session());
      void api.toggle(session());
    });
    expect(mocks.setSessionMarkedFull).toHaveBeenCalledTimes(1);
    expect(api.busyIds.has('s1')).toBe(true);
    await act(async () => answer({ session: session(), error: null }));
    expect(api.busyIds.size).toBe(0);
  });
});
