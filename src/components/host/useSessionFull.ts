import { useRef, useState } from 'react';
import { useAppStore } from '../../store/appStore';
import { setSessionMarkedFull } from '../../services/hostListingsService';
import type { Session } from '../../types';
import { useRefreshSeats } from './useRefreshSeats';

interface SessionFullOptions {
  listingSlug: string | undefined;
  applySessionUpdate: (session: Session) => Promise<void>;
  reload: () => Promise<void>;
}

function changedMessage(session: Session): string {
  if (session.hostMarkedFull) return 'Session marked Full';
  return session.status === 'full'
    ? 'Reopened · still Full until Seats are released'
    : 'Session reopened';
}

export function useSessionFull({
  listingSlug,
  applySessionUpdate,
  reload,
}: SessionFullOptions) {
  const { showToast } = useAppStore();
  const refreshSeats = useRefreshSeats(listingSlug);
  // The ref blocks a second tap that lands before React has disabled the button
  const inFlight = useRef(new Set<string>());
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());

  const toggle = async (session: Session) => {
    if (inFlight.current.has(session.id)) return;
    inFlight.current.add(session.id);
    setBusyIds(new Set(inFlight.current));

    const res = await setSessionMarkedFull(session.id, !session.hostMarkedFull);
    if (res.session) {
      refreshSeats();
      await applySessionUpdate(res.session);
      showToast(changedMessage(res.session));
    } else {
      showToast(res.error ?? 'Could not update the Session.');
    }

    inFlight.current.delete(session.id);
    setBusyIds(new Set(inFlight.current));
    // Also after an error: it can mean the Session on screen is out of date
    void reload();
  };

  return { busyIds, toggle };
}
