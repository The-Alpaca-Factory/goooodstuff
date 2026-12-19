import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INSTALL_CLOSED_KEY,
  INSTALL_CLOSED_MS,
  closeInvite,
  getInstallOffer,
  getInstallSnapshot,
  promptInstall,
  readClosedUntil,
  resetInstallStateForTests,
  shouldShowInviteCard,
  startInstallCapture,
  subscribeInstallEvents,
  type InstallEvent,
  type InstallSnapshot,
} from '../../src/pwa/installState';

const base: InstallSnapshot = {
  platform: 'chromium',
  standalone: false,
  installed: false,
  hasPrompt: true,
  closedUntil: 0,
};

describe('getInstallOffer', () => {
  it('offers the system dialog on Chromium only with a saved event', () => {
    expect(getInstallOffer(base)).toBe('native');
    expect(getInstallOffer({ ...base, hasPrompt: false })).toBeNull();
  });

  it('offers the guide on iOS and in an in-app browser', () => {
    expect(getInstallOffer({ ...base, platform: 'ios' })).toBe('ios');
    expect(getInstallOffer({ ...base, platform: 'in-app' })).toBe('in-app');
  });

  it('offers nothing where installing is not possible', () => {
    expect(getInstallOffer({ ...base, platform: 'unsupported' })).toBeNull();
  });

  it('offers nothing in the Installed App or after an install', () => {
    expect(getInstallOffer({ ...base, standalone: true })).toBeNull();
    expect(getInstallOffer({ ...base, installed: true })).toBeNull();
  });
});

describe('closing the invite', () => {
  const storage = new Map<string, string>();
  const NOW = Date.UTC(2026, 11, 20);

  beforeEach(() => {
    storage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => storage.set(k, v),
      },
      addEventListener: vi.fn(),
    });
    vi.stubGlobal('navigator', { userAgent: 'Chrome', platform: '' });
    resetInstallStateForTests();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('hides the card for 30 days, then shows it again', () => {
    closeInvite('ticket');
    const closedUntil = readClosedUntil(window.localStorage);
    expect(closedUntil).toBe(NOW + INSTALL_CLOSED_MS);
    expect(shouldShowInviteCard({ ...base, closedUntil, now: NOW })).toBe(
      false,
    );
    vi.advanceTimersByTime(INSTALL_CLOSED_MS - 1);
    expect(
      shouldShowInviteCard({ ...base, closedUntil, now: Date.now() }),
    ).toBe(false);
    vi.advanceTimersByTime(1);
    expect(
      shouldShowInviteCard({ ...base, closedUntil, now: Date.now() }),
    ).toBe(true);
  });

  it('keeps the drawer offer while the card is closed', () => {
    closeInvite('ticket');
    expect(getInstallSnapshot().closedUntil).toBe(NOW + INSTALL_CLOSED_MS);
    expect(getInstallOffer({ ...base, closedUntil: NOW + 1 })).toBe('native');
  });

  it('reads a bad stored value as never closed', () => {
    storage.set(INSTALL_CLOSED_KEY, 'soon');
    expect(readClosedUntil(window.localStorage)).toBe(0);
  });
});

describe('capturing the install event', () => {
  const handlers = new Map<string, (e: Event) => void>();

  beforeEach(() => {
    handlers.clear();
    vi.stubGlobal('window', {
      localStorage: { getItem: () => null, setItem: vi.fn() },
      addEventListener: (type: string, fn: (e: Event) => void) =>
        handlers.set(type, fn),
    });
    vi.stubGlobal('navigator', { userAgent: 'Chrome', platform: '' });
    resetInstallStateForTests();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the event fired before any component reads it, then prompts once', async () => {
    startInstallCapture();
    const events: InstallEvent[] = [];
    subscribeInstallEvents((e) => events.push(e));
    const prompt = vi.fn().mockResolvedValue(undefined);
    const preventDefault = vi.fn();
    handlers.get('beforeinstallprompt')?.({
      preventDefault,
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    } as unknown as Event);

    expect(preventDefault).toHaveBeenCalled();
    expect(getInstallSnapshot().hasPrompt).toBe(true);
    expect(await promptInstall('menu')).toBe('accepted');
    expect(prompt).toHaveBeenCalledOnce();
    expect(getInstallSnapshot().hasPrompt).toBe(false);
    expect(await promptInstall('menu')).toBeNull();
    expect(events).toEqual([
      { type: 'prompt_captured' },
      { type: 'prompt_result', surface: 'menu', outcome: 'accepted' },
    ]);
  });

  it('stops offering after the browser reports an install', () => {
    startInstallCapture();
    const events: InstallEvent[] = [];
    subscribeInstallEvents((e) => events.push(e));
    handlers.get('beforeinstallprompt')?.({
      preventDefault: vi.fn(),
    } as unknown as Event);
    handlers.get('appinstalled')?.({} as Event);
    const snap = getInstallSnapshot();
    expect(snap.installed).toBe(true);
    expect(getInstallOffer(snap)).toBeNull();
    expect(events.at(-1)).toEqual({ type: 'installed' });
  });
});
