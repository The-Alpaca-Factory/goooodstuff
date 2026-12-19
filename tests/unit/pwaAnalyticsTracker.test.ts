// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const track = vi.fn();
vi.mock('../../src/services/analytics', () => ({
  track: (...args: unknown[]) => track(...args),
  isAnalyticsConsented: () => true,
}));
vi.mock('../../src/store/appStore', () => ({
  useProfileSlice: () => ({
    analyticsConsent: { choice: 'accepted', at: 'x', version: 99 },
  }),
}));
vi.mock('../../src/utils/analyticsConsent', () => ({
  hasAnalyticsConsent: () => true,
}));

import { PwaAnalyticsTracker } from '../../src/components/PwaAnalyticsTracker';
import {
  captureNotificationOpen,
  resetNotificationOpenForTests,
} from '../../src/pwa/notificationOpen';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let search = '';
function Probe() {
  search = useLocation().search;
  return null;
}

afterEach(() => {
  track.mockClear();
  resetNotificationOpenForTests();
});

describe('PwaAnalyticsTracker notification open', () => {
  it('hides the marker from the router and sends the event once', async () => {
    window.history.replaceState(
      null,
      '',
      '/bookings/a?x=1&from=notification&nk=booking_confirmed',
    );
    captureNotificationOpen();
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(
        createElement(
          BrowserRouter,
          null,
          createElement(Probe),
          createElement(PwaAnalyticsTracker),
        ),
      );
    });
    expect(search).toBe('?x=1');
    expect(window.location.search).toBe('?x=1');
    const opened = track.mock.calls.filter(
      ([e]) => e === 'notification_opened',
    );
    expect(opened).toEqual([
      ['notification_opened', { notification_kind: 'booking_confirmed' }],
    ]);
    await act(async () => root.unmount());
  });
});
