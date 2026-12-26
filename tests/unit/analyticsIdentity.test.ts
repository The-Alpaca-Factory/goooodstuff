import { describe, expect, it, vi } from 'vitest';
import {
  createAnalytics,
  type AnalyticsClient,
} from '../../src/services/analytics';

// Like posthog-js, the identity outlives the page, and reset() starts a new anonymous one
function createDevice() {
  const store = { distinctId: 'anon-1', state: 'anonymous', resets: 0 };
  const sent: string[] = [];
  const send = (what: string) => sent.push(`${what} as ${store.distinctId}`);
  const client = {
    capture: vi.fn((event: string) => send(event)),
    captureException: vi.fn(() => send('error')),
    identify: vi.fn((id: string) => {
      store.distinctId = id;
      store.state = 'identified';
    }),
    reset: vi.fn(() => {
      store.resets += 1;
      store.distinctId = `anon-${store.resets + 1}`;
      store.state = 'anonymous';
    }),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
    get_property: (name: string) =>
      name === '$user_state' ? store.state : undefined,
    get_distinct_id: () => store.distinctId,
  } satisfies AnalyticsClient;
  return { store, sent, client };
}

type Device = ReturnType<typeof createDevice>;

const flush = () => new Promise((r) => setTimeout(r, 0));

// One app start on the device. `session` is the User of the saved Auth session.
function start(
  device: Device,
  session: { user: string | null },
  errorsWithoutConsent = false,
) {
  return createAnalytics({
    key: 'phc_test',
    isWebdriver: false,
    errorsWithoutConsent,
    origin: 'https://x.dev',
    storedUserId: () => session.user,
    load: async () => device.client,
  });
}

async function deviceOfA() {
  const device = createDevice();
  const app = start(device, { user: 'A' });
  app.setConsent(true);
  app.identify('A');
  await flush();
  expect(device.store.distinctId).toBe('A');
  return device;
}

describe('the analytics identity of an earlier User (#789)', () => {
  it('is reset before the first event when the session ended while the app was closed', async () => {
    const device = await deviceOfA();
    const app = start(device, { user: null });
    app.setConsent(true);
    app.track('discover_viewed');
    await flush();
    app.reset();
    expect(device.sent).toEqual(['discover_viewed as anon-2']);
    expect(device.store.resets).toBe(1);
  });

  it('is reset when auth settles after the SDK loaded', async () => {
    const device = await deviceOfA();
    const app = start(device, { user: null });
    app.setConsent(true);
    await flush();
    app.reset();
    expect(device.store.state).toBe('anonymous');
    expect(device.client.opt_in_capturing).toHaveBeenCalled();
  });

  it('is reset before the next User is identified', async () => {
    const device = await deviceOfA();
    const session = { user: 'A' };
    const app = start(device, session);
    app.setConsent(true);
    app.identify('A');
    await flush();
    session.user = 'B';
    app.identify('B');
    expect(device.store).toMatchObject({ distinctId: 'B', resets: 1 });
    expect(device.client.reset.mock.invocationCallOrder[0]).toBeLessThan(
      device.client.identify.mock.invocationCallOrder.at(-1)!,
    );
  });

  it('is reset when another User is signed in at the next start', async () => {
    const device = await deviceOfA();
    const app = start(device, { user: 'B' });
    app.setConsent(true);
    app.track('discover_viewed');
    app.identify('B');
    await flush();
    expect(device.sent).toEqual(['discover_viewed as B']);
    expect(device.store).toMatchObject({ distinctId: 'B', resets: 1 });
  });

  it('is reset before an event, also when no screen reports the sign-out', async () => {
    const device = await deviceOfA();
    const session: { user: string | null } = { user: 'A' };
    const app = start(device, session);
    app.setConsent(true);
    await flush();
    session.user = null;
    app.track('discover_viewed');
    expect(device.sent).toEqual(['discover_viewed as anon-2']);
  });

  it('is reset before an error that dev sends without consent', async () => {
    const device = await deviceOfA();
    const app = start(device, { user: null }, true);
    app.startErrorTracking();
    app.captureError(new Error('x'));
    await flush();
    expect(device.sent).toEqual(['error as anon-2']);
  });

  it('drops the events of the earlier User that still wait for the SDK', async () => {
    const device = createDevice();
    const app = start(device, { user: null });
    app.setConsent(true);
    app.identify('A');
    app.track('slot_chosen');
    app.reset();
    await flush();
    expect(device.sent).toEqual([]);
  });

  it('comes back after another User was signed in for a while', async () => {
    const device = await deviceOfA();
    const session = { user: 'A' };
    const app = start(device, session);
    app.setConsent(true);
    app.identify('A');
    await flush();
    // Another tab goes to B and back to A; this one never hears of it
    session.user = 'B';
    app.track('discover_viewed');
    session.user = 'A';
    app.track('slot_chosen');
    expect(device.sent).toEqual([
      'discover_viewed as anon-2',
      'slot_chosen as A',
    ]);
  });

  it('stays for the same User, also at an offline start', async () => {
    const device = await deviceOfA();
    const app = start(device, { user: 'A' });
    app.setConsent(true);
    // An offline start has no User in the app, only the saved session
    app.reset();
    app.track('discover_viewed');
    await flush();
    app.identify('A');
    app.identify('A');
    expect(device.sent).toEqual(['discover_viewed as A']);
    expect(device.store.resets).toBe(0);
  });

  it('gives a visitor no new identity at each start, or at the first sign-in', async () => {
    const device = createDevice();
    const session: { user: string | null } = { user: null };
    for (let visit = 0; visit < 2; visit++) {
      const app = start(device, session);
      app.setConsent(true);
      app.reset();
      app.track('discover_viewed');
      await flush();
    }
    const app = start(device, session);
    app.setConsent(true);
    await flush();
    session.user = 'A';
    app.track('slot_chosen');
    app.identify('A');
    expect(device.store).toMatchObject({ distinctId: 'A', resets: 0 });
    expect(device.sent.at(-1)).toBe('slot_chosen as anon-1');
  });
});
