import { sanitizeCapture, sanitizeProps } from '../utils/analyticsSanitize';

export type AnalyticsEvent =
  | 'discover_viewed'
  | 'listing_opened'
  | 'slot_chosen'
  | 'review_opened'
  | 'slip_uploaded'
  | 'booking_confirmed'
  | 'listing_created'
  | 'guest_checked_in';

export type AnalyticsProps = { listing_slug?: string };

export interface AnalyticsClient {
  capture: (event: string, props?: Record<string, unknown>) => void;
  identify: (userId: string) => void;
  reset: () => void;
  opt_in_capturing: (options?: { captureEventName?: false }) => void;
  opt_out_capturing: () => void;
}

export interface AnalyticsDeps {
  key: string | undefined;
  isWebdriver: boolean;
  origin: string;
  load: () => Promise<AnalyticsClient>;
}

const MAX_QUEUED = 50;

type Queued = { event: string; props?: Record<string, unknown> };

export function createAnalytics(deps: AnalyticsDeps) {
  // A key-less build and automated browsers (Playwright) never start PostHog
  const enabled = Boolean(deps.key?.trim()) && !deps.isWebdriver;
  let consented = false;
  let client: AnalyticsClient | null = null;
  let loading = false;
  let generation = 0;
  let userId: string | null = null;
  let queue: Queued[] = [];

  function activate(c: AnalyticsClient) {
    c.opt_in_capturing({ captureEventName: false });
    if (userId) c.identify(userId);
    for (const item of queue) c.capture(item.event, item.props);
    queue = [];
  }

  function setConsent(accepted: boolean) {
    if (!enabled) return;
    if (!accepted) {
      consented = false;
      generation += 1;
      loading = false;
      queue = [];
      if (client) {
        // reset() clears the stored consent, so opt out last
        client.reset();
        client.opt_out_capturing();
      }
      return;
    }
    if (consented) return;
    consented = true;
    if (client) {
      activate(client);
      return;
    }
    if (loading) return;
    loading = true;
    const current = generation;
    deps
      .load()
      .then((loaded) => {
        if (current !== generation) return;
        loading = false;
        client = loaded;
        activate(loaded);
      })
      .catch(() => {
        if (current !== generation) return;
        loading = false;
        queue = [];
      });
  }

  function send(event: string, props?: Record<string, unknown>) {
    if (!enabled || !consented) return;
    if (client) {
      client.capture(event, props);
    } else if (loading && queue.length < MAX_QUEUED) {
      queue.push({ event, props });
    }
  }

  function track(event: AnalyticsEvent, props?: AnalyticsProps) {
    send(event, props ? sanitizeProps(props) : undefined);
  }

  function trackPageview(pathname: string) {
    send('$pageview', {
      $current_url: sanitizeProps(`${deps.origin}${pathname}`),
    });
  }

  function identify(id: string) {
    userId = id;
    if (client && consented) client.identify(id);
  }

  function reset() {
    if (!userId) return;
    userId = null;
    if (!client) return;
    client.reset();
    // reset() also clears the stored opt-in, so restore it while consent holds
    if (consented) client.opt_in_capturing({ captureEventName: false });
  }

  return {
    setConsent,
    isEnabled: () => enabled,
    isConsented: () => consented,
    track,
    trackPageview,
    identify,
    reset,
  };
}

let clientPromise: Promise<AnalyticsClient> | null = null;

function loadPostHog(): Promise<AnalyticsClient> {
  clientPromise ??= import('posthog-js/no-external').then(({ default: ph }) => {
    ph.init((import.meta.env.VITE_POSTHOG_KEY as string).trim(), {
      api_host: `${import.meta.env.BASE_URL}ingest`,
      ui_host: 'https://eu.posthog.com',
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_flags: true,
      person_profiles: 'identified_only',
      persistence: 'localStorage',
      // Shortest allowed batch window, so little is left queued when consent is withdrawn
      request_queue_config: { flush_interval_ms: 250 },
      // Stays silent until the module opts in after consent
      opt_out_capturing_by_default: true,
      before_send: (event) => sanitizeCapture(event),
    });
    ph.register({
      environment:
        (import.meta.env.VITE_POSTHOG_ENV as string | undefined)?.trim() ||
        'local',
    });
    return ph;
  });
  return clientPromise;
}

const analytics = createAnalytics({
  key: import.meta.env.VITE_POSTHOG_KEY as string | undefined,
  isWebdriver: typeof navigator !== 'undefined' && navigator.webdriver === true,
  origin: typeof window === 'undefined' ? '' : window.location.origin,
  load: loadPostHog,
});

export const {
  setConsent: setAnalyticsConsent,
  isEnabled: isAnalyticsEnabled,
  isConsented: isAnalyticsConsented,
  track,
  trackPageview,
  identify,
  reset,
} = analytics;
