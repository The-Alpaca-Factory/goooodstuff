import { useCallback, useState } from 'react';
import {
  emitInstallEvent,
  promptInstall,
  type InstallOffer,
} from '../../pwa/installState';
import { InstallSheet } from './InstallSheet';

// Starts the install for the offer: the system dialog, or a guide sheet the caller renders
export function useInstallAction(offer: InstallOffer | null, surface: string) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  const start = () => {
    if (offer === 'native') {
      void promptInstall(surface);
    } else if (offer) {
      emitInstallEvent({ type: 'guide_opened', offer });
      setSheetOpen(true);
    }
  };

  const sheet =
    sheetOpen && (offer === 'ios' || offer === 'in-app') ? (
      <InstallSheet kind={offer} onClose={closeSheet} />
    ) : null;

  return { start, sheet };
}
