import { useState } from 'react';
import type { PromptPayQrConfig } from '../../../shared/types';
import {
  hasQrChanged,
  NO_SHOWN_QR,
  observeQr,
  type ShownQrState,
} from '../../utils/shownPromptPayQr';

// The QR on screen is held apart from the latest Listing read, so a refresh never swaps it silently
export function useShownPromptPayQr(latest: PromptPayQrConfig | undefined) {
  const [state, setState] = useState<ShownQrState>(NO_SHOWN_QR);
  const next = observeQr(state, latest);
  if (next !== state) setState(next);

  return {
    shownQr: next.shown,
    qrChanged: hasQrChanged(next, latest),
    // For a read that is not on screen yet
    wouldChange: (read: PromptPayQrConfig | undefined) =>
      hasQrChanged(observeQr(next, read), read),
    keepShownQr: () => setState({ shown: next.shown, keptOver: { latest } }),
    showLatestQr: () => setState({ shown: latest, keptOver: null }),
  };
}
