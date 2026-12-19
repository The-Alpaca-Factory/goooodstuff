import { useEffect } from 'react';
import { useProfileSlice } from '../store/appStore';
import { hasAnalyticsConsent } from '../utils/analyticsConsent';
import { createPwaEvents } from '../services/pwaEvents';
import { detectStandalone, subscribeInstallEvents } from '../pwa/installState';
import { pushClient } from '../pwa/pushClient';
import { takeNotificationOpen } from '../pwa/notificationOpen';
import { takeUpdateApplied } from '../pwa/updateApplied';

const events = createPwaEvents();

// Sends the install, push and update events. Nothing leaves before consent (see src/services/analytics.ts).
export function PwaAnalyticsTracker() {
  const { analyticsConsent } = useProfileSlice();
  const consented = hasAnalyticsConsent(analyticsConsent);

  useEffect(() => {
    const stops = [
      subscribeInstallEvents(events.install),
      pushClient.subscribeEvents(events.push),
    ];
    return () => stops.forEach((stop) => stop());
  }, []);

  // Each runs once consent holds; a tap or an update from before an Accept is sent right after it
  useEffect(() => {
    if (!consented) return;
    events.standaloneOpened(detectStandalone());
    if (takeUpdateApplied()) events.updateApplied();
    const kind = takeNotificationOpen();
    if (kind) events.notificationOpened(kind);
  }, [consented]);

  return null;
}
