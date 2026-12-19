import { useSyncExternalStore } from 'react';
import {
  getInstallOffer,
  getInstallSnapshot,
  shouldShowInviteCard,
  subscribeInstallState,
} from './installState';

export function useInstall() {
  const snapshot = useSyncExternalStore(
    subscribeInstallState,
    getInstallSnapshot,
    getInstallSnapshot,
  );
  return {
    offer: getInstallOffer(snapshot),
    showCard: shouldShowInviteCard({ ...snapshot, now: Date.now() }),
  };
}
