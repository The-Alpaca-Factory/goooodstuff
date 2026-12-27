import type { LookName } from '../utils/scheduleStyle';
import {
  sanitizeCapture,
  sanitizeProps,
} from '../../shared/utils/analyticsSanitize';
import { isHandledError } from '../utils/handledErrors';
import { scrubDeep } from '../../shared/utils/scrubPii';
import { detectStandalone } from '../pwa/installState';
import { readSignedInStoredUserId } from '../lib/staleAuthAnswers';

export type AnalyticsEvent =
  | 'discover_viewed'
  | 'listing_opened'
  | 'listing_video_played'
  | 'slot_chosen'
  | 'review_opened'
  | 'slip_uploaded'
  | 'booking_confirmed'
  | 'slip_approved'
  | 'listing_created'
  | 'guest_checked_in'
  | 'signup_completed'
  | 'login_completed'
  | 'booking_cancelled'
  | 'install_prompt_shown'
  | 'install_prompt_accepted'
  | 'install_prompt_closed'
  | 'app_installed'
  | 'standalone_first_open'
  | 'push_prompt_shown'
  | 'push_prompt_allowed'
  | 'push_prompt_blocked'
  | 'notification_opened'
  | 'app_update_applied'
  | 'schedule_shared'
  | 'schedule_text_copied'
  | 'schedule_image_shared'
  | 'studio_schedule_viewed'
  | 'schedule_import_started'
  | 'schedule_import_succeeded'
  | 'schedule_import_failed'
  | 'schedule_import_added';

export type AnalyticsProps = {
  listing_slug?: string;
  platform?: 'tiktok' | 'instagram';
  role?: 'guest' | 'host';
  method?: 'password' | 'google' | 'facebook' | 'line' | 'email_link';
  cancelled_by?: 'guest';
  // Schedule Import: counts and codes only, never titles, dates, text or images
  input?: 'image' | 'text';
  reason?: string;
  reused?: boolean;
  dates_found?: number;
  dates_added?: number;
  dates_skipped?: number;
  started_from?: 'new_workshop' | 'schedule_step';
  guests_affected?: number;
  // Where a prompt was shown, such as a screen name
  surface?: string;
  offer?: 'native' | 'ios' | 'in-app';
  // The kind of notification (a plain name); never an endpoint, ID or text
  notification_kind?: string;
  target?: 'studio' | 'listing';
  result?: 'shared' | 'copied' | 'downloaded';
  design?: 'list' | 'calendar';
  // Where the photo came from, never its address or file name
  photo?: 'listing' | 'upload' | 'none';
  // The look of the image, or custom for any change to it
  look?: LookName | 'custom';
  // How many images, never what is on them
  images?: number;
};

export interface AnalyticsClient {
  capture: (event: string, props?: Record<string, unknown>) => void;
  identify: (userId: string) => void;
  reset: () => void;
  opt_in_capturing: (options?: { captureEventName?: false }) => void;
  opt_out_capturing: () => void;
  captureException: (error: unknown, props?: Record<string, unknown>) => void;
  get_property: (name: string) => unknown;
  get_distinct_id: () => string;
}

export interface AnalyticsDeps {
  key: string | undefined;
  isWebdriver: boolean;
  // Dev only: errors are sent before consent, nothing else is
  errorsWithoutConsent?: boolean;
  origin: string;
  // The User of the saved Auth session, or null when nothing is saved
  storedUserId: () => string | null;
  load: () => Promise<AnalyticsClient>;
}

const MAX_QUEUED = 50;

type Queued =
  | { event: string; props?: Record<string, unknown> }
  | { error: unknown; props?: Record<string, unknown> };

export function createAnalytics(deps: AnalyticsDeps) {
  // A key-less build and automated browsers (Playwright) never start PostHog
  const enabled = Boolean(deps.key?.trim()) && !deps.isWebdriver;
  let consented = false;
  let client: AnalyticsClient | null = null;
  let loading = false;
  let generation = 0;
  let userId: string | null = null;
  let queue: Queued[] = [];

  const errorsWithoutConsent = enabled && deps.errorsWithoutConsent === true;

  function forget(c: AnalyticsClient) {
    c.reset();
    // reset() also clears the stored opt-in, so restore it while consent holds, or always in dev, where errors need no consent
    if (consented || errorsWithoutConsent) {
      c.opt_in_capturing({ captureEventName: false });
    }
  }

  // PostHog keeps the identity across starts, so its store tells who was identified on this device
  function dropEarlierUser(
    c: AnalyticsClient,
    current = deps.storedUserId() ?? userId,
  ) {
    if (c.get_property('$user_state') !== 'identified') return;
    if (c.get_distinct_id() !== current) forget(c);
  }

  function checkIdentity(c: AnalyticsClient) {
    dropEarlierUser(c);
    // A User who left and came back in another tab is identified again
    const back = userId !== null && userId === deps.storedUserId();
    if (consented && back && c.get_property('$user_state') !== 'identified') {
      c.identify(userId!);
    }
  }

  // Events that wait for the SDK would go out under the next identity
  function dropQueuedEvents() {
    queue = queue.filter((item) => 'error' in item);
  }

  function activate(c: AnalyticsClient) {
    dropEarlierUser(c);
    c.opt_in_capturing({ captureEventName: false });
    if (consented && userId) c.identify(userId);
    for (const item of queue) {
      if ('error' in item) c.captureException(item.error, item.props);
      else c.capture(item.event, item.props);
    }
    queue = [];
  }

  function startLoad() {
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
        // Analytics must never affect the app; events stay dropped when the SDK fails to load
        if (current !== generation) return;
        loading = false;
        queue = [];
      });
  }

  function setConsent(accepted: boolean) {
    if (!enabled) return;
    if (!accepted) {
      consented = false;
      if (errorsWithoutConsent) {
        // Errors keep flowing in dev; before_send drops everything else
        dropQueuedEvents();
        if (client) {
          client.reset();
          client.opt_in_capturing({ captureEventName: false });
        }
        return;
      }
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
    startLoad();
  }

  // Dev only: starts the SDK for errors without waiting for consent
  function startErrorTracking() {
    if (errorsWithoutConsent && !client) startLoad();
  }

  function captureError(error: unknown, props?: Record<string, unknown>) {
    if (!enabled || !(consented || errorsWithoutConsent)) return;
    if (isHandledError(error)) return;
    if (client) {
      checkIdentity(client);
      client.captureException(error, props);
    } else if (loading && queue.length < MAX_QUEUED) {
      queue.push({ error, props });
    }
  }

  function send(event: string, props?: Record<string, unknown>) {
    if (!enabled || !consented) return;
    if (client) {
      checkIdentity(client);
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
    const changed = userId !== null && userId !== id;
    userId = id;
    if (changed) dropQueuedEvents();
    if (!client) return;
    if (changed) forget(client);
    else dropEarlierUser(client, id);
    if (consented) client.identify(id);
  }

  function reset() {
    const identified = userId !== null;
    userId = null;
    if (identified) dropQueuedEvents();
    if (!client) return;
    if (identified) forget(client);
    else dropEarlierUser(client);
  }

  return {
    setConsent,
    isEnabled: () => enabled,
    isConsented: () => consented,
    startErrorTracking,
    captureError,
    track,
    trackPageview,
    identify,
    reset,
  };
}

const POSTHOG_ENV = (
  import.meta.env.VITE_POSTHOG_ENV as string | undefined
)?.trim();

export type DisplayMode = 'browser' | 'standalone';
export type EventTags = {
  environment: string;
  release?: string;
  display_mode?: DisplayMode;
};

// Without consent (dev) only errors go out; their payload is scrubbed of emails, phones and auth tokens.
// The tags are set here, not with register(), because posthog-js reset() clears registered properties.
export function prepareOutgoingEvent<
  T extends { event: string; properties?: Record<string, unknown> } | null,
>(event: T, consented: boolean, tags?: EventTags): T | null {
  if (!event) return event;
  if (event.event !== '$exception' && !consented) return null;
  const cleaned =
    event.event === '$exception'
      ? sanitizeCapture({ ...event, properties: scrubDeep(event.properties) })
      : sanitizeCapture(event);
  if (!tags) return cleaned;
  return { ...cleaned, properties: { ...cleaned.properties, ...tags } };
}

// Read at send time, so every event says how the app runs right now
function getDisplayMode(): DisplayMode {
  return detectStandalone() ? 'standalone' : 'browser';
}

const EVENT_TAGS: EventTags = {
  environment: POSTHOG_ENV || 'local',
  release:
    (import.meta.env.VITE_POSTHOG_RELEASE as string | undefined)?.trim() ||
    undefined,
};

let clientPromise: Promise<AnalyticsClient> | null = null;

function loadPostHog(): Promise<AnalyticsClient> {
  clientPromise ??= Promise.all([
    import('posthog-js/no-external'),
    // The no-external bundle cannot fetch the web-vitals script, so it is bundled here
    import('posthog-js/dist/web-vitals'),
  ]).then(([{ default: ph }]) => {
    ph.init((import.meta.env.VITE_POSTHOG_KEY as string).trim(), {
      api_host: `${import.meta.env.BASE_URL}ingest`,
      ui_host: 'https://eu.posthog.com',
      autocapture: false,
      capture_pageview: false,
      // Fires on unload only (manual pageviews); before_send still drops it without consent
      capture_pageleave: true,
      // Without attribution, so the bundled plain web-vitals module matches the flavor the SDK asks for
      capture_performance: { web_vitals: true, web_vitals_attribution: false },
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_flags: true,
      person_profiles: 'identified_only',
      persistence: 'localStorage',
      // Shortest allowed batch window, so little is left queued when consent is withdrawn
      request_queue_config: { flush_interval_ms: 250 },
      // Stays silent until the module opts in after consent
      opt_out_capturing_by_default: true,
      before_send: (event) =>
        prepareOutgoingEvent(event, analytics.isConsented(), {
          ...EVENT_TAGS,
          display_mode: getDisplayMode(),
        }),
    });
    return ph;
  });
  return clientPromise;
}

const analytics = createAnalytics({
  key: import.meta.env.VITE_POSTHOG_KEY as string | undefined,
  isWebdriver: typeof navigator !== 'undefined' && navigator.webdriver === true,
  errorsWithoutConsent: POSTHOG_ENV === 'dev',
  origin: typeof window === 'undefined' ? '' : window.location.origin,
  storedUserId: () => readSignedInStoredUserId(),
  load: loadPostHog,
});

export const {
  setConsent: setAnalyticsConsent,
  isEnabled: isAnalyticsEnabled,
  isConsented: isAnalyticsConsented,
  startErrorTracking,
  captureError: captureException,
  track,
  trackPageview,
  identify,
  reset,
} = analytics;
