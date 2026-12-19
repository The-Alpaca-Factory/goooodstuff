import { useEffect } from 'react';
import { useProfileSlice } from '../store/appStore';
import { hasAnalyticsConsent } from '../utils/analyticsConsent';
import { createPwaEvents } from '../services/pwaEvents';
import { detectStandalone, subscribeInstallEvents } from '../pwa/installState';
import { pushClient } from '../pwa/pushClient';
import { subscribeUpdateApplied } from '../pwa/serviceWorker';
import { readNotificationOpen } from '../pwa/notificationOpen';

const events = createPwaEvents();

// Sends the install, push and update events. Nothing leaves before consent (see src/services/analytics.ts).
export function PwaAnalyticsTracker() {
  const { analyticsConsent } = useProfileSlice();
  const consented = hasAnalyticsConsent(analyticsConsent);

  useEffect(() => {
    const stops = [
      subscribeInstallEvents(events.install),
      pushClient.subscribeEvents(events.push),
      subscribeUpdateApplied(events.updateApplied),
    ];
    return () => stops.forEach((stop) => stop());
  }, []);

  useEffect(() => {
    if (!consented) return;
    events.standaloneOpened(detectStandalone());
  }, [consented]);

  useEffect(() => {
    // The marker is removed at once, so a reload does not count the same tap again
    const open = readNotificationOpen(
      window.location.href,
      window.location.origin,
    );
    if (!open) return;
    try {
      window.history.replaceState(window.history.state, '', open.cleanUrl);
    } catch {
      // Analytics must never break the page
    }
    events.notificationOpened(open.kind);
  }, []);

  return null;
}
