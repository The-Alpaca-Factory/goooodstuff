import { isAnalyticsConsented, track } from './analytics';
import type { InstallEvent } from '../pwa/installState';
import type { PushEvent } from '../pwa/pushClient';

export const STANDALONE_SEEN_KEY = 'goooodstuff_standalone_seen_v1';

export interface PwaEvents {
  install(event: InstallEvent): void;
  push(event: PushEvent): void;
  updateApplied(): void;
  notificationOpened(kind: string): void;
  // The first open as an Installed App on this device; also stands in for an install on iOS
  standaloneOpened(standalone: boolean): void;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

// Every event goes through `track`, which drops it without consent. Properties are fixed names, never IDs or text.
export function createPwaEvents(
  send: typeof track = track,
  consented: () => boolean = isAnalyticsConsented,
  storage: Storage | null = defaultStorage(),
): PwaEvents {
  return {
    install(event) {
      switch (event.type) {
        case 'invite_shown':
          send('install_prompt_shown', {
            surface: event.surface,
            offer: event.offer,
          });
          break;
        case 'invite_closed':
          send('install_prompt_closed', { surface: event.surface });
          break;
        case 'prompt_result':
          send(
            event.outcome === 'accepted'
              ? 'install_prompt_accepted'
              : 'install_prompt_closed',
            { surface: event.surface },
          );
          break;
        case 'installed':
          send('app_installed');
          break;
      }
    },

    push(event) {
      switch (event.type) {
        case 'card_shown':
          send('push_prompt_shown', { surface: event.surface });
          break;
        case 'permission_result':
          if (event.outcome === 'granted') {
            send('push_prompt_allowed', { surface: event.surface });
          } else if (event.outcome === 'denied') {
            send('push_prompt_blocked', { surface: event.surface });
          }
          break;
      }
    },

    updateApplied() {
      send('app_update_applied');
    },

    notificationOpened(kind) {
      send('notification_opened', { notification_kind: kind });
    },

    standaloneOpened(standalone) {
      // Without consent nothing is sent or remembered, so a later Accept still reports the first open
      if (!standalone || !consented()) return;
      try {
        if (storage?.getItem(STANDALONE_SEEN_KEY)) return;
        storage?.setItem(STANDALONE_SEEN_KEY, '1');
      } catch {
        // Without storage the event can repeat; analytics must never affect the app
      }
      send('standalone_first_open');
    },
  };
}
