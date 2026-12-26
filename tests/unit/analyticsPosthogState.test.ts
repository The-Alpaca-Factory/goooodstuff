// @vitest-environment jsdom
import posthog from 'posthog-js/no-external';
import { describe, expect, it, vi } from 'vitest';
import { createAnalytics } from '../../src/services/analytics';

describe('the identity that posthog-js stores (#789)', () => {
  // analytics.ts reads an internal key, so this fails when an update renames it or its values
  it('is reset by the next start with no saved session', async () => {
    const send = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', send);
    const client = posthog.init('phc_state_test', {
      api_host: 'http://posthog.invalid',
      persistence: 'localStorage',
      person_profiles: 'identified_only',
      advanced_disable_flags: true,
      disable_session_recording: true,
      disable_surveys: true,
      autocapture: false,
      capture_pageview: false,
      // Drops every event, so nothing is sent
      before_send: () => null,
    });
    client.identify('user-a');
    expect(client.get_property('$user_state')).toBe('identified');

    const analytics = createAnalytics({
      key: 'phc_state_test',
      isWebdriver: false,
      origin: 'https://x.dev',
      storedUserId: () => null,
      load: async () => client,
    });
    analytics.setConsent(true);
    await new Promise((r) => setTimeout(r, 0));

    expect(client.get_property('$user_state')).toBe('anonymous');
    expect(client.get_distinct_id()).not.toBe('user-a');
    expect(send).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
