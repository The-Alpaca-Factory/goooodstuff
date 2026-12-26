import { describe, expect, it, vi } from 'vitest';
import {
  createAnalytics,
  type AnalyticsClient,
} from '../../src/services/analytics';
import {
  createPwaEvents,
  STANDALONE_SEEN_KEY,
} from '../../src/services/pwaEvents';
import { MemoryStorage } from './fakes/memoryStorage';

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(consented: boolean, storage = new MemoryStorage()) {
  const client = {
    capture: vi.fn(),
    identify: vi.fn(),
    reset: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
    captureException: vi.fn(),
    get_property: vi.fn(),
    get_distinct_id: vi.fn(() => ''),
  } satisfies AnalyticsClient;
  const analytics = createAnalytics({
    storedUserId: () => null,
    key: 'phc_test',
    isWebdriver: false,
    origin: 'https://x.dev',
    load: async () => client,
  });
  analytics.setConsent(consented);
  const events = createPwaEvents(
    analytics.track,
    analytics.isConsented,
    storage,
  );
  const sent = () =>
    client.capture.mock.calls.map(([name, props]) => ({ name, props }));
  return { analytics, events, client, sent, storage };
}

describe('install events', () => {
  it('maps each install event to one analytics event', async () => {
    const { events, sent } = setup(true);
    await flush();
    events.install({ type: 'prompt_captured' });
    events.install({ type: 'invite_shown', offer: 'native', surface: 'home' });
    events.install({ type: 'guide_opened', offer: 'ios' });
    events.install({ type: 'invite_closed', surface: 'home' });
    events.install({
      type: 'prompt_result',
      surface: 'menu',
      outcome: 'accepted',
    });
    events.install({
      type: 'prompt_result',
      surface: 'menu',
      outcome: 'dismissed',
    });
    events.install({ type: 'installed' });
    await flush();
    expect(sent()).toEqual([
      {
        name: 'install_prompt_shown',
        props: { surface: 'home', offer: 'native' },
      },
      { name: 'install_prompt_closed', props: { surface: 'home' } },
      { name: 'install_prompt_accepted', props: { surface: 'menu' } },
      { name: 'install_prompt_closed', props: { surface: 'menu' } },
      { name: 'app_installed', props: undefined },
    ]);
  });
});

describe('push events', () => {
  it('maps shown, allowed and blocked and ignores the rest', async () => {
    const { events, sent } = setup(true);
    await flush();
    events.push({ type: 'card_shown', surface: 'profile' });
    events.push({ type: 'card_closed', surface: 'profile' });
    events.push({ type: 'guide_opened' });
    events.push({ type: 'permission_requested', surface: 'profile' });
    events.push({
      type: 'permission_result',
      surface: 'profile',
      outcome: 'granted',
    });
    events.push({
      type: 'permission_result',
      surface: 'profile',
      outcome: 'denied',
    });
    events.push({
      type: 'permission_result',
      surface: 'profile',
      outcome: 'default',
    });
    events.push({ type: 'enabled', surface: 'profile' });
    events.push({ type: 'disabled' });
    await flush();
    expect(sent()).toEqual([
      { name: 'push_prompt_shown', props: { surface: 'profile' } },
      { name: 'push_prompt_allowed', props: { surface: 'profile' } },
      { name: 'push_prompt_blocked', props: { surface: 'profile' } },
    ]);
  });
});

describe('update and notification events', () => {
  it('sends the update applied and the notification kind only', async () => {
    const { events, sent } = setup(true);
    await flush();
    events.updateApplied();
    events.notificationOpened('booking_confirmed');
    await flush();
    expect(sent()).toEqual([
      { name: 'app_update_applied', props: undefined },
      {
        name: 'notification_opened',
        props: { notification_kind: 'booking_confirmed' },
      },
    ]);
  });
});

describe('consent', () => {
  function everything(events: ReturnType<typeof createPwaEvents>) {
    events.install({ type: 'invite_shown', offer: 'native', surface: 'home' });
    events.install({ type: 'invite_closed', surface: 'home' });
    events.install({
      type: 'prompt_result',
      surface: 'menu',
      outcome: 'accepted',
    });
    events.install({ type: 'installed' });
    events.push({ type: 'card_shown', surface: 'profile' });
    events.push({
      type: 'permission_result',
      surface: 'profile',
      outcome: 'granted',
    });
    events.updateApplied();
    events.notificationOpened('booking_confirmed');
    events.standaloneOpened(true);
  }

  it('sends nothing before consent, and loads nothing', async () => {
    const { events, client } = setup(false);
    everything(events);
    await flush();
    expect(client.capture).not.toHaveBeenCalled();
  });

  it('sends nothing after consent is withdrawn', async () => {
    const { analytics, events, client } = setup(true);
    await flush();
    analytics.setConsent(false);
    everything(events);
    await flush();
    expect(client.capture).not.toHaveBeenCalled();
  });

  it('holds no endpoint, ID, ticket code or message text in any property', async () => {
    const { events, sent } = setup(true);
    await flush();
    everything(events);
    await flush();
    expect(sent().length).toBeGreaterThan(5);
    const keys = sent().flatMap(({ props }) => Object.keys(props ?? {}));
    expect(new Set(keys)).toEqual(
      new Set(['surface', 'offer', 'notification_kind']),
    );
    const values = sent().flatMap(({ props }) => Object.values(props ?? {}));
    expect(values).toEqual(
      expect.not.arrayContaining([expect.stringMatching(/[0-9@/:]/)]),
    );
  });
});

describe('standalone first open', () => {
  it('is sent once per device', async () => {
    const { events, sent, storage } = setup(true);
    await flush();
    events.standaloneOpened(true);
    events.standaloneOpened(true);
    await flush();
    expect(sent()).toEqual([
      { name: 'standalone_first_open', props: undefined },
    ]);
    expect(storage.getItem(STANDALONE_SEEN_KEY)).toBe('1');
    const second = vi.fn();
    createPwaEvents(second, () => true, storage).standaloneOpened(true);
    expect(second).not.toHaveBeenCalled();
  });

  it('is not sent in a browser tab', async () => {
    const { events, sent, storage } = setup(true);
    await flush();
    events.standaloneOpened(false);
    await flush();
    expect(sent()).toEqual([]);
    expect(storage.getItem(STANDALONE_SEEN_KEY)).toBeNull();
  });

  it('is neither sent nor remembered before consent, then sent once after Accept', async () => {
    const { analytics, events, sent, storage } = setup(false);
    events.standaloneOpened(true);
    expect(storage.getItem(STANDALONE_SEEN_KEY)).toBeNull();
    analytics.setConsent(true);
    await flush();
    events.standaloneOpened(true);
    events.standaloneOpened(true);
    await flush();
    expect(sent()).toEqual([
      { name: 'standalone_first_open', props: undefined },
    ]);
  });
});
