// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const userChanged = vi.fn(async () => undefined);
const resync = vi.fn(async () => undefined);
vi.mock('../../src/pwa/pushClient', () => ({
  pushClient: { userChanged, resync },
  clearAppBadge: vi.fn(),
}));

vi.mock('../../src/lib/storedAuthUser', () => ({
  readStoredAuthUserId: vi.fn(() => null),
}));

const { readStoredAuthUserId } = await import('../../src/lib/storedAuthUser');
const { PushSync } = await import('../../src/components/PushSync');

let root: Root;
let container: HTMLDivElement;

function mount(userId: string | null, authLoading: boolean) {
  const value = {
    authLoading,
    user: userId ? { id: userId } : null,
  } as unknown as AuthFakeValue;
  act(() => {
    root.render(createElement(AuthFake, { value }, createElement(PushSync)));
  });
}

beforeEach(() => {
  vi.mocked(readStoredAuthUserId).mockReturnValue(null);
  userChanged.mockClear();
  resync.mockClear();
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

describe('PushSync', () => {
  it('wipes nothing while the session is still loading', () => {
    mount(null, true);
    expect(userChanged).not.toHaveBeenCalled();
    expect(resync).not.toHaveBeenCalled();
  });

  it('compares the saved User with the signed-in User once loading ends', async () => {
    mount(null, true);
    mount('A', false);
    await act(async () => undefined);
    expect(resync).toHaveBeenCalledWith('A');
  });

  it('runs the clean-up when the User goes from A to null, and from A to B', () => {
    mount('A', false);
    mount(null, false);
    expect(userChanged).toHaveBeenLastCalledWith('A', null);
    mount('B', false);
    mount('A', false);
    expect(userChanged).toHaveBeenLastCalledWith('B', 'A');
  });

  it('treats a saved session that cannot refresh as the same User (#789)', async () => {
    mount('A', false);
    vi.mocked(readStoredAuthUserId).mockReturnValue('A');
    mount(null, false);
    await act(async () => undefined);
    expect(userChanged).not.toHaveBeenCalledWith('A', null);
    expect(resync).not.toHaveBeenCalledWith(null);
  });

  it('acts on a new User before that account has loaded (#789)', () => {
    mount('A', false);
    mount('B', true);
    expect(userChanged).toHaveBeenLastCalledWith('A', 'B');
  });
});
